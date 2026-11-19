// PHASES: run
// 仅在 F51 自然档隔离副本运行；唯一一次回家由下一原生 tick 的服务端调度执行。
var F51NaturalEvacuationRetry = {
  checks: {},
  notes: {},
  ticks: {},
  cleanup: [],
  commandCalls: 0,
  armed: false,
  executing: false,
  finished: false,
  terminalAttempted: false,
  status: 'idle',
  error: ''
};

var f51WriteNaturalEvacuationTerminal = function(S, status, error) {
  if (S.terminalAttempted) return;
  S.terminalAttempted = true;

  try {
    JsonIO.write('kubejs/exported/scenario.json', {
      version: 1,
      run_id: LDScenarioRun.id,
      status: status,
      stopped: status !== 'completed',
      completed: status === 'completed',
      checks: S.checks,
      before: S.notes.before || null,
      after: S.notes.after || null,
      post_command_at_destination: S.notes.postCommandAtDestination || null,
      stored_home: S.notes.home || null,
      command: {
        text: S.notes.commandText || 'home home',
        called: S.commandCalls === 1
      },
      ticks: S.ticks,
      notes: S.notes,
      error: error || null,
      exception: error || null,
      cleanup: S.cleanup || []
    });
    S.notes.terminalWriteError = null;
  } catch (err) {
    S.notes.terminalWriteError =
      String(err) + (err && err.stack ? '\n' + String(err.stack) : '');
  } finally {
    S.finished = true;
    console.info('F51_EVAC_TERMINAL ' + LDScenarioRun.id);
  }

  if (S.notes.terminalWriteError) {
    console.error('[F51撤离终态写盘失败] ' + S.notes.terminalWriteError);
  }
};

