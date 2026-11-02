// 仅本地。真实肥力API、原生耕地randomTick；不是客户端或自然长期采样。
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('stage4b-climate').requires(s=>s.hasPermission(2)).executes(ctx=>{
 var s=ctx.source.server,L=s.overworld(),checks={},metrics={},saved=[];
 var BP=Java.loadClass('net.minecraft.core.BlockPos'),Blocks=Java.loadClass('net.minecraft.world.level.block.Blocks'),RL=Java.loadClass('net.minecraft.resources.ResourceLocation'),Reg=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
 var Fert=Java.loadClass('sereneseasons.init.ModFertility'),Handler=Java.loadClass('sereneseasons.season.SeasonHandler'),Time=Java.loadClass('sereneseasons.season.SeasonTime'),Helper=Java.loadClass('sereneseasons.api.season.SeasonHelper');
 var season=Handler.getSeasonSavedData(L),oldTicks=season.seasonCycleTicks;
 var check=(k,v)=>{checks[k]=!!v;if(!v)throw Error(k);};
 var put=(p,b)=>{saved.push({p:p,b:L.getBlockState(p)});L.setBlockAndUpdate(p,b);};
 try{
  var cs=L.getChunkSource(),bs=cs.getGenerator().getBiomeSource(),sampler=cs.randomState().sampler(),found=null;
  for(var r=32;r<=4096&&!found;r+=32)for(var x=-r;x<=r&&!found;x+=64)for(var z=-r;z<=r&&!found;z+=64){
   if(Math.max(Math.abs(x),Math.abs(z))!==r)continue;
   var h=bs.getNoiseBiome(x,62,z,sampler);if(Helper.usesTropicalSeasons(h))found=new BP(x*4,250,z*4);
  }
  check('tropical_found',found!==null);L.getChunkAt(found);
  metrics.tropical_pos=String(found);metrics.biome=String(L.getBiome(found).unwrapKey().get().location());
  check('actual_tropical',Helper.usesTropicalSeasons(L.getBiome(found)));
  var per=new Time(0).getSubSeasonDuration();metrics.fertility=[];
  for(var i=0;i<12;i++){
   season.seasonCycleTicks=per*i;season.setDirty();
   var summer=Fert.isCropFertile('culturaldelights:cucumbers',L,found),winter=Fert.isCropFertile('farmersdelight:cabbages',L,found);
   metrics.fertility.push({subseason:i,summerCrop:summer,winterOnlyCrop:winter});
   check('tropical_summer/'+i,summer);check('tropical_cabbage/'+i,!winter);
  }
  var p=new BP(288,250,288),wet=p.east(8),water=wet.east(2).below();L.getChunkAt(p);L.getChunkAt(water);
  [p,wet].forEach(q=>{check('clear/'+q.getX(),L.getBlockState(q).isAir()&&L.getBlockState(q.below()).isAir());put(q.below(2),Blocks.DIRT.defaultBlockState());put(q.below(),Blocks.FARMLAND.defaultBlockState());put(q,Reg.BLOCK.get(RL.parse('culturaldelights:cucumbers')).defaultBlockState());});
  put(water,Blocks.WATER.defaultBlockState());
  var rand=Java.loadClass('net.minecraft.util.RandomSource').create(881);
  var fs=L.getBlockState(p.below());fs.randomTick(L,p.below(),rand);
  check('dry_soil_becomes_dirt',String(Reg.BLOCK.getKey(L.getBlockState(p.below()).getBlock()))==='minecraft:dirt');
  check('dry_mod_crop_drops',L.getBlockState(p).isAir());
  for(var j=0;j<10;j++){var w=L.getBlockState(wet.below());w.randomTick(L,wet.below(),rand);}
  check('water_preserves_farmland',String(Reg.BLOCK.getKey(L.getBlockState(wet.below()).getBlock()))==='minecraft:farmland');
  check('water_preserves_crop',String(Reg.BLOCK.getKey(L.getBlockState(wet).getBlock()))==='culturaldelights:cucumbers');
  check('water_hydrates',String(L.getBlockState(wet.below())).indexOf('moisture=7')>=0);
 }catch(err){metrics.error=String(err);console.error('[B气候] '+err);}
 finally{
  for(var n=saved.length-1;n>=0;n--)L.setBlockAndUpdate(saved[n].p,saved[n].b);
  season.seasonCycleTicks=oldTicks;season.setDirty();
  try{s.runCommandSilent('kill @e[type=minecraft:item,x=286,y=247,z=286,dx=15,dy=5,dz=4]');}catch(cleanerr){metrics.cleanupError=String(cleanerr);}
  metrics.restored=saved.every(v=>String(L.getBlockState(v.p))===String(v.b));
  JsonIO.write('kubejs/exported/stage4b-climate.json',{checks:checks,metrics:metrics,failed:Object.keys(checks).filter(k=>!checks[k])});
 }
 return 1;
})));
