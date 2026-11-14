// PHASES: setup,wait:3,prepare,wait:3,wheel,wait:3,recover,wait:3,finish
// 逐tick观测原生水轮；水源、放置材料及合金/传动杆研究前提为隔离夹具。
var XH13WaterProbe = {checks:{},notes:{},trace:[],errors:[],active:false};
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('ld-scenario').then(
 e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
 .requires(src=>src.hasPermission(2)).executes(ctx=>{
  var s=XH13WaterProbe,c=s.checks,n=s.notes,server=ctx.source.server,world=server.overworld();
  var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))),p=s.player,error='';
  var Pos=Java.loadClass('net.minecraft.core.BlockPos'),Hand=Java.loadClass('net.minecraft.world.InteractionHand');
  var GT=Java.loadClass('net.minecraft.world.level.GameType'),IdentityMap=Java.loadClass('java.util.IdentityHashMap');
  var Dir=Java.loadClass('net.minecraft.core.Direction'),Hit=Java.loadClass('net.minecraft.world.phys.BlockHitResult'),Vec=Java.loadClass('net.minecraft.world.phys.Vec3');
  var IO=Java.loadClass('net.minecraft.nbt.NbtIo'),Acc=Java.loadClass('net.minecraft.nbt.NbtAccounter'),Resource=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  function same(a,b){if(!a||!b)return false;var m=new IdentityMap();m.put(a,true);return m.containsKey(b);}
  function right(who,pos){who.setPos(pos.x+0.5,pos.y,pos.z+2.5);return who.gameMode.useItemOn(who,world,who.getMainHandItem(),Hand.MAIN_HAND,new Hit(new Vec(pos.x+0.5,pos.y+1,pos.z+0.5),Dir.UP,pos,false));}
  function disk(who){return String(IO.readCompressed(String(server.getWorldPath(Resource.PLAYER_DATA_DIR))+'/'+who.uuid+'.dat',Acc.unlimitedHeap()));}
  function points(who){var row=LDLevel.parts(who).filter(v=>v.name===LDLevel.cfg.sources.research.name)[0];return row?Number(row.got):0;}
  function cash(who){return Number(LDShop.balance(LDShop.snapshot(who)));}
  function research(who){return who.persistentData.getCompound('xh7_research_actions');}
  function observe(label){
   try{
    var be=world.getBlockEntity(s.wheel),r=server.persistentData.getCompound('xh7_verified_water_v1').getCompound(s.uuid);
    var row={label:label,tick:Number(server.tickCount),delta:s.startTick===undefined?null:Number(server.tickCount)-s.startTick,
      block:String(world.getBlock(s.wheel.x,s.wheel.y,s.wheel.z).id),state:String(world.getBlockState(s.wheel)),
      exists:!!be,sameBE:s.be?same(s.be,be):null,owner:be?String(be.getPersistentData().getString('xh7_placed_by')):null,
      speed:be?Number(be.getSpeed()):null,flow:be?Number(be.flowScore):null,
      cfgVersion:Number(LDLevel.cfg.civilization.version),cfgKind:String(LDLevel.cfg.growth.evidence_kind),
      receipt:String(r),receiptPower:r.getBoolean('power'),receiptVersion:r.getInt('version'),receiptKind:String(r.getString('kind')),
      online:s.profile?!!server.getPlayerList().getPlayer(s.profile.getId()):null};
    s.trace.push(row);return row;
   }catch(err){s.errors.push({label:label,error:String(err),stack:String(err.stack)});return null;}
  }
  function laterObserve(delay,label){server.scheduleInTicks(delay,()=>{if(s.active)observe(label);});}
  function restore(){if(s.originalPlaced){XHResearch.placed=s.originalPlaced;s.originalPlaced=null;}if(s.originalClicked){XHResearch.clicked=s.originalClicked;s.originalClicked=null;}s.active=false;}
  try{
   if(phase==='setup'){
    // 仅命令执行后装观测包装；不更改事件参数、不代为签发，真实入口仍仅执行一次。
    s.originalPlaced=XHResearch.placed;s.originalClicked=XHResearch.clicked;s.active=true;
    XHResearch.placed=function(ev){
      var match=false;try{match=String(ev.block.id)==='create:water_wheel'&&s.wheel&&String(ev.block.pos)===String(s.wheel);if(match){s.trace.push({label:'placed入参',tick:Number(server.tickCount),player:String(ev.entity.uuid),block:String(ev.block.id),pos:String(ev.block.pos)});}}catch(err){s.errors.push({label:'placed入参',error:String(err)});}
      var result=s.originalPlaced(ev);
      if(match){try{s.be=world.getBlockEntity(s.wheel);observe('placed返回');}catch(err){s.errors.push({label:'placed返回',error:String(err)});}}
      return result;
    };
    XHResearch.clicked=function(ev){
      var match=false;try{match=String(ev.block.id)==='create:water_wheel'&&s.wheel&&String(ev.block.pos)===String(s.wheel)&&String(ev.hand)==='MAIN_HAND';if(match){s.trace.push({label:'clicked入参',tick:Number(server.tickCount),player:String(ev.player.uuid),hand:String(ev.hand),block:String(ev.block.id),pos:String(ev.block.pos)});observe('clicked调用前');laterObserve(2,'验证前同tick');}}catch(err){s.errors.push({label:'clicked入参',error:String(err)});}
      var result=s.originalClicked(ev);
      if(match){observe('clicked返回');laterObserve(2,'验证后同tick');}
      return result;
    };
    p=LDTest.relogin(server,LDTest.online(server,{stayInWorld:true,tickConnection:true}));s.player=p;
    var at=p.blockPosition(),cx=Number(at.x)>>4,cz=Number(at.z)>>4,x=cx*16+3,z=cz*16+3,y=220;
    s.wheel=new Pos(x+8,y,z);s.cx=cx;s.cz=cz;s.x=x;s.y=y;s.z=z;
    p.setGameMode(GT.SURVIVAL);p.getInventory().clearContent();
    c['在线普通生存玩家']=server.getPlayerList().getPlayers().contains(p)&&!p.isCreative()&&!p.isSpectator()&&String(p.gameMode.getGameModeForPlayer())==='SURVIVAL';
   }else if(phase==='prepare'){
    if(!world.getChunkSource().getChunkNow(s.cx,s.cz))throw Error('出生区块未完整加载，停止准备');
    s.forced=Boolean(world.setChunkForced(s.cx,s.cz,true));
    for(var dx=-1;dx<=10;dx++)for(var dz=-1;dz<=3;dz++)world.getBlock(s.x+dx,s.y-1,s.z+dz).set('minecraft:stone');
    world.getBlock(s.wheel.x,s.wheel.y+2,s.wheel.z+1).set('minecraft:water');
   }else if(phase==='wheel'){
    var d=research(p);d.putBoolean('alloy',true);d.putBoolean('shaft',true);p.persistentData.put('xh7_research_actions',d);
    s.profile=p.getGameProfile();s.uuid=String(p.uuid);s.connection=p.connection.getConnection();s.beforePoints=points(p);
    world.getBlock(s.wheel.x,s.wheel.y-1,s.wheel.z).set('minecraft:stone');world.getBlock(s.wheel.x,s.wheel.y,s.wheel.z).set('minecraft:air');
    p.setItemInHand(Hand.MAIN_HAND,Item.of('create:water_wheel'));s.startTick=Number(server.tickCount);right(p,s.wheel.below());
    var placed=world.getBlockEntity(s.wheel);world.getBlock(s.wheel.x,s.wheel.y,s.wheel.z).set('create:water_wheel',{facing:'east'});
    var after=world.getBlockEntity(s.wheel);p.setItemInHand(Hand.MAIN_HAND,Item.empty);var outcome=String(right(p,s.wheel));
    c['本人真实同tick放置及右键保留原BE']=Number(server.tickCount)===s.startTick&&!!placed&&same(placed,after)&&same(s.be,after)&&String(world.getBlock(s.wheel.x,s.wheel.y,s.wheel.z).id)==='create:water_wheel';
    n['真实右键结果']=outcome;observe('操作结束tick0');
    // 按服务端实际tick ID逐tick采样。KJS 的计划时钟在 RETURN 更新；
    // 控制台命令发生在 tickAll 之前时，scheduleInTicks(1) 可在同一服务端tick触发。
    var sampleTick=function(){
      if(!s.active)return;
      var delta=Number(server.tickCount)-s.startTick;
      if([1,2,3,5,10].indexOf(delta)>=0)observe('操作后tick'+delta);
      if(delta<10)server.scheduleInTicks(1,sampleTick);
    };
    server.scheduleInTicks(1,sampleTick);
    var old=p;server.getPlayerList().remove(old);var connections=server.getConnection().getConnections();s.wasRegistered=connections.contains(s.connection);
    if(s.wasRegistered)connections.remove(s.connection);
    s.old=old;s.oldNbt=String(old.persistentData);s.oldTick=Number(old.tickCount);s.oldDisk=disk(old);s.player=null;
    c['动作同tick本人真实离线']=Number(server.tickCount)===s.startTick&&!server.getPlayerList().getPlayer(s.profile.getId())&&s.wasRegistered&&!connections.contains(s.connection);
    observe('退出后tick0');
   }else if(phase==='recover'){
    var before=s.trace.filter(v=>v.label==='验证前同tick')[0],after2=s.trace.filter(v=>v.label==='验证后同tick')[0];
    var placement=s.trace.filter(v=>v.label==='placed入参'),clicked=s.trace.filter(v=>v.label==='clicked入参');
    c['实际placed和clicked事件均进入公开入口']=placement.length===1&&clicked.length===1&&placement[0].player===s.uuid&&clicked[0].player===s.uuid;
    c['逐tick样本完整且记录准确时差']=[1,2,3,5,10].every(k=>s.trace.some(v=>v.label==='操作后tick'+k&&v.delta===k));
    c['计划2tick验证前后在同一实际tick依序观测']=!!before&&!!after2&&before.tick===after2.tick&&s.trace.indexOf(before)<s.trace.indexOf(after2);
    var clickBefore=s.trace.filter(v=>v.label==='clicked调用前')[0];
    c['操作时本人放置记录与临时归属条件']=placement.length===1&&clicked.length===1&&!!clickBefore&&clickBefore.sameBE&&clickBefore.owner===''&&clickBefore.delta===0;
    c['观测过程无异常']=s.errors.length===0;
    c['离线旧对象和实际文件未被修改']=String(s.old.persistentData)===s.oldNbt&&Number(s.old.tickCount)===s.oldTick&&disk(s.old)===s.oldDisk&&!server.getPlayerList().getPlayer(s.profile.getId());
    if(before&&after2&&before.tick===after2.tick&&s.trace.indexOf(before)<s.trace.indexOf(after2)){
      var valid=before.sameBE&&before.owner===s.uuid&&before.speed!==0&&before.flow!==0&&before.cfgVersion===after2.cfgVersion&&before.cfgKind===after2.cfgKind;
      var signed=after2.receiptPower&&after2.receiptVersion===before.cfgVersion&&after2.receiptKind===before.cfgKind;
      n['验证边界判定']={scheduledDelayTicks:2,actualServerTickDelta:before.delta,conditionsAtPreCallback:valid,receiptAtPostCallback:signed,before:before,after:after2};
      c['两tick条件与离线收据一致']=valid?signed:!after2.receiptPower;
    }
    var SP=Java.loadClass('net.minecraft.server.level.ServerPlayer'),CI=Java.loadClass('net.minecraft.server.level.ClientInformation'),Common=Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
    p=new SP(server,world,s.profile,CI.createDefault());server.getPlayerList().placeNewPlayer(s.connection,p,Common.createInitial(s.profile,false));s.player=p;s.manualOnline=p;
    if(s.wasRegistered&&!server.getConnection().getConnections().contains(s.connection))server.getConnection().getConnections().add(s.connection);
    c['同UUID本人原生重登入服']=server.getPlayerList().getPlayers().contains(p)&&String(p.uuid)===s.uuid&&!same(p,s.old);
    var be=world.getBlockEntity(s.wheel),ready=!!be&&same(be,s.be)&&String(be.getPersistentData().getString('xh7_placed_by'))===s.uuid&&Number(be.getSpeed())!==0&&Number(be.flowScore)!==0;
    n['重登前后']={ready:ready,alreadyCompleted:XHResearch.completed(p,'xh1:research_water_wheel'),power:research(p).getBoolean('power'),points:points(p)};
    c['正常重登时本人设备已通水']=ready;
    p.setItemInHand(Hand.MAIN_HAND,Item.empty);n['重登本人再次真实右键结果']=String(right(p,s.wheel));
    c['本人再次右键通水设备完成研究']=ready&&research(p).getBoolean('power')&&XHResearch.completed(p,'xh1:research_water_wheel');
    c['研究成长按现行规则只发一次']=points(p)===s.beforePoints+Number(LDLevel.cfg.growth.research_xp);
    s.afterPoints=points(p);s.afterCash=cash(p);p.setItemInHand(Hand.MAIN_HAND,Item.empty);right(p,s.wheel);
   }else if(phase==='finish'){
    c['再次右键及跨tick不重复发奖']=XHResearch.completed(p,'xh1:research_water_wheel')&&points(p)===s.afterPoints&&cash(p)===s.afterCash;
    n['逐tick与入口观测']=s.trace;n['观测异常']=s.errors;
    n['边界']='材料、水源和另外两项研究前提为夹具；未改水轮速度或验证窗口。离线移除内存连接并以同连接重登，非真人断线；未测断电、验证前重启与自然路线。';
   }else throw Error('未知阶段 '+phase);
  }catch(err){error=String(err);n[phase+'异常']={message:error,stack:String(err.stack)};n['逐tick与入口观测']=s.trace;n['观测异常']=s.errors;}
  if(phase==='finish'||error){
    var problems=[];try{restore();}catch(err){problems.push('恢复包装:'+String(err));}
    try{if(s.manualOnline&&server.getPlayerList().getPlayers().contains(s.manualOnline))server.getPlayerList().remove(s.manualOnline);}catch(err){problems.push('手工登录:'+String(err));}
    try{var result=LDTest.cleanup(server);if(result.length)problems.push('夹具:'+String(result));}catch(err){problems.push('夹具:'+String(err));}
    try{if(s.forced)world.setChunkForced(s.cx,s.cz,false);}catch(err){problems.push('区块:'+String(err));}
    if(problems.length){c['清理无异常']=false;n['清理异常']=problems;}
  }
  JsonIO.write('kubejs/exported/scenario.json',{checks:c,notes:n,error:error});return 1;
 }))));
