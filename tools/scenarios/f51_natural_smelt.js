// PHASES: setup,wait:2,start,wait:12,finish
// 自然档局部操作：只用已有圆石和木板，从玩家位置步行数格，四炉各装16圆石与11木板。
// 异常时停止，不重放；通过 --keep-world 保存原生停服后的实际现场。
var F51Smelt = {checks:{},notes:{},error:'',done:false};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s=>s.hasPermission(2)).executes(ctx=>{
    var phase=String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx,'phase'));
    var server=ctx.source.server, S=F51Smelt, checks=S.checks, notes=S.notes;
    var Pos=Java.loadClass('net.minecraft.core.BlockPos'), Move=Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
    var Vec=Java.loadClass('net.minecraft.world.phys.Vec3'), Clip=Java.loadClass('net.minecraft.world.level.ClipContext');
    var HitType=Java.loadClass('net.minecraft.world.phys.HitResult$Type'), Hand=Java.loadClass('net.minecraft.world.InteractionHand');
    var Menus=Java.loadClass('cn.xinhuo.compat.ServerMenus'), Click=Java.loadClass('net.minecraft.world.inventory.ClickType');
    var coords=[[-878,83,192],[-881,83,192],[-881,83,193],[-880,83,194]];
    function count(p,id) { var n=0; for(var i=0;i<36;i++){var st=p.getInventory().getItem(i);if(String(st.id)===id)n+=Number(st.getCount());}return n; }
    function chest() {var be=server.overworld().getBlockEntity(new Pos(-878,83,190)),a=[];if(!be)throw Error('基地箱缺失');for(var i=0;i<be.getContainerSize();i++){var s=be.getItem(i);if(!s.isEmpty())a.push([i,String(s.id),Number(s.getCount())]);}return a;}
    function snap() {var p=S.p;return {position:[Number(p.getX()),Number(p.getY()),Number(p.getZ())],health:Number(p.getHealth()),balance:Number(LDShop.balance(LDShop.snapshot(p))),xp:Number(LDLevel.xp(p)),level:Number(LDLevel.level(p)),stage:Number(LDLevel.stage(p)),cobble:count(p,'minecraft:cobblestone'),planks:count(p,'minecraft:birch_planks'),gems:count(p,'ars_nouveau:source_gem'),chest:chest()};}
    function cleanup(){var a=[];try{if(S.p)S.p.doCloseContainer();}catch(e){a.push(String(e));}try{if(S.p&&server.getPlayerList().getPlayers().contains(S.p))server.getPlayerList().remove(S.p);}catch(e){a.push(String(e));}try{a=a.concat(LDTest.cleanup(server));}catch(e){a.push(String(e));}return a;}
    function fail(e){if(!S.error){S.error=String(e)+'\n'+String(e.stack||'');S.active=false;}}
    function later(t,fn){server.scheduleInTicks(t,function(){if(!S.active)return;try{if(!S.p.isAlive()||!S.conn.isConnected())throw Error('玩家死亡或断线，停止动作');fn();}catch(e){fail(e);}});}
    function walk(x,y,z,cb){var p=S.p,w=p.serverLevel(),sx=Number(p.getX()),sy=Number(p.getY()),sz=Number(p.getZ()),tx=x+0.5,tz=z+0.5;
      if(Math.abs(sy-y)>0.01||Math.abs(tx-sx)+Math.abs(tz-sz)>1.1)throw Error('非局部平地步行');
      var pos=new Pos(x,y,z),head=new Pos(x,y+1,z),below=new Pos(x,y-1,z),shape=w.getBlockState(below).getCollisionShape(w,below);
      if(!w.hasChunkAt(pos)||!w.getBlockState(pos).getCollisionShape(w,pos).isEmpty()||!w.getBlockState(head).getCollisionShape(w,head).isEmpty()||shape.isEmpty()||Math.abs(y-1+Number(shape.bounds().maxY)-y)>0.02)throw Error('步行空间或支撑不符 '+pos);
      var frame=0;function step(){frame++;var xx=sx+(tx-sx)*frame/10,zz=sz+(tz-sz)*frame/10;var box=p.getBoundingBox().move(xx-Number(p.getX()),0,zz-Number(p.getZ()));if(!w.noCollision(p,box))throw Error('步行碰撞');p.connection.handleMovePlayer(new Move(xx,y,zz,true));if(frame<10)later(1,step);else {if(Math.abs(Number(p.getX())-tx)>0.15||Math.abs(Number(p.getZ())-tz)>0.15)throw Error('步行未到达');cb();}}later(1,step);
    }
    function openFurnace(a){var p=S.p,w=p.serverLevel(),target=new Pos(a[0],a[1],a[2]),offs=[[.5,.5,.5],[.5,.82,.5],[.5,.18,.5],[.18,.5,.5],[.82,.5,.5],[.5,.5,.18],[.5,.5,.82]],hit=null;
      for(var i=0;i<offs.length;i++){var o=offs[i],r=w.clip(new Clip(p.getEyePosition(),new Vec(a[0]+o[0],a[1]+o[1],a[2]+o[2]),Clip.Block.OUTLINE,Clip.Fluid.NONE,p));if(r.getType()===HitType.BLOCK&&r.getBlockPos().equals(target)){hit=r;break;}}
      if(!hit)throw Error('炉子无视线 '+a);p.getInventory().selected=6;p.gameMode.useItemOn(p,w,p.getMainHandItem(),Hand.MAIN_HAND,hit);if(Number(Menus.slotCount(p))!==39)throw Error('未打开炉菜单 '+a);
    }
    function put(id,n,dest){var p=S.p,left=n;while(left>0){var idx=-1;for(var i=0;i<36;i++)if(String(p.getInventory().getItem(i).id)===id){idx=i;break;}if(idx<0)throw Error('装炉缺 '+id);var amount=Math.min(left,Number(p.getInventory().getItem(idx).getCount())),slot=idx<9?30+idx:idx-6;Menus.click(p,slot,0,Click.PICKUP);for(var k=0;k<amount;k++)Menus.click(p,dest,1,Click.PICKUP);if(!Menus.carried(p).isEmpty())Menus.click(p,slot,0,Click.PICKUP);left-=amount;}if(!Menus.carried(p).isEmpty())throw Error('鼠标残留物品');}
    function load(index,cb){var p=S.p,a=coords[index];openFurnace(a);if(!Menus.slotItem(p,0).isEmpty()||!Menus.slotItem(p,1).isEmpty()||!Menus.slotItem(p,2).isEmpty())throw Error('炉子原本非空');var before={c:count(p,'minecraft:cobblestone'),f:count(p,'minecraft:birch_planks')};put('minecraft:cobblestone',16,0);put('minecraft:birch_planks',11,1);if(count(p,'minecraft:cobblestone')!==before.c-16||count(p,'minecraft:birch_planks')!==before.f-11)throw Error('装料数量不符');notes.loads.push({furnace:a,before:before,after:{c:count(p,'minecraft:cobblestone'),f:count(p,'minecraft:birch_planks')}});p.doCloseContainer();cb();}
    try {
      if(phase==='setup'){
        var carrier=LDTest.online(server,{stayInWorld:true,tickConnection:true});S.conn=carrier.connection.getConnection();server.getPlayerList().remove(carrier);
        var GP=Java.loadClass('com.mojang.authlib.GameProfile'),UUID=Java.loadClass('java.util.UUID'),Cookie=Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
        var gp=new GP(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'),'XH12Natural');S.p=LDTest.player(server,'XH12Natural',gp);server.getPlayerList().placeNewPlayer(S.conn,S.p,Cookie.createInitial(gp,false));
        notes.initial=snap();notes.loads=[];var p=S.p,row=LDShop.getLedger().players[String(p.uuid)]||{},today=LDShop.today(),quota=LDShop.quota(p);
        checks['自然档连续与账本可用']=String(p.uuid)==='57f26225-4ce0-4331-9dfa-1208fc496ad3'&&!p.isCreative()&&p.isAlive()&&notes.initial.level===9&&notes.initial.xp===1648&&notes.initial.balance===137&&notes.initial.cobble>=64&&notes.initial.planks>=44&&notes.initial.gems===5&&!LDShop.hasPending(p)&&LDShop.todayOrders(p).indexOf('building')>=0&&(String(row.day)!==today||(Number(row.orders||0)<Number(quota.daily_orders)&&Number(row.earned||0)+16<=Number(quota.daily_copper)&&!(row.used||{}).building));
        if(!checks['自然档连续与账本可用'])throw Error('自然档/账本前置不符');
        var Out=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket'),In=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket'),PO=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket'),PI=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket'),Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
        S.seen={};S.posSeen={};S.active=true;S.pulse=function(){if(!S.active)return;try{if(!S.p.isAlive()||!S.conn.isConnected())throw Error('玩家死亡或断线');var scan=function(packet){if(packet instanceof Out){var k=String(packet.getId());if(!S.seen[k]){S.seen[k]=true;S.p.connection.handleKeepAlive(new In(packet.getId()));}}else if(packet instanceof PO){var k=String(packet.getId());if(!S.posSeen[k]){S.posSeen[k]=true;S.p.connection.handleAcceptTeleportPacket(new PI(packet.getId()));}}else if(packet instanceof Bundle){var it=packet.subPackets().iterator();while(it.hasNext())scan(it.next());}};var it=S.conn.channel().outboundMessages().iterator();while(it.hasNext())scan(it.next());later(20,S.pulse);}catch(e){fail(e);}};S.pulse();
      }else if(phase==='start'){
        if(S.error)throw Error(S.error);var p=S.p;
        if(Math.abs(Number(p.getX())+878.5)>0.2||Math.abs(Number(p.getZ())-191.5)>0.2||Math.abs(Number(p.getY())-83)>0.1)throw Error('玩家并非基地起点');
        walk(-879,83,191,function(){walk(-879,83,192,function(){load(0,function(){walk(-880,83,192,function(){load(1,function(){walk(-880,83,193,function(){load(2,function(){load(3,function(){S.done=true;});});});});});});});});
        checks['启动局部装炉']=true;
      }else if(phase==='finish'){
        S.active=false;notes.final=snap();checks['四炉装料完成']=S.done&&notes.loads.length===4&&notes.final.cobble===notes.initial.cobble-64&&notes.final.planks===notes.initial.planks-44;
        checks['未动晋升材料与余额']=JSON.stringify(notes.final.chest)===JSON.stringify(notes.initial.chest)&&notes.final.gems===notes.initial.gems&&notes.final.balance===notes.initial.balance;
        checks['玩家在线生存']=S.p.isAlive()&&S.conn.isConnected();notes.cleanup=cleanup();checks['清理连接']=notes.cleanup.length===0;
        if(S.error)throw Error(S.error);
      }else throw Error('未知阶段');
    }catch(err){fail(err);S.active=false;try{notes.cleanup=cleanup();}catch(ignored){}}
    JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:S.error});return 1;
  }))));
