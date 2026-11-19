// PHASES: setup,wait:1,client,wait:1,resume,wait:1,audit,wait:2,finish
// XH12 自然主档只读供给审计：不发放物品/经验/金币，不写玩家进度，不查结构。
var XH12Supply = {sequence: 0, samples: [], done: false};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var Heightmap = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
      var Container = Java.loadClass('net.minecraft.world.Container');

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
          next: Number(LDLevel.toNext(p)), stage: Number(LDLevel.stage(p)),
          balance: Number(LDShop.balance(LDShop.snapshot(p))),
          inventory: inventory(p)
        };
      }
      function cleanup() {
        var p = XH12Supply.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); } catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }
      XH12Supply.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12Supply.sequence, state: state,
          failure: XH12Supply.firstFailure || null
        });
      };
      if (!XH12Supply.firstFailure) XH12Supply.signal(XH12Supply.done ? 'completed' : 'running');
      XH12Supply.fail = function (err) {
        if (XH12Supply.firstFailure) return;
        XH12Supply.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12Supply.error = String(err);
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12Supply.firstFailure, status: XH12Supply.status, notes: notes};
        try { if (XH12Supply.p) f.player = snapshot(XH12Supply.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12Supply.signal('failed');
      };

      try {
        if (phase === 'setup') {
          XH12Supply.status = '初始化';
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12Supply.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12Supply.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12Supply.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          checks['续档加载'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
          notes['初始'] = snapshot(fresh);
        } else if (phase === 'client') {
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12Supply.hb = {active: true, seen: {}, positions: {}};
          XH12Supply.scan = function () {
            var h = XH12Supply.hb; if (!h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) { var id = String(packet.getId()); if (!h.seen[id]) { h.seen[id] = true; XH12Supply.p.connection.handleKeepAlive(new In(packet.getId())); } }
                else if (packet instanceof Bundle) { var ps = packet.subPackets().iterator(); while (ps.hasNext()) inspect(ps.next()); }
              };
              var it = XH12Supply.conn.channel().outboundMessages().iterator(); while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12Supply.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
              }
              XH12Supply.signal(XH12Supply.done ? 'completed' : 'running');
            } catch (err) { h.active = false; XH12Supply.fail('心跳异常: ' + err); }
          };
          XH12Supply.pulse = function () { if (XH12Supply.hb.active) { XH12Supply.scan(); if (XH12Supply.hb.active) server.scheduleInTicks(20, XH12Supply.pulse); } };
          server.scheduleInTicks(20, XH12Supply.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          var p = XH12Supply.p;
          XH12Supply.scan();
          p.connection.handleMovePlayer(new Move(p.getX(), p.getY(), p.getZ(), true));
          checks['玩家在线'] = !!p.onGround() && !p.isCreative();
        } else if (phase === 'audit') {
          var p = XH12Supply.p, w = p.serverLevel();
          XH12Supply.status = '审计经验与自然供给';
          notes['玩家'] = snapshot(p);
          notes['经验来源'] = LDLevel.parts(p).map(r => ({name: r.name, got: Number(r.got), max: Number(r.max), how: r.how}));
          notes['方向'] = LDLevel.directions(p);

          var skills = {};
          LDSkills.CATS.forEach(cat => {
            var i = LDSkills.info(p, cat);
            skills[cat] = {name: i.name, level: Number(i.level), cur: Number(i.cur), need: Number(i.need),
              max: i.max, effective: Number(i.effective), next: LDSkills.nextText(cat, Number(i.level), p)};
          });
          notes['技能'] = skills;
          notes['首作'] = LDCraftDiscovery.progress(p);
          notes['料理'] = LDCuisine.progress(p);
          notes['收藏'] = LDCollections.info(p);
          notes['收藏点'] = Number(LDCollections.points(p));
          notes['今日委托'] = LDShop.todayOrders(p).map(k => ({
            key: k, name: LDShop.cfg.orders[k].name, item: LDShop.cfg.orders[k].item,
            count: LDShop.cfg.orders[k].count, pay: LDShop.cfg.orders[k].pay
          }));
          notes['周补回'] = (() => { try { return LDShop.weeklyView(p); } catch (err) { return String(err); } })();
          notes['晋升'] = XHPromotion.progress(p);
          notes['猎场'] = LDServices.preview(p, 'hunting_1');
          notes['研究水轮'] = XHResearch.completed(p, 'xh1:research_water_wheel');
          notes['研究灌注'] = XHResearch.completed(p, 'xh1:research_source_gem');
          notes['试炼'] = XHTrial.progress(p, 1);

          var doneJourney = [], future = [];
          LDLevel.journey.advancements.forEach(r => {
            var adv = server.getAdvancements().get(Java.loadClass('net.minecraft.resources.ResourceLocation').parse(r.id));
            var isDone = !!adv && p.getAdvancements().getOrStartProgress(adv).isDone();
            if (isDone) doneJourney.push({id: r.id, name: r.name, source: r.source, xp: Number(r.xp), stage: Number(r.stage)});
            else if (Number(r.stage) <= 1 && future.length < 120)
              future.push({id: r.id, name: r.name, source: r.source, xp: Number(r.xp), stage: Number(r.stage)});
          });
          notes['已完成旅程'] = doneJourney;
          notes['一阶内未完成旅程样本'] = future;
          notes['已完成旅程合计'] = doneJourney.reduce((n, r) => n + r.xp, 0);

          var chest = w.getBlockEntity(new Pos(-878, 83, 190));
          if (chest instanceof Container) {
            var inChest = [];
            for (var ci = 0; ci < chest.getContainerSize(); ci++) {
              var st = chest.getItem(ci);
              if (!st.isEmpty()) inChest.push([ci, String(st.id), Number(st.getCount())]);
            }
            notes['基地箱'] = inChest;
          } else notes['基地箱'] = 'block_entity_missing';

          var stats = p.getStats(), statNotes = {};
          try {
            var CustomStats = Java.loadClass('net.minecraft.stats.Stats').CUSTOM_STAT;
            var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
            ["minecraft:walk_one_cm", "minecraft:play_time", "minecraft:open_chest",
              "minecraft:interact_with_crafting_table", "minecraft:interact_with_furnace",
              "minecraft:fish_caught", "minecraft:animals_bred"].forEach(k => {
              statNotes[k] = Number(stats.getValue(CustomStats.get(RL.parse(k))));
            });
          } catch (statErr) { statNotes.error = String(statErr); }
          notes["统计"] = statNotes;

          var bios = [];
          var bx = Math.floor(p.getX()), bz = Math.floor(p.getZ());
          var offs = [[0,0],[32,0],[-32,0],[0,32],[0,-32],[64,0],[-64,0],[0,64],[0,-64],
            [96,0],[-96,0],[0,96],[0,-96],[128,0],[-128,0],[0,128],[0,-128]];
          var bi = 0;
          var sample = function () {
            try {
              XH12Supply.scan();
              if (bi >= offs.length) {
                notes['群系采样'] = bios;
                var nearby = {};
                for (var dx = -8; dx <= 8; dx++) for (var dz = -8; dz <= 8; dz++) for (var dy = 0; dy <= 3; dy++) {
                  var bid = String(w.getBlock(bx + dx, Math.floor(p.getY()) + dy, bz + dz).id);
                  if (bid !== 'minecraft:air' && bid !== 'minecraft:cave_air') nearby[bid] = (nearby[bid] || 0) + 1;
                }
                notes['近处方块'] = nearby;
                XH12Supply.done = true;
                XH12Supply.signal('completed');
                return;
              }
              var o = offs[bi++], x = bx + o[0], z = bz + o[1];
              var y = Number(w.getHeight(Heightmap.WORLD_SURFACE, x, z));
              bios.push([o[0], o[1], String(w.getBiome(new Pos(x, y, z)).unwrapKey().get().location())]);
              server.scheduleInTicks(1, sample);
            } catch (err) { XH12Supply.fail(err); }
          };
          server.scheduleInTicks(1, sample);
          checks['审计扫描启动'] = true;
        } else if (phase === 'finish') {
          XH12Supply.hb.active = false;
          notes['最终'] = snapshot(XH12Supply.p);
          checks['审计完成'] = !!XH12Supply.done && !XH12Supply.error;
          notes['清理'] = cleanup();
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12Supply.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
