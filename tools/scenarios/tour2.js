// PHASES: run
// 玩家视角巡览二：按玩家的点法点菜单，记录点完屏幕上多出来的字（状态行）。
// 只读＋卖一次腐肉换铜，不改世界数据。产物 test-server/kubejs/exported/tour2.json。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', out = {};
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
    var p = null;
    var open = function (page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page);
      if (!p.containerMenu.data) throw Error('没有生成真实 CustomChestMenu：' + page);
      return p.containerMenu;
    };
    var loreOf = function (st) {
      var v = st.get(Components.LORE), a = [];
      if (v) { var it = v.lines().iterator(); while (it.hasNext()) a.push(String(it.next().getString())); }
      return a;
    };
    var dump = function () {
      var rows = [];
      for (var y = 0; y < 6; y++) for (var x = 0; x < 9; x++) {
        var st = p.containerMenu.data.getSlot(x, y).getItem();
        if (st.isEmpty()) continue;
        var nm = String(st.getHoverName().getString());
        if (nm.trim() === '') continue;
        rows.push('(' + x + ',' + y + ') ' + nm + (loreOf(st).length ? ' ‖ ' + loreOf(st).join(' / ') : ''));
      }
      return rows;
    };
    var coins = function () {
      var n = 0, inv = p.getInventory();
      for (var i = 0; i < 36; i++) {
        var s = inv.getItem(i);
        if (String(s.id) === 'kubejs:copper_coin') n += s.getCount();
      }
      return n;
    };
    var step = function (label, page, x, y, before) {
      try {
        open(page);
        if (before) before();
        p.containerMenu.clicked(y * 9 + x, 0, Click.PICKUP, p);
        out[label] = {page: page, click: [x, y], screen: dump(), coins: coins()};
        checks[label] = true;
      } catch (err) { checks[label] = false; notes[label] = String(err); }
    };
    try {
      p = LDTest.player(server, 'LDtester2');
      step('委托_空手交牧场皮革', 'orders', 1, 1);
      step('商店_买不起回城卷轴', 'shop', 3, 3);
      step('卖_腐肉', 'shop_sell', 1, 1, function () { p.give(Item.of('minecraft:rotten_flesh', 32)); });
      step('商店_只有2铜买卷轴', 'shop', 3, 3);
      step('心火炉_没有火种', 'hearth', 2, 1);
      step('主页_点下一步', 'main', 2, 1);
      step('领地_认领脚下', 'claim', 3, 2);
      try { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); } catch (err) {}
      try { LDTest.cleanup(server); } catch (err) { notes['清理'] = String(err); }
    } catch (err) { error = String(err); }
    JsonIO.write('kubejs/exported/tour2.json', out);
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
