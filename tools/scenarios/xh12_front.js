// PHASES: setup,wait:1,client,wait:1,resume,wait:3,start,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:1,finish
// 从 stage38 同一生存档继续，真实打开已有熔炉、投入煤与矿并记录燃烧剩余。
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
        var a=[]; for(var i=0;i<p.getInventory().getContainerSize();i++){var it=p.getInventory().getItem(i);if(!it.isEmpty())a.push({slot:i,id:String(it.id),count:Number(it.getCount()),damage:Number(it.getDamageValue()),maxDamage:Number(it.getMaxDamage())});}
        return {uuid:String(p.uuid),dimension:String(p.serverLevel().dimension),x:Number(p.getX()),y:Number(p.getY()),z:Number(p.getZ()),
          creative:!!p.isCreative(),spectator:!!p.isSpectator(),fakePlayer:p instanceof FakePlayer,op:!!server.getPlayerList().isOp(p.getGameProfile()),
          permissions:{level0:!!p.hasPermissions(0),level1:!!p.hasPermissions(1),level2:!!p.hasPermissions(2),level3:!!p.hasPermissions(3),level4:!!p.hasPermissions(4)},
          health:Number(p.getHealth()),maxHealth:Number(p.getMaxHealth()),food:Number(p.getFoodData().getFoodLevel()),saturation:Number(p.getFoodData().getSaturationLevel()),online:server.getPlayerList().getPlayers().contains(p),level:Number(LDLevel.level(p)),stage:Number(LDLevel.stage(p)),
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
          checks['旧档开局物品数量一致']=XH12Natural.initial.inventory.length===31&&count(fresh,'minecraft:coal')===3&&count(fresh,'minecraft:raw_copper')===34&&count(fresh,'minecraft:raw_iron')===2&&count(fresh,'minecraft:iron_ingot')===2&&count(fresh,'minecraft:copper_ingot')===3&&count(fresh,'minecraft:cobblestone')===171&&count(fresh,'create:shaft')===7&&count(fresh,'create:andesite_alloy')===2&&count(fresh,'minecraft:iron_nugget')===5&&count(fresh,'minecraft:bucket')===1&&count(fresh,'minecraft:torch')===30;
          checks['旧档经验和研究连续']=XH12Natural.initial.xp===94&&XH12Natural.initial.researchWater&&!XH12Natural.initial.researchMagic;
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
          checks['旧档位置与背包保持']=String(p.serverLevel().dimension)==='minecraft:overworld'&&Math.abs(Number(p.getX())-(-878.5))<0.1&&
            Math.abs(Number(p.getY())-83)<0.1&&Math.abs(Number(p.getZ())-192.5)<0.1&&Number(LDShop.balance(LDShop.snapshot(p)))===old.balance;
          if(!checks['旧档位置与背包保持'])throw Error('原生登录未恢复先前位置或余额');
          mark('同一玩家旧档连续',p);
        } else if(phase==='start'){
          XH12Natural.scan();var p=XH12Natural.p,w=p.serverLevel(),pos=new Pos(-878,83,192);
          var ServerMenus=Java.loadClass('cn.xinhuo.compat.ServerMenus');
          var Vec=Java.loadClass('net.minecraft.world.phys.Vec3'),Clip=Java.loadClass('net.minecraft.world.level.ClipContext'),ClipBlock=Java.loadClass('net.minecraft.world.level.ClipContext$Block'),ClipFluid=Java.loadClass('net.minecraft.world.level.ClipContext$Fluid');
          if(!XH12Natural.conn.isConnected()||!XH12Natural.heartbeat.active||p.isCreative()||p.isSpectator())throw Error('生存连接不可用');
          var data=p.getPersistentData().getCompound('xh7_research_actions');
          checks['本人水轮研究跨档连续']=data.getBoolean('alloy')&&data.getBoolean('shaft')&&data.getBoolean('power')&&XHResearch.completed(p,'xh1:research_water_wheel');
          if(!checks['本人水轮研究跨档连续']||String(w.getBlock(pos.x,pos.y,pos.z).id)!=='minecraft:furnace')throw Error('研究或原有熔炉不符');
          XH12Natural.smelt={furnace:[pos.x,pos.y,pos.z],stages:[],observedEntities:[]};XH12Natural.status='准备本人原有熔炉';
          var ItemEntity=Java.loadClass('net.minecraft.world.entity.item.ItemEntity'),Box=Java.loadClass('net.minecraft.world.phys.AABB');
          w.getEntitiesOfClass(ItemEntity,new Box(-883,80,187,-873,88,197)).forEach(function(en){var item=en.getItem();XH12Natural.smelt.observedEntities.push({uuid:String(en.uuid),id:String(item.id),count:Number(item.getCount()),pos:[Number(en.getX()),Number(en.getY()),Number(en.getZ())]});});
          var be=w.getBlockEntity(pos);if(!be)throw Error('熔炉方块实体不存在');
          var tagState=function(){var n=be.saveWithFullMetadata(w.registryAccess());return {burn:Number(n.getShort('BurnTime')),cook:Number(n.getShort('CookTime')),cookTotal:Number(n.getShort('CookTimeTotal')),items:String(n.get('Items')),tick:Number(server.tickCount),elapsedMs:Date.now()-XH12Natural.started};};
          XH12Natural.smelt.before=tagState();
          var ray=w.clip(new Clip(p.getEyePosition(),new Vec(-877.99,83.02,192.5),ClipBlock.OUTLINE,ClipFluid.NONE,p)),hit=ray.getBlockPos();
          XH12Natural.smelt.ray={hit:[hit.x,hit.y,hit.z],face:String(ray.getDirection())};
          if(hit.x!==pos.x||hit.y!==pos.y||hit.z!==pos.z)throw Error('原有熔炉不在本人原生射线');
          if(XH12Natural.smelt.before.burn!==0||XH12Natural.smelt.before.cook!==0)throw Error('原有熔炉存在需先核对的燃烧或加工余量');
          p.gameMode.useItemOn(p,w,p.getMainHandItem(),Hand.MAIN_HAND,ray);
          if(Number(ServerMenus.slotCount(p))!==39)throw Error('本人右键未打开原有熔炉');
          XH12Natural.furnaceOpen=true;
          var readSlot=function(i){var v=ServerMenus.slotItem(p,i);return {id:String(v.id),count:v.isEmpty()?0:Number(v.getCount())};};
          XH12Natural.readSmelt=function(){return {input:readSlot(0),fuel:readSlot(1),output:readSlot(2),blockEntity:tagState()};};
          XH12Natural.smelt.open=XH12Natural.readSmelt();
          if(XH12Natural.smelt.open.input.count||XH12Natural.smelt.open.fuel.count||XH12Natural.smelt.open.output.count)throw Error('熔炉原有槽位非空');
          mark('真实打开原有熔炉',p,XH12Natural.smelt.open);
          var findItem=function(id){for(var i=0;i<36;i++){var v=p.getInventory().getItem(i);if(!v.isEmpty()&&String(v.id)===id)return i;}return -1;};
          var invSlot=function(i){return i<9?30+i:i-6;};
          var put=function(id,n,target){var i=findItem(id),before=count(p,id);if(i<0||before<n)throw Error('自然材料不足 '+id);
            ServerMenus.click(p,invSlot(i),0,Click.PICKUP);for(var j=0;j<n;j++)ServerMenus.click(p,target,1,Click.PICKUP);
            if(!ServerMenus.carried(p).isEmpty())ServerMenus.click(p,invSlot(i),0,Click.PICKUP);
            var v=ServerMenus.slotItem(p,target);if(!ServerMenus.carried(p).isEmpty()||String(v.id)!==id||Number(v.getCount())!==n||count(p,id)!==before-n)throw Error('本人菜单投入不符 '+id);
          };
          var take=function(id,n){var i=findItem(id),before=count(p,id),v=ServerMenus.slotItem(p,2);if(i<0||String(v.id)!==id||Number(v.getCount())!==n)throw Error('本人取出前产物不符 '+id);
            ServerMenus.click(p,2,0,Click.PICKUP);ServerMenus.click(p,invSlot(i),0,Click.PICKUP);
            if(!ServerMenus.carried(p).isEmpty()||count(p,id)!==before+n)throw Error('本人菜单取产物不符 '+id);
          };
          var fail=function(err){XH12Natural.error=String(err);XH12Natural.status='熔炼中断';
            try{if(XH12Natural.furnaceOpen)XH12Natural.smelt.onError=XH12Natural.readSmelt();mark('异常时真实库存',p,XH12Natural.smelt.onError||null);if(XH12Natural.furnaceOpen){p.doCloseContainer();XH12Natural.furnaceOpen=false;}}catch(e){XH12Natural.closeError=String(e);}
            XH12Natural.stop=true;if(XH12Natural.heartbeat)XH12Natural.heartbeat.active=false;
            try{XH12Natural.earlyCleanup=cleanup();}catch(e){XH12Natural.earlyCleanupError=String(e);}
          };
          var poll=function(id,n,done){var begin=Number(server.tickCount),stage={result:id,count:n,startTick:begin,startMs:Date.now()-XH12Natural.started};XH12Natural.smelt.stages.push(stage);
            var step=function(){if(XH12Natural.stop||XH12Natural.error)return;try{
              if(!XH12Natural.conn.isConnected()||p.isDeadOrDying()||String(w.getBlock(pos.x,pos.y,pos.z).id)!=='minecraft:furnace')throw Error('熔炼过程连接或熔炉异常');
              var v=ServerMenus.slotItem(p,2);
              if(String(v.id)===id&&Number(v.getCount())===n){stage.ready=XH12Natural.readSmelt();take(id,n);stage.after=XH12Natural.readSmelt();stage.endTick=Number(server.tickCount);stage.endMs=Date.now()-XH12Natural.started;done();return;}
              if(Number(server.tickCount)-begin>n*200+600)throw Error('熔炉原生等待超时 '+id);
              server.scheduleInTicks(20,step);
            }catch(err){fail(err);}};server.scheduleInTicks(20,step);
          };
          put('minecraft:raw_iron',2,0);put('minecraft:coal',2,1);mark('投入两粗铁与两煤',p,XH12Natural.readSmelt());XH12Natural.status='真实熔炼铁';
          poll('minecraft:iron_ingot',2,function(){mark('真实取出两铁锭',p,XH12Natural.readSmelt());put('minecraft:raw_copper',13,0);mark('投入十三粗铜',p,XH12Natural.readSmelt());XH12Natural.status='真实熔炼铜';
            poll('minecraft:copper_ingot',13,function(){mark('真实取出十三铜锭',p,XH12Natural.readSmelt());XH12Natural.smelt.afterExtraction=XH12Natural.readSmelt();p.doCloseContainer();XH12Natural.furnaceOpen=false;
              if(count(p,'minecraft:raw_iron')!==0||count(p,'minecraft:raw_copper')!==21||count(p,'minecraft:iron_ingot')!==4||count(p,'minecraft:copper_ingot')!==16||count(p,'minecraft:coal')!==1)throw Error('自然熔炼收支不符');
              XH12Natural.status='真实铁铜熔炼完成';});});
        } else if(phase==='checkpoint'){
          notes['进度']={status:XH12Natural.status,error:XH12Natural.error,online:XH12Natural.conn.isConnected(),elapsedMs:Date.now()-XH12Natural.started};
          if(XH12Natural.furnaceOpen)notes['熔炉实时']=XH12Natural.readSmelt();
          checks['熔炼过程无异常']=!XH12Natural.error&&XH12Natural.conn.isConnected();
          if(!checks['熔炼过程无异常']){XH12Natural.stop=true;XH12Natural.heartbeat.active=false;notes['玩家最终状态']=snapshot(XH12Natural.p);notes['动作与耗时']=XH12Natural.actions;notes['熔炉']=XH12Natural.smelt;notes['提前清理']=XH12Natural.earlyCleanup||null;notes['提前清理异常']=XH12Natural.earlyCleanupError||null;notes['清理']=cleanup();}
        } else if(phase==='finish'){
          XH12Natural.stop=true;XH12Natural.heartbeat.active=false;var p=XH12Natural.p;
          notes['玩家最终状态']=snapshot(p);notes['动作与耗时']=XH12Natural.actions;notes['熔炉']=XH12Natural.smelt;notes['状态']=XH12Natural.status;notes['异常']=XH12Natural.error;
          notes['保活']={received:XH12Natural.heartbeat.received,replied:XH12Natural.heartbeat.replied,error:XH12Natural.heartbeat.error};
          checks['本人真实熔炼铁铜']=XH12Natural.status==='真实铁铜熔炼完成'&&!XH12Natural.error&&count(p,'minecraft:raw_iron')===0&&count(p,'minecraft:raw_copper')===21&&count(p,'minecraft:iron_ingot')===4&&count(p,'minecraft:copper_ingot')===16&&count(p,'minecraft:coal')===1;
          checks['留料与研究连续']=count(p,'create:andesite_alloy')===2&&count(p,'create:shaft')===7&&count(p,'minecraft:bucket')===1&&XHResearch.completed(p,'xh1:research_water_wheel');
          checks['挑战回复无缺失']=!XH12Natural.heartbeat.error&&XH12Natural.heartbeat.received===XH12Natural.heartbeat.replied;
          checks['玩家仍在线生存']=server.getPlayerList().getPlayers().contains(p)&&!p.isCreative()&&XH12Natural.conn.isConnected();
          if(XH12Natural.furnaceOpen){notes['最终熔炉槽位']=XH12Natural.readSmelt();p.doCloseContainer();XH12Natural.furnaceOpen=false;}
          else {var furnace=p.serverLevel().getBlockEntity(new Pos(-878,83,192));if(furnace){var ft=furnace.saveWithFullMetadata(p.serverLevel().registryAccess());notes['最终熔炉剩余']={burn:Number(ft.getShort('BurnTime')),cook:Number(ft.getShort('CookTime')),items:String(ft.get('Items')),tick:Number(server.tickCount)};}}
          notes['证据边界']='同UUID使用原有熔炉、本人自然采矿及真实菜单与方块实体tick；剩余燃烧时间只记录不折算为新煤。新增合金仅有拾取区间和候选表，不冒认为本人制作；脚本耗时非真人体验。';
          notes['清理']=cleanup();checks['清理连接']=notes['清理'].length===0&&!server.getConnection().getConnections().contains(XH12Natural.conn);
        }
      }catch(err){XH12Natural.stop=true;error=String(err);notes['堆栈']=String(err.stack);if(XH12Natural.heartbeat)XH12Natural.heartbeat.active=false;try{if(XH12Natural.furnaceOpen){notes['熔炉异常']=XH12Natural.readSmelt();XH12Natural.p.doCloseContainer();XH12Natural.furnaceOpen=false;}notes['清理']=cleanup();}catch(ignored){}}
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
    })
)));
