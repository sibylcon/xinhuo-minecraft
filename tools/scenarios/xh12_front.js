// PHASES: setup,wait:1,client,wait:1,resume,wait:3,start,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,finish
// 从 stage26 恢复同一生存玩家，真实走回此前探索过的矿道出口。
var XH12Natural = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase=String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx,'phase'));
      var server=ctx.source.server, checks={}, notes={}, error='';
      var Pos=Java.loadClass('net.minecraft.core.BlockPos'), Hand=Java.loadClass('net.minecraft.world.InteractionHand');
      var Click=Java.loadClass('net.minecraft.world.inventory.ClickType');
      var FakePlayer=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
      function snapshot(p) {
        var a=[]; for(var i=0;i<p.getInventory().getContainerSize();i++){var it=p.getInventory().getItem(i);if(!it.isEmpty())a.push({slot:i,id:String(it.id),count:Number(it.getCount())});}
        return {uuid:String(p.uuid),dimension:String(p.serverLevel().dimension),x:Number(p.getX()),y:Number(p.getY()),z:Number(p.getZ()),
          creative:!!p.isCreative(),spectator:!!p.isSpectator(),fakePlayer:p instanceof FakePlayer,op:!!server.getPlayerList().isOp(p.getGameProfile()),
          permissions:{level0:!!p.hasPermissions(0),level1:!!p.hasPermissions(1),level2:!!p.hasPermissions(2),level3:!!p.hasPermissions(3),level4:!!p.hasPermissions(4)},
          online:server.getPlayerList().getPlayers().contains(p),level:Number(LDLevel.level(p)),stage:Number(LDLevel.stage(p)),
          balance:Number(LDShop.balance(LDShop.snapshot(p))),xp:Number(LDLevel.xp(p)),
          researchWater:!!XHResearch.completed(p,'xh1:research_water_wheel'),researchMagic:!!XHResearch.completed(p,'xh1:research_source_gem'),
          inventory:a,tick:Number(server.tickCount),ms:Date.now()};
      }
      function count(p,id){var n=0;for(var i=0;i<36;i++){var v=p.getInventory().getItem(i);if(String(v.id)===id)n+=Number(v.getCount());}return n;}
      function mark(name,p,extra){XH12Natural.actions.push({action:name,elapsedMs:Date.now()-XH12Natural.started,tick:Number(server.tickCount),state:snapshot(p),detail:extra||null});}
      function cleanup(){
        var p=XH12Natural.p;
        if(p&&server.getPlayerList().getPlayers().contains(p))server.getPlayerList().remove(p);
        return LDTest.cleanup(server);
      }
      try {
        if(phase==='setup'){
          XH12Natural.started=Date.now();XH12Natural.actions=[];XH12Natural.status='初始化';XH12Natural.error=null;
          var carrier=LDTest.online(server,{stayInWorld:true,tickConnection:true});XH12Natural.conn=carrier.connection.getConnection();
          var UUID=Java.loadClass('java.util.UUID'),Profile=Java.loadClass('com.mojang.authlib.GameProfile');
          var profile=new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'),'XH12Natural');
          var fresh=LDTest.player(server,'XH12Natural',profile);
          server.getPlayerList().remove(carrier);
          var Cookie=Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12Natural.p=fresh;server.getPlayerList().placeNewPlayer(XH12Natural.conn,fresh,Cookie.createInitial(fresh.getGameProfile(),false));
          XH12Natural.initial=snapshot(fresh);mark('原生加载同一生存玩家',fresh);
          notes['载体边界']='单独模拟连接载体已退出；普通ServerPlayer直接placeNewPlayer读取现有UUID存档，未先移除或保存未加载玩家。';
          checks['读取旧档二十铜一级安身']=XH12Natural.initial.uuid==='57f26225-4ce0-4331-9dfa-1208fc496ad3'&&XH12Natural.initial.balance===20&&XH12Natural.initial.level===1&&XH12Natural.initial.stage===0;
          checks['读取旧档生存模式']=!XH12Natural.initial.creative&&XH12Natural.initial.online;
          checks['旧档非假玩家非旁观非OP']=!XH12Natural.initial.spectator&&!XH12Natural.initial.fakePlayer&&!XH12Natural.initial.op;
          checks['旧档零命令权限']=!XH12Natural.initial.permissions.level1;
          checks['旧档开局物品数量一致']=XH12Natural.initial.inventory.length===27&&count(fresh,'minecraft:wooden_pickaxe')===1&&count(fresh,'minecraft:stone_pickaxe')===1&&count(fresh,'minecraft:iron_pickaxe')===1&&count(fresh,'minecraft:coal')===1&&count(fresh,'minecraft:torch')===30&&count(fresh,'minecraft:cobblestone')===177&&count(fresh,'minecraft:andesite')===0&&count(fresh,'create:shaft')===8&&count(fresh,'minecraft:iron_nugget')===5&&count(fresh,'minecraft:smooth_basalt')===3&&count(fresh,'minecraft:dirt')===11&&count(fresh,'minecraft:iron_ingot')===2&&count(fresh,'minecraft:copper_ingot')===3&&count(fresh,'minecraft:crafting_table')===1&&count(fresh,'minecraft:flint')===1&&count(fresh,'minecraft:gravel')===2&&count(fresh,'farmersdelight:cabbage_seeds')===1&&count(fresh,'lightmanscurrency:coin_iron')===2&&count(fresh,'lightmanscurrency:coin_copper')===0&&count(fresh,'minecraft:birch_planks')===0&&count(fresh,'minecraft:stick')===1&&count(fresh,'tide:fishing_journal')===1&&count(fresh,'touhou_little_maid:smart_slab_init')===1&&count(fresh,'patchouli:guide_book')===1&&count(fresh,'supplementaries:fire_pit')===1&&count(fresh,'minecraft:white_bed')===1&&count(fresh,'ars_nouveau:worn_notebook')===1&&count(fresh,'kubejs:server_menu')===1;
          checks['旧档经验和研究连续']=XH12Natural.initial.xp===60&&!XH12Natural.initial.researchWater&&!XH12Natural.initial.researchMagic;
          checks['连接原生列表恰有一次']=Java.loadClass('java.util.Collections').frequency(server.getConnection().getConnections(),XH12Natural.conn)===1;
          if(!checks['读取旧档二十铜一级安身']||!checks['读取旧档生存模式']||!checks['旧档非假玩家非旁观非OP']||!checks['旧档零命令权限']||!checks['旧档开局物品数量一致']||!checks['旧档经验和研究连续']||!checks['连接原生列表恰有一次'])throw Error('旧档连续性未成立，停止并清理');
        } else if(phase==='client'){
          var p=XH12Natural.p;
          checks['生存玩家连接一致']=!p.isCreative()&&Java.loadClass('java.util.Objects').equals(XH12Natural.conn,p.connection.getConnection());
          XH12Natural.heartbeat={active:true,seen:{},positions:{},received:0,replied:0,positionReplies:0,polls:0,error:null};
          var Out=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12Natural.scan=function(){
            var h=XH12Natural.heartbeat;if(!h.active)return;
            try{
              var latest=null;
              var inspect=function(packet){
                if(packet instanceof PositionOut)latest=Number(packet.getId());
                else if(packet instanceof Out){var id=String(packet.getId());if(!h.seen[id]){h.seen[id]=true;h.received++;XH12Natural.p.connection.handleKeepAlive(new In(packet.getId()));h.replied++;}}
                else if(packet instanceof Bundle){var ps=packet.subPackets().iterator();while(ps.hasNext())inspect(ps.next());}
              };
              var it=XH12Natural.conn.channel().outboundMessages().iterator();while(it.hasNext())inspect(it.next());
              if(latest!==null&&!h.positions[String(latest)]){h.positions[String(latest)]=true;XH12Natural.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));h.positionReplies++;}
              h.polls++;
            }catch(err){h.error=String(err);h.active=false;XH12Natural.error='模拟客户端：'+String(err);}
          };
          XH12Natural.pulse=function(){var h=XH12Natural.heartbeat;if(h.active){XH12Natural.scan();if(h.active)server.scheduleInTicks(20,XH12Natural.pulse);}};
          server.scheduleInTicks(20,XH12Natural.pulse);mark('模拟客户端就绪',p);
        } else if(phase==='resume'){
          var p=XH12Natural.p;XH12Natural.scan();
          var old=XH12Natural.initial;
          checks['旧档位置与背包保持']=String(p.serverLevel().dimension)==='minecraft:overworld'&&Math.abs(Number(p.getX())-(-878.5))<0.1&&
            Math.abs(Number(p.getY())-83)<0.1&&Math.abs(Number(p.getZ())-192.5)<0.1&&Number(LDShop.balance(LDShop.snapshot(p)))===old.balance;
          if(!checks['旧档位置与背包保持'])throw Error('原生登录未恢复先前位置或余额');
          mark('同一玩家旧档连续',p);
        } else if(phase==='start'){
          XH12Natural.scan();var p=XH12Natural.p,w=p.serverLevel();
          if(!XH12Natural.conn.isConnected()||!XH12Natural.heartbeat.active||p.isCreative()||p.isSpectator())throw Error('生存连接不可用');
          var data=p.getPersistentData().getCompound('xh7_research_actions');
          checks['本人制作动作跨档连续']=data.getBoolean('alloy')&&data.getBoolean('shaft')&&!data.getBoolean('power')&&!XHResearch.completed(p,'xh1:research_water_wheel');
          if(!checks['本人制作动作跨档连续']||count(p,'create:shaft')!==8||count(p,'minecraft:cobblestone')!==177)throw Error('旧档研究动作或留料不符');
          mark('原生恢复本人制作记录',p,{shaft:8,cobble:177,balance:20});
          var Move=Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
          var route=[[-878.5,84,191.5]];for(var xx=-877.5;xx<=-863.5;xx++)route.push([xx,84,191.5]);route.push([-863.5,84,190.5],[-863.5,84,189.5]);
          var index=0;XH12Natural.returnPath=[];XH12Natural.status='沿本人旧矿道返回地表前通道';
          var fail=function(err){XH12Natural.error=String(err);XH12Natural.status='回地表通道停止';};
          var free=function(pos){return w.hasChunkAt(pos)&&w.getBlockState(pos).getCollisionShape(w,pos).isEmpty()&&w.getBlockState(pos).getFluidState().isEmpty();};
          var walk=function(){if(XH12Natural.stop||XH12Natural.error)return;try{
            if(!XH12Natural.conn.isConnected()||p.isDeadOrDying())throw Error('行走期间掉线或死亡');
            if(index>=route.length){XH12Natural.status='已到旧石坑通道';mark('真实走回旧石坑通道',p,{steps:index});return;}
            var q=route[index],sx=Number(p.getX()),sy=Number(p.getY()),sz=Number(p.getZ()),dx=q[0]-sx,dy=q[1]-sy,dz=q[2]-sz;
            if(Math.abs(Math.abs(dx)+Math.abs(dz)-1)>0.15||(Math.abs(dy)>0.1&&Math.abs(dy-1)>0.1))throw Error('矿道路径不连续 '+index);
            var pos=new Pos(Math.floor(q[0]),q[1],Math.floor(q[2])),head=new Pos(pos.x,pos.y+1,pos.z),below=new Pos(pos.x,pos.y-1,pos.z);
            if(!free(pos)||!free(head)||!w.hasChunkAt(below)||!w.getBlockState(below).isCollisionShapeFullBlock(w,below))throw Error('矿道目标碰撞、头部空间或支撑不符 '+index);
            var frame=0,duration=dy>0.1?15:10,entry={index:index,from:[sx,sy,sz],target:q,frames:[]};XH12Natural.returnPath.push(entry);
            var advance=function(){if(XH12Natural.stop)return;try{
              frame++;var f=dy>0.1?Math.min(Math.max((frame-2)/6,0),1):Math.min(frame/10,1),x=sx+dx*f,z=sz+dz*f,y=sy;
              if(dy>0.1){var v=0.42,rise=0;for(var t=0;t<frame;t++){rise+=v;v=(v-0.08)*0.98;}y=sy+rise;if(frame>=8&&y<q[1])y=q[1];if(frame===duration)y=q[1];}
              var box=p.getBoundingBox().move(x-Number(p.getX()),y-Number(p.getY()),z-Number(p.getZ())),capped=false;
              if(dy>0.1&&!w.noCollision(p,box)&&y>sy+1.19){y=sy+1.19;capped=true;box=p.getBoundingBox().move(x-Number(p.getX()),y-Number(p.getY()),z-Number(p.getZ()));}
              if(!w.noCollision(p,box))throw Error('原生包围盒检测到矿道碰撞 '+index+' 帧 '+frame);
              p.connection.handleMovePlayer(new Move(x,y,z,dy<0.1||(frame>=9&&Math.abs(y-q[1])<0.01)));
              entry.frames.push({requested:[x,y,z],actual:[Number(p.getX()),Number(p.getY()),Number(p.getZ())],ceilingLimited:capped});
              if(frame<duration){server.scheduleInTicks(1,advance);return;}
              if(Math.abs(Number(p.getX())-q[0])>0.12||Math.abs(Number(p.getY())-q[1])>0.12||Math.abs(Number(p.getZ())-q[2])>0.12)throw Error('原生跳跃或行走未到矿道 '+index);
              index++;server.scheduleInTicks(1,walk);
            }catch(err){fail(err);}};server.scheduleInTicks(1,advance);
          }catch(err){fail(err);}};server.scheduleInTicks(1,walk);
        } else if(phase==='checkpoint'){
          notes['进度']={status:XH12Natural.status,error:XH12Natural.error,steps:XH12Natural.returnPath?XH12Natural.returnPath.length:0,balance:Number(LDShop.balance(LDShop.snapshot(XH12Natural.p)))};
          checks['折返过程无异常']=!XH12Natural.error&&XH12Natural.conn.isConnected();
          if(!checks['折返过程无异常']){XH12Natural.stop=true;XH12Natural.heartbeat.active=false;notes['玩家最终状态']=snapshot(XH12Natural.p);notes['动作与耗时']=XH12Natural.actions;notes['折返路径']=XH12Natural.returnPath;notes['清理']=cleanup();}
        } else if(phase==='finish'){
          XH12Natural.stop=true;XH12Natural.heartbeat.active=false;var p=XH12Natural.p;
          notes['玩家最终状态']=snapshot(p);notes['动作与耗时']=XH12Natural.actions;notes['折返路径']=XH12Natural.returnPath;
          notes['状态']=XH12Natural.status;notes['异常']=XH12Natural.error;notes['保活']={received:XH12Natural.heartbeat.received,replied:XH12Natural.heartbeat.replied,error:XH12Natural.heartbeat.error};
          checks['真实走回旧石坑通道']=XH12Natural.status==='已到旧石坑通道'&&!XH12Natural.error&&count(p,'create:shaft')===8&&count(p,'minecraft:cobblestone')===177;
          checks['挑战回复无缺失']=!XH12Natural.heartbeat.error&&XH12Natural.heartbeat.received===XH12Natural.heartbeat.replied;
          checks['玩家仍在线生存']=server.getPlayerList().getPlayers().contains(p)&&!p.isCreative()&&XH12Natural.conn.isConnected();
          notes['证据边界']='沿该玩家此前走过的矿道逐tick步行跳跃，未提供物料或传送；研究动力、试炼和晋升未测。';
          notes['清理']=cleanup();checks['清理连接']=notes['清理'].length===0&&!server.getConnection().getConnections().contains(XH12Natural.conn);
        }
      }catch(err){XH12Natural.stop=true;error=String(err);notes['堆栈']=String(err.stack);if(XH12Natural.heartbeat)XH12Natural.heartbeat.active=false;try{notes['清理']=cleanup();}catch(ignored){}}
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
    })
)));
