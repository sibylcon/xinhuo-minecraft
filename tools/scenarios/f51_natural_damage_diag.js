// PHASES: setup,wait:30,finish
// STATUS_PROTOCOL: 1
// 只读观察 walk2 的新隔离副本。记录后在原生服务端 tick 末下线。
var F51NaturalDamageDiag = (() => {
  var name = 'XH12Natural';
  var uuid = '57f26225-4ce0-4331-9dfa-1208fc496ad3';
  var dimension = 'liandong:hunting';
  var region = 'hunting_1';
  var expectedPosition = [-113.3, 64, 0.5];
  var expectedWorldSha256 = '89b3760c45b5bf6743598cb83b79455b5e19a509cef8aba35a0e4ced8249f47e';
  var radius = 7, maxRows = 160, maxWaitMs = 25000;
  var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
  var Regions = Java.loadClass('cn.xinhuo.region.RegionRules');
  var Entity = Java.loadClass('net.minecraft.world.entity.Entity');
  var Objects = Java.loadClass('java.util.Objects');
  var UUID = Java.loadClass('java.util.UUID');
  var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
  var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
  var id = UUID.fromString(uuid);
  var server, player, connection, playerEntityId, startTick, startedAt;
  var active = false, finished = false, receiptVerified = false;
  var sequence = 0, statusSequence = 0, rows = [], pending = [];
  var initial = null, lastSample = null, firstHit = null, firstStop = null;
  var nextPlayerTick = null, stopSnapshot = null, issues = [], result = null;
  var finalTick = null, logoutVerified = false, lastHeartbeat = 0;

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
    p.level.getEntitiesOfClass(Entity, p.getBoundingBox().inflate(radius)).forEach(entity => {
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

  function evidence() {
    return {
      expectedInput: { world: 'f51-natural-1118-terra-walk2', sha256: expectedWorldSha256 },
      player: { name: name, uuid: uuid, entityId: playerEntityId },
      initialized: receiptVerified, initial: initial, firstHit: firstHit,
      firstStop: firstStop, nextPlayerTick: nextPlayerTick, stopSample: stopSnapshot,
      startTick: startTick, finalTick: finalTick, lastPlayerTick: lastSample && lastSample.tick,
      logoutVerified: logoutVerified, issues: issues,
      droppedRows: Math.max(0, sequence - maxRows), timeline: timeline()
    };
  }

  function status(state, message, attachEvidence) {
    JsonIO.write('kubejs/exported/scenario-status.json', {
      version: 1, run_id: LDScenarioRun.id, sequence: ++statusSequence, state: state,
      tick: tick(), lastPlayerTick: lastSample && lastSample.tick,
      health: lastSample && lastSample.health, firstStop: firstStop,
      firstEvidence: attachEvidence ? evidence() : null,
      failure: message ? { message: message } : null
    });
  }

  function stop(code, message, row) {
    if (code !== 'first_actual_damage' && !issues.some(issue => issue.code === code)) {
      issues.push({ code: code, message: message, tick: tick() });
    }
    if (firstStop) return;
    firstStop = { code: code, message: message, tick: tick(), sequence: row ? row.sequence : sequence };
    // 先落盘，保持 running；伤害/登出回调退栈后才下线并发布终态。
    try { status('running', null, true); }
    catch (err) {
      issues.push({ code: 'write_failed', message: String(err), tick: tick() });
      console.error('[F51 伤害诊断] 首次证据写入失败 ' + String(err));
    }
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
        if (!firstHit) {
          firstHit = { pre: before, post: row };
          stop('first_actual_damage', '捕获首次实际生命或吸收扣减', row);
        }
      }
      guardPlayer(row.player);
    } catch (err) {
      stop('read_failed', '伤害事件遥测缺失 ' + String(err));
    }
  }

  function guardPlayer(state) {
    if (!state.alive) stop('death', '玩家死亡');
    if (state.health <= 6) stop('low_health', '生命降至 6 或以下');
    if (state.dimension !== dimension) stop('left_hunting', '玩家离开猎场维度');
  }

  function sample(event) {
    if (!active || finished) return;
    try {
      var p = event.getEntity();
      if (!own(p)) return;
      var state = snapshot(p);
      state.monsters = state.dimension === dimension ? nearby(p, state.position) : [];
      var previous = lastSample || initial;
      lastSample = record('player_tick_post', state);
      if (firstHit && !nextPlayerTick && lastSample.sequence > firstHit.post.sequence) {
        nextPlayerTick = lastSample;
      }
      guardPlayer(lastSample);
      if (!firstStop && previous && lastSample.health < previous.health) {
        stop('unattributed_health_loss', '逐 tick 生命下降，缺失配对伤害事件', lastSample);
      }
    } catch (err) {
      stop('read_failed', '玩家 tick 遥测缺失 ' + String(err));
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
        guardPlayer(stopSnapshot);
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

    var message = issues.length ? issues[0].message : null;
    result = {
      version: 1, run_id: LDScenarioRun.id,
      checks: { '载入已付款自然档': receiptVerified, '首次实际入伤已采集': !!firstHit,
        '安全止损与下线收尾': logoutVerified && !issues.length },
      notes: evidence(), error: message
    };
    if (message) JsonIO.write('kubejs/exported/scenario-failure.json', result);
    status(message ? 'failed' : 'completed', message, true);
  }

  function serverTick(event) {
    if (!active || finished || !Objects.equals(event.getServer(), server)) return;
    try {
      if (pending.length) stop('unmatched_pre', '服务端 tick 末仍有未配对的伤前事件');
      if (player) {
        if (!connection || !connection.isConnected() || player.isRemoved() ||
            !own(server.getPlayerList().getPlayer(id))) stop('disconnect', '自然玩家已断线或离开玩家列表');
        guardPlayer({ health: health(player).health, alive: player.isAlive(), dimension: String(player.level.dimension) });
      }
      if (!firstStop && Date.now() - startedAt >= maxWaitMs) stop('timeout', '25 秒等待窗口内未捕获首次实际伤害');
      if (!firstStop && tick() > startTick + 1 && (!lastSample || lastSample.tick !== tick())) {
        stop('missing_tick', '缺少当前服务端 tick 的自然玩家采样');
      }
      if (!firstStop && Date.now() - lastHeartbeat >= 5000) {
        status('running', null, false);
        lastHeartbeat = Date.now();
      }
    } catch (err) { stop('read_failed', '服务端 tick 遥测缺失 ' + String(err)); }
    if (firstStop) finalize();
  }

  function onLogout(event) {
    if (active && own(event.player)) stop('disconnect', '自然玩家登出');
  }

  function setup(s) {
    if (server) throw Error('拒绝重复登录自然玩家');
    if (LDScenarioRun.scenario !== 'f51_natural_damage_diag') throw Error('本轮场景身份不符');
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
      var receipt = LDServices.receipt(player);
      receiptVerified = own(list.getPlayer(id)) && connection.isConnected() &&
        String(player.gameMode.getGameModeForPlayer()) === 'SURVIVAL' && initial.alive &&
        initial.dimension === dimension && !!initial.currentRegion && initial.currentRegion.region === region &&
        initial.position.every((coordinate, axis) => Math.abs(coordinate - expectedPosition[axis]) <= 0.05) &&
        !!receipt && receipt.state === 'delivered' && receipt.key === region && Number(receipt.cost) === 50;
      if (!receiptVerified) stop('wrong_input', '自然玩家、开局位置或 50 铜已交付行程不符');
      guardPlayer(initial);
    } catch (err) { stop('setup_failed', '自然存档原生登录失败 ' + String(err)); }
    if (firstStop) finalize();
    return result || { checks: { '载入已付款自然档': receiptVerified }, notes: { initial: initial }, error: null };
  }

  function finish() {
    if (!server) throw Error('诊断尚未启动');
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
      JsonIO.write('kubejs/exported/scenario.json', F51NaturalDamageDiag.setup(ctx.source.server));
      return 1;
    }))
    .then(commands.literal('finish').executes(() => {
      JsonIO.write('kubejs/exported/scenario.json', F51NaturalDamageDiag.finish());
      return 1;
    })));
});
