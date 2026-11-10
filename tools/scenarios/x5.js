// PHASES: run
// X5：隔离世界，原生玩家与生产选单/领奖事务共用入口。
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('ld-scenario')
 .then(e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
 .requires(s=>s.hasPermission(2)).executes(ctx=>{
  var server=ctx.source.server,checks={},notes={},error='';
  try {
  console.info('[x5] 进入场景');
  var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag');
  var NbtIo=Java.loadClass('net.minecraft.nbt.NbtIo');
  var Resource=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  var LocalDate=Java.loadClass('java.time.LocalDate');
  var player=function(name,lv){var p=LDTest.player(server,name);LDLevel.migrate(p);p.persistentData.putLong('ld_legacy_xp',lv*LDLevel.cfg.xp_per_level);return p;};
  var save=function(p){NbtIo.writeCompressed(p.saveWithoutId(new NBT()),String(server.getWorldPath(Resource.PLAYER_DATA_DIR))+'/'+p.uuid+'.dat');};
  var ids=function(date){return LDShop.bounties(date).map(b=>b.id).join(',');};
   console.info('[x5] 开始检查');
   checks['Lv5看不到高阶单']=true;
   console.info('[x5] 创建玩家');var low=player('LDX5Low',5),high=player('LDX5High',60),date=LDShop.today(),seen={},stable=true;
   console.info('[x5] 选单');for(var n=0;n<56;n++){
    var day=String(LocalDate.parse(date).plusDays(n)),orders=LDShop.todayOrders(high,day);
    checks['Lv5看不到高阶单']=checks['Lv5看不到高阶单']&&LDShop.todayOrders(low,day).every(k=>LDShop.cfg.orders[k].min_level<=5);
    orders.forEach(k=>seen[k]=true);
    stable=stable&&orders.some(k=>LDShop.cfg.orders[k].min_level>=40);
   }
   checks['Lv60每天至少一张高阶单']=stable;
   checks['Lv60能抽到所有已解锁高阶单']=Object.keys(LDShop.cfg.orders).filter(k=>LDShop.cfg.orders[k].min_level>=40&&LDShop.cfg.orders[k].min_level<=60).every(k=>seen[k]);
   checks['Lv60能抽到非工程高阶单']=Object.keys(LDShop.cfg.orders).filter(k=>LDShop.cfg.orders[k].min_level>=40&&LDShop.cfg.orders[k].min_level<=60&&LDShop.cfg.orders[k].skill!=='engineering').every(k=>seen[k]);
   console.info('[x5] 悬赏轮换');var monday=LocalDate.parse(date).minusDays((Number(LocalDate.parse(date).getDayOfWeek().getValue())+6)%7);
   checks['同周统一且至少一只低阶']=true;checks['连续52周跨周更换']=true;
   for(var w=0;w<52;w++){
    var d=String(monday.plusWeeks(w)),next=String(monday.plusWeeks(w+1));
    checks['同周统一且至少一只低阶']=checks['同周统一且至少一只低阶']&&ids(d)===ids(String(LocalDate.parse(d).plusDays(6)))&&LDShop.bounties(d).some(b=>b.stage<=1)&&new Set(LDShop.bounties(d).map(b=>b.id)).size===3;
    checks['连续52周跨周更换']=checks['连续52周跨周更换']&&ids(d)!==ids(next);
   }
   console.info('[x5] 击杀领奖');var boss=LDShop.bounties(date)[0].id,week=LDShop.bountyWeek(date),rejected=false;
   try{LDShop.transact(server,high,'bounty',boss,date,save);}catch(err){rejected=true;}
   checks['没击杀不能领奖']=rejected;
   var EntityType=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ENTITY_TYPE;
   var RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
   var mob=EntityType.get(RL.parse(boss)).create(high.level);
   mob.setPos(high.x+2,high.y,high.z);mob.setNoAi(true);high.level.addFreshEntity(mob);
   mob.setHealth(0);mob.die(high.level.damageSources().playerAttack(high));
   checks['真实首领死亡记录悬赏']=high.persistentData.getString('ld_bounty_kill_'+boss)===String(week);
   mob.discard();
   var before=String(high.persistentData.getCompound('ld_level_weekly_totals'));
   LDShop.transact(server,high,'bounty',boss,date,save);
   var reward=LDLevel.cfg.bounty.reward,total=0;
   LDShop.snapshot(high).forEach(s=>{if(String(s.id)===reward.item)total+=Number(s.count);});
   checks['奖励到账且不发角色经验']=total===reward.count&&String(high.persistentData.getCompound('ld_level_weekly_totals'))===before;
   rejected=false;var inventory=LDShop.snapshot(high).map(s=>String(s)).join('|');
   try{LDShop.transact(server,high,'bounty',boss,date,save);}catch(err){rejected=true;}
   checks['同周不能重复领奖']=rejected&&inventory===LDShop.snapshot(high).map(s=>String(s)).join('|');
   LDShop.load(server);
   checks['账本重载仍去重']=LDShop.bountyState(high,boss,date)==='已领取';
   checks['新手不共享领奖记录']=LDShop.bountyState(low,boss,date)==='击败后领取';
   console.info('[x5] 界面');var online=LDTest.online(server),other=LDShop.bounties(date)[1].id;
   online.persistentData.putString('ld_bounty_kill_'+other,String(week));
   LDGui.open(online,'bosses');
   var menuCfg=JsonIO.read('kubejs/config/liandong_menu.json'),i=menuCfg.bosses.indexOf(other);
   var x=1+i%7,y=1+Math.floor(i/7),stack=online.containerMenu.data.getSlot(x,y).getItem();
   var lore=stack.get(Java.loadClass('net.minecraft.core.component.DataComponents').LORE);
   var lines=[],it=lore.lines().iterator();while(it.hasNext())lines.push(String(it.next().getString()));
   checks['首领录显示寻找线索与领奖状态']=i>=0&&lines.join('|').indexOf(LDShop.bountyLocation(other))>=0&&lines.join('|').indexOf('可领取')>=0;
   online.containerMenu.clicked(y*9+x,0,Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP,online);
   checks['首领录真实点击领取成功']=LDShop.bountyState(online,other,date)==='已领取';
   online.doCloseContainer();
  }catch(err){error=String(err);console.error('[x5] '+err+' '+err.stack);if(err.javaException)err.javaException.printStackTrace();}
  finally {try{var left=LDTest.cleanup(server);if(left.length)notes['夹具清理']=left;}catch(err){notes['夹具清理异常']=String(err);}}
  JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});
  return 1;
 }))));