var f51RunNaturalEvacuation = function(server, S) {
  if (S.executing || S.finished) return;
  S.executing = true;

  var checks = S.checks;
  var notes = S.notes;
  var ticks = S.ticks;
  var success = false;
  var status = 'stopped';
  var error = '';
  var commandCalled = false;
  var carrier = null;
  var carrierRemovalAttempted = false;
  var conn = null;
  var profile = null;
  var p = null;
  var cleanupTarget = null;
  var materialIds = [
    'minecraft:iron_ingot',
    'minecraft:copper_ingot',
    'create:andesite_alloy',
    'ars_nouveau:source_gem'
  ];

  var close = function(a, b, epsilon) {
    return Math.abs(Number(a) - Number(b)) <= epsilon;
  };

  var currentPlayer = function() {
    if (!profile) return null;
    var live = server.getPlayerList().getPlayer(profile.getId());
    if (!live || !server.getPlayerList().getPlayers().contains(live)) return null;
    return live;
  };

  var connected = function(player) {
    try {
      return Boolean(player && player.connection &&
        player.connection.getConnection() &&
        player.connection.getConnection().isConnected());
    } catch (_) {
      return false;
    }
  };

  var sameConnection = function(player) {
    try {
      return Boolean(player && conn &&
        Java.loadClass('java.util.Objects').equals(
          player.connection.getConnection(), conn
        ));
    } catch (_) {
      return false;
    }
  };

  var inventoryRows = function(player) {
    var rows = [];
    for (var i = 0; i < 36; i++) {
      var stack = player.getInventory().getItem(i);
      if (stack.isEmpty()) continue;
      rows.push({
        slot: i,
        id: String(stack.id),
        count: Number(stack.getCount())
      });
    }
    return rows;
  };

  var keyMaterials = function(player) {
    var result = {};
    materialIds.forEach(function(id) {
      var count = 0;
      for (var i = 0; i < 36; i++) {
        var stack = player.getInventory().getItem(i);
        if (!stack.isEmpty() && String(stack.id) === id) {
          count += Number(stack.getCount());
        }
      }
      result[id] = count;
    });
    return result;
  };

  var snapshot = function(player) {
    if (!player) return null;
    var live = currentPlayer();
    var rows = inventoryRows(player);
    var freeSlots = 0;
    for (var i = 0; i < 36; i++) {
      if (player.getInventory().getItem(i).isEmpty()) freeSlots++;
    }
    return {
      uuid: String(player.uuid),
      entityId: Number(player.getId()),
      dimension: String(player.serverLevel().dimension),
      position: [Number(player.getX()), Number(player.getY()), Number(player.getZ())],
      health: Number(player.getHealth()),
      food: Number(player.getFoodData().getFoodLevel()),
      level: Number(LDLevel.level(player)),
      xp: Number(LDLevel.xp(player)),
      stage: Number(LDLevel.stage(player)),
      balance: Number(LDShop.balance(LDShop.snapshot(player))),
      selectedSlot: Number(player.getInventory().selected),
      keyMaterials: keyMaterials(player),
      freeSlots: freeSlots,
      inventory: rows,
      trial: XHTrial.progress(player, 1),
      alive: Boolean(player.isAlive()),
      removed: Boolean(player.isRemoved()),
      removal: (function() {
        try { return String(player.getRemovalReason()); } catch (_) { return null; }
      })(),
      online: Boolean(live && !live.isRemoved()),
      playerListCurrent: Boolean(live),
      playerListEntityId: live ? Number(live.getId()) : null,
      playerListSameEntity: Boolean(live && Number(live.getId()) === Number(player.getId())),
      connected: connected(player),
      connectionReused: sameConnection(player),
      creative: Boolean(player.isCreative()),
      spectator: Boolean(player.isSpectator()),
      op: Boolean(server.getPlayerList().isOp(player.getGameProfile())),
      permission2: Boolean(player.createCommandSourceStack().hasPermission(2)),
      tick: Number(server.tickCount)
    };
  };

  var playerPointer = function(player) {
    if (!player) return null;
    return {
      uuid: String(player.uuid),
      entityId: Number(player.getId()),
      removed: Boolean(player.isRemoved()),
      alive: Boolean(player.isAlive()),
      playerListCurrent: Boolean(
        server.getPlayerList().getPlayers().contains(player)
      )
    };
  };

  var homes = function(player) {
    var FTBE = Java.loadClass('dev.ftb.mods.ftbessentials.util.FTBEPlayerData');
    var optional = FTBE.getOrCreate(player);
    if (!optional.isPresent()) throw Error('FTB Essentials 未提供自然玩家数据');
    var out = [];
    var stream = optional.get().homeManager().destinations();
    try {
      var iterator = stream.iterator();
      while (iterator.hasNext()) {
        var entry = iterator.next();
        var tag = entry.destination().write();
        out.push({
          name: String(entry.name()),
          dimension: String(tag.getString('dim')),
          x: Number(tag.getInt('x')),
          y: Number(tag.getInt('y')),
          z: Number(tag.getInt('z'))
        });
      }
    } finally {
      stream.close();
    }
    return out;
  };

  var requireCheck = function(name, value) {
    checks[name] = Boolean(value);
    if (!value) throw Error(name);
  };

  var cleanup = function(preferredLive) {
    if (notes.cleanupCalled) return S.cleanup;
    notes.cleanupCalled = true;
    var issues = [];
    var live = preferredLive || null;
    ticks.cleanupStart = Number(server.tickCount);

    if (!live && profile) {
      try {
        live = server.getPlayerList().getPlayer(profile.getId());
      } catch (err) {
        issues.push('读取当前UUID玩家: ' + String(err));
      }
    }

    notes.nativeRemoveCalled = false;
    notes.onlineAfterRemove = null;
    notes.nativeRemove = {
      uuid: profile ? String(profile.getId()) : null,
      entityId: live ? Number(live.getId()) : null,
      presentBefore: null,
      removedBefore: null,
      called: false,
      removedAfter: null,
      presentAfter: null,
      tickBefore: Number(server.tickCount),
      tickAfter: null
    };

    try {
      notes.nativeRemove.presentBefore = Boolean(
        live && server.getPlayerList().getPlayers().contains(live)
      );
      notes.nativeRemove.removedBefore = live ? Boolean(live.isRemoved()) : null;
    } catch (err) {
      notes.nativeRemoveReadError = String(err);
    }

    try {
      if (live) {
        server.getPlayerList().remove(live);
        notes.nativeRemoveCalled = true;
        notes.nativeRemove.called = true;
      }
    } catch (err) {
      issues.push('原生remove: ' + String(err));
    }

    ticks.nativeRemoveDone = Number(server.tickCount);
    notes.nativeRemove.tickAfter = ticks.nativeRemoveDone;
    try {
      var afterRemove = profile
        ? server.getPlayerList().getPlayer(profile.getId())
        : null;
      notes.onlineAfterRemove = Boolean(afterRemove);
      notes.nativeRemove.presentAfter = Boolean(afterRemove);
      notes.nativeRemove.removedAfter =
        live ? Boolean(live.isRemoved()) : null;
      if (afterRemove) issues.push('原生remove后当前UUID仍在玩家列表');
    } catch (err) {
      issues.push('remove后玩家核对: ' + String(err));
    }

    try {
      var remaining = LDTest.cleanup(server);
      if (remaining && remaining.length) {
        remaining.forEach(function(item) {
          issues.push(String(item));
        });
      }
    } catch (err) {
      issues.push('LDTest.cleanup: ' + String(err));
    }

    ticks.ldTestCleanupDone = Number(server.tickCount);
    try {
      var afterCleanup = profile
        ? server.getPlayerList().getPlayer(profile.getId())
        : null;
      notes.afterLdTestCleanup = {
        tick: ticks.ldTestCleanupDone,
        currentAbsent: afterCleanup === null,
        connectionConnected: conn ? Boolean(conn.isConnected()) : null
      };
      if (afterCleanup) issues.push('LDTest清理后当前UUID仍在玩家列表');
    } catch (err) {
      issues.push('LDTest清理后玩家核对: ' + String(err));
    }

    ticks.cleanupFinished = Number(server.tickCount);
    ticks.cleanup = ticks.cleanupFinished;
    S.cleanup = issues;
    notes.cleanup = issues;
    return issues;
  };

  try {
    if (S.commandCalls !== 0) throw Error('逻辑已执行，拒绝重入');

    ticks.entry = Number(server.tickCount);
    ticks.scheduledEntry = ticks.entry;
    ticks.loginStart = ticks.entry;

    var UUID = Java.loadClass('java.util.UUID');
    var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
    var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
    var playerUuid = '57f26225-4ce0-4331-9dfa-1208fc496ad3';

    carrier = LDTest.online(server, {
      stayInWorld: true,
      tickConnection: true
    });
    requireCheck('LDTest carrier已建立完整内存连接', Boolean(carrier));
    conn = carrier.connection.getConnection();
    notes.carrier = {
      entityId: Number(carrier.getId()),
      uuid: String(carrier.uuid),
      connected: Boolean(conn && conn.isConnected()),
      tick: Number(server.tickCount)
    };
    requireCheck('carrier连接在线', Boolean(conn && conn.isConnected()));

    server.getPlayerList().remove(carrier);
    carrierRemovalAttempted = true;
    notes.carrierRemoved = !server.getPlayerList().getPlayers().contains(carrier);
    requireCheck('carrier在自然玩家登录前移除', notes.carrierRemoved);

    profile = new Profile(UUID.fromString(playerUuid), 'XH12Natural');
    p = LDTest.player(server, 'XH12Natural', profile);
    requireCheck('自然UUID原生ServerPlayer已创建', Boolean(p));

    notes.nativeLoginAttempted = true;
    server.getPlayerList().placeNewPlayer(
      conn, p, Cookie.createInitial(profile, false)
    );
    notes.nativeLoginPlaced = true;
    ticks.afterLogin = Number(server.tickCount);
    p = currentPlayer();
    requireCheck(
      'player list存在当前UUID实体',
      Boolean(p) &&
        server.getPlayerList().getPlayers().contains(p) &&
        !p.isRemoved()
    );

    notes.before = snapshot(p);
    var initialTick = Number(server.tickCount);
    notes.login = {
      tick: initialTick,
      attemptUuid: playerUuid,
      currentUuid: notes.before.uuid,
      sameConnection: notes.before.connectionReused,
      carrierRemovalAttempted: carrierRemovalAttempted
    };

    requireCheck(
      '固定自然UUID同连接原生登录成功',
      notes.before.uuid === playerUuid &&
        notes.before.online &&
        notes.before.playerListCurrent &&
        !notes.before.removed &&
        notes.before.connected &&
        notes.before.connectionReused
    );
    requireCheck(
      '自然玩家为在线非OP生存态',
      String(p.gameMode.getGameModeForPlayer()) === 'SURVIVAL' &&
        !notes.before.creative &&
        !notes.before.spectator &&
        notes.before.alive &&
        !notes.before.op &&
        !notes.before.permission2
    );
    requireCheck(
      '原档仍在猎场已知落点',
      notes.before.dimension === 'liandong:hunting' &&
        close(notes.before.position[0], -113.3, 0.05) &&
        close(notes.before.position[1], 64, 0.05) &&
        close(notes.before.position[2], 0.5, 0.05)
    );
    requireCheck(
      '原生命约5.29且饥饿19',
      close(notes.before.health, 5.287877082824707, 0.001) &&
        notes.before.food === 19
    );
    requireCheck(
      '原阶段等级经验币材料与容量连续',
      notes.before.stage === 0 &&
        notes.before.level === 9 &&
        notes.before.xp === 1658 &&
        notes.before.balance === 103 &&
        notes.before.keyMaterials['minecraft:iron_ingot'] === 0 &&
        notes.before.keyMaterials['minecraft:copper_ingot'] === 0 &&
        notes.before.keyMaterials['create:andesite_alloy'] === 0 &&
        notes.before.keyMaterials['ars_nouveau:source_gem'] === 5 &&
        notes.before.freeSlots === 3
    );
    requireCheck(
      '原试炼仍为0比3且未探索完成',
      Number(notes.before.trial.kills) === 0 &&
        Number(notes.before.trial.required) === 3 &&
        notes.before.trial.exploration === false &&
        notes.before.trial.completed === false
    );
    requireCheck(
      '登录及初始核对仍在调度同一原生tick',
      ticks.scheduledEntry === initialTick &&
        notes.before.tick === initialTick
    );

    var destinations = homes(p);
    var home = destinations.filter(function(row) {
      return row.name === 'home';
    })[0] || null;
    notes.home = {
      readTick: Number(server.tickCount),
      readback: home,
      destinations: destinations,
      expectedBlock: {
        dimension: 'minecraft:overworld',
        x: -879,
        y: 83,
        z: 191
      }
    };
    requireCheck(
      '原存home位于主世界基地块',
      Boolean(home) &&
        home.dimension === 'minecraft:overworld' &&
        home.x === -879 &&
        home.y === 83 &&
        home.z === 191
    );
    requireCheck(
      '原存home读取仍在登录同一原生tick',
      Number(server.tickCount) === ticks.scheduledEntry
    );

    ticks.beforeCommand = Number(server.tickCount);
    S.commandCalls++;
    notes.commandText = 'home home';
    ticks.commandCalled = ticks.beforeCommand;
    commandCalled = true;
    server.getCommands().performPrefixedCommand(
      p.createCommandSourceStack(), 'home home'
    );
    ticks.afterCommand = Number(server.tickCount);

    p = currentPlayer();
    requireCheck(
      'player list当前UUID实体回家后仍在线未移除',
      Boolean(p) &&
        server.getPlayerList().getPlayers().contains(p) &&
        !p.isRemoved() &&
        p.isAlive()
    );

    notes.postCommandAtDestination = snapshot(p);
    notes.after = snapshot(p);
    ticks.afterChecks = Number(server.tickCount);
    var landed = notes.postCommandAtDestination;
    var exactDestination =
      landed.dimension === 'minecraft:overworld' &&
      close(landed.position[0], -878.5, 0.000001) &&
      close(landed.position[1], 83.1, 0.000001) &&
      close(landed.position[2], 191.5, 0.000001);

    requireCheck('本人原生home一次并精确到达已存家点', exactDestination);
    requireCheck(
      '当前UUID实体与连接在回家后保持在线',
      landed.online &&
        landed.playerListCurrent &&
        !landed.removed &&
        landed.alive &&
        landed.connected &&
        landed.connectionReused
    );
    requireCheck(
      '回家前后与全部核对均在同一原生tick',
      ticks.scheduledEntry === ticks.beforeCommand &&
        ticks.beforeCommand === ticks.commandCalled &&
        ticks.commandCalled === ticks.afterCommand &&
        ticks.afterCommand === ticks.afterChecks &&
        Number(server.tickCount) === ticks.scheduledEntry &&
        landed.tick === ticks.scheduledEntry
    );
    requireCheck(
      '生命与食物不变',
      close(landed.health, notes.before.health, 0.000001) &&
        landed.food === notes.before.food
    );
    requireCheck(
      '阶段等级经验币与全部36格资产不变',
      landed.stage === notes.before.stage &&
        landed.level === notes.before.level &&
        landed.xp === notes.before.xp &&
        landed.balance === notes.before.balance &&
        JSON.stringify(landed.keyMaterials) ===
          JSON.stringify(notes.before.keyMaterials) &&
        JSON.stringify(landed.inventory) ===
          JSON.stringify(notes.before.inventory) &&
        landed.freeSlots === notes.before.freeSlots &&
        landed.selectedSlot === notes.before.selectedSlot
    );
    requireCheck(
      '试炼进度与回家前完全一致',
      JSON.stringify(landed.trial) === JSON.stringify(notes.before.trial)
    );
    requireCheck('home命令调用计数恰为一次', S.commandCalls === 1);

    success = true;
    status = 'completed';
  } catch (err) {
    error = String(err) + (err && err.stack ? '\n' + String(err.stack) : '');
    status = 'stopped';
    try {
      cleanupTarget = currentPlayer();
      notes.failure = {
        tick: Number(server.tickCount),
        commandCalls: S.commandCalls,
        before: notes.before || null,
        postCommandAtDestination: notes.postCommandAtDestination || null,
        after: notes.after || null,
        current: playerPointer(cleanupTarget)
      };
    } catch (evidenceError) {
      notes.failureEvidenceError = String(evidenceError);
    }
  } finally {
    var cleanupIssues = cleanup(cleanupTarget);
    checks['真实native remove后当前UUID不在玩家列表'] =
      notes.nativeRemoveCalled === true &&
      notes.onlineAfterRemove === false;
    checks['LDTest carrier与连接清理无异常'] = cleanupIssues.length === 0;
    checks['原生remove、LDTest清理与终态均在同一原生tick'] =
      ticks.cleanupStart === ticks.scheduledEntry &&
      ticks.nativeRemoveDone === ticks.scheduledEntry &&
      ticks.ldTestCleanupDone === ticks.scheduledEntry &&
      ticks.cleanupFinished === ticks.scheduledEntry;
    checks['清理后当前UUID与连接均已释放'] =
      Boolean(notes.afterLdTestCleanup) &&
      notes.afterLdTestCleanup.currentAbsent === true &&
      notes.afterLdTestCleanup.connectionConnected === false;
    checks['首异常取证未妨碍已登录玩家原生下线'] =
      success ||
      !notes.nativeLoginPlaced ||
      (
        notes.nativeRemoveCalled === true &&
        notes.onlineAfterRemove === false
      );
  }

  var checksBeforeComplete = Object.keys(checks).every(function(key) {
    return checks[key] === true;
  });
  checks['完整撤离成功'] =
    success && commandCalled && S.commandCalls === 1 && checksBeforeComplete;

  var checksPassed = Object.keys(checks).every(function(key) {
    return checks[key] === true;
  });
  if (!success || !commandCalled || !checksPassed) {
    status = 'stopped';
    if (!error) error = '撤离或清理检查未全部通过';
  } else {
    status = 'completed';
  }

  notes.scope =
    '只登录指定自然UUID并使用LDTest carrier原连接；仅本人执行一次home home。' +
    '无移动、传送、攻击、补给、改怪、改业务数据或打开发现。' +
    '回家、状态核对、原生remove与LDTest清理均在调度回调的同一服务端tick内。';
  notes.commandCalls = S.commandCalls;
  S.status = status;
  S.error = error;
  f51WriteNaturalEvacuationTerminal(S, status, error);
};

