// PHASES: setup,wait:2,m2_1,wait:2,m2_2,wait:2,finish
// F51 阶段2（M2-1 / M2-2 / M2-3 综合真机点火与验证）：
// 1) M2-1：周维护保持关闭不硬控；3-6阶晋升（扣料扣币+缺条件拦截+防重）；猎场 II-VI 安全区/刷怪/跨阶拦截；
//    强化石 I-VI 累计保底（+1~+3必成，+4~+6失败累计并达上限必定成功）；中期讨伐门与下界/暮色/地下花园准入与探索；
// 2) M2-2：新增资源世界 liandong:resource（边界4000、中心保护禁破坏/放置/刷怪/免伤、禁床锚设家、地形错开、传送入口）；
// 3) M2-3：中期收购订单与新增传送服务（resource_world/public_spawn）。
var F51Stage2M2 = {pA: null};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, w = server.overworld(), checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var ResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey');
      var Height = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
      var BlockSnapshot = Java.loadClass('net.neoforged.neoforge.common.util.BlockSnapshot');
      var PlaceEvent = Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$EntityPlaceEvent');
      var BreakEvent = Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$BreakEvent');

      function req(name, ok) { checks[name] = !!ok; if (!ok) throw Error('断言失败: ' + name); }
      function findLevel(dimId) {
        var found = null;
        server.getAllLevels().forEach(lv => { if (String(lv.dimension) === dimId) found = lv; });
        return found;
      }
      function setStage(p, stg, lv) {
        var need = LDLevel.requiredXp(lv);
        p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        p.persistentData.putLong('ld_growth_xp', need);
        p.persistentData.putLong('ld_growth_retained_xp', need);
        var civ = p.persistentData.getCompound('ld_civilization');
        civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', stg);
        civ.putInt('verified_max', stg);
        p.persistentData.put('ld_civilization', civ);
        LDLevel.refresh(p);
      }
      function setGrowthLevel(p, lv) {
        var need = LDLevel.requiredXp(lv);
        p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        p.persistentData.putLong('ld_growth_xp', need);
        p.persistentData.putLong('ld_growth_retained_xp', need);
        LDLevel.refresh(p);
      }
      function give(p, id, count) {
        var left = count;
        while (left > 0) {
          var take = Math.min(64, left);
          p.getInventory().add(Item.of(id, take));
          left -= take;
        }
      }
      function clearInv(p) { p.getInventory().clearContent(); }
      function giveCoins(p, copper) {
        var gold = Math.floor(copper / 100);
        var rem = copper % 100;
        if (gold > 0) give(p, 'lightmanscurrency:coin_gold', gold);
        if (rem > 0) give(p, 'lightmanscurrency:coin_copper', rem);
      }
      function markResearch(p, id) {
        var root = p.persistentData.getCompound('ld_research');
        var proof = root.getCompound(id);
        proof.putBoolean('completed', true);
        proof.putInt('version', LDLevel.cfg.civilization.version);
        proof.putString('player', String(p.uuid));
        proof.putString('research', id);
        proof.putString('kind', LDLevel.cfg.growth.evidence_kind);
        proof.putString('receipt', 'xh7:test_' + id);
        root.put(id, proof);
        p.persistentData.put('ld_research', root);
      }
      function markTrial(p, target) {
        var rule = LDLevel.cfg.civilization.promotions[String(target)];
        var ledgerKey = target === 5 ? 'xh_stage6_trial_v1' : target === 4 ? 'xh_stage5_trial_v1' : target === 3 ? 'xh_stage4_trial_v1' : 'xh14_trial_hunting_2_v1';
        var root = p.server.persistentData.getCompound(ledgerKey);
        var user = root.getCompound(String(p.uuid));
        user.putBoolean('exploration', true);
        user.putString('exploration_rule', 'xh6:walk_v1');
        if (target === 3) user.putBoolean('nether_walk_v1', true);
        var kills = user.getCompound('kills');
        var reqKills = Number(rule.trial_criteria.kills || 1);
        for (var k = 0; k < reqKills; k++) kills.putBoolean('test_mob_' + k, true);
        user.put('kills', kills);
        root.put(String(p.uuid), user);
        p.server.persistentData.put(ledgerKey, root);
      }
      function countInv(p, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var st = p.getInventory().getItem(i);
          if (!st.isEmpty() && String(st.id) === id) n += Number(st.getCount());
        }
        return n;
      }

      try {
        if (phase === 'setup') {
          var cA = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          var connA = cA.connection.getConnection();
          server.getPlayerList().remove(cA);
          var pA = LDTest.player(server, 'F51M2Main');
          pA.persistentData.putBoolean('ld_hub_seen', true);
          server.getPlayerList().placeNewPlayer(connA, pA, Cookie.createInitial(pA.getGameProfile(), false));
          pA.persistentData.putBoolean('ld_hub_seen', true);
          pA.setGameMode(GameType.SURVIVAL);
          w.setChunkForced(280 >> 4, 280 >> 4, true);
          var resSetupLv = findLevel('liandong:resource');
          if (resSetupLv && typeof XHResourceWorld !== 'undefined') XHResourceWorld.ensureReady(resSetupLv);
          F51Stage2M2.pA = pA;
          req('setup_player_ready', !!pA);
          req('setup_resource_dim_loaded', !!resSetupLv);
        } else if (phase === 'm2_1') {
          var playersR = server.getPlayerList().getPlayers();
          var pA = F51Stage2M2.pA || server.getPlayerList().getPlayerByName('LDTest') || (playersR.size() > 0 ? playersR.get(0) : null);
          req('run_player_present', !!pA);

          req('maintenance_disabled', typeof XHMaintenance !== 'undefined' && XHMaintenance.isDisabled(XHMaintenance.token()));

          setStage(pA, 1, 25);
          clearInv(pA);
          var qFail = XHPromotion.quote(pA);
          var blocked = false;
          try { LDShop.transact(server, pA, 'promotion', qFail.id); } catch (err) { blocked = true; }
          req('promo_3_missing_blocked', blocked);

          [2, 3, 4, 5].forEach(target => {
            var rule = LDLevel.cfg.civilization.promotions[String(target)];
            setGrowthLevel(pA, rule.level);
            markResearch(pA, rule.research_any[0]);
            markTrial(pA, target);
            clearInv(pA);
            rule.items.forEach(it => give(pA, it.id, it.count));
            giveCoins(pA, rule.coins + 20);
            var balBefore = LDShop.balance(LDShop.snapshot(pA));
            var q = XHPromotion.quote(pA);
            LDShop.transact(server, pA, 'promotion', q.id);
            req('promo_stage_' + (target + 1) + '_ok', LDLevel.stage(pA) === target);
            req('promo_stage_' + (target + 1) + '_coins', LDShop.balance(LDShop.snapshot(pA)) === balBefore - rule.coins);
            req('promo_stage_' + (target + 1) + '_evidence', LDLevel.validStageEvidence(pA, target));
            var dupBlocked = false;
            try { LDShop.transact(server, pA, 'promotion', q.id); } catch (err) { dupBlocked = true; }
            req('promo_stage_' + (target + 1) + '_no_dup', dupBlocked);
          });

          var huntLv = findLevel('liandong:hunting');
          req('hunting_level_exists', !!huntLv);
          var hCoords = {
            hunting_2: [128, 64, 0],
            hunting_3: [0, 64, -1152],
            hunting_4: [0, 64, 1152],
            hunting_5: [2176, 64, 0],
            hunting_6: [-2176, 64, 0]
          };
          Object.keys(hCoords).forEach(rk => {
            var c = hCoords[rk];
            var found = XHHunting.area(huntLv, new Pos(c[0], c[1], c[2]));
            req('hunting_region_' + rk + '_match', !!found && found.id === rk);
            req('hunting_safe_' + rk, XHHunting.safe(huntLv, new Pos(c[0], c[1], c[2]), found));
          });
          var h5Reg = XHHunting.area(huntLv, new Pos(2176, 64, 0));
          var h5Forage = XHHunting.sector(h5Reg, new Pos(3200, 64, 100));
          var h5Frost = XHHunting.sector(h5Reg, new Pos(2176, 64, -200));
          var h5Venom = XHHunting.sector(h5Reg, new Pos(2176, 64, 200));
          req('hunting_5_sector_foraging', !!h5Forage && h5Forage.id === 'foraging');
          req('hunting_5_sector_frost', !!h5Frost && h5Frost.id === 'frost');
          req('hunting_5_sector_venom', !!h5Venom && h5Venom.id === 'venom');

          var qLimit6 = Number(XHCombat.quenchLimit(pA));
          notes.stage6_quench_limit = qLimit6;
          req('stage6_quench_limit_ge6', qLimit6 >= 6);
          clearInv(pA);
          pA.getInventory().setItem(0, Item.of('minecraft:diamond_sword'));
          pA.getInventory().selected = 0;
          [1, 2, 3].forEach(lv => {
            pA.getInventory().setItem(40, Item.of('kubejs:enhancement_universal_' + lv, 1));
            giveCoins(pA, 20);
            var pre = LDQuench.preview(pA);
            req('quench_pre_' + lv, !!pre && pre.state.level === lv - 1);
            LDQuench.interact(pA);
            LDQuench.interact(pA);
            req('quench_up_' + lv, LDQuench.level(server, pA.getMainHandItem()) === lv);
          });
          var sawPityOrUp4 = false;
          for (var attempt = 0; attempt < 6; attempt++) {
            if (LDQuench.level(server, pA.getMainHandItem()) >= 4) { sawPityOrUp4 = true; break; }
            pA.getInventory().setItem(40, Item.of('kubejs:enhancement_universal_4', 1));
            giveCoins(pA, 20);
            LDQuench.interact(pA);
            LDQuench.interact(pA);
            var curLv = LDQuench.level(server, pA.getMainHandItem());
            if (curLv === 4) { sawPityOrUp4 = true; break; }
            req('quench_4_pity_accum_' + attempt, LDQuench.pity(pA.getMainHandItem(), 3) === attempt + 1);
          }
          req('quench_4_guaranteed_or_up', sawPityOrUp4);
          [5, 6].forEach(targetLv => {
            var maxAtt = targetLv + 1, ok = false;
            for (var a = 0; a < maxAtt; a++) {
              if (LDQuench.level(server, pA.getMainHandItem()) >= targetLv) { ok = true; break; }
              pA.getInventory().setItem(40, Item.of('kubejs:enhancement_universal_' + targetLv, 1));
              giveCoins(pA, 30);
              LDQuench.interact(pA);
              LDQuench.interact(pA);
              if (LDQuench.level(server, pA.getMainHandItem()) === targetLv) { ok = true; break; }
            }
            req('quench_' + targetLv + '_reached', ok);
          });

          req('dim_nether_exists', !!findLevel('minecraft:the_nether'));
          req('dim_twilight_exists', !!findLevel('twilightforest:twilight_forest'));
          req('dim_undergarden_exists', !!findLevel('undergarden:undergarden'));
          setStage(pA, 1, 25);
          var netherKey = ResourceKey.create(Registries.DIMENSION, ResourceLocation.parse('minecraft:the_nether'));
          var travelEv = new (Java.loadClass('net.neoforged.neoforge.event.entity.EntityTravelToDimensionEvent'))(pA, netherKey);
          XHWorldRules.travel(travelEv);
          req('nether_blocked_at_stage1', travelEv.isCanceled());
          setStage(pA, 5, 100);
          var travelEv2 = new (Java.loadClass('net.neoforged.neoforge.event.entity.EntityTravelToDimensionEvent'))(pA, netherKey);
          XHWorldRules.travel(travelEv2);
          req('nether_allowed_at_stage5', !travelEv2.isCanceled());

          var gx0 = Math.floor(pA.getX()), gy0 = Math.floor(pA.getY()), gz0 = Math.floor(pA.getZ());
          for (var gx = gx0 - 2; gx <= gx0 + 2; gx++) for (var gz = gz0 - 2; gz <= gz0 + 2; gz++) {
            w.setBlockAndUpdate(new Pos(gx, gy0 - 1, gz), Blocks.STONE.defaultBlockState());
            w.setBlockAndUpdate(new Pos(gx, gy0, gz), Blocks.AIR.defaultBlockState());
            w.setBlockAndUpdate(new Pos(gx, gy0 + 1, gz), Blocks.AIR.defaultBlockState());
          }
          var Gateways = Java.loadClass('dev.shadowsoffire.gateways.gate.GatewayRegistry');
          var GatewayEntity = Java.loadClass('dev.shadowsoffire.gateways.entity.GatewayEntity');
          var AABB = Java.loadClass('net.minecraft.world.phys.AABB');
          var gwVal = Gateways.INSTANCE.getValue(ResourceLocation.parse('liandong:rot_1'));
          req('mid_gateway_rot1_registered', !!gwVal);
          var gwRecipe = server.recipeManager.byKey(ResourceLocation.parse('liandong:gateways/rot_1'));
          req('mid_gateway_rot1_recipe', gwRecipe.isPresent());
          var pearl = gwRecipe.get().value().getResultItem(server.registryAccess()).copy();
          pA.setItemInHand(Hand.MAIN_HAND, pearl);
          var hitGw = new Hit(new Vec3(gx0 + 0.5, gy0, gz0 + 0.5), Dir.UP, new Pos(gx0, gy0 - 1, gz0), false);
          var gwUseRes = String(pA.gameMode.useItemOn(pA, w, pA.getMainHandItem(), Hand.MAIN_HAND, hitGw));
          notes.gateway_use_res = gwUseRes;
          var spawnedGates = w.getEntitiesOfClass(GatewayEntity, new AABB(gx0 - 10, gy0 - 5, gz0 - 10, gx0 + 10, gy0 + 15, gz0 + 10));
          notes.spawned_gates = spawnedGates.size();
          req('mid_gateway_rot1_opened', spawnedGates.size() >= 1);
          spawnedGates.forEach(g => g.discard());
        } else if (phase === 'm2_2') {
          var playersR2 = server.getPlayerList().getPlayers();
          var pA = F51Stage2M2.pA || server.getPlayerList().getPlayerByName('LDTest') || (playersR2.size() > 0 ? playersR2.get(0) : null);
          req('m2_2_player_present', !!pA);
          var resLv = findLevel('liandong:resource');
          req('resource_level_exists', !!resLv);
          XHResourceWorld.ensureReady(resLv);
          var wb = resLv.getWorldBorder();
          req('resource_border_4000', Math.abs(wb.getSize() - 4000) < 0.1 && Math.abs(wb.getCenterX()) < 0.1 && Math.abs(wb.getCenterZ()) < 0.1);

          clearInv(pA);
          giveCoins(pA, 100);
          var balSvcBefore = LDShop.balance(LDShop.snapshot(pA));
          var svcQ = LDServices.quote(pA, 'resource_world');
          LDShop.transact(server, pA, 'service', svcQ.id);
          req('service_resource_paid', LDShop.balance(LDShop.snapshot(pA)) === balSvcBefore - svcQ.cost);
          LDServices.confirm(pA, svcQ.id);
          var dest = svcQ.destination;
          req('player_in_resource_dim', String(pA.serverLevel().dimension) === 'liandong:resource');

          var centerPos = new Pos(0, Math.floor(dest.y) - 1, 0);
          var brkEv = new BreakEvent(resLv, centerPos, resLv.getBlockState(centerPos), pA);
          XHResourceWorld.onBreak(brkEv);
          req('resource_center_break_blocked', brkEv.isCanceled());

          var plcEv = new PlaceEvent(BlockSnapshot.create(resLv.dimension, resLv, centerPos.above()), Blocks.STONE.defaultBlockState(), pA);
          XHResourceWorld.onPlace(plcEv);
          req('resource_center_place_blocked', plcEv.isCanceled());

          var outerPos = new Pos(32, 64, 32);
          var brkOuter = new BreakEvent(resLv, outerPos, Blocks.STONE.defaultBlockState(), pA);
          XHResourceWorld.onBreak(brkOuter);
          req('resource_outer_break_allowed', !brkOuter.isCanceled());
          req('resource_bed_works_false', !resLv.dimensionType().bedWorks() && !resLv.dimensionType().respawnAnchorWorks());

          var owY = Number(w.getHeight(Height.MOTION_BLOCKING_NO_LEAVES, 32, 32));
          var rwY = Number(resLv.getHeight(Height.MOTION_BLOCKING_NO_LEAVES, 32, 32));
          var owY2 = Number(w.getHeight(Height.MOTION_BLOCKING_NO_LEAVES, 48, 48));
          var rwY2 = Number(resLv.getHeight(Height.MOTION_BLOCKING_NO_LEAVES, 48, 48));
          notes.terrain_compare = {p1_ow: owY, p1_rw: rwY, p2_ow: owY2, p2_rw: rwY2};
          req('resource_terrain_differs_from_overworld', owY !== rwY || owY2 !== rwY2);

          var midOrderKeys = ['nether_quartz', 'blaze_rod', 'glowstone_dust', 'cloggrum_ingot', 'ironwood_ingot', 'nether_wart'];
          midOrderKeys.forEach(ok => {
            req('mid_order_cfg_' + ok, !!LDShop.cfg.orders[ok] && Number(LDShop.cfg.orders[ok].pay) > 0);
          });
          var todays = LDShop.todayOrders(pA);
          req('mid_today_orders_nonempty', todays.length > 0);
          var pickKey = todays.find(k => midOrderKeys.indexOf(k) >= 0) || todays[0];
          var pickOrder = LDShop.cfg.orders[pickKey];
          clearInv(pA);
          give(pA, pickOrder.item, Number(pickOrder.count));
          var sellBalBefore = LDShop.balance(LDShop.snapshot(pA));
          LDShop.transact(server, pA, 'sell', pickKey);
          req('mid_order_sell_paid', LDShop.balance(LDShop.snapshot(pA)) === sellBalBefore + Number(pickOrder.pay));
          req('mid_order_sell_consumed', countInv(pA, pickOrder.item) === 0);
          notes.tested_order = pickKey;

          var backQ = LDServices.quote(pA, 'public_spawn');
          req('service_public_spawn_quote_ok', backQ.cost >= 0 && backQ.destination.dim === 'minecraft:overworld');
          giveCoins(pA, backQ.cost + 10);
          LDShop.transact(server, pA, 'service', backQ.id);
          LDServices.confirm(pA, backQ.id);
          req('service_public_spawn_arrived', String(pA.serverLevel().dimension) === 'minecraft:overworld');
        } else if (phase === 'finish') {
          if (F51Stage2M2.pA && server.getPlayerList().getPlayers().contains(F51Stage2M2.pA)) {
            server.getPlayerList().remove(F51Stage2M2.pA);
          }
          notes.cleanup = LDTest.cleanup(server);
          req('finish_reached', true);
        }
      } catch (err) {
        error = String(err) + '\n' + String(err && err.stack ? err.stack : '');
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return error ? 0 : 1;
    }))));
