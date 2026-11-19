// PHASES: setup,wait:1,client,wait:1,resume,wait:1,start,wait:10,checkpoint,wait:10,checkpoint,wait:10,finish
// STATUS_PROTOCOL: 1
// XH12 B-5：同 UUID 生存档只走已核实的基地洞室到地表连续落脚点，再原路返回。
// 不传送、不给物、不补级、不改方块；每步分帧，异常必须显式失败并保留现场。
var XH12B5 = {sequence: 0, path: [
  [-879, 83, 191], [-879, 83, 190], [-880, 84, 190], [-881, 85, 190],
  [-882, 86, 190], [-883, 87, 190], [-884, 88, 190], [-884, 89, 191],
  [-883, 90, 191], [-882, 91, 191], [-881, 92, 191], [-880, 93, 191],
  [-880, 94, 190], [-881, 95, 190], [-882, 96, 190], [-883, 97, 190],
  [-883, 98, 191], [-882, 99, 191], [-881, 100, 191], [-880, 101, 191]
]};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');

      var count = function (p, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty() && String(v.id) === id) n += Number(v.getCount());
        }
        return n;
      };
      var invList = function (p) {
        var out = [];
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty()) out.push([i, String(v.id), Number(v.getCount())]);
        }
        return out;
      };
      var snapshot = function (p) {
        return {
          uuid: String(p.uuid), pos: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
          health: Number(p.getHealth()), max_health: Number(p.getMaxHealth()),
          food: Number(p.getFoodData().getFoodLevel()),
          level: Number(LDLevel.level(p)), xp: Number(LDLevel.xp(p)),
          balance: Number(LDShop.balance(LDShop.snapshot(p))),
          stage: Number(LDLevel.stage(p)), inventory: invList(p),
          tick: Number(server.tickCount), ms: Date.now()
        };
      };
      var releaseForced = function () {
        if (!XH12B5.forced) return [];
        var errors = [];
        XH12B5.forced.forEach(function (row) {
          try { row[0].setChunkForced(Number(row[1]), Number(row[2]), false); }
          catch (err) { errors.push(String(err)); }
        });
        XH12B5.forced = [];
        return errors;
      };
      var cleanup = function () {
        var p = XH12B5.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { errors = errors.concat(releaseForced()); } catch (err) { errors.push(String(err)); }
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); }
        catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      };
      XH12B5.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12B5.sequence, state: state,
          failure: XH12B5.firstFailure || null
        });
      };
      if (!XH12B5.firstFailure) XH12B5.signal(XH12B5.done ? 'completed' : 'running');
      XH12B5.fail = function (err) {
        if (XH12B5.firstFailure) return;
        XH12B5.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12B5.error = String(err);
        XH12B5.active = false;
        if (XH12B5.hb) XH12B5.hb.active = false;
        var f = {
          version: 1, run_id: LDScenarioRun.id, failure: XH12B5.firstFailure,
          status: XH12B5.status, progress: XH12B5.progress || null,
          notes: notes, recent: (XH12B5.trail || []).slice(-30)
        };
        try { if (XH12B5.p) f.player = snapshot(XH12B5.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12B5.signal('failed');
      };
      var targetState = function (w, cell) {
        var below = new Pos(cell[0], cell[1] - 1, cell[2]);
        var feet = new Pos(cell[0], cell[1], cell[2]);
        var head = new Pos(cell[0], cell[1] + 1, cell[2]);
        var belowState = w.getBlockState(below);
        var feetState = w.getBlockState(feet);
        var headState = w.getBlockState(head);
        return {
          below: String(belowState),
          feet: String(feetState),
          head: String(headState),
          supported: belowState.isCollisionShapeFullBlock(w, below),
          feetFree: feetState.getCollisionShape(w, feet).isEmpty(),
          headFree: headState.getCollisionShape(w, head).isEmpty(),
          dry: feetState.getFluidState().isEmpty() && headState.getFluidState().isEmpty()
        };
      };

      try {
        if (phase === 'setup') {
          XH12B5.started = Date.now();
          XH12B5.active = true;
          XH12B5.done = false;
          XH12B5.status = '初始化';
          XH12B5.trail = [];
          XH12B5.progress = {up: 0, down: 0, phase: 'init'};
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12B5.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID');
          var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12B5.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12B5.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          XH12B5.initial = snapshot(fresh);
          notes['初始'] = XH12B5.initial;
          checks['续档加载成功'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
          checks['b3b 进度与留料连续'] = XH12B5.initial.level === 2 && XH12B5.initial.xp === 313 &&
            XH12B5.initial.balance === 39 && count(fresh, 'minecraft:torch') === 43 &&
            count(fresh, 'minecraft:stone_pickaxe') >= 8 && count(fresh, 'minecraft:iron_pickaxe') === 1;
          if (!checks['b3b 进度与留料连续']) throw Error('b3b 初始进度或留料与证据不符');
        } else if (phase === 'client') {
          XH12B5.hb = {active: true, seen: {}, positions: {}, received: 0, replied: 0, positionReplies: 0, error: null};
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12B5.scan = function () {
            var h = XH12B5.hb;
            if (!h || !h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) {
                  var id = String(packet.getId());
                  if (!h.seen[id]) {
                    h.seen[id] = true; h.received++;
                    XH12B5.p.connection.handleKeepAlive(new In(packet.getId()));
                    h.replied++;
                  }
                } else if (packet instanceof Bundle) {
                  var ps = packet.subPackets().iterator();
                  while (ps.hasNext()) inspect(ps.next());
                }
              };
              var it = XH12B5.conn.channel().outboundMessages().iterator();
              while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12B5.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
                h.positionReplies++;
              }
              if (!XH12B5.firstFailure) XH12B5.signal(XH12B5.done ? 'completed' : 'running');
            } catch (err) {
              h.error = String(err); h.active = false; XH12B5.fail('心跳异常: ' + err);
            }
          };
          XH12B5.pulse = function () {
            if (XH12B5.hb && XH12B5.hb.active) {
              XH12B5.scan();
              if (XH12B5.hb.active) server.scheduleInTicks(20, XH12B5.pulse);
            }
          };
          server.scheduleInTicks(20, XH12B5.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          XH12B5.scan();
          var p = XH12B5.p;
          p.connection.handleMovePlayer(new Move(p.getX(), p.getY(), p.getZ(), true));
          checks['玩家在线生存'] = server.getPlayerList().getPlayers().contains(p) &&
            XH12B5.conn.isConnected() && !p.isCreative() && !p.isSpectator();
          checks['起点与 b3b 一致'] = Math.abs(Number(p.getX()) + 878.5) < 0.1 &&
            Math.abs(Number(p.getY()) - 83) < 0.1 && Math.abs(Number(p.getZ()) - 191.5) < 0.1;
        } else if (phase === 'start') {
          var startPlayer = XH12B5.p, world = startPlayer.serverLevel();
          XH12B5.status = '预检连续落脚点';
          var states = XH12B5.path.map(function (cell) { return targetState(world, cell); });
          notes['路线预检'] = XH12B5.path.map(function (cell, i) {
            return {cell: cell, state: states[i]};
          });
          checks['路线各落脚点实心且两格无流体'] = states.every(function (s) {
            return s.supported && s.feetFree && s.headFree && s.dry;
          });
          if (!checks['路线各落脚点实心且两格无流体']) throw Error('路线预检失败，停止移动');

          var chunks = {};
          XH12B5.path.forEach(function (cell) {
            var cx = cell[0] >> 4, cz = cell[2] >> 4;
            chunks[cx + ',' + cz] = [cx, cz];
          });
          XH12B5.forced = [];
          Object.keys(chunks).forEach(function (key) {
            var row = chunks[key];
            world.setChunkForced(row[0], row[1], true);
            XH12B5.forced.push([world, row[0], row[1]]);
          });
          notes['强载区块'] = XH12B5.forced.map(function (row) { return [row[1], row[2]]; });

          var route = XH12B5.path.slice(1).concat(XH12B5.path.slice(0, -1).reverse());
          var index = 0, frame = 0, fromX = Number(startPlayer.getX()),
            fromY = Number(startPlayer.getY()), fromZ = Number(startPlayer.getZ());
          XH12B5.routeStarted = Date.now();
          XH12B5.route = [];
          XH12B5.status = '真实步行到地表';
          XH12B5.progress.phase = 'up';

          var moveTick = function () {
            try {
              if (XH12B5.firstFailure) return;
              XH12B5.scan();
              var p = XH12B5.p;
              if (!XH12B5.conn.isConnected() || p.isDeadOrDying() || p.isCreative() || p.isSpectator())
                throw Error('连接或生存状态异常 health=' + p.getHealth());
              if (index >= route.length) {
                XH12B5.done = true;
                XH12B5.status = '已到地表并原路返回基地';
                XH12B5.progress.phase = 'done';
                XH12B5.finishedAt = Date.now();
                XH12B5.signal('completed');
                return;
              }
              var cell = route[index];
              var check = targetState(p.serverLevel(), cell);
              if (!check.supported || !check.feetFree || !check.headFree || !check.dry)
                throw Error('运行中落脚点失效 ' + JSON.stringify(cell) + ' ' + JSON.stringify(check));
              frame++;
              var fraction = Math.min(frame / 5, 1);
              var px = fromX + (cell[0] + 0.5 - fromX) * fraction;
              var py = fromY + (cell[1] - fromY) * fraction;
              var pz = fromZ + (cell[2] + 0.5 - fromZ) * fraction;
              var onGround = frame === 5;
              p.connection.handleMovePlayer(new Move(px, py, pz, onGround));
              if (frame === 5) {
                var actual = [Number(p.getX()), Number(p.getY()), Number(p.getZ())];
                if (Math.abs(actual[0] - (cell[0] + 0.5)) > 0.12 ||
                    Math.abs(actual[1] - cell[1]) > 0.12 ||
                    Math.abs(actual[2] - (cell[2] + 0.5)) > 0.12)
                  throw Error('移动包未到落脚点 expected=' + JSON.stringify(cell) + ' actual=' + JSON.stringify(actual));
                if (!p.onGround()) throw Error('落脚点未判定落地 ' + JSON.stringify(cell));
                XH12B5.route.push({
                  i: index, cell: cell, actual: actual, tick: Number(server.tickCount),
                  elapsedMs: Date.now() - XH12B5.routeStarted,
                  health: Number(p.getHealth()), food: Number(p.getFoodData().getFoodLevel())
                });
                XH12B5.trail.push({i: index, cell: cell});
                if (index < XH12B5.path.length - 1) XH12B5.progress.up = index + 1;
                else XH12B5.progress.down = index - XH12B5.path.length + 2;
                if (index === XH12B5.path.length - 2) {
                  XH12B5.surface = snapshot(p);
                  XH12B5.status = '已到地表，开始原路返回';
                  XH12B5.progress.phase = 'down';
                }
                if (index % 5 === 0) XH12B5.signal('running');
                index++;
                frame = 0;
                fromX = Number(p.getX()); fromY = Number(p.getY()); fromZ = Number(p.getZ());
              }
              server.scheduleInTicks(1, moveTick);
            } catch (err) {
              XH12B5.fail(err);
            }
          };
          server.scheduleInTicks(1, moveTick);
        } else if (phase === 'checkpoint') {
          notes['进度'] = {
            status: XH12B5.status, progress: XH12B5.progress,
            elapsedMs: Date.now() - XH12B5.started,
            heartbeat: XH12B5.hb ? {
              received: XH12B5.hb.received, replied: XH12B5.hb.replied,
              positionReplies: XH12B5.hb.positionReplies, error: XH12B5.hb.error
            } : null
          };
          checks['运行中无异步异常'] = !XH12B5.firstFailure;
        } else if (phase === 'finish') {
          XH12B5.active = false;
          if (XH12B5.hb) XH12B5.hb.active = false;
          var fp = XH12B5.p, fw = fp.serverLevel();
          var surfaceCell = XH12B5.path[XH12B5.path.length - 1];
          var surfaceSpot = targetState(fw, surfaceCell);
          var skyOpen = true;
          for (var sy = surfaceCell[1] + 2; sy <= surfaceCell[1] + 11; sy++) {
            var skyPos = new Pos(surfaceCell[0], sy, surfaceCell[2]);
            if (!fw.getBlockState(skyPos).getCollisionShape(fw, skyPos).isEmpty()) skyOpen = false;
          }
          notes['地表落点'] = {cell: surfaceCell, state: surfaceSpot, sky_open_10: skyOpen};
          notes['到地表时状态'] = XH12B5.surface || null;
          notes['路线实走记录'] = XH12B5.route || [];
          notes['最终'] = snapshot(fp);
          notes['保活'] = XH12B5.hb ? {
            received: XH12B5.hb.received, replied: XH12B5.hb.replied,
            positionReplies: XH12B5.hb.positionReplies, error: XH12B5.hb.error
          } : null;
          notes['边界'] = '同 UUID 原生服务器玩家，沿区块快照中已核实的连续落脚点分帧移动；无传送、无给物、无方块修改。脚本耗时非真人体验。';
          checks['完成基地到地表再返程'] = !!XH12B5.done && XH12B5.route &&
            XH12B5.route.length === (XH12B5.path.length - 1) * 2;
          checks['地表落点连续安全'] = surfaceSpot.supported && surfaceSpot.feetFree &&
            surfaceSpot.headFree && surfaceSpot.dry && skyOpen;
          checks['返程回到基地起点'] = Math.abs(Number(fp.getX()) + 878.5) < 0.12 &&
            Math.abs(Number(fp.getY()) - 83) < 0.12 && Math.abs(Number(fp.getZ()) - 191.5) < 0.12;
          checks['全程心跳无缺失'] = !!XH12B5.hb && !XH12B5.hb.error &&
            XH12B5.hb.received >= 2 && XH12B5.hb.received === XH12B5.hb.replied;
          checks['清理完成'] = cleanup().length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12B5.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
