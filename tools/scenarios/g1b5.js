// PHASES: setup,wait:30,check
// 创造能源元件分别给两台装配室供电；箱子是未锁定对照。
var G1B5 = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
 .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
 .requires(s => s.hasPermission(2)).executes(ctx => {
  var server=ctx.source.server, phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))), checks={}, notes={}, error='';
  try {
   var w=server.overworld(), Pos=Java.loadClass('net.minecraft.core.BlockPos');
   if (phase==='setup') {
    var p=LDTest.online(server); p.teleportTo(0,100,3);
    checks['玩家无阶段']=!p.stages.has('liandong:ld_stage_1');
    var blocks=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK, RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
    var helper=Java.loadClass('appeng.api.crafting.PatternDetailsHelper');
    var target=['ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:engineering_processor','ae2:fluix_crystal','ae2:smooth_sky_stone_block','ae2:fluix_crystal','ae2:smooth_sky_stone_block'];
    var control=['minecraft:oak_planks','minecraft:oak_planks','minecraft:oak_planks','minecraft:oak_planks','minecraft:air','minecraft:oak_planks','minecraft:oak_planks','minecraft:oak_planks','minecraft:oak_planks'];
    for(var i=0;i<2;i++) {
     var x=i*5, pos=new Pos(x,100,0), ingredients=i===0?target:control;
     w.setBlockAndUpdate(pos,blocks.get(RL.parse('ae2:molecular_assembler')).defaultBlockState());
     w.setBlockAndUpdate(new Pos(x,100,1),blocks.get(RL.parse('ae2:creative_energy_cell')).defaultBlockState());
     var machine=w.getBlockEntity(pos), inv=machine.getInternalInventory(), stacks=[];
     for(var j=0;j<9;j++) { var item=Item.of(ingredients[j]); stacks.push(item); inv.setItemDirect(j,item); }
     var key=i===0?'ae2:network/blocks/controller':'minecraft:chest';
     var recipe=server.getRecipeManager().byKey(RL.parse(key)).orElseThrow();
     var pattern=helper.encodeCraftingPattern(recipe,stacks,Item.of(i===0?'ae2:controller':'minecraft:chest'),false,false);
     inv.setItemDirect(10,pattern); notes['样板'+i]=String(pattern.id);
    }
    checks['两台装配室存在']=w.getBlockEntity(new Pos(0,100,0))!=null && w.getBlockEntity(new Pos(5,100,0))!=null;
   } else {
    var a=w.getBlockEntity(new Pos(0,100,0)),b=w.getBlockEntity(new Pos(5,100,0));
    notes['锁定组供电']=a.isPowered(); notes['对照组供电']=b.isPowered();
    notes['锁定产物']=String(a.getInternalInventory().getStackInSlot(9).id);
    notes['对照产物']=String(b.getInternalInventory().getStackInSlot(9).id);
    checks['对照产出箱子']=String(b.getInternalInventory().getStackInSlot(9).id)==='minecraft:chest';
    checks['锁定产物未产出']=String(a.getInternalInventory().getStackInSlot(9).id)!=='ae2:controller';
   }
  } catch(err) {error=String(err);}
  finally {if(phase==='check'||error) LDTest.cleanup(server);}
  JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error}); return 1;
 }))));
