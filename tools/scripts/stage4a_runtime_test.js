// 仅本地测试服，不进pack。读取最终RecipeManager及真实机器对象。
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('stage4a-probe').requires(s=>s.hasPermission(2)).executes(ctx=>{
 var s=ctx.source.server,RL=Java.loadClass('net.minecraft.resources.ResourceLocation'),Reg=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
 try {
 var out={recipes:{},items:{},blocks:{},mods:{},advancements:{}};
 var c=JsonIO.read('kubejs/config/liandong_recipes.json');
 Object.keys(c.recipes).concat(['createdeco:placard']).forEach(id=>{var o=s.recipeManager.byKey(RL.parse(id));out.recipes[id]=o.isPresent()?String(o.get().value()):null;});
 var ids=['create:placard','culturaldelights:gin','culturaldelights:vinegar','createdieselgenerators:andesite_girder_strut'];
 ['create_connected:dye_depot_amber_fan_dyeing_catalyst', 'create_connected:dye_depot_aqua_fan_dyeing_catalyst', 'create_connected:dye_depot_beige_fan_dyeing_catalyst', 'create_connected:dye_depot_coral_fan_dyeing_catalyst', 'create_connected:dye_depot_forest_fan_dyeing_catalyst', 'create_connected:dye_depot_ginger_fan_dyeing_catalyst', 'create_connected:dye_depot_indigo_fan_dyeing_catalyst', 'create_connected:dye_depot_maroon_fan_dyeing_catalyst', 'create_connected:dye_depot_mint_fan_dyeing_catalyst', 'create_connected:dye_depot_navy_fan_dyeing_catalyst', 'create_connected:dye_depot_olive_fan_dyeing_catalyst', 'create_connected:dye_depot_rose_fan_dyeing_catalyst', 'create_connected:dye_depot_slate_fan_dyeing_catalyst', 'create_connected:dye_depot_tan_fan_dyeing_catalyst', 'create_connected:dye_depot_teal_fan_dyeing_catalyst', 'create_connected:dye_depot_verdant_fan_dyeing_catalyst'].forEach(id=>ids.push(id));
 ids.forEach(id=>{out.items[id]=Reg.ITEM.containsKey(RL.parse(id));out.blocks[id]=Reg.BLOCK.containsKey(RL.parse(id));});
 ['dye_depot','garnished','create_dragons_plus','struts','celestial_artifacts'].forEach(id=>out.mods[id]=Platform.isLoaded(id));
 ['minecraft:give_quest_trader_trade','minecraft:wander_add_map','dungeons_arise:find_fishing_hut','dungeons_arise:find_thornborn_towers'].forEach(id=>out.advancements[id]=s.advancements.get(RL.parse(id))!==null);
 JsonIO.write('kubejs/exported/stage4a-probe.json',out);return 1;
 }catch(err){console.error(String(err));JsonIO.write('kubejs/exported/stage4a-probe-error.json',{error:String(err)});return 0;}
})));

