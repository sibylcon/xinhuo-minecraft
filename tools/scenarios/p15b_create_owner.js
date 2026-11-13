// PHASES: setup,wait:30,check
// 自动接口投入，原生盆和搅拌器跨 tick 工作，不修改生产配置。
var P15C = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, world = server.overworld();
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var checks = {}, notes = {}, error = '';
      try {
        var Pos = Java.loadClass('net.minecraft.core.BlockPos'), spawn = world.getSharedSpawnPos();
        var x = (spawn.x >> 4) * 16 + 4, y = 220, z = (spawn.z >> 4) * 16 + 4;
        var bp = new Pos(x, y, z);
        if (phase === 'setup') {
          var registry = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK;
          var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
          var place = function (id, pos, props) {
            var block = registry.get(RL.parse(id)), state = block.defaultBlockState();
            Object.keys(props).forEach(k => {
              var prop = block.getStateDefinition().getProperty(k);
              state = state.setValue(prop, prop.getValue(props[k]).get());
            });
            world.setBlockAndUpdate(pos, state);
          };
          place('create:basin', bp, {});
          // 通过原生玩家动作放置搅拌器，记录它与自动投入者之间的边界。
          var player = LDTest.online(server, { stayInWorld: true });
          player.setPos(x + 2, y + 2, z + 2);
          var hand = Java.loadClass('net.minecraft.world.InteractionHand');
          var hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
          var vec = Java.loadClass('net.minecraft.world.phys.Vec3');
          var dir = Java.loadClass('net.minecraft.core.Direction');
          var support = new Pos(x + 1, y + 2, z), mixerPos = new Pos(x, y + 2, z);
          place('minecraft:stone', support, {});
          player.setItemInHand(hand.MAIN_HAND, Item.of('create:mechanical_mixer'));
          var placed = player.gameMode.useItemOn(player, world, player.getMainHandItem(), hand.MAIN_HAND,
            new hit(new vec(x + 1, y + 2.5, z + 0.5), dir.WEST, support, false));
          var mixer = world.getBlockEntity(mixerPos);
          var mixerId = String(registry.getKey(world.getBlockState(mixerPos).getBlock()));
          checks['玩家真实放置搅拌器'] = !!mixer && mixerId === 'create:mechanical_mixer';
          notes['实际方块'] = mixerId;
          if (!checks['玩家真实放置搅拌器']) throw '搅拌器放置失败';
          var tag = mixer.saveWithFullMetadata(world.registryAccess());
          P15C.placer = String(player.uuid);
          P15C.ownerBefore = tag.hasUUID('Owner') ? String(tag.getUUID('Owner')) : null;
          notes['放置动作及Owner'] = { result: String(placed), placer: P15C.placer, owner: P15C.ownerBefore };
          world.setBlockAndUpdate(support, Java.loadClass('net.minecraft.world.level.block.Blocks').AIR.defaultBlockState());
          // mixer 是齿轮且无轴：同高度轴向为 Y 的小齿轮啮合，由其上方马达驱动。
          place('create:cogwheel', new Pos(x, y + 2, z + 1), { axis: 'y' });
          place('create:creative_motor', new Pos(x, y + 3, z + 1), { facing: 'down' });
          var behavior = Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.BlockEntityBehaviour');
          var scroll = Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.scrollValue.ScrollValueBehaviour');
          behavior.get(world, new Pos(x, y + 3, z + 1), scroll.TYPE).setValue(64);
          LDTest.cleanup(server);
          var basin = world.getBlockEntity(bp), inv = basin.getInputInventory();
          inv.insertItem(0, Item.of('minecraft:andesite'), false);
          inv.insertItem(1, Item.of('minecraft:iron_nugget'), false);
          checks['盆与搅拌器已搭建'] = !!basin && !!world.getBlockEntity(new Pos(x, y + 2, z));
          notes['投入方式'] = '自动化接口投入作为准备，不模拟玩家身份；加工由机器自然 tick 进行。';
        } else {
          var basin = world.getBlockEntity(bp), input = basin.getInputInventory();
          var out = basin.getOutputInventory(), contents = [];
          for (var i = 0; i < input.getSlots(); i++) {
            var s = input.getStackInSlot(i);
            if (!s.isEmpty()) contents.push('输入:' + String(s.id) + ':' + s.getCount());
          }
          for (var i = 0; i < out.getSlots(); i++) {
            var s = out.getStackInSlot(i);
            if (!s.isEmpty()) contents.push('输出:' + String(s.id) + ':' + s.getCount());
          }
          notes['盆内物品'] = contents;
          var mixer = world.getBlockEntity(new Pos(x, y + 2, z));
          notes['搅拌器速度'] = Number(mixer.getSpeed());
          var tag = mixer.saveWithFullMetadata(world.registryAccess());
          var ownerAfter = tag.hasUUID('Owner') ? String(tag.getUUID('Owner')) : null;
          notes['放置者与加工后Owner'] = { placer: P15C.placer, before: P15C.ownerBefore, after: ownerAfter };
          notes['归属边界'] = 'Owner 属于进度行为；自动输入无投入者身份，Owner 不证明共有人或加工授权。';
          checks['无人在场自然加工安山合金'] = contents.some(s => s.indexOf('create:andesite_alloy:') >= 0);
          notes['边界'] = '本例不证明投入者、共有人、持续授权、失权恢复和缓存。';
        }
      } catch (err) { error = String(err); }
      finally { if (phase === 'check' || error) LDTest.cleanup(server); }
      JsonIO.write('kubejs/exported/scenario.json', { checks: checks, notes: notes, error: error });
      return 1;
    }))));
