// PHASES: setup,wait:1,client,wait:1,resume,wait:3,start,wait:30,checkpoint,wait:30,checkpoint,wait:30,finish
// 从 stage33 恢复本人转动水轮，以原生跳跃实测本人右键。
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
          health:Number(p.getHealth()),maxHealth:Number(p.getMaxHealth()),online:server.getPlayerList().getPlayers().contains(p),level:Number(LDLevel.level(p)),stage:Number(LDLevel.stage(p)),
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
          checks['读取旧档五铜一级安身']=XH12Natural.initial.uuid==='57f26225-4ce0-4331-9dfa-1208fc496ad3'&&XH12Natural.initial.balance===5&&XH12Natural.initial.level===1&&XH12Natural.initial.stage===0;
          checks['读取旧档生存模式']=!XH12Natural.initial.creative&&XH12Natural.initial.online;
          checks['旧档非假玩家非旁观非OP']=!XH12Natural.initial.spectator&&!XH12Natural.initial.fakePlayer&&!XH12Natural.initial.op;
          checks['旧档零命令权限']=!XH12Natural.initial.permissions.level1;
          checks['旧档开局物品数量一致']=XH12Natural.initial.inventory.length===28&&count(fresh,'minecraft:wooden_pickaxe')===1&&count(fresh,'minecraft:stone_pickaxe')===1&&count(fresh,'minecraft:iron_pickaxe')===1&&count(fresh,'minecraft:coal')===1&&count(fresh,'minecraft:torch')===30&&count(fresh,'minecraft:cobblestone')===174&&count(fresh,'minecraft:andesite')===0&&count(fresh,'create:shaft')===7&&count(fresh,'create:water_wheel')===0&&count(fresh,'minecraft:iron_nugget')===5&&count(fresh,'minecraft:smooth_basalt')===3&&count(fresh,'minecraft:dirt')===11&&count(fresh,'minecraft:iron_ingot')===2&&count(fresh,'minecraft:copper_ingot')===3&&count(fresh,'minecraft:crafting_table')===1&&count(fresh,'minecraft:flint')===1&&count(fresh,'minecraft:gravel')===2&&count(fresh,'farmersdelight:cabbage_seeds')===1&&count(fresh,'lightmanscurrency:coin_iron')===0&&count(fresh,'lightmanscurrency:coin_copper')===5&&count(fresh,'minecraft:bucket')===1&&count(fresh,'minecraft:birch_planks')===0&&count(fresh,'minecraft:stick')===1&&count(fresh,'tide:fishing_journal')===1&&count(fresh,'touhou_little_maid:smart_slab_init')===1&&count(fresh,'patchouli:guide_book')===1&&count(fresh,'supplementaries:fire_pit')===1&&count(fresh,'minecraft:white_bed')===1&&count(fresh,'ars_nouveau:worn_notebook')===1&&count(fresh,'kubejs:server_menu')===1;
          checks['旧档经验和研究连续']=XH12Natural.initial.xp===60&&!XH12Natural.initial.researchWater&&!XH12Natural.initial.researchMagic;
          checks['连接原生列表恰有一次']=Java.loadClass('java.util.Collections').frequency(server.getConnection().getConnections(),XH12Natural.conn)===1;
          if(!checks['读取旧档五铜一级安身']||!checks['读取旧档生存模式']||!checks['旧档非假玩家非旁观非OP']||!checks['旧档零命令权限']||!checks['旧档开局物品数量一致']||!checks['旧档经验和研究连续']||!checks['连接原生列表恰有一次'])throw Error('旧档连续性未成立，停止并清理');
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
          checks['旧档位置与背包保持']=String(p.serverLevel().dimension)==='minecraft:overworld'&&Math.abs(Number(p.getX())-(-848.5))<0.1&&
            Math.abs(Number(p.getY())-65)<0.1&&Math.abs(Number(p.getZ())-209.5)<0.1&&Number(LDShop.balance(LDShop.snapshot(p)))===old.balance;
          if(!checks['旧档位置与背包保持'])throw Error('原生登录未恢复先前位置或余额');
          mark('同一玩家旧档连续',p);
        } else if(phase==='start'){
          XH12Natural.scan();var p=XH12Natural.p,w=p.serverLevel(),wp=new Pos(-850,64,212);
          if(!XH12Natural.conn.isConnected()||!XH12Natural.heartbeat.active||p.isCreative()||p.isSpectator())throw Error('生存连接不可用');
          var data=p.getPersistentData().getCompound('xh7_research_actions');
          checks['本人制作动作跨档连续']=data.getBoolean('alloy')&&data.getBoolean('shaft')&&!data.getBoolean('power')&&!XHResearch.completed(p,'xh1:research_water_wheel');
          if(!checks['本人制作动作跨档连续']||count(p,'create:shaft')!==7||count(p,'minecraft:cobblestone')!==174||Number(LDShop.balance(LDShop.snapshot(p)))!==5||count(p,'minecraft:bucket')!==1||String(w.getBlock(wp.x,wp.y,wp.z).id)!=='create:water_wheel')throw Error('旧档研究动作、本人水轮或留料不符');
          var be=w.getBlockEntity(wp);if(!be||String(be.getPersistentData().getString('xh7_placed_by'))!==String(p.uuid))throw Error('水轮非本人持久所有者');
          XH12Natural.initialHealth=Number(p.getHealth());if(XH12Natural.initialHealth<=6)throw Error('自然生命过低，暂停本人研究');
          XH12Natural.trace=[];XH12Natural.proof=null;XH12Natural.wheel=null;XH12Natural.status='等待本人水轮自然恢复并右键';
          mark('原生恢复本人已导流水轮',p,{wheel:[wp.x,wp.y,wp.z],bucket:1,cobble:174,balance:5});
          var Move=Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos'),Rot=Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Rot');
          var Vec=Java.loadClass('net.minecraft.world.phys.Vec3'),Clip=Java.loadClass('net.minecraft.world.level.ClipContext'),ClipBlock=Java.loadClass('net.minecraft.world.level.ClipContext$Block'),ClipFluid=Java.loadClass('net.minecraft.world.level.ClipContext$Fluid');
          var fail=function(err){XH12Natural.error=String(err);XH12Natural.status='本人研究行动停止';};
          var jump=function(){var sx=Number(p.getX()),sy=Number(p.getY()),sz=Number(p.getZ()),frame=0,entry={action:'原生起跳并空中右键',frames:[]},clicked=false;XH12Natural.trace.push(entry);
            var tick=function(){if(XH12Natural.stop)return;try{
              if(p.isDeadOrDying()||Number(p.getHealth())<XH12Natural.initialHealth)throw Error('本人生命下降，暂停研究行动');
              frame++;var v=0.42,rise=0;for(var j=0;j<frame;j++){rise+=v;v=(v-0.08)*0.98;}var y=Math.max(sy,sy+rise);if(frame===15)y=sy;
              var box=p.getBoundingBox().move(0,y-Number(p.getY()),0);if(!w.noCollision(p,box))throw Error('原地跳跃发生实际碰撞 '+frame);
              p.connection.handleMovePlayer(new Move(sx,y,sz,y<=sy+0.001));entry.frames.push({requested:[sx,y,sz],actual:[Number(p.getX()),Number(p.getY()),Number(p.getZ())],onGround:!!p.onGround()});
              if(frame===4){
                var eye=p.getEyePosition(),tx=-849.5,ty=64.5,tz=212.5,dx=tx-Number(eye.x),dy=ty-Number(eye.y),dz=tz-Number(eye.z),yaw=Math.atan2(-dx,dz)*180/Math.PI,pitch=-Math.atan2(dy,Math.sqrt(dx*dx+dz*dz))*180/Math.PI;
                p.connection.handleMovePlayer(new Rot(yaw,pitch,!!p.onGround()));var ray=w.clip(new Clip(p.getEyePosition(),new Vec(tx,ty,tz),ClipBlock.OUTLINE,ClipFluid.NONE,p)),hit=ray.getBlockPos();
                entry.ray={tick:Number(server.tickCount),hit:[hit.x,hit.y,hit.z],face:String(ray.getDirection()),wanted:[wp.x,wp.y,wp.z],actualEye:[Number(p.getEyePosition().x),Number(p.getEyePosition().y),Number(p.getEyePosition().z)]};
                if(hit.x!==wp.x||hit.y!==wp.y||hit.z!==wp.z)throw Error('跳跃时真实射线仍未命中本人水轮');
                var live=w.getBlockEntity(wp);if(!live||!Number(live.getSpeed())||!Number(live.flowScore))throw Error('本人右键前水轮无动力');
                p.getInventory().selected=6;p.gameMode.useItemOn(p,w,p.getMainHandItem(),Hand.MAIN_HAND,ray);clicked=true;mark('本人跳跃中真实右键水轮',p,{speed:Number(live.getSpeed()),flow:Number(live.flowScore),ray:entry.ray});
              }
              if(frame<15){server.scheduleInTicks(1,tick);return;}if(!clicked||Math.abs(Number(p.getY())-sy)>0.12)throw Error('本人跳跃未真实落稳');
              server.scheduleInTicks(4,function(){if(XH12Natural.stop)return;try{
                var d=p.getPersistentData().getCompound('xh7_research_actions'),live=w.getBlockEntity(wp);
                XH12Natural.proof={alloy:!!d.getBoolean('alloy'),shaft:!!d.getBoolean('shaft'),power:!!d.getBoolean('power'),completed:!!XHResearch.completed(p,'xh1:research_water_wheel'),receipt:String(p.getPersistentData().getCompound('ld_research').getCompound('xh1:research_water_wheel'))};
                XH12Natural.wheel={pos:[wp.x,wp.y,wp.z],state:String(w.getBlockState(wp)),speed:live?Number(live.getSpeed()):0,flow:live?Number(live.flowScore):0};
                if(!XH12Natural.proof.alloy||!XH12Natural.proof.shaft||!XH12Natural.proof.power||!XH12Natural.proof.completed||!XH12Natural.wheel.speed||!XH12Natural.wheel.flow)throw Error('本人右键后研究凭证或动力未成立');
                XH12Natural.status='本人水轮通水研究完成';mark('本人水轮研究凭证完成',p,XH12Natural.proof);
              }catch(err){fail(err);}});
            }catch(err){fail(err);}};server.scheduleInTicks(1,tick);};
          var waitFlow=function(){if(XH12Natural.stop||XH12Natural.error)return;try{
            var live=w.getBlockEntity(wp);if(!live)throw Error('本人水轮实体缺失');var speed=Number(live.getSpeed()),flow=Number(live.flowScore);
            XH12Natural.wheel={pos:[wp.x,wp.y,wp.z],state:String(w.getBlockState(wp)),speed:speed,flow:flow};XH12Natural.trace.push({action:'读取本人水轮原生动力',tick:Number(server.tickCount),speed:speed,flow:flow});
            if(!speed||!flow){if(Number(server.tickCount)-XH12Natural.startTick>200)throw Error('存档恢复后本人水轮未自然恢复动力');server.scheduleInTicks(10,waitFlow);return;}
            mark('本人水轮自然恢复动力',p,XH12Natural.wheel);server.scheduleInTicks(1,jump);
          }catch(err){fail(err);}};XH12Natural.startTick=Number(server.tickCount);server.scheduleInTicks(10,waitFlow);
        } else if(phase==='checkpoint'){
          notes['进度']={status:XH12Natural.status,error:XH12Natural.error,steps:XH12Natural.trace?XH12Natural.trace.length:0,balance:Number(LDShop.balance(LDShop.snapshot(XH12Natural.p)))};
          checks['折返过程无异常']=!XH12Natural.error&&XH12Natural.conn.isConnected();
          if(!checks['折返过程无异常']){XH12Natural.stop=true;XH12Natural.heartbeat.active=false;notes['玩家最终状态']=snapshot(XH12Natural.p);notes['动作与耗时']=XH12Natural.actions;notes['通水轨迹']=XH12Natural.trace;notes['水轮状态']=XH12Natural.wheel;notes['本人凭证']=XH12Natural.proof||null;notes['清理']=cleanup();}
        } else if(phase==='finish'){
          XH12Natural.stop=true;XH12Natural.heartbeat.active=false;var p=XH12Natural.p;
          notes['玩家最终状态']=snapshot(p);notes['动作与耗时']=XH12Natural.actions;notes['通水轨迹']=XH12Natural.trace;notes['水轮状态']=XH12Natural.wheel;notes['本人凭证']=XH12Natural.proof||null;
          notes['状态']=XH12Natural.status;notes['异常']=XH12Natural.error;notes['保活']={received:XH12Natural.heartbeat.received,replied:XH12Natural.heartbeat.replied,error:XH12Natural.heartbeat.error};
          checks['本人真实通水研究完成']=XH12Natural.status==='本人水轮通水研究完成'&&!XH12Natural.error&&XH12Natural.proof&&XH12Natural.proof.completed&&XH12Natural.proof.power&&XH12Natural.wheel.speed!==0&&XH12Natural.wheel.flow!==0&&count(p,'minecraft:bucket')===1&&count(p,'create:shaft')===7&&count(p,'minecraft:iron_ingot')===2&&count(p,'minecraft:cobblestone')===174&&Number(LDShop.balance(LDShop.snapshot(p)))===5;
          checks['挑战回复无缺失']=!XH12Natural.heartbeat.error&&XH12Natural.heartbeat.received===XH12Natural.heartbeat.replied;
          checks['玩家仍在线生存']=server.getPlayerList().getPlayers().contains(p)&&!p.isCreative()&&XH12Natural.conn.isConnected();
          notes['证据边界']='同UUID继承此前真实导流的本人水轮与空桶，原生跳跃时射线右键；研究以本人凭证为准，试炼和晋升未测。';
          notes['清理']=cleanup();checks['清理连接']=notes['清理'].length===0&&!server.getConnection().getConnections().contains(XH12Natural.conn);
        }
      }catch(err){XH12Natural.stop=true;error=String(err);notes['堆栈']=String(err.stack);if(XH12Natural.heartbeat)XH12Natural.heartbeat.active=false;try{notes['清理']=cleanup();}catch(ignored){}}
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
    })
)));
