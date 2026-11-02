// PHASES: run
// 心火炉：原生玩家属性、真实菜单槽位及点击；不经过客户端网络开屏。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {'场景执行完成': false}, notes = {}, error = '';
    var players = [], temp = null;
    try {
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Chest = Java.loadClass('dev.latvian.mods.kubejs.gui.chest.ChestMenuData');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
      var cfg = LDHearth.cfg;
      // try 块内的辅助函数显式赋值，避免 Rhino 块级函数声明在调用时仍为 undefined。
      var near = function (a, b) { return Math.abs(Number(a) - Number(b)) < 1e-8; };
      var fresh = function (name) {
        var p = LDTest.player(server, name);
        players.push(p);
        p.getInventory().clearContent();
        p.persistentData.remove('ld_hearth');
        return p;
      };
      var setLevel = function (p, n) {
        // 仅对夹具玩家补角色经验，不刷新角色系统、不动服务器榜或真实玩家。
        var raw = Number(LDLevel.xp(p)) - Number(p.persistentData.getLong('ld_legacy_xp'));
        p.persistentData.putLong('ld_legacy_xp', Math.max(0, n * Number(LDLevel.cfg.xp_per_level) - raw));
      };
      var setBranch = function (p, key, n) {
        var root = p.persistentData.getCompound('ld_hearth').copy();
        root.putInt(key, n); p.persistentData.put('ld_hearth', root);
      };
      var attribute = function (p, id) {
        var h = Reg.ATTRIBUTE.getHolder(RL.parse(id));
        return h.isPresent() ? p.getAttribute(h.get()) : null;
      };
      var modifier = function (p, attr, suffix) {
        var inst = attribute(p, attr);
        return inst ? inst.getModifier(RL.parse('liandong:hearth_' + suffix)) : null;
      };
      var lore = function (stack) {
        var value = stack.get(Components.LORE), out = [];
        if (value) value.lines().forEach(function (line) { out.push(String(line.getString())); });
        return out;
      };
      var contains = function (lines, text) { return lines.some(function (line) { return line.indexOf(text) >= 0; }); };
      var sum = 0;
      checks['第一二级花费4和9'] = LDHearth.cost(1) === 4 && LDHearth.cost(2) === 9;
      for (var n = 1; n <= 20; n++) {
        sum += LDHearth.cost(n);
        if (n === 2 || n === 5 || n === 20) checks['累计到' + n + '级'] = sum === ({2: 13, 5: 90, 20: 3269})[n];
      }
      checks['单级费用封顶400'] = LDHearth.cost(19) === 400 && LDHearth.cost(20) === 400 && LDHearth.cost(1000) === 400;
      var p = fresh('LDG10aMain'), inv = p.getInventory();
      LDHearth.BRANCHES.forEach(function (key) {
        var b = cfg.branches[key], cap = Number(b.cap);
        checks[key + '效果0级20级40级'] = near(LDHearth.effect(key, 0), 0) &&
          near(LDHearth.effect(key, 20), cap / 2) && near(LDHearth.effect(key, 40), cap * 0.75);
        [b].concat(b.nodes).forEach(function (row, i) {
          var h = Reg.ATTRIBUTE.getHolder(RL.parse(row.attr));
          checks[key + '属性holder及玩家实例' + i] = h.isPresent() && p.getAttribute(h.get()) != null;
        });
      });
      inv.setItem(0, Item.of('kubejs:tinder', 2));
      inv.setItem(35, Item.of('kubejs:tinder', 8));
      inv.selected = 0;
      p.setItemInHand(Hand.OFF_HAND, Item.of('kubejs:tinder', 64));
      checks['只数主背包且主手不重复计数'] = LDHearth.tinder(p) === 10;
      var low = LDHearth.invest(p, 'war');
      checks['低火候拒绝且不扣料不写级数'] = Number(LDLevel.level(p)) < Number(cfg.min_level) &&
        low !== null && String(low).indexOf('开炉') >= 0 && LDHearth.tinder(p) === 10 &&
        !p.persistentData.contains('ld_hearth');
      setLevel(p, Number(cfg.min_level));
      checks['门槛夹具达到指定火候'] = Number(LDLevel.level(p)) === Number(cfg.min_level);
      inv.clearContent();
      inv.setItem(10, Item.of('kubejs:tinder', 3));
      var insufficient = LDHearth.invest(p, 'war');
      checks['火种不足拒绝且不扣料不写级数'] = insufficient !== null && String(insufficient).indexOf('火种不足') >= 0 &&
        LDHearth.tinder(p) === 3 && !p.persistentData.contains('ld_hearth');
      checks['未知分支拒绝且不扣料'] = LDHearth.invest(p, 'unknown') !== null && LDHearth.tinder(p) === 3;
      inv.clearContent();
      inv.setItem(0, Item.of('kubejs:tinder', 2));
      inv.setItem(35, Item.of('kubejs:tinder', 20));
      inv.setItem(12, Item.of('minecraft:diamond', 7));
      var attack = attribute(p, cfg.branches.war.attr), baseAttack = Number(attack.getValue());
      checks['足料成功一次一级且跨槽扣4'] = LDHearth.invest(p, 'war') === null && LDHearth.level(p, 'war') === 1 &&
        LDHearth.tinder(p) === 18 && inv.getItem(0).isEmpty() && Number(inv.getItem(35).getCount()) === 18;
      checks['投料不碰其他物品'] = String(inv.getItem(12).id) === 'minecraft:diamond' && Number(inv.getItem(12).getCount()) === 7;
      checks['一级主属性写入实际属性值'] = near(attack.getValue(), baseAttack * (1 + LDHearth.effect('war', 1)));
      checks['第二级扣9且累计13'] = LDHearth.invest(p, 'war') === null && LDHearth.level(p, 'war') === 2 && LDHearth.tinder(p) === 9;

      // 每分支独立玩家，逐节点核到级前后及实际属性值；同属性的多个节点必须独立累加。
      LDHearth.BRANCHES.forEach(function (key) {
        var q = fresh('LDG10a' + key), b = cfg.branches[key];
        b.nodes.forEach(function (node) {
          var target = Number(node.level), suffix = key + '_n' + target;
          setBranch(q, key, target - 1); LDHearth.apply(q);
          checks[key + '节点' + target + '前不生效'] = modifier(q, node.attr, suffix) == null;
          setBranch(q, key, target); LDHearth.apply(q);
          var mod = modifier(q, node.attr, suffix), inst = attribute(q, node.attr);
          var add = 0;
          b.nodes.forEach(function (other) {
            if (String(other.attr) === String(node.attr) && Number(other.level) <= target) add += Number(other.amount);
          });
          var multiplier = String(b.attr) === String(node.attr) ? 1 + LDHearth.effect(key, target) : 1;
          checks[key + '节点' + target + '到级生效'] = mod != null && near(mod.amount(), node.amount) &&
            near(inst.getValue(), (Number(inst.getBaseValue()) + add) * multiplier);
        });
        var before = [];
        [b].concat(b.nodes).forEach(function (row) {
          var inst = attribute(q, row.attr);
          before.push({attr: String(row.attr), value: Number(inst.getValue()), count: Number(inst.getModifiers().size())});
        });
        LDHearth.apply(q); LDHearth.apply(q);
        checks[key + '重复应用不叠加'] = before.every(function (row) {
          var inst = attribute(q, row.attr);
          return near(inst.getValue(), row.value) && Number(inst.getModifiers().size()) === row.count;
        });
        setBranch(q, key, 0); LDHearth.apply(q);
        checks[key + '零级移除全部修饰'] = modifier(q, b.attr, key) == null && b.nodes.every(function (node) {
          return modifier(q, node.attr, key + '_n' + node.level) == null;
        });
      });

      var saved = fresh('LDG10aSave');
      LDHearth.BRANCHES.forEach(function (key, i) { setBranch(saved, key, 5 + i * 5); });
      // 原生玩家 NBT 经压缩文件存读，再加载新玩家；不加载 java.io.File。
      temp = 'kubejs/exported/g10a-player.nbt';
      NBTIO.write(temp, saved.saveWithoutId(new NBT()));
      var restored = fresh('LDG10aLoad');
      restored.load(NBTIO.read(temp));
      LDHearth.apply(restored);
      checks['玩家NBT文件存读保留五分支级数'] = LDHearth.BRANCHES.every(function (key, i) {
        return LDHearth.level(restored, key) === 5 + i * 5;
      });

      var slots = new Chest(p, Text.of('心火炉场景'), 6), st = {page: 'hearth'};
      var gui = {slot: function (x, y, fn) { fn(slots.getSlot(x, y)); }, sync: function () {}};
      LDGui.render(gui, st, p);
      checks['心火页标题'] = String(slots.getSlot(4, 0).getItem().getHoverName().getString()) === '心火炉';
      checks['菜单五分支含当前级效果花费与节点差级'] = LDHearth.BRANCHES.every(function (key, i) {
        var lines = lore(slots.getSlot(2 + i, 1).getItem()), n = LDHearth.level(p, key);
        return contains(lines, '当前 ' + n + ' 级') && contains(lines, cfg.branches[key].label + ' +') &&
          contains(lines, '下一级花费：' + LDHearth.cost(n + 1) + ' 火种') && contains(lines, '还差 ' + (5 - n) + ' 级');
      });
      checks['菜单火种数使用主背包'] = String(slots.getSlot(4, 3).getItem().getHoverName().getString()) === '背包火种：9';
      // 战已2级，升3需16，此时只有9；点击走实际生产回调。
      slots.handleClick(11, Click.PICKUP, 0);
      checks['菜单不足点击不扣料且显示原因'] = LDHearth.level(p, 'war') === 2 && LDHearth.tinder(p) === 9 &&
        contains(lore(slots.getSlot(4, 5).getItem()), '火种不足');
      slots.handleClick(12, Click.PICKUP, 0);
      checks['菜单投魔成功扣4并重绘'] = LDHearth.level(p, 'magic') === 1 && LDHearth.tinder(p) === 5 &&
        contains(lore(slots.getSlot(3, 1).getItem()), '当前 1 级') &&
        String(slots.getSlot(4, 3).getItem().getHoverName().getString()) === '背包火种：5';
      slots.handleClick(31, Click.PICKUP, 0);
      checks['火种计数格无投料动作'] = LDHearth.level(p, 'magic') === 1 && LDHearth.tinder(p) === 5;
      var lowPlayer = fresh('LDG10aLow');
      LDGui.render(gui, st, lowPlayer);
      checks['低火候菜单五格显示门槛差级'] = LDHearth.BRANCHES.every(function (key, i) {
        return contains(lore(slots.getSlot(2 + i, 1).getItem()),
          '火候 ' + cfg.min_level + ' 开炉，还差 ' + (Number(cfg.min_level) - Number(LDLevel.level(lowPlayer))) + ' 级');
      });
      notes['范围'] = '生产属性、主背包扣料、玩家NBT文件存读、生产render与真实槽位点击；无JSON文本断言';
      notes['未测'] = '炉子主手右键开屏与背包恢复端到端、登录重生事件、整服重启、图形客户端观感，交发布卡冒烟';
      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally {
      players.forEach(function (p) { try { p.getAdvancements().stopListening(); } catch (err) { notes['监听清理'] = String(err); } });
      if (temp) {
        try { NBTIO.write(temp, null); } catch (err) { notes['临时文件清理'] = String(err); }
      }
      var left = LDTest.cleanup(server);
      if (left.length) notes['夹具清理'] = left;
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
