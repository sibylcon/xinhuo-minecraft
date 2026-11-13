// PHASES: run
// Y11b：真实连接玩家查看菜单说明、逐级正文覆盖与收藏补位。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', p = null;
    var C = Java.loadClass('net.minecraft.core.component.DataComponents');
    var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_menu.json')));
    var oldReady = LDLevel.snapshot.ready, originalLevel = LDLevel.level, originalInfo = LDCollections.info;
    function lore(stack) {
      var rows = [], c = stack.get(C.LORE);
      if (c) { var it = c.lines().iterator(); while (it.hasNext()) rows.push(String(it.next().getString())); }
      return rows;
    }
    function open(page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page); return p.containerMenu.data;
    }
    function item(g, x, y) { return g.getSlot(x, y).getItem(); }
    function contains(label, stack, rows) {
      var actual = lore(stack);
      checks[label] = rows.every(function (r) { return actual.indexOf(String(r)) >= 0; });
    }
    function level(lv) {
      p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
      p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
      p.persistentData.putLong('ld_growth_xp',0); p.persistentData.putLong('ld_legacy_xp',0); p.persistentData.putLong('ld_growth_retained_xp',0);
      var raw=Number(LDLevel.xp(p));
      p.persistentData.putLong('ld_growth_retained_xp',Math.max(0,Number(LDLevel.requiredXp(lv))-raw));
      p.persistentData.putInt('liandong_level_claimed',9999); LDLevel.refresh(p);
      if(Number(LDLevel.level(p))!==lv) throw Error('火候夹具不符：'+lv);
    }
    try {
      p = LDTest.online(server); LDLevel.snapshot.ready = true;
      p.getInventory().clearContent(); LDGui.giveMenu(p);
      contains('菜单物品写明右键', p.getInventory().getItem(8), cfg.cell_notes.menu_item);
      for (var lv = 1; lv <= 100; lv++) {
        level(lv);
        var steps = LDGui.nextSteps(p);
        checks['火候'+lv+'三类均有不同落点'] = steps.length===3 && steps.every(function(v){return !!v.page;}) &&
          steps[0].page!==steps[1].page && steps[0].page!==steps[2].page && steps[1].page!==steps[2].page;
        if ([1, 10, 30, 60, 100].indexOf(lv) >= 0) {
          var g = open('next');
          steps.forEach(function (s, i) {
            contains('火候' + lv + '第' + (i + 1) + '格说明', item(g, 2 + i * 2, 2), cfg.cell_notes.next_page[s.page] || []);
          });
          p.doCloseContainer();
        }
      }
      var g = open('atlas');
      contains('收藏空手指路', item(g, 2, 2), cfg.cell_notes.atlas_empty.collect);
      contains('典藏空手指路', item(g, 6, 2), cfg.cell_notes.atlas_empty.museum);
      g = open('social');
      [['players',2],['team',3],['claim',5]].forEach(function (a) {
        contains('伙伴入口' + a[0], item(g,a[1],2),cfg.cell_notes.social[a[0]]);
      });
      g = open('main');
      checks['首页挑战不重复月相'] = lore(item(g,5,1)).join('').indexOf('今晚') < 0;
      g = open('challenge');
      checks['挑战首格讨伐门'] = String(item(g,2,2).getHoverName().getString()) === '讨伐门';
      var clocks = 0;
      for (var y=0;y<6;y++) for (var x=0;x<9;x++) if (String(item(g,x,y).id)==='minecraft:clock') clocks++;
      checks['挑战只一处日历入口'] = clocks === 1;
      p.doCloseContainer();
      // 没有本级正文时收藏才占格，读不到仍给有效落点和固定兜底。
      LDLevel.level = function () { return 10000; };
      LDCollections.info = function () { throw Error('场景模拟收藏不可读'); };
      if (LDLevel.level === originalLevel || LDCollections.info === originalInfo) throw Error('无法替换夹具函数');
      var fallback = LDGui.nextSteps(p);
      checks['收藏不可读时保留三类和有效落点'] = fallback.length === 3 && fallback[1].id === 'collection_unread' && fallback[1].page === 'collections' && fallback.every(function (s) { return !!s.page; });
      notes['补位'] = fallback.map(function (s) { return s.id + ':' + s.page; });
      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally {
      LDLevel.level = originalLevel; LDCollections.info = originalInfo; LDLevel.snapshot.ready = oldReady;
      if (p) { try { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); p.getAdvancements().stopListening(); } catch (err) { notes['清理异常'] = String(err); } }
      notes['夹具清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
