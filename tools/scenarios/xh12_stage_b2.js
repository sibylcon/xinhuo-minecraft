// PHASES: setup,wait:1,client,wait:1,resume,wait:1,start,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,finish
// STATUS_PROTOCOL: 1
// XH12 阶段 B-2：真实生存路线交石砖/大齿轮委托、砍树寻奥术树苗与探索表面食物、下矿采金/青金石/安山岩/铁/铜/煤触发收藏与发现、合成工艺与灌注魔源宝石
var XH12B2 = {sequence: 0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var MPos = Java.loadClass('net.minecraft.core.BlockPos$MutableBlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Action = Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var ClipContext = Java.loadClass('net.minecraft.world.level.ClipContext');
      var HitResult = Java.loadClass('net.minecraft.world.phys.HitResult$Type');
      var ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
      var Monster = Java.loadClass('net.minecraft.world.entity.monster.Monster');
      var Animal = Java.loadClass('net.minecraft.world.entity.animal.Animal');
      var AABB = Java.loadClass('net.minecraft.world.phys.AABB');
      var Direction = Java.loadClass('net.minecraft.core.Direction');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var VanillaBlocks = Java.loadClass('net.minecraft.world.level.block.Blocks');

      function count(p, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty() && String(v.id) === id) n += Number(v.getCount());
        }
        return n;
      }
      function findItem(p, id, minDurabilityLeft) {
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty() && String(v.id) === id) {
            if (minDurabilityLeft && Number(v.getMaxDamage()) - Number(v.getDamageValue()) < minDurabilityLeft) continue;
            return i;
          }
        }
        return -1;
      }
      function findEmptySlot(p) {
        for (var i = 0; i < 36; i++) if (p.getInventory().getItem(i).isEmpty()) return i;
        return -1;
      }
      function freeSlots(p) {
        var n = 0;
        for (var i = 0; i < 36; i++) if (p.getInventory().getItem(i).isEmpty()) n++;
        return n;
      }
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
          collection_points: Number(LDCollections.points(p)),
          free_slots: freeSlots(p),
          iron_ingot: count(p, 'minecraft:iron_ingot'),
          copper_ingot: count(p, 'minecraft:copper_ingot'),
          andesite_alloy: count(p, 'create:andesite_alloy'),
          source_gem: count(p, 'ars_nouveau:source_gem'),
          blue_sapling: count(p, 'ars_nouveau:blue_archwood_sapling'),
          archwood_log: count(p, 'ars_nouveau:blue_archwood_log'),
          gold_ingot: count(p, 'minecraft:gold_ingot'),
          raw_gold: count(p, 'minecraft:raw_gold'),
          lapis: count(p, 'minecraft:lapis_lazuli'),
          cobblestone: count(p, 'minecraft:cobblestone'),
          coal: count(p, 'minecraft:coal'),
          andesite: count(p, 'minecraft:andesite'),
          birch_log: count(p, 'minecraft:birch_log'),
          oak_log: count(p, 'minecraft:oak_log'),
          bone: count(p, 'minecraft:bone'),
          rotten_flesh: count(p, 'minecraft:rotten_flesh'),
          research_source: XHResearch.completed(p, 'xh1:research_source_gem')
        };
      }
      function cleanup() {
        var p = XH12B2.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); } catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }

      XH12B2.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12B2.sequence, state: state,
          failure: XH12B2.firstFailure || null
        });
      };
      if (!XH12B2.firstFailure) XH12B2.signal(XH12B2.done ? 'completed' : 'running');
      XH12B2.fail = function (err) {
        if (XH12B2.firstFailure) return;
        XH12B2.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12B2.error = String(err);
        XH12B2.active = false;
        if (XH12B2.heartbeat) XH12B2.heartbeat.active = false;
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12B2.firstFailure, status: XH12B2.status, notes: XH12B2.diagNotes || {}};
        try { if (XH12B2.p) f.player = snapshot(XH12B2.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12B2.signal('failed');
      };

      try {
        if (phase === 'setup') {
          XH12B2.started = Date.now();
          XH12B2.active = true;
          XH12B2.done = false;
          XH12B2.error = '';
          XH12B2.status = '初始化';
          XH12B2.diagNotes = {};
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12B2.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12B2.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12B2.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          checks['续档加载成功'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
          notes['初始状态'] = snapshot(fresh);
        } else if (phase === 'client') {
          XH12B2.heartbeat = {active: true, seen: {}, positions: {}};
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12B2.scan = function () {
            var h = XH12B2.heartbeat; if (!h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) { var id = String(packet.getId()); if (!h.seen[id]) { h.seen[id] = true; XH12B2.p.connection.handleKeepAlive(new In(packet.getId())); } }
                else if (packet instanceof Bundle) { var ps = packet.subPackets().iterator(); while (ps.hasNext()) inspect(ps.next()); }
              };
              var it = XH12B2.conn.channel().outboundMessages().iterator(); while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12B2.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
              }
              XH12B2.signal(XH12B2.done ? 'completed' : 'running');
            } catch (err) { h.active = false; XH12B2.fail('心跳异常: ' + err); }
          };
          XH12B2.pulse = function () { if (XH12B2.heartbeat.active) { XH12B2.scan(); if (XH12B2.heartbeat.active) server.scheduleInTicks(20, XH12B2.pulse); } };
          server.scheduleInTicks(20, XH12B2.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          var p = XH12B2.p, w = p.serverLevel();
          XH12B2.scan();
          p.connection.handleMovePlayer(new Move(p.getX(), p.getY(), p.getZ(), true));
          checks['基地工作台与熔炉及储物箱就位'] = String(w.getBlock(-878, 83, 191).id) === 'minecraft:crafting_table' &&
            String(w.getBlock(-878, 83, 192).id) === 'minecraft:furnace' &&
            String(w.getBlock(-878, 83, 190).id) === 'minecraft:chest';
          checks['玩家落地在线'] = !!p.onGround() && !p.isCreative();
        } else if (phase === 'start') {
          var p = XH12B2.p, w = p.serverLevel();
          var safe = function (fn) {
            if (!XH12B2.active) return;
            try {
              XH12B2.scan();
              if (!XH12B2.conn.isConnected() || p.isDeadOrDying() || p.isCreative() || p.isSpectator()) throw Error('连接或生存异常 health=' + p.getHealth());
              fn();
            } catch (err) { XH12B2.fail(err); }
          };
          var later = function (t, fn) { server.scheduleInTicks(t, function () { safe(fn); }); };
          var lookAt = function (tx, ty, tz) {
            var eye = p.getEyePosition(), dx = tx - eye.x(), dy = ty - eye.y(), dz = tz - eye.z();
            var hd = Math.sqrt(dx * dx + dz * dz);
            try { p.yRot = Math.atan2(-dx, dz) * 180 / Math.PI; p.xRot = -Math.atan2(dy, hd) * 180 / Math.PI; } catch (_) {}
          };
          var free = function (pos) {
            return w.hasChunkAt(pos) && w.getBlockState(pos).getCollisionShape(w, pos).isEmpty() && w.getBlockState(pos).getFluidState().isEmpty();
          };
          var solid = function (pos) {
            return w.hasChunkAt(pos) && w.getBlockState(pos).isCollisionShapeFullBlock(w, pos);
          };
          var nearFluid = function (bx, by, bz) {
            var dirs = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
            for (var i = 0; i < dirs.length; i++) {
              var id = String(w.getBlock(bx + dirs[i][0], by + dirs[i][1], bz + dirs[i][2]).id);
              if (id === 'minecraft:lava' || id === 'minecraft:water') return true;
            }
            return false;
          };
          var ensureHotbar = function (id, minDur, slotIdx) {
            var idx = findItem(p, id, minDur);
            if (idx < 0) return false;
            if (idx < 9) { p.getInventory().selected = idx; return true; }
            p.doCloseContainer(); p.initInventoryMenu();
            var targetSlot = slotIdx !== undefined ? slotIdx : 6;
            Menus.click(p, idx, 0, Click.PICKUP);
            Menus.click(p, 36 + targetSlot, 0, Click.PICKUP);
            Menus.click(p, idx, 0, Click.PICKUP);
            p.getInventory().selected = targetSlot;
            return true;
          };
          var defendNearby = function () {
            var box = new AABB(p.getX() - 3.8, p.getY() - 2, p.getZ() - 3.8, p.getX() + 3.8, p.getY() + 3, p.getZ() + 3.8);
            var mobs = w.getEntitiesOfClass(Monster, box);
            if (!mobs || mobs.isEmpty()) return;
            var m = mobs.get(0);
            ensureHotbar('minecraft:stone_sword', 2, 0) || ensureHotbar('minecraft:stone_pickaxe', 2, 6);
            lookAt(m.getX(), m.getEyeY(), m.getZ());
            p.attack(m);
            p.swing(Hand.MAIN_HAND);
          };
          var selectToolFor = function (bid) {
            if (bid === 'minecraft:dirt' || bid === 'minecraft:grass_block' || bid === 'minecraft:gravel' || bid === 'minecraft:sand' ||
                bid.indexOf('leaves') >= 0) {
              p.getInventory().selected = 7;
              return 14;
            }
            if (bid.indexOf('_log') >= 0) {
              p.getInventory().selected = 7;
              return 36;
            }
            var needIron = bid.indexOf('gold_ore') >= 0 || bid.indexOf('redstone_ore') >= 0 || bid.indexOf('diamond_ore') >= 0 || bid.indexOf('emerald_ore') >= 0;
            if (needIron) {
              if (ensureHotbar('minecraft:iron_pickaxe', 2, 5)) return 22;
              throw Error('采集 ' + bid + ' 缺少可用铁镐');
            }
            var isOre = bid.indexOf('ore') >= 0 || bid.indexOf('deepslate') >= 0;
            if (ensureHotbar('minecraft:stone_pickaxe', 2, 6)) return isOre ? 28 : 20;
            if (ensureHotbar('minecraft:iron_pickaxe', 2, 5)) return isOre ? 18 : 14;
            if (ensureHotbar('minecraft:wooden_pickaxe', 2, 6)) return isOre ? 42 : 30;
            throw Error('所有镐耐久耗尽');
          };
          var aimOffsets = [
            [0.5, 0.5, 0.5], [0.5, 0.88, 0.5], [0.5, 0.96, 0.5], [0.5, 0.12, 0.5],
            [0.15, 0.5, 0.5], [0.85, 0.5, 0.5], [0.5, 0.5, 0.15], [0.5, 0.5, 0.85]
          ];
          var canHitBlock = function (bx, by, bz) {
            var pos = new Pos(bx, by, bz), eye = p.getEyePosition();
            for (var i = 0; i < aimOffsets.length; i++) {
              var o = aimOffsets[i], tgt = new Vec3(bx + o[0], by + o[1], bz + o[2]);
              var hit = w.clip(new ClipContext(eye, tgt, ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
              if (hit.getType() === HitResult.BLOCK && hit.getBlockPos().equals(pos)) return {hit: hit, pt: tgt};
            }
            return null;
          };
          var digBlock = function (bx, by, bz, done, depth) {
            defendNearby();
            var pyNow = Math.floor(p.getY());
            if (Math.abs(bx + 0.5 - p.getX()) < 0.82 && Math.abs(bz + 0.5 - p.getZ()) < 0.82 && by < pyNow) { done(); return; }
            if (XH12B2.trailFloors && XH12B2.trailFloors[bx + ',' + by + ',' + bz]) { done(); return; }
            var pos = new Pos(bx, by, bz);
            var bid = String(w.getBlock(bx, by, bz).id);
            if (bid === 'minecraft:air' || bid === 'minecraft:cave_air') { done(); return; }
            if (bid === 'minecraft:lava' || bid === 'minecraft:water') throw Error('遇到流体 ' + bid + ' at ' + bx + ',' + by + ',' + bz);
            var waitTicks = selectToolFor(bid);
            var hitInfo = canHitBlock(bx, by, bz);
            if (!hitInfo) {
              var d0 = depth || 0;
              var blockHit = d0 < 6 ? w.clip(new ClipContext(p.getEyePosition(), new Vec3(bx + 0.5, by + 0.5, bz + 0.5), ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p)) : null;
              if (blockHit && blockHit.getType() === HitResult.BLOCK) {
                var hp = blockHit.getBlockPos(), hkey = hp.x + ',' + hp.y + ',' + hp.z;
                if (!(Math.abs(hp.x + 0.5 - p.getX()) < 0.82 && Math.abs(hp.z + 0.5 - p.getZ()) < 0.82 && hp.y < pyNow) &&
                    !(XH12B2.trailFloors && XH12B2.trailFloors[hkey]) &&
                    Math.hypot(hp.x + 0.5 - p.getX(), hp.y + 0.5 - p.getEyeY(), hp.z + 0.5 - p.getZ()) <= 4.5) {
                  digBlock(hp.x, hp.y, hp.z, function () { digBlock(bx, by, bz, done, d0 + 1); }, d0 + 1);
                  return;
                }
              }
              done(); return; // 跳过被挡目标而不是崩溃
            }
            lookAt(hitInfo.pt.x, hitInfo.pt.y, hitInfo.pt.z);
            var face = hitInfo.hit.getDirection(), tries = 0;
            var attempt = function () {
              defendNearby();
              tries++;
              p.gameMode.handleBlockBreakAction(pos, Action.START_DESTROY_BLOCK, face, w.getMaxBuildHeight(), XH12B2.sequence++);
              later(waitTicks, function () {
                p.gameMode.handleBlockBreakAction(pos, Action.STOP_DESTROY_BLOCK, face, w.getMaxBuildHeight(), XH12B2.sequence++);
                var after = String(w.getBlock(bx, by, bz).id);
                if (after !== 'minecraft:air' && after !== 'minecraft:cave_air') {
                  if (tries < 3) { waitTicks += 18; attempt(); return; }
                  done(); return;
                }
                var settle = (bid === 'minecraft:gravel' || bid === 'minecraft:sand') ? 6 : 2;
                later(settle, done);
              });
            };
            attempt();
          };
          var stepTo = function (nx, ny, nz, done) {
            defendNearby();
            var q = [nx + 0.5, ny, nz + 0.5];
            var sx = Number(p.getX()), sy = Number(p.getY()), sz = Number(p.getZ());
            if (Math.hypot(q[0] - sx, q[2] - sz) > 1.8) throw Error('移动步长异常 target=' + [nx, ny, nz] + ' actual=' + [sx, sy, sz]);
            var dx = q[0] - sx, dy = q[1] - sy, dz = q[2] - sz;
            var frame = 0, duration = dy > 0.1 ? 12 : dy < -0.1 ? 8 : 5;
            var advance = function () {
              frame++;
              var x, y, z, onG;
              if (dy > 0.1) {
                var f = Math.min(Math.max((frame - 2) / 5, 0), 1);
                x = sx + dx * f; z = sz + dz * f;
                var v = 0.42, rise = 0;
                for (var t = 0; t < frame; t++) { rise += v; v = (v - 0.08) * 0.98; }
                y = sy + rise;
                if (frame >= 7 && y < q[1]) y = q[1];
                if (frame === duration) y = q[1];
                onG = frame >= 8 && Math.abs(y - q[1]) < 0.01;
              } else if (dy < -0.1) {
                if (frame <= 4) { var f1 = frame / 4; x = sx + dx * f1; z = sz + dz * f1; y = sy; onG = frame <= 3; }
                else { var f2 = (frame - 4) / (duration - 4); x = q[0]; z = q[2]; y = sy + dy * f2; onG = frame === duration; }
              } else {
                var f0 = Math.min(frame / duration, 1);
                x = sx + dx * f0; z = sz + dz * f0; y = sy; onG = true;
              }
              p.connection.handleMovePlayer(new Move(x, y, z, onG));
              if (frame < duration) later(1, advance);
              else {
                XH12B2.trailFloors[nx + ',' + (ny - 1) + ',' + nz] = true;
                done();
              }
            };
            later(1, advance);
          };
          var findPath = function (tx, ty, tz, bounds) {
            var sx = Math.floor(p.getX()), sy = Math.floor(p.getY()), sz = Math.floor(p.getZ());
            var key = (x, y, z) => x + ',' + y + ',' + z;
            var startK = key(sx, sy, sz), goalK = key(tx, ty, tz);
            if (startK === goalK) return {path: []};
            var b = bounds || {minX: sx - 110, maxX: sx + 110, minY: -10, maxY: 120, minZ: sz - 110, maxZ: sz + 110};
            var gScore = {}, prev = {}, closed = {}; gScore[startK] = 0;
            var heap = [{f: Math.abs(sx - tx) + Math.abs(sy - ty) + Math.abs(sz - tz), g: 0, pos: [sx, sy, sz]}];
            var push = function (it) { heap.push(it); var i = heap.length - 1; while (i > 0) { var par = (i - 1) >> 1; if (heap[par].f <= heap[i].f) break; var tmp = heap[par]; heap[par] = heap[i]; heap[i] = tmp; i = par; } };
            var pop = function () { var top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; var i = 0; while (true) { var l = 2*i+1, r = l+1, sm = i; if (l<heap.length&&heap[l].f<heap[sm].f) sm=l; if (r<heap.length&&heap[r].f<heap[sm].f) sm=r; if (sm===i) break; var t=heap[i];heap[i]=heap[sm];heap[sm]=t;i=sm; } } return top; };
            var dirs4 = [[1,0],[-1,0],[0,1],[0,-1]], mp = new MPos(), found = false, limit = 0;
            while (heap.length && limit < 28000) {
              var curNode = pop(), cur = curNode.pos, ck = key(cur[0], cur[1], cur[2]);
              if (closed[ck]) continue;
              closed[ck] = true; limit++;
              if (ck === goalK) { found = true; break; }
              for (var d = 0; d < 4; d++) for (var dy = -1; dy <= 1; dy++) {
                var nx = cur[0] + dirs4[d][0], ny = cur[1] + dy, nz = cur[2] + dirs4[d][1];
                var nk = key(nx, ny, nz);
                if (closed[nk] || nx < b.minX || nx > b.maxX || ny < b.minY || ny > b.maxY || nz < b.minZ || nz > b.maxZ) continue;
                mp.set(nx, ny, nz); if (!free(mp)) continue;
                mp.set(nx, ny + 1, nz); if (!free(mp)) continue;
                mp.set(nx, ny - 1, nz); if (!solid(mp)) continue;
                if (dy > 0) { mp.set(cur[0], cur[1] + 2, cur[2]); if (!free(mp)) continue; }
                if (dy < 0) { mp.set(nx, cur[1] + 1, nz); if (!free(mp)) continue; mp.set(nx, cur[1], nz); if (!free(mp)) continue; }
                var ng = curNode.g + 1 + (dy !== 0 ? 0.5 : 0);
                if (gScore[nk] === undefined || ng < gScore[nk]) {
                  gScore[nk] = ng; prev[nk] = cur;
                  push({f: ng + Math.abs(nx - tx) + Math.abs(ny - ty) + Math.abs(nz - tz), g: ng, pos: [nx, ny, nz]});
                }
              }
            }
            if (!found) return null;
            var path = [], c = [tx, ty, tz];
            while (key(c[0], c[1], c[2]) !== startK) { path.push(c); c = prev[key(c[0], c[1], c[2])]; }
            path.reverse();
            return {path: path};
          };
          var walkOpenPath = function (tx, ty, tz, done, bounds) {
            var res = findPath(tx, ty, tz, bounds);
            if (!res || !res.path) throw Error('开放路径不可达 ' + [Math.floor(p.getX()), Math.floor(p.getY()), Math.floor(p.getZ())] + ' -> ' + [tx, ty, tz]);
            var path = res.path;
            var step = function () {
              if (!path.length) { done(); return; }
              var nxt = path.shift();
              stepTo(nxt[0], nxt[1], nxt[2], step);
            };
            step();
          };
          var collectNear = function (cx, cy, cz, done) {
            var box = new AABB(cx - 4.5, cy - 2, cz - 4.5, cx + 5.5, cy + 3, cz + 5.5);
            var items = w.getEntitiesOfClass(ItemEntity, box);
            if (!items || items.isEmpty()) { done(); return; }
            var sx = Number(p.getX()), sy = Number(p.getY()), sz = Number(p.getZ());
            for (var ii = 0; ii < items.size(); ii++) {
              var en = items.get(ii);
              var eid = String(en.getItem().id);
              if (eid === 'minecraft:cobblestone' || eid === 'minecraft:cobbled_deepslate' || eid === 'minecraft:tuff') continue;
              var ix = Number(en.getX()), iy = Number(en.getY()), iz = Number(en.getZ());
              var bx = Math.floor(ix), by = Math.floor(iy + 0.2), bz = Math.floor(iz);
              var cands = [[bx, by, bz], [bx + 1, by, bz], [bx - 1, by, bz], [bx, by, bz + 1], [bx, by, bz - 1], [bx, by - 1, bz]];
              for (var ci = 0; ci < cands.length; ci++) {
                var cb = cands[ci];
                if (Math.hypot(cb[0] - Math.floor(sx), cb[2] - Math.floor(sz)) > 5 || Math.abs(cb[1] - Math.floor(sy)) > 2) continue;
                if (free(new Pos(cb[0], cb[1], cb[2])) && free(new Pos(cb[0], cb[1] + 1, cb[2])) && solid(new Pos(cb[0], cb[1] - 1, cb[2]))) {
                  var r = findPath(cb[0], cb[1], cb[2], {minX: cb[0] - 6, maxX: cb[0] + 6, minY: cb[1] - 2, maxY: cb[1] + 2, minZ: cb[2] - 6, maxZ: cb[2] + 6});
                  if (r && r.path && r.path.length > 0 && r.path.length <= 8) {
                    var walkI = function () {
                      if (!r.path.length) { later(2, function () { collectNear(cx, cy, cz, done); }); return; }
                      var nxt = r.path.shift();
                      stepTo(nxt[0], nxt[1], nxt[2], walkI);
                    };
                    walkI();
                    return;
                  }
                }
              }
            }
            done();
          };
          var openTable = function () {
            p.getInventory().selected = 6;
            var tray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(-877.9, 83.5, 191.5), ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
            if (tray.getType() !== HitResult.BLOCK || !tray.getBlockPos().equals(new Pos(-878, 83, 191))) throw Error('工作台视线受阻');
            p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, tray);
            if (Number(Menus.slotCount(p)) !== 46) throw Error('未打开工作台');
          };
          var openFurnace = function () {
            p.getInventory().selected = 6;
            var fray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(-877.9, 83.5, 192.5), ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
            if (fray.getType() !== HitResult.BLOCK || !fray.getBlockPos().equals(new Pos(-878, 83, 192))) throw Error('熔炉视线受阻');
            p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, fray);
            if (Number(Menus.slotCount(p)) !== 39) throw Error('未能打开熔炉');
          };
          var openChest = function () {
            p.getInventory().selected = 6;
            var cray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(-877.9, 83.5, 190.5), ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
            if (cray.getType() !== HitResult.BLOCK || !cray.getBlockPos().equals(new Pos(-878, 83, 190))) throw Error('箱子视线受阻');
            p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, cray);
            if (Number(Menus.slotCount(p)) !== 63) throw Error('未能打开箱子');
          };
          var fslot = i => i < 9 ? 30 + i : i - 6;
          var cslot = i => i < 9 ? 37 + i : i + 1;
          var xslot = i => i < 9 ? 54 + i : i + 18;
          var putFurnace = function (id, maxN, targetSlot) {
            var left = Math.min(maxN, count(p, id));
            while (left > 0) {
              var i = findItem(p, id); if (i < 0) break;
              var sc = Number(p.getInventory().getItem(i).getCount()), take = Math.min(left, sc);
              Menus.click(p, fslot(i), 0, Click.PICKUP);
              for (var j = 0; j < take; j++) Menus.click(p, targetSlot, 1, Click.PICKUP);
              if (!Menus.carried(p).isEmpty()) Menus.click(p, fslot(i), 0, Click.PICKUP);
              left -= take;
            }
          };
          var putOne = function (id, gridSlot) {
            var idx = findItem(p, id); if (idx < 0) throw Error('合成缺少 ' + id);
            Menus.click(p, cslot(idx), 0, Click.PICKUP);
            Menus.click(p, gridSlot, 1, Click.PICKUP);
            if (!Menus.carried(p).isEmpty()) Menus.click(p, cslot(idx), 0, Click.PICKUP);
          };
          var takeResult = function (expectedId) {
            var out = Menus.slotItem(p, 0);
            if (String(out.id) !== expectedId) throw Error('产物不符 expected=' + expectedId + ' got=' + String(out.id));
            var before = count(p, expectedId);
            Menus.click(p, 0, 0, Click.QUICK_MOVE);
            if (count(p, expectedId) <= before) {
              var empty = findEmptySlot(p);
              if (empty < 0) throw Error('背包满');
              if (Menus.carried(p).isEmpty()) Menus.click(p, 0, 0, Click.PICKUP);
              Menus.click(p, cslot(empty), 0, Click.PICKUP);
            }
          };
          var deliverOrder = function (orderKey) {
            var today = LDShop.todayOrders(p);
            var idx = today.indexOf(orderKey);
            if (idx < 0) return false;
            var cfg = LDShop.cfg.orders[orderKey];
            if (count(p, cfg.item) < cfg.count) return false;
            LDGui.open(p, 'orders');
            var slot = (1 + Math.floor(idx / 7)) * 9 + (1 + idx % 7);
            Menus.click(p, slot, 0, Click.PICKUP);
            p.doCloseContainer();
            return true;
          };

          XH12B2.trailFloors = {};
          var caveBounds = {minX: -955, maxX: -835, minY: -10, maxY: 118, minZ: 140, maxZ: 270};

          // Step 1: 把晋升保留的 16 铁锭、16 铜锭、8 安山合金安全存进基地箱 (-878,83,190) 腾出空位
          XH12B2.status = '寄存晋升留料入箱';
          walkOpenPath(-879, 83, 190, function () {
            openChest();
            ['minecraft:iron_ingot', 'minecraft:copper_ingot', 'create:andesite_alloy', 'minecraft:gravel', 'apotheosis:gem_dust', 'minecraft:smooth_basalt', 'minecraft:dirt'].forEach(function (sid) {
              while (true) {
                var idx = findItem(p, sid); if (idx < 0) break;
                var bn = count(p, sid);
                Menus.click(p, xslot(idx), 0, Click.QUICK_MOVE);
                if (count(p, sid) >= bn) break;
              }
            });
            p.doCloseContainer();
            afterOrdersAndSurface();
          });

          // Step 2: 采集地表树木 (获得橡/桦木用于工艺发现+大齿轮，并触发 discover/log 掉落蓝奥术树苗)
          var afterOrdersAndSurface = function () {
            XH12B2.status = '地表伐木与收集资源';
            // 扫描周围地表树干（y=80..115）
            var logQueue = [], mp = new MPos();
            for (var dx = -28; dx <= 28; dx++) for (var dz = -28; dz <= 28; dz++) for (var gy = 80; gy <= 114; gy++) {
              var gx = -878 + dx, gz = 191 + dz;
              mp.set(gx, gy, gz);
              if (!w.hasChunkAt(mp)) continue;
              var id = String(w.getBlockState(mp).getBlock().descriptionId);
              if (id.indexOf('log') >= 0) {
                var bid = String(w.getBlock(gx, gy, gz).id);
                if (bid === 'minecraft:birch_log' || bid === 'minecraft:oak_log' || bid.indexOf('archwood_log') >= 0) {
                  logQueue.push([gx, gy, gz, bid]);
                }
              }
            }
            logQueue.sort((a, b) => (Math.abs(a[0] + 878) + Math.abs(a[2] - 191) + a[1]) - (Math.abs(b[0] + 878) + Math.abs(b[2] - 191) + b[1]));
            var chopped = 0;
            var chopNext = function () {
              if (chopped >= 12 || !logQueue.length || Date.now() - XH12B2.started > 160000) {
                XH12B2.diagNotes['伐木数'] = chopped;
                mineGoldLapisAndOres();
                return;
              }
              var t = logQueue.shift();
              // 找相邻可站地面
              var stand = null;
              var dirs = [[1,0],[-1,0],[0,1],[0,-1],[2,0],[-2,0],[0,2],[0,-2]];
              for (var di = 0; di < dirs.length && !stand; di++) {
                var sx = t[0] + dirs[di][0], sz = t[2] + dirs[di][1];
                for (var sy = t[1] + 1; sy >= Math.max(76, t[1] - 4); sy--) {
                  if (free(new Pos(sx, sy, sz)) && free(new Pos(sx, sy + 1, sz)) && solid(new Pos(sx, sy - 1, sz))) {
                    var r = findPath(sx, sy, sz, caveBounds);
                    if (r && r.path) { stand = [sx, sy, sz]; break; }
                  }
                }
              }
              if (!stand) { chopNext(); return; }
              walkOpenPath(stand[0], stand[1], stand[2], function () {
                if (!canHitBlock(t[0], t[1], t[2])) { chopNext(); return; }
                digBlock(t[0], t[1], t[2], function () {
                  chopped++;
                  collectNear(Math.floor(p.getX()), Math.floor(p.getY()), Math.floor(p.getZ()), chopNext);
                });
              }, caveBounds);
            };
            chopNext();
          };

          // Step 3: 下矿前往 (-907,7,243) / (-905,5,245) / (-901,5,203) 挖粗金、青金石、安山岩、煤/铁/铜与石材
          var mineGoldLapisAndOres = function () {
            XH12B2.status = '沿既有深层矿道下行开采金矿/青金石/安山岩';
            var digStairToward = function (tx, ty, tz, onArrived) {
              var sx = Math.floor(p.getX()), sy = Math.floor(p.getY()), sz = Math.floor(p.getZ());
              var bkey = (x, y, z) => x + ',' + y + ',' + z;
              var hasNearbyFluid = function (x, y, z) {
                for (var fx = -1; fx <= 1; fx++) for (var fy = -1; fy <= 3; fy++) for (var fz = -1; fz <= 1; fz++) {
                  var fb = w.getBlockState(new Pos(x + fx, y + fy, z + fz)).getBlock();
                  if (fb === VanillaBlocks.LAVA || fb === VanillaBlocks.WATER) return true;
                }
                return false;
              };
              var isDiggable = function (x, y, z) {
                var pos = new Pos(x, y, z), bs = w.getBlockState(pos);
                if (bs.getCollisionShape(w, pos).isEmpty()) return 0;
                if (XH12B2.trailFloors[bkey(x, y, z)]) return -1;
                var blk = bs.getBlock();
                if (blk === VanillaBlocks.BEDROCK || blk === VanillaBlocks.OBSIDIAN || bs.getDestroySpeed(w, pos) < 0) return -1;
                return 1;
              };
              var startK = bkey(sx, sy, sz), gScore = {}, prev = {}, closed = {}; gScore[startK] = 0;
              var h0 = Math.abs(sx - tx) + Math.abs(sy - ty) + Math.abs(sz - tz);
              var heap = [{f: h0, g: 0, pos: [sx, sy, sz]}], best = {pos: [sx, sy, sz], h: h0}, found = null, limit = 0;
              var dirs4 = [[1,0],[-1,0],[0,1],[0,-1]];
              var hpush = function (it) { heap.push(it); var i = heap.length - 1; while (i > 0) { var par = (i-1)>>1; if (heap[par].f<=heap[i].f) break; var t=heap[par];heap[par]=heap[i];heap[i]=t;i=par; } };
              var hpop = function () { var top=heap[0],last=heap.pop(); if(heap.length){heap[0]=last;var i=0;while(true){var l=2*i+1,r=l+1,sm=i;if(l<heap.length&&heap[l].f<heap[sm].f)sm=l;if(r<heap.length&&heap[r].f<heap[sm].f)sm=r;if(sm===i)break;var t=heap[i];heap[i]=heap[sm];heap[sm]=t;i=sm;}} return top; };
              while (heap.length && limit < 4500) {
                var node = hpop(), cur = node.pos, ck = bkey(cur[0], cur[1], cur[2]);
                if (closed[ck]) continue;
                closed[ck] = true; limit++;
                var ch = Math.abs(cur[0] - tx) + Math.abs(cur[1] - ty) + Math.abs(cur[2] - tz);
                if (ch < best.h) best = {pos: cur, h: ch};
                if (ch <= 2) { found = cur; break; }
                for (var d = 0; d < 4; d++) for (var dy = -1; dy <= 1; dy++) {
                  var nx = cur[0] + dirs4[d][0], ny = cur[1] + dy, nz = cur[2] + dirs4[d][1];
                  var nk = bkey(nx, ny, nz);
                  if (closed[nk] || ny < -4 || ny > 90 || nx < -935 || nx > -855 || nz < 180 || nz > 265) continue;
                  if (!solid(new Pos(nx, ny - 1, nz)) || hasNearbyFluid(nx, ny, nz)) continue;
                  var d0 = isDiggable(nx, ny, nz), d1 = isDiggable(nx, ny + 1, nz);
                  if (d0 < 0 || d1 < 0) continue;
                  var dc = 0;
                  if (dy > 0) { var dt = isDiggable(cur[0], cur[1] + 2, cur[2]); if (dt < 0) continue; dc += dt; }
                  if (dy < 0) { var dd = isDiggable(nx, cur[1] + 1, nz); if (dd < 0) continue; dc += dd; }
                  var hitsAnc = false, anc = cur;
                  for (var ai = 0; ai < 12 && anc; ai++) {
                    var afy = anc[1] - 1;
                    if (nx === anc[0] && nz === anc[2] && (ny === afy || ny + 1 === afy || (dy < 0 && cur[1] + 1 === afy))) { hitsAnc = true; break; }
                    anc = prev[bkey(anc[0], anc[1], anc[2])];
                  }
                  if (hitsAnc) continue;
                  var ng = node.g + 1 + (d0 + d1 + dc) * 4 + (dy !== 0 ? 1 : 0);
                  if (gScore[nk] === undefined || ng < gScore[nk]) {
                    gScore[nk] = ng; prev[nk] = cur;
                    hpush({f: ng + Math.abs(nx - tx) + Math.abs(ny - ty) + Math.abs(nz - tz), g: ng, pos: [nx, ny, nz]});
                  }
                }
              }
              var endPos = found || best.pos, route = [], c = endPos;
              while (bkey(c[0], c[1], c[2]) !== startK) { route.push(c); c = prev[bkey(c[0], c[1], c[2])]; }
              route.reverse();
              var follow = function () {
                if (!route.length) { onArrived(); return; }
                var nxt = route.shift();
                var cx = Math.floor(p.getX()), cy = Math.floor(p.getY()), cz = Math.floor(p.getZ());
                if (Math.abs(nxt[0] - cx) + Math.abs(nxt[2] - cz) !== 1 || Math.abs(nxt[1] - cy) > 1) {
                  digStairToward(tx, ty, tz, onArrived); return;
                }
                var ndy = nxt[1] - cy, digs = [];
                if (ndy > 0) digs.push([cx, cy + 2, cz]);
                if (ndy < 0) digs.push([nxt[0], cy + 1, nxt[2]]);
                digs.push([nxt[0], nxt[1] + 1, nxt[2]]);
                digs.push([nxt[0], nxt[1], nxt[2]]);
                var nd = function () {
                  if (!digs.length) { stepTo(nxt[0], nxt[1], nxt[2], follow); return; }
                  var db = digs.shift();
                  digBlock(db[0], db[1], db[2], nd);
                };
                nd();
              };
              follow();
            };

            // 先回基地附近矿洞入口再沿既有人行矿道走到 y=23
            var res = findPath(-883, 23, 240, caveBounds);
            var startDigDeep = function () {
              digStairToward(-905, 6, 243, function () {
                // 在 y=-2..14, x=-925..-885, z=195..258 之间逐块扫描并挖掘金/青金石/安山岩/铁/铜/煤
                var targets = [], mp = new MPos();
                for (var gx = -922; gx <= -885; gx++) for (var gz = 198; gz <= 256; gz++) for (var gy = -2; gy <= 14; gy++) {
                  mp.set(gx, gy, gz);
                  if (!w.hasChunkAt(mp)) continue;
                  var b = w.getBlockState(mp).getBlock();
                  var prio = 0;
                  if (b === VanillaBlocks.GOLD_ORE || b === VanillaBlocks.DEEPSLATE_GOLD_ORE) prio = 1;
                  else if (b === VanillaBlocks.LAPIS_ORE || b === VanillaBlocks.DEEPSLATE_LAPIS_ORE) prio = 2;
                  else if (b === VanillaBlocks.IRON_ORE || b === VanillaBlocks.DEEPSLATE_IRON_ORE) prio = 3;
                  else if (b === VanillaBlocks.ANDESITE) prio = 4;
                  else if (b === VanillaBlocks.COAL_ORE || b === VanillaBlocks.DEEPSLATE_COAL_ORE) prio = 5;
                  else if (b === VanillaBlocks.COPPER_ORE || b === VanillaBlocks.DEEPSLATE_COPPER_ORE) prio = 6;
                  if (prio > 0 && !nearFluid(gx, gy, gz)) targets.push({x: gx, y: gy, z: gz, p: prio});
                }
                targets.sort((a, b) => a.p - b.p || (Math.abs(a.x - p.getX()) + Math.abs(a.y - p.getY()) + Math.abs(a.z - p.getZ())) - (Math.abs(b.x - p.getX()) + Math.abs(b.y - p.getY()) + Math.abs(b.z - p.getZ())));
                var mined = 0;
                var mineLoop = function () {
                  if (mined >= 18 || freeSlots(p) < 2 || Date.now() - XH12B2.started > 220000 || !targets.length) {
                    XH12B2.diagNotes['深层采矿数'] = mined;
                    finishCraftsAndSurface();
                    return;
                  }
                  var t = targets.shift();
                  if (t.p === 1 && count(p, 'minecraft:raw_gold') + count(p, 'minecraft:gold_ingot') >= 4) { mineLoop(); return; }
                  if (t.p === 2 && count(p, 'minecraft:lapis_lazuli') >= 8) { mineLoop(); return; }
                  if (t.p === 3 && count(p, 'minecraft:raw_iron') + count(p, 'minecraft:iron_ingot') >= 6) { mineLoop(); return; }
                  if (t.p === 4 && count(p, 'minecraft:andesite') >= 20) { mineLoop(); return; }
                  digStairToward(t.x, t.y, t.z, function () {
                    if (!canHitBlock(t.x, t.y, t.z)) { mineLoop(); return; }
                    digBlock(t.x, t.y, t.z, function () {
                      mined++;
                      collectNear(Math.floor(p.getX()), Math.floor(p.getY()), Math.floor(p.getZ()), mineLoop);
                    });
                  });
                };
                mineLoop();
              });
            };
            if (res && res.path) walkOpenPath(-883, 23, 240, startDigDeep, caveBounds);
            else digStairToward(-883, 23, 240, startDigDeep);
          };

          // Step 4: 回基地熔炼粗金/余铁、合成大量未发现配方 + 8大齿轮交委托 + 取回晋升材料
          var finishCraftsAndSurface = function () {
            XH12B2.status = '返程熔炼与工艺发现、交委托、领取收藏';
            var goBase = function (done) {
              var r = findPath(-879, 83, 192, caveBounds);
              if (r && r.path) walkOpenPath(-879, 83, 192, done, caveBounds);
              else {
                digStairToward(-879, 83, 192, function () { walkOpenPath(-879, 83, 192, done, caveBounds); });
              }
            };
            goBase(function () {
              openFurnace();
              var prevOut = Menus.slotItem(p, 2);
              if (!prevOut.isEmpty()) Menus.click(p, 2, 0, Click.QUICK_MOVE);
              if (count(p, 'minecraft:raw_gold') > 0) {
                putFurnace('minecraft:raw_gold', Math.min(8, count(p, 'minecraft:raw_gold')), 0);
                if (Menus.slotItem(p, 1).isEmpty() && count(p, 'minecraft:coal') > 0) putFurnace('minecraft:coal', 2, 1);
              }
              var waitGold = function () {
                var out = Menus.slotItem(p, 2);
                if (!out.isEmpty() && Menus.slotItem(p, 0).isEmpty()) Menus.click(p, 2, 0, Click.QUICK_MOVE);
                if (!Menus.slotItem(p, 0).isEmpty() || !Menus.slotItem(p, 2).isEmpty()) { later(40, waitGold); return; }
                if (count(p, 'minecraft:raw_iron') > 0) {
                  putFurnace('minecraft:raw_iron', Math.min(16, count(p, 'minecraft:raw_iron')), 0);
                  if (Menus.slotItem(p, 1).isEmpty() && count(p, 'minecraft:coal') > 0) putFurnace('minecraft:coal', 2, 1);
                  later(40, waitGold); return;
                }
                p.doCloseContainer();

                // 工艺发现 + 大齿轮委托 + 取出保留底料
                walkOpenPath(-879, 83, 191, function () {
                  openTable();
                  var tryCraft = function (fn) { try { fn(); } catch (_) {} };
                  tryCraft(function () { putOne('minecraft:birch_log', 1); takeResult('minecraft:birch_planks'); });
                  tryCraft(function () { putOne('minecraft:birch_log', 1); takeResult('minecraft:birch_planks'); });
                  tryCraft(function () { putOne('minecraft:birch_log', 1); takeResult('minecraft:birch_planks'); });
                  tryCraft(function () { putOne('minecraft:oak_log', 1); takeResult('minecraft:oak_planks'); });
                  var plank = count(p, 'minecraft:birch_planks') >= 12 ? 'minecraft:birch_planks' : 'minecraft:oak_planks';
                  tryCraft(function () { putOne(plank, 1); putOne(plank, 4); takeResult('minecraft:stick'); });
                  tryCraft(function () { putOne(plank, 1); putOne(plank, 4); takeResult('minecraft:stick'); });
                  tryCraft(function () { putOne(plank, 1); putOne(plank, 3); putOne(plank, 5); takeResult('minecraft:bowl'); });
                  tryCraft(function () { putOne(plank, 1); putOne(plank, 2); putOne('minecraft:stick', 4); putOne('minecraft:stick', 7); takeResult('minecraft:wooden_hoe'); });
                  tryCraft(function () { putOne(plank, 1); putOne('minecraft:stick', 4); putOne('minecraft:stick', 7); takeResult('minecraft:wooden_shovel'); });
                  tryCraft(function () { putOne('minecraft:cobblestone', 1); putOne('minecraft:cobblestone', 2); putOne('minecraft:stick', 4); putOne('minecraft:stick', 7); takeResult('minecraft:stone_hoe'); });
                  tryCraft(function () { putOne('minecraft:cobblestone', 1); putOne('minecraft:stick', 4); putOne('minecraft:stick', 7); takeResult('minecraft:stone_shovel'); });
                  tryCraft(function () { putOne('minecraft:andesite', 1); putOne('minecraft:andesite', 2); putOne('minecraft:andesite', 4); putOne('minecraft:andesite', 5); takeResult('minecraft:polished_andesite'); });
                  // 用新采的铁锭（箱外只有新炼铁！）和安山岩做8个大齿轮交「engineering」委托 (+30 铜)
                  while (count(p, 'create:large_cogwheel') < 8 && count(p, 'minecraft:andesite') >= 2 && (count(p, 'minecraft:iron_nugget') >= 2 || count(p, 'minecraft:iron_ingot') >= 1)) {
                    if (count(p, 'minecraft:iron_nugget') < 2) { putOne('minecraft:iron_ingot', 1); takeResult('minecraft:iron_nugget'); }
                    putOne('minecraft:andesite', 1); putOne('minecraft:iron_nugget', 2); putOne('minecraft:iron_nugget', 4); putOne('minecraft:andesite', 5);
                    takeResult('create:andesite_alloy');
                    putOne('create:andesite_alloy', 1); putOne('create:andesite_alloy', 4); takeResult('create:shaft');
                    if (count(p, plank) < 2) break;
                    putOne('create:shaft', 1); putOne(plank, 2); putOne(plank, 4); takeResult('create:large_cogwheel');
                  }
                  p.doCloseContainer();
                  XH12B2.diagNotes['交大齿轮委托'] = deliverOrder('engineering');

                  // 从箱取回晋升材料并检查是否触发了新收藏档
                  walkOpenPath(-879, 83, 190, function () {
                    openChest();
                    for (var s = 0; s < 27; s++) {
                      var it = Menus.slotItem(p, s);
                      if (it.isEmpty()) continue;
                      var iid = String(it.id);
                      if (iid === 'minecraft:iron_ingot' || iid === 'minecraft:copper_ingot' || iid === 'create:andesite_alloy') {
                        Menus.click(p, s, 0, Click.QUICK_MOVE);
                      }
                    }
                    p.doCloseContainer();
                    LDCollections.check(p);
                    XH12B2.status = '阶段B-2探索结束';
                    XH12B2.done = true;
                    XH12B2.signal('completed');
                  });
                });
              };
              later(40, waitGold);
            });
          };
        } else if (phase === 'checkpoint') {
          notes['status'] = XH12B2.status;
          notes['done'] = !!XH12B2.done;
          notes['player'] = snapshot(XH12B2.p);
          checks['运行健康'] = !XH12B2.error && XH12B2.conn.isConnected();
        } else if (phase === 'finish') {
          XH12B2.active = false;
          XH12B2.heartbeat.active = false;
          var p = XH12B2.p;
          notes['player'] = snapshot(p);
          notes['经验构成'] = typeof LDLevel.breakdown === 'function' ? LDLevel.breakdown(p) : {};
          notes['诊断'] = XH12B2.diagNotes;
          notes['推广晋升进度'] = XHPromotion.progress(p);
          notes['收藏列表'] = LDCollections.info(p).filter(r => r.count > 0 || r.tier > 0).map(r => ({id: r.id, count: r.count, tier: r.tier, next: r.next}));
          checks['阶段B-2完成'] = !!XH12B2.done && !XH12B2.error;
          checks['晋升原有底料完好保存'] = count(p, 'minecraft:iron_ingot') >= 16 && count(p, 'minecraft:copper_ingot') >= 16 && count(p, 'create:andesite_alloy') >= 8;
          notes['清理'] = cleanup();
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12B2.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));