ServerEvents.commandRegistry(e=>e.register(e.commands.literal('stage4a-basin').requires(s=>s.hasPermission(2)).executes(ctx=>{
 var s=ctx.source.server,L=s.overworld(),checks={},metrics={},saved=[];
 var report=err=>JsonIO.write('kubejs/exported/stage4a-basin.json',{checks:checks,metrics:metrics,error:err?String(err):null,failed:Object.keys(checks).filter(k=>!checks[k])});
 var check=(n,v)=>{checks[n]=!!v;if(!v)throw Error(n);};
 var BP=Java.loadClass('net.minecraft.core.BlockPos'),RL=Java.loadClass('net.minecraft.resources.ResourceLocation'),R=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
 var Basin=Java.loadClass('com.simibubi.create.content.processing.basin.BasinRecipe'),FA=Java.loadClass('net.neoforged.neoforge.fluids.capability.IFluidHandler$FluidAction');
 var pos=new BP(160,250,160),burn=pos.below();
 var set=(p,state)=>{saved.push({pos:p,state:L.getBlockState(p)});L.setBlockAndUpdate(p,Block.getBlock(state).defaultBlockState());};
 var itemTotal=(inv,id)=>{var n=0;for(var i=0;i<inv.slots;i++){var st=inv.getStackInSlot(i);if(String(st.id)===id)n+=st.count;}return n;};
 var clean=be=>{for(var j=0;j<9;j++){be.getInputInventory().setStackInSlot(j,Item.empty);be.getOutputInventory().setStackInSlot(j,Item.empty);}be.inputTank.getPrimaryHandler().setFluid(Fluid.of('minecraft:empty',0));be.getTanks().getSecond().getPrimaryHandler().setFluid(Fluid.of('minecraft:empty',0));};
 try{
  check('fixture_air',L.getBlockState(pos).isAir()&&L.getBlockState(burn).isAir());L.setChunkForced(10,10,true);
  set(burn,'minecraft:magma_block');set(pos,'create:basin');
  var be=L.getBlockEntity(pos);be.initialize();
  var cases=[
   ['corn_oil',['culturaldelights:corn_kernels'],null,null,100],
   ['tanned_leather',['butchery:cow_skin','mekanism:salt'],'minecraft:water','minecraft:leather',2],
   ['sealed_component',['minecraft:leather','productivebees:wax','create:iron_sheet'],null,'kubejs:sealed_component',2],
   ['resonant_mechanism',['create:precision_mechanism','create:precision_mechanism','twilightforest:fiery_blood','ars_nouveau:source_gem'],null,'kubejs:resonant_mechanism',2],
   ['waxed_magic_cloth',['irons_spellbooks:arcane_essence','productivebees:wax','minecraft:leather'],null,'irons_spellbooks:magic_cloth',1],
   ['fish_arcane_essence',['tide:lapis_lanternfish','minecraft:amethyst_shard','productivebees:wax'],null,'irons_spellbooks:arcane_essence',4]
  ];
  // 真正的燃烧室热源，原生BasinRecipe负责匹配、扣物/扣液和入库。
  var Burner=Java.loadClass('com.simibubi.create.content.processing.burner.BlazeBurnerBlock'),Heat=Java.loadClass('com.simibubi.create.content.processing.burner.BlazeBurnerBlock$HeatLevel');
  L.setBlockAndUpdate(burn,R.BLOCK.get(RL.parse('create:blaze_burner')).defaultBlockState().setValue(Burner.HEAT_LEVEL,Heat.KINDLED));
  cases.forEach(c=>{
   clean(be);c[1].forEach((id,i)=>be.getInputInventory().setStackInSlot(i,Item.of(id,2)));
   if(c[2])be.inputTank.getPrimaryHandler().fill(Fluid.of(c[2],500),FA.EXECUTE);
   var recipe=s.recipeManager.byKey(RL.parse('liandong:'+c[0])).get().value();
   check(c[0]+'/matches',Basin.match(be,recipe));
   check(c[0]+'/applies',Basin.apply(be,recipe));
   var counts={};c[1].forEach(id=>counts[id]=(counts[id]||0)+1);
   Object.keys(counts).forEach(id=>check(c[0]+'/consumes/'+id,itemTotal(be.getInputInventory(),id)===counts[id]));
   if(c[3])check(c[0]+'/output',itemTotal(be.getOutputInventory(),c[3])===c[4]);
   else check(c[0]+'/fluid_output',be.getTanks().getSecond().getPrimaryHandler().getFluidInTank(0).getAmount()===100);
   if(c[2])check(c[0]+'/water_250_left',be.inputTank.getPrimaryHandler().getFluidInTank(0).getAmount()===250);
   metrics[c[0]]={input:String(be.getInputInventory().serializeNBT(s.registryAccess())),output:String(be.getOutputInventory().serializeNBT(s.registryAccess()))};
  });
  clean(be);be.getInputInventory().setStackInSlot(0,Item.of('butchery:cow_skin'));be.getInputInventory().setStackInSlot(1,Item.of('mekanism:salt'));be.inputTank.getPrimaryHandler().fill(Fluid.of('minecraft:water',249),FA.EXECUTE);
  var tan=s.recipeManager.byKey(RL.parse('liandong:tanned_leather')).get().value();
  check('insufficient_water_rejected',!Basin.apply(be,tan));check('rejected_keeps_items',itemTotal(be.getInputInventory(),'butchery:cow_skin')===1);check('rejected_keeps_water',be.inputTank.getPrimaryHandler().getFluidInTank(0).amount===249);
  clean(be);report(null);
 }catch(err){console.error('BASIN FAILURE '+String(err));report(String(err));}
 finally{var be0=L.getBlockEntity(pos);if(be0&&be0.getInputInventory){try{clean(be0);}catch(cleanerr){console.error('CLEAN '+String(cleanerr));}}for(var i=saved.length-1;i>=0;i--)L.setBlockAndUpdate(saved[i].pos,saved[i].state);L.setChunkForced(10,10,false);}
 return 1;
})));

