// PHASES: run
// F51 阶段3 M3-A：真实公会菜单拦截缺条件并办理 7–9 阶晋升；末地步行与龙收据为本场景预设条件。
var F51Stage3M3A = {checks: {}, notes: {}, error: ''};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = F51Stage3M3A.checks, notes = F51Stage3M3A.notes, error = '', p = null;
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var expectedDragonId = UUID.fromString('11111111-2222-3333-4444-555555555555');
      var dragonId = null;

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
      function setStage(q, stage, level) {
        var need = LDLevel.requiredXp(level);
        q.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        q.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        q.persistentData.putLong('ld_growth_xp', need);
        q.persistentData.putLong('ld_growth_retained_xp', need);
        var civ = q.persistentData.getCompound('ld_civilization');
        civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', stage);
        civ.putInt('verified_max', stage);
        q.persistentData.put('ld_civilization', civ);
        LDLevel.refresh(q);
      }
      function markResearch(q, id) {
        var root = q.persistentData.getCompound('ld_research'), proof = root.getCompound(id);
        proof.putBoolean('completed', true);
        proof.putInt('version', LDLevel.cfg.civilization.version);
        proof.putString('player', String(q.uuid));
        proof.putString('research', id);
        proof.putString('kind', LDLevel.cfg.growth.evidence_kind);
        proof.putString('receipt', 'xh7:stage3_m3_' + id);
        root.put(id, proof);
        q.persistentData.put('ld_research', root);
      }
      function markTrial(q, target) {
        if (target === 7) {
          var endRoot = q.server.persistentData.getCompound('xh_stage8_trial_v1');
          var endUser = endRoot.getCompound(String(q.uuid));
          endUser.putBoolean('end_walk', true);
          endRoot.put(String(q.uuid), endUser);
          q.server.persistentData.put('xh_stage8_trial_v1', endRoot);
          return;
        }
        var dragonRoot = q.server.persistentData.getCompound('xh_stage9_dragon_trial_v1');
        var receipt = dragonRoot.getCompound(String(q.uuid));
        if (target === 9) {
          if (!receipt.hasUUID('dragon')) throw Error('目标9未找到目标8龙收据');
          dragonId = receipt.getUUID('dragon');
          req('promo_9_reuses_dragon_receipt', String(dragonId) === String(expectedDragonId));
          return;
        }
        dragonId = expectedDragonId;
        receipt.putInt('version', 1);
        receipt.putString('rule', 'xh_stage9:trial_dragon_melee_v1');
        receipt.putString('player', String(q.uuid));
        receipt.putUUID('dragon', dragonId);
        receipt.putDouble('damage', 40);
        receipt.putDouble('max_health', 200);
        dragonRoot.put(String(q.uuid), receipt);
        q.server.persistentData.put('xh_stage9_dragon_trial_v1', dragonRoot);
      }
      function promote(target) {
        var rule = LDLevel.cfg.civilization.promotions[String(target)];
        setStage(p, target - 1, rule.level);
        clearInv(p);
        LDGui.open(p, 'promotion');
        req('promo_' + target + '_blocked_ready', !XHPromotion.progress(p, target).ready);
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        req('promo_' + target + '_blocked_click', snap(p).stage === target - 1);
        req('promo_' + target + '_blocked_no_evidence', !p.persistentData.getCompound('ld_civilization_evidence').contains(String(target)));
        markResearch(p, rule.research_any[0]);
        markTrial(p, target);
        rule.items.forEach(function (item) { give(p, item.id, Number(item.count)); });
        giveCoins(p, Number(rule.coins) + 50);
        LDGui.open(p, 'promotion');
        var before = snap(p);
        req('promo_' + target + '_button', String(Menus.slotItem(p, 29).id) === 'minecraft:lime_dye');
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        var after = snap(p);
        req('promo_' + target + '_ok', after.stage === target);
        req('promo_' + target + '_coins', after.balance === before.balance - Number(rule.coins));
        req('promo_' + target + '_items', rule.items.every(function (item) { return countInv(p, item.id) === 0; }));
        req('promo_' + target + '_evidence', LDLevel.validStageEvidence(p, target));
        var pay = p.persistentData.getCompound('ld_civilization_evidence').getCompound(String(target)).getCompound('payment');
        req('promo_' + target + '_receipt', pay.getBoolean('committed') && String(pay.getString('receipt')).length > 0);
        notes['promo_' + target] = {before: before, after: after, receipt: String(pay.getString('receipt'))};
      }

      try {
        if (phase !== 'run') throw Error('未知阶段: ' + phase);
        LDShop.load(server);
        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        var conn = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var profile = new GP(UUID.fromString('c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f'), 'R2Stage3');
        p = LDTest.player(server, 'R2Stage3', profile);
        server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(profile, false));
        p.setGameMode(GameType.SURVIVAL);
        p.persistentData.putBoolean('ld_hub_seen', true);
        [7, 8, 9].forEach(function (target) { promote(target); });
        notes.final = snap(p);
        notes.final.dragonTrial = XHTrial.progress(p, 9);
        var dragonReceipt = server.persistentData.getCompound('xh_stage9_dragon_trial_v1').getCompound(String(p.uuid));
        notes.dragonUUID = String(dragonReceipt.getUUID('dragon'));
        req('final_dragon_same_uuid', String(dragonReceipt.getUUID('dragon')) === String(dragonId));
        req('final_stage_9', notes.final.stage === 9);
        req('final_level_235', notes.final.level === 235);
        req('final_evidence_7_9', [7, 8, 9].every(function (target) { return LDLevel.validStageEvidence(p, target); }));
        req('final_dragon_reusable', notes.final.dragonTrial.completed);
        req('final_no_pending', !notes.final.pending);
      } catch (err) {
        error = String(err) + '\n' + String(err.stack || '');
      }
      try {
        if (p && server.getPlayerList().getPlayers().contains(p)) p.doCloseContainer();
        if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p);
        notes.cleanup = LDTest.cleanup(server);
        checks['cleanup'] = notes.cleanup.length === 0;
      } catch (err) {
        error += '\n清理:' + String(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
