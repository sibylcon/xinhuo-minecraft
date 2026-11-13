// PHASES: setup,wait:10,observe,wait:45,finish
// 隔离世界仅准备时间、位置与二区阶段；不调用实体生成方法、不更改任何出生概率。
var XH6N = {players:[],connections:[],heartbeats:[],observing:false,attempts:{},joins:{},errors:[],world:null};
var XH6NPriority=Java.loadClass('net.neoforged.bus.api.EventPriority');
var XH6NRegions=Java.loadClass('cn.xinhuo.region.RegionRules');
var XH6NMob=Java.loadClass('net.minecraft.world.entity.Mob');
var XH6NTypes=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ENTITY_TYPE;
var XH6NResource=Java.loadClass('net.minecraft.resources.ResourceLocation');
NativeEvents.onEvent(XH6NPriority.LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.living.FinalizeSpawnEvent'),e=>{
  try {
  if(!XH6N.observing||String(e.getSpawnType())!=='NATURAL')return;
  var mob=e.getEntity(),level=e.getLevel().getLevel();
  if(String(level.dimension)!=='liandong:hunting')return;
  var key=XH6NResource.parse(String(mob.type));
  if(!XH6NTypes.containsKey(key)||String(XH6NTypes.get(key).getCategory())!=='MONSTER')return;
  var area=XH6NRegions.regionAt(level,mob.blockPosition());if(!area)return;
  var id=String(mob.uuid);
  XH6N.attempts[id]={id:String(mob.type),region:String(area.getString('region')),cancelled:e.isSpawnCancelled()||e.isCanceled()};
  }catch(err){XH6N.errors.push('出生事件观察:'+err);XH6N.observing=false;}
});
NativeEvents.onEvent(XH6NPriority.LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.EntityJoinLevelEvent'),e=>{
  try {
  if(!XH6N.observing||e.loadedFromDisk()||e.isCanceled())return;
  var mob=e.getEntity();if(!(mob instanceof XH6NMob)||String(e.getLevel().dimension)!=='liandong:hunting')return;
  var uuid=String(mob.uuid),attempt=XH6N.attempts[uuid];if(!attempt)return;
  var tag=XH6NRegions.source(mob);
  XH6N.joins[uuid]={id:String(mob.type),hasSource:!!tag,region:tag?String(tag.getString('region')):'',tier:tag?String(tag.getString('tier')):'',
    reason:tag?String(tag.getString('spawn_reason')):'',x:Number(mob.getX()),y:Number(mob.getY()),z:Number(mob.getZ())};
  }catch(err){XH6N.errors.push('入世事件观察:'+err);XH6N.observing=false;}
});
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s=>s.hasPermission(2)).executes(ctx=>{
      var phase=String(ctx.getArgument('phase',Java.loadClass('java.lang.String'))),server=ctx.source.server;
      var checks={},notes={},error='';
      try {
        if(phase==='setup') {
          var world=null;server.getAllLevels().forEach(l=>{if(String(l.dimension)==='liandong:hunting')world=l;});
          XH6N.world=world;checks['正式猎场维度已加载']=!!world;if(!world)throw Error('未加载猎场维度');
          var Game=Java.loadClass('net.minecraft.world.level.GameType'),NBT=Java.loadClass('net.minecraft.nbt.CompoundTag');
          var KO=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var KI=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PO=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PI=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          [0,1].forEach(stage=>{
            var p=LDTest.online(server,{stayInWorld:true,tickConnection:true});
            p=LDTest.relogin(server,p);p.setGameMode(Game.SURVIVAL);
            if(stage===1){p.persistentData.putLong('ld_growth_retained_xp',LDLevel.requiredXp(10));
              p.persistentData.putInt('ld_growth_version',LDLevel.cfg.growth.version);
              var civ=new NBT();civ.putInt('version',LDLevel.cfg.civilization.version);civ.putInt('stage',1);civ.putInt('verified_max',1);p.persistentData.put('ld_civilization',civ);}
            var conn=p.connection.getConnection(),heart={active:true,seen:{},positions:{},error:null};
            XH6N.players.push(p);XH6N.connections.push(conn);XH6N.heartbeats.push(heart);
            var scan=function(){if(!heart.active)return;
              try {var latest=null,inspect=function(packet){
                if(packet instanceof PO)latest=Number(packet.getId());
                else if(packet instanceof KO){var id=String(packet.getId());if(!heart.seen[id]){heart.seen[id]=true;p.connection.handleKeepAlive(new KI(packet.getId()));}}
                else if(packet instanceof Bundle){var it=packet.subPackets().iterator();while(it.hasNext())inspect(it.next());}
              };var it=conn.channel().outboundMessages().iterator();while(it.hasNext())inspect(it.next());
                if(latest!==null&&!heart.positions[String(latest)]){heart.positions[String(latest)]=true;p.connection.handleAcceptTeleportPacket(new PI(latest));}
              }catch(err){heart.error=String(err);heart.active=false;}
            };
            var pulse=function(){if(!heart.active)return;scan();if(heart.active)server.scheduleInTicks(20,pulse);};
            p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](world,stage===0?-300.5:300.5,64,0.5,0,0);
            server.scheduleInTicks(2,scan);server.scheduleInTicks(20,pulse);
          });
          // 自定义维度可能使用DerivedLevelData，其setDayTime为空；设置隔离主世界共享日时。
          server.runCommandSilent('difficulty normal');
          server.overworld().setDayTime(18000);world.setDayTime(18000);
          XH6N.observing=true;
          checks['两名独立模拟连接已建立']=XH6N.players.length===2&&String(XH6N.players[0].uuid)!==String(XH6N.players[1].uuid)
            &&XH6N.connections.every(c=>c.isConnected());
          notes['准备边界']='隔离世界设置夜晚，二阶资格与位置预置；从准备结束即开始观察，包含10秒稳定期和后续45秒，没有命令召怪、显式NATURAL生成或概率调整。';
        } else if(phase==='observe') {
          var p=XH6N.players[0],q=XH6N.players[1],world=XH6N.world;
          var Rules=Java.loadClass('net.minecraft.world.level.GameRules');
          var a=XH6NRegions.regionAt(world,p.blockPosition()),b=XH6NRegions.regionAt(world,q.blockPosition());
          notes['每位玩家实际状态']=XH6N.players.map(t=>({uuid:String(t.uuid),online:server.getPlayerList().getPlayers().contains(t),creative:t.isCreative(),spectator:t.isSpectator(),dead:t.isDeadOrDying(),dimension:String(t.serverLevel().dimension),position:[Number(t.getX()),Number(t.getY()),Number(t.getZ())],region:XHHunting.position(t)?XHHunting.position(t).id:null,stage:Number(LDLevel.stage(t)),changing:t.isChangingDimension(),connected:t.connection.getConnection().isConnected()}));
          checks['两人在线生存且位于对应区']=XH6N.players.every(t=>server.getPlayerList().getPlayers().contains(t)&&!t.isCreative()&&!t.isSpectator()&&!t.isDeadOrDying())
            &&String(p.serverLevel().dimension)==='liandong:hunting'&&String(q.serverLevel().dimension)==='liandong:hunting'
            &&!!a&&!!b&&String(a.getString('region'))==='hunting_1'&&String(b.getString('region'))==='hunting_2';
          checks['二区预设阶段生效且原生怪物生成开启']=LDLevel.stage(p)===0&&LDLevel.stage(q)===1&&world.getGameRules().getBoolean(Rules.RULE_DOMOBSPAWNING);
          var day=((Number(world.getDayTime())%24000)+24000)%24000;
          checks['猎场实际处于夜晚']=day>=13000&&day<23000;
          notes['实际难度与时刻']={difficulty:String(world.getDifficulty()),daytime:Number(world.getDayTime())};
          XH6N.observing=true;
        } else if(phase==='finish') {
          XH6N.observing=false;
          var world=XH6N.world,Box=Java.loadClass('net.minecraft.world.phys.AABB'),live={};
          XH6N.players.forEach(p=>world.getEntitiesOfClass(XH6NMob,new Box(Number(p.getX())-160,-32,Number(p.getZ())-160,
            Number(p.getX())+160,320,Number(p.getZ())+160)).forEach(m=>{live[String(m.uuid)]=m;}));
          var rules=XHHunting.cfg.regions,valid={hunting_1:[],hunting_2:[]},unexpected=[],counts={attempts:0,cancelled:0,joined:0,stillPresent:0};
          Object.keys(XH6N.attempts).forEach(uuid=>{
            var a=XH6N.attempts[uuid],j=XH6N.joins[uuid];counts.attempts++;
            if(a.cancelled)counts.cancelled++;
            if(!j)return;counts.joined++;
            if(!live[uuid])return;
            counts.stillPresent++;
            if(a.cancelled||!j.hasSource||!rules[j.region]||rules[j.region].monsters.indexOf(j.id)<0||j.region!==a.region||j.tier!=='HAVEN'||j.reason!=='NATURAL'){
              unexpected.push({attempt:a,joined:j});return;
            }
            valid[j.region].push({uuid:uuid,id:j.id,x:j.x,y:j.y,z:j.z,tier:j.tier,reason:j.reason});
          });
          checks['一区NATURAL事件有真实实体和出生来源']=valid.hunting_1.length>0;
          checks['二区NATURAL事件有真实实体和出生来源']=valid.hunting_2.length>0;
          checks['NATURAL事件来源与名单一致']=unexpected.length===0;
          checks['观察结束两条连接仍在线']=XH6N.connections.every(c=>c.isConnected())&&XH6N.heartbeats.every(h=>!h.error)
            &&XH6N.players.every(p=>server.getPlayerList().getPlayers().contains(p)&&!p.isDeadOrDying());
          notes['真实自然出生']={counts:counts,valid:valid,unexpected:unexpected};
          notes['每位玩家结束状态']=XH6N.players.map(t=>({uuid:String(t.uuid),online:server.getPlayerList().getPlayers().contains(t),creative:t.isCreative(),spectator:t.isSpectator(),dead:t.isDeadOrDying(),health:Number(t.getHealth()),dimension:String(t.serverLevel().dimension),position:[Number(t.getX()),Number(t.getY()),Number(t.getZ())]}));
          notes['证据边界']='NATURAL事件须与EntityJoin及世界实体查询同UUID，本场景不显式生成实体；未核原版NaturalSpawner调用栈，不能排除其他模组使用NATURAL理由。夜晚和二阶为准备，短窗不证明自然频率、完整自然旅程或晋升。';
        }
      }catch(err){error=String(err);notes['异常栈']=String(err.stack);}
      finally {
        if(phase==='finish'||error||Object.keys(checks).some(k=>checks[k]!==true)){
          XH6N.observing=false;XH6N.heartbeats.forEach(h=>{h.active=false;});
          try{var cleanup=LDTest.cleanup(server);if(cleanup.length)XH6N.errors.push(cleanup.join(','));}catch(err){XH6N.errors.push(String(err));}
          if(XH6N.errors.length){checks['观察及清理无异常']=false;notes['观察或清理异常']=XH6N.errors;}
        }
      }
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
    })
)));
