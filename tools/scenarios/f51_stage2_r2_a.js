// PHASES: run
// F51 阶段2 R2-A：真实菜单晋升 3–6 阶（缺条件/精确扣料扣币/防重）+ 真实蹲右键强化 I–VI。
// 本场景只作独立复核，不替代自然主线；预置等级/研究/试炼/材料，真实玩家动作走菜单与铁砧台。
var F51Stage2R2A = {checks: {}, notes: {}, error: ''};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = F51Stage2R2A.checks, notes = F51Stage2R2A.notes, error = '', p = null;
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
        return {
          stage: Number(LDLevel.stage(q)), level: Number(LDLevel.level(q)),
          balance: Number(LDShop.balance(LDShop.snapshot(q))),
          dim: String(q.serverLevel().dimension), pending: LDShop.hasPending(q)
        };
      }
      function clearInv(q) { q.getInventory().clearContent(); q.getInventory().setItem(40, Item.of('minecraft:air')); }
      function give(q, id, n) {
        var left = Number(n);
        while (left > 0) {
          var take = Math.min(64, left);
          q.getInventory().add(Item.of(id, take));
          left -= take;
        }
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
        civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', stg);
        civ.putInt('verified_max', stg);
        q.persistentData.put('ld_civilization', civ);
        LDLevel.refresh(q);
      }
      function markResearch(q, id) {
        var root = q.persistentData.getCompound('ld_research');
        var proof = root.getCompound(id);
        proof.putBoolean('completed', true);
        proof.putInt('version', LDLevel.cfg.civilization.version);
        proof.putString('player', String(q.uuid));
        proof.putString('research', id);
        proof.putString('kind', LDLevel.cfg.growth.evidence_kind);
        proof.putString('receipt', 'xh7:r2_' + id);
        root.put(id, proof);
        q.persistentData.put('ld_research', root);
      }
      function markTrial(q, target) {
        if (target === 6) {
          var root6 = q.server.persistentData.getCompound('xh_stage7_trial_v1');
          var user6 = root6.getCompound(String(q.uuid));
          user6.putBoolean('twilight_walk', true);
          root6.put(String(q.uuid), user6);
          q.server.persistentData.put('xh_stage7_trial_v1', root6);
          return;
        }
        var rule = LDLevel.cfg.civilization.promotions[String(target)];
        var ledgerKey = target === 5 ? 'xh_stage6_trial_v1' : target === 4 ? 'xh_stage5_trial_v1' : target === 3 ? 'xh_stage4_trial_v1' : 'xh14_trial_hunting_2_v1';
        var root = q.server.persistentData.getCompound(ledgerKey);
        var user = root.getCompound(String(q.uuid));
        user.putBoolean('exploration', true);
        user.putString('exploration_rule', 'xh6:walk_v1');
        if (target === 3) user.putBoolean('nether_walk_v1', true);
        var kills = user.getCompound('kills');
        var reqKills = Number(rule.trial_criteria.kills || 1);
        for (var k = 0; k < reqKills; k++) kills.putBoolean('r2_mob_' + k, true);
        user.put('kills', kills);
        root.put(String(q.uuid), user);
        q.server.persistentData.put(ledgerKey, root);
      }
      function openPromotion() { LDGui.open(p, 'promotion'); }
      function clickPromotion() {
        var btn = Menus.slotItem(p, 29);
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        return String(btn.id);
      }
      function preparePromotion(target, withResearch, withTrial, withItems) {
        var rule = LDLevel.cfg.civilization.promotions[String(target)];
        setStage(p, target - 1, rule.level);
        clearInv(p);
        if (withResearch) markResearch(p, rule.research_any[0]);
        if (withTrial) markTrial(p, target);
        if (withItems) {
          rule.items.forEach(function (it) { give(p, it.id, Number(it.count)); });
          giveCoins(p, Number(rule.coins) + 50);
        }
      }
      function promote(target) {
        var rule = LDLevel.cfg.civilization.promotions[String(target)];
        openPromotion();
        var btn = String(Menus.slotItem(p, 29).id);
        var before = snap(p);
        req('promo_' + target + '_button', btn === 'minecraft:lime_dye');
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        var after = snap(p);
        req('promo_' + target + '_ok', after.stage === target);
        req('promo_' + target + '_coins', after.balance === before.balance - Number(rule.coins));
        var allGone = rule.items.every(function (it) { return countInv(p, it.id) === 0; });
        req('promo_' + target + '_items', allGone);
        req('promo_' + target + '_evidence', LDLevel.validStageEvidence(p, target));
        var ev = p.persistentData.getCompound('ld_civilization_evidence').getCompound(String(target));
        var pay = ev.getCompound('payment');
        req('promo_' + target + '_receipt', pay.getBoolean('committed') && String(pay.getString('receipt')).length > 0);
        notes['promo_' + target] = {before: before, after: after, receipt: String(pay.getString('receipt'))};
      }
      function blockedPromotion(target, label) {
        openPromotion();
        var before = snap(p);
        req('promo_' + target + '_' + label + '_not_ready', !XHPromotion.progress(p).ready);
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        var after = snap(p);
        req('promo_' + target + '_' + label + '_blocked', after.stage === before.stage && after.balance === before.balance);
      }
      function placeTable() {
        var w = p.serverLevel();
        w.setChunkForced(17, 17, true);
        for (var x = 278; x <= 282; x++) for (var z = -2; z <= 2; z++) {
          var zz = 280 + z;
          w.setBlockAndUpdate(new Pos(x, 100, zz), Blocks.STONE_BRICKS.defaultBlockState());
          w.setBlockAndUpdate(new Pos(x, 101, zz), Blocks.AIR.defaultBlockState());
          w.setBlockAndUpdate(new Pos(x, 102, zz), Blocks.AIR.defaultBlockState());
        }
        w.setBlockAndUpdate(new Pos(280, 101, 279), Blocks.SMITHING_TABLE.defaultBlockState());
        p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](w, 280.5, 101.0, 280.5, 0, 0);
        p.setShiftKeyDown(true);
      }
      function useQuench() {
        var w = p.serverLevel();
        var hit = new Hit(new Vec3(280.5, 102.0, 279.5), Dir.UP, new Pos(280, 101, 279), false);
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, hit);
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, hit);
      }
      function quenchTo(target) {
        var attempts = target >= 4 ? 9 : 1;
        for (var a = 0; a < attempts; a++) {
          if (LDQuench.level(server, p.getMainHandItem()) >= target) break;
          p.getInventory().selected = 0;
          p.getInventory().setItem(40, Item.of('kubejs:enhancement_universal_' + target, 1));
          giveCoins(p, 50);
          var pv = LDQuench.preview(p);
          if (!pv) throw Error('强化预览为空 +' + target);
          var fee = Number(pv.state.step.fee), before = snap(p), pityBefore = Number(LDQuench.pity(p.getMainHandItem(), target - 1));
          useQuench();
          var lv = Number(LDQuench.level(server, p.getMainHandItem()));
          if (lv >= target) {
            req('quench_' + target + '_up', true);
            notes['quench_' + target] = {attempt: a + 1, level: lv, balance: snap(p).balance, pity: Number(LDQuench.pity(p.getMainHandItem(), target))};
            return;
          }
          req('quench_' + target + '_pity_' + a, Number(LDQuench.pity(p.getMainHandItem(), target - 1)) === pityBefore + 1);
          req('quench_' + target + '_fee_' + a, snap(p).balance === before.balance - fee);
          req('quench_' + target + '_material_' + a, p.getOffHandItem().isEmpty());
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
        notes.uuid = String(p.uuid);

        // 3 阶：缺材料/缺币时真实点击不晋升，补齐后真实点击晋升，复点不双扣。
        preparePromotion(3, true, true, false);
        blockedPromotion(3, 'missing_items');
        give(p, 'minecraft:iron_ingot', 1); // 仍不足，保持缺条件
        blockedPromotion(3, 'still_missing');
        var r3 = LDLevel.cfg.civilization.promotions['3'];
        clearInv(p);
        r3.items.forEach(function (it) { give(p, it.id, Number(it.count)); });
        giveCoins(p, Number(r3.coins) + 50);
        promote(3);
        var bal3 = snap(p).balance;
        openPromotion();
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        req('promo_3_no_dup', snap(p).stage === 3 && snap(p).balance === bal3);

        // 4 阶：缺研究时真实点击被拒，补研究后晋升。
        preparePromotion(4, false, true, true);
        blockedPromotion(4, 'missing_research');
        markResearch(p, LDLevel.cfg.civilization.promotions['4'].research_any[0]);
        promote(4);
        var bal4 = snap(p).balance;
        openPromotion();
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        req('promo_4_no_dup', snap(p).stage === 4 && snap(p).balance === bal4);

        // 5 阶：缺试炼时真实点击被拒，补试炼后晋升。
        preparePromotion(5, true, false, true);
        blockedPromotion(5, 'missing_trial');
        markTrial(p, 5);
        promote(5);
        var bal5 = snap(p).balance;
        openPromotion();
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        req('promo_5_no_dup', snap(p).stage === 5 && snap(p).balance === bal5);

        // 6 阶：完整条件真实点击晋升；7 阶尚未备齐，复点不双扣。
        preparePromotion(6, true, true, true);
        promote(6);
        var bal6 = snap(p).balance;
        openPromotion();
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        req('promo_6_no_dup', snap(p).stage === 6 && snap(p).balance === bal6);

        // 强化：真实蹲右键铁砧台，+1~+3 必成，+4~+6 按保底尝试。
        clearInv(p);
        giveCoins(p, 1200);
        p.getInventory().setItem(0, Item.of('minecraft:diamond_sword'));
        p.getInventory().selected = 0;
        placeTable();
        [1, 2, 3, 4, 5, 6].forEach(function (lv) { quenchTo(lv); });
        p.setShiftKeyDown(false);
        notes.final = snap(p);
        notes.final.swordLevel = Number(LDQuench.level(server, p.getMainHandItem()));
        notes.final.swordPity = Number(LDQuench.pity(p.getMainHandItem(), 6));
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
