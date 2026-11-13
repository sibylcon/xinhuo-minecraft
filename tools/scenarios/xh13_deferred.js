// PHASES: setup,wait:3,prepare,wait:3,level,wait:2,levelcheck,wait:2,wheel,wait:3,recover,wait:2,finish
// 生存玩家真实收割、真实放置/右键水轮；材料、临界经验及另两项研究前提为隔离夹具。
var XH13Deferred={checks:{},notes:{},forced:false};
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('ld-scenario').then(
 e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
 .requires(src=>src.hasPermission(2)).executes(ctx=>{
  var s=XH13Deferred,c=s.checks,n=s.notes,server=ctx.source.server,world=server.overworld();
  var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))),p=s.player,error='';
  var Pos=Java.loadClass('net.minecraft.core.BlockPos'),Hand=Java.loadClass('net.minecraft.world.InteractionHand');
  var GT=Java.loadClass('net.minecraft.world.level.GameType'),IdentityMap=Java.loadClass('java.util.IdentityHashMap');
  var Action=Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
  var Dir=Java.loadClass('net.minecraft.core.Direction'),Hit=Java.loadClass('net.minecraft.world.phys.BlockHitResult'),Vec=Java.loadClass('net.minecraft.world.phys.Vec3');
  var IO=Java.loadClass('net.minecraft.nbt.NbtIo'),Acc=Java.loadClass('net.minecraft.nbt.NbtAccounter'),Resource=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  function sameRef(a,b){if(!a||!b)return false;var refs=new IdentityMap();refs.put(a,true);return refs.containsKey(b);}
  function cash(who){return Number(LDShop.balance(LDShop.snapshot(who)));}
  function experience(who){return Number(LDSkills.experience('farming').getTotal(who));}
  function paid(who){return Number(who.persistentData.getCompound('liandong_skill_reward_levels').getInt('farming'));}
  function researchPoints(who){var row=LDLevel.parts(who).filter(v=>v.name===LDLevel.cfg.sources.research.name)[0];return row?Number(row.got):0;}
  function nbt(who){return String(who.persistentData);}
  function disk(who){return String(IO.readCompressed(String(server.getWorldPath(Resource.PLAYER_DATA_DIR))+'/'+who.uuid+'.dat',Acc.unlimitedHeap()));}
  function right(who,pos){
    who.setPos(pos.x+0.5,pos.y,pos.z+2.5);
    return who.gameMode.useItemOn(who,world,who.getMainHandItem(),Hand.MAIN_HAND,new Hit(new Vec(pos.x+0.5,pos.y+1,pos.z+0.5),Dir.UP,pos,false));
  }
  function researchData(who){return who.persistentData.getCompound('xh7_research_actions');}
  try{
   if(phase==='setup'){
    p=LDTest.relogin(server,LDTest.online(server,{stayInWorld:true,tickConnection:true}));s.player=p;
    var at=p.blockPosition(),cx=Number(at.x)>>4,cz=Number(at.z)>>4,x=cx*16+3,y=220,z=cz*16+3;
    s.crop=new Pos(x,y,z);s.wheel=new Pos(x+8,y,z);s.chunks=[[cx,cz]];s.x=x;s.y=y;s.z=z;
    p.setGameMode(GT.SURVIVAL);p.getInventory().clearContent();
    c['真实在线生存玩家已准备']=server.getPlayerList().getPlayers().contains(p)&&String(p.gameMode.getGameModeForPlayer())==='SURVIVAL';
    var detached=LDTest.player(server,'LDDeferredSync');detached.setGameMode(GT.SURVIVAL);detached.initInventoryMenu();LDLevel.refresh(detached);
    LDSkillFeedback.check(detached);var oldCash=cash(detached),ex=LDSkills.experience('farming'),need=Number(ex.getRequired(detached,0));
    ex.setTotal(detached,need);LDSkillFeedback.check(detached);var awarded=cash(detached);LDSkillFeedback.check(detached);
    c['未登记玩家同步技能检查仍发一次原有升级奖励']=!server.getPlayerList().getPlayers().contains(detached)&&paid(detached)===1&&awarded===oldCash+Number(LDSkills.cfg.coins_per_level)&&cash(detached)===awarded;
   }else if(phase==='prepare'){
    var cx=s.chunks[0][0],cz=s.chunks[0][1],x=s.x,y=s.y,z=s.z;
    if(!world.getChunkSource().getChunkNow(cx,cz))throw Error('玩家出生区块尚未完整加载，停止场景准备');
    s.forced=Boolean(world.setChunkForced(cx,cz,true));
    for(var dx=-1;dx<=10;dx++)for(var dz=-1;dz<=3;dz++)world.getBlock(x+dx,y-1,z+dz).set('minecraft:stone');
    world.getBlock(s.wheel.x,s.wheel.y+2,s.wheel.z+1).set('minecraft:water');p.setPos(x+0.5,y,z+2.5);
   }else if(phase==='level'){
    var exp=LDSkills.experience('farming'),required=Number(exp.getRequired(p,0));exp.setTotal(p,required-3);LDSkillFeedback.check(p);
    var beforeCash=cash(p),beforeTotal=experience(p),beforePaid=paid(p),tick=Number(server.tickCount);
    world.getBlock(s.crop.x,s.crop.y-1,s.crop.z).set('minecraft:farmland');world.getBlock(s.crop.x,s.crop.y,s.crop.z).set('minecraft:wheat',{age:'7'});
    p.setItemInHand(Hand.MAIN_HAND,Item.empty);p.gameMode.handleBlockBreakAction(s.crop,Action.START_DESTROY_BLOCK,Dir.UP,world.getMaxBuildHeight(),11);
    var afterHarvest=experience(p),old=p;
    c['真实成熟麦使农耕刚好跨级']=String(world.getBlock(s.crop.x,s.crop.y,s.crop.z).id)==='minecraft:air'&&beforePaid===0&&afterHarvest===beforeTotal+3&&Number(exp.getLevel(p))===1&&paid(p)===0;
    p=LDTest.relogin(server,old);s.player=p;s.levelOld=old;s.levelOldNbt=nbt(old);s.levelOldCash=cash(old);s.levelDisk=disk(old);
    s.levelCash=cash(p);s.levelXp=experience(p);
    c['跨级同tick重登按已发档位补一次钱']=Number(server.tickCount)===tick&&!sameRef(old,p)&&s.levelCash===beforeCash+Number(LDSkills.cfg.coins_per_level)&&paid(p)===1&&s.levelXp===afterHarvest;
    n['跨级数值']={required:required,xpBefore:beforeTotal,xpAfter:afterHarvest,cashBefore:beforeCash,cashAfterRelog:s.levelCash,paidAfterRelog:paid(p)};
   }else if(phase==='levelcheck'){
    c['跨tick旧对象与退出文件不变']=nbt(s.levelOld)===s.levelOldNbt&&cash(s.levelOld)===s.levelOldCash&&disk(s.levelOld)===s.levelDisk;
    c['跨tick没有重复结算技能奖励']=cash(p)===s.levelCash&&experience(p)===s.levelXp&&paid(p)===1;
    var before=cash(p);p=LDTest.relogin(server,p);s.player=p;LDSkillFeedback.check(p);
    c['已结算重登无缺口不再发钱']=cash(p)===before&&paid(p)===1&&experience(p)===s.levelXp;
   }else if(phase==='wheel'){
    var rd=researchData(p);rd.putBoolean('alloy',true);rd.putBoolean('shaft',true);p.persistentData.put('xh7_research_actions',rd);
    s.researchBefore=researchPoints(p);s.profile=p.getGameProfile();s.uuid=String(p.uuid);s.connection=p.connection.getConnection();
    world.getBlock(s.wheel.x,s.wheel.y-1,s.wheel.z).set('minecraft:stone');world.getBlock(s.wheel.x,s.wheel.y,s.wheel.z).set('minecraft:air');
    p.setItemInHand(Hand.MAIN_HAND,Item.of('create:water_wheel'));var tick2=Number(server.tickCount);right(p,s.wheel.below());
    var placed=world.getBlockEntity(s.wheel);world.getBlock(s.wheel.x,s.wheel.y,s.wheel.z).set('create:water_wheel',{facing:'east'});
    var after=world.getBlockEntity(s.wheel);p.setItemInHand(Hand.MAIN_HAND,Item.empty);var action=String(right(p,s.wheel));
    c['本人真实同tick放置和右键水轮']=Number(server.tickCount)===tick2&&!!placed&&sameRef(placed,after)&&String(world.getBlock(s.wheel.x,s.wheel.y,s.wheel.z).id)==='create:water_wheel';
    n['水轮操作']={rightClick:action,ownerImmediately:String(after.getPersistentData().getString('xh7_placed_by')),speedImmediately:Number(after.getSpeed()),flowImmediately:Number(after.flowScore)};
    var old2=p;server.getPlayerList().remove(old2);
    var connections=server.getConnection().getConnections();s.wasRegistered=connections.contains(s.connection);
    if(s.wasRegistered)connections.remove(s.connection);
    s.offlineOld=old2;s.offlineOldNbt=nbt(old2);s.offlineOldTick=Number(old2.tickCount);s.offlineDisk=disk(old2);s.player=null;
    c['本人操作后同tick真实离线']=Number(server.tickCount)===tick2&&!server.getPlayerList().getPlayer(s.profile.getId())&&s.wasRegistered&&!connections.contains(s.connection);
   }else if(phase==='recover'){
    var be=world.getBlockEntity(s.wheel),receipt=server.persistentData.getCompound('xh7_verified_water_v1').getCompound(s.uuid);
    n['离线验证']={owner:String(be.getPersistentData().getString('xh7_placed_by')),speed:Number(be.getSpeed()),flow:Number(be.flowScore),receipt:String(receipt)};
    c['离线期动力和本人归属已验证']=String(be.getPersistentData().getString('xh7_placed_by'))===s.uuid&&Number(be.getSpeed())!==0&&Number(be.flowScore)!==0&&receipt.getBoolean('power')&&receipt.getInt('version')===LDLevel.cfg.civilization.version;
    c['离线旧玩家对象及真实文件未被改写']=nbt(s.offlineOld)===s.offlineOldNbt&&disk(s.offlineOld)===s.offlineDisk&&Number(s.offlineOld.tickCount)===s.offlineOldTick&&!server.getPlayerList().getPlayer(s.profile.getId());
    var SP=Java.loadClass('net.minecraft.server.level.ServerPlayer'),CI=Java.loadClass('net.minecraft.server.level.ClientInformation'),Common=Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
    p=new SP(server,world,s.profile,CI.createDefault());server.getPlayerList().placeNewPlayer(s.connection,p,Common.createInitial(s.profile,false));s.player=p;s.manualOnline=p;
    if(s.wasRegistered&&!server.getConnection().getConnections().contains(s.connection))server.getConnection().getConnections().add(s.connection);
    c['同UUID真实重登入服并恢复本人水轮动作']=server.getPlayerList().getPlayers().contains(p)&&String(p.uuid)===s.uuid&&researchData(p).getBoolean('power')&&XHResearch.completed(p,'xh1:research_water_wheel');
    c['已验证本人研究仅发一次现行成长奖励']=researchPoints(p)===s.researchBefore+Number(LDLevel.cfg.growth.research_xp);
    s.afterXp=researchPoints(p);s.afterCash=cash(p);p.setItemInHand(Hand.MAIN_HAND,Item.empty);right(p,s.wheel);
   }else if(phase==='finish'){
    c['重复本人右键和后续tick不重复发研究']=XHResearch.completed(p,'xh1:research_water_wheel')&&researchPoints(p)===s.afterXp&&cash(p)===s.afterCash;
    n['范围']='采集与放置、右键为真实服务端玩家动作；临界经验、研究另两项标志、水源与方块为夹具准备。离线期间从服务器连接列表移除内存连接，重登复用该通道，不代表真人断线重连；不等于真实自然研究或完整晋升。未测异常断电与验证前重启。';
   }else throw Error('未知阶段 '+phase);
  }catch(err){error=String(err);n[phase+'异常']={message:error,stack:String(err.stack)};}
  if(phase==='finish'||error){
    var problems=[];
    try{if(s.manualOnline&&server.getPlayerList().getPlayers().contains(s.manualOnline))server.getPlayerList().remove(s.manualOnline);}catch(err){problems.push('手工登录清理:'+String(err));}
    try{var result=LDTest.cleanup(server);if(result.length)problems.push('夹具:'+String(result));}catch(err){problems.push('夹具:'+String(err));}
    try{if(s.forced)s.chunks.forEach(a=>world.setChunkForced(a[0],a[1],false));}catch(err){problems.push('区块:'+String(err));}
    if(problems.length){c['清理无异常']=false;n['清理异常']=problems;}
  }
  JsonIO.write('kubejs/exported/scenario.json',{checks:c,notes:n,error:error});return 1;
 }))));