ServerEvents.commandRegistry(e=>e.register(e.commands.literal('stage4a-machines').requires(s=>s.hasPermission(2)).executes(ctx=>{
 var s=ctx.source.server,L=s.overworld(),checks={},metrics={},saved=[];
 var BP=Java.loadClass('net.minecraft.core.BlockPos');
 var p1=new BP(192,250,192),p2=new BP(196,250,192);
 var check=(n,v)=>{checks[n]=!!v;if(!v)throw Error(n);};
 var report=err=>JsonIO.write('kubejs/exported/stage4a-machines.json',{checks:checks,metrics:metrics,error:err?String(err):null,failed:Object.keys(checks).filter(k=>!checks[k])});
 var positions=[p1,p1.above(),p1.above(2),p1.above(2).east(),p2,p2.above(),p2.above(2),p2.above(2).east(),p2.above(3).east(),p2.below()];
 var total=(inv,id)=>{var n=0;for(var j=0;j<inv.slots;j++)if(String(inv.getStackInSlot(j).id)===id)n+=inv.getStackInSlot(j).count;return n;};
 var clean=()=>{
  [p1,p2].forEach(p=>{var be=L.getBlockEntity(p);if(be){for(var j=0;j<9;j++){be.getInputInventory().setStackInSlot(j,Item.empty);be.getOutputInventory().setStackInSlot(j,Item.empty);}}});
  for(var i=saved.length-1;i>=0;i--)L.setBlockAndUpdate(saved[i].pos,saved[i].state);
  L.setChunkForced(12,12,false);
 };
 try{
  check('fixture_air',positions.every(p=>L.getBlockState(p).isAir()));
  positions.forEach(p=>saved.push({pos:p,state:L.getBlockState(p)}));L.setChunkForced(12,12,true);
  var cmd=x=>s.runCommandSilent(x);
  cmd('setblock 192 250 192 create:basin');cmd('setblock 192 252 192 create:mechanical_press[facing=east]');cmd('setblock 193 252 192 create:creative_motor[facing=west]');
  cmd('setblock 196 250 192 create:basin');cmd('setblock 196 252 192 create:mechanical_mixer');cmd('setblock 197 252 192 create:cogwheel[axis=y]');cmd('setblock 197 253 192 create:creative_motor[facing=down]');cmd('setblock 196 249 192 create:blaze_burner[blaze=kindled]');
  s.scheduleInTicks(4,()=>{
   try{
    var m1=L.getBlockEntity(p1.above(2)),m2=L.getBlockEntity(p2.above(2));
    var Beh=Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.BlockEntityBehaviour'),Scroll=Java.loadClass('com.simibubi.create.foundation.blockEntity.behaviour.scrollValue.ScrollValueBehaviour');Beh.get(L,p1.above(2).east(),Scroll.TYPE).setValue(128);Beh.get(L,p2.above(3).east(),Scroll.TYPE).setValue(128);
    
    // 通过原生NBT提供燃烧时间；这里只验证配方机器加工，不测试手动加煤。
    cmd('data merge block 196 249 192 {fuelLevel:1,burnTimeRemaining:1000}');
    var b1=L.getBlockEntity(p1),b2=L.getBlockEntity(p2);
    b1.getInputInventory().setStackInSlot(0,Item.of('culturaldelights:corn_kernels'));
    ['tide:lapis_lanternfish','minecraft:amethyst_shard','productivebees:wax'].forEach((id,i)=>b2.getInputInventory().setStackInSlot(i,Item.of(id)));
    s.scheduleInTicks(240,()=>{
     try{
      check('press_has_rotation',Math.abs(m1.getSpeed())>0);check('mixer_has_rotation',Math.abs(m2.getSpeed())>0);metrics.press_speed=m1.getSpeed();metrics.mixer_speed=m2.getSpeed();
      metrics.press_input=String(b1.getInputInventory().serializeNBT(s.registryAccess()));metrics.mixer_output=String(b2.getOutputInventory().serializeNBT(s.registryAccess()));
      check('press_consumed_corn',total(b1.getInputInventory(),'culturaldelights:corn_kernels')===0);
      check('press_produced_oil_100',b1.getTanks().getSecond().getPrimaryHandler().getFluidInTank(0).amount===100);
      check('mixer_consumed_fish',total(b2.getInputInventory(),'tide:lapis_lanternfish')===0);
      check('mixer_consumed_amethyst',total(b2.getInputInventory(),'minecraft:amethyst_shard')===0);check('mixer_consumed_wax',total(b2.getInputInventory(),'productivebees:wax')===0);
      check('mixer_produced_essence_4',total(b2.getOutputInventory(),'irons_spellbooks:arcane_essence')===4);report(null);
     }catch(err){console.error(String(err));report(String(err));}finally{clean();}
    });
   }catch(err){console.error(String(err));report(String(err));clean();}
  });
 }catch(err){console.error(String(err));report(String(err));if(saved.length)clean();}
 return 1;
})));

