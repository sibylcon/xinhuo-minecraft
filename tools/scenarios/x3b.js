// PHASES: run
// 原检查 23/23 通过：x3b-1102-1746.json。本轮补来源门注册与奖励检查，需重新校验。
// 原生进度触发＋服务器 NBT 文件存读；菜单使用真实槽位，跳过网络开屏。不模拟击败整座门。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {'场景执行完成': false}, notes = {}, error = '';
    var data = server.persistentData, had = data.contains('ld_epoch'), saved = data.getCompound('ld_epoch').copy();
    var players = [], temp = null;
    try {
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Triggers = Java.loadClass('net.minecraft.advancements.CriteriaTriggers');
      var Chest = Java.loadClass('dev.latvian.mods.kubejs.gui.chest.ChestMenuData');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Gateways = Java.loadClass('dev.shadowsoffire.gateways.gate.GatewayRegistry');
      var StackReward = Java.loadClass('dev.shadowsoffire.gateways.gate.Reward$StackReward');
      var gate = Gateways.INSTANCE.getValue(RL.parse(LDEpoch.cfg.gate));
      checks['纪元遗物来源门已加载'] = gate != null;
      if (!gate) throw Error('纪元遗物来源门未加载：' + LDEpoch.cfg.gate);
      var relicReward = null;
      gate.rewards().forEach(function (reward) {
        if (reward instanceof StackReward && String(reward.stack().id) === LDEpoch.cfg.relic) relicReward = reward.stack();
      });
      checks['来源门已解析遗物奖励'] = relicReward != null && !relicReward.isEmpty();
      if (!checks['来源门已解析遗物奖励']) throw Error('纪元门缺少遗物奖励：' + LDEpoch.cfg.relic);
      var fresh = function (name) {
        var p = LDTest.player(server, name);
        players.push(p);
        p.getInventory().clearContent();
        return p;
      };
      var lore = function (stack) {
        var value = stack.get(Components.LORE), lines = [];
        if (value) value.lines().forEach(function (line) { lines.push(String(line.getString())); });
        return lines;
      };
      var award = function (p) {
        var relic = relicReward.copy();
        p.getInventory().setItem(10, relic);
        // 使用已注册门解析出的奖励栈，走原生进度判断；这里只核登记，不模拟整场战斗。
        Triggers.INVENTORY_CHANGED.trigger(p, p.getInventory(), relic);
      };
      data.put('ld_epoch', new NBT());
      var p = fresh('LDX3bOwner'), inv = p.getInventory(), keys = LDEpoch.cfg.key;
      var holder = server.getAdvancements().get(RL.parse('liandong:epoch/relic_1'));
      if (!holder) throw Error('缺少遗物首获进度');
      checks['空背包进度为0/4'] = LDEpoch.progress(p).ready === 0 && LDEpoch.progress(p).total === 4;
      keys.forEach(function (key, i) { inv.setItem(9 + i, Item.of(key.id, Number(key.count) - 1)); });
      checks['不足数量不算备齐'] = LDEpoch.progress(p).ready === 0;
      // 一份在快捷栏、一份在背包，核累计持有量；选中另一空槽。
      inv.setItem(1, Item.of(keys[0].id));
      inv.selected = 0;
      var partial = LDEpoch.progress(p);
      checks['分槽累计后变为1/4'] = partial.ready === 1 && partial.materials[0].held === Number(keys[0].count);
      var beforeMenu = JSON.stringify(partial);
      LDGui.giveMenu(p);
      inv.selected = 8;
      checks['主手拿到菜单物品'] = LDGui.isMenu(p.getMainHandItem());
      checks['主手菜单不影响背包进度'] = JSON.stringify(LDEpoch.progress(p)) === beforeMenu;
      p.setItemInHand(Hand.OFF_HAND, Item.of(keys[1].id, Number(keys[1].count)));
      checks['副手材料不计入'] = JSON.stringify(LDEpoch.progress(p)) === beforeMenu;

      var slots = new Chest(p, Text.of('纪元场景'), 6), st = {page: 'challenge'};
      // 运行同一套生产 render、导航回调和真实 ChestMenuSlot；sync 留空以免假连接发送界面包。
      var gui = {slot: function (x, y, fn) { fn(slots.getSlot(x, y)); }, sync: function () {}};
      LDGui.render(gui, st, p);
      var entry = slots.getSlot(5, 2).getItem();
      checks['菜单顶格图标名称正确'] = String(entry.id) === LDEpoch.cfg.relic &&
        String(entry.getHoverName().getString()) === '初纪·终极门';
      checks['菜单说明显示1/4'] = lore(entry).indexOf('已备 1/4 样') >= 0;
      slots.handleClick(23, Click.PICKUP, 0);
      checks['菜单入口可进入详情'] = st.page === 'epoch';
      var emptyBoard = lore(slots.getSlot(4, 4).getItem());
      checks['空榜说明明确'] = emptyBoard.indexOf('还没有人获得这件遗物') >= 0;
      var materialLines = true, greenEnough = false;
      partial.materials.forEach(function (r, i) {
        var stack = slots.getSlot(1 + i * 2, 2).getItem(), lines = lore(stack);
        materialLines = materialLines && lines[0].indexOf(r.line + ' ') === 0 &&
          lines[0].endsWith(' ' + r.held + '/' + r.need) && String(stack.id) === r.id;
        if (i === 0) greenEnough = Number(stack.get(Components.LORE).lines().get(0).getStyle().getColor().getValue()) === 0x55FF55;
      });
      checks['详情列出四方向材料与持有需要量'] = materialLines;
      checks['备齐材料标绿'] = greenEnough;
      slots.handleClick(45, Click.PICKUP, 0);
      checks['详情返回主菜单'] = st.page === 'challenge';
      keys.forEach(function (key, i) { inv.setItem(9 + i, Item.of(key.id, Number(key.count))); });
      checks['四料备齐变为4/4'] = LDEpoch.progress(p).ready === 4;
      LDGui.render(gui, st, p);
      checks['菜单说明同步显示4/4'] = lore(slots.getSlot(5, 2).getItem()).indexOf('已备 4/4 样') >= 0;

      checks['仅有材料不会入榜'] = LDEpoch.owners().length === 0;
      award(p);
      var first = LDEpoch.owners();
      checks['给遗物后原生进度完成且入榜一人'] = p.getAdvancements().getOrStartProgress(holder).isDone() &&
        first.length === 1 && first[0].name === 'LDX3bOwner' && /^\d{4}-\d{2}-\d{2}$/.test(first[0].date);
      p.getAdvancements().revoke(holder, 'relic');
      award(p);
      checks['撤销后重触发不重复且日期保留'] = JSON.stringify(LDEpoch.owners()) === JSON.stringify(first);
      award(fresh('LDX3bOwner'));
      checks['同名不同对象也不重复'] = JSON.stringify(LDEpoch.owners()) === JSON.stringify(first);
      for (var i = 1; i <= 11; i++) award(fresh('LDX3bOwner' + i));
      var all = LDEpoch.owners();
      checks['不同玩家按获得顺序追加'] = all.length === 12 && all[1].name === 'LDX3bOwner1' && all[11].name === 'LDX3bOwner11';
      var expected = JSON.stringify(all);
      // 对服务器这份实际 ld_epoch 子树做压缩 NBT 文件存读，再交回 owners 读取；不碰其他持久数据。
      temp = 'kubejs/exported/x3b-epoch.nbt';
      NBTIO.write(temp, data.getCompound('ld_epoch'));
      data.remove('ld_epoch');
      data.put('ld_epoch', NBTIO.read(temp));
      checks['服务器名单NBT文件存读后保留顺序姓名日期'] = JSON.stringify(LDEpoch.owners()) === expected;
      st.page = 'epoch';
      LDGui.render(gui, st, p);
      var board = lore(slots.getSlot(4, 4).getItem());
      checks['首获榜只展示前十位且有日期'] = board.length === 10 && board[0] === '1. ' + all[0].name + ' · ' + all[0].date &&
        board[9] === '10. ' + all[9].name + ' · ' + all[9].date;
      notes['存读范围'] = '原生压缩 NBT 文件往返；整服停服重启未测';
      notes['界面范围'] = '生产菜单渲染及真实槽位点击回调；图形客户端观感端未测';
      notes['来源范围'] = '运行时门注册及遗物奖励解析；用该奖励栈触发原生进度，不模拟开门和战斗通关';
      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally {
      players.forEach(function (p) { try { p.getAdvancements().stopListening(); } catch (err) { notes['进度监听清理'] = String(err); } });
      if (had) data.put('ld_epoch', saved); else data.remove('ld_epoch');
      if (temp) {
        try { NBTIO.write(temp, null); }
        catch (err) { notes['临时文件清理'] = String(err); }
      }
      var left = LDTest.cleanup(server);
      if (left.length) notes['夹具清理'] = left;
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
