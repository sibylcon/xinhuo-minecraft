// PHASES: setup,wait:1,client,wait:1,resume,wait:1,eat,wait:4,travel,wait:900,checkpoint,wait:60,craft,wait:45,imbue,wait:320,finish
// STATUS_PROTOCOL: 1
// XH12 B-8：同 UUID 主档从基地真实下矿，取 2 粗金与 ≥4 青金石，回基地熔金、
// 手工合成奥术木板与灌注室，逐颗取得 4 魔源宝石。不传送、不给物、不补级、不生成目标。
var XH12B8 = {sequence: 0};

// 前 21 点是 B-7 已真实走过的基地→地表段；其余为离线逐格核出的两格高下行梯级与
// 绕开梯级承重面的 U 形平巷。每步在真实挖掘前预检双向全部移动帧的实体净空。
XH12B8.route = [[-879,83,191],[-879,83,190],[-880,84,190],[-881,85,190],[-882,86,190],[-883,87,190],
  [-884,88,190],[-884,89,191],[-883,90,191],[-882,91,191],[-881,92,191],[-880,93,191],
  [-880,94,190],[-881,95,190],[-882,96,190],[-883,97,190],[-883,98,191],[-882,99,191],
  [-881,100,191],[-880,101,191],[-879,102,191],[-879,101,192],[-879,100,193],[-879,99,194],
  [-879,98,195],[-879,97,196],[-879,96,197],[-879,95,198],[-879,94,199],[-879,93,200],
  [-879,92,201],[-879,91,202],[-879,90,203],[-879,89,204],[-879,88,205],[-879,87,206],
  [-879,86,207],[-879,85,208],[-879,84,209],[-879,83,210],[-879,82,211],[-880,81,211],
  [-881,80,211],[-882,79,211],[-883,78,211],[-884,77,211],[-885,76,211],[-886,75,211],
  [-887,74,211],[-888,73,211],[-889,72,211],[-890,71,211],[-891,70,211],[-892,69,211],
  [-893,68,211],[-894,67,211],[-895,66,211],[-896,65,211],[-897,64,211],[-898,63,211],
  [-899,62,211],[-900,61,211],[-901,60,211],[-902,59,211],[-903,58,211],[-904,57,211],
  [-905,56,211],[-906,55,211],[-907,54,211],[-907,53,212],[-907,52,213],[-907,51,214],
  [-907,50,215],[-907,49,216],[-907,48,217],[-907,47,218],[-907,46,219],[-907,45,220],
  [-907,44,221],[-907,43,222],[-907,42,223],[-907,41,224],[-907,40,225],[-907,39,226],
  [-907,38,227],[-907,37,228],[-907,36,229],[-907,35,230],[-907,34,231],[-907,33,232],
  [-907,32,233],[-907,31,234],[-907,30,235],[-907,29,236],[-907,28,237],[-907,27,238],
  [-907,26,239],[-907,25,240],[-907,24,241],[-907,23,242],[-907,22,243],[-907,21,244],
  [-906,20,244],[-905,19,244],[-904,18,244],[-903,17,244],[-902,16,244],[-901,15,244],
  [-900,14,244],[-899,13,244],[-898,12,244],[-897,11,244],[-896,10,244],[-895,9,244],
  [-894,8,244],[-893,7,244],[-892,6,244],[-892,6,245],[-893,6,245],[-894,6,245],
  [-895,6,245],[-895,6,246],[-895,6,247],[-895,6,248],[-895,6,249],[-895,6,250],
  [-895,6,251],[-895,6,252],[-895,6,253],[-896,6,253],[-896,6,254],[-897,6,254],
  [-897,6,255],[-898,6,255],[-898,6,256],[-898,6,257],[-899,6,257],[-900,6,257],
  [-901,6,257],[-902,6,257],[-903,6,257],[-904,6,257],[-905,6,257],[-906,6,257],
  [-906,6,256],[-906,6,255],[-906,6,254],[-906,6,253],[-906,6,252],[-906,6,251],
  [-906,6,250],[-906,6,249],[-906,6,248],[-906,6,247],[-906,6,246],[-906,6,245],
  [-906,6,244]];

XH12B8.floorKeys = {};
XH12B8.highKeys = {};
XH12B8.route.forEach(function (cell, i) {
  XH12B8.floorKeys[cell[0] + ',' + (Math.ceil(cell[1]) - 1) + ',' + cell[2]] = true;
});

