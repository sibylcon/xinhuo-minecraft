// 仅本地真实129模组服游戏对象测试；不会打包或上传真实服。
ServerEvents.commandRegistry(e=>{
 e.register(e.commands.literal('stage4c-test').requires(s=>s.hasPermission(2)).executes(ctx=>{
  var srv=ctx.source.server,checks={},metrics={};
  var check=(n,v)=>{checks[n]=!!v;if(!v)throw Error('检查失败 '+n);};
  var report=(err)=>JsonIO.write('kubejs/exported/stage4c-test.json',{checks:checks,metrics:metrics,error:err?String(err):null,failed:Object.keys(checks).filter(k=>!checks[k])});
  try {
   var RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
   var Reg=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
   var UUID=Java.loadClass('java.util.UUID'),Profile=Java.loadClass('com.mojang.authlib.GameProfile');
   var Factory=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
   var p=Factory.get(srv.overworld(),new Profile(UUID.randomUUID(),'LD4CTest'));
   metrics.player=String(p.uuid);
   var API=Java.loadClass('team.creative.solonion.api.SOLOnionAPI'),Onion=Java.loadClass('team.creative.solonion.common.SOLOnion');
   var food=API.getFoodCapability(p);food.clearAll();
   LDShop.cats.forEach(cat=>{LDShop.category(cat).resetSkills(p);LDShop.category(cat).erase(p);});
   Onion.EVENT.updatePlayerBenefits(p);
   check('baseline_health_20',p.getMaxHealth()===20);
   var eat=id=>{food.eat(p,Item.of(id));Onion.EVENT.updatePlayerBenefits(p);};
   var foods=['minecraft:apple','minecraft:bread','minecraft:cooked_beef','minecraft:cooked_porkchop','minecraft:cooked_chicken','minecraft:cooked_mutton','minecraft:cooked_cod','minecraft:cooked_salmon','minecraft:carrot','minecraft:baked_potato','minecraft:beetroot','farmersdelight:vegetable_soup'];
   for(var i=0;i<foods.length;i++){
    check('food_registered/'+i,!Item.of(foods[i]).isEmpty()&&Item.of(foods[i]).getFoodProperties(p)!==null);
    eat(foods[i]);
    check('diversity/'+(i+1),food.foodDiversity(p)===i+1);
    if([3,4,7,8,11,12].indexOf(i+1)>=0)check('threshold_health/'+(i+1),p.getMaxHealth()===20+Math.floor((i+1)/4)*2);
   }
   check('no_permanent_effects',p.getActiveEffects().size()===0);
   eat(foods[0]);check('duplicate_no_points',food.foodDiversity(p)===12&&p.getMaxHealth()===26);
   eat('minecraft:golden_apple');check('golden_apple_no_special_points',food.foodDiversity(p)===13&&p.getMaxHealth()===26);
   eat('minecraft:enchanted_golden_apple');check('enchanted_no_special_points',food.foodDiversity(p)===14&&p.getMaxHealth()===26);
   // 队列按食物ID区分，不按名字/组件区别。
   var named=Item.of('minecraft:apple');named.set(Java.loadClass('net.minecraft.core.component.DataComponents').CUSTOM_NAME,Text.of('同一个苹果'));
   food.eat(p,named);Onion.EVENT.updatePlayerBenefits(p);check('components_no_extra_diversity',food.foodDiversity(p)===14);
   LDShop.cats.forEach(cat=>{
    var c=LDShop.category(cat);c.addPoints(p,RL.parse('liandong:quest'),12);
    for(var n=1;n<=6;n++)c.getSkill('node_'+n).get().unlock(p);
   });
   check('full_skills_plus_diet_30_5',p.getMaxHealth()===30.5);
   for(var n=0;n<80;n++)eat('minecraft:bread');
   check('repeat_diet_returns_one',food.trackCount()===64&&food.foodDiversity(p)===1);
   check('no_negative_health',p.getMaxHealth()===24.5);
   foods.forEach(eat);check('diversity_recovers',p.getMaxHealth()===30.5);
   // 原生NBT序列化/反序列化检查，不复制到真实服。
   var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag'),NbtIo=Java.loadClass('net.minecraft.nbt.NbtIo');
   var LevelRes=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
   var file=String(srv.getWorldPath(LevelRes.PLAYER_DATA_DIR))+'/'+String(p.uuid)+'.dat';
   NbtIo.writeCompressed(p.saveWithoutId(new NBT()),file);
   check('food_nbt_saved',food.serializeNBT(srv.registryAccess()).size()===64);
   var Years=Java.loadClass('net.satisfy.vinery.core.wine.WineYears');
   var WC=Java.loadClass('net.satisfy.vinery.core.component.WineYearComponent');
   var WT=Java.loadClass('net.satisfy.vinery.core.registry.DataComponentRegistry').WINE_YEAR.get();
   var wine=Item.of('vinery:solaris_wine');Years.setWineYear(wine,srv.overworld());Years.setWineAgeDays(wine,srv.overworld(),100000);
   check('new_wine_age_level_cap',Years.getEffectLevel(wine,srv.overworld())===1);
   check('new_wine_duration_cap',Years.getEffectDuration(wine,srv.overworld(),1800)===6000);
   var old=wine.get(WT);
   wine.set(WT,{brewedDay:old.brewedDay(),daysPerYear:old.daysPerYear(),yearsPerEffectLevel:old.yearsPerEffectLevel(),startDuration:old.startDuration(),durationPerYear:old.durationPerYear(),maxDuration:15000,maxLevel:5,storedDays:old.storedDays(),storedSince:old.storedSince(),bonusDays:old.bonusDays(),storageRate:old.storageRate()});
   var oldDays=Years.getWineAgeDays(wine,srv.overworld());
   check('legacy_wine_changed',ldLimitWine(wine));
   check('legacy_age_preserved',Years.getWineAgeDays(wine,srv.overworld())===oldDays);
   check('legacy_level_cap',Years.getEffectLevel(wine,srv.overworld())===1);
   check('legacy_duration_cap',Years.getEffectDuration(wine,srv.overworld(),1800)===6000);
   check('legacy_migration_idempotent',!ldLimitWine(wine));
   check('other_items_untouched',!ldLimitWine(Item.of('minecraft:apple')));
   var solaris=Reg.ITEM.get(RL.parse('vinery:solaris_wine'));
   check('wine_item_registered',!Item.of('vinery:solaris_wine').isEmpty());
   solaris.finishUsingItem(wine,srv.overworld(),p);
   check('actual_solaris_health_38_5',p.getMaxHealth()===38.5);
   check('actual_wine_effect_level_II',p.getEffect(Java.loadClass('net.minecraft.world.effect.MobEffects').HEALTH_BOOST).getAmplifier()===1);
   p.removeAllEffects();
   check('after_wine_returns_30_5',p.getMaxHealth()===30.5);
   // 四季与玻璃：在温带、非黑名单生物群系的高空测试区，用真实区块随机刻验证；finally恢复方块/季节/时间。
   var BP=Java.loadClass('net.minecraft.core.BlockPos'),Blocks=Java.loadClass('net.minecraft.world.level.block.Blocks');
   var Fert=Java.loadClass('sereneseasons.init.ModFertility');
   var Handler=Java.loadClass('sereneseasons.season.SeasonHandler'),Helper=Java.loadClass('sereneseasons.api.season.SeasonHelper');
   var Tags=Java.loadClass('sereneseasons.init.ModTags$Biomes'),Cfg=Java.loadClass('sereneseasons.init.ModConfig');
   var SeasonTime=Java.loadClass('sereneseasons.season.SeasonTime'),Sub=Java.loadClass('sereneseasons.api.season.Season$SubSeason');
   var HM=Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
   var level=srv.overworld(),cropId='culturaldelights:cucumbers';
   var initial=Reg.BLOCK.get(RL.parse(cropId)).defaultBlockState();
   var biomeReg=srv.registryAccess().registryOrThrow(Java.loadClass('net.minecraft.core.registries.Registries').BIOME);
   var tagSet=k=>{var o=biomeReg.getTag(k);return o.isPresent()?o.get():null;};
   var BL=tagSet(Tags.BLACKLISTED_BIOMES),TR=tagSet(Tags.TROPICAL_BIOMES),IN=tagSet(Tags.INFERTILE_BIOMES);
   check('biome_tags_present',BL!==null&&TR!==null&&IN!==null);
   check('dimension_whitelisted',Cfg.seasons.isDimensionWhitelisted(level.dimension));
   var schunk=level.getChunkSource(),gen=schunk.getGenerator(),bs=gen.getBiomeSource(),rs=schunk.randomState(),sampler=rs.sampler();
   // 第一轮优先找原生平原/草甸/向日葵平原等明确温带群系，找不到再放宽到任意温带非黑名单陆地群系。
   var prefer=['minecraft:plains','minecraft:sunflower_plains','minecraft:meadow','minecraft:flower_forest','minecraft:cherry_grove','minecraft:forest','minecraft:birch_forest'];
   var cand=null,scanned=0;
   for(var pass=0;pass<2&&!cand;pass++){
    for(var qd=8;qd<=320&&!cand;qd+=8){
     for(var qx=-qd;qx<=qd&&!cand;qx+=8)for(var qz=-qd;qz<=qd&&!cand;qz+=8){
      if(Math.max(Math.abs(qx),Math.abs(qz))!==qd)continue;
      var h=bs.getNoiseBiome(qx,16,qz,sampler),hk=h.unwrapKey();scanned++;
      if(!hk.isPresent())continue;
      var bid=String(hk.get().location());
      if(pass===0&&prefer.indexOf(bid)<0)continue;
      if(BL.contains(h)||TR.contains(h)||IN.contains(h))continue;
      var bx=Math.floor(qx*4/16)*16,bz=Math.floor(qz*4/16)*16;
      if(Math.abs(bx)<96&&Math.abs(bz)<96)continue; // 离出生点至少6个区块，避开建筑
      var p0=new BP(bx,250,bz);
      if(!h.value().warmEnoughToRain(p0))continue;
      var top=-999,ok=true;
      for(var dx=0;dx<9&&ok;dx+=4)for(var dz=0;dz<9&&ok;dz+=4){
       var hh=gen.getBaseHeight(bx+dx,bz+dz,HM.WORLD_SURFACE_WG,level,rs);
       if(hh>top)top=hh;if(hh>240)ok=false;
      }
      if(!ok)continue;
      level.getChunkAt(p0);
      var clear=true;
      for(var cx=0;cx<9&&clear;cx++)for(var cz=0;cz<9&&clear;cz++){
       var q2=new BP(bx+cx,250,bz+cz);
       if(!level.getBlockState(q2).isAir()||!level.canSeeSky(q2))clear=false;
      }
      if(!clear)continue;
      cand={pos:p0,x:bx,z:bz,biome:bid,top:top,pass:pass};
     }
    }
   }
   metrics.scanned=scanned;
   check('temperate_land_test_point',cand!==null);
   metrics.test_x=cand.x;metrics.test_z=cand.z;metrics.test_biome=cand.biome;metrics.surface_top=cand.top;metrics.biome_pass=cand.pass;
   var base=cand.pos,biome=level.getBiome(base);
   check('test_point_not_blacklisted',!BL.contains(biome)&&!TR.contains(biome)&&!IN.contains(biome));
   check('test_point_temperate',biome.value().warmEnoughToRain(base)&&!Helper.usesTropicalSeasons(biome));
   check('test_point_sky',level.canSeeSky(base));
   // 9x9测试区：4格水源（维持耕地湿度，模组作物不在 maintains_farmland 里，缺水会让耕地变泥土并带走作物），
   // 水源格在作物高度加盖玻璃防冬季结冰；其余77格种黄瓜。
   var allPos=[],spots=[],waterSpots=[],savedCrop=[],savedBelow=[],savedBelow2=[],savedRoof=[],savedFar=[];
   for(var gx=0;gx<9;gx++)for(var gz=0;gz<9;gz++){
    var q=new BP(cand.x+gx,250,cand.z+gz);allPos.push(q);
    savedCrop.push(level.getBlockState(q));savedBelow.push(level.getBlockState(q.below()));
    savedBelow2.push(level.getBlockState(q.below(2)));
    savedRoof.push(level.getBlockState(q.above(3)));savedFar.push(level.getBlockState(q.above(17)));
    if((gx%4===1)&&(gz%4===1))waterSpots.push(q);else spots.push(q);
   }
   metrics.crop_count=spots.length;metrics.water_count=waterSpots.length;
   var chunk=level.getChunkAt(base);
   var season=Handler.getSeasonSavedData(level),oldTicks=season.seasonCycleTicks,oldDay=level.getDayTime();
   var reset=()=>spots.forEach(q=>level.setBlockAndUpdate(q,initial));
   var roofs=b=>allPos.forEach(q=>level.setBlockAndUpdate(q.above(3),b));
   var grow=n=>{for(var t=0;t<n;t++)level.tickChunk(chunk,1200);};
   var useAge=/age=\d/.test(String(initial));
   var grown=()=>{var n=0;spots.forEach(q=>{if(String(level.getBlockState(q))!==String(initial))n++;});return n;};
   var ageSum=()=>{var n=0;spots.forEach(q=>{var m=/age=(\d+)/.exec(String(level.getBlockState(q)));n+=m?parseInt(m[1]):0;});return n;};
   var score=()=>useAge?ageSum():grown();
   metrics.age_metric=useAge;
   var perSub=new SeasonTime(0).getSubSeasonDuration();
   var setSeason=sub=>{var d=Handler.getSeasonSavedData(level);d.seasonCycleTicks=perSub*sub.ordinal();d.setDirty();Handler.sendSeasonUpdate(level);};
   var N=10;metrics.tick_chunk_calls=N;
   try {
    // 耕地必须有实心支撑，否则会退化为空气并把作物一起带走（旧测试的“81/81生长”其实是破坏）。
    allPos.forEach(q=>{level.setBlockAndUpdate(q.below(2),Blocks.DIRT.defaultBlockState());level.setBlockAndUpdate(q.below(),Blocks.FARMLAND.defaultBlockState());});
    waterSpots.forEach(q=>{level.setBlockAndUpdate(q.below(),Blocks.WATER.defaultBlockState());level.setBlockAndUpdate(q,Blocks.GLASS.defaultBlockState());});
    roofs(Blocks.AIR);allPos.forEach(q=>level.setBlockAndUpdate(q.above(17),Blocks.AIR.defaultBlockState()));
    level.setDayTime(6000);
    try{level.setWeatherParameters(12000,0,false,false);}catch(e){}
    try{level.updateSkyBrightness();}catch(e){}
    metrics.sky_darken=level.getSkyDarken();metrics.day_time=level.getDayTime();
    setSeason(Sub.MID_SUMMER);
    check('cucumber_summer_fertile',Fert.isCropFertile(cropId,level,base));
    reset();grow(N);var summer=score();metrics.summer_score=summer;metrics.summer_grown=grown();
    check('summer_grows',summer>=10);
    setSeason(Sub.MID_WINTER);
    check('cucumber_winter_infertile',!Fert.isCropFertile(cropId,level,base));
    reset();grow(N);var winter=score();metrics.winter_score=winter;metrics.winter_grown=grown();
    metrics.winter_ratio=summer>0?Math.round(winter/summer*1000)/1000:null;
    check('winter_slow_not_blocked',winter>0&&winter*2<summer);
    check('no_crop_destruction',spots.every(q=>String(Reg.BLOCK.getKey(level.getBlockState(q).getBlock()))===cropId));
    roofs(Blocks.GLASS);reset();grow(N);var glass=score();metrics.glass_score=glass;metrics.glass_grown=grown();
    check('glass_roof_bypasses_winter',glass>winter*2&&glass*2>=summer);
    roofs(Blocks.GLASS_PANE);reset();grow(N);var panes=score();metrics.panes_score=panes;
    check('glass_panes_not_roof',panes*2<summer);
    roofs(Blocks.AIR);allPos.forEach(q=>level.setBlockAndUpdate(q.above(17),Blocks.GLASS.defaultBlockState()));reset();grow(N);var far=score();metrics.roof17_score=far;
    check('roof_17_too_far',far*2<summer);
   } finally {
    for(var r=0;r<allPos.length;r++){
     level.setBlockAndUpdate(allPos[r],savedCrop[r]);level.setBlockAndUpdate(allPos[r].below(),savedBelow[r]);
     level.setBlockAndUpdate(allPos[r].below(2),savedBelow2[r]);
     level.setBlockAndUpdate(allPos[r].above(3),savedRoof[r]);level.setBlockAndUpdate(allPos[r].above(17),savedFar[r]);
    }
    season.seasonCycleTicks=oldTicks;season.setDirty();level.setDayTime(oldDay);
   }
   srv.overworld().getDataStorage().save();Java.loadClass('net.neoforged.neoforge.common.IOUtilities').waitUntilIOWorkerComplete();
   report();console.info('[4C真实对象测试] 通过 '+Object.keys(checks).length+' 项');return 1;
  } catch(err){report(err);console.error('[4C真实对象测试] '+err);return 0;}
 }));
});
