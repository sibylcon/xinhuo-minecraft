// PHASES: run
// F51 阶段2 R2-A2：在出生区块上方安全平台重跑真实菜单晋升 3–6 阶与真实蹲右键强化 I–VI，
// 避免 280,280 结构 Vault 的区块生成等待；保留干净世界供 B 做跨 JVM 读回。
var F51Stage2R2A2 = {checks: {}, notes: {}, error: ''};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = F51Stage2R2A2.checks, notes = F51Stage2R2A2.notes, error = '', p = null;
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');

      function req(name, ok) { checks[name] = !!ok; if (!ok) throw Error('断言失败: ' + name); }
      function countInv(q, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var st = q.getInventory().getItem(i);
          if (!st.isEmpty() && String(st.id) === id) n += Number(st.getCount());
        }
        return n;
      }
      function snap(q) {
        return {stage: Number(LDLevel.stage(q)), level: Number(LDLevel.level(q)),
          balance: Number(LDShop.balance(LDShop.snapshot(q))), pending: LDShop.hasPending(q)};
      }
      function clearInv(q) { q.getInventory().clearContent(); q.getInventory().setItem(40, Item.of('minecraft:air')); }
      function give(q, id, n) {
        var left = Number(n);
        while (left > 0) { var take = Math.min(64, left); q.getInventory().add(Item.of(id, take)); left -= take; }
      }
      function giveCoins(q, copper) {
        var gold = Math.floor(Number(copper) / 100), rem = Number(copper) % 100;
        if (gold > 0) give(q, 'lightmanscurrency:coin_gold', gold);
        if (rem > 0) give(q, 'lightmanscurrency:coin_copper', rem);
      }
      function setStage(q, stg, lv) {
        var need = LDLevel.requiredXp(lv);
        q.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        q.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        q.persistentData.putLong('ld_growth_xp', need);
        q.persistentData.putLong('ld_growth_retained_xp', need);
        var civ = q.persistentData.getCompound('ld_civilization');
        civ.putInt('version', LDLevel.cfg.civilization.version); civ.putInt('stage', stg); civ.putInt('verified_max', stg);
        q.persistentData.put('ld_civilization', civ); LDLevel.refresh(q);
      }
      function markResearch(q, id) {
        var root = q.persistentData.getCompound('ld_research'), proof = root.getCompound(id);
        proof.putBoolean('completed', true); proof.putInt('version', LDLevel.cfg.civilization.version);
        proof.putString('player', String(q.uuid)); proof.putString('research', id);
        proof.putString('kind', LDLevel.cfg.growth.evidence_kind); proof.putString('receipt', 'xh7:r2a2_' + id);
        root.put(id, proof); q.persistentData.put('ld_research', root);
      }
      function markTrial(q, target) {
        if (target === 6) {
          var root6 = q.server.persistentData.getCompound('xh_stage7_trial_v1');
          var user6 = root6.getCompound(String(q.uuid)); user6.putBoolean('twilight_walk', true);
          root6.put(String(q.uuid), user6); q.server.persistentData.put('xh_stage7_trial_v1', root6); return;
        }
        var rule = LDLevel.cfg.civilization.promotions[String(target)];
        var ledgerKey = target === 5 ? 'xh_stage6_trial_v1' : target === 4 ? 'xh_stage5_trial_v1' : target === 3 ? 'xh_stage4_trial_v1' : 'xh14_trial_hunting_2_v1';
        var root = q.server.persistentData.getCompound(ledgerKey), user = root.getCompound(String(q.uuid));
        user.putBoolean('exploration', true); user.putString('exploration_rule', 'xh6:walk_v1');
        if (target === 3) user.putBoolean('nether_walk_v1', true);
        var kills = user.getCompound('kills'), reqKills = Number(rule.trial_criteria.kills || 1);
        for (var k = 0; k < reqKills; k++) kills.putBoolean('r2a2_mob_' + k, true);
        user.put('kills', kills); root.put(String(q.uuid), user); q.server.persistentData.put(ledgerKey, root);
      }
      function promote(target) {
        var rule = LDLevel.cfg.civilization.promotions[String(target)];
        setStage(p, target - 1, rule.level);
        clearInv(p);
        markResearch(p, rule.research_any[0]);
        markTrial(p, target);
        rule.items.forEach(function (it) { give(p, it.id, Number(it.count)); });
        giveCoins(p, Number(rule.coins) + 50);
        LDGui.open(p, 'promotion');
        var before = snap(p);
        req('promo_' + target + '_button', String(Menus.slotItem(p, 29).id) === 'minecraft:lime_dye');
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        var after = snap(p);
        req('promo_' + target + '_ok', after.stage === target);
        req('promo_' + target + '_coins', after.balance === before.balance - Number(rule.coins));
        req('promo_' + target + '_items', rule.items.every(function (it) { return countInv(p, it.id) === 0; }));
        req('promo_' + target + '_evidence', LDLevel.validStageEvidence(p, target));
        var pay = p.persistentData.getCompound('ld_civilization_evidence').getCompound(String(target)).getCompound('payment');
        req('promo_' + target + '_receipt', pay.getBoolean('committed') && String(pay.getString('receipt')).length > 0);
        notes['promo_' + target] = {before: before, after: after, receipt: String(pay.getString('receipt'))};
      }
      function placeTable() {
        var w = p.serverLevel();
        var bx = Math.floor(p.getX()), bz = Math.floor(p.getZ()), by = 200;
        for (var dx = -2; dx <= 2; dx++) for (var dz = -2; dz <= 2; dz++) {
          w.setBlockAndUpdate(new Pos(bx + dx, by - 1, bz + dz), Blocks.STONE_BRICKS.defaultBlockState());
          w.setBlockAndUpdate(new Pos(bx + dx, by, bz + dz), Blocks.AIR.defaultBlockState());
          w.setBlockAndUpdate(new Pos(bx + dx, by + 1, bz + dz), Blocks.AIR.defaultBlockState());
        }
        w.setBlockAndUpdate(new Pos(bx, by, bz - 1), Blocks.SMITHING_TABLE.defaultBlockState());
        p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](w, bx + 0.5, by, bz + 0.5, 0, 0);
        p.setShiftKeyDown(true);
        notes.table = {x: bx, y: by, z: bz - 1};
      }
      function useQuench() {
        var w = p.serverLevel(), t = notes.table;
        var hit = new Hit(new Vec3(t.x + 0.5, t.y + 1.0, t.z + 0.5), Dir.UP, new Pos(t.x, t.y, t.z), false);
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, hit);
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, hit);
      }
      function quenchTo(target) {
        for (var a = 0; a < 9; a++) {
          if (LDQuench.level(server, p.getMainHandItem()) >= target) break;
          p.getInventory().selected = 0;
          p.getInventory().setItem(40, Item.of('kubejs:enhancement_universal_' + target, 1));
          giveCoins(p, 60);
          var pv = LDQuench.preview(p);
          if (!pv) throw Error('强化预览为空 +' + target);
          var before = snap(p);
          useQuench();
          var lv = Number(LDQuench.level(server, p.getMainHandItem()));
          if (lv >= target) { req('quench_' + target + '_up', true); notes['quench_' + target] = {attempt: a + 1, level: lv, balance: snap(p).balance}; return; }
          req('quench_' + target + '_fee_' + a, snap(p).balance === before.balance - Number(pv.state.step.fee));
        }
        throw Error('强化未达到 +' + target);
      }

      try {
        if (phase !== 'run') throw Error('未知阶段: ' + phase);
        LDShop.load(server);
        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        var conn = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var gp = new GP(UUID.fromString('a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'), 'R2Stage2');
        p = LDTest.player(server, 'R2Stage2', gp);
        server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(gp, false));
        p.setGameMode(GameType.SURVIVAL);
        p.persistentData.putBoolean('ld_hub_seen', true);
        [3, 4, 5, 6].forEach(function (t) { promote(t); });
        clearInv(p);
        giveCoins(p, 1200);
        p.getInventory().setItem(0, Item.of('minecraft:diamond_sword'));
        p.getInventory().selected = 0;
        placeTable();
        [1, 2, 3, 4, 5, 6].forEach(function (lv) { quenchTo(lv); });
        p.setShiftKeyDown(false);
        notes.final = snap(p);
        notes.final.swordLevel = Number(LDQuench.level(server, p.getMainHandItem()));
        req('final_stage_6', notes.final.stage === 6);
        req('final_sword_6', notes.final.swordLevel === 6);
        req('final_no_pending', !notes.final.pending);
      } catch (err) {
        error = String(err) + '\n' + String(err.stack || '');
      }
      try {
        if (p) p.setShiftKeyDown(false);
        if (p && server.getPlayerList().getPlayers().contains(p)) p.doCloseContainer();
        if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p);
        notes.cleanup = LDTest.cleanup(server);
        checks['cleanup'] = notes.cleanup.length === 0;
      } catch (err) { error += '\n清理:' + String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