ServerEvents.commandRegistry(e=>e.register(e.commands.literal('stage4a-crafting').requires(s=>s.hasPermission(2)).executes(ctx=>{
 var s=ctx.source.server,L=s.overworld(),checks={},metrics={};
 var check=(n,v)=>{checks[n]=!!v;if(!v)throw Error(n);};
 var report=err=>JsonIO.write('kubejs/exported/stage4a-crafting.json',{checks:checks,metrics:metrics,error:err?String(err):null,failed:Object.keys(checks).filter(k=>!checks[k])});
 var UUID=Java.loadClass('java.util.UUID'),Profile=Java.loadClass('com.mojang.authlib.GameProfile'),Factory=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
 var p=Factory.get(L,new Profile(UUID.randomUUID(),'LD4ACraft')),oldMenu=p.containerMenu;
 var Menu=Java.loadClass('net.minecraft.world.inventory.CraftingMenu'),Access=Java.loadClass('net.minecraft.world.inventory.ContainerLevelAccess'),BP=Java.loadClass('net.minecraft.core.BlockPos');
 var menu=new Menu(32,p.inventory,Access.create(L,new BP(0,64,0)));p.containerMenu=menu;
 var craft=(name,ids,expected,count)=>{
  menu.clearCraftingContent();ids.forEach((id,i)=>{if(id)menu.getSlot(i+1).set(Item.of(id));});menu.slotsChanged(menu.getSlot(1).container);
  var result=menu.getSlot(0);check(name+'/result',String(result.getItem().id)===expected&&result.getItem().count===count);
  var taken=result.remove(count);result.onTake(p,taken);
  for(var i=1;i<=9;i++)check(name+'/consumed/'+i,menu.getSlot(i).getItem().isEmpty());
 };
 try{
  craft('engine',[null,'create:shaft',null,'create:precision_mechanism','minecraft:blast_furnace','create:precision_mechanism','kubejs:sealed_component','immersive_aircraft:boiler','kubejs:sealed_component'],'immersive_aircraft:engine',1);
  craft('ultimate',['mekanism:alloy_atomic','mekanism:elite_control_circuit','mekanism:alloy_atomic',null,'kubejs:resonant_mechanism'],'mekanism:ultimate_control_circuit',1);
  craft('spellbook',['kubejs:sealed_component','minecraft:netherite_ingot','kubejs:sealed_component','irons_spellbooks:blood_vial','irons_spellbooks:ruined_book','irons_spellbooks:blood_vial','irons_spellbooks:magic_cloth','irons_spellbooks:lightning_bottle','irons_spellbooks:magic_cloth'],'irons_spellbooks:netherite_spell_book',1);
  craft('ashes',[null,'cataclysm:dying_ember',null,'create:precision_mechanism','kubejs:sealed_component','create:precision_mechanism',null,'cataclysm:dying_ember'],'cataclysm:burning_ashes',1);
  craft('hogskin',['butchery:hoglin_skin','mekanism:salt'],'irons_spellbooks:hogskin',1);
  var colors=['orange','magenta','light_blue','yellow','lime','pink','gray','light_gray','cyan','purple','blue','brown','green','red','black'];
  colors.forEach(col=>{craft('placard_'+col,['minecraft:item_frame','create:brass_sheet','minecraft:'+col+'_dye'],'createdeco:'+col+'_placard',1);craft('placard_white_from_'+col,['createdeco:'+col+'_placard','minecraft:white_dye'],'create:placard',1);});
  metrics.fake_player=String(p.uuid);report(null);
 }catch(err){console.error(String(err));report(String(err));}
 finally{menu.clearCraftingContent();p.containerMenu=oldMenu;p.inventory.clearContent();}
 return 1;
})));

