// PHASES: setup,wait:35,scan,wait:20,scan2,walk,wait:20,kill,wait:30,finish
// F51 局部自然试炼：只准备位置、夜晚和防死亡装备；不召怪、不改目标血量/AI、不伪造来源。
var F51Natural = {p: null, world: null, hb: null, landing: null, forced: [], targets: [], seen: {},
  walkStep: 0, walkDir: null, kills: [], errors: [], done: false, aborted: false, combat: false, walkDone: false};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Box = Java.loadClass('net.minecraft.world.phys.AABB');
      var EntityType = Java.loadClass('net.minecraft.world.entity.EntityType');
      var Mob = Java.loadClass('net.minecraft.world.entity.Mob');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
      var Regions = Java.loadClass('cn.xinhuo.region.RegionRules');
      var KeepOut = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
      var KeepIn = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
      var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
      var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
      var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');

      function scanConn(p) {
        if (!p || !p.connection || !F51Natural.hb) return;
        var conn = p.connection.getConnection(), latest = null;
        var inspect = function (packet) {
          if (packet instanceof PositionOut) latest = Number(packet.getId());
          else if (packet instanceof KeepOut) {
            var id = String(packet.getId());
            if (!F51Natural.hb.seen[id]) {
              F51Natural.hb.seen[id] = true;
              p.connection.handleKeepAlive(new KeepIn(packet.getId()));
            }
          } else if (packet instanceof Bundle) {
            var it = packet.subPackets().iterator();
            while (it.hasNext()) inspect(it.next());
          }
        };
        var it = conn.channel().outboundMessages().iterator();
        while (it.hasNext()) inspect(it.next());
        if (latest !== null && !F51Natural.hb.positions[String(latest)]) {
          F51Natural.hb.positions[String(latest)] = true;
          p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
        }
      }

      function living(p) {
        return !!p && server.getPlayerList().getPlayers().contains(p) &&
          !p.isCreative() && !p.isSpectator() && !p.isDeadOrDying() && Number(p.getHealth()) > 0 &&
          String(p.serverLevel().dimension) === 'liandong:hunting';
      }
      function abort(reason) {
        if (!F51Natural.aborted) F51Natural.errors.push(reason);
        F51Natural.aborted = true;
        F51Natural.done = true;
      }

      function sourceZombie(m) {
        if (!m || !m.isAlive() || m.isRemoved() || String(m.type) !== 'minecraft:zombie') return false;
        var s = Regions.source(m);
        if (!s || Number(s.getInt('version')) <= 0) return false;
        var reason = String(s.getString('spawn_reason'));
        return String(s.getString('dimension')) === 'liandong:hunting' &&
          String(s.getString('region')) === 'hunting_1' &&
          (reason === 'NATURAL' || reason === 'CHUNK_GENERATION');
      }

      function addTargets() {
        var p = F51Natural.p, world = F51Natural.world;
        if (!p || !world) return;
        var box = new Box(Number(p.getX()) - 128, -64, Number(p.getZ()) - 128,
          Number(p.getX()) + 128, 320, Number(p.getZ()) + 128);
        world.getEntitiesOfClass(Mob, box).forEach(function (m) {
          if (!sourceZombie(m)) return;
          var id = String(m.uuid);
          if (F51Natural.seen[id]) return;
          F51Natural.seen[id] = true;
          F51Natural.targets.push({mob: m, id: id, x: Number(m.getX()), y: Number(m.getY()), z: Number(m.getZ())});
        });
      }

      function groundAt(world, x, z, nearY) {
        var y = Math.floor(nearY);
        while (y < 140 && (!world.getBlockState(new Pos(x, y, z)).getCollisionShape(world, new Pos(x, y, z)).isEmpty() ||
          !world.getBlockState(new Pos(x, y + 1, z)).getCollisionShape(world, new Pos(x, y + 1, z)).isEmpty())) y++;
        while (y > 40 && world.getBlockState(new Pos(x, y - 1, z)).getCollisionShape(world, new Pos(x, y - 1, z)).isEmpty()) y--;
        return y;
      }

      function walk() {
        var p = F51Natural.p, world = F51Natural.world;
        var startX = Number(p.getX()), startZ = Number(p.getZ()), curY = Number(p.getY());
        // 安全区半径16格，探索统计从离开安全区开始，260步约52格留出采样余量。
        F51Natural.walkDir = [1, 0];
        var step = function () {
          try {
            if (F51Natural.aborted || !living(p)) { abort('步行中玩家离线、死亡、离开猎场或不是生存模式'); return; }
            scanConn(p);
            F51Natural.walkStep++;
            var nx = startX + F51Natural.walkStep * 0.2, nz = startZ;
            curY = groundAt(world, Math.floor(nx), Math.floor(nz), curY);
            p.connection.handleMovePlayer(new Move(nx, curY, nz, true));
            if (F51Natural.walkStep < 260) server.scheduleInTicks(1, step);
            else F51Natural.walkDone = true;
          } catch (err) {
            abort('步行:' + String(err));
          }
        };
        step();
      }

      function attackTargets(index) {
        if (F51Natural.aborted || F51Natural.done) return;
        try {
        if (!living(F51Natural.p)) { abort('攻击中玩家离线、死亡、离开猎场或不是生存模式'); return; }
        if (index >= F51Natural.targets.length) {
          F51Natural.done = true;
          return;
        }
        var p = F51Natural.p, world = F51Natural.world, row = F51Natural.targets[index], m = row.mob;
        if (!sourceZombie(m)) {
          F51Natural.errors.push('目标跳过 ' + row.id + ': 已死亡或来源不再有效');
          server.scheduleInTicks(2, function () { attackTargets(index + 1); });
          return;
        }
        var region = Regions.regionAt(world, m.blockPosition());
        if (!region || String(region.getString('region')) !== 'hunting_1') {
          F51Natural.errors.push('目标跳过 ' + row.id + ': 目标已离开猎场I');
          server.scheduleInTicks(2, function () { attackTargets(index + 1); });
          return;
        }
        // 位置只用于把测试玩家送到当前自然目标旁；不改目标坐标、血量、AI或无敌时间。
        if (Math.abs(Number(p.getX()) - Number(m.getX())) > 1.8 || Math.abs(Number(p.getZ()) - Number(m.getZ())) > 1.8 ||
            Math.abs(Number(p.getY()) - Number(m.getY())) > 2.0) {
          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](
            world, Number(m.getX()) + 0.7, Number(m.getY()), Number(m.getZ()), 0, 0);
        }
        // 等待原版攻击冷却，不人为重置；长时间未就绪则如实中止。
        var strength = Number(p.getAttackStrengthScale(0.5));
        if (!Number.isFinite(strength)) { abort('无法读取攻击冷却: ' + strength); return; }
        if (strength < 0.9) {
          F51Natural.cooldownWait = (F51Natural.cooldownWait || 0) + 1;
          if (F51Natural.cooldownWait > 40) { abort('攻击冷却等待超时: ' + strength); return; }
          server.scheduleInTicks(1, function () { attackTargets(index); });
          return;
        }
        F51Natural.cooldownWait = 0;
        var before = Number(m.getHealth());
        p.attack(m);
        var after = Number(m.getHealth());
        F51Natural.kills.push({id: row.id, index: index, before: before, after: after,
          alive: m.isAlive(), strength: strength, tick: Number(server.tickCount)});
        if (m.isAlive() && F51Natural.kills.filter(x => x.index === index).length < 8) {
          // 原版受击无敌为10 tick；不触碰目标字段，按正常攻击节奏等待。
          server.scheduleInTicks(12, function () { attackTargets(index); });
        } else {
          // 目标死亡后留出死亡事件和奖励判定的原版 tick。
          server.scheduleInTicks(6, function () { attackTargets(index + 1); });
        }
        } catch (err) { abort('攻击:' + String(err)); }
      }

      try {
        if (phase === 'setup') {
          server.getAllLevels().forEach(function (lv) {
            if (String(lv.dimension) === 'liandong:hunting') F51Natural.world = lv;
          });
          var world = F51Natural.world;
          checks['正式猎场维度已加载'] = !!world;
          if (!world) throw Error('未加载猎场维度');
          F51Natural.landing = XHHunting.landing('hunting_1');
          checks['猎场I安全落点存在'] = !!F51Natural.landing;
          if (!F51Natural.landing) throw Error('猎场I落点不可用');
          var lx = Number(F51Natural.landing.x), lz = Number(F51Natural.landing.z), cx = Math.floor(lx) >> 4, cz = Math.floor(lz) >> 4;
          world.setChunkForced(cx, cz, true);
          F51Natural.forced.push([world, cx, cz]);
          for (var dx = -2; dx <= 2; dx++) for (var dz = -2; dz <= 2; dz++) {
            world.setChunkForced(cx + dx, cz + dz, true);
            F51Natural.forced.push([world, cx + dx, cz + dz]);
          }
          server.overworld().setDayTime(18000);
          world.setDayTime(18000);
          world.getGameRules().getBoolean(Java.loadClass('net.minecraft.world.level.GameRules').RULE_DOMOBSPAWNING);
          var p = LDTest.relogin(server, LDTest.online(server, {stayInWorld: true, tickConnection: true}));
          F51Natural.p = p;
          F51Natural.hb = {active: true, seen: {}, positions: {}};
          p.setGameMode(GameType.SURVIVAL);
          p.initInventoryMenu();
          LDLevel.refresh(p);
          p.persistentData.putBoolean('ld_hub_seen', true);
          p.setItemSlot(Slot.MAINHAND, Item.of('minecraft:iron_sword'));
          p.setItemSlot(Slot.HEAD, Item.of('minecraft:diamond_helmet'));
          p.setItemSlot(Slot.CHEST, Item.of('minecraft:diamond_chestplate'));
          p.setItemSlot(Slot.LEGS, Item.of('minecraft:diamond_leggings'));
          p.setItemSlot(Slot.FEET, Item.of('minecraft:diamond_boots'));
          p.setHealth(p.getMaxHealth());
          p.getFoodData().setFoodLevel(20);
          p.getInventory().selected = 0;
          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](
            world, lx + 0.5, Number(F51Natural.landing.y), lz + 0.5, 0, 0);
          var pulse = function () {
            if (!F51Natural.hb || !F51Natural.hb.active) return;
            try {
              if (!living(p)) { abort('等待期间玩家离线、死亡、离开猎场或不是生存模式'); F51Natural.hb.active = false; return; }
              scanConn(p);
              // 仅扫描和步行准备期间补血防意外；进入战斗后不再补血。
              if (!F51Natural.combat) { p.setHealth(p.getMaxHealth()); p.getFoodData().setFoodLevel(20); }
            } catch (err) { abort('连接/准备保护:' + String(err)); F51Natural.hb.active = false; }
            if (F51Natural.hb.active) server.scheduleInTicks(1, pulse);
          };
          server.scheduleInTicks(1, pulse);
          checks['真实生存玩家进入猎场I'] = !!p && String(p.serverLevel().dimension) === 'liandong:hunting' &&
            !p.isCreative() && !p.isSpectator() && !p.isDeadOrDying();
          notes['准备边界'] = '隔离玩家预置铁剑、钻石装备、夜晚和区块；扫描/步行期间每tick补血饱食，战斗期间不补；未召怪或修改目标血量/AI/无敌时间，不代表自然主档。';
          notes['试炼初始进度'] = XHTrial.progress(p, 1);
          checks['试炼初始无既有击杀或探索凭证'] = Number(notes['试炼初始进度'].kills) === 0 && !notes['试炼初始进度'].exploration;
          notes['玩家'] = {uuid: String(p.uuid), level: Number(LDLevel.level(p)), stage: Number(LDLevel.stage(p)),
            pos: [Number(p.getX()), Number(p.getY()), Number(p.getZ())]};
        } else if (phase === 'scan' || phase === 'scan2') {
          var p = F51Natural.p;
          checks['自然扫描时玩家仍在线生存'] = !!p && server.getPlayerList().getPlayers().contains(p) &&
            !p.isCreative() && !p.isSpectator() && !p.isDeadOrDying();
          if (checks['自然扫描时玩家仍在线生存']) addTargets();
          notes[phase] = {count: F51Natural.targets.length, targets: F51Natural.targets.map(function (t) {
            return {id: t.id, pos: [t.x, t.y, t.z]};
          })};
        } else if (phase === 'walk') {
          var p = F51Natural.p;
          checks['步行探索前仍在线生存'] = !!p && server.getPlayerList().getPlayers().contains(p) &&
            !p.isCreative() && !p.isSpectator() && !p.isDeadOrDying();
          if (checks['步行探索前仍在线生存']) {
            F51Natural.walkStep = 0;
            walk();
            checks['真实步行探索已启动'] = true;
          }
        } else if (phase === 'kill') {
          var p = F51Natural.p;
          checks['开始挥剑前仍在线生存'] = living(p);
          checks['步行流程已完成且未中止'] = F51Natural.walkDone && !F51Natural.aborted;
          if (!checks['开始挥剑前仍在线生存'] || !checks['步行流程已完成且未中止']) { notes['中止原因'] = F51Natural.errors; throw Error('玩家状态或步行流程不满足攻击条件'); }
          F51Natural.combat = true;
          // 步行后刷新一次自然目标；只保留仍存活、来源仍有效的目标。
          addTargets();
          F51Natural.targets = F51Natural.targets.filter(t => sourceZombie(t.mob));
          checks['找到三只NATURAL僵尸'] = F51Natural.targets.length >= 3;
          if (!checks['找到三只NATURAL僵尸']) throw Error('局部范围未找到三只自然僵尸');
          // 只保留真实自然来源目标，按扫描顺序击杀；目标自身不做任何预处理。
          F51Natural.targets = F51Natural.targets.slice(0, 3);
          F51Natural.kills = [];
          attackTargets(0);
          checks['挥剑流程已启动'] = true;
          notes['攻击方式'] = '真实 ServerPlayer.attack；至少间隔12 tick并等待攻击冷却，战斗不补血；未修改目标血量、AI或无敌时间。';
        } else if (phase === 'finish') {
          var p = F51Natural.p;
          var progress = p ? XHTrial.progress(p, 1) : {kills: 0, required: 3, exploration: false, completed: false};
          checks['攻击流程完成且无中止'] = F51Natural.done && !F51Natural.aborted;
          checks['三个不同目标均被攻击'] = F51Natural.targets.length === 3 && F51Natural.targets.every(t => F51Natural.kills.some(k => k.id === t.id));
          checks['三次玩家攻击均对自然僵尸造成伤害'] = F51Natural.kills.length > 0 &&
            F51Natural.kills.every(x => Number.isFinite(x.before) && Number.isFinite(x.after) && x.after < x.before);
          checks['自然僵尸三杀计数达到三'] = Number(progress.kills) === 3;
          checks['真实步行探索凭证已记录'] = !!progress.exploration;
          checks['自然试炼完整完成'] = !!progress.completed;
          checks['结束前玩家仍在线生存'] = !!p && server.getPlayerList().getPlayers().contains(p) &&
            !p.isCreative() && !p.isSpectator() && !p.isDeadOrDying();
          notes['试炼进度'] = progress;
          notes['攻击记录'] = F51Natural.kills;
          notes['异步记录'] = F51Natural.errors;
          notes['步行完成步数'] = F51Natural.walkStep;
          notes['目标来源'] = F51Natural.targets.map(function (t) {
            return {id: t.id, pos: [t.x, t.y, t.z]};
          });
          notes['边界'] = '自然生成来自测试世界原生刷怪；隔离玩家预置装备并在战斗前持续补血，战斗不补血；目标未改血量/AI/无敌；不代表自然主档资格、完整晋升、真实客户端或长期玩法。';
          F51Natural.hb.active = false;
          F51Natural.aborted = true; // 终态后禁止未完成的定时攻击继续执行。
          if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p);
          F51Natural.forced.forEach(row => row[0].setChunkForced(row[1], row[2], false));
          notes['清理'] = LDTest.cleanup(server);
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        notes['异常记录'] = F51Natural.errors;
        if (F51Natural.hb) F51Natural.hb.active = false;
        try { LDTest.cleanup(server); } catch (_) {}
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
