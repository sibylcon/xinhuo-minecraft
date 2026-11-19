// PHASES: setup,wait:150,finish
// 仅等待本人此前菜单装入的四炉自然烧石；不补物、不改变时间、怪物或区块加载规则。
// STATUS_PROTOCOL: 1
var F51Burn={checks:{},notes:{},seq:0,active:false,error:''};
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s=>s.hasPermission(2)).executes(ctx=>{
    var server=ctx.source.server,S=F51Burn,checks=S.checks,notes=S.notes;
    var phase=String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx,'phase'));
    var Pos=Java.loadClass('net.minecraft.core.BlockPos'),coords=[[-878,83,192],[-881,83,192],[-881,83,193],[-880,83,194]];
    function state(){var p=S.p,world=p.serverLevel(),f=coords.map(function(a){var be=world.getBlockEntity(new Pos(a[0],a[1],a[2]));if(!be)throw Error('熔炉缺失 '+a);var slots=[];for(var i=0;i<3;i++){var x=be.getItem(i);slots.push(x.isEmpty()?null:{id:String(x.id),count:Number(x.getCount())});}return {pos:a,slots:slots};});
      var inv={};for(var i=0;i<36;i++){var x=p.getInventory().getItem(i);if(!x.isEmpty())inv[String(x.id)]=(inv[String(x.id)]||0)+Number(x.getCount());}
      var be=world.getBlockEntity(new Pos(-878,83,190)),ch=[];if(!be)throw Error('基地箱缺失');for(var j=0;j<be.getContainerSize();j++){var v=be.getItem(j);if(!v.isEmpty())ch.push([j,String(v.id),Number(v.getCount())]);}
      return {position:[Number(p.getX()),Number(p.getY()),Number(p.getZ())],health:Number(p.getHealth()),balance:Number(LDShop.balance(LDShop.snapshot(p))),xp:Number(LDLevel.xp(p)),level:Number(LDLevel.level(p)),stage:Number(LDLevel.stage(p)),inventory:inv,chest:ch,furnaces:f,tick:Number(server.tickCount),time:Date.now()};}
    function signal(s){JsonIO.write('kubejs/exported/scenario-status.json',{version:1,run_id:LDScenarioRun.id,sequence:++S.seq,state:s,failure:S.error?{message:S.error}:null});}
    function cleanup(){var out=[];try{if(S.p&&server.getPlayerList().getPlayers().contains(S.p))server.getPlayerList().remove(S.p);}catch(e){out.push(String(e));}try{out=out.concat(LDTest.cleanup(server));}catch(e){out.push(String(e));}return out;}
    function fail(err){if(S.error)return;S.error=String(err)+'\n'+String(err.stack||'');S.active=false;var f={version:1,run_id:LDScenarioRun.id,failure:{message:S.error},notes:notes};try{f.state=state();}catch(e){f.stateError=String(e);}try{f.cleanup=cleanup();}catch(e){f.cleanupError=String(e);}JsonIO.write('kubejs/exported/scenario-failure.json',f);signal('failed');}
    function slotsValid(s){return s.furnaces.every(function(f){var i=f.slots[0],u=f.slots[1],o=f.slots[2];return (!i||i.id==='minecraft:cobblestone')&&(!u||u.id==='minecraft:birch_planks')&&(!o||o.id==='minecraft:stone')&&Number(i?i.count:0)+Number(o?o.count:0)===16;});}
    try{
      if(phase==='setup'){
        var carrier=LDTest.online(server,{stayInWorld:true,tickConnection:true});S.conn=carrier.connection.getConnection();server.getPlayerList().remove(carrier);
        var UUID=Java.loadClass('java.util.UUID'),GP=Java.loadClass('com.mojang.authlib.GameProfile'),Cookie=Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
        var gp=new GP(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'),'XH12Natural');S.p=LDTest.player(server,'XH12Natural',gp);server.getPlayerList().placeNewPlayer(S.conn,S.p,Cookie.createInitial(gp,false));
        notes.initial=state();checks['四炉原料连续']=slotsValid(notes.initial)&&notes.initial.balance===137&&Number(notes.initial.inventory['ars_nouveau:source_gem'])===5&&S.p.isAlive();
        if(!checks['四炉原料连续'])throw Error('装炉后物资或玩家状态不符');
        var Out=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket'),In=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket'),PO=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket'),PI=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket'),Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
        S.seen={};S.posSeen={};S.active=true;S.pulse=function(){if(!S.active)return;try{if(!S.p.isAlive()||!S.conn.isConnected())throw Error('等待期间玩家死亡或断线');var scan=function(packet){if(packet instanceof Out){var k=String(packet.getId());if(!S.seen[k]){S.seen[k]=true;S.p.connection.handleKeepAlive(new In(packet.getId()));}}else if(packet instanceof PO){var k=String(packet.getId());if(!S.posSeen[k]){S.posSeen[k]=true;S.p.connection.handleAcceptTeleportPacket(new PI(packet.getId()));}}else if(packet instanceof Bundle){var it=packet.subPackets().iterator();while(it.hasNext())scan(it.next());}};var it=S.conn.channel().outboundMessages().iterator();while(it.hasNext())scan(it.next());signal('running');server.scheduleInTicks(20,S.pulse);}catch(e){fail(e);}};S.pulse();
      }else if(phase==='finish'){
        S.active=false;notes.final=state();checks['烧炼物料守恒']=slotsValid(notes.final);checks['晋升材料与余额未动']=JSON.stringify(notes.initial.chest)===JSON.stringify(notes.final.chest)&&notes.final.balance===notes.initial.balance&&Number(notes.final.inventory['ars_nouveau:source_gem'])===5;
        checks['玩家仍在线生存']=S.p.isAlive()&&S.conn.isConnected();notes.tickDelta=notes.final.tick-notes.initial.tick;notes.wallSeconds=(notes.final.time-notes.initial.time)/1000;notes.cleanup=cleanup();checks['清理完成']=notes.cleanup.length===0;
        if(!Object.keys(checks).every(function(k){return checks[k];}))throw Error('自然烧炼检查失败');signal('completed');
      }else throw Error('未知阶段');
    }catch(err){fail(err);}
    JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:S.error});return 1;
  }))));