// 与 stepTo 共用同一帧公式；离线验证直接执行本段，避免近似公式漏掉头顶净空。
XH12B8.moveFrames = function (s, q) {
  var dx = q[0] - s[0], dy = q[1] - s[1], dz = q[2] - s[2];
  var duration = dy > 0.1 ? 14 : dy < -0.1 ? 10 : 6, frames = [];
  for (var frame = 1; frame <= duration; frame++) {
    var x, y, z, onG;
    if (dy > 0.1) {
      var f = Math.min(Math.max((frame - 2) / 6, 0), 1);
      x = s[0] + dx * f; z = s[2] + dz * f;
      var v = 0.42, rise = 0;
      for (var t = 0; t < frame; t++) { rise += v; v = (v - 0.08) * 0.98; }
      y = s[1] + rise;
      if (frame >= 8 && y < q[1]) y = q[1];
      if (frame === duration) y = q[1];
      onG = frame >= 9 && Math.abs(y - q[1]) < 0.01;
    } else if (dy < -0.1) {
      if (frame <= 6) {
        var f1 = frame / 6;
        x = s[0] + dx * f1; z = s[2] + dz * f1; y = s[1]; onG = frame <= 4;
      } else {
        var f2 = (frame - 6) / (duration - 6);
        x = q[0]; z = q[2]; y = s[1] + dy * f2; onG = frame === duration;
      }
    } else {
      var f0 = Math.min(frame / duration, 1);
      x = s[0] + dx * f0; z = s[2] + dz * f0; y = s[1]; onG = true;
    }
    frames.push([x, y, z, onG]);
  }
  return frames;
};
XH12B8.clearanceCells = function (s, q) {
  var keys = {}, cells = [], previous = s;
  // 略大于 0.6 x 1.8 的实体；还覆盖相邻帧间的扫掠体，不能只检查落点。
  XH12B8.moveFrames(s, q).forEach(function (frame) {
    var minX = Math.min(previous[0], frame[0]) - 0.30000002;
    var maxX = Math.max(previous[0], frame[0]) + 0.30000002;
    var minY = Math.min(previous[1], frame[1]);
    var maxY = Math.max(previous[1], frame[1]) + 1.80000002;
    var minZ = Math.min(previous[2], frame[2]) - 0.30000002;
    var maxZ = Math.max(previous[2], frame[2]) + 0.30000002;
    for (var x = Math.floor(minX); x < Math.ceil(maxX); x++)
      for (var y = Math.floor(minY); y < Math.ceil(maxY); y++)
        for (var z = Math.floor(minZ); z < Math.ceil(maxZ); z++) {
          var key = x + ',' + y + ',' + z;
          if (!keys[key]) { keys[key] = true; cells.push([x, y, z]); }
        }
    previous = frame;
  });
  return cells;
};
XH12B8.stepClearance = function (a, b) {
  var s = [a[0] + 0.5, a[1], a[2] + 0.5], q = [b[0] + 0.5, b[1], b[2] + 0.5];
  var keys = {}, cells = [];
  XH12B8.clearanceCells(s, q).concat(XH12B8.clearanceCells(q, s)).forEach(function (cell) {
    var key = cell.join(',');
    if (!keys[key]) { keys[key] = true; cells.push(cell); }
  });
  return cells;
};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Action = Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var ClipContext = Java.loadClass('net.minecraft.world.level.ClipContext');
      var HitResult = Java.loadClass('net.minecraft.world.phys.HitResult$Type');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
      var Monster = Java.loadClass('net.minecraft.world.entity.monster.Monster');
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
            var maxDamage = Number(v.getMaxDamage());
            if (minDurabilityLeft && maxDamage > 0 && maxDamage - Number(v.getDamageValue()) < minDurabilityLeft) continue;
            return i;
          }
        }
        return -1;
      }
      function findEmptySlot(p) {
        for (var i = 0; i < 36; i++) if (p.getInventory().getItem(i).isEmpty()) return i;
        return -1;
      }
      function inventory(p) {
        var out = [];
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty()) out.push([i, String(v.id), Number(v.getCount()), Number(v.getDamageValue())]);
        }
        return out;
      }
      function snapshot(p) {
        return {
          uuid: String(p.uuid), dim: String(p.serverLevel().dimension),
          pos: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
          health: Number(p.getHealth()), max_health: Number(p.getMaxHealth()),
          food: Number(p.getFoodData().getFoodLevel()),
          level: Number(LDLevel.level(p)), xp: Number(LDLevel.xp(p)),
          stage: Number(LDLevel.stage(p)), balance: Number(LDShop.balance(LDShop.snapshot(p))),
          raw_gold: count(p, 'minecraft:raw_gold'),
          gold_ingot: count(p, 'minecraft:gold_ingot'),
          lapis: count(p, 'minecraft:lapis_lazuli'),
          source_gem: count(p, 'ars_nouveau:source_gem'),
          archwood_log: count(p, 'ars_nouveau:green_archwood_log'),
          archwood_planks: count(p, 'ars_nouveau:archwood_planks'),
          chamber: count(p, 'ars_nouveau:imbuement_chamber'),
          cobblestone: count(p, 'minecraft:cobblestone'),
          inventory: inventory(p)
        };
      }
      function chestSnapshot(w) {
        var be = w.getBlockEntity(new Pos(-878, 83, 190));
        if (!be) return null;
        var out = [];
        for (var i = 0; i < be.getContainerSize(); i++) {
          var v = be.getItem(i);
          if (!v.isEmpty()) out.push([i, String(v.id), Number(v.getCount())]);
        }
        return out;
      }
      var releaseForced = function () {
        if (!XH12B8.forced) return [];
        var errors = [];
        XH12B8.forced.forEach(function (row) {
          try { row[0].setChunkForced(Number(row[1]), Number(row[2]), false); }
          catch (err) { errors.push(String(err)); }
        });
        XH12B8.forced = [];
        return errors;
      };
      function cleanup() {
        var p = XH12B8.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { errors = errors.concat(releaseForced()); } catch (err) { errors.push(String(err)); }
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); }
        catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }
      XH12B8.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12B8.sequence, state: state,
          failure: XH12B8.firstFailure || null
        });
      };
      if (!XH12B8.firstFailure) XH12B8.signal(XH12B8.done ? 'completed' : 'running');
      XH12B8.fail = function (err) {
        if (XH12B8.firstFailure) return;
        XH12B8.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12B8.error = String(err);
        XH12B8.active = false;
        if (XH12B8.hb) XH12B8.hb.active = false;
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12B8.firstFailure,
          status: XH12B8.status, progress: XH12B8.progress || null, notes: notes,
          recent: (XH12B8.trail || []).slice(-50), digs: (XH12B8.digs || []).slice(-60)};
        try { if (XH12B8.p) f.player = snapshot(XH12B8.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12B8.signal('failed');
      };
      var later = function (t, fn) {
        server.scheduleInTicks(t, function () {
          try { if (!XH12B8.firstFailure) fn(); }
          catch (err) { XH12B8.fail(err); }
        });
      };
      var free = function (pos) {
        var w = XH12B8.p.serverLevel();
        return w.hasChunkAt(pos) && w.getBlockState(pos).getCollisionShape(w, pos).isEmpty() &&
          w.getBlockState(pos).getFluidState().isEmpty();
      };
      var solid = function (pos) {
        var w = XH12B8.p.serverLevel();
        return w.hasChunkAt(pos) && w.getBlockState(pos).getCollisionShape(w, pos).isEmpty() === false;
      };
      var lookAt = function (p, tx, ty, tz) {
        var eye = p.getEyePosition(), dx = tx - eye.x(), dy = ty - eye.y(), dz = tz - eye.z();
        var hd = Math.sqrt(dx * dx + dz * dz);
        p.yRot = Math.atan2(-dx, dz) * 180 / Math.PI;
        p.xRot = -Math.atan2(dy, hd) * 180 / Math.PI;
      };
      var aimOffsets = [[0.5,0.5,0.5],[0.5,0.82,0.5],[0.5,0.94,0.5],[0.5,0.18,0.5],
        [0.18,0.5,0.5],[0.82,0.5,0.5],[0.5,0.5,0.18],[0.5,0.5,0.82],
        [0.5,0.94,0.88],[0.5,0.94,0.12],[0.88,0.94,0.5],[0.12,0.94,0.5]];
      var findHit = function (p, w, bx, by, bz) {
        var pos = new Pos(bx, by, bz), eye = p.getEyePosition();
        for (var i = 0; i < aimOffsets.length; i++) {
          var o = aimOffsets[i], target = new Vec3(bx + o[0], by + o[1], bz + o[2]);
          var hit = w.clip(new ClipContext(eye, target, ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
          if (hit.getType() === HitResult.BLOCK && hit.getBlockPos().equals(pos)) return {hit: hit, point: target};
        }
        return null;
      };
      var blockState = function (w, cell) {
        var feetY = Math.ceil(cell[1]);
        var supportY = feetY - 1;
        var support = new Pos(cell[0], supportY, cell[2]);
        var feet = new Pos(cell[0], feetY, cell[2]);
        var head = new Pos(cell[0], feetY + 1, cell[2]);
        var high = new Pos(cell[0], feetY + 2, cell[2]);
        var supportState = w.getBlockState(support);
        var feetState = w.getBlockState(feet);
        var headState = w.getBlockState(head);
        var highState = w.getBlockState(high);
        var supportShape = supportState.getCollisionShape(w, support);
        var supportTop = supportShape.isEmpty() ? null : supportY + Number(supportShape.bounds().maxY);
        return {
          support: String(supportState), support_top: supportTop, expected_feet_y: cell[1],
          feet: String(feetState), head: String(headState), high: String(highState),
          supported: supportTop !== null && Math.abs(supportTop - cell[1]) <= 0.001,
          feetFree: feetState.getCollisionShape(w, feet).isEmpty(),
          headFree: headState.getCollisionShape(w, head).isEmpty(),
          highFree: highState.getCollisionShape(w, high).isEmpty(),
          dry: feetState.getFluidState().isEmpty() && headState.getFluidState().isEmpty() &&
            highState.getFluidState().isEmpty()
        };
      };
      var ensureHotbar = function (p, id, minDurabilityLeft, targetSlot) {
        var idx = findItem(p, id, minDurabilityLeft);
        if (idx < 0) return false;
        if (idx < 9) { p.getInventory().selected = idx; return true; }
        p.doCloseContainer();
        p.initInventoryMenu();
        Menus.click(p, idx, 0, Click.PICKUP);
        Menus.click(p, 36 + targetSlot, 0, Click.PICKUP);
        Menus.click(p, idx, 0, Click.PICKUP);
        p.doCloseContainer();
        p.getInventory().selected = targetSlot;
        return true;
      };
      var selectToolFor = function (bid) {
        if (bid.indexOf('gold_ore') >= 0 || bid.indexOf('redstone_ore') >= 0 ||
            bid.indexOf('diamond_ore') >= 0 || bid.indexOf('emerald_ore') >= 0 ||
            bid.indexOf('iron_ore') >= 0) {
          if (ensureHotbar(XH12B8.p, 'minecraft:iron_pickaxe', 2, 5)) return 26;
          throw Error('采集 ' + bid + ' 缺少可用铁镐');
        }
        if (bid.indexOf('stone') >= 0 || bid.indexOf('deepslate') >= 0 || bid.indexOf('ore') >= 0 ||
            bid === 'minecraft:andesite' || bid === 'minecraft:diorite' || bid === 'minecraft:granite' ||
            bid === 'minecraft:tuff' || bid === 'minecraft:calcite') {
          var ticks = bid.indexOf('deepslate') >= 0
            ? (bid.indexOf('ore') >= 0 ? 36 : 26)
            : (bid.indexOf('ore') >= 0 ? 25 : 16);
          if (ensureHotbar(XH12B8.p, 'minecraft:stone_pickaxe', 2, 6)) return ticks;
          if (ensureHotbar(XH12B8.p, 'minecraft:iron_pickaxe', 2, 5)) return ticks;
          throw Error('所有石镐耐久耗尽');
        }
        if (ensureHotbar(XH12B8.p, 'minecraft:stone_shovel', 2, 8)) return 10;
        if (ensureHotbar(XH12B8.p, 'minecraft:stone_pickaxe', 2, 6)) return 16;
        throw Error('缺少可挖 ' + bid + ' 的工具');
      };
      var dropJunkIfCrowded = function (p) {
        var empty = 0;
        for (var s = 0; s < 36; s++) if (p.getInventory().getItem(s).isEmpty()) empty++;
        if (empty > 3) return;
        var dropIds = {
          'minecraft:cobbled_deepslate': true, 'minecraft:dirt': true, 'minecraft:gravel': true,
          'minecraft:lilac': true, 'minecraft:mossy_cobblestone': true, 'minecraft:wheat_seeds': true,
          'minecraft:raw_copper': true
        };
        var cobbleSeen = 0;
        var toThrow = [];
        for (var i = 9; i < 36; i++) {
          var st = p.getInventory().getItem(i);
          if (st.isEmpty()) continue;
          var id = String(st.id);
          if (id === 'minecraft:cobblestone') {
            cobbleSeen++;
            if (cobbleSeen > 1) toThrow.push(i);
          } else if (dropIds[id]) {
            toThrow.push(i);
          }
        }
        if (!toThrow.length) return;
        p.doCloseContainer();
        p.initInventoryMenu();
        toThrow.forEach(function (slot) { Menus.click(p, slot, 1, Click.THROW); });
        p.doCloseContainer();
      };
      var defendNearby = function (done, swings) {
        var p = XH12B8.p, w = p.serverLevel(), used = swings || 0;
        if (!p.isAlive() || p.isDeadOrDying()) throw Error('玩家在地下死亡');
        if (used >= 40) { done(); return; }
        var target = null, bestD = 99;
        w.getEntitiesOfClass(Monster, p.getBoundingBox().inflate(4.0)).forEach(function (m) {
          if (!m.isAlive() || m.isRemoved() || !p.hasLineOfSight(m)) return;
          var d = Number(p.distanceTo(m));
          if (d <= 3.8 && d < bestD) { bestD = d; target = m; }
        });
        if (!target) { done(); return; }
        if (!ensureHotbar(p, 'minecraft:stone_sword', 2, 1)) throw Error('缺少可用石剑自卫');
        p.getInventory().selected = 1;
        if (Number(p.getAttackStrengthScale(0.5)) >= 0.9) {
          lookAt(p, Number(target.getX()), Number(target.getEyeY()), Number(target.getZ()));
          p.attack(target);
          later(2, function () { defendNearby(done, used + 1); });
          return;
        }
        later(2, function () { defendNearby(done, used); });
      };
      var eatIfHungry = function (done) {
        var p = XH12B8.p;
        if (!p.isAlive() || p.isDeadOrDying()) throw Error('玩家在地下死亡');
        var food = Number(p.getFoodData().getFoodLevel());
        var need = food < 18 || (food < 20 && Number(p.getHealth()) < Number(p.getMaxHealth()) - 1.0);
        if (!need || count(p, 'minecraft:bread') <= 0) { done(); return; }
        if (!ensureHotbar(p, 'minecraft:bread', 1, 7)) { done(); return; }
        p.getInventory().selected = 7;
        p.gameMode.useItem(p, p.serverLevel(), p.getMainHandItem(), Hand.MAIN_HAND);
        var started = Number(server.tickCount);
        var waitEat = function () {
          if (!p.isAlive()) throw Error('玩家进食期间死亡');
          if (!p.isUsingItem() || Number(server.tickCount) - started >= 45) { done(); return; }
          later(5, waitEat);
        };
        later(10, waitEat);
      };
      var placeTorchAt = function (cell) {
        var p = XH12B8.p, w = p.serverLevel();
        if (count(p, 'minecraft:torch') <= 10) return;
        if (cell[0] === -879 && cell[1] === 83 && (cell[2] === 191 || cell[2] === 192)) return;
        var pos = new Pos(cell[0], cell[1], cell[2]);
        var bid = String(w.getBlock(cell[0], cell[1], cell[2]).id);
        if (bid !== 'minecraft:air' && bid !== 'minecraft:cave_air') return;
        if (Number(w.getMaxLocalRawBrightness(pos)) >= 8) return;
        if (!solid(new Pos(cell[0], cell[1] - 1, cell[2]))) return;
        if (!ensureHotbar(p, 'minecraft:torch', 1, 2)) return;
        p.getInventory().selected = 2;
        lookAt(p, cell[0] + 0.5, cell[1], cell[2] + 0.5);
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND,
          new Hit(new Vec3(cell[0] + 0.5, cell[1], cell[2] + 0.5), Dir.UP,
            new Pos(cell[0], cell[1] - 1, cell[2]), false));
      };
      var digBlock = function (bx, by, bz, done, depth) {
        var p = XH12B8.p, w = p.serverLevel();
        if (!p.isAlive() || p.isDeadOrDying()) throw Error('玩家在地下死亡');
        var key = bx + ',' + by + ',' + bz;
        if (XH12B8.floorKeys[key]) { done(); return; }
        var pos = new Pos(bx, by, bz), bid = String(w.getBlock(bx, by, bz).id);
        if (bid === 'minecraft:air' || bid === 'minecraft:cave_air') { done(); return; }
        if (bid === 'minecraft:water' || bid === 'minecraft:lava') throw Error('前方出现流体 ' + bid + ' ' + key);
        var waitTicks = selectToolFor(bid);
        var hitInfo = findHit(p, w, bx, by, bz);
        if (!hitInfo) {
          lookAt(p, bx + 0.5, by + 0.5, bz + 0.5);
          var d0 = depth || 0;
          var bh = d0 < 8 ? w.clip(new ClipContext(p.getEyePosition(), new Vec3(bx + 0.5, by + 0.5, bz + 0.5),
            ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p)) : null;
          if (bh && bh.getType() === HitResult.BLOCK) {
            var hp = bh.getBlockPos(), hkey = hp.x + ',' + hp.y + ',' + hp.z;
            if (!XH12B8.floorKeys[hkey] &&
                Math.hypot(hp.x + 0.5 - p.getX(), hp.y + 0.5 - p.getEyeY(), hp.z + 0.5 - p.getZ()) <= 4.5) {
              digBlock(hp.x, hp.y, hp.z, function () { digBlock(bx, by, bz, done, d0 + 1); }, d0 + 1);
              return;
            }
          }
          throw Error('视线被挡 target=' + key + ' from=' + [Math.floor(p.getX()), Math.floor(p.getY()), Math.floor(p.getZ())]);
        }
        lookAt(p, hitInfo.point.x, hitInfo.point.y, hitInfo.point.z);
        var face = hitInfo.hit.getDirection(), tries = 0;
        var attempt = function () {
          tries++;
          p.gameMode.handleBlockBreakAction(pos, Action.START_DESTROY_BLOCK, face, w.getMaxBuildHeight(), XH12B8.sequence++);
          later(waitTicks, function () {
            p.gameMode.handleBlockBreakAction(pos, Action.STOP_DESTROY_BLOCK, face, w.getMaxBuildHeight(), XH12B8.sequence++);
            var after = String(w.getBlock(bx, by, bz).id);
            if (after !== 'minecraft:air' && after !== 'minecraft:cave_air') {
              if (tries < 3) { waitTicks += 20; attempt(); return; }
              throw Error('破坏未完成 ' + key + ' after=' + after);
            }
            XH12B8.digs.push({dig: [bx, by, bz], was: bid});
            if (XH12B8.digs.length > 1000) XH12B8.digs.shift();
            later(2, done);
          });
        };
        attempt();
      };
      // 明确目标矿石/承重面：不受 floorKeys 保护，只用于玩家确有理由挖的那一块。
      var mineTarget = function (bx, by, bz, done) {
        var p = XH12B8.p, w = p.serverLevel();
        var pos = new Pos(bx, by, bz), bid = String(w.getBlock(bx, by, bz).id);
        if (bid === 'minecraft:air' || bid === 'minecraft:cave_air') { done(); return; }
        var waitTicks = selectToolFor(bid);
        var hitInfo = findHit(p, w, bx, by, bz);
        if (!hitInfo) throw Error('目标矿石视线被挡 ' + bx + ',' + by + ',' + bz + ' ' + bid);
        lookAt(p, hitInfo.point.x, hitInfo.point.y, hitInfo.point.z);
        var face = hitInfo.hit.getDirection(), tries = 0;
        var attempt = function () {
          tries++;
          p.gameMode.handleBlockBreakAction(pos, Action.START_DESTROY_BLOCK, face, w.getMaxBuildHeight(), XH12B8.sequence++);
          later(waitTicks, function () {
            p.gameMode.handleBlockBreakAction(pos, Action.STOP_DESTROY_BLOCK, face, w.getMaxBuildHeight(), XH12B8.sequence++);
            var after = String(w.getBlock(bx, by, bz).id);
            if (after !== 'minecraft:air' && after !== 'minecraft:cave_air') {
              if (tries < 3) { waitTicks += 20; attempt(); return; }
              throw Error('目标矿石破坏未完成 ' + bx + ',' + by + ',' + bz + ' after=' + after);
            }
            XH12B8.digs.push({ore: [bx, by, bz], was: bid});
            later(2, done);
          });
        };
        attempt();
      };
      var stepTo = function (nx, ny, nz, done) {
        var p = XH12B8.p;
        var q = [nx + 0.5, ny, nz + 0.5];
        var sx = Number(p.getX()), sy = Number(p.getY()), sz = Number(p.getZ());
        if (Math.hypot(q[0] - sx, q[2] - sz) > 1.8)
          throw Error('移动步长异常 target=' + nx + ',' + ny + ',' + nz + ' actual=' + [sx, sy, sz]);
        var dx = q[0] - sx, dy = q[1] - sy, dz = q[2] - sz;
        var pos = new Pos(nx, Math.floor(ny), nz), head = new Pos(nx, Math.floor(ny) + 1, nz);
        var below = new Pos(nx, Math.floor(ny) - 1, nz);
        var support = p.serverLevel().getBlockState(below);
        var supportShape = support.getCollisionShape(p.serverLevel(), below);
        var supportTop = supportShape.isEmpty() ? null : Math.floor(ny) - 1 + Number(supportShape.bounds().maxY);
        if (!free(pos) || !free(head) || supportShape.isEmpty() ||
            supportTop === null || Math.abs(supportTop - ny) > 0.02)
          throw Error('移动目标空间或支撑不符 target=' + nx + ',' + ny + ',' + nz + ' from=' +
            [Math.floor(sx), Math.floor(sy), Math.floor(sz)] + ' supportTop=' + supportTop);
        var frames = XH12B8.moveFrames([sx, sy, sz], q), frame = 0, duration = frames.length;
        var advance = function () {
          var next = frames[frame++];
          var x = next[0], y = next[1], z = next[2], onG = next[3];
          var box = p.getBoundingBox().move(x - Number(p.getX()), y - Number(p.getY()), z - Number(p.getZ()));
          if (!p.serverLevel().noCollision(p, box)) throw Error('移动包围盒碰撞 ' +
            nx + ',' + ny + ',' + nz + ' frame=' + frame);
          p.connection.handleMovePlayer(new Move(x, y, z, onG));
          if (frame < duration) { later(1, advance); return; }
          if (Math.hypot(Number(p.getX()) - q[0], Number(p.getZ()) - q[2]) > 0.25)
            throw Error('移动后位置偏移 target=' + nx + ',' + ny + ',' + nz + ' actual=' +
              [Number(p.getX()), Number(p.getY()), Number(p.getZ())]);
          if (Math.abs(Number(p.getY()) - q[1]) > 0.2)
            throw Error('移动后高度偏移 target=' + nx + ',' + ny + ',' + nz + ' actual=' +
              [Number(p.getX()), Number(p.getY()), Number(p.getZ())]);
          XH12B8.trail.push({i: [nx, ny, nz], tick: Number(server.tickCount)});
          if (XH12B8.trail.length > 120) XH12B8.trail.shift();
          done();
        };
        later(1, advance);
      };
      var walkCells = function (cells, done) {
        var index = 0;
        var next = function () {
          if (index >= cells.length) { done(); return; }
          var cell = cells[index], w = XH12B8.p.serverLevel();
          var state = blockState(w, cell);
          if (!state.supported || !state.dry)
            throw Error('落脚点承重或流体异常 ' + JSON.stringify(cell) + ' ' + JSON.stringify(state));
          var p = XH12B8.p;
          if (!p.isAlive() || p.isDeadOrDying()) throw Error('玩家在地下死亡');
          eatIfHungry(function () {
            defendNearby(function () {
              dropJunkIfCrowded(p);
              var current = [Math.floor(Number(p.getX())), Number(p.getY()), Math.floor(Number(p.getZ()))];
              var clearance = XH12B8.stepClearance(current, cell);
              var scanClearance = function () {
                var out = [];
                clearance.forEach(function (c) {
                  var pos = new Pos(c[0], c[1], c[2]), key = c.join(',');
                  var st = w.getBlockState(pos);
                  if (!w.hasChunkAt(pos) || !st.getFluidState().isEmpty())
                    throw Error('移动扫掠区未加载或含流体 ' + key);
                  if (XH12B8.floorKeys[key]) throw Error('移动扫掠区侵入路线承重面 ' + key);
                  if (!st.getCollisionShape(w, pos).isEmpty()) out.push(c);
                });
                out.sort(function (a, b) { return b[1] - a[1]; });
                return out;
              };
              var digs = scanClearance(), dugAny = false, rescans = 0;
              var run = function () {
                if (!digs.length) {
                  var finishStep = function () {
                    var extra = scanClearance();
                    if (extra.length && rescans < 8) {
                      rescans++;
                      digs = extra;
                      dugAny = true;
                      run();
                      return;
                    }
                    var after = blockState(XH12B8.p.serverLevel(), cell);
                    if (!after.supported || !after.feetFree || !after.headFree || !after.dry)
                      throw Error('掘进后落脚点异常 ' + JSON.stringify(cell) + ' ' + JSON.stringify(after));
                    clearance.forEach(function (c) {
                      if (!free(new Pos(c[0], c[1], c[2]))) throw Error('掘进后双向净空不足 ' + c);
                    });
                    defendNearby(function () {
                      stepTo(cell[0], cell[1], cell[2], function () {
                        if (index % 6 === 3) placeTorchAt(current);
                        index++;
                        XH12B8.progress = {index: index, total: cells.length, cell: cell};
                        if (index % 5 === 0) XH12B8.signal('running');
                        next();
                      });
                    });
                  };
                  if (dugAny) defendNearby(function () { later(6, finishStep); });
                  else finishStep();
                  return;
                }
                dugAny = true;
                var d = digs.shift();
                defendNearby(function () { digBlock(d[0], d[1], d[2], function () { defendNearby(run); }); });
              };
              run();
            });
          });
        };
        next();
      };
      var openTable = function () {
        var p = XH12B8.p, w = p.serverLevel();
        p.getInventory().selected = 6;
        var ray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(-877.9, 83.5, 191.5),
          ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
        if (ray.getType() !== HitResult.BLOCK || !ray.getBlockPos().equals(new Pos(-878, 83, 191)))
          throw Error('工作台视线受阻 ' + String(ray.getBlockPos()));
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, ray);
        if (Number(Menus.slotCount(p)) !== 46) throw Error('未打开工作台菜单');
      };
      var openFurnace = function () {
        var p = XH12B8.p, w = p.serverLevel();
        p.getInventory().selected = 6;
        var ray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(-877.9, 83.5, 192.5),
          ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
        if (ray.getType() !== HitResult.BLOCK || !ray.getBlockPos().equals(new Pos(-878, 83, 192)))
          throw Error('熔炉视线受阻 ' + String(ray.getBlockPos()));
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, ray);
        if (Number(Menus.slotCount(p)) !== 39) throw Error('未打开熔炉菜单');
      };
      var fslot = function (i) { return i < 9 ? 30 + i : i - 6; };
      var putFurnace = function (id, maxN, targetSlot) {
        var p = XH12B8.p, left = Math.min(maxN, count(p, id));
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
      var cslot = function (i) { return i < 9 ? 37 + i : i + 1; };
      var putOne = function (id, gridSlot) {
        var p = XH12B8.p, idx = findItem(p, id);
        if (idx < 0) throw Error('合成缺少 ' + id);
        Menus.click(p, cslot(idx), 0, Click.PICKUP);
        Menus.click(p, gridSlot, 1, Click.PICKUP);
        if (!Menus.carried(p).isEmpty()) Menus.click(p, cslot(idx), 0, Click.PICKUP);
      };
      var takeResult = function (expectedId) {
        var p = XH12B8.p, out = Menus.slotItem(p, 0);
        if (String(out.id) !== expectedId)
          throw Error('工作台产物不符 expected=' + expectedId + ' got=' + String(out.id));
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
      var waitForPickup = function (id, target, startCount, done, timeout) {
        var started = Number(server.tickCount);
        var poll = function () {
          if (count(XH12B8.p, id) >= startCount + target) { done(); return; }
          if (Number(server.tickCount) - started > (timeout || 120)) {
            done(new Error('拾取超时 ' + id + ' now=' + count(XH12B8.p, id) + ' target=' + (startCount + target)));
            return;
          }
          later(10, poll);
        };
        poll();
      };
      var placeBlockAt = function (p, bx, by, bz, id) {
        var w = p.serverLevel(), before = count(p, id);
        if (!ensureHotbar(p, id, 1, 4)) throw Error('背包没有可放置的 ' + id);
        var support = new Pos(bx, by - 1, bz);
        lookAt(p, bx + 0.5, by, bz + 0.5);
        var ray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(bx + 0.5, by, bz + 0.5),
          ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
        if (ray.getType() !== HitResult.BLOCK || !ray.getBlockPos().equals(support))
          throw Error('放置视线未命中支撑 ' + support + ' hit=' + String(ray.getBlockPos()));
        var hit = new Hit(new Vec3(bx + 0.5, by, bz + 0.5), Dir.UP, support, false);
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, hit);
        if (String(w.getBlock(bx, by, bz).id) !== id || count(p, id) >= before)
          throw Error('真实放置失败 ' + id + ' at ' + bx + ',' + by + ',' + bz);
      };

      try {
        if (phase === 'setup') {
          XH12B8.started = Date.now();
          XH12B8.active = true;
          XH12B8.done = false;
          XH12B8.status = '初始化';
          XH12B8.trail = [];
          XH12B8.digs = [];
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12B8.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12B8.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12B8.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          XH12B8.initialChest = chestSnapshot(fresh.serverLevel());
          notes['初始'] = snapshot(fresh);
          notes['箱存初始'] = XH12B8.initialChest;
          checks['续档加载成功'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
          checks['b7d-ok 进度连续'] = notes['初始'].level === 2 && notes['初始'].xp === 316 &&
            notes['初始'].balance === 31 && notes['初始'].stage === 0 &&
            notes['初始'].archwood_log === 2 && notes['初始'].source_gem === 0;
          if (!checks['b7d-ok 进度连续']) throw Error('b7d-ok 初始进度与证据不符');
        } else if (phase === 'client') {
          XH12B8.hb = {active: true, seen: {}, positions: {}, received: 0, replied: 0};
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12B8.scan = function () {
            var h = XH12B8.hb;
            if (!h || !h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) {
                  var id = String(packet.getId());
                  if (!h.seen[id]) {
                    h.seen[id] = true; h.received++;
                    XH12B8.p.connection.handleKeepAlive(new In(packet.getId()));
                    h.replied++;
                  }
                } else if (packet instanceof Bundle) {
                  var ps = packet.subPackets().iterator();
                  while (ps.hasNext()) inspect(ps.next());
                }
              };
              var it = XH12B8.conn.channel().outboundMessages().iterator();
              while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12B8.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
              }
              if (!XH12B8.firstFailure) XH12B8.signal(XH12B8.done ? 'completed' : 'running');
            } catch (err) {
              h.active = false;
              XH12B8.fail('心跳异常: ' + err);
            }
          };
          XH12B8.pulse = function () {
            if (XH12B8.hb && XH12B8.hb.active) {
              XH12B8.scan();
              if (XH12B8.hb.active) server.scheduleInTicks(20, XH12B8.pulse);
            }
          };
          server.scheduleInTicks(20, XH12B8.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          XH12B8.scan();
          var p0 = XH12B8.p, w0 = p0.serverLevel();
          p0.connection.handleMovePlayer(new Move(p0.getX(), p0.getY(), p0.getZ(), true));
          checks['玩家在线生存'] = server.getPlayerList().getPlayers().contains(p0) &&
            XH12B8.conn.isConnected() && !p0.isCreative() && !p0.isSpectator();
          checks['起点与 b7d-ok 一致'] = Math.abs(Number(p0.getX()) + 878.5) < 0.1 &&
            Math.abs(Number(p0.getY()) - 83) < 0.1 && Math.abs(Number(p0.getZ()) - 191.5) < 0.1;
          checks['基地工作台熔炉与箱就位'] =
            String(w0.getBlock(-878, 83, 191).id) === 'minecraft:crafting_table' &&
            String(w0.getBlock(-878, 83, 192).id) === 'minecraft:furnace' &&
            String(w0.getBlock(-878, 83, 190).id) === 'minecraft:chest';
        } else if (phase === 'eat') {
          var pe = XH12B8.p;
          var beforeFood = Number(pe.getFoodData().getFoodLevel()), beforeHealth = Number(pe.getHealth());
          notes['进食前'] = {food: beforeFood, health: beforeHealth, bread: count(pe, 'minecraft:bread')};
          if (!ensureHotbar(pe, 'minecraft:bread', 1, 7)) throw Error('没有面包');
          pe.getInventory().selected = 7;
          pe.gameMode.useItem(pe, pe.serverLevel(), pe.getMainHandItem(), Hand.MAIN_HAND);
          var started = Number(server.tickCount);
          var pollEat = function () {
            var food = Number(pe.getFoodData().getFoodLevel());
            if (food > beforeFood || Number(server.tickCount) - started > 100) {
              notes['进食后'] = {food: food, health: Number(pe.getHealth()), bread: count(pe, 'minecraft:bread')};
              checks['真实吃面包恢复饱食'] = food > beforeFood && count(pe, 'minecraft:bread') < 8;
              if (!checks['真实吃面包恢复饱食']) throw Error('面包未自然消耗');
              return;
            }
            later(10, pollEat);
          };
          later(10, pollEat);
        } else if (phase === 'travel') {
          if (XH12B8.travelStarted) throw Error('travel 重复启动');
          XH12B8.travelStarted = true;
          var p = XH12B8.p, w = p.serverLevel();
          XH12B8.status = '预检下行阶梯';
          var states = XH12B8.route.map(function (cell) { return blockState(w, cell); });
          notes['路线预检失败项'] = XH12B8.route.map(function (cell, i) {
            return states[i].supported && states[i].dry ? null : {cell: cell, state: states[i]};
          }).filter(function (x) { return x; });
          notes['路线双向扫掠预检'] = [];
          for (var ri = 1; ri < XH12B8.route.length; ri++) {
            var required = XH12B8.stepClearance(XH12B8.route[ri - 1], XH12B8.route[ri]);
            var excavate = [];
            required.forEach(function (c) {
              var bp = new Pos(c[0], c[1], c[2]), st = w.getBlockState(bp), key = c.join(',');
              if (!w.hasChunkAt(bp) || !st.getFluidState().isEmpty() || XH12B8.floorKeys[key])
                notes['路线预检失败项'].push({step: ri, cell: c, state: String(st), floor: !!XH12B8.floorKeys[key]});
              if (!st.getCollisionShape(w, bp).isEmpty()) excavate.push({cell: c, state: String(st)});
            });
            notes['路线双向扫掠预检'].push({step: ri, from: XH12B8.route[ri - 1], to: XH12B8.route[ri],
              required: required, dig: excavate});
          }
          checks['路线承重与无流体预检'] = notes['路线预检失败项'].length === 0;
          if (!checks['路线承重与无流体预检']) throw Error('路线预检失败，停止移动');
          var chunks = {};
          XH12B8.route.forEach(function (cell) {
            var cx = cell[0] >> 4, cz = cell[2] >> 4;
            chunks[cx + ',' + cz] = [cx, cz];
          });
          XH12B8.forced = [];
          Object.keys(chunks).forEach(function (key) {
            var row = chunks[key];
            w.setChunkForced(row[0], row[1], true);
            XH12B8.forced.push([w, row[0], row[1]]);
          });
          notes['强载区块数'] = XH12B8.forced.length;

          var finishMining = function () {
            var p = XH12B8.p;
            XH12B8.status = '矿石已入包，原路返回基地';
            var rev = XH12B8.route.slice(0, -1).reverse();
            walkCells(rev, function () {
              XH12B8.returned = true;
              XH12B8.status = '已返回基地';
              checks['已返回基地'] = Math.abs(Number(p.getX()) + 878.5) < 0.16 &&
                Math.abs(Number(p.getY()) - 83) < 0.16 &&
                Math.abs(Number(p.getZ()) - 191.5) < 0.16;
              XH12B8.signal('running');
            });
          };
          var goLapis = function () {
            var p = XH12B8.p;
            XH12B8.status = '真实开采青金石';
            var beforeLapis = count(p, 'minecraft:lapis_lazuli');
            mineTarget(-905, 5, 245, function () {
              later(40, function () {
                var finishLapis = function () {
                  var got = count(p, 'minecraft:lapis_lazuli');
                  notes['青金石拾取'] = {before: beforeLapis, after: got};
                  checks['真实取得至少 4 青金石'] = got >= 4;
                  if (!checks['真实取得至少 4 青金石']) throw Error('青金石不足 4，got=' + got);
                  XH12B8.mined = true;
                  finishMining();
                };
                if (count(p, 'minecraft:lapis_lazuli') >= 4) { finishLapis(); return; }
                walkCells([[-906, 6, 245], [-905, 5, 245], [-906, 6, 245], [-906, 6, 244]], function () {
                  later(20, finishLapis);
                });
              });
            });
          };
          var afterGold = function () {
            var p = XH12B8.p;
            dropJunkIfCrowded(p);
            eatIfHungry(function () {
              defendNearby(function () {
                XH12B8.status = '真实开采粗金 (-906,6,243)';
                digBlock(-906, 7, 243, function () {
                  defendNearby(function () {
                    mineTarget(-906, 6, 243, function () {
                      defendNearby(function () {
                        later(10, function () {
                          stepTo(-906, 6, 243, function () {
                            XH12B8.status = '真实开采粗金 (-907,6,243)';
                            defendNearby(function () {
                              mineTarget(-907, 6, 243, function () {
                                defendNearby(function () {
                                  later(20, function () {
                                    var back = function () {
                                      defendNearby(function () {
                                        stepTo(-906, 6, 244, function () {
                                          later(20, function () {
                                            var got = count(p, 'minecraft:raw_gold');
                                            notes['粗金拾取'] = got;
                                            checks['真实取得至少 2 粗金'] = got >= 2;
                                            if (!checks['真实取得至少 2 粗金']) throw Error('粗金未入包 got=' + got);
                                            goLapis();
                                          });
                                        });
                                      });
                                    };
                                    if (count(p, 'minecraft:raw_gold') >= 2) { back(); return; }
                                    mineTarget(-907, 7, 243, function () { later(20, back); });
                                  });
                                });
                              });
                            });
                          });
                        });
                      });
                    });
                  });
                });
              });
            });
          };
          XH12B8.status = '真实下行至矿点';
          walkCells(XH12B8.route.slice(1), afterGold);
        } else if (phase === 'checkpoint') {
          notes['断点'] = snapshot(XH12B8.p);
          notes['status'] = XH12B8.status;
          notes['已挖方块数'] = (XH12B8.digs || []).length;
          checks['下行与采矿健康'] = !!XH12B8.travelStarted && !XH12B8.firstFailure;
        } else if (phase === 'craft') {
          var p = XH12B8.p;
          if (!XH12B8.returned) throw Error('尚未返回基地，不能合成');
          XH12B8.status = '熔炼粗金';
          var w = p.serverLevel();
          // 走到熔炉前并真实打开
          walkCells([[-879, 83, 192]], function () {
            openFurnace();
            var raw = count(p, 'minecraft:raw_gold');
            if (raw < 2) throw Error('粗金不足 2，got=' + raw);
            putFurnace('minecraft:raw_gold', 2, 0);
            putFurnace('minecraft:coal', 1, 1);
            var started = Number(server.tickCount);
            var pollSmelt = function () {
              var out = Menus.slotItem(p, 2), input = Menus.slotItem(p, 0);
              if (!out.isEmpty() && String(out.id) === 'minecraft:gold_ingot' && Number(out.getCount()) >= 2) {
                Menus.click(p, 2, 0, Click.QUICK_MOVE);
                later(10, function () {
                  p.doCloseContainer();
                  checks['熔得 2 金锭'] = count(p, 'minecraft:gold_ingot') >= 2;
                  if (!checks['熔得 2 金锭']) throw Error('金锭不足 2');
                  craftChamber();
                });
                return;
              }
              if (input.isEmpty() && (out.isEmpty() || String(out.id) !== 'minecraft:gold_ingot')) {
                throw Error('熔炉输入消失但金锭未出');
              }
              if (Number(server.tickCount) - started > 1200) throw Error('粗金熔炼超时');
              later(20, pollSmelt);
            };
            later(20, pollSmelt);
          });
          var craftChamber = function () {
            XH12B8.status = '合成奥术木板与灌注室';
            walkCells([[-879, 83, 191]], function () {
              openTable();
              // 2 根原木 -> 8 木板
              for (var n = 0; n < 2; n++) {
                putOne('ars_nouveau:green_archwood_log', 1);
                takeResult('ars_nouveau:archwood_planks');
              }
              var planks = count(p, 'ars_nouveau:archwood_planks');
              checks['两根原木做成 8 木板'] = planks >= 8;
              if (!checks['两根原木做成 8 木板']) throw Error('奥术木板不足 8，got=' + planks);
              // 6 木板 + 2 金锭
              [1, 3, 4, 6, 7, 9].forEach(function (slot) { putOne('ars_nouveau:archwood_planks', slot); });
              [2, 8].forEach(function (slot) { putOne('minecraft:gold_ingot', slot); });
              takeResult('ars_nouveau:imbuement_chamber');
              p.doCloseContainer();
              notes['合成后'] = snapshot(p);
              checks['真实合成灌注室'] = count(p, 'ars_nouveau:imbuement_chamber') >= 1 &&
                count(p, 'ars_nouveau:archwood_planks') >= 2 &&
                count(p, 'minecraft:gold_ingot') === 0;
              if (!checks['真实合成灌注室']) throw Error('灌注室合成结果不符');
              XH12B8.crafted = true;
            });
          };
        } else if (phase === 'imbue') {
          var p = XH12B8.p, w = p.serverLevel();
          if (!XH12B8.crafted) throw Error('灌注室尚未合成');
          if (XH12B8.imbueStarted) throw Error('imbue 重复启动');
          XH12B8.imbueStarted = true;
          XH12B8.beforeImbueBalance = Number(LDShop.balance(LDShop.snapshot(p)));
          var chamberPos = new Pos(-879, 83, 190);
          // 走到放置位并真实放下灌注室
          XH12B8.status = '放置灌注室';
          lookAt(p, -878.5, 82.95, 190.5);
          var support = new Pos(-879, 82, 190);
          var ray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(-878.5, 82.95, 190.5),
            ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
          if (ray.getType() !== HitResult.BLOCK || !ray.getBlockPos().equals(support))
            throw Error('灌注室放置视线受阻 ' + String(ray.getBlockPos()));
          if (!ensureHotbar(p, 'ars_nouveau:imbuement_chamber', 1, 4)) throw Error('背包没有灌注室');
          p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND,
            new Hit(new Vec3(-878.5, 83.0, 190.5), Dir.UP, support, false));
          checks['真实放置灌注室'] = String(w.getBlock(-879, 83, 190).id) === 'ars_nouveau:imbuement_chamber';
          if (!checks['真实放置灌注室']) throw Error('灌注室放置失败');
          XH12B8.chamberPlaced = true;
          notes['灌注室'] = {pos: [-879, 83, 190], block: String(w.getBlock(-879, 83, 190).id)};
          var be = w.getBlockEntity(chamberPos);
          notes['灌注室初始实体'] = be ? {item: String(be.getItem(0).id), count: Number(be.getItem(0).getCount())} : null;
          var cycles = [];
          var doneCount = 0;
          var centerHit = function () {
            return new Hit(new Vec3(-878.5, 83.5, 190.5), Dir.UP, chamberPos, false);
          };
          var nextCycle = function () {
            if (XH12B8.firstFailure) return;
            var be = w.getBlockEntity(chamberPos);
            if (!be) throw Error('灌注室实体丢失');
            if (doneCount >= 4) {
              notes['灌注周期'] = cycles;
              notes['最终'] = snapshot(p);
              var balAfter = Number(LDShop.balance(LDShop.snapshot(p)));
              notes['金币变化'] = {start: 31, beforeImbue: XH12B8.beforeImbueBalance, end: balAfter};
              checks['取得至少 4 魔源宝石'] = count(p, 'ars_nouveau:source_gem') >= 4;
              checks['基础灌注研究完成'] = !!XHResearch.completed(p, 'xh1:research_source_gem');
              checks['灌注期金币未异常变动'] = balAfter === XH12B8.beforeImbueBalance;
              checks['晋升箱存未消耗'] = JSON.stringify(chestSnapshot(w)) === JSON.stringify(XH12B8.initialChest);
              XH12B8.imbueChecks = {
                source_gem_ok: checks['取得至少 4 魔源宝石'],
                research_ok: checks['基础灌注研究完成'],
                balance_ok: checks['灌注期金币未异常变动'],
                chest_ok: checks['晋升箱存未消耗']
              };
              XH12B8.imbueNotes = {cycles: cycles, balance: notes['金币变化'], snapshot: notes['最终']};
              XH12B8.done = checks['取得至少 4 魔源宝石'] && checks['基础灌注研究完成'] &&
                checks['灌注期金币未异常变动'] && checks['晋升箱存未消耗'] && !XH12B8.error;
              XH12B8.status = XH12B8.done ? '四颗魔源宝石已取得' : '灌注收尾异常';
              XH12B8.signal(XH12B8.done ? 'completed' : 'running');
              return;
            }
            if (count(p, 'minecraft:lapis_lazuli') < 1) throw Error('青金石不足，不能开始第 ' + (doneCount + 1) + ' 颗');
            if (!ensureHotbar(p, 'minecraft:lapis_lazuli', 1, 3)) throw Error('青金石不在背包');
            p.getInventory().selected = 3;
            XH12B8.status = '投入第 ' + (doneCount + 1) + ' 颗青金石';
            p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, centerHit());
            var input = String(be.getItem(0).id);
            if (input !== 'minecraft:lapis_lazuli') throw Error('青金石未进入灌注室 input=' + input);
            var startTick = Number(server.tickCount);
            var cycle = {n: doneCount + 1, start: startTick, lapisBefore: count(p, 'minecraft:lapis_lazuli')};
            var poll = function () {
              var be2 = w.getBlockEntity(chamberPos);
              var item = be2 ? String(be2.getItem(0).id) : 'none';
              if (item === 'ars_nouveau:source_gem') {
                cycle.elapsed = Number(server.tickCount) - startTick;
                cycle.output = item;
                cycles.push(cycle);
                XH12B8.status = '取出第 ' + (doneCount + 1) + ' 颗魔源宝石';
                var beforeGems = count(p, 'ars_nouveau:source_gem');
                var emptySlot = -1;
                for (var h = 0; h < 9; h++) if (p.getInventory().getItem(h).isEmpty()) { emptySlot = h; break; }
                if (emptySlot < 0) throw Error('快捷栏没有空位取宝石');
                p.getInventory().selected = emptySlot;
                p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, centerHit());
                var collect = function () {
                  if (count(p, 'ars_nouveau:source_gem') > beforeGems) {
                    cycle.picked = count(p, 'ars_nouveau:source_gem');
                    doneCount++;
                    nextCycle();
                    return;
                  }
                  var ents = w.getEntitiesOfClass(ItemEntity, p.getBoundingBox().inflate(4));
                  var target = null;
                  ents.forEach(function (en) {
                    if (String(en.getItem().id) === 'ars_nouveau:source_gem') target = en;
                  });
                  if (target && Number(server.tickCount) - startTick < 1800) {
                    var dx = Number(target.getX()) - Number(p.getX());
                    var dz = Number(target.getZ()) - Number(p.getZ());
                    var cx = Math.floor(Number(p.getX())), cz = Math.floor(Number(p.getZ()));
                    var nx = Math.floor(Number(target.getX())), nz = Math.floor(Number(target.getZ()));
                    // 只在同一脚位高度附近短移，不追进未核区块。
                    if (Math.abs(nx - cx) + Math.abs(nz - cz) === 1 && Math.abs(Number(p.getY()) - 83) < 0.2) {
                      stepTo(nx, 83, nz, function () { later(10, collect); });
                      return;
                    }
                  }
                  if (Number(server.tickCount) - startTick < 1800) { later(10, collect); return; }
                  throw Error('魔源宝石未自然拾取');
                };
                later(20, collect);
                return;
              }
              if (Number(server.tickCount) - startTick > 1800) throw Error('灌注超时 n=' + (doneCount + 1) + ' item=' + item);
              later(20, poll);
            };
            later(20, poll);
          };
          nextCycle();
        } else if (phase === 'finish') {
          XH12B8.active = false;
          if (XH12B8.hb) XH12B8.hb.active = false;
          var pf = XH12B8.p;
          notes['结束'] = snapshot(pf);
          notes['箱存结束'] = chestSnapshot(pf.serverLevel());
          notes['灌注明细'] = XH12B8.imbueNotes || null;
          notes['灌注检查'] = XH12B8.imbueChecks || null;
          notes['保活'] = XH12B8.hb ? {received: XH12B8.hb.received, replied: XH12B8.hb.replied} : null;
          notes['边界'] = '同 UUID 生存主档，真实步行/挖掘/熔炼/工作台/放置/灌注；无传送补图、无物品直发、无生成目标。';
          notes['清理'] = cleanup();
          checks['B-8 完成'] = !!XH12B8.done && !XH12B8.error;
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12B8.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
