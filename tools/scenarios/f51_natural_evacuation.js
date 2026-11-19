// PHASES: run
// 运行边界：runner 只可将 f51-natural-1118-terra-walk3 复制成隔离世界后加载本场景。
// 同一服务端 tick 内只执行一次 /home home；无走位、攻击、补给、无敌、改怪、追加命令或重试。
var F51Evacuation = {checks: {}, notes: {}, cleanupResult: null};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(source => source.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server;
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType')
        .getString(ctx, 'phase'));
      var state = F51Evacuation;
      var checks = state.checks;
      var notes = state.notes;
      var UUID = Java.loadClass('java.util.UUID');
      var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var playerUuid = '57f26225-4ce0-4331-9dfa-1208fc496ad3';
      var materialIds = [
        'minecraft:iron_ingot',
        'minecraft:copper_ingot',
        'create:andesite_alloy',
        'ars_nouveau:source_gem'
      ];
      var p = null;
      var conn = null;
      var commandCalled = false;
      var success = false;
      var status = 'stopped';
      var error = '';
      var ticks = {};

      function close(a, b, epsilon) {
        return Math.abs(Number(a) - Number(b)) <= epsilon;
      }

      function keyMaterials() {
        var result = {};
        materialIds.forEach(function(id) {
          var count = 0;
          for (var i = 0; i < 36; i++) {
            var stack = p.getInventory().getItem(i);
            if (!stack.isEmpty() && String(stack.id) === id) count += Number(stack.getCount());
          }
          result[id] = count;
        });
        return result;
      }

      function inventoryRows() {
        var rows = [];
        for (var i = 0; i < 36; i++) {
          var stack = p.getInventory().getItem(i);
          if (stack.isEmpty()) continue;
          rows.push({
            slot: i,
            id: String(stack.id),
            count: Number(stack.getCount())
          });
        }
        return rows;
      }

      function snapshot() {
        var rows = inventoryRows();
        var freeSlots = 0;
        for (var i = 0; i < 36; i++) {
          if (p.getInventory().getItem(i).isEmpty()) freeSlots++;
        }
        return {
          uuid: String(p.uuid),
          dimension: String(p.serverLevel().dimension),
          position: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
          health: Number(p.getHealth()),
          food: Number(p.getFoodData().getFoodLevel()),
          level: Number(LDLevel.level(p)),
          xp: Number(LDLevel.xp(p)),
          stage: Number(LDLevel.stage(p)),
          balance: Number(LDShop.balance(LDShop.snapshot(p))),
          selectedSlot: Number(p.getInventory().selected),
          keyMaterials: keyMaterials(),
          freeSlots: freeSlots,
          inventory: rows,
          trial: XHTrial.progress(p, 1),
          tick: Number(server.tickCount)
        };
      }

      function cleanup() {
        if (state.cleanupResult) return state.cleanupResult;
        var issues = [];
        try {
          state.notes.nativeRemoveCalled = false;
          if (p && server.getPlayerList().getPlayers().contains(p)) {
            state.notes.nativeRemoveCalled = true;
            server.getPlayerList().remove(p);
          }
          state.notes.onlineAfterRemove = !!(p &&
            server.getPlayerList().getPlayers().contains(p));
        } catch (err) {
          issues.push('原生remove: ' + String(err));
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
        state.cleanupResult = issues;
        notes.cleanup = issues;
        return issues;
      }

      try {
        if (phase !== 'run') throw Error('只允许 run 阶段');
        ticks.entry = Number(server.tickCount);

        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        conn = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var profile = new Profile(UUID.fromString(playerUuid), 'XH12Natural');
        p = LDTest.player(server, 'XH12Natural', profile);
        server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(profile, false));

        notes.before = snapshot();
        ticks.beforeCommand = Number(server.tickCount);
        var playerSource = p.createCommandSourceStack();
        notes.permissions = {
          playerHasPermission2: !!playerSource.hasPermission(2),
          playerListIsOp: !!server.getPlayerList().isOp(p.getGameProfile())
        };

        checks['固定UUID的真实服务端玩家在线'] =
          notes.before.uuid === playerUuid &&
          server.getPlayerList().getPlayers().contains(p) &&
          conn.isConnected();
        checks['非OP真实生存'] =
          String(p.gameMode.getGameModeForPlayer()) === 'SURVIVAL' &&
          !p.isCreative() && !p.isSpectator() && p.isAlive() &&
          !notes.permissions.playerHasPermission2 &&
          !notes.permissions.playerListIsOp;
        checks['原档仍在猎场已知落点'] =
          notes.before.dimension === 'liandong:hunting' &&
          close(notes.before.position[0], -113.3, 0.05) &&
          close(notes.before.position[1], 64, 0.05) &&
          close(notes.before.position[2], 0.5, 0.05);
        checks['原生命约5.29'] =
          close(notes.before.health, 5.287877082824707, 0.001);
        checks['原阶段等级经验币材料均连续'] =
          notes.before.stage === 0 &&
          notes.before.level === 9 &&
          notes.before.xp === 1658 &&
          notes.before.balance === 103 &&
          notes.before.keyMaterials['minecraft:iron_ingot'] === 0 &&
          notes.before.keyMaterials['minecraft:copper_ingot'] === 0 &&
          notes.before.keyMaterials['create:andesite_alloy'] === 0 &&
          notes.before.keyMaterials['ars_nouveau:source_gem'] === 5 &&
          notes.before.freeSlots === 3;
        checks['原试炼0比3且无探索'] =
          Number(notes.before.trial.kills) === 0 &&
          Number(notes.before.trial.required) === 3 &&
          notes.before.trial.exploration === false &&
          notes.before.trial.completed === false;
        checks['首个真实动作前仍在同一原生tick'] =
          ticks.entry === ticks.beforeCommand &&
          notes.before.tick === ticks.beforeCommand;

        if (!Object.keys(checks).every(function(key) { return checks[key] === true; })) {
          throw Error('首动作前原档守卫失败');
        }

        notes.commandText = 'home home';
        commandCalled = true;
        ticks.commandCalled = Number(server.tickCount);
        server.getCommands().performPrefixedCommand(p.createCommandSourceStack(), 'home home');
        ticks.afterCommand = Number(server.tickCount);

        notes.postCommandAtDestination = snapshot();
        var landed = notes.postCommandAtDestination;
        var destinationOk =
          landed.dimension === 'minecraft:overworld' &&
          Math.floor(landed.position[0]) === -879 &&
          Math.floor(landed.position[1]) === 83 &&
          Math.floor(landed.position[2]) === 191 &&
          Math.abs(landed.position[0] + 878.5) <= 0.51 &&
          Math.abs(landed.position[1] - 83) <= 0.05 &&
          Math.abs(landed.position[2] - 191.5) <= 0.51;
        checks['本人真实位置已到主世界已存家点'] = destinationOk;
        if (!destinationOk) throw Error('命令后仍未到已存家点');

        notes.dimensionAckCalled = false;
        if (p.isChangingDimension()) {
          p.hasChangedDimension();
          notes.dimensionAckCalled = true;
        }

        notes.after = snapshot();
        ticks.afterChecks = Number(server.tickCount);
        checks['命令前后与检查均同原生tick'] =
          ticks.beforeCommand === ticks.commandCalled &&
          ticks.commandCalled === ticks.afterCommand &&
          ticks.afterCommand === ticks.afterChecks &&
          notes.after.tick === ticks.beforeCommand;
        checks['撤离后真实玩家与连接仍在'] =
          notes.after.uuid === playerUuid &&
          server.getPlayerList().getPlayers().contains(p) &&
          conn.isConnected() && p.isAlive();
        checks['生命与食物不变'] =
          close(notes.after.health, notes.before.health, 0.000001) &&
          notes.after.food === notes.before.food;
        checks['阶段等级经验币与材料不变'] =
          notes.after.stage === notes.before.stage &&
          notes.after.level === notes.before.level &&
          notes.after.xp === notes.before.xp &&
          notes.after.balance === notes.before.balance &&
          JSON.stringify(notes.after.keyMaterials) ===
            JSON.stringify(notes.before.keyMaterials) &&
          JSON.stringify(notes.after.inventory) ===
            JSON.stringify(notes.before.inventory) &&
          notes.after.freeSlots === notes.before.freeSlots &&
          notes.after.selectedSlot === notes.before.selectedSlot;
        checks['试炼进度不变'] =
          JSON.stringify(notes.after.trial) === JSON.stringify(notes.before.trial);

        if (!Object.keys(checks).every(function(key) { return checks[key] === true; })) {
          throw Error('撤离后维度、位置或关键状态不符');
        }

        success = true;
        status = 'completed';
      } catch (err) {
        error = String(err) + (err && err.stack ? '\n' + String(err.stack) : '');
        status = 'stopped';
      } finally {
        ticks.cleanup = Number(server.tickCount);
        cleanup();
        checks['原生下线并完成LDTest清理'] =
          state.cleanupResult.length === 0 &&
          notes.nativeRemoveCalled === true &&
          notes.onlineAfterRemove === false;
        checks['清理也在命令原生tick内'] =
          ticks.beforeCommand !== undefined &&
          ticks.cleanup === ticks.beforeCommand;
      }

      checks['完整撤离成功'] = success && commandCalled;
      var checksPassed = Object.keys(checks).every(function(key) {
        return checks[key] === true;
      });
      if (!success || !checksPassed) {
        status = 'stopped';
        if (!error) error = '撤离或清理检查未全部通过';
      }

      JsonIO.write('kubejs/exported/scenario.json', {
        version: 1,
        run_id: LDScenarioRun.id,
        status: status,
        stopped: status !== 'completed',
        checks: checks,
        before: notes.before || null,
        after: notes.after || null,
        post_command_at_destination: notes.postCommandAtDestination || null,
        command: {
          text: notes.commandText || 'home home',
          called: commandCalled
        },
        dimension_ack_called: !!notes.dimensionAckCalled,
        ticks: ticks,
        notes: notes,
        error: error || null,
        exception: error || null,
        cleanup: state.cleanupResult || []
      });
      return 1;
    })
)));
