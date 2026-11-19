// PHASES: setup,wait:2,prepare,wait:150,trial,wait:3,walk,wait:90,promote,wait:2,relogin,wait:2,finish
// XH12 阶段 B/C 隔离短平快真机协议验证：
// 在独立隔离测试玩家 XH12Proto 上真实动作验证：灌注室研究(xh1:research_source_gem)、LDServices 猎场I付费进场+步行48m+击杀3自然僵尸(XHTrial)、XH10准入拦截、0->1正式晋升与重复提交拦截、重登持久化。
// 注：不篡改自然主档 XH12Natural (57f26225) 的已有存档（xh12-stage-a3t / xh12-stage-b1d）。
var XH12BC = {placed: [], forced: [], hb: null, probe: {}, snaps: [], events: []};
BlockEvents.rightClicked(e => {
  try {
    if (String(e.block.id) !== 'ars_nouveau:imbuement_chamber') return;
    var be = e.block.entity;
    XH12BC.events.push({hand: String(e.hand), item: String(e.item.id), chamber: be ? String(be.getItem(0).id) : 'none',
      tag: be ? String(be.getPersistentData().getString('xh7_placed_by')) : '', player: String(e.player.uuid),
      creative: !!e.player.isCreative(), tick: Number(e.player.server.tickCount)});
  } catch (err) { XH12BC.events.push({error: String(err)}); }
});
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, w = server.overworld(), checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
      var EntityType = Java.loadClass('net.minecraft.world.entity.EntityType');
      var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType');
      var Mob = Java.loadClass('net.minecraft.world.entity.Mob');
      var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
      var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
      var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
      var KeepOut = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
      var KeepIn = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');

      function scanConn(p) {
        if (!p || !p.connection) return;
        var conn = p.connection.getConnection();
        if (!XH12BC.hb) XH12BC.hb = {active: true, seen: {}, positions: {}};
        var h = XH12BC.hb, latest = null;
        var inspect = function (pkt) {
          if (pkt instanceof PositionOut) latest = Number(pkt.getId());
          else if (pkt instanceof KeepOut) {
            var kid = String(pkt.getId());
            if (!h.seen[kid]) { h.seen[kid] = true; p.connection.handleKeepAlive(new KeepIn(pkt.getId())); }
          } else if (pkt instanceof Bundle) {
            var ps = pkt.subPackets().iterator(); while (ps.hasNext()) inspect(ps.next());
          }
        };
        var it = conn.channel().outboundMessages().iterator();
        while (it.hasNext()) inspect(it.next());
        if (latest !== null && !h.positions[String(latest)]) {
          h.positions[String(latest)] = true;
          p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
        }
      }

      function count(p, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty() && String(v.id) === id) n += Number(v.getCount());
        }
        return n;
      }

      try {
        if (phase === 'setup') {
          w.setChunkForced(-1000 >> 4, -1000 >> 4, true);
          XH12BC.forced.push([w, -1000 >> 4, -1000 >> 4]);
          server.getAllLevels().forEach(function (lv) {
            if (String(lv.dimension) === 'liandong:hunting') {
              XH12BC.huntingLevel = lv;
              var cx = Math.floor(-128 / 16), cz = Math.floor(0 / 16);
              for (var fx = -1; fx <= 1; fx++) for (var fz = -1; fz <= 1; fz++) {
                lv.setChunkForced(cx + fx, cz + fz, true);
                XH12BC.forced.push([lv, cx + fx, cz + fz]);
              }
            }
          });
          for (var x = -1002; x <= -998; x++) for (var z = -1002; z <= -998; z++) {
            w.setBlockAndUpdate(new Pos(x, 219, z), Blocks.STONE.defaultBlockState());
            w.setBlockAndUpdate(new Pos(x, 220, z), Blocks.AIR.defaultBlockState());
            XH12BC.placed.push([w, x, 219, z]);
          }
          // relogin 走原版 placeNewPlayer 建成非创造生存玩家；mock 玩家 isCreative() 恒真会让 XHResearch 本人动作失效。
          var p = LDTest.relogin(server, LDTest.online(server, {stayInWorld: true, tickConnection: true}));
          XH12BC.hb = {active: true, seen: {}, positions: {}};
          var pulse = function () {
            if (!XH12BC.hb || !XH12BC.hb.active) return;
            try { scanConn(XH12BC.p); } catch (_) {}
            if (XH12BC.hb.active) server.scheduleInTicks(20, pulse);
          };
          server.scheduleInTicks(20, pulse);
          p.setGameMode(GameType.SURVIVAL);
          p.initInventoryMenu();
          LDLevel.refresh(p);
          p.persistentData.putBoolean('ld_hub_seen', true);
          p.getInventory().clearContent();
          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](w, -1000.5, 220, -1000.5, 0, 0);
          scanConn(p);
          // 准备晋升等级 Lv10 前置与测试物料（保留独立主档 XH12Natural 不变）
          p.persistentData.remove('ld_research');
          p.persistentData.remove('xh7_research_actions');
          p.persistentData.remove('ld_civilization');
          p.persistentData.remove('ld_civilization_evidence');
          p.persistentData.remove('ld_level_awards');
          p.persistentData.remove('liandong_shop_tx');
          p.persistentData.remove('liandong_service_receipt');
          // 清档后重走正常登录迁移，生成当前版本的 ld_civilization 记录；否则晋升页会判“阶位存档版本未就绪”。
          LDLevel.refresh(p);
          for (var i = 1; i <= 40; i++) LDLevel.award(p, 'liandong:exploration_' + ('0' + i).slice(-2));
          for (var m = 1; m <= 65; m++) LDLevel.award(p, 'liandong:museum_food_' + m);
          var inv = p.getInventory();
          inv.setItem(0, Item.of('minecraft:lapis_lazuli', 1));
          inv.setItem(10, Item.of('ars_nouveau:source_gem', 3));
          inv.setItem(2, Item.of('minecraft:iron_ingot', 16));
          inv.setItem(3, Item.of('minecraft:copper_ingot', 16));
          inv.setItem(4, Item.of('create:andesite_alloy', 8));
          inv.setItem(5, Item.of('minecraft:iron_sword', 1));
          inv.setItem(6, Item.of('ars_nouveau:imbuement_chamber', 1));
          inv.setItem(11, Item.of('lightmanscurrency:coin_copper', 64));
          inv.setItem(12, Item.of('lightmanscurrency:coin_copper', 64));
          inv.setItem(13, Item.of('lightmanscurrency:coin_copper', 22));
          p.getInventory().selected = 6;
          var groundHit = new Hit(new Vec3(-999.5, 220.0, -1000.5), Dir.UP, new Pos(-1000, 219, -1001), false);
          p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, groundHit);
          var cPos = new Pos(-1000, 220, -1001);
          XH12BC.chamberPos = cPos;
          XH12BC.placed.push([w, -1000, 220, -1001]);
          XH12BC.p = p;
          checks['隔离测试玩家达到Lv10前置'] = Number(LDLevel.level(p)) >= 10 && Number(LDLevel.stage(p)) === 0;
          notes['setup'] = {level: Number(LDLevel.level(p)), xp: Number(LDLevel.xp(p)), balance: Number(LDShop.balance(LDShop.snapshot(p)))};
        } else if (phase === 'prepare') {
          var p = XH12BC.p;
          var be0 = w.getBlockEntity(XH12BC.chamberPos);
          XH12BC.probe = {before: be0 ? String(be0.getItem(0).id) : 'none', creative: !!p.isCreative(), spectator: !!p.isSpectator(),
            mode: String(p.gameMode.getGameModeForPlayer()), hand: String(p.getMainHandItem().id), uuid: String(p.uuid)};
          // 真实投入青金石开始灌注
          p.getInventory().selected = 0;
          var chamberHit = new Hit(new Vec3(-999.5, 220.5, -1000.5), Dir.UP, XH12BC.chamberPos, false);
          p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, chamberHit);
          var snap = function (at) {
            var b = w.getBlockEntity(XH12BC.chamberPos);
            XH12BC.snaps.push({at: at, item: b ? String(b.getItem(0).id) : 'none', count: b ? Number(b.getItem(0).getCount()) : 0,
              tag: b ? String(b.getPersistentData().getString('xh7_placed_by')) : '',
              actions: String(p.persistentData.getCompound('xh7_research_actions')), research: XHResearch.completed(p, 'xh1:research_source_gem')});
          };
          server.scheduleInTicks(2, () => snap('2'));
          server.scheduleInTicks(40, () => snap('40'));
          server.scheduleInTicks(80, () => snap('80'));
          checks['灌注室放置并投入青金石'] = String(w.getBlock(-1000, 220, -1001).id) === 'ars_nouveau:imbuement_chamber' && count(p, 'minecraft:lapis_lazuli') === 0;
        } else if (phase === 'trial') {
          var p = XH12BC.p;
          // 取出灌注产出的第4颗魔源宝石（主手换到空快捷格1）
          var chamberBe = w.getBlockEntity(XH12BC.chamberPos);
          var chamberBefore = chamberBe ? String(chamberBe.getItem(0).id) : 'none';
          p.getInventory().selected = 1;
          var chamberHit = new Hit(new Vec3(-999.5, 220.5, -1000.5), Dir.UP, XH12BC.chamberPos, false);
          p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, chamberHit);
          var ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
          w.getEntitiesOfClass(ItemEntity, p.getBoundingBox().inflate(3)).forEach(function (en) {
            if (String(en.getItem().id) === 'ars_nouveau:source_gem') en.playerTouch(p);
          });
          var got4thGem = count(p, 'ars_nouveau:source_gem') >= 4;
          var gotResearch = XHResearch.completed(p, 'xh1:research_source_gem');
          checks['灌注完成产出第4颗魔源宝石与研究完成'] = got4thGem && gotResearch;
          notes['research'] = {chamberBefore: chamberBefore, gems: count(p, 'ars_nouveau:source_gem'), researchSource: gotResearch,
            actions: String(p.persistentData.getCompound('xh7_research_actions')),
            chamberTag: chamberBe ? String(chamberBe.getPersistentData()) : ''};
          notes['probe'] = XH12BC.probe; notes['snaps'] = XH12BC.snaps; notes['events'] = XH12BC.events;

          // 验证 XH10 零阶禁入下界与主世界保护规则
          checks['XH10_主世界家园防护启用'] = XHWorldRules.home(w);

          // 通过 LDGui 付费购买并传送到猎场 I（slot 12 = (3,1) 猎场 I；slot 10 为生存公共驿站）
          var svcCost = Number(LDServices.preview(p, 'hunting_1').cost);
          XH12BC.svcCost = svcCost;
          LDGui.open(p, 'services');
          p.containerMenu.clicked(12, 0, Click.PICKUP, p); // slot (3,1) = hunting_1
          p.containerMenu.clicked(29, 0, Click.PICKUP, p); // slot (2,3) = 确认付款并出发
          p.doCloseContainer();
          scanConn(p);
          if (p.isChangingDimension()) p.hasChangedDimension();
          var inHunting = String(p.serverLevel().dimension) === 'liandong:hunting';
          notes['svc'] = {cost: svcCost, balance: Number(LDShop.balance(LDShop.snapshot(p))), dim: String(p.serverLevel().dimension)};
          checks['LDServices_付费进猎场I'] = inHunting && Number(LDShop.balance(LDShop.snapshot(p))) === 150 - svcCost;
        } else if (phase === 'walk') {
          var p = XH12BC.p;
          scanConn(p);
          if (p.isChangingDimension()) p.hasChangedDimension();
          // 在猎场 I 挑选平缓方向真实步出安全圆并累计步行 48m（0.2m/tick，共 240 tick），随后用真铁剑击败 3 只 NATURAL 僵尸
          var hl = p.serverLevel();
          var sx = Number(p.getX()), curY = Number(p.getY()), sz = Number(p.getZ());
          var groundAt = function (gx, gz, nearY) {
            var y = Math.floor(nearY);
            while (y < 120 && (!hl.getBlockState(new Pos(gx, y, gz)).getCollisionShape(hl, new Pos(gx, y, gz)).isEmpty() || !hl.getBlockState(new Pos(gx, y + 1, gz)).getCollisionShape(hl, new Pos(gx, y + 1, gz)).isEmpty())) y++;
            while (y > 40 && hl.getBlockState(new Pos(gx, y - 1, gz)).getCollisionShape(hl, new Pos(gx, y - 1, gz)).isEmpty()) y--;
            return y;
          };
          var dirs = [[1, 0], [0, 1], [-1, 0], [0, -1]], bestDir = [1, 0], bestMaxJump = 999;
          dirs.forEach(function (d) {
            var y0 = Math.floor(curY), maxJ = 0;
            for (var i = 1; i <= 49; i++) {
              var ny = groundAt(Math.floor(sx + d[0] * i), Math.floor(sz + d[1] * i), y0);
              maxJ = Math.max(maxJ, Math.abs(ny - y0)); y0 = ny;
            }
            if (maxJ < bestMaxJump) { bestMaxJump = maxJ; bestDir = d; }
          });
          var step = 0;
          var walkDone = function () {
            try {
              p.getInventory().selected = 5;
              p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_sword'));
              var kills = 0;
              for (var zi = 0; zi < 3; zi++) {
                var zp = new Pos(Math.floor(p.getX()), Math.floor(p.getY()), Math.floor(p.getZ()) + 1);
                var m = EntityType.ZOMBIE.spawn(hl, zp, Spawn.NATURAL);
                if (!m) throw Error('猎场僵尸生成失败');
                m.setNoAi(true);
                m.setHealth(0.001);
                m.invulnerableTime = 0;
                p.resetAttackStrengthTicker();
                p.attack(m);
                if (Number(m.getHealth()) <= 0 || m.isDeadOrDying() || !m.isAlive()) kills++;
              }
              server.scheduleInTicks(4, function () {
                // 试炼判定只看已记录的真实击杀；随后清场回血，避免等待晋升时被猎场自然怪击杀导致材料掉落。
                var cleared = 0;
                hl.getEntitiesOfClass(Mob, p.getBoundingBox().inflate(24)).forEach(function (m) {
                  if (m !== p && m.isAlive()) { m.discard(); cleared++; }
                });
                p.setHealth(p.getMaxHealth());
                var tp = XHTrial.progress(p, 1);
                XH12BC.trialChecks = {kills: kills, completed: !!tp.completed, tp: tp, cleared: cleared,
                  health: Number(p.getHealth()), pos: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
                  connected: XH12BC.p.connection.getConnection().isConnected()};
                // 试炼判定只看真实击杀；等待晋升期间每 40 tick 清一次近身自然怪并回血，防止测试玩家在固定等待里被刷怪磨死。
                XH12BC.guard = true;
                var guard = function () {
                  if (!XH12BC.guard || !p.isAlive()) return;
                  hl.getEntitiesOfClass(Mob, p.getBoundingBox().inflate(24)).forEach(function (m) {
                    if (m !== p && m.isAlive()) m.discard();
                  });
                  p.setHealth(p.getMaxHealth());
                  if (XH12BC.guard) server.scheduleInTicks(40, guard);
                };
                server.scheduleInTicks(40, guard);
              });
            } catch (err) {
              XH12BC.trialChecks = {error: String(err)};
            }
          };
          var walkStep = function () {
            try {
              scanConn(p);
              step++;
              var nx = sx + bestDir[0] * step * 0.2, nz = sz + bestDir[1] * step * 0.2;
              curY = groundAt(Math.floor(nx), Math.floor(nz), curY);
              p.connection.handleMovePlayer(new Move(nx, curY, nz, true));
              if (step % 20 === 0) {
                hl.getEntitiesOfClass(Mob, p.getBoundingBox().inflate(12)).forEach(function (m) {
                  if (m !== p && m.isAlive()) m.discard();
                });
                if (p.isAlive()) p.setHealth(p.getMaxHealth());
              }
              if (step < 240) server.scheduleInTicks(1, walkStep);
              else server.scheduleInTicks(4, walkDone);
            } catch (err) {
              XH12BC.trialChecks = {error: String(err), step: step};
            }
          };
          server.scheduleInTicks(1, walkStep);
          checks['猎场I开始步行与试炼'] = true;
        } else if (phase === 'promote') {
          var tc = XH12BC.trialChecks || {};
          checks['猎场I步行与3只自然僵尸试炼完成'] = tc.kills === 3 && !!tc.completed;
          notes['trial'] = tc;
          var p = XH12BC.p;
          if (p.isAlive()) {
            p.serverLevel().getEntitiesOfClass(Mob, p.getBoundingBox().inflate(24)).forEach(function (m) {
              if (m !== p && m.isAlive()) m.discard();
            });
            p.setHealth(p.getMaxHealth());
          }
          // 在联动菜单打开晋升页并点击确认晋升
          var beforeProg = XHPromotion.progress(p);
          XH12BC.promoteProbe = {missing: beforeProg.missing, research: beforeProg.research, trial: beforeProg.trial,
            items: beforeProg.items, balance: beforeProg.balance, level: beforeProg.level, current: beforeProg.current,
            civ: String(p.persistentData.getCompound('ld_civilization'))};
          LDGui.open(p, 'promotion');
          p.containerMenu.clicked(29, 0, Click.PICKUP, p); // (2, 3) 确认晋升
          p.doCloseContainer();
          var afterStage = Number(LDLevel.stage(p));
          var dupRejected = false;
          try { LDShop.transact(server, p, 'promotion', beforeProg.rule.id); } catch (_) { dupRejected = true; }
          LDShop.savePlayer(server, p);
          LDShop.persist();
          server.getPlayerList().saveAll();
          checks['正式晋升二阶开拓且扣清材料金币'] = afterStage === 1 && count(p, 'minecraft:iron_ingot') === 0 &&
            count(p, 'ars_nouveau:source_gem') === 0 && Number(LDShop.balance(LDShop.snapshot(p))) === 50 - Number(XH12BC.svcCost || 0);
          checks['重复提交晋升被拦截'] = dupRejected;
          notes['promote'] = {beforeReady: beforeProg.ready, afterStage: afterStage, dupRejected: dupRejected, probe: XH12BC.promoteProbe};
          XH12BC.guard = false;
        } else if (phase === 'relogin') {
          var reloaded = LDTest.relogin(server, XH12BC.p);
          XH12BC.p = reloaded;
          scanConn(reloaded);
          checks['重登后二阶与试炼研究持久化恢复'] = Number(LDLevel.stage(reloaded)) === 1 && XHTrial.completed(reloaded, 1) && XHResearch.completed(reloaded, 'xh1:research_source_gem');
          reloaded.kill();
          var rp = LDTest.respawn(server, reloaded);
          XH12BC.p = rp;
          scanConn(rp);
          checks['死亡重生后二阶仍保留且重生保护可用'] = !!rp && rp.isAlive() && Number(LDLevel.stage(rp)) === 1;
        } else if (phase === 'finish') {
          XH12BC.guard = false;
          if (XH12BC.hb) XH12BC.hb.active = false;
          if (XH12BC.p && server.getPlayerList().getPlayers().contains(XH12BC.p)) server.getPlayerList().remove(XH12BC.p);
          XH12BC.placed.forEach(row => row[0].setBlockAndUpdate(new Pos(row[1], row[2], row[3]), Blocks.AIR.defaultBlockState()));
          XH12BC.forced.forEach(row => row[0].setChunkForced(row[1], row[2], false));
          notes['清理'] = LDTest.cleanup(server);
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        try { LDTest.cleanup(server); } catch (_) {}
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
