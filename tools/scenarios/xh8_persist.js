// PHASES: run
// 同UUID原生玩家在两个Java进程间保存已付行程，再完成并重登核防重复。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, checks = {}, notes = {}, error = '', p = null;
      var uuid = Java.loadClass('java.util.UUID').fromString('7c82adc1-1c48-4ef5-a060-344f2d9a4ab1');
      var original = JSON.parse(JSON.stringify(LDServices.cfg));
      function balance() { return Number(LDShop.balance(LDShop.snapshot(p))); }
      try {
        var carrier = LDTest.online(server, {stayInWorld: true});
        var profile = new (Java.loadClass('com.mojang.authlib.GameProfile'))(uuid, 'LDXH8Disk');
        p = LDTest.player(server, 'LDXH8Disk', profile); p.connection = carrier.connection;
        var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
        server.getPlayerList().placeNewPlayer(carrier.connection.getConnection(), p, Cookie.createInitial(profile, false));
        p.initInventoryMenu(); p.persistentData.putBoolean('ld_hub_seen', true);
        var world = server.overworld(), receipt = LDServices.receipt(p);
        if (!p.persistentData.getBoolean('xh8_disk_saved')) {
          p.getInventory().clearContent(); LDSkillFeedback.check(p);
          var beforeTrade = balance(), order = LDShop.cfg.orders.grain;
          p.give(Item.of(order.item, order.count));
          LDGui.open(p, 'orders');
          var slot = LDShop.todayOrders(p).indexOf('grain');
          p.containerMenu.clicked((1 + Math.floor(slot / 7)) * 9 + 1 + slot % 7, 0,
            Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP, p);
          p.doCloseContainer();
          checks['独立原生菜单真实交货与账本收款一致'] = balance() === beforeTrade + order.pay &&
            LDShop.getLedger().players[String(uuid)].used.grain === 1;
          var spawn = world.getSharedSpawnPos(), x = spawn.getX() + 26, z = spawn.getZ() + 26;
          world.getBlock(x, 220, z).set('minecraft:stone');
          world.getBlock(x, 221, z).set('minecraft:air'); world.getBlock(x, 222, z).set('minecraft:air');
          LDServices.cfg.services.public_spawn.destination = {type: 'fixed', dim: 'minecraft:overworld', x: x, y: 221, z: z};
          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](world, x + 5.5, 221, z + 0.5, 0, 0);
          var inventory = LDShop.snapshot(p); LDShop.money(inventory, 100 - LDShop.balance(inventory)); LDShop.apply(p, inventory);
          var request = LDServices.quote(p, 'public_spawn');
          p.persistentData.putBoolean('xh8_disk_saved', true);
          LDShop.transact(server, p, 'service', request.id);
          checks['原生保存已扣费80余额及paid凭证'] = balance() === 80 && LDServices.receipt(p).state === 'paid';
          notes['阶段'] = '写入后须留存隔离世界，用新Java进程读档';
        } else {
          checks['新Java进程原生读回已付凭证与80铜'] = receipt && receipt.state === 'paid' && balance() === 80;
          var point = receipt.destination;
          LDServices.cfg.services.public_spawn.destination = {type: 'fixed', dim: point.dim, x: Math.floor(point.x), y: point.y, z: Math.floor(point.z)};
          LDServices.confirm(p, receipt.id);
          checks['重启后真实续行不重扣且完成'] = balance() === 80 && LDServices.receipt(p).state === 'delivered' && Math.abs(p.getX() - point.x) < 0.01;
          p = LDTest.relogin(server, p);
          checks['完成凭证与余额真实重登保持'] = balance() === 80 && LDServices.receipt(p).state === 'delivered';
          LDServices.confirm(p, receipt.id);
          checks['重登后同令牌重复确认不再次扣费'] = balance() === 80 && !LDShop.getLedger().pending[String(uuid)];
          notes['阶段'] = '跨Java读档、续行及完成后真实重登';
        }
        notes['UUID'] = String(uuid); notes['余额'] = balance(); notes['收据'] = LDServices.receipt(p);
      } catch (err) { error = String(err); }
      finally {
        Object.assign(LDServices.cfg, original);
        if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p);
        notes['清理'] = LDTest.cleanup(server);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    })
)));
