// PHASES: setup,wait:3,finish
// 隔离温度观测：普通生存ServerPlayer、两处等高平台；不赋体温、免疫、保暖物或气候配置。
var XH6TempReview={players:[],checks:{},notes:{},events:[],errors:[]};
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('ld-scenario').then(
 e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
 .requires(src=>src.hasPermission(2)).executes(ctx=>{
  var s=XH6TempReview,server=ctx.source.server,phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))),error='';
  var Pos=Java.loadClass('net.minecraft.core.BlockPos'),GT=Java.loadClass('net.minecraft.world.level.GameType');
  var Profile=Java.loadClass('com.mojang.authlib.GameProfile'),UUID=Java.loadClass('java.util.UUID'),Cookie=Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
  var Fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer'),Identity=Java.loadClass('java.util.IdentityHashMap');
  var Temp=Java.loadClass('com.momosoftworks.coldsweat.api.util.Temperature'),Trait=Java.loadClass('com.momosoftworks.coldsweat.api.util.Temperature$Trait');
  var WorldHelper=Java.loadClass('com.momosoftworks.coldsweat.util.world.WorldHelper');
  var Join=Java.loadClass('net.neoforged.neoforge.event.entity.EntityJoinLevelEvent'),Bus=Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
  var Consumer=Java.loadClass('java.util.function.Consumer'),Priority=Java.loadClass('net.neoforged.bus.api.EventPriority');
  function same(a,b){if(!a||!b)return false;var m=new Identity();m.put(a,true);return m.containsKey(b);}
  function modRows(p,trait){
    var list=Temp.getModifiers(p,trait),out=[];
    for(var i=0;i<list.size();i++){var m=list.get(i);out.push({id:String(m.getID()),input:Number(m.getLastInput(trait)),output:Number(m.getLastOutput(trait)),ticks:Number(m.getTicksExisted()),rate:Number(m.getTickRate()),nbt:String(m.getNBT())});}
    return out;
  }
  function sample(a,label){
    var p=a.p,w=p.serverLevel(),pos=p.blockPosition(),holder=w.getBiome(pos),key=String(holder.unwrapKey().get().location());
    var range=WorldHelper.getBiomeTemperatureRange(w,holder),wp=modRows(p,Trait.WORLD),rp=modRows(p,Trait.RATE);
    var row={label:label,serverTick:Number(server.tickCount),playerTick:Number(p.tickCount),name:a.name,uuid:String(p.uuid),
      dimension:String(w.dimension),pos:[Number(p.getX()),Number(p.getY()),Number(p.getZ())],biome:key,
      biomeBase:Number(holder.value().getBaseTemperature()),biomeRange:[Number(range.getFirst()),Number(range.getSecond())],
      rain:!!w.isRaining(),thunder:!!w.isThundering(),dayTime:Number(w.getDayTime()),sky:!!w.canSeeSky(pos),
      changingDimension:!!p.isChangingDimension(),online:server.getPlayerList().getPlayers().contains(p),connection:!!a.conn.isConnected(),
      alive:!!p.isAlive(),creative:!!p.isCreative(),spectator:!!p.isSpectator(),fake:p instanceof Fake,
      world:Number(Temp.get(p,Trait.WORLD)),body:Number(Temp.get(p,Trait.BODY)),freezingPoint:Number(Temp.get(p,Trait.FREEZING_POINT)),rate:Number(Temp.get(p,Trait.RATE)),
      worldModifiers:wp,rateModifiers:rp};
    s.notes[a.name+'_'+label]=row;return row;
  }
  function drain(a){
    var KO=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket'),KI=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
    var PO=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket'),PI=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
    var Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket'),latest=null;
    var visit=function(packet){if(packet instanceof KO)a.p.connection.handleKeepAlive(new KI(packet.getId()));else if(packet instanceof PO)latest=Number(packet.getId());else if(packet instanceof Bundle){var it=packet.subPackets().iterator();while(it.hasNext())visit(it.next());}else if(typeof packet.release==='function')packet.release();};
    var ch=a.conn.channel();for(var i=0;i<20000;i++){var packet=ch.readOutbound();if(packet===null||packet===undefined)break;visit(packet);}
    if(latest!==null)a.p.connection.handleAcceptTeleportPacket(new PI(latest));
    if(Number(ch.outboundMessages().size())>0)throw Error(a.name+'出站队列未排空');
  }
  function cleanup(){
    s.active=false;if(s.joinListener){try{Bus.unregister(s.joinListener);}catch(err){s.errors.push('事件清理:'+String(err));}s.joinListener=null;}
    s.players.forEach(a=>{try{if(server.getPlayerList().getPlayers().contains(a.p))server.getPlayerList().remove(a.p);}catch(err){s.errors.push('玩家清理:'+String(err));}});
    try{var r=LDTest.cleanup(server);r.forEach(v=>s.errors.push('连接清理:'+String(v)));}catch(err){s.errors.push('夹具清理:'+String(err));}
  }
  try{
   if(phase==='setup'){
    var overworld=server.overworld(),hunting=null,levels=server.getAllLevels().iterator();while(levels.hasNext()){var w=levels.next();if(String(w.dimension)==='liandong:hunting')hunting=w;}
    if(!hunting)throw Error('猎场维度未加载');
    var spawn=overworld.getSharedSpawnPos(),scx=Number(spawn.x)>>4,scz=Number(spawn.z)>>4,plain=null,seen=[];
    for(var radius=0;radius<=8&&!plain;radius++)for(var dx=-radius;dx<=radius&&!plain;dx++)for(var dz=-radius;dz<=radius&&!plain;dz++){
      if(Math.max(Math.abs(dx),Math.abs(dz))!==radius)continue;
      var cx=scx+dx,cz=scz+dz;if(!overworld.getChunkSource().getChunkNow(cx,cz))continue;
      var candidate=new Pos(cx*16+8,67,cz*16+8),key=String(overworld.getBiome(candidate).unwrapKey().get().location());
      seen.push({pos:String(candidate),biome:key,sky:!!overworld.canSeeSky(candidate)});
      if(key==='minecraft:plains'&&overworld.canSeeSky(candidate))plain=candidate;
    }
    s.notes['已加载区块群系搜索']=seen;if(!plain)throw Error('已加载区块未找到露天plains，不用其他群系冒充');
    var positions=[plain,new Pos(-180,67,0)],worlds=[overworld,hunting],names=['XH6TempPlain','XH6TempHunt'];
    s.joinListener=new Consumer({accept:function(ev){var p=ev.getEntity(),name=String(p.getName().getString());if(name.indexOf('XH6Temp')===0)s.events.push({name:name,tick:Number(server.tickCount),dimension:String(ev.getLevel().dimension),cancelled:!!ev.isCanceled()});}});
    Bus.addListener(Priority.LOWEST,true,Join,s.joinListener);
    for(var i=0;i<2;i++){
      var carrier=LDTest.online(server,{stayInWorld:true,tickConnection:true}),conn=carrier.connection.getConnection();
      var prof=new Profile(UUID.randomUUID(),names[i]),p=LDTest.player(server,names[i],prof),level=worlds[i],pos=positions[i];
      p.persistentData.putBoolean('ld_hub_seen',true);server.getPlayerList().remove(carrier);
      s.inflight=p;server.getPlayerList().placeNewPlayer(conn,p,Cookie.createInitial(prof,false));
      p.setGameMode(GT.SURVIVAL);p.getInventory().clearContent();
      for(var ax=-1;ax<=1;ax++)for(var az=-1;az<=1;az++){level.getBlock(pos.x+ax,pos.y-1,pos.z+az).set('minecraft:stone');level.getBlock(pos.x+ax,pos.y,pos.z+az).set('minecraft:air');level.getBlock(pos.x+ax,pos.y+1,pos.z+az).set('minecraft:air');}
      p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](level,pos.x+0.5,pos.y,pos.z+0.5,0,0);
      var actor={p:p,conn:conn,name:names[i],startPlayerTick:Number(p.tickCount)};s.players.push(actor);s.inflight=null;
    }
    s.startTick=Number(server.tickCount);s.active=true;
    s.pulse=function(){if(!s.active)return;try{s.players.forEach(drain);server.scheduleInTicks(1,s.pulse);}catch(err){s.errors.push({phase:'pulse',tick:Number(server.tickCount),error:String(err),stack:String(err.stack)});s.active=false;}};
    s.players.forEach(drain);s.players.forEach(a=>sample(a,'初始'));server.scheduleInTicks(1,s.pulse);
    s.checks['两个不同UUID普通生存玩家在线']=s.players.length===2&&String(s.players[0].p.uuid)!==String(s.players[1].p.uuid)&&!same(s.players[0].conn,s.players[1].conn)&&s.players.every(a=>server.getPlayerList().getPlayers().contains(a.p)&&!a.p.isCreative()&&!a.p.isSpectator()&&!(a.p instanceof Fake));
   }else if(phase==='finish'){
    s.players.forEach(drain);var rows=s.players.map(a=>sample(a,'结束'));
    s.checks['两处相同高度及指定群系']=rows.length===2&&rows[0].biome==='minecraft:plains'&&rows[1].biome==='liandong:hunting'&&Math.floor(rows[0].pos[1])===67&&Math.floor(rows[1].pos[1])===67;
    s.checks['模拟连接玩家自然推进至少30tick']=s.players.every(a=>Number(a.p.tickCount)-a.startPlayerTick>=30&&a.conn.isConnected()&&a.p.isAlive()&&!a.p.isChangingDimension());
    s.checks['两人确实触发服务端实体进入']=s.players.every(a=>s.events.some(v=>v.name===a.name&&!v.cancelled));
    s.checks['温度和完整修饰器样本已获取']=rows.every(v=>isFinite(v.world)&&isFinite(v.body)&&isFinite(v.freezingPoint)&&isFinite(v.rate)&&v.worldModifiers.length>0);
    s.notes['实际经过tick']=Number(server.tickCount)-s.startTick;s.notes['实体进入观察']=s.events;s.notes['后台异常']=s.errors;
    s.checks['后台无异常']=s.errors.length===0;
    s.notes['限制']='两名普通ServerPlayer由模拟连接载体及各自新profile通过原生placeNewPlayer进入；平台与位置为夹具，未做真人握手；未改气候、体温或保暖装备；短时对照不能代替生存/性能验收。';
   }else throw Error('未知阶段 '+phase);
  }catch(err){error=String(err);s.notes[phase+'异常']={message:error,stack:String(err.stack)};s.notes['实体进入观察']=s.events;s.notes['后台异常']=s.errors;}
  if(phase==='finish'||error){
    if(s.inflight){try{if(server.getPlayerList().getPlayers().contains(s.inflight))server.getPlayerList().remove(s.inflight);}catch(err){s.errors.push('未完成玩家:'+String(err));}}
    cleanup();if(s.errors.length){s.checks['清理及后台无异常']=false;s.notes['清理后异常']=s.errors;}
  }
  JsonIO.write('kubejs/exported/scenario.json',{checks:s.checks,notes:s.notes,error:error});return 1;
 }))));
