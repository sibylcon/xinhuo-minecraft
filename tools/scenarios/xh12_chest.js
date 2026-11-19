// PHASES: setup,wait:1,client,wait:1,read,wait:2,finish
// XH12 只读基地清点：打开本人基地箱并列出精确方块，不移动物品、不发经验。
var XH12Chest = {sequence: 0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var ClipContext = Java.loadClass('net.minecraft.world.level.ClipContext');
      var ClipBlock = Java.loadClass('net.minecraft.world.level.ClipContext$Block');
      var ClipFluid = Java.loadClass('net.minecraft.world.level.ClipContext$Fluid');
      function cleanup() {
        var p = XH12Chest.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); } catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }
      XH12Chest.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12Chest.sequence, state: state,
          failure: XH12Chest.firstFailure || null
        });
      };
      if (!XH12Chest.firstFailure) XH12Chest.signal(XH12Chest.done ? 'completed' : 'running');
      XH12Chest.fail = function (err) {
        if (XH12Chest.firstFailure) return;
        XH12Chest.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12Chest.error = String(err);
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12Chest.firstFailure, status: XH12Chest.status, notes: notes};
        try { if (XH12Chest.p) f.player = {pos: [XH12Chest.p.getX(), XH12Chest.p.getY(), XH12Chest.p.getZ()]}; } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12Chest.signal('failed');
      };
      try {
        if (phase === 'setup') {
          XH12Chest.status = '初始化';
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12Chest.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12Chest.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12Chest.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          checks['续档加载'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
        } else if (phase === 'client') {
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12Chest.hb = {active: true, seen: {}, positions: {}};
          XH12Chest.scan = function () {
            var h = XH12Chest.hb; if (!h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) { var id = String(packet.getId()); if (!h.seen[id]) { h.seen[id] = true; XH12Chest.p.connection.handleKeepAlive(new In(packet.getId())); } }
                else if (packet instanceof Bundle) { var ps = packet.subPackets().iterator(); while (ps.hasNext()) inspect(ps.next()); }
              };
              var it = XH12Chest.conn.channel().outboundMessages().iterator(); while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12Chest.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
              }
              XH12Chest.signal(XH12Chest.done ? 'completed' : 'running');
            } catch (err) { h.active = false; XH12Chest.fail('心跳异常: ' + err); }
          };
          XH12Chest.pulse = function () { if (XH12Chest.hb.active) { XH12Chest.scan(); if (XH12Chest.hb.active) server.scheduleInTicks(20, XH12Chest.pulse); } };
          server.scheduleInTicks(20, XH12Chest.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'read') {
          var p = XH12Chest.p, w = p.serverLevel();
          XH12Chest.scan();
          p.connection.handleMovePlayer(new Move(p.getX(), p.getY(), p.getZ(), true));
          var bx = Math.floor(p.getX()), by = Math.floor(p.getY()), bz = Math.floor(p.getZ());
          var blocks = [];
          for (var dx = -4; dx <= 4; dx++) for (var dy = -2; dy <= 4; dy++) for (var dz = -4; dz <= 4; dz++) {
            var id = String(w.getBlock(bx + dx, by + dy, bz + dz).id);
            if (id === 'minecraft:air' || id === 'minecraft:stone' || id === 'minecraft:dirt' || id === 'minecraft:grass_block') continue;
            blocks.push([dx, dy, dz, id]);
          }
          notes['精确方块'] = blocks;
          var targets = [[-878, 83, 190], [-878, 82, 190], [-878, 84, 190], [-878, 83, 191], [-878, 82, 191], [-878, 83, 192]];
          notes['候选坐标'] = targets.map(t => [t, String(w.getBlock(t[0], t[1], t[2]).id)]);
          var opened = false, contents = [];
          for (var ti = 0; ti < targets.length; ti++) {
            var t = targets[ti];
            if (String(w.getBlock(t[0], t[1], t[2]).id) !== 'minecraft:chest') continue;
            var eye = p.getEyePosition(), center = new Vec3(t[0] + 0.5, t[1] + 0.5, t[2] + 0.5);
            var hit = w.clip(new ClipContext(eye, center, ClipBlock.OUTLINE, ClipFluid.NONE, p));
            if (String(hit.getType()) !== 'BLOCK' || !hit.getBlockPos().equals(new Pos(t[0], t[1], t[2]))) continue;
            p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, hit);
            if (Number(Menus.slotCount(p)) !== 63) continue;
            opened = true;
            for (var s = 0; s < 27; s++) {
              var st = Menus.slotItem(p, s);
              if (!st.isEmpty()) contents.push([s, String(st.id), Number(st.getCount())]);
            }
            p.doCloseContainer();
            break;
          }
          checks['基地箱已打开'] = opened;
          notes['基地箱内容'] = contents;
        } else if (phase === 'finish') {
          XH12Chest.hb.active = false;
          checks['清点完成'] = !XH12Chest.error;
          notes['清理'] = cleanup();
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12Chest.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
