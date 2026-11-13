// PHASES: setup,wait:3,place,wait:2,online,wait:2,offline,wait:2,finish
// 独立权限复核：真实生存玩家/FTB队伍/原生放置；阶段与高水位为受控数据准备，非自然晋升。
var P15AuthReview={checks:{},notes:{},forced:false};
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('ld-scenario').then(
 e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
 .requires(src=>src.hasPermission(2)).executes(ctx=>{
  var s=P15AuthReview,c=s.checks,n=s.notes,server=ctx.source.server,world=server.overworld(),error='';
  var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))),a=s.owner,b=s.member;
  var GT=Java.loadClass('net.minecraft.world.level.GameType'),NBT=Java.loadClass('net.minecraft.nbt.CompoundTag');
  var Pos=Java.loadClass('net.minecraft.core.BlockPos'),Hand=Java.loadClass('net.minecraft.world.InteractionHand');
  var Hit=Java.loadClass('net.minecraft.world.phys.BlockHitResult'),Vec=Java.loadClass('net.minecraft.world.phys.Vec3'),Dir=Java.loadClass('net.minecraft.core.Direction');
  var IO=Java.loadClass('net.minecraft.nbt.NbtIo'),Acc=Java.loadClass('net.minecraft.nbt.NbtAccounter'),Resource=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  var Wait=Java.loadClass('net.neoforged.neoforge.common.IOUtilities');
  function level(who,value){
    var need=LDLevel.requiredXp(LDLevel.cfg.stages[1]);
    who.persistentData.putInt('ld_growth_version',LDLevel.cfg.growth.version);
    who.persistentData.putInt('ld_migration_version',LDLevel.cfg.migration.version);
    who.persistentData.putLong('ld_growth_xp',need);who.persistentData.putLong('ld_growth_retained_xp',need);
    var civ=who.persistentData.getCompound('ld_civilization');civ.putInt('version',LDLevel.cfg.civilization.version);
    civ.putInt('stage',value);civ.putInt('verified_max',1);who.persistentData.put('ld_civilization',civ);
  }
  function actualIron(){
    var ItemEntity=Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
    var item=new ItemEntity(world,s.pos.x+0.5,s.pos.y-0.5,s.pos.z+0.5,Item.of('minecraft:iron_ingot'));world.addFreshEntity(item);s.items.push(item);return item;
  }
  function commit(be){var item=actualIron(),before=String(item.getItem().id),result=Boolean(be.tryProcessInWorld(item,false));return {before:before,after:String(item.getItem().id),count:Number(item.getItem().getCount()),result:result};}
  try{
   var restart=server.persistentData.getCompound('p15c_review_restart_v1');
   if(phase==='setup'&&restart.getInt('version')===1&&String(restart.getString('player'))){
    s.restart=true;s.restartUuid=String(restart.getString('player'));
    var recovered=XHMachineAccess.stageFor(server,s.restartUuid);
    n['真实进程重启结果']={uuid:s.restartUuid,status:recovered.status,stage:recovered.stage};
    c['正常停服后新Java进程启动恢复离线签发']=recovered.status==='OFFLINE_VERIFIED'&&recovered.stage===1;
   }else if(s.restart&&phase!=='finish'){
    // 重启轮只在setup核启动签发；其余阶段不创建玩家或改动资格。
   }else if(phase==='setup'){
    a=LDTest.relogin(server,LDTest.online(server,{stayInWorld:true}));a.setGameMode(GT.SURVIVAL);
    b=LDTest.relogin(server,LDTest.online(server,{stayInWorld:true}));b.setGameMode(GT.SURVIVAL);s.owner=a;s.member=b;s.items=[];
    var p=a.blockPosition(),cx=Number(p.x)>>4,cz=Number(p.z)>>4;s.cx=cx;s.cz=cz;s.pos=new Pos(cx*16+5,220,cz*16+5);
    level(a,1);level(b,1);
    c['两名不同UUID真实生存玩家按原权威口准备开拓']=String(a.uuid)!==String(b.uuid)&&server.getPlayerList().getPlayers().contains(a)&&server.getPlayerList().getPlayers().contains(b)&&String(a.gameMode.getGameModeForPlayer())==='SURVIVAL'&&String(b.gameMode.getGameModeForPlayer())==='SURVIVAL'&&Number(LDLevel.stage(a))===1&&Number(LDLevel.stage(b))===1;
    n['资格边界']='阶位、经验高水位由NBT夹具准备，实际资格读取仍是未替换的LDLevel.stage；不代表自然晋升或支付凭证。';
   }else if(phase==='place'){
    if(!world.getChunkSource().getChunkNow(s.cx,s.cz))throw Error('玩家出生区块未完整加载');
    s.forced=Boolean(world.setChunkForced(s.cx,s.cz,true));
    var manager=Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI').api().getManager();
    var color=Java.loadClass('dev.ftb.mods.ftblibrary.icon.Color4I').WHITE;
    var team=manager.createPartyTeam(a,'P15CR'+String(a.uuid).substring(0,6),'',color);team.join(a,b.getGameProfile());s.team=team;
    c['FTB真实队伍包含本人和队友']=team.isPartyTeam()&&team.getMembers().contains(a.getGameProfile().getId())&&team.getMembers().contains(b.getGameProfile().getId());
    var pos=s.pos,support=new Pos(pos.x+1,pos.y,pos.z);world.getBlock(support.x,support.y,support.z).set('minecraft:stone');world.getBlock(pos.x,pos.y,pos.z).set('minecraft:air');
    a.setPos(pos.x+2.5,pos.y,pos.z+2.5);a.setItemInHand(Hand.MAIN_HAND,Item.of('create:mechanical_press'));
    var result=a.gameMode.useItemOn(a,world,a.getMainHandItem(),Hand.MAIN_HAND,new Hit(new Vec(pos.x+1,pos.y+0.5,pos.z+0.5),Dir.WEST,support,false));
    s.press=world.getBlockEntity(pos);
    c['本人真实useItemOn放置压机']=!!s.press&&String(world.getBlock(pos.x,pos.y,pos.z).id)==='create:mechanical_press'&&a.getMainHandItem().isEmpty();
    n['放置结果']=String(result);
   }else if(phase==='online'){
    var binding=XHMachineAccess.binding(s.press),team=s.team;
    c['压机真实绑定放置时队伍']=binding.getInt('version')===1&&String(binding.getString('kind'))==='team'&&String(binding.getUUID('owner'))===String(team.getId())&&String(binding.getUUID('placed_by'))===String(a.uuid)&&binding.hasUUID('device');
    level(a,0);level(b,1);
    var onlineA=XHMachineAccess.stageFor(server,String(a.uuid)),onlineB=XHMachineAccess.stageFor(server,String(b.uuid));
    c['在线权限与同一原有效阶一致']=onlineA.status==='ONLINE'&&onlineB.status==='ONLINE'&&onlineA.stage===Number(LDLevel.stage(a))&&onlineB.stage===Number(LDLevel.stage(b));
    c['在线唯一合法成员维持权限']=Number(LDLevel.stage(a))===0&&Number(LDLevel.stage(b))===1&&XHMachineAccess.allowed(s.press);
    c['非法UUID拒绝']=XHMachineAccess.stageFor(server,'not-a-uuid').status==='INVALID_UUID';
    var yes=commit(s.press);n['合法在线原生提交']=yes;
    c['合法队员支持原生压机提交']=yes.result&&yes.before==='minecraft:iron_ingot'&&yes.after==='create:iron_sheet';
    team.leave(b.getGameProfile().getId());
    c['合法者离队立即失去共有人资格']=Number(LDLevel.stage(b))===1&&!team.getMembers().contains(b.getGameProfile().getId())&&!XHMachineAccess.allowed(s.press);
    var no=commit(s.press);n['失权原生提交']=no;
    c['全部失权时原生提交不耗铁不产物']=!no.result&&no.before==='minecraft:iron_ingot'&&no.after==='minecraft:iron_ingot'&&no.count===1;
    team.join(a,b.getGameProfile());level(b,0);
    c['真实队伍全员低阶拒绝']=team.getMembers().contains(b.getGameProfile().getId())&&!XHMachineAccess.allowed(s.press);
    level(b,1);c['恢复合法成员后权限恢复']=XHMachineAccess.allowed(s.press);
    s.memberUuid=String(b.uuid);s.profile=b.getGameProfile();server.getPlayerList().remove(b);
    c['合法队员真实下线且仍是队伍成员']=!server.getPlayerList().getPlayer(s.profile.getId())&&team.getMembers().contains(s.profile.getId());
   }else if(phase==='offline'){
    var stage=XHMachineAccess.stageFor(server,s.memberUuid),before=Java.loadClass('cn.xinhuo.compat.OfflineStageData').readOffline(server,s.memberUuid);
    n['离线资格']={status:stage.status,stage:stage.stage,sha256:String(before.getString('sha256')),readStatus:String(before.getString('status'))};
    c['真实离线存档签出本人有效阶']=stage.status==='OFFLINE_VERIFIED'&&stage.stage===1&&String(before.getString('status'))==='READ_OK'&&String(before.getString('sha256')).length===64;
    c['离线合法队员维持队伍权限']=XHMachineAccess.allowed(s.press);
    var yesOffline=commit(s.press);n['合法离线原生提交']=yesOffline;
    c['离线合法队员支持原生压机提交']=yesOffline.result&&yesOffline.after==='create:iron_sheet';
    var path=String(server.getWorldPath(Resource.PLAYER_DATA_DIR))+'/'+s.memberUuid+'.dat',saved=IO.readCompressed(path,Acc.unlimitedHeap());
    var data=saved.getCompound('KubeJSPersistentData');data.putString('p15c_review_fixture','external_change');saved.put('KubeJSPersistentData',data);IO.writeCompressed(saved,path);Wait.waitUntilIOWorkerComplete();
    var after=Java.loadClass('cn.xinhuo.compat.OfflineStageData').readOffline(server,s.memberUuid),changed=XHMachineAccess.stageFor(server,s.memberUuid);
    n['实际文件改动']={before:String(before.getString('sha256')),after:String(after.getString('sha256')),status:changed.status,stage:changed.stage};
    c['真实离线文件变化使旧许可失效']=String(after.getString('status'))==='READ_OK'&&String(before.getString('sha256'))!==String(after.getString('sha256'))&&changed.status==='FILE_CHANGED'&&!XHMachineAccess.allowed(s.press);
    var denied=commit(s.press);c['改档后实际提交被拒且铁锭不变']=!denied.result&&denied.after==='minecraft:iron_ingot'&&denied.count===1;
    var root=server.persistentData.getCompound('xh11_machine_certificates_v1'),unknown=new NBT();unknown.putInt('version',999);unknown.putString('marker','keep_future');root.put(s.memberUuid,unknown);server.persistentData.put('xh11_machine_certificates_v1',root);
    var oldUnknown=String(unknown);XHMachineAccess.invalidate(server,s.memberUuid);
    var kept=server.persistentData.getCompound('xh11_machine_certificates_v1').getCompound(s.memberUuid);
    c['未知证书版本保留且拒绝']=String(kept)===oldUnknown&&XHMachineAccess.stageFor(server,s.memberUuid).stage===-1&&!XHMachineAccess.allowed(s.press);
   }else if(phase==='finish'){
    if(s.restart){
      var still=XHMachineAccess.stageFor(server,s.restartUuid);
      c['重启离线资格跨tick保持']=still.status==='OFFLINE_VERIFIED'&&still.stage===1;
      n['证据边界']='同一隔离世界经正常停止和新Java进程重启；原玩家资格为夹具，不等于自然晋升或异常断电。';
    }else{
      c['未知证书跨tick仍未被覆盖']=server.persistentData.getCompound('xh11_machine_certificates_v1').getCompound(s.memberUuid).getInt('version')===999;
      level(a,1);c['正常停服签发准备仍用在线权威阶']=Number(LDLevel.stage(a))===1&&server.getPlayerList().getPlayers().contains(a);
      var marker=new NBT();marker.putInt('version',1);marker.putString('player',String(a.uuid));server.persistentData.put('p15c_review_restart_v1',marker);
      s.leaveForStop=true;
      n['证据边界']='两位玩家、FTB队伍、压机放置、下线和磁盘更改均为隔离测试；阶位/高水位及物料为夹具；原生提交为直接调用实际机械方法，不是自然tick加工。为下一进程实际验证正常停服签发，owner有意保持在线直到服务端停止；异常断电未测。';
    }
   }else throw Error('未知阶段 '+phase);
  }catch(err){error=String(err);n[phase+'异常']={message:error,stack:String(err.stack)};}
  if(phase==='finish'||error){
   var problems=[];try{if(s.items)s.items.forEach(i=>{if(!i.isRemoved())i.discard();});}catch(err){problems.push('物品:'+String(err));}
   if(!s.leaveForStop)try{var cleanup=LDTest.cleanup(server);if(cleanup.length)problems.push('玩家:'+String(cleanup));}catch(err){problems.push('玩家:'+String(err));}
   try{if(s.forced)world.setChunkForced(s.cx,s.cz,false);}catch(err){problems.push('区块:'+String(err));}
   if(problems.length){c['清理无异常']=false;n['清理异常']=problems;}
  }
  JsonIO.write('kubejs/exported/scenario.json',{checks:c,notes:n,error:error});return 1;
 }))));
