// PHASES: setup,wait:20,run
// 从 F51 独立亲跑的同一条濒死龙继续原版死亡动画，只读校验签发。
var F51DragonResume = {checks: {}, notes: {}, player: null, dragon: null, listener: null};
ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario').then(
  event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(source => source.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, state = F51DragonResume, checks = state.checks, notes = state.notes;
      var pId = '60521ad6-2d8d-48b5-8d63-4fd125f79e6c', dragonId = 'f62c9811-2859-4c28-bc8a-f5c218c35281';
      var end = server.getLevel('minecraft:the_end'), fight = end.getDragonFight();
      var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
      var error = '';

      function check(name, ok) {
        checks[name] = !!ok;
        if (!ok) throw Error(name);
      }
      function receipt() {
        return server.persistentData.getCompound('xh_stage9_dragon_trial_v1').getCompound(pId);
      }
      function sameFightDragon(fightData) {
        var id = fightData.dragonUUID();
        return id.isPresent() && String(id.get()) === dragonId;
      }
      function clean() {
        if (state.listener) bus.unregister(state.listener);
        if (state.player && server.getPlayerList().getPlayers().contains(state.player))
          server.getPlayerList().remove(state.player);
        notes.cleanup = LDTest.cleanup(server);
      }

      try {
        if (phase === 'setup') {
          var initial = fight.saveData();
          check('same_saved_dragon_still_pending', sameFightDragon(initial) && !initial.dragonKilled());
          check('original_player_had_no_receipt_at_resume', receipt().isEmpty());
          var Consumer = Java.loadClass('java.util.function.Consumer');
          var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
          var Join = Java.loadClass('net.neoforged.neoforge.event.entity.EntityJoinLevelEvent');
          state.listener = new Consumer({accept: function (join) {
            var entity = join.getEntity();
            if (String(entity.uuid) !== dragonId) return;
            state.dragon = entity;
            notes.loadedDragon = {uuid: String(entity.uuid), loadedFromDisk: !!join.loadedFromDisk(),
              health: Number(entity.getHealth())};
          }});
          bus.addListener(Priority.NORMAL, Join, state.listener);

          var UUID = Java.loadClass('java.util.UUID');
          var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          var connection = carrier.connection.getConnection();
          server.getPlayerList().remove(carrier);
          var profile = new Profile(UUID.fromString(pId), 'DragonReceipt');
          var p = LDTest.player(server, 'DragonReceipt', profile);
          state.player = p;
          server.getPlayerList().placeNewPlayer(connection, p, Cookie.createInitial(profile, false));
          check('original_player_loaded_in_end', String(p.uuid) === pId &&
            String(p.serverLevel().dimension) === 'minecraft:the_end' && LDLevel.stage(p) === 8);
        } else if (phase === 'run') {
          check('same_zero_health_dragon_loaded', notes.loadedDragon && notes.loadedDragon.loadedFromDisk &&
            notes.loadedDragon.health === 0);
          var finalState = fight.saveData(), dragon = state.dragon;
          notes.death = {killed: !!finalState.dragonKilled(), removed: !!dragon.isRemoved(),
            reason: String(dragon.getRemovalReason()), uuid: String(dragon.uuid)};
          check('managed_normal_death_completed', sameFightDragon(finalState) && notes.death.killed &&
            notes.death.removed && notes.death.reason === 'KILLED');

          var signed = receipt();
          notes.receipt = {player: String(signed.getString('player')),
            dragon: signed.hasUUID('dragon') ? String(signed.getUUID('dragon')) : null,
            damage: Number(signed.getDouble('damage')), maxHealth: Number(signed.getDouble('max_health'))};
          check('signed_same_player_and_dragon', signed.getInt('version') === 1 &&
            String(signed.getString('rule')) === 'xh_stage9:trial_dragon_melee_v1' &&
            notes.receipt.player === pId && notes.receipt.dragon === dragonId);
          check('certified_damage_matches_saved_personal_damage', notes.receipt.maxHealth === 200 &&
            Math.abs(notes.receipt.damage - 223.9999918937683) < 0.000001 &&
            notes.receipt.damage >= notes.receipt.maxHealth * 0.20);
          check('trial_accepts_real_signed_receipt', XHTrial.progress(state.player, 8).completed);
        } else throw Error('未知阶段 ' + phase);
      } catch (err) {
        error = String(err);
      } finally {
        if (phase === 'run' || error) clean();
      }
      if (phase === 'run') checks.cleanup = notes.cleanup.length === 0;
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
