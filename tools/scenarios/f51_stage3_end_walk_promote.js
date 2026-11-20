// PHASES: setup,wait:40,run
// F51 阶段3真实末地步行：隔离平台、服务器接受移动包、末地试炼收据与7阶真实菜单晋升。
var F51Stage3EndWalk = {checks: {}, notes: {}, error: '', active: true, walkDone: false, steps: 0, p: null, conn: null, plat: null, keepSeen: {}, posSeen: {}};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = F51Stage3EndWalk.checks, notes = F51Stage3EndWalk.notes, p = F51Stage3EndWalk.p;
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var OutKeepAlive = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
      var InKeepAlive = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
      var PositionPacket = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
      var AcceptTeleport = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
      var BundlePacket = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');

      function req(name, ok) { checks[name] = !!ok; if (!ok) throw Error('断言失败: ' + name); }
      function countInv(q, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var st = q.getInventory().getItem(i);
          if (!st.isEmpty() && String(st.id) === id) n += Number(st.getCount());
        }
        return n;
      }
      function clearInv(q) { q.getInventory().clearContent(); q.getInventory().setItem(40, Item.of('minecraft:air')); }
      function give(q, id, n) {
        var left = Number(n);
        while (left > 0) { var take = Math.min(64, left); q.getInventory().add(Item.of(id, take)); left -= take; }
      }
      function giveCoins(q, copper) {
        var gold = Math.floor(Number(copper) / 100), rem = Number(copper) % 100;
        if (gold > 0) give(q, 'lightmanscurrency:coin_gold', gold);
        if (rem > 0) give(q, 'lightmanscurrency:coin_copper', rem);
      }
      function balance(q) { return Number(LDShop.balance(LDShop.snapshot(q))); }
      function setStage(q, stage, level) {
        var need = LDLevel.requiredXp(level);
        q.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        q.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        q.persistentData.putLong('ld_growth_xp', need);
        q.persistentData.putLong('ld_growth_retained_xp', need);
        var civ = q.persistentData.getCompound('ld_civilization');
        civ.putInt('version', LDLevel.cfg.civilization.version); civ.putInt('stage', stage); civ.putInt('verified_max', stage);
        q.persistentData.put('ld_civilization', civ); LDLevel.refresh(q);
      }
      function markResearch(q, id) {
        var root = q.persistentData.getCompound('ld_research'), proof = root.getCompound(id);
        proof.putBoolean('completed', true); proof.putInt('version', LDLevel.cfg.civilization.version);
        proof.putString('player', String(q.uuid)); proof.putString('research', id);
        proof.putString('kind', LDLevel.cfg.growth.evidence_kind); proof.putString('receipt', 'xh7:end_walk_' + id);
        root.put(id, proof); q.persistentData.put('ld_research', root);
      }
      function platform(level) {
        var y = 180, out = [];
        for (var x = 0; x <= 64; x++) for (var z = -1; z <= 1; z++) {
          var pos = new Pos(x, y - 1, z);
          level.setBlockAndUpdate(pos, Blocks.STONE_BRICKS.defaultBlockState());
          level.setBlockAndUpdate(pos.above(), Blocks.AIR.defaultBlockState());
          level.setBlockAndUpdate(pos.above().above(), Blocks.AIR.defaultBlockState());
          out.push(pos);
        }
        return {y: y, blocks: out};
      }
      function clearPlatform(level, plat) {
        plat.blocks.forEach(function (pos) {
          level.setBlockAndUpdate(pos, Blocks.AIR.defaultBlockState());
          level.setBlockAndUpdate(pos.above(), Blocks.AIR.defaultBlockState());
          level.setBlockAndUpdate(pos.above().above(), Blocks.AIR.defaultBlockState());
        });
      }
      function syncPackets() {
        var keepSeen = F51Stage3EndWalk.keepSeen, posSeen = F51Stage3EndWalk.posSeen;
        function scan(packet) {
          if (packet instanceof OutKeepAlive) {
            var keepKey = String(packet.getId());
            if (!keepSeen[keepKey]) { keepSeen[keepKey] = true; p.connection.handleKeepAlive(new InKeepAlive(packet.getId())); }
          } else if (packet instanceof PositionPacket) {
            var posKey = String(packet.getId());
            if (!posSeen[posKey]) { posSeen[posKey] = true; p.connection.handleAcceptTeleportPacket(new AcceptTeleport(packet.getId())); }
          } else if (packet instanceof BundlePacket) {
            var bundle = packet.subPackets().iterator();
            while (bundle.hasNext()) scan(bundle.next());
          }
        }
        var iterator = F51Stage3EndWalk.conn.channel().outboundMessages().iterator();
        while (iterator.hasNext()) scan(iterator.next());
      }
      function walk(level, plat) {
        var step = 0, total = 320;
        function frame() {
          if (!F51Stage3EndWalk.active) return;
          try {
            syncPackets();
            if (!p || !p.isAlive() || !server.getPlayerList().getPlayers().contains(p)) throw Error('玩家离线或死亡');
            var x = Number(p.getX()) + 0.2, z = 0.5;
            p.connection.handleMovePlayer(new Move(x, plat.y, z, true));
            if (Math.abs(Number(p.getX()) - x) > 0.15) throw Error('服务器未接受末地步行');
            step++; F51Stage3EndWalk.steps = step;
            if (step < total) server.scheduleInTicks(1, frame);
            else { F51Stage3EndWalk.walkDone = true; F51Stage3EndWalk.active = false; }
          } catch (err) {
            F51Stage3EndWalk.error = String(err) + '\n' + String(err.stack || '');
            F51Stage3EndWalk.active = false;
          }
        }
        server.scheduleInTicks(20, frame);
      }

      function clean() {
        F51Stage3EndWalk.pulseActive = false;
        F51Stage3EndWalk.active = false;
        if (F51Stage3EndWalk.plat) {
          try { clearPlatform(server.getLevel('minecraft:the_end'), F51Stage3EndWalk.plat); } catch (_) {}
          F51Stage3EndWalk.plat = null;
        }
        if (F51Stage3EndWalk.p && server.getPlayerList().getPlayers().contains(F51Stage3EndWalk.p))
          server.getPlayerList().remove(F51Stage3EndWalk.p);
        notes.cleanup = LDTest.cleanup(server);
      }

      try {
        if (phase === 'setup') {
          LDShop.load(server);
          var level = server.getLevel('minecraft:the_end');
          if (!level) throw Error('末地维度不可用');
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          F51Stage3EndWalk.conn = carrier.connection.getConnection();
          server.getPlayerList().remove(carrier);
          var gp = new GP(UUID.fromString('d1e2f3a4-b5c6-4d7e-8f90-11a2b3c4d5e6'), 'EndWalk');
          p = LDTest.player(server, 'EndWalk', gp);
          F51Stage3EndWalk.p = p;
          p.persistentData.putBoolean('ld_hub_seen', true);
          server.getPlayerList().placeNewPlayer(F51Stage3EndWalk.conn, p, Cookie.createInitial(gp, false));
          F51Stage3EndWalk.pulseActive = true;
          var pulse = function () {
            if (!F51Stage3EndWalk.pulseActive) return;
            try { syncPackets(); } catch (err) { F51Stage3EndWalk.error = String(err) + '\n' + String(err.stack || ''); F51Stage3EndWalk.active = false; return; }
            server.scheduleInTicks(20, pulse);
          };
          pulse();
          p.setGameMode(GameType.SURVIVAL);
          setStage(p, 6, 165);
          clearInv(p);
          F51Stage3EndWalk.plat = platform(level);
          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](level, 0.5, F51Stage3EndWalk.plat.y, 0.5, 0, 0);
          if (p.isChangingDimension()) p.hasChangedDimension();
          req('end_dim', String(p.serverLevel().dimension) === 'minecraft:the_end');
          req('stage_6', LDLevel.stage(p) === 6);
          var fight = level.getDragonFight();
          notes.fight = {exists: !!fight, state: fight ? {dragonKilled: !!fight.saveData().dragonKilled(), hasUuid: fight.saveData().dragonUUID().isPresent()} : null};
          walk(level, F51Stage3EndWalk.plat);
        } else if (phase === 'run') {
          F51Stage3EndWalk.pulseActive = false;
          if (F51Stage3EndWalk.error) throw Error(F51Stage3EndWalk.error);
          if (!F51Stage3EndWalk.walkDone) throw Error('等待后末地步行未完成');
          notes.walkState = {steps: F51Stage3EndWalk.steps, dimension: String(p.serverLevel().dimension), position: [Number(p.getX()), Number(p.getY()), Number(p.getZ())], tick: Number(server.tickCount)};
          var trial = XHTrial.progress(p, 7);
          req('end_walk_receipt', trial.completed);
          var rule = LDLevel.cfg.civilization.promotions['7'];
          markResearch(p, rule.research_any[0]);
          rule.items.forEach(function (item) { give(p, item.id, item.count); });
          giveCoins(p, rule.coins + 50);
          LDGui.open(p, 'promotion');
          var before = balance(p);
          req('promo_7_button', String(Menus.slotItem(p, 29).id) === 'minecraft:lime_dye');
          Menus.click(p, 29, 0, Click.PICKUP);
          req('promo_7_stage', LDLevel.stage(p) === 7);
          req('promo_7_balance', balance(p) === before - rule.coins);
          req('promo_7_items', rule.items.every(function (item) { return countInv(p, item.id) === 0; }));
          req('promo_7_evidence', LDLevel.validStageEvidence(p, 7));
          req('promo_7_no_pending', !LDShop.hasPending(p));
          notes.final = {stage: LDLevel.stage(p), level: LDLevel.level(p), trial: trial};
        } else throw Error('未知阶段: ' + phase);
      } catch (err) {
        F51Stage3EndWalk.error = String(err) + '\n' + String(err.stack || '');
        F51Stage3EndWalk.active = false;
      } finally {
        if (phase === 'run' || F51Stage3EndWalk.error) clean();
      }
      if (phase === 'run') checks.cleanup = Array.isArray(notes.cleanup) && notes.cleanup.length === 0;
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: F51Stage3EndWalk.error});
      return 1;
    }))));
