// PHASES: wait:30,run
// 只打开、关闭一次隔离工作台；等待期供本窗口附加只读异常栈采样，不合成、不交易。
ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario').then(
  event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(source => source.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var player = null, world = null, table = null;
      function check(name, ok) { checks[name] = !!ok; if (!ok) throw Error(name); }
      try {
        if (phase !== 'run') throw Error('未知阶段 ' + phase);
        var UUID = Java.loadClass('java.util.UUID');
        var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
        var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
        var Pos = Java.loadClass('net.minecraft.core.BlockPos');
        var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
        var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
        var Dir = Java.loadClass('net.minecraft.core.Direction');
        var BlockHit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
        var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
        var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
        var connection = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var profile = new Profile(UUID.fromString('60521ad6-2d8d-48b5-8d63-4fd125f79e6c'), 'DragonReceipt');
        player = LDTest.player(server, 'DragonReceipt', profile);
        server.getPlayerList().placeNewPlayer(connection, player, Cookie.createInitial(profile, false));
        world = player.serverLevel();
        var x = Math.floor(Number(player.getX())), y = Math.floor(Number(player.getY()));
        var z = Math.floor(Number(player.getZ()));
        for (var offset = 1; offset <= 3 && !table; offset++) {
          if (String(world.getBlock(x + offset, y, z).id) === 'minecraft:air') table = new Pos(x + offset, y, z);
        }
        check('空位可放临时工作台', !!table);
        world.getBlock(table.getX(), table.getY(), table.getZ()).set('minecraft:crafting_table');
        var hit = new BlockHit(new Vec(table.getX() + 0.5, table.getY() + 1, table.getZ() + 0.5), Dir.UP, table, false);
        player.gameMode.useItemOn(player, world, player.getMainHandItem(), Hand.MAIN_HAND, hit);
        check('工作台原生菜单打开', Number(Menus.slotCount(player)) === 46);
      } catch (err) { error = String(err) + '\n' + String(err.stack || ''); }
      try {
        if (player && server.getPlayerList().getPlayers().contains(player)) player.doCloseContainer();
        if (table && world) world.getBlock(table.getX(), table.getY(), table.getZ()).set('minecraft:air');
        if (player && server.getPlayerList().getPlayers().contains(player)) server.getPlayerList().remove(player);
        notes.cleanup = LDTest.cleanup(server);
        checks.cleanup = notes.cleanup.length === 0;
      } catch (err) { error += '\n清理: ' + String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
