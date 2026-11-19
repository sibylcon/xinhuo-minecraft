// PHASES: setup,wait:3,run,wait:4,finish
// 主线二 · 批次 2C 短平快真机点火：XH6/HX1/HX6（猎场分区与异兽志）、DS2/DS4（地牢与试炼密室）、AC1/AE1/AT1/FS1/EM1/EC1/EP1/ER1（高阶讨伐/勘探/远征整备与耗材UI）
var Ignite2C = {error: ''};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, w = server.overworld(), checks = {}, notes = {}, error = '';
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var RegionRules = Java.loadClass('cn.xinhuo.region.RegionRules');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');

      try {
        if (phase === 'setup') {
          w.setChunkForced(-1000 >> 4, -1000 >> 4, true);
          var Pos = Java.loadClass('net.minecraft.core.BlockPos'), Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
          w.setBlockAndUpdate(new Pos(-1001, 219, -1001), Blocks.STONE.defaultBlockState());
          w.setBlockAndUpdate(new Pos(-1000, 219, -1000), Blocks.STONE.defaultBlockState());
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          var conn = carrier.connection.getConnection();
          var fresh = LDTest.player(server, 'Ignite2CP');
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          server.getPlayerList().placeNewPlayer(conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          fresh.setGameMode(GameType.SURVIVAL);
          fresh['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](w, -1000.5, 220, -1000.5, 0, 0);
          Ignite2C.p = fresh;
          var p = fresh;
          checks['隔离生存玩家上线'] = !!p && !p.isCreative();
        } else if (phase === 'run') {
          var p = Ignite2C.p;

          // 1) XH6 / HX1 / HX6 / AT1：猎场分区、RegionRules、异兽志、旅途预览
          var Pos = Java.loadClass('net.minecraft.core.BlockPos');
          var huntDim = server.getLevel('liandong:hunting');
          var land = XHHunting.landing('hunting_1');
          var posInfo = XHHunting.area(huntDim, new Pos(Math.floor(land.x), Math.floor(land.y), Math.floor(land.z) + 30));
          var sect = XHHunting.sector(posInfo, new Pos(Math.floor(land.x), Math.floor(land.y), Math.floor(land.z) + 30));
          var services = ['hunting_1', 'hunting_2', 'hunting_3', 'hunting_4', 'hunting_5'].map(k => LDServices.preview(p, k));
          XHBestiary.list(p);
          XHBestiary.plan(p, 1);
          LDGui.open(p, 'handbook_hunting');
          p.doCloseContainer();
          checks['XH6_HX1_HX6_AT1_猎场定位与异兽志正常'] = !!huntDim && !!land && !!posInfo && services.length === 5 && typeof RegionRules.regionAt === 'function';
          notes['hunting'] = {land: land, areaId: posInfo ? posInfo.id : null, sectCount: sect ? sect.length : 0};

          // 2) DS2 / DS4：试炼密室与地牢研究/战斗模块加载及 UI
          var hasDungeon = typeof XHTrialDungeon !== 'undefined' && typeof XHDungeonStudy !== 'undefined' && typeof XHDungeonCombat !== 'undefined';
          ['challenge', 'field_atlas', 'field_atlas_publication'].forEach(function (pg) {
            LDGui.open(p, pg);
            p.doCloseContainer();
          });
          checks['DS2_DS4_试炼密室与图志UI无异常'] = hasDungeon && typeof XHTrialDungeon.start === 'function';

          // 3) AC1 / AE1：高阶讨伐门配方 JSON 加载与指南页
          var rHigh = JsonIO.read('kubejs/data/liandong/recipe/gateways/expedition_high_pressure.json');
          var rExt = JsonIO.read('kubejs/data/liandong/recipe/gateways/expedition_extract_second.json');
          ['handbook_magic_bow', 'handbook_magic_ink', 'handbook_magic_growth'].forEach(function (pg) {
            LDGui.open(p, pg);
            p.doCloseContainer();
          });
          checks['AC1_AE1_讨伐配方与高阶页面有效'] = !!rHigh && !!rExt && !Item.of('gateways:gate_pearl').isEmpty();

          // 4) FS1：实地勘探模块方法与重置安全
          XHFieldSurvey.epoch(server);
          var hasSurvey = typeof XHFieldSurvey.begin === 'function' && typeof XHFieldSurvey.beginFormal === 'function' && typeof XHFieldSurvey.extract === 'function';
          checks['FS1_实地勘探模块接口完整'] = hasSurvey;

          // 5) EM1 / EC1 / EP1 / ER1：远征整备、耗材/扩距/分流/回收 UI 与只读采样
          var epTargets = XHExpeditionPreparation.targets;
          var epBefore = XHExpeditionPreparation.view(p);
          XHExpeditionPreparation.select(p, epTargets[0].id);
          var epView = XHExpeditionPreparation.view(p);
          ['expedition_preparation', 'expedition_consumables', 'expedition_utility_choices', 'expedition_decisions', 'salvage_production'].forEach(function (pg) {
            LDGui.open(p, pg);
            var n = Number(Menus.slotCount(p));
            if (n <= 0) throw Error('UI 未打开 ' + pg);
            p.doCloseContainer();
          });
          XHExpeditionPreparation.cancel(p);
          checks['EM1_EC1_EP1_ER1_远征整备采样与UI完整'] = Array.isArray(epTargets) && epTargets.length > 0 && epBefore === null && !!epView && !!epView.target;
          notes['EP1'] = {targets: epTargets.map(t => t.id), selected: epView ? epView.target.id : null};
        } else if (phase === 'finish') {
          if (Ignite2C.p && server.getPlayerList().getPlayers().contains(Ignite2C.p)) server.getPlayerList().remove(Ignite2C.p);
          notes['清理'] = LDTest.cleanup(server);
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        try { LDTest.cleanup(server); } catch (_) {}
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));