// PHASES: setup,wait:30,reload,wait:5,check
// 隔离能力探针：持久标记与加工中更换过滤的自然生产反例；不声称持续授权。
var P15CProbe = { changed: false, denied: false, remaining: -1, error: '' };
ServerEvents.tick(e => {
  if (P15CProbe.changed || P15CProbe.error) return;
  try {
    var world = e.server.overworld(), Pos = Java.loadClass('net.minecraft.core.BlockPos'), spawn = world.getSharedSpawnPos();
    var x = (spawn.x >> 4) * 16 + 4, z = (spawn.z >> 4) * 16 + 4;
    var mixer = world.getBlockEntity(new Pos(x, 222, z)), basin = world.getBlockEntity(new Pos(x, 220, z));
    if (!mixer || !basin || Number(mixer.processingTicks) <= 1 || Number(mixer.runningTicks) !== 20) return;
    var filter = basin.getFilter();
    P15CProbe.remaining = Number(mixer.processingTicks);
    P15CProbe.changed = !!filter.setFilter(Item.of('minecraft:diamond'));
    P15CProbe.denied = !filter['test(net.minecraft.world.item.ItemStack)'](Item.of('create:andesite_alloy'));
  } catch (err) { P15CProbe.error = String(err); }
});
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    try {
      var Pos = Java.loadClass('net.minecraft.core.BlockPos'), spawn = world.getSharedSpawnPos();
      var x = (spawn.x >> 4) * 16 + 4, y = 220, z = (spawn.z >> 4) * 16 + 4;
      var bp = new Pos(x, y, z), mp = new Pos(x, y + 2, z);
      var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
      var Acc = Java.loadClass('net.minecraft.nbt.NbtAccounter');
      var BE = Java.loadClass('net.minecraft.world.level.block.entity.BlockEntity');
      var path = 'scenario-tmp/p15c-mixer.dat';
      if (phase === 'setup') {
        var registry = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK;
        var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
        var place = function (id, pos, props) {
          var block = registry.get(RL.parse(id)), state = block.defaultBlockState();
          Object.keys(props).forEach(k => { var prop = block.getStateDefinition().getProperty(k); state = state.setValue(prop, prop.getValue(props[k]).get()); });
          world.setBlockAndUpdate(pos, state);
        };
        place('create:basin', bp, {});
        var player = LDTest.online(server, { stayInWorld: true });
        player.setPos(x + 2, y + 2, z + 2);
        var hand = Java.loadClass('net.minecraft.world.InteractionHand');
        var hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
        var vec = Java.loadClass('net.minecraft.world.phys.Vec3');
        var dir = Java.loadClass('net.minecraft.core.Direction');
        var support = new Pos(x + 1, y + 2, z);
        place('minecraft:stone', support, {});
        player.setItemInHand(hand.MAIN_HAND, Item.of('create:mechanical_mixer'));
        var action = player.gameMode.useItemOn(player, world, player.getMainHandItem(), hand.MAIN_HAND,
          new hit(new vec(x + 1, y + 2.5, z + 0.5), dir.WEST, support, false));
        var mixer = world.getBlockEntity(mp), placer = String(player.uuid);
        checks['玩家真实放置'] = !!mixer && String(registry.getKey(world.getBlockState(mp).getBlock())) === 'create:mechanical_mixer';
        if (!checks['玩家真实放置']) throw '搅拌器放置失败';
        var initial = mixer.saveWithFullMetadata(world.registryAccess());
        checks['原Owner是放置者'] = initial.hasUUID('Owner') && String(initial.getUUID('Owner')) === placer;
        // 这是设备私有标记候选，不是权限系统；本探针不会授予或取消任何人权限。
        mixer.getPersistentData().putString('p15c_placer', placer);
        mixer.setChanged();
        var saved = mixer.saveWithFullMetadata(world.registryAccess());
        saved.remove('Owner');
        IO.writeCompressed(saved, path);
        world.removeBlockEntity(mp);
        var restored = BE.loadStatic(mp, world.getBlockState(mp), IO.readCompressed(path, Acc.unlimitedHeap()), world.registryAccess());
        world.setBlockEntity(restored);
        var live = world.getBlockEntity(mp), after = live.saveWithFullMetadata(world.registryAccess());
        checks['实际设备重建后Owner已清除'] = !after.hasUUID('Owner');
        checks['设备重建后独立标记保留'] = String(live.getPersistentData().getString('p15c_placer')) === placer;
        world.setBlockAndUpdate(support, Java.loadClass('net.minecraft.world.level.block.Blocks').AIR.defaultBlockState());
        place('create:cogwheel', new Pos(x, y + 2, z + 1), { axis: 'y' });
        place('create:creative_motor', new Pos(x, y + 3, z + 1), { facing: 'down' });
        var behavior = Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.BlockEntityBehaviour');
        var scroll = Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.scrollValue.ScrollValueBehaviour');
        behavior.get(world, new Pos(x, y + 3, z + 1), scroll.TYPE).setValue(64);
        LDTest.cleanup(server);
        var input = world.getBlockEntity(bp).getInputInventory();
        input.insertItem(0, Item.of('minecraft:andesite'), false);
        input.insertItem(1, Item.of('minecraft:iron_nugget'), false);
        JsonIO.write('scenario-tmp/p15c-state.json', { placer: placer });
        notes['操作'] = { placer: placer, useItemOn: String(action), ownerRemovedInSerializedNBT: true };
      } else if (phase === 'reload') {
        JsonIO.write('scenario-tmp/p15c-filter.json', P15CProbe);
        server.runCommandSilent('reload');
        notes['操作'] = '重载数据包和服务器脚本；设备磁盘样本在重载前已经写入。';
      } else if (phase === 'check') {
        var state = JsonIO.read('scenario-tmp/p15c-state.json');
        var filterState = JsonIO.read('scenario-tmp/p15c-filter.json');
        checks['加工中已换过滤且拒绝产物'] = !!filterState.changed && !!filterState.denied && Number(filterState.remaining) > 1 && !filterState.error;
        checks['重载后原过滤仍拒绝产物'] = !world.getBlockEntity(bp).getFilter()['test(net.minecraft.world.item.ItemStack)'](Item.of('create:andesite_alloy'));
        notes['加工中换过滤'] = filterState;
        var disk = IO.readCompressed(path, Acc.unlimitedHeap());
        var copy = BE.loadStatic(mp, world.getBlockState(mp), disk, world.registryAccess());
        var actual = world.getBlockEntity(mp), tag = actual.saveWithFullMetadata(world.registryAccess());
        checks['脚本重载后从磁盘重建设备标记'] = String(copy.getPersistentData().getString('p15c_placer')) === String(state.placer) && !disk.hasUUID('Owner');
        checks['实际设备Owner仍为空且标记仍在'] = !tag.hasUUID('Owner') && String(actual.getPersistentData().getString('p15c_placer')) === String(state.placer);
        var basin = world.getBlockEntity(bp), input = basin.getInputInventory(), out = basin.getOutputInventory(), contents = [];
        [input, out].forEach(inv => { for (var i = 0; i < inv.getSlots(); i++) { var s = inv.getStackInSlot(i); if (!s.isEmpty()) contents.push(String(s.id) + ':' + s.getCount()); } });
        checks['清Owner后无人自然加工'] = contents.some(s => s === 'create:andesite_alloy:1');
        notes['产物和速度'] = { contents: contents, speed: Number(actual.getSpeed()) };
        notes['证据边界'] = '磁盘文件中原生方块实体NBT重建和脚本reload，不等于区块卸载或服务端重启；归属仅测试自定义标记，没有生产权限挂钩。';
      } else throw '未知阶段：' + phase;
    } catch (err) { error = String(err); }
    finally { if (phase === 'check' || error) LDTest.cleanup(server); }
    JsonIO.write('kubejs/exported/scenario.json', { checks: checks, notes: notes, error: error });
    return 1;
  }))));
