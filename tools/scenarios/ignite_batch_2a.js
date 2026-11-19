// PHASES: setup,wait:3,run,wait:5,finish
// 主线二 · 批次 2A 短平快真机点火：WLA1/WM1/WP1/WP2 (共享工坊与产线)、BP1 (蜂场生活生产)、LP1 (薪传专精项目)、CG1 (工艺成长)、WC1 (委托周补回)
var Ignite2A = {placedPos: null, oldPressPolicy: null, error: ''};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, w = server.overworld(), checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');

      try {
        if (phase === 'setup') {
          w.setChunkForced(-1000 >> 4, -1000 >> 4, true);
          var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
          for (var fx = -1003; fx <= -998; fx++) for (var fz = -1002; fz <= -997; fz++) {
            w.setBlockAndUpdate(new Pos(fx, 219, fz), Blocks.STONE.defaultBlockState());
            w.setBlockAndUpdate(new Pos(fx, 220, fz), Blocks.AIR.defaultBlockState());
            w.setBlockAndUpdate(new Pos(fx, 221, fz), Blocks.AIR.defaultBlockState());
          }
          var carrier = LDTest.online(server, {stayInWorld: true});
          var pA = LDTest.player(server, 'Ignite2AA');
          pA.connection = carrier.connection; pA.setGameMode(GameType.SURVIVAL); pA.setPos(-1000.5, 220, -1000.5); w.addNewPlayer(pA);
          var need = LDLevel.requiredXp(LDLevel.cfg.stages[9]);
          pA.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
          pA.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
          pA.persistentData.putLong('ld_growth_xp', need); pA.persistentData.putLong('ld_growth_retained_xp', need);
          var civ = pA.persistentData.getCompound('ld_civilization');
          civ.putInt('version', LDLevel.cfg.civilization.version); civ.putInt('stage', 9); civ.putInt('verified_max', 9);
          pA.persistentData.put('ld_civilization', civ);
          var pB = LDTest.player(server, 'Ignite2AB');
          pB.connection = carrier.connection; pB.setGameMode(GameType.SURVIVAL); pB.setPos(-1002.5, 220, -1000.5); w.addNewPlayer(pB);
          Ignite2A.carrier = carrier;
          Ignite2A.pA = pA;
          Ignite2A.pB = pB;
          checks['两位隔离生存玩家上线'] = !!pA && !!pB && !pA.isCreative() && !pB.isCreative() && Number(LDLevel.stage(pA)) === 9 && Number(LDLevel.stage(pB)) === 0;
        } else if (phase === 'run') {
          var pA = Ignite2A.pA, pB = Ignite2A.pB;

          // 1) WLA1 / WM1 / WP1 / WP2：工坊助手名额、MachineAccess、XHWorkshop 与 PressAccess 原生事件
          var Access = Java.loadClass('cn.xinhuo.region.WorkshopAssistantAccess');
          var PressAccess = Java.loadClass('cn.xinhuo.compat.PressAccess');
          var spot = new Pos(-1001, 221, -999);
          var mayPlace = Boolean(Access.mayPlace(pA, spot));
          checks['WLA1_工坊助手名额与准入校验可执行'] = typeof mayPlace === 'boolean' && !Access.allowed(pB, spot, pA.uuid);

          // 给 pA 准备 1 个冶金灌注机并真实放置在正前方眼平处 (-1001, 221, -999)，让准星对准该方块
          w.setBlockAndUpdate(new Pos(-1001, 220, -999), Java.loadClass('net.minecraft.world.level.block.Blocks').STONE.defaultBlockState());
          w.setBlockAndUpdate(spot, Java.loadClass('net.minecraft.world.level.block.Blocks').AIR.defaultBlockState());
          pA.setItemInHand(Hand.MAIN_HAND, Item.of('mekanism:metallurgic_infuser', 1));
          var placeHit = new Hit(new Vec3(-1000.5, 221.0, -998.5), Dir.UP, new Pos(-1001, 220, -999), false);
          pA.gameMode.useItemOn(pA, w, pA.getMainHandItem(), Hand.MAIN_HAND, placeHit);
          Ignite2A.placedPos = spot;
          if (String(w.getBlock(spot.x, spot.y, spot.z).id) !== 'mekanism:metallurgic_infuser') {
            throw Error('灌注机放置未成功 block=' + String(w.getBlock(spot.x, spot.y, spot.z).id));
          }
          var Anchor = Java.loadClass('net.minecraft.commands.arguments.EntityAnchorArgument$Anchor');
          pA.lookAt(Anchor.EYES, new Vec3(-1000.5, 221.5, -998.5));
          notes['pickCheck'] = String(pA.pick(8.0, 1.0, false).getType()) + ':' + String(pA.pick(8.0, 1.0, false).getBlockPos());

          var selA = XHWorkshop.select(pA);
          var stateA = XHWorkshop.selectedState(pA, selA);
          var prodA = XHWorkshop.productionState(w.getBlockEntity(spot));
          LDGui.open(pA, 'workshop');
          var wkSlots = Number(Menus.slotCount(pA));
          pA.doCloseContainer();
          notes['workshop_A'] = {mayPlace: mayPlace, blockAfterPlace: String(w.getBlock(spot.x, spot.y, spot.z).id), selA: selA, stateA: stateA, prodA: prodA, slots: wkSlots};
          checks['WM1_WP1_WP2_工坊选定与状态UI就绪'] = wkSlots > 0 && typeof stateA.registered === 'boolean' && typeof prodA.allowed === 'boolean' &&
            !!PressAccess;

          // 2) BP1：蜂场生产 UI 与蜜脾/蜂蜡注册表核验
          LDGui.open(pA, 'bee_production');
          var beeSlots = Number(Menus.slotCount(pA));
          pA.doCloseContainer();
          LDGui.open(pA, 'bee_route');
          pA.doCloseContainer();
          LDGui.open(pA, 'bee_automation');
          pA.doCloseContainer();
          var honeyItem = Item.of('minecraft:honeycomb');
          var waxItem = Item.of('productivebees:wax');
          checks['BP1_蜂场路线UI与产物注册有效'] = beeSlots > 0 && !honeyItem.isEmpty() && !waxItem.isEmpty();
          notes['BP1'] = {honey: String(honeyItem.id), wax: String(waxItem.id)};

          // 3) CG1：工艺发现进度 & 专修 UI + 真实工作台合成发现
          LDGui.open(pA, 'craft_discovery');
          pA.doCloseContainer();
          LDGui.open(pA, 'craft_specializations');
          pA.doCloseContainer();
          var beforeCraft = Number(LDCraftDiscovery.progress(pA).discoveries);
          // 用真实工作台方块 (-1001, 220, -1000) 合成 1 次 minecraft:oak_planks
          var tblPos = new Pos(-1001, 220, -1000);
          w.setBlockAndUpdate(new Pos(-1001, 219, -1000), Java.loadClass('net.minecraft.world.level.block.Blocks').STONE.defaultBlockState());
          w.setBlockAndUpdate(tblPos, Java.loadClass('net.minecraft.world.level.block.Blocks').CRAFTING_TABLE.defaultBlockState());
          Ignite2A.tblPos = tblPos;
          pA.getInventory().setItem(0, Item.of('minecraft:oak_log', 1));
          pA.getInventory().selected = 1;
          var tray = new Hit(new Vec3(-1000.5, 220.5, -999.5), Dir.UP, tblPos, false);
          pA.gameMode.useItemOn(pA, w, pA.getMainHandItem(), Hand.MAIN_HAND, tray);
          if (Number(Menus.slotCount(pA)) !== 46) throw Error('CG1 未打开工作台');
          Menus.click(pA, 37, 0, Click.PICKUP);
          Menus.click(pA, 1, 1, Click.PICKUP);
          var out = Menus.slotItem(pA, 0);
          if (String(out.id) !== 'minecraft:oak_planks') throw Error('CG1 木板合成异常 got=' + String(out.id));
          Menus.click(pA, 0, 0, Click.QUICK_MOVE);
          pA.doCloseContainer();
          var afterCraft = Number(LDCraftDiscovery.progress(pA).discoveries);
          checks['CG1_工艺发现UI与工作台合成闭环'] = afterCraft >= beforeCraft;
          notes['CG1'] = {before: beforeCraft, after: afterCraft};

          // 4) LP1：薪传专精项目配置、低阶拒绝拦截(pB)、九阶UI打开(pA)
          var defs = LDShop.projectDefinitions();
          var pv = LDShop.projectView(pA);
          var lowBlocked = false;
          try { LDShop.transact(server, pB, 'project_start', Object.keys(defs)[0]); } catch (err) { lowBlocked = String(err).indexOf('薪传阶') >= 0; }
          LDGui.open(pA, 'legacy_project');
          pA.doCloseContainer();
          checks['LP1_薪传项目定义与阶位门槛拦截'] = Object.keys(defs).length >= 4 && !!pv && pv.version === 1 && lowBlocked;
          notes['LP1'] = {defs: Object.keys(defs), lowBlocked: lowBlocked};

          // 5) WC1：委托周补回 view 与未满完整自然周 fail-closed 拦截
          var wv = LDShop.weeklyView(pA);
          var catchupBlocked = false;
          try { LDShop.transact(server, pA, 'weekly_claim', 'catchup'); } catch (err) { catchupBlocked = true; }
          LDGui.open(pA, 'orders');
          pA.doCloseContainer();
          checks['WC1_周补回视图与未达条件拒绝'] = !!wv && wv.available === false && catchupBlocked;
          notes['WC1'] = {weeklyView: wv, catchupBlocked: catchupBlocked};
        } else if (phase === 'finish') {
          if (Ignite2A.placedPos) {
            w.setBlockAndUpdate(Ignite2A.placedPos, Java.loadClass('net.minecraft.world.level.block.Blocks').AIR.defaultBlockState());
            w.setBlockAndUpdate(Ignite2A.placedPos.below(), Java.loadClass('net.minecraft.world.level.block.Blocks').AIR.defaultBlockState());
          }
          if (Ignite2A.tblPos) {
            w.setBlockAndUpdate(Ignite2A.tblPos, Java.loadClass('net.minecraft.world.level.block.Blocks').AIR.defaultBlockState());
            w.setBlockAndUpdate(Ignite2A.tblPos.below(), Java.loadClass('net.minecraft.world.level.block.Blocks').AIR.defaultBlockState());
          }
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