ServerEvents.commandRegistry(e=>e.register(e.commands.literal('stage4a-paths').requires(s=>s.hasPermission(2)).executes(ctx=>{
 var s=ctx.source.server,R=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries'),RL=Java.loadClass('net.minecraft.resources.ResourceLocation'),checks={},metrics={producers:{}};
 try{
 var targets=['immersive_aircraft:engine','mekanism:ultimate_control_circuit','irons_spellbooks:netherite_spell_book','cataclysm:burning_ashes'];targets.forEach(id=>metrics.producers[id]=[]);
 var recipes=s.recipeManager.getRecipes().iterator();while(recipes.hasNext()){var h=recipes.next(),r=h.value()['getResultItem(net.minecraft.core.HolderLookup$Provider)'](s.registryAccess()),id=String(r.id);if(targets.indexOf(id)>=0)metrics.producers[id].push(String(h.id()));}
 checks.infused_ultimate_removed=!s.recipeManager.byKey(RL.parse('mekanism:control_circuit/infused_ultimate')).isPresent();
 targets.forEach(id=>checks['single_recipe/'+id]=metrics.producers[id].length===1);
 var C=Java.loadClass('top.theillusivec4.curios.api.CuriosApi');var slots=C.getEntitySlots(R.ENTITY_TYPE.get(RL.parse('touhou_little_maid:maid')),s.overworld());
 checks.maid_no_scroll=!slots.containsKey('scroll');checks.maid_spellbook=slots.containsKey('spellbook');checks.maid_ring=slots.containsKey('ring');metrics.maid_slots=String(slots.keySet());
 JsonIO.write('kubejs/exported/stage4a-paths.json',{checks:checks,metrics:metrics,failed:Object.keys(checks).filter(k=>!checks[k])});
 }catch(err){console.error(String(err));JsonIO.write('kubejs/exported/stage4a-paths.json',{checks:checks,metrics:metrics,error:String(err)});}
 return 1;
})));