ServerEvents.commandRegistry(e => e.register(
  e.commands.literal('ld-scenario').then(
    e.commands.argument(
      'phase',
      Java.loadClass(
        'com.mojang.brigadier.arguments.StringArgumentType'
      ).word()
    ).requires(source => source.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server;
      var S = F51NaturalEvacuationRetry;
      var phase = String(
        Java.loadClass(
          'com.mojang.brigadier.arguments.StringArgumentType'
        ).getString(ctx, 'phase')
      );

      if (phase !== 'run') {
        console.warn('[F51撤离] 拒绝非run阶段: ' + phase);
        return 0;
      }
      if (S.armed || S.executing || S.finished) {
        console.warn('[F51撤离] 拒绝防重入触发');
        return 0;
      }

      S.armed = true;
      S.notes.arm = {
        tick: Number(server.tickCount),
        delayTicks: 1,
        phase: phase,
        execution: '下一原生tick，已脱离Brigadier父命令栈'
      };
      S.ticks.arm = Number(server.tickCount);

      try {
        server.scheduleInTicks(1, function() {
          f51RunNaturalEvacuation(server, S);
        });
        S.notes.arm.scheduled = true;
        return 1;
      } catch (err) {
        var armError =
          String(err) + (err && err.stack ? '\n' + String(err.stack) : '');
        S.executing = true;
        S.notes.arm.scheduled = false;
        S.notes.armError = armError;
        S.checks['一次性服务端调度成功'] = false;
        S.checks['完整撤离成功'] = false;
        S.status = 'stopped';
        S.error = armError;
        f51WriteNaturalEvacuationTerminal(S, 'stopped', armError);
        return 0;
      }
    })
  )
));
