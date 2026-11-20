// PHASES: wait:120,run
// F51 阶段3 M3-B：同一 UUID 新 JVM 读回 9 阶、7–9 阶凭证与可复用末地龙收据。
var F51Stage3M3B = {checks: {}, notes: {}, error: ''};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = F51Stage3M3B.checks, notes = F51Stage3M3B.notes, error = '', p = null;
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var expectedDragonUUID = '11111111-2222-3333-4444-555555555555';

      function req(name, ok) { checks[name] = !!ok; if (!ok) throw Error('断言失败: ' + name); }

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

        var receipts = {};
        [7, 8, 9].forEach(function (target) {
          var evidence = p.persistentData.getCompound('ld_civilization_evidence').getCompound(String(target));
          var payment = evidence.getCompound('payment');
          receipts[target] = {committed: payment.getBoolean('committed'), receipt: String(payment.getString('receipt'))};
        });
        var dragonRoot = server.persistentData.getCompound('xh_stage9_dragon_trial_v1');
        var dragon = dragonRoot.getCompound(String(p.uuid));
        notes.reload = {
          uuid: String(p.uuid),
          stage: Number(LDLevel.stage(p)),
          level: Number(LDLevel.level(p)),
          balance: Number(LDShop.balance(LDShop.snapshot(p))),
          receipts: receipts,
          dragon: {version: Number(dragon.getInt('version')), rule: String(dragon.getString('rule')), uuid: String(dragon.getUUID('dragon')), damage: Number(dragon.getDouble('damage')), maxHealth: Number(dragon.getDouble('max_health'))},
          pending: LDShop.hasPending(p)
        };
        req('reload_uuid', notes.reload.uuid === 'c3d4e5f6-a7b8-4c9d-8e0f-1a2b3c4d5e6f');
        req('reload_stage_9', notes.reload.stage === 9);
        req('reload_level_235', notes.reload.level === 235);
        req('reload_evidence_7_9', [7, 8, 9].every(function (target) { return LDLevel.validStageEvidence(p, target); }));
        req('reload_receipt_7_9', [7, 8, 9].every(function (target) { return notes.reload.receipts[target].committed && notes.reload.receipts[target].receipt.length > 0; }));
        req('reload_dragon_receipt', notes.reload.dragon.version === 1 && notes.reload.dragon.rule === 'xh_stage9:trial_dragon_melee_v1' && notes.reload.dragon.damage >= notes.reload.dragon.maxHealth * 0.2);
        req('reload_dragon_same_uuid', notes.reload.dragon.uuid === expectedDragonUUID);
        req('reload_trial_reusable', XHTrial.progress(p, 9).completed);
        req('reload_no_pending', !notes.reload.pending);
      } catch (err) {
        error = String(err) + '\n' + String(err.stack || '');
      }
      try {
        if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p);
        notes.cleanup = LDTest.cleanup(server);
        checks['cleanup'] = notes.cleanup.length === 0;
      } catch (err) {
        error += '\n清理:' + String(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
