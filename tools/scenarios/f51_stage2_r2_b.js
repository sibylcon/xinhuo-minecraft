// PHASES: wait:120,run
// F51 阶段2 R2-B：同一 UUID 新 JVM 读回 6 阶/收据/强化 NBT；真实服务菜单进资源世界，
// 真实破坏/放置/床/设家保护，真实委托菜单交付，真实回公共出生点。
var F51Stage2R2B = {checks: {}, notes: {}, error: ''};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = F51Stage2R2B.checks, notes = F51Stage2R2B.notes, error = '', p = null;
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var FTBE = Java.loadClass('dev.ftb.mods.ftbessentials.util.FTBEPlayerData');
      var BedBlock = Java.loadClass('net.minecraft.world.level.block.BedBlock');
      var BedPart = Java.loadClass('net.minecraft.world.level.block.state.properties.BedPart');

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
        while (left > 0) {
          var take = Math.min(64, left);
          q.getInventory().add(Item.of(id, take));
          left -= take;
        }
      }
      function giveCoins(q, copper) {
        var gold = Math.floor(Number(copper) / 100), rem = Number(copper) % 100;
        if (gold > 0) give(q, 'lightmanscurrency:coin_gold', gold);
        if (rem > 0) give(q, 'lightmanscurrency:coin_copper', rem);
      }
      function balance(q) { return Number(LDShop.balance(LDShop.snapshot(q))); }
      function homes() {
        var out = [], opt = FTBE.getOrCreate(p);
        if (!opt.isPresent()) throw Error('家数据不可用');
        var stream = opt.get().homeManager().destinations();
        try {
          var it = stream.iterator();
          while (it.hasNext()) {
            var e = it.next(), t = e.destination().write();
            out.push({name: String(e.name()), dim: String(t.getString('dim'))});
          }
        } finally { stream.close(); }
        return out;
      }
      function service(key, slot) {
        var before = balance(p), cost = Number(LDServices.preview(p, key).cost);
        LDGui.open(p, 'services');
        req('service_' + key + '_slot', String(Menus.slotItem(p, slot).id) !== 'minecraft:air');
        Menus.click(p, slot, 0, Click.PICKUP);
        req('service_' + key + '_confirm', String(Menus.slotItem(p, 29).id) === 'minecraft:lime_dye');
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        notes['service_' + key] = {before: before, cost: cost, after: balance(p), dim: String(p.serverLevel().dimension)};
        return cost;
      }
      function teleport(x, y, z) {
        p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](p.serverLevel(), x, y, z, 0, 0);
      }

      try {
        if (phase !== 'run') throw Error('未知阶段: ' + phase);
        LDShop.load(server);
        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        var conn = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var gp = new GP(UUID.fromString('a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d'), 'R2Stage2');
        p = LDTest.player(server, 'R2Stage2', gp);
        server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(gp, false));
        p.setGameMode(GameType.SURVIVAL);
        p.persistentData.putBoolean('ld_hub_seen', true);

        var resLv0 = XHResourceWorld.findResourceLevel(server);
        var preY = resLv0 ? XHResourceWorld.ensureReady(resLv0) : null;
        notes.prewarm = {tick: Number(server.tickCount), ready: preY !== null, y: preY,
          chunkLoaded: resLv0 ? resLv0.getChunkSource().hasChunk(0, 0) : false};
        req('prewarm_ready', preY !== null);

        // 新 JVM 读回：6 阶、3–6 收据、强化 +6、无待核事务。
        var swordLevel = -1, swordSlot = -1;
        for (var i = 0; i < 36; i++) {
          var st = p.getInventory().getItem(i);
          if (!st.isEmpty() && String(st.id) === 'minecraft:diamond_sword') {
            swordSlot = i; swordLevel = Number(LDQuench.level(server, st));
          }
        }
        var receipts = {};
        [3, 4, 5, 6].forEach(function (t) {
          var ev = p.persistentData.getCompound('ld_civilization_evidence').getCompound(String(t));
          var pay = ev.getCompound('payment');
          receipts[t] = {committed: pay.getBoolean('committed'), receipt: String(pay.getString('receipt'))};
        });
        notes.reload = {uuid: String(p.uuid), stage: Number(LDLevel.stage(p)), level: Number(LDLevel.level(p)), balance: balance(p),
          swordSlot: swordSlot, swordLevel: swordLevel, receipts: receipts, pending: LDShop.hasPending(p)};
        req('reload_uuid', String(p.uuid) === 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d');
        req('reload_stage_6', Number(LDLevel.stage(p)) === 6);
        req('reload_evidence_3_6', [3, 4, 5, 6].every(function (t) { return LDLevel.validStageEvidence(p, t); }));
        req('reload_receipt_3_6', [3, 4, 5, 6].every(function (t) { return receipts[t].committed && receipts[t].receipt.length > 0; }));
        req('reload_sword_6', swordLevel === 6);
        req('reload_no_pending', !LDShop.hasPending(p));

        // 真实服务菜单进入资源世界。
        var resourceCost = service('resource_world', 25);
        req('resource_arrived', String(p.serverLevel().dimension) === 'liandong:resource');
        req('resource_paid', balance(p) === notes['service_resource_world'].before - resourceCost);
        var resLv = p.serverLevel(), y = Math.floor(p.getY());
        req('resource_center_floor', String(resLv.getBlockState(new Pos(0, y - 1, 0)).id) === 'minecraft:stone_bricks');

        // 真实破坏/放置：中心保护区拒绝，外围允许。
        var centerFloor = new Pos(0, y - 1, 0);
        p.gameMode.destroyBlock(centerFloor);
        req('resource_center_break_blocked', String(resLv.getBlockState(centerFloor).id) === 'minecraft:stone_bricks');
        clearInv(p);
        give(p, 'minecraft:stone', 4);
        p.getInventory().selected = 0;
        var placeHit = new Hit(new Vec3(1.5, y - 1, 1.5), Dir.UP, new Pos(1, y - 1, 1), false);
        p.gameMode.useItemOn(p, resLv, p.getMainHandItem(), Hand.MAIN_HAND, placeHit);
        req('resource_center_place_blocked', resLv.getBlockState(new Pos(1, y, 1)).isAir());

        teleport(18.5, y, 0.5);
        var outer = new Pos(20, y, 0);
        resLv.setBlockAndUpdate(outer, Blocks.STONE.defaultBlockState());
        p.gameMode.destroyBlock(outer);
        req('resource_outer_break_allowed', resLv.getBlockState(outer).isAir());
        teleport(0.5, y, 0.5);

        // 真实床使用被拒；真实菜单设家被拒。
        var bedFloor = new Pos(18, y - 1, 0);
        resLv.setBlockAndUpdate(bedFloor, Blocks.STONE.defaultBlockState());
        resLv.setBlockAndUpdate(new Pos(18, y, 0), Blocks.RED_BED.defaultBlockState().setValue(BedBlock.FACING, Dir.NORTH).setValue(BedBlock.PART, BedPart.FOOT));
        resLv.setBlockAndUpdate(new Pos(18, y, -1), Blocks.RED_BED.defaultBlockState().setValue(BedBlock.FACING, Dir.NORTH).setValue(BedBlock.PART, BedPart.HEAD));
        teleport(18.5, y, 0.5);
        p.getInventory().setItem(0, Item.of('minecraft:air'));
        p.getInventory().selected = 0;
        p.gameMode.useItemOn(p, resLv, p.getMainHandItem(), Hand.MAIN_HAND,
          new Hit(new Vec3(18.5, y + 0.5, 0.5), Dir.UP, new Pos(18, y, 0), false));
        req('resource_bed_use_blocked', p.getRespawnPosition() == null);

        var homesBefore = homes().length;
        LDGui.open(p, 'homes');
        Menus.click(p, 10, 0, Click.PICKUP);
        Menus.click(p, 24, 0, Click.PICKUP);
        p.doCloseContainer();
        var homesAfter = homes().length;
        notes.homes = {before: homesBefore, after: homesAfter};
        req('resource_sethome_blocked', homesAfter === homesBefore);
        req('resource_bed_static_off', !resLv.dimensionType().bedWorks() && !resLv.dimensionType().respawnAnchorWorks());

        // 真实委托菜单交一条中期可再生订单。
        clearInv(p);
        giveCoins(p, 10);
        LDGui.open(p, 'orders');
        var today = LDShop.todayOrders(p), mids = ['nether_quartz', 'blaze_rod', 'glowstone_dust', 'cloggrum_ingot', 'ironwood_ingot', 'nether_wart'];
        var idx = -1;
        for (var j = 0; j < today.length; j++) if (mids.indexOf(String(today[j])) >= 0) { idx = j; break; }
        if (idx < 0) {
          checks['mid_order_available'] = false;
          notes.mid_order = 'none today';
          p.doCloseContainer();
        } else {
          var key = String(today[idx]), order = LDShop.cfg.orders[key];
          give(p, order.item, Number(order.count));
          var slot = 1 + (idx % 7) + (1 + Math.floor(idx / 7)) * 9;
          var menuItem = Menus.slotItem(p, slot);
          req('mid_order_slot', String(menuItem.id) === String(order.item));
          var sellBefore = balance(p);
          Menus.click(p, slot, 0, Click.PICKUP);
          p.doCloseContainer();
          var sellAfter = balance(p);
          req('mid_order_paid', sellAfter === sellBefore + Number(order.pay));
          req('mid_order_consumed', countInv(p, order.item) === 0);
          LDGui.open(p, 'orders');
          Menus.click(p, slot, 0, Click.PICKUP);
          p.doCloseContainer();
          req('mid_order_no_dup', balance(p) === sellAfter);
          notes.mid_order = {key: key, pay: Number(order.pay), before: sellBefore, after: sellAfter};
        }

        // 真实服务菜单回公共出生点。
        giveCoins(p, 200);
        var spawnCost = service('public_spawn', 10);
        req('public_spawn_arrived', String(p.serverLevel().dimension) === 'minecraft:overworld');
        req('public_spawn_paid', balance(p) === notes['service_public_spawn'].before - spawnCost);
      } catch (err) {
        error = String(err) + '\n' + String(err.stack || '');
      }
      try {
        if (p && server.getPlayerList().getPlayers().contains(p)) p.doCloseContainer();
        if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p);
        notes.cleanup = LDTest.cleanup(server);
        checks['cleanup'] = notes.cleanup.length === 0;
      } catch (err) { error += '\n清理:' + String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
