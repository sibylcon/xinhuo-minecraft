// PHASES: setup,wait:60,finish
// STATUS_PROTOCOL: 1
// F51「出安全区+探索段」安全窗口探针：walk2 的新隔离副本，同 UUID XH12Natural，从已付款猎场落点出生；
// 出生后立即原生步行向东出安全区（≤40 步×0.2 格），再继续原生步行探索（总步行 ≤600 步），本轮不攻击任何怪。
// 目标：验证离开出生点后能否安全获得探索凭证（出安全区后行走 ≥2400 cm 且距落点 (-128,0) 水平 ≥20 格）。
// 硬止损：生命≤6 或 3 格内僵尸≥2 → 立即本人 home home 并同 tick 下线；总 tick 上限 3600（180 秒场景兜底由 scenario.py 落地）。
var F51NaturalExploreProbe = (() => {
  var name = 'XH12Natural';
  var uuid = '57f26225-4ce0-4331-9dfa-1208fc496ad3';
  var dimension = 'liandong:hunting';
  var region = 'hunting_1';
  var expectedPosition = [-113.3, 64, 0.5];
  var expectedWorldSha256 = '89b3760c45b5bf6743598cb83b79455b5e19a509cef8aba35a0e4ced8249f47e';
  var landing = [-128, 0];
  var monitorRadius = 6, surroundRadius = 3, surroundZombies = 2;
  var exitStepLimit = 40, totalStepLimit = 600, stepLength = 0.2, stepEveryTicks = 2, maxTicks = 3600;
  var maxRows = 400, maxWaitMs = 100000;
  var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
  var Regions = Java.loadClass('cn.xinhuo.region.RegionRules');
  var Entity = Java.loadClass('net.minecraft.world.entity.Entity');
  var Objects = Java.loadClass('java.util.Objects');
  var UUID = Java.loadClass('java.util.UUID');
  var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
  var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
  var BlockPos = Java.loadClass('net.minecraft.core.BlockPos');
  var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
  var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
  var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
  var PosPacket = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
  var AcceptTeleport = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
  var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
  var id = UUID.fromString(uuid);
  var server, player, connection, playerEntityId, startTick, startedAt;
  var active = false, finished = false, receiptVerified = false;
  var sequence = 0, statusSequence = 0, rows = [], pending = [];
  var initial = null, lastSample = null, firstHit = null, firstStop = null;
  var stopSnapshot = null, issues = [], result = null;
  var finalTick = null, logoutVerified = false, lastHeartbeat = 0;
  var stepsDone = 0, heading = 0, exitedSafe = false, explorationAchieved = false;
  var pendingEvac = false, evacSent = false, hits = 0, walkBaseline = null, lastExploreSample = null;
  var prevHealth = null;

  function tick() { return Number(server.getTickCount()); }

  function record(kind, fields) {
    var row = Object.assign({ kind: kind, tick: tick(), sequence: ++sequence }, fields);
    rows[(sequence - 1) % maxRows] = row;
    return row;
  }

  function timeline() {
    var head = sequence > maxRows ? sequence % maxRows : 0;
    return rows.slice(head).concat(rows.slice(0, head));
  }

  function number(value, field) {
    var n = Number(value);
    if (value == null || !Number.isFinite(n)) throw Error('读值无效 ' + field);
    return n;
  }

  function position(entity) {
    return [number(entity.getX(), 'x'), number(entity.getY(), 'y'), number(entity.getZ(), 'z')];
  }

  function regionData(tag) {
    if (!tag) return null;
    return {
      dimension: String(tag.getString('dimension')),
      region: String(tag.getString('region')),
      version: Number(tag.getInt('version'))
    };
  }

  function health(entity) {
    return {
      health: number(entity.getHealth(), 'health'),
      absorption: number(entity.getAbsorptionAmount(), 'absorption')
    };
  }

  function snapshot(p) {
    return Object.assign(health(p), {
      position: position(p), dimension: String(p.level.dimension),
      currentRegion: regionData(Regions.regionAt(p.level, p.blockPosition())),
      onGround: Boolean(p.onGround()), air: number(p.getAirSupply(), 'air'),
      onFire: Boolean(p.isOnFire()), fireTicks: number(p.getRemainingFireTicks(), 'fireTicks'),
      alive: Boolean(p.isAlive())
    });
  }

  function describe(entity, from) {
    if (entity === null) return null;
    if (entity === undefined) throw Error('伤害实体读值缺失');
    var to = position(entity), dim = String(entity.level.dimension);
    var tag = Regions.source(entity), spawn = regionData(tag);
    if (spawn) {
      spawn.reason = String(tag.getString('spawn_reason'));
      spawn.originXZ = [Number(tag.getInt('origin_x')), Number(tag.getInt('origin_z'))];
    }
    return {
      uuid: String(entity.uuid), type: String(entity.type), dimension: dim, position: to,
      distance: dim === dimension ? Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) : null,
      spawn: spawn,
      currentRegion: regionData(Regions.regionAt(entity.level, entity.blockPosition()))
    };
  }

  function nearby(p, from) {
    var monsters = [];
    p.level.getEntitiesOfClass(Entity, p.getBoundingBox().inflate(monitorRadius)).forEach(entity => {
      if (!entity.isAlive() || entity.isRemoved() || String(entity.getEntityType().getCategory()) !== 'MONSTER') return;
      var row = describe(entity, from), spawn = row.spawn;
      row.qualifiedZombie = !!spawn && spawn.version > 0 && row.type === 'minecraft:zombie' &&
        spawn.dimension === dimension && spawn.region === region &&
        (spawn.reason === 'NATURAL' || spawn.reason === 'CHUNK_GENERATION');
      row.classification = row.qualifiedZombie ? '合格僵尸' : '其他敌对';
      monsters.push(row);
    });
    return monsters;
  }

  function own(p) {
    return !!player && !!p && String(p.uuid) === uuid && Number(p.getId()) === playerEntityId;
  }

  function walkCm(p) {
    var stats = p.getStats();
    return number(stats.getWalkDistance(), 'walk') + number(stats.getSprintDistance(), 'sprint') +
      number(stats.getCrouchDistance(), 'crouch');
  }

  function inSafe(p) {
    var regionNow = XHHunting.position(p);
    return !!regionNow && regionNow.region === region && !!XHHunting.safe(p.level, p.blockPosition(), regionNow);
  }

  function evidence() {
    return {
      expectedInput: { world: 'f51-natural-1118-terra-walk2', sha256: expectedWorldSha256 },
      player: { name: name, uuid: uuid, entityId: playerEntityId },
      initialized: receiptVerified, initial: initial, firstHit: firstHit,
      firstStop: firstStop, stopSample: stopSnapshot,
      stepsDone: stepsDone, exitedSafe: exitedSafe, explorationAchieved: explorationAchieved,
      pendingEvac: pendingEvac, evacSent: evacSent, damageHits: hits, walkBaseline: walkBaseline,
      startTick: startTick, finalTick: finalTick, lastPlayerTick: lastSample && lastSample.tick,
      logoutVerified: logoutVerified, issues: issues,
      droppedRows: Math.max(0, sequence - maxRows), timeline: timeline()
    };
  }

  function status(state, message, attachEvidence) {
    JsonIO.write('kubejs/exported/scenario-status.json', {
      version: 1, run_id: LDScenarioRun.id, sequence: ++statusSequence, state: state,
      tick: tick(), lastPlayerTick: lastSample && lastSample.tick,
      health: lastSample && lastSample.health,
      stepsDone: stepsDone, exitedSafe: exitedSafe, explorationAchieved: explorationAchieved,
      firstStop: firstStop,
      firstEvidence: attachEvidence ? evidence() : null,
      failure: message ? { message: message } : null
    });
  }

  // 记录停止原因并落盘；真正的 home home + 下线统一在 ServerTickEvent.Post 同 tick 执行。
  function stop(code, message, row) {
    if (!issues.some(issue => issue.code === code)) {
      issues.push({ code: code, message: message, tick: tick() });
    }
    if (firstStop) return;
    firstStop = { code: code, message: message, tick: tick(), sequence: row ? row.sequence : sequence };
    try { status('running', null, true); }
    catch (err) {
      issues.push({ code: 'write_failed', message: String(err), tick: tick() });
      console.error('[F51 探索探针] 证据写入失败 ' + String(err));
    }
  }

  // 硬止损：本人 home home（已授权路径），由 serverTick 在同一 tick 执行并下线。
  function evac(code, message) {
    stop(code, message, null);
    pendingEvac = true;
  }

  function damage(event, pre) {
    if (!active || finished) return;
    try {
      var p = event.getEntity();
      if (!own(p) || String(p.level.dimension) !== dimension) return;
      var row = record(pre ? 'damage_pre' : 'damage_post');
      row.player = snapshot(p);
      row.originalDamage = number(event.getOriginalDamage(), 'originalDamage');
      row.newDamage = number(event.getNewDamage(), 'newDamage');
      var source = event.getSource(), key = source.typeHolder().unwrapKey();
      row.damageType = key.isPresent() ? String(key.get().location()) : null;
      row.damageMessageId = String(source.getType());
      row.actual = describe(source.actual, row.player.position);
      row.immediate = describe(source.immediate, row.player.position);
      row.noSourceEntity = row.actual === null && row.immediate === null;
      if (pre) {
        pending.push(row);
        if (pending.length > 1) {
          pending.forEach(frame => { frame.reentrant = true; });
          stop('damage_reentrancy', '伤害事件重入，保留证据并停止归因', row);
        }
        return;
      }

      var before = pending.pop();
      row.preSequence = before ? before.sequence : null;
      if (!before || before.tick !== row.tick || before.damageType !== row.damageType ||
          before.damageMessageId !== row.damageMessageId ||
          (before.actual && before.actual.uuid) !== (row.actual && row.actual.uuid) ||
          (before.immediate && before.immediate.uuid) !== (row.immediate && row.immediate.uuid)) {
        stop('unmatched_post', '伤后事件缺少同 tick、同类型和同来源的伤前事件', row);
        return;
      }
      if (before.reentrant) return;
      row.healthLoss = Math.max(0, before.player.health - row.player.health);
      row.absorptionLoss = Math.max(0, before.player.absorption - row.player.absorption);
      if (row.healthLoss > 0 || row.absorptionLoss > 0) {
        hits++;
        if (!firstHit) firstHit = { pre: before, post: row };
      }
      guardPlayer(row.player);
    } catch (err) {
      stop('read_failed', '伤害事件遥测缺失 ' + String(err));
    }
  }

  function guardPlayer(state) {
    if (!state.alive) { evac('death', '玩家死亡'); return; }
    if (state.health <= 6) { evac('low_health', '生命降至 6 或以下'); return; }
    if (state.dimension !== dimension) stop('left_hunting', '玩家离开猎场维度');
  }

  function surroundCheck() {
    if (!player || finished || firstStop) return;
    var from = position(player), zombies3 = 0;
    player.level.getEntitiesOfClass(Entity, player.getBoundingBox().inflate(surroundRadius)).forEach(entity => {
      if (!entity.isAlive() || entity.isRemoved() || String(entity.getEntityType().getCategory()) !== 'MONSTER') return;
      if (String(entity.type) !== 'minecraft:zombie') return;
      var to = position(entity);
      if (Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) <= surroundRadius) zombies3++;
    });
    if (zombies3 >= surroundZombies) evac('surrounded', '3 格内僵尸达到 ' + zombies3 + ' 只');
  }

  function exploreSample(state) {
    var p = player, x = state.position[0], z = state.position[2];
    var cm = walkCm(p);
    var sample = {
      walkCm: cm, walkDelta: walkBaseline == null ? null : cm - walkBaseline,
      position: state.position.slice(),
      distToLanding: Math.hypot(x - landing[0], z - landing[1]),
      inSafe: inSafe(p),
      stepSinceLast: lastExploreSample == null ? null :
        Math.hypot(x - lastExploreSample.position[0], state.position[1] - lastExploreSample.position[1],
          z - lastExploreSample.position[2]),
      trial: XHTrial.progress(p, 1),
      monstersNearby: state.monsters.length
    };
    lastExploreSample = sample;
    record('explore_sample', sample);
    if (!exitedSafe && !sample.inSafe) {
      exitedSafe = true;
      record('exited_safe', { position: state.position.slice(), step: stepsDone });
    }
    if (!explorationAchieved && sample.trial.exploration) {
      explorationAchieved = true;
      record('exploration_achieved', { walkDelta: sample.walkDelta, distToLanding: sample.distToLanding, step: stepsDone });
      stop('exploration_done', '探索凭证已达成，提前收尾');
    }
  }

  function sample(event) {
    if (!active || finished) return;
    try {
      var p = event.getEntity();
      if (!own(p)) return;
      var state = snapshot(p);
      state.monsters = state.dimension === dimension ? nearby(p, state.position) : [];
      lastSample = record('player_tick_post', state);
      if (!firstStop && prevHealth != null && lastSample.health < prevHealth && pending.length === 0 &&
          !rows.some(row => row && (row.kind === 'damage_post') && row.tick === tick())) {
        stop('unattributed_health_loss', '逐 tick 生命下降，缺失配对伤害事件', lastSample);
      }
      prevHealth = lastSample.health;
      if (tick() % 10 === 0) exploreSample(state);
      guardPlayer(lastSample);
    } catch (err) {
      stop('read_failed', '玩家 tick 遥测缺失 ' + String(err));
    }
  }

  // 原生步行一步（沿用 f51_natural_hunt_walk.js 的 move 原语）：服务端接受的 0.2 格直线位移。
  function tryMove(dx, dz) {
    var p = player, w = p.serverLevel();
    var x = Number(p.getX()), y = Number(p.getY()), z = Number(p.getZ());
    if (Math.abs(y - 64) > .05) return false;
    var nx = x + dx, nz = z + dz;
    var feet = new BlockPos(Math.floor(nx), Math.floor(y), Math.floor(nz)), below = feet.below();
    var shape = w.getBlockState(below).getCollisionShape(w, below);
    var bbox = p.getBoundingBox().move(dx, 0, dz);
    if (!w.hasChunkAt(feet) || shape.isEmpty() || Math.abs(Number(shape.bounds().maxY) - 1) > .02 ||
        !w.noCollision(p, bbox)) return false;
    p.connection.handleMovePlayer(new Move(nx, y, nz, true));
    if (Math.abs(Number(p.getX()) - nx) > .15 || Math.abs(Number(p.getZ()) - nz) > .15) return false;
    return true;
  }

  function drive() {
    if (!active || finished || firstStop) return;
    try {
      var p = player;
      if (!p || p.isRemoved() || !p.isAlive()) { stop('death', '玩家死亡'); return; }
      if (Number(p.getHealth()) <= 6) { evac('low_health', '生命降至 6 或以下'); return; }
      if (stepsDone >= totalStepLimit) { stop('step_limit', '总步行达到 ' + totalStepLimit + ' 步上限'); return; }
      if (tick() > startTick + maxTicks) { stop('tick_limit', '总 tick 达到 ' + maxTicks + ' 上限'); return; }
      surroundCheck();
      if (firstStop) return;
      var moved = false;
      var offsets = [0, .35, -.35, .7, -.7, 1.05, -1.05];
      for (var i = 0; i < offsets.length && !moved; i++) {
        var angle = heading + offsets[i];
        if (Math.abs(angle) > 1.25) continue;
        if (tryMove(stepLength * Math.cos(angle), stepLength * Math.sin(angle))) {
          heading = angle;
          moved = true;
        }
      }
      if (!moved) { stop('terrain_blocked', '向东探索路线地形受阻，已停止'); return; }
      stepsDone++;
      record('walk_step', { step: stepsDone, heading: heading,
        phase: stepsDone <= exitStepLimit ? 'exit' : 'explore',
        position: position(p), inSafe: inSafe(p) });
      if (tick() % 10 === 0 && lastSample) exploreSample(lastSample);
      server.scheduleInTicks(stepEveryTicks, drive);
    } catch (err) {
      stop('read_failed', '步行驱动异常 ' + String(err));
    }
  }

  function pulse() {
    if (!active || finished) return;
    try {
      if (!player || !player.isAlive() || !connection || !connection.isConnected()) return;
      var seen = {}, posSeen = {};
      var scan = function (q) {
        if (q instanceof Out) {
          var k = String(q.getId());
          if (!seen[k]) { seen[k] = true; player.connection.handleKeepAlive(new In(q.getId())); }
        } else if (q instanceof PosPacket) {
          var k2 = String(q.getId());
          if (!posSeen[k2]) { posSeen[k2] = true; player.connection.handleAcceptTeleportPacket(new AcceptTeleport(q.getId())); }
        } else if (q instanceof Bundle) {
          var it = q.subPackets().iterator();
          while (it.hasNext()) scan(it.next());
        }
      };
      var it = connection.channel().outboundMessages().iterator();
      while (it.hasNext()) scan(it.next());
      server.scheduleInTicks(20, pulse);
    } catch (err) {
      stop('read_failed', '连接保活异常 ' + String(err));
    }
  }

  function finalize() {
    if (finished) return;
    active = false;
    finished = true;
    finalTick = tick();
    try {
      if (player && !player.isRemoved()) {
        stopSnapshot = record('before_logout', snapshot(player));
      }
    } catch (err) { stop('read_failed', '下线前快照缺失 ' + String(err)); }
    try {
      var list = server.getPlayerList(), online = list.getPlayer(id);
      if (own(online) && list.getPlayers().contains(online)) list.remove(online);
    } catch (err) { stop('logout_failed', '原生下线失败 ' + String(err)); }
    try {
      var cleanupIssues = LDTest.cleanup(server);
      logoutVerified = server.getPlayerList().getPlayer(id) === null && (!connection || !connection.isConnected());
      if (cleanupIssues.length || !logoutVerified) stop('logout_failed', '下线清理异常 ' + cleanupIssues.join(' | '));
    } catch (err) { stop('logout_failed', '下线核对失败 ' + String(err)); }

    var success = !!firstStop && firstStop.code === 'exploration_done';
    var message = success ? null : (issues.length ? issues[0].message : null);
    result = {
      version: 1, run_id: LDScenarioRun.id,
      checks: { '载入已付款自然档': receiptVerified, '探索凭证达成': explorationAchieved,
        '步行在上限内且全程原生': stepsDone > 0 && stepsDone <= totalStepLimit,
        '收尾下线干净': logoutVerified },
      notes: evidence(), error: message
    };
    if (message) JsonIO.write('kubejs/exported/scenario-failure.json', result);
    status(success || !message ? 'completed' : 'failed', message, true);
  }

  function serverTick(event) {
    if (!active || finished || !Objects.equals(event.getServer(), server)) return;
    try {
      if (pending.length) stop('unmatched_pre', '服务端 tick 末仍有未配对的伤前事件');
      if (player) {
        if (!connection || !connection.isConnected() || player.isRemoved() ||
            !own(server.getPlayerList().getPlayer(id))) stop('disconnect', '自然玩家已断线或离开玩家列表');
        guardPlayer({ health: health(player).health, alive: player.isAlive(), dimension: String(player.level.dimension) });
        if (!firstStop && tick() > startTick + maxTicks) stop('tick_limit', '总 tick 达到 ' + maxTicks + ' 上限');
        if (!firstStop) surroundCheck();
      }
      if (!firstStop && Date.now() - startedAt >= maxWaitMs) stop('timeout', '100 秒窗口结束仍未达成探索凭证');
      if (!firstStop && tick() > startTick + 1 && (!lastSample || lastSample.tick !== tick())) {
        stop('missing_tick', '缺少当前服务端 tick 的自然玩家采样');
      }
      if (!firstStop && Date.now() - lastHeartbeat >= 5000) {
        status('running', null, false);
        lastHeartbeat = Date.now();
      }
    } catch (err) { stop('read_failed', '服务端 tick 遥测缺失 ' + String(err)); }
    if (firstStop && !finished) {
      if (pendingEvac) {
        try {
          server.getCommands().performPrefixedCommand(player.createCommandSourceStack(), 'home home');
          evacSent = true;
        } catch (err) {
          issues.push({ code: 'evac_command_failed', message: String(err), tick: tick() });
        }
      }
      finalize();
    }
  }

  function onLogout(event) {
    if (active && own(event.player)) stop('disconnect', '自然玩家登出');
  }

  function setup(s) {
    if (server) throw Error('拒绝重复登录自然玩家');
    if (LDScenarioRun.scenario !== 'f51_natural_explore_probe') throw Error('本轮场景身份不符');
    server = s;
    startTick = tick();
    startedAt = lastHeartbeat = Date.now();
    active = true;
    try {
      var list = server.getPlayerList();
      if (list.getPlayer(id)) throw Error('同一自然 UUID 已在线');
      status('running', null, false);
      var carrier = LDTest.online(server, { stayInWorld: true, tickConnection: true });
      connection = carrier.connection.getConnection();
      list.remove(carrier);
      var profile = new Profile(id, name);
      player = LDTest.player(server, name, profile);
      playerEntityId = Number(player.getId());
      list.placeNewPlayer(connection, player, Cookie.createInitial(profile, false));
      initial = record('login', snapshot(player));
      walkBaseline = walkCm(player);
      var receipt = LDServices.receipt(player);
      receiptVerified = own(list.getPlayer(id)) && connection.isConnected() &&
        String(player.gameMode.getGameModeForPlayer()) === 'SURVIVAL' && initial.alive &&
        initial.dimension === dimension && !!initial.currentRegion && initial.currentRegion.region === region &&
        initial.position.every((coordinate, axis) => Math.abs(coordinate - expectedPosition[axis]) <= 0.05) &&
        !!receipt && receipt.state === 'delivered' && receipt.key === region && Number(receipt.cost) === 50;
      if (!receiptVerified) stop('wrong_input', '自然玩家、开局位置或 50 铜已交付行程不符');
      guardPlayer(initial);
      if (!firstStop) {
        server.scheduleInTicks(1, drive);
        server.scheduleInTicks(20, pulse);
      }
    } catch (err) { stop('setup_failed', '自然存档原生登录失败 ' + String(err)); }
    if (firstStop) finalize();
    return result || { checks: { '载入已付款自然档': receiptVerified }, notes: { initial: initial }, error: null };
  }

  function finish() {
    if (!server) throw Error('探针尚未启动');
    if (!finished) {
      stop('timeout', '等待阶段结束，未取得有效终态');
      finalize();
    }
    return result;
  }

  NativeEvents.onEvent(Priority.LOWEST,
    Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Pre'), e => damage(e, true));
  NativeEvents.onEvent(Priority.LOWEST,
    Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Post'), e => damage(e, false));
  NativeEvents.onEvent(Priority.LOWEST,
    Java.loadClass('net.neoforged.neoforge.event.tick.PlayerTickEvent$Post'), sample);
  NativeEvents.onEvent(Priority.LOWEST,
    Java.loadClass('net.neoforged.neoforge.event.tick.ServerTickEvent$Post'), serverTick);
  PlayerEvents.loggedOut(onLogout);
  return { setup: setup, finish: finish };
})();

ServerEvents.commandRegistry(e => {
  var commands = e.commands;
  e.register(commands.literal('ld-scenario').requires(source => source.hasPermission(2))
    .then(commands.literal('setup').executes(ctx => {
      JsonIO.write('kubejs/exported/scenario.json', F51NaturalExploreProbe.setup(ctx.source.server));
      return 1;
    }))
    .then(commands.literal('finish').executes(() => {
      JsonIO.write('kubejs/exported/scenario.json', F51NaturalExploreProbe.finish());
      return 1;
    })));
});
