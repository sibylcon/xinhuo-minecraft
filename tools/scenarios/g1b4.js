// PHASES: setup,wait:30,check
// 两台富集仓由创造能量立方供能；红石产物锁定，煤炭产物为未锁定对照。
var G1B4 = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
 .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
 .requires(s => s.hasPermission(2)).executes(ctx => {
  var server=ctx.source.server, phase=String(ctx.getArgument('phase', Java.loadClass('java.lang.String'))), checks={}, notes={}, error='';
  try {
   var world=server.overworld(), Pos=Java.loadClass('net.minecraft.core.BlockPos');
   if (phase === 'setup') {
    var p=LDTest.online(server); p.teleportTo(0,100,3);
    checks['玩家无阶段']=!p.stages.has('liandong:ld_stage_1');
    var blocks=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK, RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
    for (var i=0;i<2;i++) {
     var x=i*5, pos=new Pos(x,100,0);
     world.setBlockAndUpdate(pos,blocks.get(RL.parse('mekanism:enrichment_chamber')).defaultBlockState());
     world.setBlockAndUpdate(new Pos(x,100,1),blocks.get(RL.parse('mekanism:creative_energy_cube')).defaultBlockState());
     world.getBlockEntity(new Pos(x,100,1)).setFacing(Java.loadClass('net.minecraft.core.Direction').NORTH);
     var machine=world.getBlockEntity(pos);
     machine.setStackInSlot(0,Item.of(i===0?'minecraft:redstone':'minecraft:coal'),null);
    }
    checks['机器已放置']=world.getBlockEntity(new Pos(0,100,0))!=null && world.getBlockEntity(new Pos(5,100,0))!=null;
   } else {
    var a=world.getBlockEntity(new Pos(0,100,0)), b=world.getBlockEntity(new Pos(5,100,0));
    notes['锁定组输入']=String(a.getStackInSlot(0,null).id); notes['锁定组产物']=String(a.getStackInSlot(1,null).id);
    notes['对照组输入']=String(b.getStackInSlot(0,null).id); notes['对照组产物']=String(b.getStackInSlot(1,null).id);
    notes['两组能量']=[String(a.getEnergyContainer().getEnergy()),String(b.getEnergyContainer().getEnergy())];
    checks['对照产出富集碳']=String(b.getStackInSlot(1,null).id)==='mekanism:enriched_carbon';
   }
  } catch(err) { error=String(err); }
  finally { if(phase==='check'||error) LDTest.cleanup(server); }
  JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error}); return 1;
 }))));
