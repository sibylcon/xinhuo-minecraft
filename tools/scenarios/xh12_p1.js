// PHASES: setup,wait:1,client,wait:1,resume,wait:1,start,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,wait:45,checkpoint,finish
// STATUS_PROTOCOL: 1
// P1同UUID stage40自然采煤、熔石、背包制作石砖与固定建设委托。
var XH12Natural = {sequence:0};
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
        var p=XH12Natural.p,errors=[];
        try{if(p&&server.getPlayerList().getPlayers().contains(p))server.getPlayerList().remove(p);}catch(err){errors.push('移除玩家 '+String(err));}
        try{errors=errors.concat(LDTest.cleanup(server));}catch(err){errors.push('清理连接 '+String(err));}
        return errors;
      }

      XH12Natural.signal=function(state){JsonIO.write('kubejs/exported/scenario-status.json',{
        version:1,run_id:LDScenarioRun.id,sequence:++XH12Natural.sequence,state:state,
        failure:XH12Natural.firstFailure||null});};
      XH12Natural.signal('running');
      XH12Natural.fail=function(err){
        if(XH12Natural.firstFailure)return;
        XH12Natural.firstFailure={message:String(err),tick:Number(server.tickCount),time:Date.now()};
        XH12Natural.error=String(err);XH12Natural.active=false;
        if(XH12Natural.heartbeat)XH12Natural.heartbeat.active=false;
        var failure={version:1,run_id:LDScenarioRun.id,failure:XH12Natural.firstFailure,
          status:XH12Natural.status,checks:XH12Natural.checks,actions:XH12Natural.actions,
          mining:XH12Natural.mining||[],smelt:XH12Natural.smelt||null};
        try{if(XH12Natural.p)failure.player=snapshot(XH12Natural.p);}catch(err){failure.snapshotError=String(err);}
        try{if(XH12Natural.p)XH12Natural.p.doCloseContainer();}catch(err){failure.closeError=String(err);}
        failure.cleanup=cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json',failure);XH12Natural.signal('failed');
      };
      try {
        if(phase==='setup'){
          XH12Natural.started=Date.now();XH12Natural.checks={};XH12Natural.active=true;XH12Natural.actions=[];XH12Natural.status='初始化';XH12Natural.error=null;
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
          checks['旧档开局物品数量一致']=XH12Natural.initial.inventory.length===30&&count(fresh,'minecraft:coal')===9&&count(fresh,'minecraft:raw_copper')===24&&count(fresh,'minecraft:raw_iron')===0&&count(fresh,'minecraft:iron_ingot')===4&&count(fresh,'minecraft:copper_ingot')===16&&count(fresh,'minecraft:cobblestone')===185&&count(fresh,'create:shaft')===7&&count(fresh,'create:andesite_alloy')===2&&count(fresh,'minecraft:iron_nugget')===5&&count(fresh,'minecraft:bucket')===1&&count(fresh,'minecraft:torch')===30;
          checks['旧档经验和研究连续']=XH12Natural.initial.xp===102&&XH12Natural.initial.researchWater&&!XH12Natural.initial.researchMagic;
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
              h.polls++;XH12Natural.signal('running');
            }catch(err){h.error=String(err);h.active=false;if(XH12Natural.fail)XH12Natural.fail('模拟客户端：'+String(err));else XH12Natural.error=String(err);}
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
          var p=XH12Natural.p,w=p.serverLevel();
          var Menus=Java.loadClass('cn.xinhuo.compat.ServerMenus');
          var Move=Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
          var Action=Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
          var Vec=Java.loadClass('net.minecraft.world.phys.Vec3');
          var Clip=Java.loadClass('net.minecraft.world.level.ClipContext');
          var ClipBlock=Java.loadClass('net.minecraft.world.level.ClipContext$Block');
          var ClipFluid=Java.loadClass('net.minecraft.world.level.ClipContext$Fluid');
          var Dir=Java.loadClass('net.minecraft.core.Direction');
          XH12Natural.mining=[];XH12Natural.route=[];XH12Natural.checks={};
          XH12Natural.beforeOrder=JSON.parse(JSON.stringify(LDShop.getLedger().players[String(p.uuid)]||{}));
          if(LDShop.todayOrders(p).indexOf('building')<0)throw Error('固定建设委托今日不可见');
          if(XH12Natural.beforeOrder.day===LDShop.today()&&XH12Natural.beforeOrder.used&&XH12Natural.beforeOrder.used.building)throw Error('今日建设委托已经完成');
          var usedToday=XH12Natural.beforeOrder.day===LDShop.today()?XH12Natural.beforeOrder:{orders:0,earned:0};
          if(Number(usedToday.orders)>=LDShop.quota(p).daily_orders||Number(usedToday.earned)+16>LDShop.quota(p).daily_copper)throw Error('今日委托剩余额度不足');
          var safe=function(fn){if(!XH12Natural.active)return;try{
            if(!XH12Natural.conn.isConnected()||p.isDeadOrDying()||p.isCreative()||p.isSpectator())throw Error('自然生存连接或生命异常');
            fn();
          }catch(err){XH12Natural.fail(err);}};
          var later=function(ticks,fn){server.scheduleInTicks(ticks,function(){safe(fn);});};
          var rayTo=function(pos){return w.clip(new Clip(p.getEyePosition(),new Vec(pos.x+0.5,pos.y+0.5,pos.z+0.5),ClipBlock.OUTLINE,ClipFluid.NONE,p));};
          var dig=function(pos,done){
            var id=String(w.getBlock(pos.x,pos.y,pos.z).id);
            if(id==='minecraft:air'||id==='minecraft:cave_air'){done();return;}
            if(['minecraft:stone','minecraft:cobblestone','minecraft:coal_ore','minecraft:copper_ore','minecraft:iron_ore'].indexOf(id)<0)throw Error('矿道遇到未评估方块 '+id);
            p.getInventory().selected=6;
            if(String(p.getMainHandItem().id)!=='minecraft:iron_pickaxe'||p.getMainHandItem().getDamageValue()>240)throw Error('本人铁镐不足以继续安全开路');
            var hit=rayTo(pos),bp=hit.getBlockPos();
            if(bp.x!==pos.x||bp.y!==pos.y||bp.z!==pos.z)throw Error('矿道原生射线被挡 '+pos+' hit '+bp);
            var row={position:[pos.x,pos.y,pos.z],id:id,startTick:Number(server.tickCount),coalBefore:count(p,'minecraft:coal')};
            XH12Natural.mining.push(row);
            p.gameMode.handleBlockBreakAction(pos,Action.START_DESTROY_BLOCK,hit.getDirection(),w.getMaxBuildHeight(),XH12Natural.mining.length*2);
            later(40,function(){
              p.gameMode.handleBlockBreakAction(pos,Action.STOP_DESTROY_BLOCK,hit.getDirection(),w.getMaxBuildHeight(),XH12Natural.mining.length*2+1);
              if(String(w.getBlock(pos.x,pos.y,pos.z).id)!=='minecraft:air')throw Error('计时原生破坏未完成 '+pos);
              row.endTick=Number(server.tickCount);done();
            });
          };
          var walk=function(x,z,done){
            var floor=new Pos(x,82,z);
            if(!w.getBlockState(floor).isCollisionShapeFullBlock(w,floor))throw Error('矿道下一格底部不安全 '+floor);
            var sx=Number(p.getX()),sz=Number(p.getZ()),frame=0;
            if(Math.hypot(x+0.5-sx,z+0.5-sz)>1.05)throw Error('矿道不是逐格移动');
            var step=function(){safe(function(){frame++;var f=Math.min(frame/5,1);
              p.connection.handleMovePlayer(new Move(sx+(x+0.5-sx)*f,83,sz+(z+0.5-sz)*f,true));
              if(frame<5){later(1,step);return;}
              if(Math.abs(Number(p.getX())-(x+0.5))>0.08||Math.abs(Number(p.getZ())-(z+0.5))>0.08||Math.abs(Number(p.getY())-83)>0.08)throw Error('矿道移动被碰撞拒绝');
              XH12Natural.route.push([x,83,z]);later(15,done);
            });};step();
          };
          var enter=function(x,z,done){dig(new Pos(x,84,z),function(){dig(new Pos(x,83,z),function(){walk(x,z,done);});});};
          var find=function(id){for(var i=0;i<36;i++)if(String(p.getInventory().getItem(i).id)===id)return i;return -1;};
          var furnaceSlot=function(i){return i<9?30+i:i-6;};
          var put=function(id,n,target){var left=n;
            while(left>0){var i=find(id);if(i<0)throw Error('本人投入材料不足 '+id);
              var take=Math.min(left,Number(p.getInventory().getItem(i).getCount()));
              Menus.click(p,furnaceSlot(i),0,Click.PICKUP);
              for(var j=0;j<take;j++)Menus.click(p,target,1,Click.PICKUP);
              if(!Menus.carried(p).isEmpty())Menus.click(p,furnaceSlot(i),0,Click.PICKUP);
              if(!Menus.carried(p).isEmpty())throw Error('熔炉投入后鼠标有余料');left-=take;
            }
          };
          var deliver=function(){
            var before=snapshot(p),index=LDShop.todayOrders(p).indexOf('building');
            var rec=LDShop.getLedger().players[String(p.uuid)]||{},sameDay=rec.day===LDShop.today();
            var earnedBefore=sameDay?Number(rec.earned):0,ordersBefore=sameDay?Number(rec.orders):0;
            LDGui.open(p,'orders');Menus.click(p,10+index,0,Click.PICKUP);p.doCloseContainer();
            var immediate=snapshot(p);
            later(5,function(){
              var after=snapshot(p),ledger=LDShop.getLedger().players[String(p.uuid)];
              XH12Natural.order={before:before,immediate:immediate,after:after,ledger:JSON.parse(JSON.stringify(ledger)),earnedBefore:earnedBefore,ordersBefore:ordersBefore};
              XH12Natural.checks['真实委托扣64石砖']=count(p,'minecraft:stone_bricks')===0;
              XH12Natural.checks['建设委托账本恰记16铜']=Number(ledger.earned)===earnedBefore+16&&Number(ledger.orders)===ordersBefore+1;
              XH12Natural.checks['建设委托即时实付16铜']=immediate.balance===before.balance+16;
              XH12Natural.checks['今日账本建设只记一次']=ledger.day===LDShop.today()&&ledger.used.building===1;
              LDGui.open(p,'orders');Menus.click(p,10+index,0,Click.PICKUP);p.doCloseContainer();
              later(5,function(){
                XH12Natural.order.afterRepeat=snapshot(p);
                XH12Natural.checks['重复菜单交付不重发']=LDShop.balance(LDShop.snapshot(p))===after.balance&&LDShop.getLedger().players[String(p.uuid)].used.building===1;
                XH12Natural.checks['晋升留料完整']=count(p,'minecraft:iron_ingot')===4&&count(p,'minecraft:copper_ingot')===16&&count(p,'create:andesite_alloy')===2&&count(p,'minecraft:raw_copper')===24;
                if(Object.keys(XH12Natural.checks).some(function(k){return !XH12Natural.checks[k];}))throw Error('自然建设委托验收失败');
                mark('完成自然生产与固定建设委托',p,XH12Natural.order);XH12Natural.status='建设委托完成';
              });
            });
          };
          var craftBricks=function(){
            p.doCloseContainer();p.initInventoryMenu();
            if(Menus.slotCount(p)!==46||count(p,'minecraft:stone')!==64)throw Error('原生背包合成准备不符');
            var inventorySlot=function(i){return i<9?36+i:i;};
            for(var target=1;target<=4;target++){
              var i=find('minecraft:stone');Menus.click(p,inventorySlot(i),0,Click.PICKUP);
              for(var j=0;j<16;j++)Menus.click(p,target,1,Click.PICKUP);
              if(!Menus.carried(p).isEmpty())Menus.click(p,inventorySlot(i),0,Click.PICKUP);
            }
            for(var batch=0;batch<16;batch++){
              var out=Menus.slotItem(p,0);if(String(out.id)!=='minecraft:stone_bricks'||Number(out.getCount())!==4)throw Error('石砖原生配方结果不符');
              var slot=find('minecraft:stone_bricks');
              if(slot<0){for(var k=0;k<36;k++)if(p.getInventory().getItem(k).isEmpty()){slot=k;break;}}
              if(slot<0)throw Error('石砖背包无空位');
              Menus.click(p,0,0,Click.PICKUP);Menus.click(p,inventorySlot(slot),0,Click.PICKUP);
              if(!Menus.carried(p).isEmpty())throw Error('石砖合成鼠标有余料');
            }
            if(count(p,'minecraft:stone_bricks')!==64||count(p,'minecraft:stone')!==0)throw Error('真实石砖合成收支不符');
            XH12Natural.checks['本人原生背包制作64石砖']=true;mark('本人原生2乘2制作64石砖',p);deliver();
          };
          var smelt=function(){
            var pos=new Pos(-878,83,192);
            var hit=w.clip(new Clip(p.getEyePosition(),new Vec(-877.99,83.02,192.5),ClipBlock.OUTLINE,ClipFluid.NONE,p)),hp=hit.getBlockPos();
            XH12Natural.furnaceRay={eye:[Number(p.getX()),Number(p.getEyeY()),Number(p.getZ())],hit:[hp.x,hp.y,hp.z],face:String(hit.getDirection())};
            if(hp.x!==pos.x||hp.y!==pos.y||hp.z!==pos.z)throw Error('原熔炉射线不可达');
            var be=w.getBlockEntity(pos),tag=be.saveWithFullMetadata(w.registryAccess());
            if(Number(tag.getShort('BurnTime'))!==0||Number(tag.getShort('CookTime'))!==0)throw Error('原熔炉有未核余量');
            p.gameMode.useItemOn(p,w,p.getMainHandItem(),Hand.MAIN_HAND,hit);
            if(Menus.slotCount(p)!==39)throw Error('原熔炉未真实打开');
            for(var k=0;k<3;k++)if(!Menus.slotItem(p,k).isEmpty())throw Error('原熔炉槽非空');
            put('minecraft:cobblestone',64,0);put('minecraft:coal',8,1);
            XH12Natural.smelt={startTick:Number(server.tickCount),startTime:Date.now(),coalBefore:count(p,'minecraft:coal')+8,cobbleAfter:count(p,'minecraft:cobblestone')};
            XH12Natural.status='原生熔炉加工64石头';mark('本人投入64圆石和8煤',p,XH12Natural.smelt);
            var poll=function(){safe(function(){
              var result=Menus.slotItem(p,2);XH12Natural.smelt.lastOutput={id:String(result.id),count:Number(result.getCount()),tick:Number(server.tickCount)};
              if(String(result.id)==='minecraft:stone'&&Number(result.getCount())===64){
                Menus.click(p,2,0,Click.QUICK_MOVE);
                if(!Menus.slotItem(p,0).isEmpty()||!Menus.slotItem(p,1).isEmpty()||!Menus.slotItem(p,2).isEmpty()||count(p,'minecraft:stone')!==64)throw Error('熔炉真实取件或收支不符');
                XH12Natural.smelt.endTick=Number(server.tickCount);XH12Natural.smelt.endTime=Date.now();
                XH12Natural.checks['64石头原生熔炼并取出']=true;mark('本人取出64石头',p,XH12Natural.smelt);craftBricks();return;
              }
              if(Number(server.tickCount)-XH12Natural.smelt.startTick>13500)throw Error('自然熔炉加工超时');
              later(20,poll);
            });};later(20,poll);
          };
          var returnPath=function(){
            var back=XH12Natural.route.slice(0,-1).reverse();
            var step=function(){if(!back.length){walk(-879,192,smelt);return;}
              var q=back.shift();walk(q[0],q[2],step);};step();
          };
          var path=[];for(var x=-879;x<=-865;x++)path.push([x,191]);
          path.push([-865,192],[-864,192],[-864,193],[-865,193],[-866,193],[-866,194],[-865,194],[-864,194],[-864,195],[-865,195]);
          var next=function(){
            if(count(p,'minecraft:coal')>=8){
              XH12Natural.checks['已证自然煤跨失败档连续']=XH12Natural.initial.inventory.filter(function(v){return v.id==='minecraft:coal';})[0].count===9;mark('自然燃料跨失败档保持并续用原炉',p,{route:XH12Natural.route.slice()});returnPath();return;
            }
            if(!path.length)throw Error('本段矿道燃料仍不足');
            var q=path.shift();enter(q[0],q[1],next);
          };
          XH12Natural.status='本人真实矿道采煤';safe(next);
        } else if(phase==='checkpoint'){
          notes['进度']={status:XH12Natural.status,error:XH12Natural.error,elapsedMs:Date.now()-XH12Natural.started,player:snapshot(XH12Natural.p),smelt:XH12Natural.smelt||null};
          checks['自然阶段健康']=!XH12Natural.error&&XH12Natural.conn.isConnected();
        } else if(phase==='finish'){
          XH12Natural.active=false;XH12Natural.heartbeat.active=false;
          notes['玩家最终状态']=snapshot(XH12Natural.p);notes['动作与耗时']=XH12Natural.actions;notes['采矿']=XH12Natural.mining;
          notes['熔炉']=XH12Natural.smelt;notes['委托']=XH12Natural.order;notes['保活']=XH12Natural.heartbeat;
          checks=XH12Natural.checks;checks['自然建设流程完成']=XH12Natural.status==='建设委托完成'&&!XH12Natural.error;
          checks['保活挑战完整']=XH12Natural.heartbeat.received===XH12Natural.heartbeat.replied&&!XH12Natural.heartbeat.error;
          notes['清理']=cleanup();checks['清理连接']=notes['清理'].length===0&&!server.getConnection().getConnections().contains(XH12Natural.conn);
          if(Object.keys(checks).some(function(k){return !checks[k];}))throw Error('P1阶段未完成');
          XH12Natural.signal('completed');
        }
      }catch(err){error=String(err);notes['堆栈']=String(err.stack);XH12Natural.fail(err);}
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
    })
)));
