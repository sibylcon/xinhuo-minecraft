// PHASES: setup,wait:10,check
// 原版合成器通电，观察无阶段附近玩家时控制器能否产出。
var G1B1 = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String'))), checks = {}, notes = {}, error = '';
      try {
        var world = server.overworld(), Pos = Java.loadClass('net.minecraft.core.BlockPos'), pos = new Pos(0, 100, 0);
        if (phase === 'setup') {
          var p = LDTest.online(server); G1B1.p = p; p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL); p.teleportTo(0,100,3);
          checks['附近玩家无阶段'] = !p.stages.has('liandong:ld_stage_1');
          var blocks = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK, RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
          world.setBlockAndUpdate(pos, blocks.get(RL.parse('minecraft:crafter')).defaultBlockState());
          var crafter = world.getBlockEntity(pos); G1B1.crafter = crafter;
          var items = ['ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:engineering_processor','ae2:fluix_crystal','ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:smooth_sky_stone_block'];
          for (var i=0;i<9;i++) crafter.setItem(i, Item.of(items[i]));
          checks['材料已放入'] = String(crafter.getItem(4).id) === 'ae2:engineering_processor';
          var controlPos = new Pos(6, 100, 0);
          world.setBlockAndUpdate(controlPos, blocks.get(RL.parse('minecraft:crafter')).defaultBlockState());
          var control = world.getBlockEntity(controlPos); G1B1.control = control;
          [0,1,2,3,5,6,7,8].forEach(i => control.setItem(i, Item.of('minecraft:oak_planks')));
          world.setBlockAndUpdate(new Pos(1,100,0), blocks.get(RL.parse('minecraft:redstone_block')).defaultBlockState());
          world.setBlockAndUpdate(new Pos(7,100,0), blocks.get(RL.parse('minecraft:redstone_block')).defaultBlockState());
        } else {
          var AABB = Java.loadClass('net.minecraft.world.phys.AABB'), IE = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
          var dropped = world.getEntitiesOfClass(IE, new AABB(-4,96,-4,10,104,4)), found = 0, descriptions = [];
          dropped.forEach(x => { var item=x.getItem(); descriptions.push(String(item.id)+':'+item.getCount()); if (String(item.id)==='ae2:controller') found += item.getCount(); });
          notes['掉落物'] = descriptions; notes['中心材料剩余'] = String(G1B1.crafter.getItem(4).id);
          notes['控制器数量'] = found; notes['对照木板剩余'] = String(G1B1.control.getItem(0).id);
          checks['对照合成器消耗木板'] = String(G1B1.control.getItem(0).id) === 'minecraft:air';
        }
      } catch (err) { error = String(err); }
      finally { if (phase === 'check' || error) LDTest.cleanup(server); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
