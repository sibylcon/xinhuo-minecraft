// PHASES: run
// 仅隔离测试：用真实破坏动作跨越249→251与零头边界，周计数作为测试准备。
ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario')
  .then(event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(source => source.hasPermission(2)).executes(context => {
    var server = context.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    try {
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var player = LDTest.player(server, 'LDXH4Review');
      player.setGameMode(GameType.SURVIVAL);
      player.initInventoryMenu();
      LDLevel.refresh(player);
      var spawn = world.getSharedSpawnPos();
      var x = (spawn.x >> 4) * 16 + 3, z = (spawn.z >> 4) * 16 + 3, y = 200;
      player.teleportTo(x + 0.5, y, z + 2.5);
      player.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_pickaxe'));
      var week = player.persistentData.getCompound('ld_level_week');
      week.putLong('week', LDLevel.week(Date.now()));
      week.putInt('used', 249);
      week.putInt('remainder', 0);
      player.persistentData.put('ld_level_week', week);
      var initial = Number(player.persistentData.getCompound('ld_level_activity_totals').getLong('engineering'));
      var increments = [], remainders = [], allBroken = true;
      for (var i = 0; i < 6; i++) {
        var pos = new Pos(x + i, y, z);
        world.getBlock(pos.x, pos.y, pos.z).set('minecraft:coal_ore');
        allBroken = player.gameMode.destroyBlock(pos) && allBroken;
        increments.push(Number(player.persistentData.getCompound('ld_level_activity_totals').getLong('engineering')) - initial);
        remainders.push(Number(player.persistentData.getCompound('ld_level_week').getInt('remainder')));
      }
      checks['六次真实采矿均破坏成功'] = allBroken;
      checks['249至250全额而第251次仅积零头'] = increments[0] === 1 && increments[1] === 1 && remainders[1] === 1;
      checks['超额五次合成一经验无丢失'] = increments[5] === 2 && remainders[5] === 0;
      checks['周用量按原始动作累计到255'] = Number(player.persistentData.getCompound('ld_level_week').getInt('used')) === 255;
      notes['逐次变化'] = {increments: increments, remainders: remainders};
      notes['准备与动作'] = '预置249为测试准备；煤矿由夹具放置为自然矿替身，六次采集均走玩家实际destroyBlock。';
    } catch (err) { error = String(err); }
    finally { LDTest.cleanup(server); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
