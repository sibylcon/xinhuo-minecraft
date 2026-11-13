// PHASES: setup,wait:35,stopped,wait:35,finish
// 隔离机械能力探针：单置物台+压机+离合；红石只是测试信号，不是实际权限账本。
var P15CGate = { checks: {}, notes: {}, armed: false, switched: false, error: '' };
ServerEvents.tick(e => {
  var s = P15CGate;
  if (!s.armed || s.switched || s.error) return;
  try {
    var world = e.server.overworld(), Pos = Java.loadClass('net.minecraft.core.BlockPos');
    var press = world.getBlockEntity(new Pos(s.x, s.y, s.z));
    var depot = world.getBlockEntity(new Pos(s.x, s.y - 2, s.z));
    if (!press || !depot) return;
    var behavior = press.getPressingBehaviour(), tick = Number(behavior.runningTicks);
    if (!behavior.running || (tick < 100 || tick >= 120) || Number(press.getSpeed()) === 0 || String(depot.getHeldItem().id) !== 'minecraft:iron_ingot') return;
    s.before = { serverTick: Number(e.server.tickCount), runningTicks: tick, speed: Number(press.getSpeed()), item: String(depot.getHeldItem().id), count: Number(depot.getHeldItem().getCount()) };
    world.getBlock(s.x + 1, s.y, s.z + 1).set('minecraft:redstone_block');
    s.after = { serverTick: Number(e.server.tickCount), runningTicks: Number(behavior.runningTicks), speed: Number(press.getSpeed()), item: String(depot.getHeldItem().id), clutch: String(world.getBlockState(new Pos(s.x + 1, s.y, s.z))) };
    s.switched = true;
  } catch (err) { s.error = String(err); }
});
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(src => src.hasPermission(2)).executes(ctx => {
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var server = ctx.source.server, world = server.overworld(), s = P15CGate;
    var Pos = Java.loadClass('net.minecraft.core.BlockPos'), error = '';
    try {
      if (phase === 'setup') {
        var spawn = world.getSharedSpawnPos();
        s.x = (spawn.x >> 4) * 16 + 4; s.y = 220; s.z = (spawn.z >> 4) * 16 + 4;
        var x = s.x, y = s.y, z = s.z;
        world.getBlock(x, y, z).set('create:mechanical_press', {facing: 'east'});
        world.getBlock(x, y - 1, z).set('minecraft:air');
        world.getBlock(x, y - 2, z).set('create:depot');
        world.getBlock(x + 1, y, z).set('create:clutch', {axis: 'x'});
        world.getBlock(x + 2, y, z).set('create:creative_motor', {facing: 'west'});
        var B = Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.BlockEntityBehaviour');
        var Scroll = Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.scrollValue.ScrollValueBehaviour');
        B.get(world, new Pos(x + 2, y, z), Scroll.TYPE).setValue(8);
        var p = LDTest.online(server, {stayInWorld: true});
        p.setPos(x + 0.5, y - 2, z + 2.5);
        var Hand = Java.loadClass('net.minecraft.world.InteractionHand'), Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
        var Vec = Java.loadClass('net.minecraft.world.phys.Vec3'), Dir = Java.loadClass('net.minecraft.core.Direction');
        p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_ingot'));
        var action = p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND,
          new Hit(new Vec(x + 0.5, y - 1, z + 0.5), Dir.UP, new Pos(x, y - 2, z), false));
        var depot = world.getBlockEntity(new Pos(x, y - 2, z));
        s.checks['真实右键铁锭置物台'] = !!depot && String(depot.getHeldItem().id) === 'minecraft:iron_ingot' && Number(depot.getHeldItem().getCount()) === 1;
        s.notes['布置'] = {press: String(world.getBlockState(new Pos(x, y, z))), clutch: String(world.getBlockState(new Pos(x + 1, y, z))), motor: String(world.getBlockState(new Pos(x + 2, y, z))), rightClick: String(action), rpm: 8};
        s.armed = true;
      } else if (phase === 'stopped') {
        var press = world.getBlockEntity(new Pos(s.x, s.y, s.z)), depot = world.getBlockEntity(new Pos(s.x, s.y - 2, s.z));
        var item = depot.getHeldItem();
        s.notes['临界关断前后'] = {before: s.before, immediatelyAfter: s.after, error: s.error};
        s.notes['关断持续后'] = {serverTick: Number(server.tickCount), speed: Number(press.getSpeed()), runningTicks: Number(press.getPressingBehaviour().runningTicks), item: String(item.id), count: Number(item.getCount()), clutch: String(world.getBlockState(new Pos(s.x + 1, s.y, s.z)))};
        s.checks['真实加工接近提交时发出关断信号'] = !!s.switched && !s.error && s.before.runningTicks >= 100 && s.before.runningTicks < 120 && s.before.speed !== 0 && s.before.item === 'minecraft:iron_ingot';
        s.checks['关断后压机零速且铁锭保留'] = s.checks['真实加工接近提交时发出关断信号'] && Number(press.getSpeed()) === 0 && String(item.id) === 'minecraft:iron_ingot' && Number(item.getCount()) === 1;
        // 模拟玩家改变机械网络：离合仍通电，压机反侧另接马达。未模拟玩家权限变动。
        world.getBlock(s.x - 1, s.y, s.z).set('create:creative_motor', {facing: 'east'});
        var B2 = Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.BlockEntityBehaviour');
        var Scroll2 = Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.scrollValue.ScrollValueBehaviour');
        B2.get(world, new Pos(s.x - 1, s.y, s.z), Scroll2.TYPE).setValue(8);
        s.notes['旁路'] = '离合红石保持通电，从压机另一轴面直接接入第二马达；仅验证该实际动力拓扑，不是权限账本。';
      } else if (phase === 'finish') {
        var press2 = world.getBlockEntity(new Pos(s.x, s.y, s.z)), depot2 = world.getBlockEntity(new Pos(s.x, s.y - 2, s.z));
        var output = depot2.getHeldItem(), clutch = String(world.getBlockState(new Pos(s.x + 1, s.y, s.z)));
        s.notes['旁路之后'] = {serverTick: Number(server.tickCount), speed: Number(press2.getSpeed()), item: String(output.id), count: Number(output.getCount()), clutch: clutch};
        s.checks['离合仍通电且旁路自然产铁片'] = s.checks['关断后压机零速且铁锭保留'] && clutch.indexOf('powered=true') >= 0 && Number(press2.getSpeed()) !== 0 && String(output.id) === 'create:iron_sheet' && Number(output.getCount()) === 1;
        s.notes['证据限制'] = '对服务端 tick 观察到100至119后立即发红石；不等于真实账本失权事件与同tick提交时序。置物台独立工位，不涵盖世界掉落物、盆、移动皮带、重启、共有人、真实玩家绕接动作及其他机器。';
      } else throw '未知阶段 ' + phase;
    } catch (err) { error = String(err); s.notes[phase + '异常'] = error; }
    if (phase === 'finish' || error) LDTest.cleanup(server);
    JsonIO.write('kubejs/exported/scenario.json', {checks: s.checks, notes: s.notes, error: error || s.error});
    return 1;
  }))));
