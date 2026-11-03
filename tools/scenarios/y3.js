// PHASES: run
// Y3：完整连接玩家、真实背包变化与菜单点击，原生 NBT 存读。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', p = null, restored = null;
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
    var Acc = Java.loadClass('net.minecraft.nbt.NbtAccounter');
    var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    checks['场景执行完成'] = false;
    function run(label, fn) {
      try { fn(); }
      catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    }
    function has(id) { return LDHints.shown(p).indexOf(id) >= 0; }
    function same(a, b) {
      return a.length === b.length && a.every((id, i) => String(id) === String(b[i]));
    }
    function give(id) {
      p.give(Item.of(id));
      // KubeJS 的库存事件来自 ContainerListener；当场广播，不等待下一次同步。
      p.inventoryMenu.broadcastChanges();
    }
    function open(page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page);
      if (!p.containerMenu.data) throw Error('没有生成提示菜单');
      return p.containerMenu.data;
    }
    function item(g, x, y) { return g.getSlot(x, y).getItem(); }
    function name(g, x, y) { return String(item(g, x, y).getHoverName().getString()); }
    function lore(g, x, y) {
      var rows = [], component = item(g, x, y).get(Components.LORE);
      if (component) {
        var it = component.lines().iterator();
        while (it.hasNext()) rows.push(String(it.next().getString()));
      }
      return rows;
    }
    function click(x, y) { p.containerMenu.clicked(y * 9 + x, 0, Click.PICKUP, p); }
    try {
      p = LDTest.online(server);
      p.getInventory().clearContent();
      p.inventoryMenu.broadcastChanges();
      p.persistentData.putString('ld_hints', '');
      run('空记录', function () {
        var g = open('hints');
        checks['空记录页标题与占位'] = name(g, 4, 0) === '提示记录' && name(g, 4, 2) === '还没收到提示';
        click(0, 5);
        checks['提示页返回指南书'] = name(g, 4, 0) === '指南书';
        checks['指南书入口显示零条'] = name(g, 4, 4) === '提示记录' && lore(g, 4, 4).indexOf('已收到 0 条') >= 0;
        p.doCloseContainer();
      });
      run('真实背包首次与去重', function () {
        give('kubejs:tinder');
        var before = LDHints.shown(p);
        checks['给火种通过库存事件记录hint_tinder'] = before.length === 1 && String(before[0]) === 'hint_tinder';
        give('kubejs:tinder');
        var hint = LDHints.cfg.hints.filter(h => h.id === 'hint_tinder')[0];
        checks['重复物品与直接触发均不重复记或弹'] = same(before, LDHints.shown(p)) && LDHints.fire(p, hint) === false;
      });
      run('冷却内记录', function () {
        var started = Date.now(), before = LDHints.shown(p).length;
        give('kubejs:mark_bone');
        give('kubejs:mark_rot');
        checks['冷却内连续两种物品都记录'] = Date.now() - started < Number(LDHints.cfg.cooldown_seconds) * 1000 &&
          has('hint_mark_bone') && has('hint_mark_rot') && LDHints.shown(p).length === before + 2;
      });
      run('升级与进度', function () {
        LDHints.onLevel(p, 9, 10);
        checks['跨过十级收到水轮提示'] = has('hint_lv10');
        var before = LDHints.shown(p);
        LDHints.onLevel(p, 10, 10);
        checks['不升级不新增提示'] = same(before, LDHints.shown(p));
        LDHints.onAdvancement(p, 'minecraft:story/enter_the_nether');
        checks['下界进度记录提示'] = has('hint_nether');
        LDHints.onLevel(p, 59, 60);
        checks['同级两条提示都记录'] = has('hint_lv60_museum') && has('hint_lv60_hearth');
      });
      run('菜单内容与聊天命令入口', function () {
        var g = open('hints'), hint = LDHints.cfg.hints.filter(h => h.id === 'hint_tinder')[0];
        checks['提示页标题第一格与两行正文'] = name(g, 4, 0) === '提示记录' && name(g, 1, 1) === String(hint.title) &&
          same(lore(g, 1, 1), hint.lines);
        g = open('books');
        checks['指南书提示入口显示真实条数'] = name(g, 4, 4) === '提示记录' &&
          lore(g, 4, 4).indexOf('已收到 ' + LDHints.shown(p).length + ' 条') >= 0;
        click(4, 4);
        checks['入口真实点击进入提示页'] = name(g, 4, 0) === '提示记录';
        p.doCloseContainer();
        var result = server.getCommands().getDispatcher().execute('ldhints', p.createCommandSourceStack());
        checks['玩家命令可打开提示记录'] = Number(result) === 1 && !!p.containerMenu.data && name(p.containerMenu.data, 4, 0) === '提示记录';
        p.doCloseContainer();
      });
      run('提示翻页', function () {
        // 依次触发剩余配置，保留实际收到顺序，覆盖25条的第二页。
        LDHints.cfg.hints.forEach(h => LDHints.fire(p, h));
        var ids = LDHints.shown(p), byId = {};
        LDHints.cfg.hints.forEach(h => { byId[h.id] = h; });
        var g = open('hints');
        checks['第一页按收到顺序展示21条'] = ids.slice(0, 21).every((id, i) =>
          name(g, 1 + i % 7, 1 + Math.floor(i / 7)) === String(byId[id].title));
        click(7, 4);
        checks['下一页正确展示余下条目'] = ids.slice(21).every((id, i) =>
          name(g, 1 + i % 7, 1 + Math.floor(i / 7)) === String(byId[id].title));
        click(1, 4);
        checks['上一页恢复首条'] = name(g, 1, 1) === String(byId[ids[0]].title);
        p.doCloseContainer();
      });
      run('原生存盘重建', function () {
        var before = LDHints.shown(p), path = 'scenario-tmp/y3-player.dat';
        IO.writeCompressed(p.saveWithoutId(new NBT()), path);
        // 存读沿用公用夹具；新对象只核数据，不需要第二条网络连接。
        restored = LDTest.player(server, 'LDY3Reload', p.getGameProfile());
        restored.load(IO.readCompressed(path, Acc.unlimitedHeap()));
        checks['原生存盘重建后提示ID和顺序保留'] = same(before, LDHints.shown(restored));
        checks['存读后重复触发仍返回false'] = LDHints.fire(restored, LDHints.cfg.hints[0]) === false && same(before, LDHints.shown(restored));
        notes['提示记录'] = {count: before.length, ids: before.map(id => String(id))};
      });
      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally {
      [p, restored].forEach(function (q) {
        if (!q) return;
        try {
          if (q.containerMenu !== q.inventoryMenu) q.doCloseContainer();
          q.getAdvancements().stopListening();
        } catch (err) { notes['玩家清理异常'] = String(err); }
      });
      notes['夹具清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
