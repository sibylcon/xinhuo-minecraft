// PHASES: setup,wait:1,client,wait:1,resume,wait:1,start,wait:2,scan,wait:2,finish
// XH12 自然首晋只读侦察：不授予经验/物品，只读取本人存档、周边方块/实体、群系与最近结构。
var XH12Recon = {sequence: 0, blockCounts: {}, logs: [], chests: [], biomes: [], structures: []};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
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
          uuid: String(p.uuid), dim: String(p.serverLevel().dimension),
          pos: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
          health: Number(p.getHealth()), food: Number(p.getFoodData().getFoodLevel()),
          level: Number(LDLevel.level(p)), xp: Number(LDLevel.xp(p)),
          to_next: Number(LDLevel.toNext(p)), stage: Number(LDLevel.stage(p)),
          balance: Number(LDShop.balance(LDShop.snapshot(p))),
          gauge: String(p.persistentData.getCompound('liandong_gauge_cal')),
          point_remain: Number(p.persistentData.getCompound('liandong_gauge_cal').getInt('remain')),
          point_price: Number(p.persistentData.getCompound('liandong_gauge_cal').getInt('price'))
        };
      }
      function cleanup() {
        var p = XH12Recon.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); } catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }
      XH12Recon.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12Recon.sequence, state: state,
          failure: XH12Recon.firstFailure || null
        });
      };
      if (!XH12Recon.firstFailure) XH12Recon.signal(XH12Recon.done ? 'completed' : 'running');
      XH12Recon.fail = function (err) {
        if (XH12Recon.firstFailure) return;
        XH12Recon.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12Recon.error = String(err);
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12Recon.firstFailure, status: XH12Recon.status, notes: notes};
        try { if (XH12Recon.p) f.player = snapshot(XH12Recon.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12Recon.signal('failed');
      };

      try {
        if (phase === 'setup') {
          XH12Recon.status = '初始化';
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12Recon.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12Recon.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12Recon.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          checks['续档加载'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
          notes['初始'] = snapshot(fresh);
        } else if (phase === 'client') {
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12Recon.hb = {active: true, seen: {}, positions: {}};
          XH12Recon.scan = function () {
            var h = XH12Recon.hb; if (!h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) { var id = String(packet.getId()); if (!h.seen[id]) { h.seen[id] = true; XH12Recon.p.connection.handleKeepAlive(new In(packet.getId())); } }
                else if (packet instanceof Bundle) { var ps = packet.subPackets().iterator(); while (ps.hasNext()) inspect(ps.next()); }
              };
              var it = XH12Recon.conn.channel().outboundMessages().iterator(); while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12Recon.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
              }
              XH12Recon.signal(XH12Recon.done ? 'completed' : 'running');
            } catch (err) { h.active = false; XH12Recon.fail('心跳异常: ' + err); }
          };
          XH12Recon.pulse = function () { if (XH12Recon.hb.active) { XH12Recon.scan(); if (XH12Recon.hb.active) server.scheduleInTicks(20, XH12Recon.pulse); } };
          server.scheduleInTicks(20, XH12Recon.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          var p = XH12Recon.p, w = p.serverLevel();
          XH12Recon.scan();
          p.connection.handleMovePlayer(new Move(p.getX(), p.getY(), p.getZ(), true));
          checks['玩家在线'] = !!p.onGround() && !p.isCreative();
          notes['位置方块'] = {
            below: String(w.getBlock(Math.floor(p.getX()), Math.floor(p.getY()) - 1, Math.floor(p.getZ())).id),
            feet: String(w.getBlock(Math.floor(p.getX()), Math.floor(p.getY()), Math.floor(p.getZ())).id)
          };
        } else if (phase === 'start') {
          var p = XH12Recon.p, w = p.serverLevel();
          XH12Recon.status = '读取经验拆分与周边环境';
          notes['经验来源'] = LDLevel.parts(p).map(r => ({name: r.name, got: Number(r.got), max: Number(r.max)}));
          notes['方向'] = LDLevel.directions(p);
          var skills = {};
          LDSkills.CATS.forEach(cat => { var i = LDSkills.info(p, cat); skills[cat] = {level: Number(i.level), cur: Number(i.cur), need: Number(i.need), max: Number(i.max)}; });
          notes['技能'] = skills;
          notes['收藏'] = LDCollections.preview(p);
          notes['收藏点'] = Number(LDCollections.points(p));
          notes['今日委托'] = LDShop.todayOrders(p).map(k => ({key: k, name: LDShop.cfg.orders[k].name, item: LDShop.cfg.orders[k].item, count: LDShop.cfg.orders[k].count, pay: LDShop.cfg.orders[k].pay}));
          notes['晋升'] = XHPromotion.progress(p);
          notes['猎场'] = LDServices.preview(p, 'hunting_1');
          notes['研究'] = XHResearch.completed(p, 'xh1:research_water_wheel');
          notes['库存'] = invList(p);
          notes['任务'] = {water_wheel: XHResearch.completed(p, 'xh1:research_water_wheel'),
            source_gem: count(p, 'ars_nouveau:source_gem'), iron: count(p, 'minecraft:iron_ingot'),
            copper: count(p, 'minecraft:copper_ingot'), alloy: count(p, 'create:andesite_alloy')};
          var ids = {};
          for (var ix = -20; ix <= 20; ix++) for (var iz = -20; iz <= 20; iz++) for (var iy = 40; iy <= 110; iy += 2) {
            var id = String(w.getBlock(Math.floor(p.getX()) + ix, iy, Math.floor(p.getZ()) + iz).id);
            if (id === 'minecraft:air' || id === 'minecraft:cave_air' || id === 'minecraft:stone' || id === 'minecraft:deepslate' ||
                id === 'minecraft:dirt' || id === 'minecraft:grass_block' || id === 'minecraft:water') continue;
            if (id.indexOf('_log') >= 0 || id.indexOf('_ore') >= 0 || id === 'minecraft:chest' || id === 'minecraft:barrel' ||
                id === 'minecraft:lava' || id === 'minecraft:water' || id.indexOf('bee') >= 0 || id === 'minecraft:wheat' ||
                id === 'minecraft:carrots' || id === 'minecraft:potatoes' || id === 'minecraft:pumpkin' || id === 'minecraft:melon' ||
                id === 'minecraft:sugar_cane' || id === 'minecraft:crafting_table' || id === 'minecraft:furnace' || id === 'minecraft:bed') {
              ids[id] = (ids[id] || 0) + 1;
              if (id.indexOf('_log') >= 0 && XH12Recon.logs.length < 12) XH12Recon.logs.push([id, Math.floor(p.getX()) + ix, iy, Math.floor(p.getZ()) + iz]);
              if ((id === 'minecraft:chest' || id === 'minecraft:barrel') && XH12Recon.chests.length < 12) XH12Recon.chests.push([id, Math.floor(p.getX()) + ix, iy, Math.floor(p.getZ()) + iz]);
            }
          }
          notes['近处方块'] = ids;
          notes['原木样本'] = XH12Recon.logs;
          notes['容器样本'] = XH12Recon.chests;
          var Entity = Java.loadClass('net.minecraft.world.entity.Entity');
          var box = p.getBoundingBox().inflate(48);
          var ents = w.getEntitiesOfClass(Entity, box), types = {};
          for (var ei = 0; ei < ents.size(); ei++) {
            var eid = String(ents.get(ei).type);
            types[eid] = (types[eid] || 0) + 1;
          }
          notes['附近实体'] = types;
        } else if (phase === 'scan') {
          var p = XH12Recon.p, w = p.serverLevel();
          var Heightmap = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
          var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
          var TagKey = Java.loadClass('net.minecraft.tags.TagKey');
          var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
          var samples = [];
          var baseX = Math.floor(p.getX()), baseZ = Math.floor(p.getZ());
          for (var dx = -512; dx <= 512; dx += 128) for (var dz = -512; dz <= 512; dz += 128) {
            var x = baseX + dx, z = baseZ + dz;
            var y = Number(w.getHeight(Heightmap.WORLD_SURFACE, x, z));
            var key = String(w.getBiome(new Pos(x, y, z)).unwrapKey().get().location());
            samples.push([dx, dz, key]);
          }
          notes['群系样本'] = samples;
          var tags = ['minecraft:village', 'minecraft:mineshaft', 'minecraft:ruined_portal', 'minecraft:shipwreck',
            'minecraft:pillager_outpost', 'minecraft:ocean_ruin', 'minecraft:desert_pyramid', 'minecraft:jungle_pyramid'];
          var near = {};
          tags.forEach(t => {
            try {
              var r = w.findNearestMapStructure(TagKey.create(Registries.STRUCTURE, RL.parse(t)), new Pos(baseX, 64, baseZ), 40, false);
              if (r) {
                var bp = r.getFirst();
                near[t] = [Number(bp.getX()), Number(bp.getY()), Number(bp.getZ()),
                  Math.round(Math.hypot(Number(bp.getX()) - baseX, Number(bp.getZ()) - baseZ))];
              } else near[t] = null;
            } catch (err) { near[t] = 'ERR ' + err; }
          });
          notes['最近结构'] = near;
          XH12Recon.done = true;
          XH12Recon.signal('completed');
        } else if (phase === 'finish') {
          XH12Recon.hb.active = false;
          var p = XH12Recon.p;
          notes['最终'] = snapshot(p);
          checks['侦察完成'] = !!XH12Recon.done && !XH12Recon.error;
          notes['清理'] = cleanup();
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12Recon.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
