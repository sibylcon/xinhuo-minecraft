// PHASES: setup,wait:15,ready,start,wait:70,finish
// 本人从已付款续档沿单一直线短行；同一自然目标被击退后仅作有限步行追击。
// STATUS_PROTOCOL: 1
var F51Walk={checks:{},notes:{},seq:0,active:false,error:'',done:false,steps:0,attacks:[]};
ServerEvents.commandRegistry(e=>e.register(e.commands.literal('ld-scenario').then(
 e.commands.argument('phase',Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word()).requires(s=>s.hasPermission(2)).executes(ctx=>{
 var server=ctx.source.server,S=F51Walk,checks=S.checks,notes=S.notes;
 var phase=String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx,'phase'));
 var Pos=Java.loadClass('net.minecraft.core.BlockPos'),Move=Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos'),Box=Java.loadClass('net.minecraft.world.phys.AABB'),Mob=Java.loadClass('net.minecraft.world.entity.Mob'),Monster=Java.loadClass('net.minecraft.world.entity.monster.Monster'),Regions=Java.loadClass('cn.xinhuo.region.RegionRules');
 function count(id){var n=0;for(var i=0;i<36;i++){var x=S.p.getInventory().getItem(i);if(!x.isEmpty()&&String(x.id)===id)n+=Number(x.getCount());}return n;}
 function state(){var p=S.p;return {dimension:String(p.serverLevel().dimension),position:[Number(p.getX()),Number(p.getY()),Number(p.getZ())],health:Number(p.getHealth()),food:Number(p.getFoodData().getFoodLevel()),level:Number(LDLevel.level(p)),xp:Number(LDLevel.xp(p)),stage:Number(LDLevel.stage(p)),balance:Number(LDShop.balance(LDShop.snapshot(p))),gems:count('ars_nouveau:source_gem'),trial:XHTrial.progress(p,1),tick:Number(server.tickCount)};}
 function signal(s){JsonIO.write('kubejs/exported/scenario-status.json',{version:1,run_id:LDScenarioRun.id,sequence:++S.seq,state:s,failure:S.error?{message:S.error}:null});}
 function cleanup(){var a=[];try{if(S.p&&server.getPlayerList().getPlayers().contains(S.p))server.getPlayerList().remove(S.p);}catch(e){a.push(String(e));}try{a=a.concat(LDTest.cleanup(server));}catch(e){a.push(String(e));}return a;}
 function fail(err){if(S.error)return;S.error=String(err)+'\n'+String(err.stack||'');S.active=false;var f={version:1,run_id:LDScenarioRun.id,failure:{message:S.error},notes:notes,steps:S.steps,attacks:S.attacks};try{f.state=state();}catch(e){f.stateError=String(e);}try{f.cleanup=cleanup();}catch(e){f.cleanupError=String(e);}JsonIO.write('kubejs/exported/scenario-failure.json',f);signal('failed');}
 function later(t,fn){server.scheduleInTicks(t,function(){if(!S.active)return;try{if(!S.p.isAlive()||!S.conn.isConnected())throw Error('玩家死亡或断线，立即停止');if(Number(S.p.getHealth())<=6)throw Error('生命降至6或以下，停止保留现场');if(String(S.p.serverLevel().dimension)!=='liandong:hunting')throw Error('玩家离开猎场');fn();}catch(e){fail(e);}});}
 function dist(m){var p=S.p;return Math.sqrt(Math.pow(Number(m.getX())-Number(p.getX()),2)+Math.pow(Number(m.getY())-Number(p.getY()),2)+Math.pow(Number(m.getZ())-Number(p.getZ()),2));}
 function valid(m){if(!m||!m.isAlive()||m.isRemoved()||String(m.type)!=='minecraft:zombie')return false;var t=Regions.source(m);if(!t)return false;var reason=String(t.getString('spawn_reason'));return Number(t.getInt('version'))>0&&String(t.getString('dimension'))==='liandong:hunting'&&String(t.getString('region'))==='hunting_1'&&(reason==='NATURAL'||reason==='CHUNK_GENERATION');}
 function nearby(r){var p=S.p,w=p.serverLevel(),x=Number(p.getX()),y=Number(p.getY()),z=Number(p.getZ()),a=[];w.getEntitiesOfClass(Mob,new Box(x-r,y-6,z-r,x+r,y+6,z+r)).forEach(function(m){if(m.isAlive()&&!m.isRemoved()&&dist(m)<=r)a.push(m);});return a;}
 function threat(){var a=nearby(2.7).filter(function(m){return m instanceof Monster;});for(var i=0;i<a.length;i++)if(!valid(a[i]))throw Error('近身敌对不是有效自然僵尸，停止');return a.filter(valid).sort(function(a,b){return dist(a)-dist(b);})[0]||null;}
 function targetInfo(m){var t=Regions.source(m);return {uuid:String(m.uuid),reason:String(t.getString('spawn_reason')),position:[Number(m.getX()),Number(m.getY()),Number(m.getZ())],distance:dist(m),health:Number(m.getHealth())};}
 function damage(m){var x=m.persistentData.getCompound('xh7_trial_damage_v1'),total=Number(x.getDouble('total')),own=Number(x.getCompound('players').getDouble(String(S.p.uuid)));return {total:total,own:own,fraction:total>0?own/total:null,ambiguous:x.getBoolean('ambiguous')};}
 function targetTrace(label,m){
   var row={label:label,tick:Number(server.tickCount),uuid:null,alive:null,removed:null,type:null,source:null,currentRegion:null,health:null,distance:null,los:null,cooldown:Number(S.p.getAttackStrengthScale(.5)),errors:[]};
   try{row.uuid=String(m.uuid);row.alive=!!m.isAlive();row.removed=!!m.isRemoved();row.type=String(m.type);row.health=Number(m.getHealth());row.distance=dist(m);row.los=!!S.p.hasLineOfSight(m);}catch(e){row.errors.push('entity: '+String(e));}
   try{var t=Regions.source(m);if(t)row.source={version:Number(t.getInt('version')),dim:String(t.getString('dimension')),region:String(t.getString('region')),spawn_reason:String(t.getString('spawn_reason'))};}catch(e){row.errors.push('source: '+String(e));}
   try{var r=Regions.regionAt(m.level,m.blockPosition());if(r)row.currentRegion={version:Number(r.getInt('version')),dim:String(r.getString('dimension')),region:String(r.getString('region'))};}catch(e){row.errors.push('region: '+String(e));}
   notes.targetTrace.push(row);return row;
 }
 function replacement(old,cb){
   var oldId=old?String(old.uuid):'',a=nearby(8).filter(valid).filter(function(m){return String(m.uuid)!==oldId;}).sort(function(x,y){return dist(x)-dist(y);});
   if(!a.length)throw Error('原目标失效且8格内无其他合格自然僵尸，停止');
   targetTrace('replacement',a[0]);followTarget(a[0],cb,0,8);
 }
 function followTarget(m,cb,steps,limit){
   var trace=targetTrace('follow_check',m);threat();
   if(!valid(m)){replacement(m,cb);return;}
   var d=dist(m);if(!Number.isFinite(d)||d>limit)throw Error('目标超出有限追击范围，停止');
   if(d<=2.7){hit(m,cb);return;}
   if(steps>=40)throw Error('目标超过有限追击步数，停止');
   var p=S.p,dx=Number(m.getX())-Number(p.getX()),dz=Number(m.getZ())-Number(p.getZ()),flat=Math.sqrt(dx*dx+dz*dz);
   if(!Number.isFinite(flat)||flat<.01)throw Error('追击目标位置异常');
   var step=Math.min(.2,flat);move(dx/flat*step,dz/flat*step,function(){later(2,function(){followTarget(m,cb,steps+1,limit);});});
 }
 function hit(m,cb){
   var beforeCheck=targetTrace('hit_check',m);threat();
   if(!valid(m)){replacement(m,cb);return;}
   if(dist(m)>2.7){followTarget(m,cb,0,7);return;}
   if(!S.p.hasLineOfSight(m))throw Error('目标近战视线不可达');
   var scale=Number(S.p.getAttackStrengthScale(.5));if(!Number.isFinite(scale))throw Error('攻击冷却不可读');
   if(scale<.9){later(2,function(){followTarget(m,cb,0,7);});return;}
   var p=S.p,dx=Number(m.getX())-Number(p.getX()),dz=Number(m.getZ())-Number(p.getZ());p.yRot=Math.atan2(-dx,dz)*180/Math.PI;
   var pre=Number(m.getHealth()),item=String(p.getMainHandItem().id),source=targetInfo(m);if(item!=='minecraft:stone_sword')throw Error('本人石剑不可用');
   p.attack(m);var post=Number(m.getHealth());S.attacks.push({target:source,before:pre,after:post,scale:scale,tick:Number(server.tickCount),damage:damage(m)});targetTrace('hit_after',m);
   if(!(post<pre))throw Error('正常攻击未造成伤害，停止');
   if(m.isAlive())later(12,function(){targetTrace('cooldown_check',m);followTarget(m,cb,0,7);});
   else later(6,function(){targetTrace('death_check',m);notes.lastKillTrial=XHTrial.progress(p,1);cb();});
 }
 function move(dx,dz,cb){var p=S.p,w=p.serverLevel(),x=Number(p.getX()),y=Number(p.getY()),z=Number(p.getZ());if(Math.abs(y-64)>.05)throw Error('地面高度改变，停止');var nx=x+dx,nz=z+dz,feet=new Pos(Math.floor(nx),Math.floor(y),Math.floor(nz)),below=feet.below(),shape=w.getBlockState(below).getCollisionShape(w,below),bbox=p.getBoundingBox().move(dx,0,dz);if(!w.hasChunkAt(feet)||shape.isEmpty()||Math.abs(Number(shape.bounds().maxY)-1)>.02||!w.noCollision(p,bbox))throw Error('短直线路径地形受阻，停止');p.connection.handleMovePlayer(new Move(nx,y,nz,true));if(Math.abs(Number(p.getX())-nx)>.15||Math.abs(Number(p.getZ())-nz)>.15)throw Error('服务器未接受正常步行');cb();}
 function walk(){var p=S.p,m=threat();if(m){hit(m,function(){later(2,walk);});return;}if(S.steps>=225){later(20,afterWalk);return;}if(S.steps%20===0){var available=nearby(48).filter(valid);if(!available.length)throw Error('短程范围内有效自然目标缺失，停止');notes.checkpoints.push({step:S.steps,state:state(),nearby:available.slice(0,8).map(targetInfo)});}move(.2,0,function(){S.steps++;later(2,walk);});}
 function afterWalk(){notes.afterWalk=state();if(!notes.afterWalk.trial.exploration)throw Error('真实短直线步行未取得探索凭证');checks['本人步行探索凭证']=true;seek();}
 function seek(){var trial=XHTrial.progress(S.p,1);if(trial.completed){S.done=true;notes.afterCombat=state();notes.onlineBeforeCleanup=S.p.isAlive()&&S.conn.isConnected();S.active=false;notes.earlyCleanup=cleanup();if(!notes.onlineBeforeCleanup||notes.earlyCleanup.length)throw Error('完成后玩家或清理异常');signal('completed');return;}var m=threat();if(m){hit(m,function(){later(6,seek);});return;}var a=nearby(8).filter(valid).sort(function(x,y){return dist(x)-dist(y);});if(!a.length)throw Error('近处无可用自然僵尸，按止损停止');followTarget(a[0],function(){later(6,seek);},0,8);}
 try{
  if(phase==='setup'){
   var carrier=LDTest.online(server,{stayInWorld:true,tickConnection:true});S.conn=carrier.connection.getConnection();server.getPlayerList().remove(carrier);var GP=Java.loadClass('com.mojang.authlib.GameProfile'),UUID=Java.loadClass('java.util.UUID'),Cookie=Java.loadClass('net.minecraft.server.network.CommonListenerCookie');var gp=new GP(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'),'XH12Natural');S.p=LDTest.player(server,'XH12Natural',gp);server.getPlayerList().placeNewPlayer(S.conn,S.p,Cookie.createInitial(gp,false));notes.initial=state();notes.checkpoints=[];notes.targetTrace=[];notes.initialTargets=nearby(48).filter(valid).map(targetInfo);var region=XHHunting.position(S.p);notes.initialInSafe=!!region&&XHHunting.safe(S.p.level,S.p.blockPosition(),region);
   checks['真实猎场玩家和装备就绪']=notes.initial.dimension==='liandong:hunting'&&notes.initial.balance===103&&notes.initial.gems===5&&notes.initial.trial.kills===0&&!notes.initial.trial.exploration&&S.p.isAlive()&&!S.p.isCreative()&&String(S.p.getInventory().getItem(1).id)==='minecraft:stone_sword';if(!checks['真实猎场玩家和装备就绪'])throw Error('自然猎场玩家、石剑或目标缺失');S.p.getInventory().selected=1;
   var Out=Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket'),In=Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket'),PO=Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket'),PI=Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket'),Bundle=Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');S.seen={};S.posSeen={};S.active=true;S.pulse=function(){if(!S.active)return;try{if(!S.p.isAlive()||!S.conn.isConnected()||Number(S.p.getHealth())<=6)throw Error('玩家死亡、断线或生命不高于6');var scan=function(q){if(q instanceof Out){var k=String(q.getId());if(!S.seen[k]){S.seen[k]=true;S.p.connection.handleKeepAlive(new In(q.getId()));}}else if(q instanceof PO){var k=String(q.getId());if(!S.posSeen[k]){S.posSeen[k]=true;S.p.connection.handleAcceptTeleportPacket(new PI(q.getId()));}}else if(q instanceof Bundle){var it=q.subPackets().iterator();while(it.hasNext())scan(it.next());}};var it=S.conn.channel().outboundMessages().iterator();while(it.hasNext())scan(it.next());if(!S.done){signal('running');server.scheduleInTicks(20,S.pulse);}}catch(e){fail(e);}};S.pulse();
  }else if(phase==='ready'){
   notes.ready={tick:Number(server.tickCount),elapsedTicks:Number(server.tickCount)-notes.initial.tick,centerChunkLoaded:S.p.serverLevel().hasChunkAt(S.p.blockPosition()),targets:nearby(48).filter(valid).map(targetInfo)};checks['实体加载后自然目标就绪']=notes.ready.elapsedTicks>=100&&notes.ready.centerChunkLoaded&&notes.ready.targets.length>0&&S.p.isAlive()&&S.conn.isConnected();if(!checks['实体加载后自然目标就绪'])throw Error('加载等待后目标或玩家仍未就绪，停止');
  }else if(phase==='start'){
   if(S.error||!checks['实体加载后自然目标就绪'])throw Error('目标未就绪');if(Math.abs(Number(S.p.getX())+113.3)>.3||Math.abs(Number(S.p.getZ())-.5)>.3||!notes.initialInSafe)throw Error('玩家不在续档安全区起点');checks['开始局部自然步行']=true;later(1,walk);
  }else if(phase==='finish'){
   S.active=false;notes.final=S.done?notes.afterCombat:state();notes.attacks=S.attacks;notes.steps=S.steps;checks['自然三杀与探索完成']=S.done&&notes.final.trial.completed&&notes.final.trial.kills===3&&notes.final.trial.exploration;checks['玩家在线生存']=S.done?notes.onlineBeforeCleanup:(S.p.isAlive()&&S.conn.isConnected());notes.cleanup=S.done?notes.earlyCleanup:cleanup();checks['清理连接']=notes.cleanup.length===0;if(!checks['自然三杀与探索完成']||!checks['玩家在线生存']||!checks['清理连接'])throw Error('短程探索或三杀未完成，停止');if(S.error)throw Error(S.error);signal('completed');
  }else throw Error('未知阶段');
 }catch(err){fail(err);}
 JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:S.error});return 1;
 }))));
