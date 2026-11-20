// PHASES: wait:2,run
// 从工作台研究及晋升后的隔离副本启动新 JVM，只读玩家、研究、支付及真实龙收据。
var F51CraftDragonReload = {checks: {}, notes: {}};
ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario').then(
  event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(source => source.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = F51CraftDragonReload.checks;
      var notes = F51CraftDragonReload.notes, error = '', player = null;
      var playerId = '60521ad6-2d8d-48b5-8d63-4fd125f79e6c';
      var dragonId = 'f62c9811-2859-4c28-bc8a-f5c218c35281';
      function requireCheck(name, ok) { checks[name] = !!ok; if (!ok) throw Error(name); }
      function count(id) {
        var result = 0;
        for (var i = 0; i < 36; i++) {
          var stack = player.getInventory().getItem(i);
          if (!stack.isEmpty() && String(stack.id) === id) result += Number(stack.getCount());
        }
        return result;
      }
      try {
        if (phase !== 'run') throw Error('未知阶段 ' + phase);
        LDShop.load(server);
        var UUID = Java.loadClass('java.util.UUID');
        var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
        var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        var connection = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var profile = new Profile(UUID.fromString(playerId), 'DragonReceipt');
        player = LDTest.player(server, 'DragonReceipt', profile);
        server.getPlayerList().placeNewPlayer(connection, player, Cookie.createInitial(profile, false));
        var rule = LDLevel.cfg.civilization.promotions['9'];
        var payment = player.persistentData.getCompound('ld_civilization_evidence').getCompound('9').getCompound('payment');
        var tag = server.persistentData.getCompound('xh_stage9_dragon_trial_v1').getCompound(playerId);
        var researchId = String(rule.research_any[0]);
        var proof = player.persistentData.getCompound('ld_research').getCompound(researchId);
        var actions = player.persistentData.getCompound('xh7_research_actions');
        var items = {};
        rule.items.forEach(function (row) { items[row.id] = count(row.id); });
        notes.reload = {uuid: String(player.uuid), stage: Number(LDLevel.stage(player)), level: Number(LDLevel.level(player)),
          balance: Number(LDShop.balance(LDShop.snapshot(player))), items: items, pending: LDShop.hasPending(player),
          payment: {committed: payment.getBoolean('committed'), receipt: String(payment.getString('receipt')),
            coins: Number(payment.getLong('coins'))},
          research: {id: researchId, chest: actions.getBoolean('legacy_chest'),
            bookshelf: actions.getBoolean('legacy_bookshelf'), receipt: String(proof.getString('receipt')),
            snbt: String(proof)},
          dragon: {version: Number(tag.getInt('version')), rule: String(tag.getString('rule')),
            player: String(tag.getString('player')), dragon: tag.hasUUID('dragon') ? String(tag.getUUID('dragon')) : '',
            damage: Number(tag.getDouble('damage')), maxHealth: Number(tag.getDouble('max_health')), snbt: String(tag)}};
        var d = notes.reload.dragon;
        requireCheck('same_player_stage_level', notes.reload.uuid === playerId && notes.reload.stage === 9 &&
          notes.reload.level >= Number(rule.level));
        requireCheck('committed_payment_and_stage', notes.reload.payment.committed &&
          notes.reload.payment.receipt.length > 0 && notes.reload.payment.coins === Number(rule.coins) &&
          LDLevel.validStageEvidence(player, 9) && !notes.reload.pending);
        requireCheck('crafted_research_persisted', notes.reload.research.chest && notes.reload.research.bookshelf &&
          notes.reload.research.receipt === 'xh7:legacy_workshop/' + playerId && XHResearch.completed(player, researchId));
        requireCheck('same_real_dragon_receipt', d.version === 1 && d.rule === 'xh_stage9:trial_dragon_melee_v1' &&
          d.player === playerId && d.dragon === dragonId && d.maxHealth === 200 &&
          Math.abs(d.damage - 223.9999918937683) < 0.000001);
        requireCheck('trial_still_accepts_receipt', XHTrial.progress(player, 9).completed);
      } catch (err) { error = String(err) + '\n' + String(err.stack || ''); }
      try {
        if (player && server.getPlayerList().getPlayers().contains(player)) server.getPlayerList().remove(player);
        notes.cleanup = LDTest.cleanup(server);
        checks.cleanup = notes.cleanup.length === 0;
      } catch (err) { error += '\n清理: ' + String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
