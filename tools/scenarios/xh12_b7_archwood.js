// PHASES: setup,wait:1,client,wait:1,resume,wait:1,travel,wait:180,harvest,wait:60,return,wait:150,verify,wait:1,finish
// STATUS_PROTOCOL: 1
// XH12 B-7：同 UUID 主档沿已核连续落脚点真实步行到最近奥术树，只砍两根低处原木并原路返回。
// 不传送、不给物、不补级、不生成目标、不修改游戏源。
var XH12B7 = {sequence: 0, route: [[-879,83,191],[-879,83,190],[-880,84,190],[-881,85,190],[-882,86,190],[-883,87,190],[-884,88,190],[-884,89,191],[-883,90,191],[-882,91,191],[-881,92,191],[-880,93,191],[-880,94,190],[-881,95,190],[-882,96,190],[-883,97,190],[-883,98,191],[-882,99,191],[-881,100,191],[-880,101,191],[-879,102,191],[-879,103,190],[-880,103,190],[-881,104,190],[-882,104,190],[-883,105,190],[-884,106,190],[-884,106,191],[-885,106,191],[-886,107,191],[-887,108,191],[-888,108,191],[-889,109,191],[-890,110,191],[-891,111,191],[-892,111,191],[-893,111,191],[-894,111,191],[-895,111,191],[-896,111,191],[-897,111,191],[-898,111,191],[-898,111,192],[-899,111,192],[-899,111,193],[-900,111,193],[-901,110,193],[-902,109,193],[-903,108,193],[-904,108,193],[-905,107,193],[-906,106,193],[-907,104,193],[-908,101,193],[-909,100,193],[-910,100,193],[-911,99,193],[-912,97,193],[-913,96,193],[-914,96,193],[-915,95,193],[-915,95,194],[-916,93,194],[-917,92,194],[-918,92,194],[-919,90,194],[-920,88,194],[-921,88,194],[-922,87,194],[-923,86,194],[-924,84,194],[-925,84,194],[-926,82,194],[-927,81,194],[-928,79,194],[-929,78,194],[-930,78,194],[-930,76,195],[-930,76,196],[-930,76,197],[-930,76,198],[-931,76,198],[-932,73,198],[-933,72,198],[-934,72,198],[-935,71,198],[-936,70,198],[-937,70,198],[-937,68,199],[-938,68,199],[-939,68,199],[-940,67,199],[-941,67,199],[-942,67,199],[-943,67,199],[-944,67,199],[-945,67,199],[-946,67,199],[-947,67,199],[-948,67,199],[-949,67,199],[-950,67,199],[-951,67,199],[-952,67,199],[-953,67,199],[-954,67,199],[-955,67,199],[-956,67,199],[-957,68,199],[-957,68,200],[-958,68,200],[-959,68,200],[-959,68,201],[-960,68,201],[-961,68,201],[-962,68,201],[-963,68,201],[-963,68,202],[-964,68,202],[-965,68,202],[-965,68,203],[-965,67,204],[-965,67,205],[-965,67,206],[-966,68,206],[-966,68,207],[-967,68,207],[-968,68,207],[-968,68,208],[-969,68,208],[-969,67,209],[-969,67,210],[-970,67,210],[-971,67,210],[-972,67,210],[-973,67,210],[-973,67,211],[-974,67,211],[-975,67,211],[-976,67,211],[-977,68,211],[-978,68,211],[-979,68,211],[-980,68,211],[-981,66,211],[-982,67,211],[-983,67,211],[-983,67,212],[-983,67,213],[-983,67,214],[-984,67,214],[-985,67,214],[-986,67,214],[-986,67,215],[-987,67,215],[-988,67,215],[-989,67,215],[-989,67,216],[-990,67,216],[-991,67,216],[-992,67,216],[-993,67,216],[-994,67,216],[-994,67,217],[-995,67,217],[-995,67,218],[-996,67,218],[-996,67,219],[-996,67,220],[-997,67,220],[-998,67,220],[-999,68,220],[-1000,67,220],[-1001,67,220],[-1002,67,220],[-1003,67,220],[-1004,67,220],[-1005,67,220],[-1006,67,220],[-1007,67,220],[-1008,67,220],[-1009,67,220],[-1010,68,220],[-1011,69,220],[-1012,68,220],[-1012,68,221],[-1012,68,222],[-1012,68,223],[-1012,69,224],[-1013,70,224],[-1014,71,224],[-1015,72,224],[-1016,73,224],[-1017,74,224],[-1018,74,224],[-1019,75,224],[-1020,75,224],[-1020,76,223],[-1020,77,222],[-1020,78,221],[-1020,79,220],[-1020,80,219],[-1020,80,218],[-1019,80,218],[-1019,80,217],[-1019,81,216],[-1019,82,215],[-1020,83,215],[-1021,84,215],[-1022,85,215],[-1022,86,214],[-1022,87,213],[-1023,87,213],[-1023,88,212],[-1024,89,212],[-1024,89,213],[-1025,90,213],[-1025,90,214],[-1026,91,214],[-1027,92,214],[-1028,93,214],[-1029,94,214],[-1030,95,214],[-1031,96,214],[-1032,97,214],[-1033,98,214],[-1034,99,214],[-1035,100,214],[-1036,101,214],[-1036,101,215],[-1036,101,216],[-1036,101,217],[-1036,101,218],[-1036,101,219],[-1036,101,220],[-1036,101,221],[-1036,101,222],[-1036,101,223],[-1036,101,224],[-1036,101,225],[-1037,102,225],[-1037,103,224],[-1037,103,223],[-1037,104,222],[-1037,104,221],[-1037,105,220],[-1037,105,219],[-1037,105,218],[-1037,105,217],[-1037,105,216],[-1037,105,215],[-1037,105,214],[-1037,106,213],[-1037,106,212],[-1037,106,211],[-1037,106,210],[-1037,106,209],[-1037,107,208],[-1037,107,207],[-1037,108,206],[-1037,108,205],[-1037,109,204],[-1037,109,203],[-1037,109,202],[-1038,109,202],[-1038,109,201],[-1038,109,200],[-1039,109,200],[-1040,109,200],[-1041,109,200],[-1041,109,199],[-1041,109,198],[-1042,106,198],[-1042,106,197],[-1043,104,197],[-1044,103,197],[-1045,103,197],[-1046,101,197],[-1046,101,196],[-1047,99,196],[-1048,96,196],[-1049,96,196],[-1050,96,196],[-1051,96,196],[-1052,96,196],[-1053,96,196],[-1053,96,195],[-1054,96,195],[-1054,96,194],[-1054,96,193],[-1055,95,193],[-1056,95,193],[-1057,95,193],[-1058,94,193]]};
var XH12B7_ROUTE = '-879,83,191;-879,83,190;-880,84,190;-881,85,190;-882,86,190;-883,87,190;-884,88,190;-884,89,191;-883,90,191;-882,91,191;-881,92,191;-880,93,191;-880,94,190;-881,95,190;-882,96,190;-883,97,190;-883,98,191;-882,99,191;-881,100,191;-880,101,191;-879,102,191;-878,102,191;-878,102,192;-878,101,193;-879,102,193;-880,103,193;-881,103,193;-882,104,193;-883,104,193;-884,104,193;-884,104,194;-885,105,194;-886,106,194;-887,107,194;-888,108,194;-889,108,194;-890,108,194;-891,109,194;-892,110,194;-893,110,194;-894,111,194;-895,111,194;-896,111,194;-897,111,194;-898,111,194;-899,111,194;-900,111,194;-901,111,194;-902,110,194;-903,109,194;-904,108,194;-905,107,194;-906,106,194;-907,104,194;-908,101,194;-909,100,194;-910,100,194;-911,99,194;-912,97,194;-913,96,194;-914,96,194;-915,95,194;-916,93,194;-917,92,194;-918,92,194;-919,90,194;-920,88,194;-921,88,194;-922,87,194;-923,86,194;-924,84,194;-925,84,194;-926,82,194;-927,81,194;-928,79,194;-929,78,194;-930,78,194;-931,76,194;-932,76,194;-933,76,194;-934,75,194;-935,75,194;-936,74,194;-937,73,194;-938,72,194;-939,71,194;-940,70,194;-941,69,194;-942,68,194;-943,68,194;-944,67,194;-945,67,194;-946,67,194;-947,67,194;-948,67,194;-949,67,194;-950,67,194;-951,67,194;-952,67,194;-953,67,194;-954,67,194;-955,67,194;-956,67,194;-957,67,194;-958,68,194;-959,68,194;-960,68,194;-961,68,194;-962,68,194;-963,67,194;-964,67,194;-965,67,194;-966,67,194;-967,67,194;-968,66,194;-969,66,194;-970,66,194;-971,66,194;-972,66,194;-973,66,194;-974,66,194;-975,66,194;-976,66,194;-977,66,194;-978,66,194;-979,66,194;-980,66,194;-981,66,194;-982,66,194;-983,66,194;-984,66,194;-985,66,194;-986,66,194;-987,66,194;-988,66,194;-989,66,194;-990,66,194;-991,66,194;-992,66,194;-993,66,194;-994,66,194;-995,66,194;-996,66,194;-997,66,194;-998,66,194;-999,66,194;-1000,66,194;-1001,67,194;-1002,67,194;-1003,68,194;-1004,68,194;-1004,68,195;-1005,69,195;-1006,70,195;-1007,71,195;-1008,72,195;-1009,73,195;-1009,74,194;-1010,75,194;-1011,76,194;-1012,77,194;-1012,78,193;-1012,79,192;-1013,80,192;-1013,80,193;-1013,80,194;-1014,81,194;-1015,82,194;-1016,82,194;-1016,82,195;-1016,83,196;-1016,84,197;-1016,84,198;-1016,84,199;-1016,84,200;-1016,84,201;-1016,84,202;-1016,83,203;-1016,83,204;-1016,82,205;-1016,81,206;-1016,80,207;-1016,80,208;-1016,79,209;-1016,79,210;-1016,79,211;-1016,79,212;-1016,79,213;-1017,80,213;-1017,80,214;-1017,79,215;-1017,79,216;-1018,80,216;-1019,81,216;-1019,82,215;-1020,83,215;-1021,84,215;-1022,85,215;-1023,86,215;-1023,87,214;-1024,87.75,214;-1024,87.875,215;-1025,88.75,215;-1025,88.75,216;-1026,89.75,216;-1027,90.75,216;-1028,91.75,216;-1028,92.75,215;-1029,93.75,215;-1029,93.75,216;-1030,94.75,216;-1031,95.75,216;-1032,96.75,216;-1033,97.75,216;-1034,98.75,216;-1035,99.125,216;-1036,100.125,216;-1036,100.125,217;-1036,100.125,218;-1036,100.125,219;-1036,100.125,220;-1036,100.125,221;-1036,100.125,222;-1036,100.125,223;-1036,100.625,224;-1036,100.75,225;-1036,99.75,226;-1036,99.875,227;-1037,100.75,227;-1037,101.75,226;-1038,102.75,226;-1038,103.75,225;-1039,104.5,225;-1039,104.875,224;-1039,105.75,223;-1039,106.75,222;-1039,107.75,221;-1040,108.625,221;-1041,108.875,221;-1042,109.875,221;-1043,110.75,221;-1044,111.125,221;-1045,110,221;-1046,109,221;-1047,108,221;-1048,106,221;-1049,105,221;-1050,104,221;-1051,101,221;-1052,99,221;-1053,98,221;-1054,97,221;-1055,96,221;-1056,95,221;-1057,94,221;-1057,93,220;-1057,93,219;-1057,93,218;-1057,93,217;-1057,93,216;-1057,92,215;-1057,92,214;-1057,92,213;-1057,91,212;-1057,91,211;-1057,91,210;-1057,91,209;-1057,91,208;-1057,91,207;-1057,91,206;-1057,91,205;-1057,92,204;-1057,92,203;-1057,92,202;-1057,92,201;-1057,92,200;-1057,92,199;-1057,92,198;-1057,92,197;-1057,93,196;-1057,93,195;-1057,93,194;-1057,94,193;-1058,94,193';
XH12B7.route = XH12B7_ROUTE.split(';').map(function (row) {
  var p = row.split(',');
  return [Number(p[0]), Number(p[1]), Number(p[2])];
});
// b6 区块逐点核验：雪层碰撞顶面为 (layers-1)/8，旧路线把雪层厚度多算了 0.125。
// 当前分数高度全部位于雪区，统一回调到实际支撑顶面；单层雪无碰撞时回落到下层实体方块。
XH12B7.route.forEach(function (cell) {
  if (cell[1] % 1 !== 0) cell[1] = Number((cell[1] - 0.125).toFixed(3));
});
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var Action = Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var ClipContext = Java.loadClass('net.minecraft.world.level.ClipContext');
      var HitResult = Java.loadClass('net.minecraft.world.phys.HitResult$Type');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');

      function count(p, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty() && String(v.id) === id) n += Number(v.getCount());
        }
        return n;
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
          archwood_log: count(p, 'ars_nouveau:green_archwood_log'),
          inventory: inventory(p)
        };
      }
      var releaseForced = function () {
        if (!XH12B7.forced) return [];
        var errors = [];
        XH12B7.forced.forEach(function (row) {
          try { row[0].setChunkForced(Number(row[1]), Number(row[2]), false); }
          catch (err) { errors.push(String(err)); }
        });
        XH12B7.forced = [];
        return errors;
      };
      function cleanup() {
        var p = XH12B7.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { errors = errors.concat(releaseForced()); } catch (err) { errors.push(String(err)); }
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); }
        catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }
      XH12B7.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12B7.sequence, state: state,
          failure: XH12B7.firstFailure || null
        });
      };
      if (!XH12B7.firstFailure) XH12B7.signal(XH12B7.done ? 'completed' : 'running');
      XH12B7.fail = function (err) {
        if (XH12B7.firstFailure) return;
        XH12B7.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12B7.error = String(err);
        XH12B7.active = false;
        if (XH12B7.hb) XH12B7.hb.active = false;
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12B7.firstFailure,
          status: XH12B7.status, progress: XH12B7.progress || null, notes: notes,
          recent: (XH12B7.trail || []).slice(-40)};
        try { if (XH12B7.p) f.player = snapshot(XH12B7.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12B7.signal('failed');
      };
      function blockState(w, cell) {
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
          dry: feetState.getFluidState().isEmpty() && headState.getFluidState().isEmpty()
        };
      }
      var ensureHotbar = function (p, id, minDurabilityLeft, targetSlot) {
        var idx = -1;
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty() && String(v.id) === id) {
            if (Number(v.getMaxDamage()) - Number(v.getDamageValue()) < minDurabilityLeft) continue;
            idx = i; break;
          }
        }
        if (idx < 0) return false;
        if (idx < 9) { p.getInventory().selected = idx; return true; }
        p.doCloseContainer();
        p.initInventoryMenu();
        Menus.click(p, idx, 0, Click.PICKUP);
        Menus.click(p, 36 + targetSlot, 0, Click.PICKUP);
        Menus.click(p, idx, 0, Click.PICKUP);
        p.getInventory().selected = targetSlot;
        return true;
      };
      var lookAt = function (p, tx, ty, tz) {
        var eye = p.getEyePosition(), dx = tx - eye.x(), dy = ty - eye.y(), dz = tz - eye.z();
        var hd = Math.sqrt(dx * dx + dz * dz);
        p.yRot = Math.atan2(-dx, dz) * 180 / Math.PI;
        p.xRot = -Math.atan2(dy, hd) * 180 / Math.PI;
      };
      var aimOffsets = [[0.5,0.5,0.5],[0.5,0.82,0.5],[0.5,0.94,0.5],[0.5,0.18,0.5],
        [0.18,0.5,0.5],[0.82,0.5,0.5],[0.5,0.5,0.18],[0.5,0.5,0.82]];
      var findHit = function (p, w, bx, by, bz) {
        var pos = new Pos(bx, by, bz), eye = p.getEyePosition();
        for (var i = 0; i < aimOffsets.length; i++) {
          var o = aimOffsets[i], target = new Vec3(bx + o[0], by + o[1], bz + o[2]);
          var hit = w.clip(new ClipContext(eye, target, ClipContext.Block.OUTLINE, ClipContext.Fluid.NONE, p));
          if (hit.getType() === HitResult.BLOCK && hit.getBlockPos().equals(pos)) return {hit: hit, point: target};
        }
        return null;
      };
      var walk = function (forward) {
        var p = XH12B7.p, world = p.serverLevel();
        var route = forward ? XH12B7.route.slice(1) :
          XH12B7.route.slice(0, -1).reverse();
        XH12B7.trail = [];
        var index = 0, frame = 0;
        var fromX = Number(p.getX()), fromY = Number(p.getY()), fromZ = Number(p.getZ());
        XH12B7.status = forward ? '真实步行前往奥术树' : '原路返回基地';
        XH12B7.progress = {forward: forward, index: 0, total: route.length};
        var tick = function () {
          try {
            if (XH12B7.firstFailure) return;
            XH12B7.scan();
            var current = XH12B7.p;
            if (!XH12B7.conn.isConnected() || current.isDeadOrDying() || current.isCreative() ||
                current.isSpectator()) throw Error('连接或生存状态异常 health=' + current.getHealth());
            if (index >= route.length) {
              XH12B7.progress.index = index;
              XH12B7.signal('running');
              XH12B7.status = forward ? '已到奥术树' : '已返回基地';
              XH12B7.walkDone = forward ? 'forward' : 'back';
              return;
            }
            var cell = route[index];
            var state = blockState(current.serverLevel(), cell);
            if (!state.supported || !state.feetFree || !state.headFree || !state.dry)
              throw Error('运行中落脚点失效 ' + JSON.stringify(cell) + ' ' + JSON.stringify(state));
            frame++;
            var fraction = Math.min(frame / 5, 1);
            var px = fromX + (cell[0] + 0.5 - fromX) * fraction;
            var py = fromY + (cell[1] - fromY) * fraction;
            var pz = fromZ + (cell[2] + 0.5 - fromZ) * fraction;
            var onGround = frame === 5;
            current.connection.handleMovePlayer(new Move(px, py, pz, onGround));
            if (frame === 5) {
              var actual = [Number(current.getX()), Number(current.getY()), Number(current.getZ())];
              if (Math.abs(actual[0] - (cell[0] + 0.5)) > 0.14 ||
                  Math.abs(actual[1] - cell[1]) > 0.14 ||
                  Math.abs(actual[2] - (cell[2] + 0.5)) > 0.14)
                throw Error('移动包未到落脚点 expected=' + JSON.stringify(cell) + ' actual=' + JSON.stringify(actual));
              if (!current.onGround()) throw Error('落脚点未判定落地 ' + JSON.stringify(cell));
              XH12B7.trail.push({i: index, cell: cell, actual: actual, tick: Number(server.tickCount)});
              if (XH12B7.trail.length > 80) XH12B7.trail.shift();
              index++;
              XH12B7.progress.index = index;
              frame = 0;
              fromX = Number(current.getX());
              fromY = Number(current.getY());
              fromZ = Number(current.getZ());
              if (index % 10 === 0) XH12B7.signal('running');
            }
            server.scheduleInTicks(1, tick);
          } catch (err) { XH12B7.fail(err); }
        };
        server.scheduleInTicks(1, tick);
      };

      try {
        if (phase === 'setup') {
          XH12B7.started = Date.now();
          XH12B7.active = true;
          XH12B7.done = false;
          XH12B7.status = '初始化';
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12B7.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12B7.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12B7.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          notes['初始'] = snapshot(fresh);
          checks['续档加载成功'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
          checks['b6-ok 进度连续'] = notes['初始'].level === 2 && notes['初始'].xp === 316 &&
            notes['初始'].balance === 31 && notes['初始'].stage === 0;
          if (!checks['b6-ok 进度连续']) throw Error('b6-ok 初始进度与证据不符');
        } else if (phase === 'client') {
          XH12B7.hb = {active: true, seen: {}, positions: {}, received: 0, replied: 0};
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12B7.scan = function () {
            var h = XH12B7.hb;
            if (!h || !h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) {
                  var id = String(packet.getId());
                  if (!h.seen[id]) {
                    h.seen[id] = true; h.received++;
                    XH12B7.p.connection.handleKeepAlive(new In(packet.getId()));
                    h.replied++;
                  }
                } else if (packet instanceof Bundle) {
                  var ps = packet.subPackets().iterator();
                  while (ps.hasNext()) inspect(ps.next());
                }
              };
              var it = XH12B7.conn.channel().outboundMessages().iterator();
              while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12B7.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
              }
              if (!XH12B7.firstFailure) XH12B7.signal(XH12B7.done ? 'completed' : 'running');
            } catch (err) {
              h.active = false;
              XH12B7.fail('心跳异常: ' + err);
            }
          };
          XH12B7.pulse = function () {
            if (XH12B7.hb && XH12B7.hb.active) {
              XH12B7.scan();
              if (XH12B7.hb.active) server.scheduleInTicks(20, XH12B7.pulse);
            }
          };
          server.scheduleInTicks(20, XH12B7.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          XH12B7.scan();
          var p0 = XH12B7.p;
          p0.connection.handleMovePlayer(new Move(p0.getX(), p0.getY(), p0.getZ(), true));
          checks['玩家在线生存'] = server.getPlayerList().getPlayers().contains(p0) &&
            XH12B7.conn.isConnected() && !p0.isCreative() && !p0.isSpectator();
          checks['起点与 b6-ok 一致'] = Math.abs(Number(p0.getX()) + 878.5) < 0.1 &&
            Math.abs(Number(p0.getY()) - 83) < 0.1 && Math.abs(Number(p0.getZ()) - 191.5) < 0.1;
        } else if (phase === 'travel') {
          var pt = XH12B7.p, wt = pt.serverLevel();
          XH12B7.status = '预检奥术树路线';
          var states = XH12B7.route.map(function (cell) { return blockState(wt, cell); });
          notes['路线预检'] = XH12B7.route.map(function (cell, i) {
            return {cell: cell, state: states[i]};
          });
          checks['路线各落脚点实心、两格无流体'] = states.every(function (s) {
            return s.supported && s.feetFree && s.headFree && s.dry;
          });
          var jumpOk = true;
          for (var ri = 1; ri < XH12B7.route.length; ri++) {
            if (XH12B7.route[ri][1] === XH12B7.route[ri - 1][1] + 1 &&
                (!states[ri].highFree || !states[ri - 1].highFree)) jumpOk = false;
          }
          checks['所有上跳头部空间足够'] = jumpOk;
          if (!checks['路线各落脚点实心、两格无流体'] || !jumpOk) throw Error('路线预检失败，停止移动');
          var chunks = {};
          XH12B7.route.forEach(function (cell) {
            var cx = cell[0] >> 4, cz = cell[2] >> 4;
            chunks[cx + ',' + cz] = [cx, cz];
          });
          XH12B7.forced = [];
          Object.keys(chunks).forEach(function (key) {
            var row = chunks[key];
            wt.setChunkForced(row[0], row[1], true);
            XH12B7.forced.push([wt, row[0], row[1]]);
          });
          notes['强载区块'] = XH12B7.forced.map(function (row) { return [row[1], row[2]]; });
          XH12B7.walkDone = null;
          walk(true);
        } else if (phase === 'harvest') {
          var ph = XH12B7.p, ww = ph.serverLevel();
          XH12B7.status = '真实砍取两根奥术原木';
          if (XH12B7.walkDone !== 'forward') throw Error('尚未完成前往奥术树的步行');
          if (!ensureHotbar(ph, 'minecraft:stone_axe', 2, 7))
            throw Error('背包没有可用石斧');
          var beforeLogs = count(ph, 'ars_nouveau:green_archwood_log');
          var attempts = [];
          var digLogs = function (wanted, done) {
            if (count(ph, 'ars_nouveau:green_archwood_log') >= beforeLogs + wanted) { done(); return; }
            var best = null, eye = ph.getEyePosition();
            for (var dx = -5; dx <= 5; dx++) for (var dy = -4; dy <= 5; dy++) for (var dz = -5; dz <= 5; dz++) {
              var bx = Math.floor(ph.getX()) + dx, by = Math.floor(ph.getY()) + dy, bz = Math.floor(ph.getZ()) + dz;
              var bid = String(ww.getBlock(bx, by, bz).id);
              if (bid !== 'ars_nouveau:green_archwood_log') continue;
              if (by > Math.floor(ph.getY()) + 1) continue;
              var d = new Vec3(bx + 0.5, by + 0.5, bz + 0.5).distanceTo(eye);
              if (d > 4.45) continue;
              var hitInfo = findHit(ph, ww, bx, by, bz);
              if (!hitInfo) continue;
              if (!best || d < best.d) best = {x: bx, y: by, z: bz, d: d, hit: hitInfo};
            }
            if (!best) { done(); return; }
            lookAt(ph, best.hit.point.x, best.hit.point.y, best.hit.point.z);
            var pos = new Pos(best.x, best.y, best.z), face = best.hit.hit.getDirection();
            var record = {pos: [best.x, best.y, best.z], before: String(ww.getBlock(best.x, best.y, best.z).id),
              yaw: Number(ph.yRot), pitch: Number(ph.xRot), distance: best.d};
            attempts.push(record);
            ph.gameMode.handleBlockBreakAction(pos, Action.START_DESTROY_BLOCK, face,
              ww.getMaxBuildHeight(), XH12B7.sequence++);
            server.scheduleInTicks(36, function () {
              try {
                ph.gameMode.handleBlockBreakAction(pos, Action.STOP_DESTROY_BLOCK, face,
                  ww.getMaxBuildHeight(), XH12B7.sequence++);
                var after = String(ww.getBlock(best.x, best.y, best.z).id);
                record.after = after;
                if (after === 'ars_nouveau:green_archwood_log') throw Error('奥术原木破坏未完成');
                server.scheduleInTicks(24, function () {
                  if (count(ph, 'ars_nouveau:green_archwood_log') >= beforeLogs + wanted) done();
                  else digLogs(wanted, done);
                });
              } catch (err) { XH12B7.fail(err); }
            });
          };
          digLogs(2, function () {
            server.scheduleInTicks(30, function () {
              try {
                notes['砍伐记录'] = attempts;
                checks['真实砍取至少两根奥术原木'] = count(ph, 'ars_nouveau:green_archwood_log') >= beforeLogs + 2;
                checks['原木进入主背包'] = count(ph, 'ars_nouveau:green_archwood_log') >= 2;
                if (!checks['原木进入主背包']) throw Error('奥术原木未进入主背包，保留现场');
                XH12B7.status = '原木已入包，准备返程';
                XH12B7.harvested = true;
                XH12B7.signal('running');
              } catch (err) { XH12B7.fail(err); }
            });
          });
        } else if (phase === 'return') {
          if (!XH12B7.harvested) throw Error('奥术原木尚未入包，禁止返程标记');
          XH12B7.walkDone = null;
          walk(false);
        } else if (phase === 'verify') {
          var pv = XH12B7.p;
          notes['最终'] = snapshot(pv);
          notes['保活'] = {
            received: XH12B7.hb ? XH12B7.hb.received : 0,
            replied: XH12B7.hb ? XH12B7.hb.replied : 0
          };
          checks['已原路返回基地'] = XH12B7.walkDone === 'back' &&
            Math.abs(Number(pv.getX()) + 878.5) < 0.16 &&
            Math.abs(Number(pv.getY()) - 83) < 0.16 &&
            Math.abs(Number(pv.getZ()) - 191.5) < 0.16;
          checks['主背包保留两根奥术原木'] = count(pv, 'ars_nouveau:green_archwood_log') >= 2;
          checks['未增加金币'] = Number(LDShop.balance(LDShop.snapshot(pv))) === 31;
          XH12B7.done = checks['已原路返回基地'] && checks['主背包保留两根奥术原木'] &&
            checks['未增加金币'] && !XH12B7.error;
          XH12B7.signal(XH12B7.done ? 'completed' : 'running');
        } else if (phase === 'finish') {
          XH12B7.active = false;
          if (XH12B7.hb) XH12B7.hb.active = false;
          notes['结束'] = snapshot(XH12B7.p);
          notes['边界'] = '同 UUID 生存主档、原生移动包与方块破坏；无传送补图、无物品直发、无生成目标。脚本耗时非真人体验。';
          checks['B-7 完成'] = !!XH12B7.done && !XH12B7.error;
          notes['清理'] = cleanup();
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12B7.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
