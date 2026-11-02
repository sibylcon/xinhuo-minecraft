// 只读检查：真实注册表、最终标签、模组已加载配置。不会修改季节、食谱或玩家数据。
function ldFarmAudit(srv) {
 try {
 var checks={},Reg=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
 var RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
 var Tags=Java.loadClass('net.minecraft.tags.TagKey');
 var Registries=Java.loadClass('net.minecraft.core.registries.Registries');
 var Fert=Java.loadClass('sereneseasons.init.ModFertility');
 var Mod=Java.loadClass('sereneseasons.init.ModConfig');
 var Onion=Java.loadClass('team.creative.solonion.common.SOLOnion');
 var rows=JsonIO.read('kubejs/config/liandong_seasons.json').crops;
 rows.forEach(r=>{
  r.blocks.forEach(id=>{
   var b=Reg.BLOCK.get(RL.parse(id));checks['block/'+id]=Reg.BLOCK.containsKey(RL.parse(id));
   checks['crop/'+id]=Fert.isCrop(b.defaultBlockState());
   r.seasons.forEach(season=>checks['block-tag/'+season+'/'+id]=b.defaultBlockState().getTags().anyMatch(t=>String(t.location())==='sereneseasons:'+season+'_crops'));
  });
  r.items.forEach(id=>{
   checks['item/'+id]=!Item.of(id).isEmpty();
   r.seasons.forEach(season=>checks['item-tag/'+season+'/'+id]=Ingredient.of('#sereneseasons:'+season+'_crops').test(Item.of(id)));
  });
 });
 checks.pause_empty=Mod.seasons.progressSeasonWhileOffline===false;
 checks.season_length=Mod.seasons.subSeasonDuration===8&&Mod.seasons.dayDuration===24000;
 checks.seasonal_crops=Mod.fertility.seasonalCrops===true;
 checks.out_of_season_slow=Mod.fertility.outOfSeasonCropBehavior===0;
 var VC=Java.loadClass('net.satisfy.vinery.neoforge.core.config.VineryNeoForgeConfig');
 checks.wine_level_cap=Number(VC.MAX_LEVEL.get())===1;checks.wine_duration_cap=Number(VC.MAX_DURATION.get())===6000;
 checks.wine_aging_preserved=String(VC.ENABLE_WINE_AGING.get())==='true';
 var cfg=Onion.CONFIG;
 checks.track_64=cfg.trackCount===64;checks.no_death_reset=cfg.resetOnDeath===false;
 checks.no_position_decay=cfg.trackedFoodDiversityDecay===false;
 checks.fixed_diversity=cfg.disableDiversityCalculations===true&&Number(cfg.disabledDefaultDiversity)===1&&cfg.foodDiversity.size()===0;
 checks.no_detriments=cfg.detriments.size()===0;
 checks.three_benefits=cfg.benefits.size()===3;
 var benefits=[];
 for(var i=0;i<cfg.benefits.size();i++){
  var b=cfg.benefits.get(i);benefits.push({threshold:Number(b.threshold),benefit:String(b.benefit.save())});
  checks['benefit/'+i]=String(b.benefit.save().getString('key'))==='minecraft:generic.max_health'&&Number(b.benefit.save().getDouble('val'))===2&&b.benefit.save().getInt('op')===0;
  checks['threshold/'+i]=Number(b.threshold)===[4,8,12][i];
 }
 // 具体属性和叠加数值另由本地真实Player对象测试验证。
 var failed=Object.keys(checks).filter(k=>!checks[k]);
 JsonIO.write('kubejs/exported/liandong-farm-audit.json',{checks:checks,failed:failed,benefits:benefits});
 console.info('[4C验收] '+Object.keys(checks).length+'项，失败 '+failed.length);
 return failed.length===0?1:0;
 } catch(err) {console.error('[4C验收异常] '+err);throw err;}
}
// 不在开服时自动跑：逐条解析标签要卡主线程约 1 分钟（10-27 T2 场景实测），需要时 OP 手动 /farm-audit。
ServerEvents.commandRegistry(e=>{
 e.register(e.commands.literal('farm-audit').requires(s=>s.hasPermission(2)).executes(c=>ldFarmAudit(c.source.server)));
 e.register(e.commands.literal('farmguide').executes(c=>{
  [
   '§a四季：春黄瓜、洋葱；夏番茄、玉米、水稻；秋玉米、茄子、水稻；冬卷心菜、针叶葡萄。种子提示上写着季节。',
   '§e一季 24 天，没人时季节停。露天反季也能长，只是慢，约六分之一，不会枯死。热带有雨旱两季，肥力全年按夏天算。冬天地里种菜，用温室。',
   '§b温室：作物正上方 1～16 格铺满完整玻璃方块，光照、水、土照旧；玻璃板不算数。地下 48 层以下、不见天，也能躲过季节。',
   '§e水：耕地四格内放水。温室不代替浇水；模组作物缺水会退回干耕地，严重的会掉作物。',
   '§6动力农业：轮作存粮 → 玻璃温室 → 机械动力收运 → 切片与切丁、中央厨房做菜；玉米粒榨油，出生物柴油。葡萄还认原地气候和土。',
   '§d吃：最近 64 顿里吃满 4/8/12 种，生命 +2/+4/+6，最多 3 颗心；不按天掉，死了也留着；同一种菜不重复算。没有挑食惩罚。',
   '§7技能另加最多4.5生命：20+4.5+6=30.5。饮食不白给力量、再生、速度；菜、茶、酒各有各的效果。食物手册里记着账。'
  ].forEach(line=>c.source.sendSuccess(Text.of(line),false));return 1;
 }));
});
