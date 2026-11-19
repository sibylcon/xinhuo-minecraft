// PHASES: setup,wait:1,client,wait:1,resume,wait:1,start,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,finish
// STATUS_PROTOCOL: 1
// XH12 阶段 A-2b：先预投入熔炉并造箱整理背包，制石剑后沿地下连通洞穴采安山岩/铁/煤/青金石/金，回炉炼铁金并合成足量安山合金
var XH12Natural = {sequence: 0};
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
      var FallingBlockEntity = Java.loadClass('net.minecraft.world.entity.item.FallingBlockEntity');
      var Monster = Java.loadClass('net.minecraft.world.entity.monster.Monster');
      var AABB = Java.loadClass('net.minecraft.world.phys.AABB');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');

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
      function invList(p) {
        var out = [];
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty()) out.push([i, String(v.id), Number(v.getCount())]);
        }
        return out;
      }
      function snapshot(p) {
        return {
          uuid: String(p.uuid),
          pos: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
          health: Number(p.getHealth()), food: Number(p.getFoodData().getFoodLevel()),
          level: Number(LDLevel.level(p)), xp: Number(LDLevel.xp(p)),
          balance: Number(LDShop.balance(LDShop.snapshot(p))),
          free_slots: freeSlots(p),
          raw_iron: count(p, 'minecraft:raw_iron'),
          iron_ingot: count(p, 'minecraft:iron_ingot'),
          iron_nugget: count(p, 'minecraft:iron_nugget'),
          raw_gold: count(p, 'minecraft:raw_gold'),
          gold_ingot: count(p, 'minecraft:gold_ingot'),
          lapis_lazuli: count(p, 'minecraft:lapis_lazuli'),
          copper_ingot: count(p, 'minecraft:copper_ingot'),
          coal: count(p, 'minecraft:coal'),
          andesite: count(p, 'minecraft:andesite'),
          andesite_alloy: count(p, 'create:andesite_alloy'),
          stone_sword: count(p, 'minecraft:stone_sword'),
          cobblestone: count(p, 'minecraft:cobblestone')
        };
      }
      function cleanup() {
        var p = XH12Natural.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); } catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }

      XH12Natural.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12Natural.sequence, state: state,
          failure: XH12Natural.firstFailure || null
        });
      };
      if (!XH12Natural.firstFailure) XH12Natural.signal(XH12Natural.done ? 'completed' : 'running');
      XH12Natural.fail = function (err) {
        if (XH12Natural.firstFailure) return;
        XH12Natural.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12Natural.error = String(err);
        XH12Natural.active = false;
        if (XH12Natural.heartbeat) XH12Natural.heartbeat.active = false;
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12Natural.firstFailure, status: XH12Natural.status, notes: XH12Natural.diagNotes || {}, log: (XH12Natural.log || []).slice(-40)};
        try { if (XH12Natural.p) f.player = snapshot(XH12Natural.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12Natural.signal('failed');
      };

      try {
        if (phase === 'setup') {
          XH12Natural.started = Date.now();
          XH12Natural.active = true;
          XH12Natural.done = false;
          XH12Natural.error = '';
          XH12Natural.status = '初始化';
          XH12Natural.diagNotes = {};
          XH12Natural.log = [];
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12Natural.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12Natural.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12Natural.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          checks['续档加载成功'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3' && Number(LDShop.balance(LDShop.snapshot(fresh))) >= 39;
          notes['初始状态'] = snapshot(fresh);
          notes['初始背包'] = invList(fresh);
        } else if (phase === 'client') {
          XH12Natural.heartbeat = {active: true, seen: {}, positions: {}, received: 0, replied: 0, positionReplies: 0, error: null};
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12Natural.scan = function () {
            var h = XH12Natural.heartbeat; if (!h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) { var id = String(packet.getId()); if (!h.seen[id]) { h.seen[id] = true; h.received++; XH12Natural.p.connection.handleKeepAlive(new In(packet.getId())); h.replied++; } }
                else if (packet instanceof Bundle) { var ps = packet.subPackets().iterator(); while (ps.hasNext()) inspect(ps.next()); }
              };
              var it = XH12Natural.conn.channel().outboundMessages().iterator(); while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12Natural.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
                h.positionReplies++;
              }
              XH12Natural.signal(XH12Natural.done ? 'completed' : 'running');
            } catch (err) { h.error = String(err); h.active = false; XH12Natural.fail('心跳异常: ' + err); }
          };
          XH12Natural.pulse = function () { if (XH12Natural.heartbeat.active) { XH12Natural.scan(); if (XH12Natural.heartbeat.active) server.scheduleInTicks(20, XH12Natural.pulse); } };
          server.scheduleInTicks(20, XH12Natural.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          var p = XH12Natural.p, w = p.serverLevel();
          XH12Natural.scan();
          p.connection.handleMovePlayer(new Move(p.getX(), p.getY(), p.getZ(), true));
          checks['基地工作台与熔炉就位'] = String(w.getBlock(-878, 83, 191).id) === 'minecraft:crafting_table' && String(w.getBlock(-878, 83, 192).id) === 'minecraft:furnace';
          checks['玩家落地在线'] = !!p.onGround() && !p.isCreative();
        } else if (phase === 'start') {
          var p = XH12Natural.p, w = p.serverLevel();
          var safe = function (fn) {
            if (!XH12Natural.active) return;
            try {
              XH12Natural.scan();
              if (!XH12Natural.conn.isConnected() || p.isDeadOrDying() || p.isCreative() || p.isSpectator()) throw Error('连接或生存状态异常 health=' + p.getHealth());
              fn();
            } catch (err) { XH12Natural.fail(err); }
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
            var box = new AABB(p.getX() - 3.5, p.getY() - 2, p.getZ() - 3.5, p.getX() + 3.5, p.getY() + 3, p.getZ() + 3.5);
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
              p.getInventory().selected = 8;
              return 16;
            }
            if (bid.indexOf('_log') >= 0) {
              p.getInventory().selected = 8;
              return 40;
            }
            var needIron = bid.indexOf('gold_ore') >= 0 || bid.indexOf('redstone_ore') >= 0 || bid.indexOf('diamond_ore') >= 0 || bid.indexOf('emerald_ore') >= 0;
            if (needIron) {
              if (ensureHotbar('minecraft:iron_pickaxe', 2, 5)) return 22;
              throw Error('采集 ' + bid + ' 缺少可用铁镐');
            }
            var isOre = bid.indexOf('ore') >= 0 || bid.indexOf('deepslate') >= 0;
            if (ensureHotbar('minecraft:stone_pickaxe', 2, 6)) return isOre ? 28 : 20;
            if (ensureHotbar('minecraft:wooden_pickaxe', 2, 6)) return isOre ? 42 : 30;
            if (ensureHotbar('minecraft:iron_pickaxe', 2, 5)) return isOre ? 20 : 14;
            throw Error('所有镐耐久耗尽');
          };
          var aimOffsets = [
            [0.5, 0.5, 0.5], [0.5, 0.88, 0.5], [0.5, 0.96, 0.5], [0.5, 0.12, 0.5],
            [0.15, 0.5, 0.5], [0.85, 0.5, 0.5], [0.5, 0.5, 0.15], [0.5, 0.5, 0.85],
            [0.5, 0.96, 0.88], [0.5, 0.96, 0.12], [0.88, 0.96, 0.5], [0.12, 0.96, 0.5]
          ];
          var canHitBlock = function (bx, by, bz) {
            var pos = new Pos(bx, by, bz);
            var eye = p.getEyePosition();
            for (var i = 0; i < aimOffsets.length; i++) {
              var o = aimOffsets[i];
              var tgt = new Vec3(bx + o[0], by + o[1], bz + o[2]);
              var hit = w.clip(new ClipContext(eye, tgt, ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
              if (hit.getType() === HitResult.BLOCK && hit.getBlockPos().equals(pos)) return { hit: hit, pt: tgt };
            }
            return null;
          };
          var digBlock = function (bx, by, bz, done, depth) {
            defendNearby();
            var pyNow = Math.floor(p.getY());
            if (Math.abs(bx + 0.5 - p.getX()) < 0.82 && Math.abs(bz + 0.5 - p.getZ()) < 0.82 && by < pyNow) { done(); return; }
            if (XH12Natural.trailFloors && XH12Natural.trailFloors[bx + ',' + by + ',' + bz]) { done(); return; }
            var pos = new Pos(bx, by, bz);
            var bid = String(w.getBlock(bx, by, bz).id);
            if (bid === 'minecraft:air' || bid === 'minecraft:cave_air') { done(); return; }
            if (bid === 'minecraft:lava' || bid === 'minecraft:water') throw Error('前方出现流体 ' + bid + ' at ' + bx + ',' + by + ',' + bz);
            var waitTicks = selectToolFor(bid);
            var hitInfo = canHitBlock(bx, by, bz);
            if (!hitInfo) {
              lookAt(bx + 0.5, by + 0.5, bz + 0.5);
              var d0 = depth || 0;
              var blockHit = d0 < 6 ? w.clip(new ClipContext(p.getEyePosition(), new Vec3(bx + 0.5, by + 0.5, bz + 0.5), ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p)) : null;
              if (blockHit && blockHit.getType() === HitResult.BLOCK) {
                var hp = blockHit.getBlockPos();
                var hkey = hp.x + ',' + hp.y + ',' + hp.z;
                if (!(Math.abs(hp.x + 0.5 - p.getX()) < 0.82 && Math.abs(hp.z + 0.5 - p.getZ()) < 0.82 && hp.y < pyNow) &&
                    !(XH12Natural.trailFloors && XH12Natural.trailFloors[hkey]) &&
                    Math.hypot(hp.x + 0.5 - p.getX(), hp.y + 0.5 - p.getEyeY(), hp.z + 0.5 - p.getZ()) <= 4.5) {
                  digBlock(hp.x, hp.y, hp.z, function () { digBlock(bx, by, bz, done, d0 + 1); }, d0 + 1);
                  return;
                }
              }
              throw Error('视线被挡 target=' + bx + ',' + by + ',' + bz + ' from=' + Math.floor(p.getX()) + ',' + Math.floor(p.getY()) + ',' + Math.floor(p.getZ()));
            }
            lookAt(hitInfo.pt.x, hitInfo.pt.y, hitInfo.pt.z);
            var hit = hitInfo.hit;
            var face = hit.getDirection(), tries = 0;
            var attempt = function () {
              defendNearby();
              tries++;
              p.gameMode.handleBlockBreakAction(pos, Action.START_DESTROY_BLOCK, face, w.getMaxBuildHeight(), XH12Natural.sequence++);
              later(waitTicks, function () {
                p.gameMode.handleBlockBreakAction(pos, Action.STOP_DESTROY_BLOCK, face, w.getMaxBuildHeight(), XH12Natural.sequence++);
                var after = String(w.getBlock(bx, by, bz).id);
                if (after !== 'minecraft:air' && after !== 'minecraft:cave_air') {
                  if (tries < 3) { waitTicks += 20; attempt(); return; }
                  throw Error('破坏未完成 ' + bx + ',' + by + ',' + bz + ' after=' + after);
                }
                XH12Natural.log.push({dig: [bx, by, bz], was: bid});
                var settleTicks = (bid === 'minecraft:gravel' || bid === 'minecraft:sand') ? 6 : 2;
                later(settleTicks, done);
              });
            };
            attempt();
          };
          var collectNear = function (cx, cy, cz, done) {
            var box = new AABB(cx - 4, cy - 2, cz - 4, cx + 5, cy + 3, cz + 5);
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
                      stepTo(nxt[0], nxt[1], nxt[2], walkI, true);
                    };
                    walkI();
                    return;
                  }
                }
              }
            }
            done();
          };
          XH12Natural.trail = [];
          XH12Natural.trailFloors = {};
          var recordTrail = function (x, y, z) {
            XH12Natural.trailFloors[x + ',' + (y - 1) + ',' + z] = true;
            var t = XH12Natural.trail;
            for (var i = 0; i < t.length; i++) {
              if (t[i][0] === x && t[i][1] === y && t[i][2] === z) {
                t.length = i + 1;
                return;
              }
            }
            t.push([x, y, z]);
          };
          var stepTo = function (nx, ny, nz, done, skipCollect) {
            defendNearby();
            var q = [nx + 0.5, ny, nz + 0.5];
            var sx = Number(p.getX()), sy = Number(p.getY()), sz = Number(p.getZ());
            if (Math.hypot(q[0] - sx, q[2] - sz) > 1.8) {
              throw Error('移动步长异常 target=' + nx + ',' + ny + ',' + nz + ' actual=' + [sx, sy, sz]);
            }
            if (!XH12Natural.trail.length) recordTrail(Math.floor(sx), Math.floor(sy), Math.floor(sz));
            var dx = q[0] - sx, dy = q[1] - sy, dz = q[2] - sz;
            var pos = new Pos(nx, ny, nz), head = new Pos(nx, ny + 1, nz), top = new Pos(Math.floor(sx), Math.floor(sy) + 2, Math.floor(sz)), below = new Pos(nx, ny - 1, nz);
            if (!free(pos) || !free(head) || (dy > 0.1 && !free(top)) || !solid(below)) {
              throw Error('移动目标空间或支撑不符 target=' + nx + ',' + ny + ',' + nz + ' from=' + Math.floor(sx) + ',' + Math.floor(sy) + ',' + Math.floor(sz));
            }
            var frame = 0, duration = dy > 0.1 ? 14 : dy < -0.1 ? (dy < -2.1 ? 12 : 10) : 6;
            var advance = function () {
              frame++;
              var x, y, z, onG;
              if (dy > 0.1) {
                var f = Math.min(Math.max((frame - 2) / 6, 0), 1);
                x = sx + dx * f; z = sz + dz * f;
                var v = 0.42, rise = 0;
                for (var t = 0; t < frame; t++) { rise += v; v = (v - 0.08) * 0.98; }
                y = sy + rise;
                if (frame >= 8 && y < q[1]) y = q[1];
                if (frame === duration) y = q[1];
                onG = frame >= 9 && Math.abs(y - q[1]) < 0.01;
              } else if (dy < -0.1) {
                if (frame <= 6) {
                  var f1 = frame / 6;
                  x = sx + dx * f1; z = sz + dz * f1; y = sy; onG = frame <= 4;
                } else {
                  var f2 = (frame - 6) / (duration - 6);
                  x = q[0]; z = q[2]; y = sy + dy * f2; onG = frame === duration;
                }
              } else {
                var f0 = Math.min(frame / duration, 1);
                x = sx + dx * f0; z = sz + dz * f0; y = sy; onG = true;
              }
              var box = p.getBoundingBox().move(x - Number(p.getX()), y - Number(p.getY()), z - Number(p.getZ()));
              if (dy > 0.1 && !w.noCollision(p, box) && y > sy + 1.19) {
                y = sy + 1.19;
                box = p.getBoundingBox().move(x - Number(p.getX()), y - Number(p.getY()), z - Number(p.getZ()));
              }
              if (!w.noCollision(p, box)) throw Error('移动包围盒碰撞 ' + nx + ',' + ny + ',' + nz + ' frame=' + frame);
              p.connection.handleMovePlayer(new Move(x, y, z, onG));
              if (frame < duration) { later(1, advance); return; }
              if (Math.hypot(Number(p.getX()) - q[0], Number(p.getZ()) - q[2]) > 0.25) {
                throw Error('移动后位置偏移 target=' + nx + ',' + ny + ',' + nz + ' actual=' + [Number(p.getX()), Number(p.getY()), Number(p.getZ())]);
              }
              recordTrail(nx, ny, nz);
              if (skipCollect) done();
              else collectNear(nx, ny, nz, done);
            };
            later(1, advance);
          };
          var findPath = function (tx, ty, tz, bounds) {
            var sx = Math.floor(p.getX()), sy = Math.floor(p.getY()), sz = Math.floor(p.getZ());
            var key = (x, y, z) => x + ',' + y + ',' + z;
            var startK = key(sx, sy, sz), goalK = key(tx, ty, tz);
            if (startK === goalK) return {path: []};
            var b = bounds || {minX: sx - 90, maxX: sx + 90, minY: -10, maxY: Math.max(sy + 12, ty + 12), minZ: sz - 90, maxZ: sz + 90};
            var gScore = {}, prev = {}, closed = {};
            gScore[startK] = 0;
            var dist0 = Math.abs(sx - tx) + Math.abs(sy - ty) + Math.abs(sz - tz);
            var heap = [{f: dist0, g: 0, pos: [sx, sy, sz]}];
            var push = function (item) {
              heap.push(item);
              var i = heap.length - 1;
              while (i > 0) {
                var par = (i - 1) >> 1;
                if (heap[par].f <= heap[i].f) break;
                var tmp = heap[par]; heap[par] = heap[i]; heap[i] = tmp; i = par;
              }
            };
            var pop = function () {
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
            var dirs = [[1,0],[-1,0],[0,1],[0,-1]];
            var mpos = new MPos(), mhead = new MPos(), mbelow = new MPos(), mextra = new MPos();
            var found = false, limit = 0;
            while (heap.length && limit < 18000) {
              var node = pop();
              var cur = node.pos, ck = key(cur[0], cur[1], cur[2]);
              if (closed[ck]) continue;
              closed[ck] = true;
              limit++;
              if (ck === goalK) { found = true; break; }
              for (var d = 0; d < 4; d++) {
                for (var dy = -1; dy <= 1; dy++) {
                  var nx = cur[0] + dirs[d][0], ny = cur[1] + dy, nz = cur[2] + dirs[d][1];
                  var nk = key(nx, ny, nz);
                  if (closed[nk]) continue;
                  if (nx < b.minX || nx > b.maxX || ny < b.minY || ny > b.maxY || nz < b.minZ || nz > b.maxZ) continue;
                  mpos.set(nx, ny, nz); mhead.set(nx, ny + 1, nz); mbelow.set(nx, ny - 1, nz);
                  if (!free(mpos) || !free(mhead) || !solid(mbelow)) continue;
                  if (dy > 0) { mextra.set(cur[0], cur[1] + 2, cur[2]); if (!free(mextra)) continue; }
                  if (dy < 0) {
                    var clear = true;
                    for (var cy = cur[1] + 1; cy >= ny; cy--) { mextra.set(nx, cy, nz); if (!free(mextra)) { clear = false; break; } }
                    mextra.set(nx, ny + 2, nz); if (!free(mextra)) clear = false;
                    if (!clear) continue;
                  }
                  var ng = node.g + (dy === 0 ? 1 : 2);
                  if (gScore[nk] === undefined || ng < gScore[nk]) {
                    gScore[nk] = ng;
                    prev[nk] = cur;
                    var h = Math.abs(nx - tx) + Math.abs(ny - ty) + Math.abs(nz - tz);
                    push({f: ng + h, g: ng, pos: [nx, ny, nz]});
                  }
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
            if (!res || !res.path) throw Error('开放路径不可达 ' + Math.floor(p.getX()) + ',' + Math.floor(p.getY()) + ',' + Math.floor(p.getZ()) + ' -> ' + tx + ',' + ty + ',' + tz);
            var path = res.path;
            var step = function () {
              if (!path.length) { done(); return; }
              var nxt = path.shift();
              stepTo(nxt[0], nxt[1], nxt[2], step, true);
            };
            step();
          };
          var walkToBaseViaPathOrTrail = function (tx, ty, tz, done, bounds) {
            var res = findPath(tx, ty, tz, bounds);
            if (res && res.path) {
              var path = res.path;
              var stepA = function () {
                if (!path.length) { done(); return; }
                var nxt = path.shift();
                stepTo(nxt[0], nxt[1], nxt[2], stepA, true);
              };
              stepA();
              return;
            }
            // A* 超过节点上限时沿记录的对称路径退回起点 (-879,83,191)，再走向目标
            var rev = XH12Natural.trail.slice(0, -1).reverse();
            var stepB = function () {
              if (!rev.length) { walkOpenPath(tx, ty, tz, done, bounds); return; }
              var nxt = rev.shift();
              var cx = Math.floor(p.getX()), cy = Math.floor(p.getY()), cz = Math.floor(p.getZ());
              if (nxt[0] === cx && nxt[1] === cy && nxt[2] === cz) { stepB(); return; }
              stepTo(nxt[0], nxt[1], nxt[2], stepB, true);
            };
            stepB();
          };
          var openTable = function () {
            p.getInventory().selected = 6;
            var tray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(-877.9, 83.5, 191.5), ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
            if (tray.getType() !== HitResult.BLOCK || !tray.getBlockPos().equals(new Pos(-878, 83, 191))) throw Error('工作台视线受阻 hit=' + String(tray.getBlockPos()));
            p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, tray);
            if (Number(Menus.slotCount(p)) !== 46) throw Error('未打开工作台菜单');
          };
          var openFurnace = function () {
            p.getInventory().selected = 6;
            var fray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(-877.9, 83.5, 192.5), ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
            if (fray.getType() !== HitResult.BLOCK || !fray.getBlockPos().equals(new Pos(-878, 83, 192))) throw Error('熔炉视线受阻 hit=' + String(fray.getBlockPos()));
            p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, fray);
            if (Number(Menus.slotCount(p)) !== 39) throw Error('未能打开熔炉 (-878,83,192)');
          };
          var fslot = i => i < 9 ? 30 + i : i - 6;
          var putFurnace = function (id, maxN, targetSlot) {
            var left = Math.min(maxN, count(p, id));
            if (left <= 0) return 0;
            var putTotal = left;
            while (left > 0) {
              var i = findItem(p, id);
              if (i < 0) break;
              var stackCount = Number(p.getInventory().getItem(i).getCount());
              var take = Math.min(left, stackCount);
              Menus.click(p, fslot(i), 0, Click.PICKUP);
              for (var j = 0; j < take; j++) Menus.click(p, targetSlot, 1, Click.PICKUP);
              if (!Menus.carried(p).isEmpty()) Menus.click(p, fslot(i), 0, Click.PICKUP);
              left -= take;
            }
            return putTotal;
          };
          var cslot = i => i < 9 ? 37 + i : i + 1;
          var putOne = function (id, gridSlot) {
            var idx = findItem(p, id); if (idx < 0) throw Error('合成缺少 ' + id);
            Menus.click(p, cslot(idx), 0, Click.PICKUP);
            Menus.click(p, gridSlot, 1, Click.PICKUP);
            if (!Menus.carried(p).isEmpty()) Menus.click(p, cslot(idx), 0, Click.PICKUP);
          };
          var takeResult = function (expectedId) {
            var out = Menus.slotItem(p, 0);
            if (String(out.id) !== expectedId) throw Error('工作台产物不符 expected=' + expectedId + ' got=' + String(out.id));
            var before = count(p, expectedId);
            Menus.click(p, 0, 0, Click.QUICK_MOVE);
            if (count(p, expectedId) <= before) {
              var empty = findEmptySlot(p);
              if (empty < 0) throw Error('背包满，无法取出产物 ' + expectedId);
              if (Menus.carried(p).isEmpty()) Menus.click(p, 0, 0, Click.PICKUP);
              Menus.click(p, cslot(empty), 0, Click.PICKUP);
            }
            if (count(p, expectedId) <= before) throw Error('工作台未能取出产物 ' + expectedId);
          };

          // 0) 走到熔炉正前方 (-879,83,192) 预投 9 个粗铁与 1 个煤炭（立刻腾出 2 格空位），再回 (-879,83,191) 造箱整理背包
          XH12Natural.status = '预熔粗铁并造箱整理背包';
          var afterStash = function () {
            // 1) 在基地做把石剑防身
            XH12Natural.status = '制作石剑并扫描地下矿洞';
            walkOpenPath(-879, 83, 191, function () {
              if (count(p, 'minecraft:stone_sword') < 1) {
                openTable();
                putOne('minecraft:cobblestone', 1);
                putOne('minecraft:cobblestone', 4);
                putOne('minecraft:stick', 7);
                takeResult('minecraft:stone_sword');
                p.doCloseContainer();
              }

              // 2) 分帧异步地下 BFS 扫描连通洞穴（每 tick 最多扩展 80 格，绝不阻塞主线程 Watchdog）
              var VanillaBlocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
              var B_IRON = VanillaBlocks.IRON_ORE, B_DIRON = VanillaBlocks.DEEPSLATE_IRON_ORE;
              var B_COAL = VanillaBlocks.COAL_ORE, B_DCOAL = VanillaBlocks.DEEPSLATE_COAL_ORE;
              var B_AND = VanillaBlocks.ANDESITE;
              var B_GOLD = VanillaBlocks.GOLD_ORE, B_DGOLD = VanillaBlocks.DEEPSLATE_GOLD_ORE;
              var B_LAPIS = VanillaBlocks.LAPIS_ORE, B_DLAPIS = VanillaBlocks.DEEPSLATE_LAPIS_ORE;
              var B_LAVA = VanillaBlocks.LAVA, B_WATER = VanillaBlocks.WATER;
              var fastType = function (blk) {
                if (blk === B_IRON || blk === B_DIRON) return 'iron';
                if (blk === B_COAL || blk === B_DCOAL) return 'coal';
                if (blk === B_AND) return 'andesite';
                if (blk === B_GOLD || blk === B_DGOLD) return 'gold';
                if (blk === B_LAPIS || blk === B_DLAPIS) return 'lapis';
                return '';
              };
              var wantType = function (bid) {
                if (bid === 'minecraft:iron_ore' || bid === 'minecraft:deepslate_iron_ore') return 'iron';
                if (bid === 'minecraft:coal_ore' || bid === 'minecraft:deepslate_coal_ore') return 'coal';
                if (bid === 'minecraft:andesite') return 'andesite';
                if (bid === 'minecraft:gold_ore' || bid === 'minecraft:deepslate_gold_ore') return 'gold';
                if (bid === 'minecraft:lapis_ore' || bid === 'minecraft:deepslate_lapis_ore') return 'lapis';
                return '';
              };
              var fastNearFluid = function (mp, bx, by, bz) {
                var dirs6 = [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]];
                for (var fi = 0; fi < 6; fi++) {
                  mp.set(bx + dirs6[fi][0], by + dirs6[fi][1], bz + dirs6[fi][2]);
                  var fb = w.getBlockState(mp).getBlock();
                  if (fb === B_LAVA || fb === B_WATER) return true;
                }
                return false;
              };

              var sx0 = Math.floor(p.getX()), sy0 = Math.floor(p.getY()), sz0 = Math.floor(p.getZ());
              var bkey = (x, y, z) => x + ',' + y + ',' + z;
              var q = [[sx0, sy0, sz0]], vis = {}, dirs4 = [[1,0],[-1,0],[0,1],[0,-1]];
              vis[bkey(sx0, sy0, sz0)] = true;
              var qi = 0, seenOre = {}, tasksByType = {andesite: [], iron: [], coal: [], lapis: [], gold: []};
              var rawCounts = {andesite: 0, iron: 0, coal: 0, lapis: 0, gold: 0};
              var mp1 = new MPos(), mp2 = new MPos(), mp3 = new MPos(), mp4 = new MPos();
              var bestDeep = {pos: [sx0, sy0, sz0], score: Math.abs(sx0 + 875) + Math.abs(sy0 - 30) * 2 + Math.abs(sz0 - 234)};
              var phaseTag = 'upper';
              var scanBounds = {minX: -960, maxX: -800, minY: -5, maxY: 94, minZ: 110, maxZ: 270, maxNodes: 4500};

              var needsMore = function (t) {
                var alloyMissing = Math.max(0, 8 - count(p, 'create:andesite_alloy'));
                var nuggetNeed = Math.max(0, alloyMissing * 2 - count(p, 'minecraft:iron_nugget'));
                var ironNeed = 16 + Math.ceil(nuggetNeed / 9);
                if (t === 'andesite') return count(p, 'minecraft:andesite') < alloyMissing * 2;
                if (t === 'iron') return count(p, 'minecraft:raw_iron') + count(p, 'minecraft:iron_ingot') < ironNeed;
                if (t === 'coal') return count(p, 'minecraft:coal') < 4;
                if (t === 'gold') return false;
                if (t === 'lapis') return false;
                return false;
              };
              var allMaterialsReady = function () {
                return !needsMore('andesite') && !needsMore('iron') && !needsMore('coal');
              };
              var order = ['andesite', 'iron', 'coal', 'lapis', 'gold'];
              var extraQueue = [], buriedByType = {andesite: [], iron: [], coal: [], lapis: [], gold: []};
              var caveBounds = {minX: -960, maxX: -800, minY: -10, maxY: 94, minZ: 110, maxZ: 270};

              var scanStep = function () {
                var batch = 0;
                var rMax = phaseTag === 'lower' ? 3 : 2;
                var yMin = phaseTag === 'lower' ? -1 : 0;
                var d2Max = phaseTag === 'lower' ? 14 : 10;
                while (qi < q.length && q.length < scanBounds.maxNodes && batch < 80) {
                  batch++;
                  var sp = q[qi++];
                  var sc = Math.abs(sp[0] + 875) + Math.abs(sp[1] - 30) * 2 + Math.abs(sp[2] - 234);
                  if (sc < bestDeep.score) bestDeep = {pos: sp, score: sc};
                  for (var ox = -rMax; ox <= rMax; ox++) for (var oy = yMin; oy <= 3; oy++) for (var oz = -rMax; oz <= rMax; oz++) {
                    if (ox * ox + oy * oy + oz * oz > d2Max) continue;
                    var bx = sp[0] + ox, by = sp[1] + oy, bz = sp[2] + oz;
                    var ok = bx + ',' + by + ',' + bz;
                    if (seenOre[ok]) continue;
                    seenOre[ok] = true;
                    mp1.set(bx, by, bz);
                    var wt = fastType(w.getBlockState(mp1).getBlock());
                    if (!wt) continue;
                    rawCounts[wt]++;
                    if (tasksByType[wt].length >= 60 || fastNearFluid(mp2, bx, by, bz)) continue;
                    var hit = w.clip(new ClipContext(new Vec3(sp[0] + 0.5, sp[1] + 1.62, sp[2] + 0.5), new Vec3(bx + 0.5, by + 0.5, bz + 0.5), ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
                    if (hit.getType() === HitResult.BLOCK && hit.getBlockPos().equals(mp1)) {
                      tasksByType[wt].push({bx: bx, by: by, bz: bz, sp: sp});
                    } else if (phaseTag === 'lower' && hit.getType() === HitResult.BLOCK && buriedByType[wt].length < 30) {
                      var hp = hit.getBlockPos();
                      if (Math.abs(hp.x - bx) + Math.abs(hp.y - by) + Math.abs(hp.z - bz) <= 2 &&
                          !(Math.abs(hp.x + 0.5 - (sp[0] + 0.5)) < 0.82 && Math.abs(hp.z + 0.5 - (sp[2] + 0.5)) < 0.82 && hp.y < sp[1]) &&
                          !XH12Natural.trailFloors[hp.x + ',' + hp.y + ',' + hp.z]) {
                        buriedByType[wt].push({cover: [hp.x, hp.y, hp.z], bx: bx, by: by, bz: bz, sp: sp});
                      }
                    }
                  }
                  for (var d = 0; d < 4; d++) for (var dy = -1; dy <= 1; dy++) {
                    var nx = sp[0] + dirs4[d][0], ny = sp[1] + dy, nz = sp[2] + dirs4[d][1];
                    var nk = bkey(nx, ny, nz);
                    if (vis[nk] || nx < scanBounds.minX || nx > scanBounds.maxX || ny < scanBounds.minY || ny > scanBounds.maxY || nz < scanBounds.minZ || nz > scanBounds.maxZ) continue;
                    mp1.set(nx, ny, nz); mp2.set(nx, ny + 1, nz); mp3.set(nx, ny - 1, nz);
                    if (!free(mp1) || !free(mp2) || !solid(mp3)) continue;
                    if (dy > 0) { mp4.set(sp[0], sp[1] + 2, sp[2]); if (!free(mp4)) continue; }
                    if (dy < 0) { mp4.set(nx, ny + 2, nz); if (!free(mp4)) continue; }
                    vis[nk] = true; q.push([nx, ny, nz]);
                  }
                  if (phaseTag === 'lower' && tasksByType.andesite.length >= 25 && tasksByType.iron.length >= 25 && qi >= 800) {
                    break;
                  }
                }
                if (qi < q.length && q.length < scanBounds.maxNodes && !(phaseTag === 'lower' && tasksByType.andesite.length >= 25 && tasksByType.iron.length >= 25 && qi >= 800)) {
                  later(1, scanStep);
                  return;
                }
                XH12Natural.diagNotes = {
                  phaseTag: phaseTag,
                  caveNodes: q.length,
                  scannedNodes: qi,
                  bestDeep: bestDeep,
                  rawCounts: rawCounts,
                  directTasks: {
                    andesite: tasksByType.andesite.length, iron: tasksByType.iron.length,
                    coal: tasksByType.coal.length, lapis: tasksByType.lapis.length, gold: tasksByType.gold.length
                  }
                };
                notes['洞穴扫描'] = XH12Natural.diagNotes;
                mineNext();
              };

              var digStairToward = function (tx, ty, tz, onArrived) {
                XH12Natural.status = '规划并开挖矿道至' + tx + ',' + ty + ',' + tz;
                var sx = Math.floor(p.getX()), sy = Math.floor(p.getY()), sz = Math.floor(p.getZ());
                var hasNearbyFluid = function (x, y, z) {
                  for (var fx = -1; fx <= 1; fx++) for (var fy = -1; fy <= 3; fy++) for (var fz = -1; fz <= 1; fz++) {
                    mp1.set(x + fx, y + fy, z + fz);
                    var fb = w.getBlockState(mp1).getBlock();
                    if (fb === B_LAVA || fb === B_WATER) return true;
                  }
                  return false;
                };
                var isDiggable = function (x, y, z) {
                  mp1.set(x, y, z);
                  var bs = w.getBlockState(mp1);
                  if (bs.getCollisionShape(w, mp1).isEmpty()) return 0; // 已是空气
                  if (XH12Natural.trailFloors[x + ',' + y + ',' + z]) return -1;
                  var blk = bs.getBlock();
                  if (blk === VanillaBlocks.BEDROCK || blk === VanillaBlocks.OBSIDIAN || bs.getDestroySpeed(w, mp1) < 0) return -1;
                  return 1;
                };
                // 3D A* 规划最短“可行走或可挖通”对称路径（dy in [-1..1]）
                var startK = bkey(sx, sy, sz);
                var gScore = {}, prev = {}, closed = {};
                gScore[startK] = 0;
                var h0 = Math.abs(sx - tx) + Math.abs(sy - ty) + Math.abs(sz - tz);
                var heap = [{f: h0, g: 0, pos: [sx, sy, sz]}];
                var best = {pos: [sx, sy, sz], h: h0};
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
                var found = null, limit = 0;
                while (heap.length && limit < 3500) {
                  var node = hpop(), cur = node.pos, ck = bkey(cur[0], cur[1], cur[2]);
                  if (closed[ck]) continue;
                  closed[ck] = true; limit++;
                  var ch = Math.abs(cur[0] - tx) + Math.abs(cur[1] - ty) + Math.abs(cur[2] - tz);
                  if (ch < best.h) best = {pos: cur, h: ch};
                  if (Math.abs(cur[0] - tx) <= 1 && Math.abs(cur[1] - ty) <= 1 && Math.abs(cur[2] - tz) <= 1) { found = cur; break; }
                  for (var d = 0; d < 4; d++) for (var dy = -1; dy <= 1; dy++) {
                    var nx = cur[0] + dirs4[d][0], ny = cur[1] + dy, nz = cur[2] + dirs4[d][1];
                    var nk = bkey(nx, ny, nz);
                    if (closed[nk] || ny < 4 || ny > 92 || nx < -920 || nx > -840 || nz < 180 || nz > 260) continue;
                    mp2.set(nx, ny - 1, nz);
                    if (!solid(mp2) || hasNearbyFluid(nx, ny, nz)) continue;
                    var d0 = isDiggable(nx, ny, nz), d1 = isDiggable(nx, ny + 1, nz);
                    if (d0 < 0 || d1 < 0) continue;
                    var dc = 0;
                    if (dy > 0) { var dt = isDiggable(cur[0], cur[1] + 2, cur[2]); if (dt < 0) continue; dc += dt; }
                    if (dy < 0) { var dd = isDiggable(nx, cur[1] + 1, nz); if (dd < 0) continue; dc += dd; }
                    var hitsAncFloor = false, anc = cur;
                    for (var ai = 0; ai < 12 && anc; ai++) {
                      var afy = anc[1] - 1;
                      if (nx === anc[0] && nz === anc[2] && (ny === afy || ny + 1 === afy || (dy < 0 && cur[1] + 1 === afy))) {
                        hitsAncFloor = true; break;
                      }
                      anc = prev[bkey(anc[0], anc[1], anc[2])];
                    }
                    if (hitsAncFloor) continue;
                    var stepCost = 1 + (d0 + d1 + dc) * 4 + (dy !== 0 ? 1 : 0);
                    var ng = node.g + stepCost;
                    if (gScore[nk] === undefined || ng < gScore[nk]) {
                      gScore[nk] = ng; prev[nk] = cur;
                      var hh = Math.abs(nx - tx) + Math.abs(ny - ty) + Math.abs(nz - tz);
                      hpush({f: ng + hh, g: ng, pos: [nx, ny, nz]});
                    }
                  }
                }
                var endPos = found || best.pos;
                var route = [], c = endPos;
                while (bkey(c[0], c[1], c[2]) !== startK) { route.push(c); c = prev[bkey(c[0], c[1], c[2])]; }
                route.reverse();

                var followPlanned = function () {
                  if (!route.length) { onArrived(); return; }
                  var nxt = route.shift();
                  var cx = Math.floor(p.getX()), cy = Math.floor(p.getY()), cz = Math.floor(p.getZ());
                  if (Math.abs(nxt[0] - cx) + Math.abs(nxt[2] - cz) !== 1 || Math.abs(nxt[1] - cy) > 1) {
                    walkOpenPath(cx, cy, cz, function () { digStairToward(tx, ty, tz, onArrived); }, caveBounds);
                    return;
                  }
                  var ndy = nxt[1] - cy;
                  var digs = [];
                  if (ndy > 0) digs.push([cx, cy + 2, cz]);
                  if (ndy < 0) digs.push([nxt[0], cy + 1, nxt[1] >= 0 ? nxt[2] : nxt[2]]);
                  digs.push([nxt[0], nxt[1] + 1, nxt[2]]);
                  digs.push([nxt[0], nxt[1], nxt[2]]);
                  var digRetries = 0;
                  var nextDig = function () {
                    if (!digs.length) {
                      var falling = w.getEntitiesOfClass(FallingBlockEntity, new AABB(nxt[0], nxt[1], nxt[2], nxt[0] + 1, nxt[1] + 6, nxt[2] + 1));
                      if ((falling && !falling.isEmpty()) ||
                          (ndy < 0 && !free(new Pos(nxt[0], cy + 1, nxt[2]))) ||
                          !free(new Pos(nxt[0], nxt[1] + 1, nxt[2])) ||
                          !free(new Pos(nxt[0], nxt[1], nxt[2]))) {
                        if (++digRetries > 12) throw Error('掘进卡死 target=' + nxt + ' from=' + [cx, cy, cz]);
                        if (ndy < 0 && !free(new Pos(nxt[0], cy + 1, nxt[2]))) digs.push([nxt[0], cy + 1, nxt[2]]);
                        if (!free(new Pos(nxt[0], nxt[1] + 1, nxt[2]))) digs.push([nxt[0], nxt[1] + 1, nxt[2]]);
                        if (!free(new Pos(nxt[0], nxt[1], nxt[2]))) digs.push([nxt[0], nxt[1], nxt[2]]);
                        later(5, nextDig);
                        return;
                      }
                      stepTo(nxt[0], nxt[1], nxt[2], followPlanned, true);
                      return;
                    }
                    var db = digs.shift();
                    digBlock(db[0], db[1], db[2], nextDig);
                  };
                  nextDig();
                };
                followPlanned();
              };

              var startSmelting = function () {
                XH12Natural.status = '回收初炉铁锭并续炼余铁';
                p.doCloseContainer();
                walkToBaseViaPathOrTrail(-879, 83, 192, function () {
                  openFurnace();
                  var out0 = Menus.slotItem(p, 2);
                  if (!out0.isEmpty()) Menus.click(p, 2, 0, Click.QUICK_MOVE);

                  var inLeft = Number(Menus.slotItem(p, 0).getCount());
                  var fuelLeft = Number(Menus.slotItem(p, 1).getCount());
                  var rawIronAvail = count(p, 'minecraft:raw_iron');
                  var rawGoldAvail = count(p, 'minecraft:raw_gold');
                  var coalAvail = count(p, 'minecraft:coal');
                  var ironToPut = Math.min(rawIronAvail, Math.max(0, 64 - inLeft));
                  var coalToPut = Math.max(0, Math.ceil((inLeft + ironToPut + Math.min(2, rawGoldAvail)) / 8) - fuelLeft);
                  if (ironToPut > 0) putFurnace('minecraft:raw_iron', ironToPut, 0);
                  if (coalToPut > 0) putFurnace('minecraft:coal', Math.min(coalToPut, coalAvail), 1);

                  var targetIngotTotal = count(p, 'minecraft:iron_ingot') + inLeft + ironToPut;
                  var goldToSmelt = Math.min(rawGoldAvail, Math.max(0, (fuelLeft + coalToPut) * 8 - inLeft - ironToPut));

                  var waitIron = function () {
                    var pollStart = Number(server.tickCount);
                    var check = function () {
                      var out = Menus.slotItem(p, 2);
                      if (!out.isEmpty() && String(out.id) === 'minecraft:iron_ingot') {
                        if (Menus.slotItem(p, 0).isEmpty() || count(p, 'minecraft:iron_ingot') + Number(out.getCount()) >= 20) {
                          Menus.click(p, 2, 0, Click.QUICK_MOVE);
                        }
                      }
                      if (Menus.slotItem(p, 0).isEmpty() && Menus.slotItem(p, 2).isEmpty()) {
                        if (goldToSmelt > 0) {
                          XH12Natural.status = '原生熔炼粗金';
                          putFurnace('minecraft:raw_gold', goldToSmelt, 0);
                          var checkG = function () {
                            var gout = Menus.slotItem(p, 2);
                            if (!gout.isEmpty() && String(gout.id) === 'minecraft:gold_ingot' && Menus.slotItem(p, 0).isEmpty()) {
                              Menus.click(p, 2, 0, Click.QUICK_MOVE);
                              p.doCloseContainer();
                              finishCrafting();
                              return;
                            }
                            if (Number(server.tickCount) - pollStart > 7500) throw Error('金矿熔炼超时');
                            later(40, checkG);
                          };
                          later(40, checkG);
                        } else {
                          p.doCloseContainer();
                          finishCrafting();
                        }
                        return;
                      }
                      if (Number(server.tickCount) - pollStart > 7500) throw Error('铁矿熔炼超时 ingot=' + count(p, 'minecraft:iron_ingot') + ' target=' + targetIngotTotal);
                      later(40, check);
                    };
                    later(40, check);
                  };
                  waitIron();
                }, caveBounds);
              };

              var finishCrafting = function () {
                XH12Natural.status = '从箱取回底料并合成安山合金';
                var cpos = XH12Natural.chestPos;
                walkOpenPath(cpos.stand[0], cpos.stand[1], cpos.stand[2], function () {
                  p.getInventory().selected = 6;
                  var oray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(cpos.box[0] + 0.5, cpos.box[1] + 0.4, cpos.box[2] + 0.5), ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
                  p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, oray);
                  if (Number(Menus.slotCount(p)) === 63) {
                    for (var s = 0; s < 27; s++) {
                      var item = Menus.slotItem(p, s);
                      if (item.isEmpty()) continue;
                      var iid = String(item.id);
                      if (iid === 'minecraft:copper_ingot' || iid === 'create:andesite_alloy' || iid === 'create:shaft' || iid === 'create:cogwheel' || iid === 'minecraft:bucket') {
                        Menus.click(p, s, 0, Click.QUICK_MOVE);
                      }
                    }
                    p.doCloseContainer();
                  }
                  walkOpenPath(-879, 83, 191, function () {
                    openTable();
                    var makeNuggets = function (times) {
                      for (var t = 0; t < times; t++) {
                        if (count(p, 'minecraft:iron_ingot') <= 16) break;
                        putOne('minecraft:iron_ingot', 1);
                        takeResult('minecraft:iron_nugget');
                      }
                    };
                    while (count(p, 'create:andesite_alloy') < 10 && count(p, 'minecraft:andesite') >= 2) {
                      if (count(p, 'minecraft:iron_nugget') < 2) {
                        if (count(p, 'minecraft:iron_ingot') <= 16) break;
                        makeNuggets(1);
                      }
                      putOne('minecraft:andesite', 1);
                      putOne('minecraft:iron_nugget', 2);
                      putOne('minecraft:iron_nugget', 4);
                      putOne('minecraft:andesite', 5);
                      takeResult('create:andesite_alloy');
                    }
                    if (!LDCraftDiscovery.done(p, 'create:large_cogwheel') && count(p, 'create:shaft') >= 1 && count(p, 'minecraft:birch_planks') >= 2) {
                      putOne('create:shaft', 1);
                      putOne('minecraft:birch_planks', 2);
                      putOne('minecraft:birch_planks', 4);
                      takeResult('create:large_cogwheel');
                    }
                    p.doCloseContainer();
                    later(5, function () {
                      XH12Natural.status = '阶段A-2b完成';
                      XH12Natural.done = true;
                      XH12Natural.signal('completed');
                    });
                  }, caveBounds);
                }, caveBounds);
              };

              var extraStage = 0;
              var rescanLower = function () {
                XH12Natural.status = '扫描下层洞穴矿脉';
                var lx = Math.floor(p.getX()), ly = Math.floor(p.getY()), lz = Math.floor(p.getZ());
                q = [[lx, ly, lz]]; vis = {}; vis[bkey(lx, ly, lz)] = true; qi = 0;
                seenOre = {};
                tasksByType = {andesite: [], iron: [], coal: [], lapis: [], gold: []};
                buriedByType = {andesite: [], iron: [], coal: [], lapis: [], gold: []};
                scanBounds = {minX: -930, maxX: -855, minY: -5, maxY: 45, minZ: 180, maxZ: 265, maxNodes: 5000};
                later(1, scanStep);
              };
              XH12Natural.status = '地下洞穴采矿中';
              var mineNext = function () {
                if (allMaterialsReady() || freeSlots(p) < 2 || Date.now() - XH12Natural.started > 260000) {
                  XH12Natural.status = allMaterialsReady() ? '底料齐备返回熔炼' : '采矿达到上限返回熔炼';
                  startSmelting();
                  return;
                }
                while (extraQueue.length) {
                  var eb = extraQueue.shift();
                  if (eb[0] === Math.floor(p.getX()) && eb[2] === Math.floor(p.getZ()) && eb[1] < Math.floor(p.getY())) continue;
                  var ebid = String(w.getBlock(eb[0], eb[1], eb[2]).id);
                  var et = wantType(ebid);
                  if (!et || !needsMore(et) || nearFluid(eb[0], eb[1], eb[2])) continue;
                  var eh = canHitBlock(eb[0], eb[1], eb[2]);
                  if (!eh) continue;
                  var ed = Math.hypot(eb[0] + 0.5 - p.getX(), eb[1] + 0.5 - p.getEyeY(), eb[2] + 0.5 - p.getZ());
                  if (ed > 4.4) continue;
                  digBlock(eb[0], eb[1], eb[2], function () {
                    [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].forEach(d => extraQueue.push([eb[0] + d[0], eb[1] + d[1], eb[2] + d[2]]));
                    collectNear(Math.floor(p.getX()), Math.floor(p.getY()), Math.floor(p.getZ()), mineNext);
                  });
                  return;
                }
                var picked = null;
                for (var oi = 0; oi < order.length; oi++) {
                  var tp = order[oi];
                  if (!needsMore(tp)) continue;
                  while (tasksByType[tp].length) {
                    var cand = tasksByType[tp].shift();
                    if (wantType(String(w.getBlock(cand.bx, cand.by, cand.bz).id)) === tp) { picked = cand; break; }
                  }
                  if (picked) break;
                }
                if (!picked) {
                  // 若仅隔 1 块掩体石头有矿，先挖开掩体再采
                  var bPicked = null;
                  for (var bi = 0; bi < order.length; bi++) {
                    var btp = order[bi];
                    if (!needsMore(btp)) continue;
                    while (buriedByType[btp].length) {
                      var bc = buriedByType[btp].shift();
                      if (wantType(String(w.getBlock(bc.bx, bc.by, bc.bz).id)) === btp) { bPicked = bc; break; }
                    }
                    if (bPicked) break;
                  }
                  if (bPicked) {
                    walkOpenPath(bPicked.sp[0], bPicked.sp[1], bPicked.sp[2], function () {
                      if (!canHitBlock(bPicked.cover[0], bPicked.cover[1], bPicked.cover[2])) { mineNext(); return; }
                      digBlock(bPicked.cover[0], bPicked.cover[1], bPicked.cover[2], function () {
                        if (!canHitBlock(bPicked.bx, bPicked.by, bPicked.bz)) { mineNext(); return; }
                        digBlock(bPicked.bx, bPicked.by, bPicked.bz, function () {
                          [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].forEach(d => extraQueue.push([bPicked.bx + d[0], bPicked.by + d[1], bPicked.bz + d[2]]));
                          collectNear(Math.floor(p.getX()), Math.floor(p.getY()), Math.floor(p.getZ()), mineNext);
                        });
                      });
                    }, caveBounds);
                    return;
                  }
                  if (phaseTag === 'upper' && (needsMore('andesite') || needsMore('iron'))) {
                    phaseTag = 'lower';
                    XH12Natural.status = '前往深处并开挖下层矿道';
                    walkOpenPath(bestDeep.pos[0], bestDeep.pos[1], bestDeep.pos[2], function () {
                      digStairToward(-875, 30, 236, rescanLower);
                    }, caveBounds);
                    return;
                  }
                  if (phaseTag === 'lower' && extraStage === 0 && needsMore('iron')) {
                    extraStage = 1;
                    digStairToward(-883, 12, 240, rescanLower);
                    return;
                  }
                  if (phaseTag === 'lower' && extraStage === 1 && needsMore('iron')) {
                    extraStage = 2;
                    digStairToward(-885, 30, 235, rescanLower);
                    return;
                  }
                  XH12Natural.status = '采矿完成返回熔炉';
                  startSmelting();
                  return;
                }
                walkOpenPath(picked.sp[0], picked.sp[1], picked.sp[2], function () {
                  var hitNow = canHitBlock(picked.bx, picked.by, picked.bz);
                  if (!hitNow) { mineNext(); return; }
                  digBlock(picked.bx, picked.by, picked.bz, function () {
                    [[1,0,0],[-1,0,0],[0,1,0],[0,-1,0],[0,0,1],[0,0,-1]].forEach(d => extraQueue.push([picked.bx + d[0], picked.by + d[1], picked.bz + d[2]]));
                    collectNear(Math.floor(p.getX()), Math.floor(p.getY()), Math.floor(p.getZ()), mineNext);
                  });
                }, caveBounds);
              };
              later(1, scanStep);
            });
          };

          var setupChestAndStash = function (c) {
            // c = {stand: [sx,sy,sz], box: [bx,by,bz]}
            XH12Natural.chestPos = c;
            notes['储物箱位置'] = c;
            walkOpenPath(c.stand[0], c.stand[1], c.stand[2], function () {
              var b = c.box;
              if (String(w.getBlock(b[0], b[1], b[2]).id) !== 'minecraft:chest') {
                if (!ensureHotbar('minecraft:chest', 0, 7)) throw Error('背包找不到刚合成的箱子');
                var tray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(b[0] + 0.5, b[1] - 0.01, b[2] + 0.5), ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
                if (tray.getType() !== HitResult.BLOCK || !tray.getBlockPos().equals(new Pos(b[0], b[1] - 1, b[2]))) throw Error('放箱子底面视线受阻 hit=' + String(tray.getBlockPos()));
                p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, tray);
              }
              if (String(w.getBlock(b[0], b[1], b[2]).id) !== 'minecraft:chest') throw Error('未能放置箱子在 ' + JSON.stringify(b));
              ensureHotbar('minecraft:stone_pickaxe', 0, 6);
              var oray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(b[0] + 0.5, b[1] + 0.4, b[2] + 0.5), ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
              p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, oray);
              if (Number(Menus.slotCount(p)) !== 63) throw Error('未打开箱子菜单');
              var stashIds = [
                'tide:fishing_journal', 'touhou_little_maid:smart_slab_init', 'patchouli:guide_book',
                'supplementaries:fire_pit', 'minecraft:white_bed', 'ars_nouveau:worn_notebook',
                'minecraft:copper_ingot', 'minecraft:raw_copper', 'create:andesite_alloy', 'create:cogwheel',
                'create:shaft', 'minecraft:bucket', 'minecraft:wooden_pickaxe', 'minecraft:birch_log',
                'minecraft:smooth_basalt', 'minecraft:flint', 'minecraft:dirt', 'minecraft:gravel', 'farmersdelight:cabbage_seeds'
              ];
              var chestSlot = i => i < 9 ? 54 + i : 18 + i;
              stashIds.forEach(function (sid) {
                while (true) {
                  var idx = findItem(p, sid);
                  if (idx < 0) break;
                  var beforeN = count(p, sid);
                  Menus.click(p, chestSlot(idx), 0, Click.QUICK_MOVE);
                  if (count(p, sid) >= beforeN) break;
                }
              });
              var cobbles = [];
              for (var si = 0; si < 36; si++) {
                var st = p.getInventory().getItem(si);
                if (!st.isEmpty() && String(st.id) === 'minecraft:cobblestone') cobbles.push(si);
              }
              for (var k = 1; k < cobbles.length; k++) Menus.click(p, chestSlot(cobbles[k]), 0, Click.QUICK_MOVE);
              p.doCloseContainer();
              afterStash();
            });
          };

          var chestCandidates = [
            {stand: [-879, 83, 190], box: [-878, 83, 190]},
            {stand: [-879, 83, 192], box: [-879, 83, 193]},
            {stand: [-879, 83, 191], box: [-880, 83, 191]}
          ];
          var existingChest = null;
          for (var eci = 0; eci < chestCandidates.length; eci++) {
            var eb = chestCandidates[eci].box;
            if (String(w.getBlock(eb[0], eb[1], eb[2]).id) === 'minecraft:chest') { existingChest = chestCandidates[eci]; break; }
          }
          if (existingChest && count(p, 'minecraft:stone_sword') >= 1 && freeSlots(p) >= 6) {
            XH12Natural.chestPos = existingChest;
            notes['储物箱位置'] = existingChest;
            afterStash();
          } else {
          walkOpenPath(-879, 83, 192, function () {
            openFurnace();
            putFurnace('minecraft:raw_iron', 9, 0);
            putFurnace('minecraft:coal', 1, 1);
            p.doCloseContainer();
            walkOpenPath(-879, 83, 191, function () {
              openTable();
              var chestSlots = [1, 2, 3, 4, 6, 7, 8, 9];
              for (var ci = 0; ci < chestSlots.length; ci++) putOne('minecraft:birch_planks', chestSlots[ci]);
              takeResult('minecraft:chest');
              p.doCloseContainer();
              var candidates = chestCandidates;
              var pickedSpot = null, digSpot = null;
              for (var i = 0; i < candidates.length; i++) {
                var c = candidates[i], b = c.box;
                if (!solid(new Pos(b[0], b[1] - 1, b[2]))) continue;
                var bid = String(w.getBlock(b[0], b[1], b[2]).id);
                var abv = String(w.getBlock(b[0], b[1] + 1, b[2]).id);
                if ((bid === 'minecraft:air' || bid === 'minecraft:cave_air') && (abv === 'minecraft:air' || abv === 'minecraft:cave_air')) {
                  pickedSpot = c; break;
                }
                if (!digSpot) digSpot = c;
              }
              if (pickedSpot) {
                setupChestAndStash(pickedSpot);
              } else if (digSpot) {
                walkOpenPath(digSpot.stand[0], digSpot.stand[1], digSpot.stand[2], function () {
                  var b = digSpot.box;
                  digBlock(b[0], b[1] + 1, b[2], function () {
                    digBlock(b[0], b[1], b[2], function () {
                      setupChestAndStash(digSpot);
                    });
                  });
                });
              } else {
                throw Error('基地附近无可放箱子的实心位置');
              }
            });
          });
          }
        } else if (phase === 'checkpoint') {
          notes['status'] = XH12Natural.status;
          notes['done'] = !!XH12Natural.done;
          notes['player'] = snapshot(XH12Natural.p);
          checks['自然推进健康'] = !XH12Natural.error && XH12Natural.conn.isConnected() && XH12Natural.heartbeat.active;
        } else if (phase === 'finish') {
          XH12Natural.active = false;
          XH12Natural.heartbeat.active = false;
          var p = XH12Natural.p;
          notes['player'] = snapshot(p);
          notes['洞穴扫描'] = XH12Natural.diagNotes;
          checks['阶段A-2b完整收口'] = !!XH12Natural.done && !XH12Natural.error;
          checks['晋升铁与铜及安山合金底料达标'] = count(p, 'minecraft:iron_ingot') >= 16 && count(p, 'minecraft:copper_ingot') >= 16 && count(p, 'create:andesite_alloy') >= 8;
          notes['清理'] = cleanup();
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12Natural.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));