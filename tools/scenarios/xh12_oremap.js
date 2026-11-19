// PHASES: setup,wait:1,client,wait:1,scan,wait:30,finish
// XH12 只读矿图：以玩家为中心 48x48、y=8..118 分批扫描，输出矿种/层位/最近坐标。不发物品经验。
var XH12OreMap = {sequence: 0, y: 8, maxY: 118, counts: {}, coords: {}, done: false};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      function cleanup() {
        var p = XH12OreMap.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); } catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }
      XH12OreMap.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12OreMap.sequence, state: state,
          failure: XH12OreMap.firstFailure || null
        });
      };
      if (!XH12OreMap.firstFailure) XH12OreMap.signal(XH12OreMap.done ? 'completed' : 'running');
      XH12OreMap.fail = function (err) {
        if (XH12OreMap.firstFailure) return;
        XH12OreMap.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12OreMap.error = String(err);
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12OreMap.firstFailure, notes: notes};
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12OreMap.signal('failed');
      };
      try {
        if (phase === 'setup') {
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12OreMap.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12OreMap.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12OreMap.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          checks['续档加载'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
        } else if (phase === 'client') {
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12OreMap.hb = {active: true, seen: {}, positions: {}};
          XH12OreMap.scanConn = function () {
            var h = XH12OreMap.hb; if (!h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) { var id = String(packet.getId()); if (!h.seen[id]) { h.seen[id] = true; XH12OreMap.p.connection.handleKeepAlive(new In(packet.getId())); } }
                else if (packet instanceof Bundle) { var ps = packet.subPackets().iterator(); while (ps.hasNext()) inspect(ps.next()); }
              };
              var it = XH12OreMap.conn.channel().outboundMessages().iterator(); while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12OreMap.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
              }
              XH12OreMap.signal(XH12OreMap.done ? 'completed' : 'running');
            } catch (err) { h.active = false; XH12OreMap.fail('心跳异常: ' + err); }
          };
          XH12OreMap.pulse = function () { if (XH12OreMap.hb.active) { XH12OreMap.scanConn(); if (XH12OreMap.hb.active) server.scheduleInTicks(20, XH12OreMap.pulse); } };
          server.scheduleInTicks(20, XH12OreMap.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'scan') {
          var p = XH12OreMap.p, w = p.serverLevel();
          XH12OreMap.scanConn();
          p.connection.handleMovePlayer(new Move(p.getX(), p.getY(), p.getZ(), true));
          var baseX = Math.floor(p.getX()), baseZ = Math.floor(p.getZ());
          XH12OreMap.baseX = baseX; XH12OreMap.baseZ = baseZ;
          XH12OreMap.counts = {};
          XH12OreMap.coords = {coal: [], copper: [], iron: [], lapis: [], gold: [], redstone: [], diamond: [], zinc: [], tin: [], osmium: []};
          var step = function () {
            try {
              XH12OreMap.scanConn();
              var y = XH12OreMap.y;
              for (var dx = -24; dx <= 24; dx++) for (var dz = -24; dz <= 24; dz++) {
                var id = String(w.getBlock(baseX + dx, y, baseZ + dz).id);
                var type = '';
                if (id === 'minecraft:coal_ore' || id === 'minecraft:deepslate_coal_ore') type = 'coal';
                else if (id === 'minecraft:copper_ore' || id === 'minecraft:deepslate_copper_ore') type = 'copper';
                else if (id === 'minecraft:iron_ore' || id === 'minecraft:deepslate_iron_ore') type = 'iron';
                else if (id === 'minecraft:lapis_ore' || id === 'minecraft:deepslate_lapis_ore') type = 'lapis';
                else if (id === 'minecraft:gold_ore' || id === 'minecraft:deepslate_gold_ore') type = 'gold';
                else if (id === 'minecraft:redstone_ore' || id === 'minecraft:deepslate_redstone_ore') type = 'redstone';
                else if (id === 'minecraft:diamond_ore' || id === 'minecraft:deepslate_diamond_ore') type = 'diamond';
                else if (id === 'create:zinc_ore' || id === 'create:deepslate_zinc_ore') type = 'zinc';
                else if (id === 'mekanism:tin_ore' || id === 'mekanism:deepslate_tin_ore') type = 'tin';
                else if (id === 'mekanism:osmium_ore' || id === 'mekanism:deepslate_osmium_ore') type = 'osmium';
                if (!type) continue;
                var band = Math.floor(y / 8) * 8;
                var key = type + '@' + band;
                XH12OreMap.counts[key] = (XH12OreMap.counts[key] || 0) + 1;
                XH12OreMap.coords[type].push([baseX + dx, y, baseZ + dz]);
              }
              XH12OreMap.y++;
              if (XH12OreMap.y <= XH12OreMap.maxY) { server.scheduleInTicks(1, step); return; }
              XH12OreMap.done = true;
              XH12OreMap.signal('completed');
            } catch (err) { XH12OreMap.fail(err); }
          };
          server.scheduleInTicks(1, step);
          checks['矿图扫描启动'] = true;
        } else if (phase === 'finish') {
          XH12OreMap.hb.active = false;
          notes['扫描完成'] = !!XH12OreMap.done;
          notes['按层计数'] = XH12OreMap.counts;
          notes['最近坐标'] = XH12OreMap.coords;
          checks['矿图完成'] = !!XH12OreMap.done && !XH12OreMap.error;
          notes['清理'] = cleanup();
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12OreMap.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
