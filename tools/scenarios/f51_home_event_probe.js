// PHASES: wait:8,arm,wait:3,run
// F51 非自然短诊断：新 UUID 原生同连接重登后只执行一次 home；传送仅用于布置。
var F51HomeEventProbe = {
  checks: {},
  notes: {},
  events: {high: [], low: [], changed: []},
  listeners: [],
  errors: [],
  commandCalls: 0,
  armed: false,
  result: null
};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var server = ctx.source.server, S = F51HomeEventProbe;
      var checks = S.checks, notes = S.notes, error = '';
      var Bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
      var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
      var Consumer = Java.loadClass('java.util.function.Consumer');
      var Travel = Java.loadClass('net.neoforged.neoforge.event.entity.EntityTravelToDimensionEvent');
      var Changed = Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent');
      var FTBE = Java.loadClass('dev.ftb.mods.ftbessentials.util.FTBEPlayerData');
      var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
      var UUID = Java.loadClass('java.util.UUID');
      var Objects = Java.loadClass('java.util.Objects');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Direction = Java.loadClass('net.minecraft.core.Direction');
      var Box = Java.loadClass('net.minecraft.world.phys.AABB');
      var Monster = Java.loadClass('net.minecraft.world.entity.monster.Monster');

      function check(name, value) {
        checks[name] = Boolean(value);
        if (!value) throw Error(name);
      }

      function connected(p) {
        try {
          return Boolean(p && p.connection && p.connection.getConnection() &&
            p.connection.getConnection().isConnected());
        } catch (_) {
          return false;
        }
      }

      function sameConnection(p) {
        return Boolean(Objects.equals(p.connection.getConnection(), S.conn));
      }

      function snapshot(p) {
        if (!p) return null;
        var removal = null;
        try { removal = String(p.getRemovalReason()); } catch (_) {}
        return {
          uuid: String(p.uuid), entityId: Number(p.getId()),
          dimension: String(p.serverLevel().dimension),
          position: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
          tick: Number(server.tickCount), alive: Boolean(p.isAlive()),
          removed: Boolean(p.isRemoved()), removal: removal,
          online: Boolean(server.getPlayerList().getPlayers().contains(p)),
          connected: connected(p), connectionReused: sameConnection(p),
          creative: Boolean(p.isCreative()), spectator: Boolean(p.isSpectator()),
          op: Boolean(server.getPlayerList().isOp(p.getGameProfile())),
          permission2: Boolean(p.createCommandSourceStack().hasPermission(2)),
          changingDimension: Boolean(p.isChangingDimension())
        };
      }

      function homes(p) {
        var opt = FTBE.getOrCreate(p);
        if (!opt.isPresent()) throw Error('FTB Essentials 未创建玩家数据');
        var out = [], stream = opt.get().homeManager().destinations();
        try {
          var it = stream.iterator();
          while (it.hasNext()) {
            var entry = it.next(), tag = entry.destination().write();
            out.push({
              name: String(entry.name()), dim: String(tag.getString('dim')),
              x: Number(tag.getInt('x')), y: Number(tag.getInt('y')), z: Number(tag.getInt('z'))
            });
          }
        } finally {
          stream.close();
        }
        return out;
      }

      function findLevel(id) {
        var out = null, it = server.getAllLevels().iterator();
        while (it.hasNext()) {
          var level = it.next();
          if (String(level.dimension) === id) out = level;
        }
        return out;
      }

      function travelRow(event, tier) {
        var entity = event.getEntity(), live = server.getPlayerList().getPlayer(S.profile.getId());
        return {
          tier: tier, tick: Number(server.tickCount), uuid: String(entity.uuid),
          entityId: Number(entity.getId()), currentEntityId: live ? Number(live.getId()) : null,
          sourceDimension: String(entity.serverLevel().dimension),
          sourcePosition: [Number(entity.getX()), Number(entity.getY()), Number(entity.getZ())],
          target: String(event.getDimension().location()), canceled: Boolean(event.isCanceled()),
          alive: Boolean(entity.isAlive()), removed: Boolean(entity.isRemoved()),
          removal: String(entity.getRemovalReason()), connected: connected(entity)
        };
      }

      function changedRow(event) {
        var entity = event.getEntity();
        return {
          tick: Number(server.tickCount), uuid: String(entity.uuid),
          entityId: Number(entity.getId()), from: String(event.getFrom().location()),
          to: String(event.getTo().location()), alive: Boolean(entity.isAlive()),
          removed: Boolean(entity.isRemoved()), removal: String(entity.getRemovalReason())
        };
      }

      function addTravel(priority, tier, target) {
        var listener = new Consumer({accept: function(event) {
          try {
            if (String(event.getEntity().uuid) === S.uuid) target.push(travelRow(event, tier));
          } catch (err) { S.errors.push(tier + ': ' + String(err)); }
        }});
        Bus.addListener(priority, true, Travel, listener);
        S.listeners.push(listener);
      }

      function output() {
        JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      }

      function cleanup() {
        var out = [];
        S.listeners.forEach(function(listener) {
          try { Bus.unregister(listener); } catch (err) { out.push('注销监听: ' + String(err)); }
        });
        S.listeners = [];
        try {
          var online = S.profile ? server.getPlayerList().getPlayer(S.profile.getId()) : null;
          if (online && server.getPlayerList().getPlayers().contains(online)) {
            server.getPlayerList().remove(online);
          }
        } catch (err) {
          out.push('原生下线: ' + String(err));
        }
        try {
          var rest = LDTest.cleanup(server);
          if (rest.length) out = out.concat(rest);
        } catch (err) {
          out.push('LDTest 清理: ' + String(err));
        }
        return out;
      }

      function probe() {
        var error = '';
        try {
        var audit = JSON.parse(String(JsonIO.readString('kubejs/exported/liandong-economy-audit.json')));
        var auditTotal = Object.keys(audit.checks || {}).length;
        var auditFailed = Array.isArray(audit.failed) ? audit.failed.length : -1;
        notes.audit = {
          readTick: Number(server.tickCount), total: auditTotal, failed: auditFailed,
          logTruth: '本次新日志应含 [4B验收] 77项，失败 0'
        };
        check('启动运行审计77/0',
          Number(server.tickCount) >= 40 && auditTotal === 77 && auditFailed === 0);

        var setupTick = Number(server.tickCount);
        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        S.conn = carrier.connection.getConnection();
        S.profile = new Profile(UUID.randomUUID(), 'F51Probe' + String(LDScenarioRun.id).slice(0, 6));
        S.uuid = String(S.profile.getId());
        var p = LDTest.player(server, S.profile.getName(), S.profile);
        // 首次原生登录前只写一次；重登沿用已保存数据，阻止 50_hub 为旧实例排首登任务。
        p.persistentData.putBoolean('ld_hub_seen', true);
        server.getPlayerList().remove(carrier);
        server.getPlayerList().placeNewPlayer(S.conn, p, Cookie.createInitial(S.profile, false));
        S.p = p;
        p.setGameMode(GameType.SURVIVAL);
        p.initInventoryMenu();
        var initial = snapshot(p), spawnLoaded = p.serverLevel().hasChunkAt(p.blockPosition());
        notes.initial = {state: initial, spawnChunkLoaded: spawnLoaded};
        check('运行时随机纯测试UUID',
          S.uuid !== '57f26225-4ce0-4331-9dfa-1208fc496ad3' &&
          S.uuid !== '7b7a67b5-3a21-4ec2-a166-3a4f3f4a51b9');
        check('首次登录为加载出生点的主世界在线非OP生存未移除',
          spawnLoaded && initial.dimension === 'minecraft:overworld' && initial.online &&
          initial.alive && !initial.removed && !initial.creative && !initial.spectator &&
          !initial.op && !initial.permission2 && initial.connectionReused && initial.connected);

        var homeBlock = [Math.floor(initial.position[0]), Math.floor(initial.position[1]),
          Math.floor(initial.position[2])];
        var setResult = server.getCommands().performPrefixedCommand(p.createCommandSourceStack(), 'sethome home');
        var destinations = homes(p);
        var home = destinations.filter(function(row) { return row.name === 'home'; })[0] || null;
        S.home = home;
        notes.home = {setResult: setResult, block: homeBlock, readback: home, destinations: destinations};
        check('本人sethome后FTB读回主世界实际出生块',
          home && home.dim === 'minecraft:overworld' && home.x === homeBlock[0] &&
          home.y === homeBlock[1] && home.z === homeBlock[2]);
        check('家点登记仍在首次登录同tick', Number(server.tickCount) === setupTick);

        var hunting = findLevel('liandong:hunting');
        check('隔离世界猎场维度已加载', hunting);
        var landing = XHHunting.landing('hunting_1');
        check('猎场I安全落点存在', landing);
        var fx = Math.floor(Number(landing.x)), fy = Math.floor(Number(landing.y)),
          fz = Math.floor(Number(landing.z)), feet = new Pos(fx, fy, fz);
        hunting.getChunk(fx >> 4, fz >> 4);
        check('猎场I测点在预生成区块且有支撑和两格空间',
          hunting.hasChunkAt(feet) &&
          hunting.getBlockState(feet.below()).isFaceSturdy(hunting, feet.below(), Direction.UP) &&
          hunting.getBlockState(feet).getCollisionShape(hunting, feet).isEmpty() &&
          hunting.getBlockState(feet.above()).getCollisionShape(hunting, feet.above()).isEmpty());
        var source = [fx + 0.5, fy, fz + 0.5];
        p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](
          hunting, source[0], source[1], source[2], 0, 0);
        var moved = server.getPlayerList().getPlayer(S.profile.getId()) || p;
        S.p = moved;
        var placed = snapshot(moved);
        var area = Java.loadClass('cn.xinhuo.region.RegionRules').regionAt(hunting, feet);
        notes.placement = {
          state: placed, expected: source,
          region: area ? String(area.getString('region')) : null,
          scope: '只作布置，不计传送成功'
        };
        check('原生布置后当前玩家在猎场I测点在线未移除',
          placed && placed.dimension === 'liandong:hunting' && placed.online &&
          placed.alive && !placed.removed && placed.connectionReused && connected(moved) &&
          Math.abs(placed.position[0] - source[0]) <= 0.6 &&
          Math.abs(placed.position[1] - source[1]) <= 0.6 &&
          Math.abs(placed.position[2] - source[2]) <= 0.6 &&
          area && String(area.getString('region')) === 'hunting_1');
        var nearby = hunting.getEntitiesOfClass(Monster,
          new Box(source[0] - 6, source[1] - 4, source[2] - 6,
            source[0] + 6, source[1] + 4, source[2] + 6));
        notes.nearbyHostiles = nearby.size();
        check('测点六格内无怪', nearby.size() === 0);

        var old = moved, preReloginTick = Number(server.tickCount);
        var q = LDTest.relogin(server, old);
        S.p = q;
        var relogged = snapshot(q);
        notes.relogin = {
          oldEntityId: Number(old.getId()), oldRemoved: Boolean(old.isRemoved()),
          state: relogged, sameUUID: String(q.uuid) === S.uuid,
          sameConnection: relogged.connectionReused
        };
        check('remove后同profile同connection重登为猎场在线非OP生存未移除',
          server.getPlayerList().getPlayers().contains(q) && String(q.uuid) === S.uuid &&
          q.isAlive() && !q.isRemoved() && !q.isCreative() && !q.isSpectator() &&
          !server.getPlayerList().isOp(q.getGameProfile()) &&
          !q.createCommandSourceStack().hasPermission(2) && connected(q) &&
          relogged.connectionReused && relogged.dimension === 'liandong:hunting' &&
          Math.abs(relogged.position[0] - source[0]) <= 0.6 &&
          Math.abs(relogged.position[1] - source[1]) <= 0.6 &&
          Math.abs(relogged.position[2] - source[2]) <= 0.6);
        check('首次登录、布置与重登仍在同tick',
          Number(server.tickCount) === setupTick && preReloginTick === setupTick);

        addTravel(Priority.HIGHEST, 'HIGHEST', S.events.high);
        addTravel(Priority.LOWEST, 'LOWEST', S.events.low);
        var changedListener = new Consumer({accept: function(event) {
          try {
            if (String(event.getEntity().uuid) === S.uuid) S.events.changed.push(changedRow(event));
          } catch (err) { S.errors.push('Changed: ' + String(err)); }
        }});
        Bus.addListener(Priority.LOWEST, Changed, changedListener);
        S.listeners.push(changedListener);
        check('目标事件监听已注册', S.listeners.length === 3);

        var commandTick = Number(server.tickCount);
        S.commandCalls++;
        var commandResult = server.getCommands().performPrefixedCommand(
          q.createCommandSourceStack(), 'home home');
        var afterTick = Number(server.tickCount);
        var current = server.getPlayerList().getPlayer(S.profile.getId());
        S.p = current || q;
        var after = snapshot(S.p);
        var expected = [home.x + 0.5, home.y + 0.1, home.z + 0.5];
        var actual = after ? after.position : null;
        var diff = actual ? [actual[0] - expected[0], actual[1] - expected[1],
          actual[2] - expected[2]] : null;
        var exactHome = after && after.dimension === 'minecraft:overworld' && diff &&
          Math.abs(diff[0]) <= 0.000001 && Math.abs(diff[1]) <= 0.000001 &&
          Math.abs(diff[2]) <= 0.000001;
        var high = S.events.high.length === 1 ? S.events.high[0] : null;
        var low = S.events.low.length === 1 ? S.events.low[0] : null;
        notes.homeCall = {
          calls: S.commandCalls, command: 'home home', commandResult: commandResult,
          commandTick: commandTick, afterTick: afterTick, expected: expected,
          actual: actual, delta: diff, exactHome: Boolean(exactHome), after: after,
          high: S.events.high, low: S.events.low, changed: S.events.changed
        };
        check('只调用一次home且HIGHEST/LOWEST同tick捕获目标UUID',
          S.commandCalls === 1 && commandTick === setupTick && afterTick === setupTick &&
          high && low && high.tick === setupTick && low.tick === setupTick &&
          high.uuid === S.uuid && low.uuid === S.uuid &&
          high.sourceDimension === 'liandong:hunting' &&
          low.sourceDimension === 'liandong:hunting' &&
          high.target === 'minecraft:overworld' && low.target === 'minecraft:overworld');
        check('监听回调无异常', S.errors.length === 0);

        var result = low.canceled ? 'event_canceled' :
          (!after || !after.alive || after.removed) ? 'removed_without_landing' :
          exactHome ? 'arrived_exact_center' : 'unchanged_or_offset';
        notes.classification = {
          result: result, highCanceled: high.canceled, lowCanceled: low.canceled,
          oldEntityId: Number(q.getId()), currentEntityId: after ? after.entityId : null,
          currentRemoved: after ? after.removed : null,
          currentDimension: after ? after.dimension : null,
          changedEntityIds: S.events.changed.map(function(row) { return row.entityId; })
        };
        check('home结果属于事件取消、移除或精确中心到达',
          result === 'event_canceled' || result === 'removed_without_landing' ||
          result === 'arrived_exact_center');
        check('ChangedEvent与最终结果一致',
          result === 'arrived_exact_center' ? S.events.changed.length === 1 :
          S.events.changed.length === 0);
        notes.boundary =
          '同一隔离世界、新随机UUID、完整内存连接、原生placeNewPlayer重登；' +
          '家点由本人sethome并读回，猎场传送只作布置；只执行一次home并在同tick记录。' +
          '不加载自然档、不重放旧命令、不追加退回控制、不生成/清除/攻击怪物。';
      } catch (err) {
        error = String(err) + '\n' + String(err.stack || '');
        notes.exception = {
          tick: Number(server.tickCount), events: S.events,
          player: (function() { try { return snapshot(S.p); } catch (_) { return null; } })()
        };
      } finally {
        var cleanupErrors = cleanup();
        notes.cleanup = cleanupErrors;
        checks['监听反注册、原生下线及连接清理无异常'] = cleanupErrors.length === 0;
        if (cleanupErrors.length && !error) error = cleanupErrors.join('\n');
      }

        S.result = {checks: checks, notes: notes, error: error};
      }

      try {
        if (phase === 'arm') {
          check('一次性服务端探针仅排程一次', !S.armed);
          S.armed = true;
          notes.arm = {
            tick: Number(server.tickCount), delayTicks: 1,
            execution: '真实服务端 tick 回调，已脱离 Brigadier 命令栈'
          };
          server.scheduleInTicks(1, probe);
        } else if (phase === 'run') {
          if (!S.result) throw Error('一次性服务端探针尚未就绪');
        } else {
          throw Error('未知阶段 ' + phase);
        }
      } catch (err) {
        error = String(err) + '\n' + String(err.stack || '');
      }

      if (phase === 'run' && S.result) {
        JsonIO.write('kubejs/exported/scenario.json', S.result);
      } else {
        output();
      }
      return 1;
    }))));
