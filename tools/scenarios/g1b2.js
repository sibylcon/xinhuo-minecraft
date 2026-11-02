// PHASES: setup,wait:30,check
// 两组动力合成器：控制器锁定配方与九铁锭对照，创造马达自然供能。
var G1B2 = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String'))), checks = {}, notes = {}, error = '';
      try {
        var world = server.overworld(), Pos = Java.loadClass('net.minecraft.core.BlockPos');
        if (phase === 'setup') {
          var p = LDTest.online(server); p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL); p.teleportTo(4,100,-4);
          checks['玩家无阶段'] = !p.stages.has('liandong:ld_stage_1');
          var registry = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK, RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
          function place(id, pos, props) { var b = registry.get(RL.parse(id)), state = b.defaultBlockState(); Object.keys(props).forEach(k => { var prop=b.getStateDefinition().getProperty(k); state=state.setValue(prop,prop.getValue(props[k]).get()); }); world.setBlockAndUpdate(pos,state); }
          var recipes = [['ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:engineering_processor','ae2:fluix_crystal','ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:smooth_sky_stone_block'], Array(9).fill('minecraft:iron_ingot')];
          for (var g=0;g<2;g++) {
            var base = g*6;
            for (var y=0;y<3;y++) for (var x=0;x<3;x++) {
              var pointing = y > 0 ? 'down' : (x < 2 ? 'right' : 'down');
              place('create:mechanical_crafter',new Pos(base+x,100+y,0),{facing:'north',pointing:pointing});
            }
            place('create:creative_motor',new Pos(base+1,101,1),{facing:'north'});
            for (var y=0;y<3;y++) for (var x=0;x<3;x++) {
              var be = world.getBlockEntity(new Pos(base+x,100+y,0));
              be.getInventory().insertItem(0, Item.of(recipes[g][(2-y)*3+x]), false);
            }
          }
          checks['场景方块已放置'] = world.getBlockEntity(new Pos(1,101,0)) != null && world.getBlockEntity(new Pos(7,101,0)) != null;
        } else {
          var AABB = Java.loadClass('net.minecraft.world.phys.AABB'), IE = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
          var drops = []; world.getEntitiesOfClass(IE,new AABB(-3,95,-4,12,105,4)).forEach(x => drops.push(String(x.getItem().id)+':'+x.getItem().getCount()));
          notes['掉落物'] = drops;
          notes['两组中心转速'] = [world.getBlockEntity(new Pos(1,101,0)).getSpeed(),world.getBlockEntity(new Pos(7,101,0)).getSpeed()];
          notes['两组中心剩余'] = [String(world.getBlockEntity(new Pos(1,101,0)).getInventory().getStackInSlot(0).id),String(world.getBlockEntity(new Pos(7,101,0)).getInventory().getStackInSlot(0).id)];
          checks['对照产出铁块'] = drops.some(x => x.indexOf('minecraft:iron_block:') === 0);
          notes['锁定控制器已产出'] = drops.some(x => x.indexOf('ae2:controller:') === 0);
        }
      } catch (err) { error = String(err); }
      finally { if (phase === 'check' || error) LDTest.cleanup(server); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    }))));
