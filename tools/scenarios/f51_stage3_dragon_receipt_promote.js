// PHASES: setup,wait:140,run
// 隔离生存玩家触发末地首龙、用近战包打头、等待原版死亡签发龙试炼收据。
// 冷末地建区块会停顿；YUNG 首龙召唤需约 600 游戏 tick，不能用 82 秒墙钟推断未生成。
var F51Dragon = {
  checks: {}, notes: {hits: [], heartbeats: 0}, player: null, connection: null, dragon: null,
  active: false, complete: false, error: '', lastHit: null, listeners: []
};

ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario').then(
  event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(source => source.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, state = F51Dragon, checks = state.checks, notes = state.notes;
      var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Trial = Java.loadClass('cn.xinhuo.compat.DragonTrialAccess');

      function requireCheck(name, ok) {
        checks[name] = !!ok;
        if (!ok) throw Error(name);
      }

      function receipt(player) {
        return server.persistentData.getCompound('xh_stage9_dragon_trial_v1')
          .getCompound(String(player.uuid));
      }

      function clean() {
        state.active = false;
        state.listeners.forEach(listener => bus.unregister(listener));
        state.listeners = [];
        if (state.player && server.getPlayerList().getPlayers().contains(state.player))
          server.getPlayerList().remove(state.player);
        notes.cleanup = LDTest.cleanup(server);
      }

      function setup() {
        var end = server.getLevel('minecraft:the_end');
        var fight = end.getDragonFight();
        var initial = fight.saveData().dragonUUID();
        requireCheck('fresh_end_without_tracked_dragon', !initial.isPresent() && end.getDragons().isEmpty());

        var Pos = Java.loadClass('net.minecraft.core.BlockPos');
        var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
        var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
        var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
        var UUID = Java.loadClass('java.util.UUID');
        var Packet = Java.loadClass('net.minecraft.network.protocol.game.ServerboundInteractPacket');
        var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
        var KeepOut = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
        var KeepIn = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
        var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
        var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
        var Consumer = Java.loadClass('java.util.function.Consumer');
        var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
        var Incoming = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent');
        var DamagePost = Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Post');
        var Rules = Java.loadClass('cn.xinhuo.compat.CombatRules');
        var platform = {x: 16.5, y: 172, z: 0.5};
        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        state.connection = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var profile = new Profile(UUID.fromString('60521ad6-2d8d-48b5-8d63-4fd125f79e6c'), 'DragonReceipt');
        var player = LDTest.player(server, 'DragonReceipt', profile);
        state.player = player;
        player.persistentData.putBoolean('ld_hub_seen', true);
        server.getPlayerList().placeNewPlayer(state.connection, player, Cookie.createInitial(profile, false));
        player.setGameMode(GameType.SURVIVAL);
        var xp = LDLevel.requiredXp(235);
        player.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        player.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        player.persistentData.putLong('ld_growth_xp', xp);
        player.persistentData.putLong('ld_growth_retained_xp', xp);
        var civ = player.persistentData.getCompound('ld_civilization');
        civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', 8);
        civ.putInt('verified_max', 8);
        player.persistentData.put('ld_civilization', civ);
        LDLevel.refresh(player);
        player.getInventory().clearContent();
        player.getInventory().selected = 0;
        var sword = Item.of('minecraft:netherite_sword');
        var Enchant = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
        var Mutable = Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
        var Reg = Java.loadClass('net.minecraft.core.registries.Registries').ENCHANTMENT;
        var Key = Java.loadClass('net.minecraft.resources.ResourceKey');
        var Id = Java.loadClass('net.minecraft.resources.ResourceLocation');
        var sharpness = server.registryAccess().registryOrThrow(Reg)
          .getHolderOrThrow(Key.create(Reg, Id.parse('minecraft:sharpness')));
        var enchantments = new Mutable(Enchant.getEnchantmentsForCrafting(sword));
        enchantments.set(sharpness, 5);
        Enchant.setEnchantments(sword, enchantments.toImmutable());
        player.getInventory().setItem(0, sword);
        requireCheck('normal_sharpness_sword', Enchant.getEnchantmentsForCrafting(player.getMainHandItem())
          .getLevel(sharpness) === 5);
        requireCheck('eligible_survival_player', Rules.stage(player) === 8 &&
          player.gameMode.getGameModeForPlayer() == GameType.SURVIVAL && !player.isCreative());
        requireCheck('no_receipt_before_fight', receipt(player).isEmpty());

        // 只复制前置台板和攻击站位，保持龙、晶体与死亡过程按原生逻辑推进。
        for (var x = 15; x <= 17; x++) for (var z = -1; z <= 1; z++)
          end.setBlockAndUpdate(new Pos(x, platform.y - 1, z), Blocks.OBSIDIAN.defaultBlockState());

        var seenHeartbeat = {}, latestPosition = null;
        function acknowledge() {
          var nextPosition = null;
          function packet(message) {
            if (message instanceof Bundle) {
              var sub = message.subPackets().iterator();
              while (sub.hasNext()) packet(sub.next());
            } else if (message instanceof KeepOut) {
              var key = String(message.getId());
              if (!seenHeartbeat[key]) {
                seenHeartbeat[key] = true;
                player.connection.handleKeepAlive(new KeepIn(message.getId()));
                notes.heartbeats++;
              }
            } else if (message instanceof PositionOut) {
              nextPosition = Number(message.getId());
            }
          }
          var packets = state.connection.channel().outboundMessages().iterator();
          while (packets.hasNext()) packet(packets.next());
          if (nextPosition !== null && latestPosition !== nextPosition) {
            latestPosition = nextPosition;
            player.connection.handleAcceptTeleportPacket(new PositionIn(nextPosition));
          }
        }

        function observe(damage) {
          // 只观察本次攻击包同步调用中的同一条龙；收据核对玩家归属。
          return state.lastHit && String(damage.getEntity().uuid) === notes.spawn.uuid;
        }

        var incoming = new Consumer({accept: function (damage) {
          try {
            if (observe(damage)) {
              state.lastHit.incoming = Number(damage.getAmount());
              state.lastHit.canceled = !!damage.isCanceled();
            }
          } catch (err) {
            notes.observerError = String(err);
          }
        }});
        var post = new Consumer({accept: function (damage) {
          try {
            if (observe(damage)) state.lastHit.applied = Number(damage.getNewDamage());
          } catch (err) {
            notes.observerError = String(err);
          }
        }});
        bus.addListener(Priority.LOWEST, true, Incoming, incoming);
        state.listeners.push(incoming);
        bus.addListener(Priority.LOWEST, DamagePost, post);
        state.listeners.push(post);

        player['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](
          end, platform.x, platform.y, platform.z, 0, 0);
        if (player.isChangingDimension()) player.hasChangedDimension();
        acknowledge();
        requireCheck('player_in_end', String(player.serverLevel().dimension) === 'minecraft:the_end');
        state.active = true;
        var started = Number(server.getTickCount()), lastSwing = started, progress = 0, beforeDeath = false;
        notes.startTick = started;
        var maxHealth = null;

        function swing(dragon) {
          var head = dragon.head;
          var attack = {
            tick: Number(server.getTickCount()), before: Number(dragon.getHealth()),
            removed: !!dragon.isRemoved(), ticking: !!end.isPositionEntityTicking(dragon.blockPosition()),
            invulnerableTicks: Number(dragon.invulnerableTime),
            phase: String(dragon.getPhaseManager().getCurrentPhase().getPhase()),
            incoming: null, canceled: null, applied: null
          };
          notes.hits.push(attack);
          player.connection.teleport(head.getX() + 2.4, head.getY() - 0.2, head.getZ(), 90, 0);
          acknowledge();
          state.lastHit = attack;
          try {
            player.connection.handleInteract(Packet.createAttackPacket(head, false));
          } finally {
            state.lastHit = null;
            player.connection.teleport(platform.x, platform.y, platform.z, 0, 0);
            acknowledge();
          }
          attack.after = Number(dragon.getHealth());
          attack.afterPhase = String(dragon.getPhaseManager().getCurrentPhase().getPhase());
          // 原版 EnderDragon.hurt() 在致命一击 reallyHurt() 扣血至 0 后会立即 setHealth(1.0F) 进入 Dying 阶段。
          attack.dyingClamp = attack.after === 1 && attack.afterPhase.indexOf('Dying') >= 0 && attack.applied >= attack.before;
          if (attack.applied > 0)
            progress += attack.dyingClamp ? attack.before : Math.max(0, attack.before - attack.after);
        }

        function step() {
          if (!state.active || state.complete) return;
          try {
            acknowledge();
            var tick = Number(server.getTickCount());
            var fightState = fight.saveData();
            notes.lastTick = tick;
            notes.fight = {killed: !!fightState.dragonKilled(), uuid: String(fightState.dragonUUID())};
            if (!state.connection.isConnected() || !server.getPlayerList().getPlayers().contains(player) ||
                player.isRemoved() || !player.isAlive() || String(player.serverLevel().dimension) !== 'minecraft:the_end')
              throw Error('战斗夹具玩家已离线、死亡或离开末地');
            if (!state.dragon && fightState.dragonUUID().isPresent()) {
              var expected = String(fightState.dragonUUID().get());
              var spawned = null, dragons = end.getDragons().iterator();
              while (dragons.hasNext() && !spawned) {
                var candidate = dragons.next();
                if (String(candidate.uuid) === expected) spawned = candidate;
              }
              if (spawned && spawned.isAlive()) {
                state.dragon = spawned;
                maxHealth = Number(spawned.getMaxHealth());
                notes.spawn = {uuid: String(spawned.uuid), tick: tick, health: Number(spawned.getHealth()), maxHealth: maxHealth};
                requireCheck('native_new_dragon_origin', Trial.hasOrigin(spawned));
                requireCheck('native_dragon_full_health', maxHealth === 200 && notes.spawn.health === maxHealth);
              }
            }
            var dragon = state.dragon;
            if (dragon) {
              var sameDragon = fightState.dragonUUID().isPresent() &&
                String(fightState.dragonUUID().get()) === notes.spawn.uuid;
              if (!sameDragon) throw Error('战斗管理器跟踪的龙已更换');
              notes.death = {removed: !!dragon.isRemoved(), health: Number(dragon.getHealth()),
                phase: String(dragon.getPhaseManager().getCurrentPhase().getPhase())};
              if (dragon.isRemoved()) {
                requireCheck('normal_fight_death', !!fightState.dragonKilled() &&
                  String(dragon.getRemovalReason()) === 'KILLED' && notes.death.health === 0);
                requireCheck('receipt_absent_before_death', beforeDeath);
                requireCheck('observed_twenty_percent_damage', progress >= maxHealth * 0.20);
                var signed = receipt(player);
                notes.receipt = {player: String(signed.getString('player')), dragon: signed.hasUUID('dragon') ?
                  String(signed.getUUID('dragon')) : null, damage: Number(signed.getDouble('damage')),
                  maxHealth: Number(signed.getDouble('max_health')), observedDamage: progress};
                requireCheck('signed_for_same_player_and_dragon', signed.getInt('version') === 1 &&
                  String(signed.getString('rule')) === 'xh_stage9:trial_dragon_melee_v1' &&
                  notes.receipt.player === String(player.uuid) && notes.receipt.dragon === notes.spawn.uuid);
                requireCheck('receipt_credits_effective_damage', notes.receipt.maxHealth === maxHealth &&
                  notes.receipt.damage >= maxHealth * 0.20);
                requireCheck('receipt_matches_observed_damage', Math.abs(notes.receipt.damage - progress) < 0.01);
                requireCheck('trial_consumes_signed_receipt', XHTrial.progress(player, 8).completed);
                state.complete = true;
                return;
              }
              beforeDeath = receipt(player).isEmpty();
              if (!beforeDeath) throw Error('龙普通死亡流程结束前已有签收据');
              if (dragon.isAlive() && notes.death.phase.indexOf('Dying') < 0 && tick - lastSwing >= 14) {
                if (notes.hits.length >= 42) throw Error('达到近战短测上限，保留伤害事件证据');
                if (!end.isPositionEntityTicking(dragon.blockPosition())) throw Error('龙所在区块未推进实体');
                swing(dragon);
                lastSwing = tick;
              }
            }
            if (tick - started >= 1460) throw Error('短测时限内缺少生成、普通死亡或签收据');
            server.scheduleInTicks(2, step);
          } catch (err) {
            state.active = false;
            state.error = String(err);
          }
        }
        server.scheduleInTicks(2, step);
      }

      try {
        if (phase === 'setup') setup();
        else if (phase === 'run') requireCheck('fight_complete', state.complete && !state.error);
        else throw Error('未知测试阶段 ' + phase);
      } catch (err) {
        if (!state.error) state.error = String(err);
      } finally {
        if (phase === 'run' || state.error) clean();
      }
      if (phase === 'run') checks.cleanup = notes.cleanup.length === 0;
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: state.error});
      return 1;
    }))));
