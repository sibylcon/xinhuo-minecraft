// PHASES: setup,wait:1,client,wait:1,resume,wait:1,start,wait:20,checkpoint,wait:20,checkpoint,wait:20,checkpoint,wait:20,checkpoint,wait:20,checkpoint,wait:20,checkpoint,wait:20,checkpoint,wait:20,checkpoint,wait:20,checkpoint,wait:20,checkpoint,wait:20,finish
// STATUS_PROTOCOL: 1
// XH12 阶段 B-1：真机续档进入主城探索全部岛屿灵萤（+XP/+生命），返回野外并核对委托/收藏/晋升条件与地表资源线索
var XH12B1 = {sequence: 0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var ChestMenu = Java.loadClass('net.minecraft.world.inventory.ChestMenu');
      var VanillaBlocks = Java.loadClass('net.minecraft.world.level.block.Blocks');

      function snapshot(p) {
        return {
          uuid: String(p.uuid),
          dim: String(p.serverLevel().dimension),
          pos: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
          health: Number(p.getHealth()),
          max_health: Number(p.getMaxHealth()),
          level: Number(LDLevel.level(p)),
          xp: Number(LDLevel.xp(p)),
          balance: Number(LDShop.balance(LDShop.snapshot(p))),
          treasures: Number(LDHubTreasure.progress(p).done),
          collection_points: Number(LDCollections.points(p))
        };
      }
      function cleanup() {
        var p = XH12B1.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); } catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }
      XH12B1.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12B1.sequence, state: state,
          failure: XH12B1.firstFailure || null
        });
      };
      if (!XH12B1.firstFailure) XH12B1.signal(XH12B1.done ? 'completed' : 'running');
      XH12B1.fail = function (err) {
        if (XH12B1.firstFailure) return;
        XH12B1.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12B1.error = String(err);
        XH12B1.active = false;
        if (XH12B1.heartbeat) XH12B1.heartbeat.active = false;
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12B1.firstFailure, status: XH12B1.status};
        try { if (XH12B1.p) f.player = snapshot(XH12B1.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12B1.signal('failed');
      };

      try {
        if (phase === 'setup') {
          XH12B1.active = true;
          XH12B1.done = false;
          XH12B1.error = '';
          XH12B1.status = '初始化';
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12B1.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12B1.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12B1.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          checks['续档加载成功'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
          notes['初始状态'] = snapshot(fresh);
        } else if (phase === 'client') {
          XH12B1.heartbeat = {active: true, seen: {}, positions: {}};
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12B1.scan = function () {
            var h = XH12B1.heartbeat; if (!h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) { var id = String(packet.getId()); if (!h.seen[id]) { h.seen[id] = true; XH12B1.p.connection.handleKeepAlive(new In(packet.getId())); } }
                else if (packet instanceof Bundle) { var ps = packet.subPackets().iterator(); while (ps.hasNext()) inspect(ps.next()); }
              };
              var it = XH12B1.conn.channel().outboundMessages().iterator(); while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12B1.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
              }
              XH12B1.signal(XH12B1.done ? 'completed' : 'running');
            } catch (err) { h.active = false; XH12B1.fail('心跳异常: ' + err); }
          };
          XH12B1.pulse = function () { if (XH12B1.heartbeat.active) { XH12B1.scan(); if (XH12B1.heartbeat.active) server.scheduleInTicks(20, XH12B1.pulse); } };
          server.scheduleInTicks(20, XH12B1.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          var p = XH12B1.p;
          XH12B1.scan();
          p.connection.handleMovePlayer(new Move(p.getX(), p.getY(), p.getZ(), true));
          checks['玩家在线且坐标有效'] = !!p.onGround() && !p.isCreative();
        } else if (phase === 'start') {
          var p = XH12B1.p;
          var safe = function (fn) {
            if (!XH12B1.active) return;
            try {
              XH12B1.scan();
              if (!XH12B1.conn.isConnected() || p.isDeadOrDying()) throw Error('连接或生存异常');
              fn();
            } catch (err) { XH12B1.fail(err); }
          };
          var later = function (t, fn) { server.scheduleInTicks(t, function () { safe(fn); }); };
          var clickSlot = function (slot) {
            Menus.click(p, slot, 0, Click.PICKUP);
          };
          var AxisY = Java.loadClass('net.minecraft.core.Direction$Axis').Y;
          var walkTo = function (w, tx, ty, tz, done) {
            var free = function (pos) {
              if (!w.hasChunkAt(pos)) return false;
              var bs = w.getBlockState(pos);
              if (!bs.getFluidState().isEmpty()) return false;
              var sh = bs.getCollisionShape(w, pos);
              return sh.isEmpty() || Number(sh.max(AxisY)) <= 0.1;
            };
            var standYAt = function (x, y, z) {
              var pb = new Pos(x, y - 1, z);
              if (!w.hasChunkAt(pb)) return null;
              var bsb = w.getBlockState(pb);
              if (!bsb.getFluidState().isEmpty()) return null;
              var sh = bsb.getCollisionShape(w, pb);
              if (sh.isEmpty()) return null;
              var my = Number(sh.max(AxisY));
              if (my > 1.05) return null; // skip fences/walls
              if (!free(new Pos(x, y, z)) || !free(new Pos(x, y + 1, z))) return null;
              return y - 1 + my;
            };
            var sx = Math.floor(p.getX()), sy = Math.floor(p.getY() + 0.5), sz = Math.floor(p.getZ());
            var sStand = standYAt(sx, sy, sz);
            if (sStand === null) { sy = Math.floor(p.getY()); sStand = Number(p.getY()); }
            var key = (x, y, z) => x + ',' + y + ',' + z;
            var startK = key(sx, sy, sz);
            var gScore = {}, prev = {}, closed = {}, standMap = {};
            gScore[startK] = 0; standMap[startK] = sStand;
            var heap = [{f: Math.hypot(sx - tx, sStand - ty, sz - tz), g: 0, pos: [sx, sy, sz], syReal: sStand}];
            var hpush = function (it) {
              heap.push(it);
              var i = heap.length - 1;
              while (i > 0) {
                var par = (i - 1) >> 1;
                if (heap[par].f <= heap[i].f) break;
                var tmp = heap[par]; heap[par] = heap[i]; heap[i] = tmp; i = par;
              }
            };
            var hpop = function () {
              var top = heap[0], last = heap.pop();
              if (heap.length) {
                heap[0] = last;
                var i = 0;
                while (true) {
                  var l = 2 * i + 1, r = l + 1, sm = i;
                  if (l < heap.length && heap[l].f < heap[sm].f) sm = l;
                  if (r < heap.length && heap[r].f < heap[sm].f) sm = r;
                  if (sm === i) break;
                  var tmp = heap[i]; heap[i] = heap[sm]; heap[sm] = tmp; i = sm;
                }
              }
              return top;
            };
            var best = {pos: [sx, sy, sz], d: Math.hypot(sx - tx, sStand - ty, sz - tz)}, found = null, iter = 0;
            var dirs4 = [[1,0],[-1,0],[0,1],[0,-1]];
            while (heap.length && iter < 12000) {
              var curNode = hpop(), cur = curNode.pos, ck = key(cur[0], cur[1], cur[2]);
              if (closed[ck]) continue;
              closed[ck] = true; iter++;
              var cd = Math.hypot(cur[0] - tx, curNode.syReal - ty, cur[2] - tz);
              if (cd < best.d) best = {pos: cur, d: cd};
              if (cd <= 1.2) { found = cur; break; }
              for (var d = 0; d < 4; d++) for (var dy = -3; dy <= 1; dy++) {
                var nx = cur[0] + dirs4[d][0], ny = cur[1] + dy, nz = cur[2] + dirs4[d][1];
                var nk = key(nx, ny, nz);
                if (closed[nk] || Math.abs(nx) > 260 || Math.abs(nz) > 260 || ny < 50 || ny > 175) continue;
                var nStand = standYAt(nx, ny, nz);
                if (nStand === null || nStand - curNode.syReal > 1.05 || curNode.syReal - nStand > 3.1) continue;
                if (nStand > curNode.syReal + 0.1 && !free(new Pos(cur[0], Math.floor(curNode.syReal) + 2, cur[2]))) continue;
                if (nStand < curNode.syReal - 0.1 && (!free(new Pos(nx, Math.floor(curNode.syReal), nz)) || !free(new Pos(nx, Math.floor(curNode.syReal) + 1, nz)))) continue;
                var ng = curNode.g + 1 + (Math.abs(nStand - curNode.syReal) > 0.1 ? 0.4 : 0);
                if (gScore[nk] === undefined || ng < gScore[nk]) {
                  gScore[nk] = ng; prev[nk] = cur; standMap[nk] = nStand;
                  hpush({f: ng + Math.hypot(nx - tx, nStand - ty, nz - tz), g: ng, pos: [nx, ny, nz], syReal: nStand});
                }
              }
            }
            if (!found && best.d > 1.45) { done(); return; }
            var endPos = found || best.pos;
            var path = [], c = endPos;
            while (key(c[0], c[1], c[2]) !== startK) { path.push([c[0], standMap[key(c[0], c[1], c[2])], c[2]]); c = prev[key(c[0], c[1], c[2])]; }
            path.reverse();
            var stepNext = function () {
              if (!path.length) { later(12, done); return; }
              var nxt = path.shift();
              var ncx = nxt[0] + 0.5, ncy = nxt[1], ncz = nxt[2] + 0.5;
              var curX = Number(p.getX()), curY = Number(p.getY()), curZ = Number(p.getZ());
              var frame = 0, frames = Math.abs(ncy - curY) > 1.2 ? 3 : 2;
              var tickMove = function () {
                frame++;
                var t = frame / frames;
                var mx = curX + (ncx - curX) * t;
                var mz = curZ + (ncz - curZ) * t;
                var my = curY + (ncy - curY) * t;
                p.connection.handleMovePlayer(new Move(mx, my, mz, frame === frames));
                if (frame < frames) later(1, tickMove);
                else stepNext();
              };
              tickMove();
            };
            stepNext();
          };

          // 记录野外资源情报
          var ow = p.serverLevel();
          var surfLogs = [], goldFinds = [], chestFinds = [];
          for (var dx = -36; dx <= 36; dx += 3) for (var dz = -36; dz <= 36; dz += 3) {
            var gx = -878 + dx, gz = 191 + dz;
            for (var gy = 115; gy >= 62; gy--) {
              var bid = String(ow.getBlock(gx, gy, gz).id);
              if (bid.indexOf('_log') >= 0 && surfLogs.length < 15) { surfLogs.push([bid, gx, gy, gz]); break; }
            }
          }
          for (var gx = -915; gx <= -865; gx += 2) for (var gz = 195; gz <= 260; gz += 2) for (var gy = -5; gy <= 35; gy += 2) {
            var gid = String(ow.getBlock(gx, gy, gz).id);
            if ((gid.indexOf('gold_ore') >= 0 || gid.indexOf('lapis_ore') >= 0) && goldFinds.length < 10) goldFinds.push([gid, gx, gy, gz]);
          }
          XH12B1.intel = {
            todayOrders: LDShop.todayOrders(p).map(k => ({key: k, cfg: LDShop.cfg.orders[k]})),
            colPreview: LDCollections.preview(p),
            colPoints: Number(LDCollections.points(p)),
            hunting1: LDServices.preview(p, 'hunting_1'),
            promo: XHPromotion.progress(p),
            surfLogs: surfLogs.slice(0, 8),
            goldLapisScan: goldFinds.slice(0, 8)
          };

          // 1) 通过菜单进入主城
          XH12B1.status = '前往主城探索灵萤';
          LDGui.open(p, 'travel');
          clickSlot(13); // (4, 1) 回主城
          later(5, function () {
            XH12B1.scan();
            if (String(p.serverLevel().dimension) !== 'liandong:hub') throw Error('未能进入主城 dim=' + String(p.serverLevel().dimension));
            var hubLvl = p.serverLevel();
            var warps = LDHub.cfg.warps;
            var points = LDHubTreasure.cfg.points;
            var awardPrefix = LDHubTreasure.cfg.award_prefix;
            var collected = function (pt) {
              var aid = awardPrefix + ('0' + pt.id).slice(-2);
              return p.persistentData.getCompound('ld_level_awards').getBoolean(aid);
            };
            var attempted = {};
            var visitSpot = function (warpIdx) {
              if (warpIdx >= warps.length) {
                // 全岛逛完，通过菜单回野外
                XH12B1.status = '通过菜单返回野外基地';
                LDGui.open(p, 'travel');
                clickSlot(13); // 回野外
                later(5, function () {
                  XH12B1.scan();
                  if (String(p.serverLevel().dimension) !== 'minecraft:overworld') throw Error('未能返回主世界 dim=' + String(p.serverLevel().dimension));
                  XH12B1.status = '阶段B-1完成';
                  XH12B1.done = true;
                  XH12B1.signal('completed');
                });
                return;
              }
              var w = warps[warpIdx];
              XH12B1.status = '摆渡主城岛屿 ' + w.name;
              LDGui.open(p, 'hub_warp');
              var slot = (1 + Math.floor(warpIdx / 7)) * 9 + (1 + warpIdx % 7);
              clickSlot(slot);
              p.doCloseContainer();
              later(5, function () {
                XH12B1.scan();
                var collectIsland = function () {
                  var nearest = null, bestD = 9999;
                  for (var pi = 0; pi < points.length; pi++) {
                    var pt = points[pi];
                    if (pt.island !== w.id || collected(pt) || attempted[pt.id]) continue;
                    var d = Math.hypot(pt.x - p.getX(), pt.y - p.getY(), pt.z - p.getZ());
                    if (d < bestD) { bestD = d; nearest = pt; }
                  }
                  if (!nearest) { visitSpot(warpIdx + 1); return; }
                  attempted[nearest.id] = true;
                  XH12B1.status = '步行领取[' + w.id + ']灵萤#' + nearest.id;
                  walkTo(hubLvl, nearest.x, nearest.y, nearest.z, collectIsland);
                };
                collectIsland();
              });
            };
            visitSpot(0);
          });
        } else if (phase === 'checkpoint') {
          notes['status'] = XH12B1.status;
          notes['done'] = !!XH12B1.done;
          notes['player'] = snapshot(XH12B1.p);
          checks['运行健康'] = !XH12B1.error && XH12B1.conn.isConnected();
        } else if (phase === 'finish') {
          XH12B1.active = false;
          XH12B1.heartbeat.active = false;
          var p = XH12B1.p;
          notes['player'] = snapshot(p);
          notes['情报'] = XH12B1.intel;
          notes['灵萤明细'] = LDHubTreasure.cfg.points.map(pt => ({id: pt.id, name: pt.name || pt.id, got: p.persistentData.getCompound('ld_level_awards').getBoolean(LDHubTreasure.cfg.award_prefix + ('0' + pt.id).slice(-2))}));
          checks['阶段B-1完成'] = !!XH12B1.done && !XH12B1.error;
          checks['灵萤探索有效增长'] = snapshot(p).treasures >= 20 && snapshot(p).xp >= 380 && snapshot(p).max_health >= 21;
          checks['返回主世界基地'] = String(p.serverLevel().dimension) === 'minecraft:overworld';
          notes['清理'] = cleanup();
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12B1.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));