// PHASES: run
// 玩家视角内容巡览：用原生玩家把联动菜单每一页打开，逐格记录玩家会看到的物品名与说明。
// 只为「读得懂吗、下一步在哪」取证；不改任何数据。产物 test-server/kubejs/exported/tour.json。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', out = {};
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var open = function (p, page) {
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
    var dump = function (p, page) {
      var menu = open(p, page), rows = [];
      for (var y = 0; y < 6; y++) for (var x = 0; x < 9; x++) {
        var st = menu.data.getSlot(x, y).getItem();
        if (st.isEmpty()) continue;
        var nm = String(st.getHoverName().getString());
        if (nm.trim() === '') continue;
        rows.push({x: x, y: y, name: nm, id: String(st.id), count: st.getCount(), lore: loreOf(st)});
      }
      return rows;
    };
    var pages = ['main', 'next', 'profile', 'skills', 'orders', 'shop', 'shop_sell', 'travel', 'homes',
      'tools', 'bosses', 'gates', 'collections', 'museum', 'epoch', 'hearth', 'calendar', 'top',
      'players', 'team', 'claim', 'hints', 'atlas', 'challenge', 'social', 'books', 'hub_warp', 'hub_plot',
      'isle_fishing', 'isle_farming', 'isle_husbandry', 'isle_mining', 'isle_engineering', 'isle_arcana',
      'col_mining', 'col_engineering', 'col_farming', 'col_combat', 'col_fishing', 'col_husbandry', 'col_points',
      'museum_food', 'museum_fish', 'museum_spell', 'museum_relic', 'museum_creature'];
    try {
      var p = LDTest.player(server, 'LDtester');
      var ok = 0;
      pages.forEach(function (pg) {
        try { out[pg] = dump(p, pg); ok++; }
        catch (err) { out[pg] = []; notes['页面异常 ' + pg] = String(err); }
      });
      checks['菜单页可打开'] = ok === pages.length;
      notes['页数'] = pages.length;
      notes['可打开页数'] = ok;
      try { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); } catch (err) {}
      try { LDTest.cleanup(server); } catch (err) { notes['清理'] = String(err); }
    } catch (err) { error = String(err); }
    JsonIO.write('kubejs/exported/tour.json', out);
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
