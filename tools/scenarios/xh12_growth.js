// PHASES: setup,wait:1,client,wait:1,resume,wait:1,start,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,wait:30,checkpoint,finish
// STATUS_PROTOCOL: 1
// 同UUID自然续档，离线地形辅助；真实逐格采掘、原生生存移动及自然拾取，不直接供料/补级。
// 纯控制逻辑与原生适配共用；Node只导出本对象，不注册/启动Minecraft。
var XH12MiningSafety = (function () {
  var AIR = ['minecraft:air', 'minecraft:cave_air'];
  var SOLID = ['minecraft:stone','minecraft:cobblestone','minecraft:andesite','minecraft:diorite',
    'minecraft:granite','minecraft:smooth_basalt','minecraft:coal_ore','minecraft:iron_ore',
    'minecraft:copper_ore','minecraft:deepslate','minecraft:bedrock','minecraft:dirt'];
  var BREAKABLE = SOLID.filter(function(id){return id!=='minecraft:bedrock'&&id!=='minecraft:dirt'&&id!=='minecraft:deepslate';}).concat(['minecraft:glow_lichen']);
  var limits = {scanHeight:16,stableTicks:40,waitTicks:200,maxBlocks:3,maxSteps:1};
  function key(p){return p.join(',');}
  function air(c){return !!c&&AIR.indexOf(c.id)>=0&&c.fluid===false;}
  function gravity(id){return /^(minecraft:(gravel|sand|red_sand|.*_concrete_powder|.*anvil|dragon_egg|suspicious_sand|suspicious_gravel))$/.test(id);}
  function cell(id){return id ? {id:id,fluid:id==='minecraft:water'||id==='minecraft:lava',full:SOLID.indexOf(id)>=0,gravity:gravity(id)} : null;}
  function known(c){return !!c&&typeof c.id==='string'&&typeof c.fluid==='boolean'&&typeof c.full==='boolean'&&typeof c.gravity==='boolean';}
  function stable(c){return known(c)&&!c.fluid&&!c.gravity&&c.full&&SOLID.indexOf(c.id)>=0;}
  function stop(reason,at){return {ok:false,reason:reason,at:at||null};}
  function inspect(read,from,to,moving){
    if(!from||!to||from.length!==3||to.length!==3||from.concat(to).some(function(n){return !Number.isFinite(n)||Math.floor(n)!==n;}))return stop('invalid_position');
    if(Math.abs(from[0]-to[0])+Math.abs(from[2]-to[2])!==1||Math.abs(from[1]-to[1])>1)return stop('discontinuous');
    var points={},rows=[],low=Math.min(from[1],to[1]),high=Math.max(from[1],to[1])+2;
    [from,to].forEach(function(p){for(var dx=-1;dx<=1;dx++)for(var dz=-1;dz<=1;dz++)points[[p[0]+dx,p[2]+dz].join(',')]=[p[0]+dx,p[2]+dz];});
    var columns=Object.keys(points).sort();
    for(var i=0;i<columns.length;i++){
      var xz=points[columns[i]],roof=false;
      for(var y=low;y<=high+limits.scanHeight;y++){
        var q=[xz[0],y,xz[1]],c=read(q);rows.push([q,c]);
        if(!known(c))return stop('unknown_block',q);
        if(c.fluid)return stop('fluid',q);
        if(c.gravity||gravity(c.id))return stop('gravity_column',q);
        if(!air(c)&&!stable(c)&&c.id!=='minecraft:glow_lichen')return stop('unassessed_block',q);
        if(y>high&&stable(c)){roof=true;break;}
      }
      if(!roof)return stop('unknown_column_top',[xz[0],high+limits.scanHeight,xz[1]]);
    }
    for(var j=0;j<2;j++){
      var p=j===0?from:to,b=[p[0],p[1]-1,p[2]],support=read(b);rows.push([b,support]);
      if(!stable(support))return stop('support_missing',b);
      if(j===0||moving){for(var h=0;h<=1;h++){var at=[p[0],p[1]+h,p[2]];if(!air(read(at)))return stop('head_or_feet_blocked',at);}}
    }
    return {ok:true,signature:JSON.stringify(rows),rows:rows,columns:columns.length};
  }
  function plan(read,from,to){
    var check=inspect(read,from,to,false);if(!check.ok)return check;
    var targets=[],q;
    // 下降先清眼位射线上格，再清头脚；上升先清当前头顶。
    if(to[1]>from[1])targets.push([from[0],from[1]+2,from[2]]);
    if(to[1]<from[1])targets.push([to[0],to[1]+2,to[2]]);
    targets.push([to[0],to[1]+1,to[2]],[to[0],to[1],to[2]]);
    var breaks=[];
    for(var i=0;i<targets.length;i++){q=targets[i];var c=read(q);if(air(c))continue;
      if(!known(c)||BREAKABLE.indexOf(c.id)<0)return stop('unassessed_dig',q);breaks.push(q);}
    if(breaks.length>limits.maxBlocks)return stop('block_budget');
    return {ok:true,targets:breaks,signature:check.signature};
  }
  function ray(hit,target,distance,reach){
    return hit&&hit.type==='BLOCK'&&key(hit.pos)===key(target)&&Number.isFinite(distance)&&Number.isFinite(reach)&&distance>=0&&distance<=reach;
  }
  function gate(s){
    if(!s||s.observable!==true||!s.check||!s.check.ok)return stop(s&&s.check&&!s.check.ok?s.check.reason:'observation_unavailable');
    if(s.connected!==true||s.survival!==true||!Number.isFinite(s.health)||s.health<20||s.collision!==false)return stop('player_unsafe');
    if(!Array.isArray(s.falling))return stop('observation_unavailable');
    if(s.falling.length)return stop('falling_entity');
    return {ok:true};
  }
  function windowState(){return {start:null,last:null,signature:null,stable:0,done:false,stopped:null};}
  function observe(state,s){
    if(state.stopped)return stop(state.stopped);
    if(state.done)return stop('window_already_complete');
    var g=gate(s);if(!g.ok){state.stopped=g.reason;return g;}
    if(!Number.isFinite(s.tick)||Math.floor(s.tick)!==s.tick||(state.last!==null&&s.tick!==state.last+1)){state.stopped='tick_gap';return stop(state.stopped);}
    if(state.start===null)state.start=s.tick;
    if(s.tick-state.start>=limits.waitTicks){state.stopped='stability_timeout';return stop(state.stopped);}
    state.stable=state.signature===s.check.signature?state.stable+1:0;
    state.signature=s.check.signature;state.last=s.tick;
    state.done=state.stable>=limits.stableTicks;
    return {ok:true,ready:state.done,stable:state.stable,elapsed:s.tick-state.start};
  }
  function moving(s,signature){var g=gate(s);if(!g.ok)return g;return s.check.signature===signature?{ok:true}:stop('world_changed_during_move');}
  function drops(before,after,entitiesBefore,entitiesAfter){
    var delta={},keys={};Object.keys(before).concat(Object.keys(after)).forEach(function(k){keys[k]=true;});
    Object.keys(keys).sort().forEach(function(k){delta[k]=(after[k]||0)-(before[k]||0);});
    return {inventoryDelta:delta,entitiesBefore:entitiesBefore,entitiesAfter:entitiesAfter,
      attribution:'仅记录观察；实体消失不证明拾取，背包净增不归因某实体；未拾物不计入库存'};
  }
  // 局部验证契约：动作、退出、保存读回分开；只有三者均证实才生成局部成功断点。
  var LOCAL_UUID='57f26225-4ce0-4331-9dfa-1208fc496ad3';
  var prerequisiteNames=['dotStopLineDisposition','independentReview','sourceReviewed','sameWorldAndPlayer',
    'machineExclusive','backupRestore','safeCandidate','nativeObservationReady','persistenceAdapterReady'];
  function hash(s){return typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);}
  function canonical(v){
    if(v===undefined)throw Error('未知字段');
    if(v===null||typeof v!=='object'){if(typeof v==='number'&&!Number.isFinite(v))throw Error('未知数值');return JSON.stringify(v);}
    if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
    return '{'+Object.keys(v).sort().map(function(k){return JSON.stringify(k)+':'+canonical(v[k]);}).join(',')+'}';
  }
  function same(a,b){return canonical(a)===canonical(b);}
  function position(p){return Array.isArray(p)&&p.length===3&&p.every(function(n){return Number.isFinite(n);});}
  function admission(request,verified){
    if(!request||!verified)return stop('local_prerequisites_missing');
    if(request.version!==1||request.scope!=='local_one_step'||request.failureCount!==2||
      typeof request.runId!=='string'||!request.runId||typeof request.decisionId!=='string'||!request.decisionId||
      request.uuid!==LOCAL_UUID||!hash(request.sourceSha256)||!hash(request.worldSha256))return stop('local_admission_invalid');
    if(!position(request.from)||!position(request.target)||request.from.concat(request.target).some(function(n){return Math.floor(n)!==n;})||
      Math.abs(request.from[0]-request.target[0])+Math.abs(request.from[2]-request.target[2])!==1||Math.abs(request.from[1]-request.target[1])>1||
      !Array.isArray(request.targets)||request.targets.length>limits.maxBlocks)return stop('local_scope_invalid');
    var allowed=[key([request.target[0],request.target[1],request.target[2]]),key([request.target[0],request.target[1]+1,request.target[2]])];
    if(request.target[1]<request.from[1])allowed.unshift(key([request.target[0],request.target[1]+2,request.target[2]]));
    if(request.target[1]>request.from[1])allowed.unshift(key([request.from[0],request.from[1]+2,request.from[2]]));
    var used={};for(var i=0;i<request.targets.length;i++){var q=request.targets[i];if(!position(q)||allowed.indexOf(key(q))<0||used[key(q)])return stop('local_scope_invalid');used[key(q)]=true;}
    for(var j=0;j<prerequisiteNames.length;j++){var name=prerequisiteNames[j],proof=verified.checks&&verified.checks[name];
      if(!proof||proof.ok!==true||!hash(proof.evidenceSha256))return stop('local_prerequisite_unverified',name);}
    for(var k=0;k<6;k++){var field=['runId','decisionId','sourceSha256','worldSha256','uuid','failureCount'][k];if(request[field]!==verified[field])return stop('local_binding_mismatch',field);}
    if(!same(request.from,verified.from)||!same(request.target,verified.target)||!same(request.targets,verified.targets))return stop('local_binding_mismatch','route');
    return {ok:true,request:JSON.parse(JSON.stringify(request))};
  }
  function localView(s,ledger){
    return {uuid:s.uuid,dimension:s.dimension,position:[s.x,s.y,s.z],health:s.health,food:s.food,level:s.level,stage:s.stage,
      xp:s.xp,balance:s.balance,researchWater:s.researchWater,researchMagic:s.researchMagic,inventory:s.inventory,ledger:ledger};
  }
  function viewKnown(v){
    if(!v||v.uuid!==LOCAL_UUID||v.dimension!=='minecraft:overworld'||!position(v.position)||
      !['health','food','level','stage','xp','balance'].every(function(k){return Number.isFinite(v[k]);})||
      typeof v.researchWater!=='boolean'||typeof v.researchMagic!=='boolean'||!v.ledger||typeof v.ledger!=='object'||Array.isArray(v.ledger)||!Array.isArray(v.inventory))return false;
    var slots={};return v.inventory.every(function(i){if(!i||!Number.isInteger(i.slot)||i.slot<0||i.slot>40||slots[i.slot]||typeof i.id!=='string'||!Number.isInteger(i.count)||i.count<1||!Number.isFinite(i.damage)||i.damage<0||!Number.isFinite(i.maxDamage)||i.maxDamage<0||typeof i.components!=='string'||!/^\{[\s\S]*\}$/.test(i.components)||i.count>64||(i.maxDamage>0&&i.count!==1))return false;slots[i.slot]=true;return true;});
  }
  function inventoryAllowed(before,after,blocks){
    var dropTypes={'minecraft:stone':['minecraft:cobblestone',1],'minecraft:cobblestone':['minecraft:cobblestone',1],
      'minecraft:andesite':['minecraft:andesite',1],'minecraft:diorite':['minecraft:diorite',1],'minecraft:granite':['minecraft:granite',1],
      'minecraft:smooth_basalt':['minecraft:smooth_basalt',1],'minecraft:coal_ore':['minecraft:coal',1],
      'minecraft:iron_ore':['minecraft:raw_iron',1],'minecraft:copper_ore':['minecraft:raw_copper',5]};
    var drops={},uses={},groups={};
    blocks.forEach(function(b){var d=dropTypes[b.id];if(d)drops[d[0]]=(drops[d[0]]||0)+d[1];uses[b.tool]=(uses[b.tool]||0)+1;});
    function group(items,side){items.forEach(function(it){var k=canonical({id:it.id,maxDamage:it.maxDamage,components:it.components});
      var g=groups[k]||(groups[k]={id:it.id,components:it.components,maxDamage:it.maxDamage,before:[],after:[]});
      for(var n=0;n<it.count;n++)g[side].push(it.damage);});}
    group(before,'before');group(after,'after');
    var added={},wear={};
    var keys=Object.keys(groups);
    for(var i=0;i<keys.length;i++){
      var g=groups[keys[i]],b=g.before.sort(function(x,y){return x-y;}),a=g.after.sort(function(x,y){return x-y;});
      if(a.length<b.length)return false; // 不接受任何原物品丢失或稳定组件替换。
      if(g.maxDamage>0){
        if(a.length!==b.length||!/minecraft:(stone|iron|wooden)_pickaxe$/.test(g.id))return false;
        for(var j=0;j<a.length;j++){if(a[j]<b[j]||a[j]>=g.maxDamage)return false;wear[g.id]=(wear[g.id]||0)+a[j]-b[j];}
      }else{
        if(a.some(function(d){return d!==0;}))return false;
        var delta=a.length-b.length;if(delta){if(g.components!=='{}')return false;added[g.id]=(added[g.id]||0)+delta;}
      }
    }
    if(!Object.keys(uses).every(function(id){return keys.some(function(k){var g=groups[k];return g.id===id&&g.maxDamage>0&&g.before.length>0;});}))return false;
    return Object.keys(added).every(function(id){return added[id]<=(drops[id]||0);})&&Object.keys(wear).every(function(id){return wear[id]<=(uses[id]||0);});
  }
  function localStop(state,kind,reason,detail){
    if(!state.firstCause)state.firstCause={kind:kind==='failed'?'failed':'unknown',reason:reason,detail:detail===undefined?null:detail};
    state.status=state.firstCause.kind;state.successCheckpoint=null;state.miningComplete=false;state.m1Complete=false;return state;
  }
  function localBegin(admitted,baseline,previousCheckpoint){
    var state={scope:'local_one_step',status:'running',firstCause:null,successCheckpoint:null,
      previousCheckpoint:previousCheckpoint||null,miningComplete:false,m1Complete:false,actions:null,exit:null,persistence:null};
    if(!admitted||admitted.ok!==true)return localStop(state,'unknown','local_not_admitted',admitted&&admitted.reason);
    state.request=JSON.parse(JSON.stringify(admitted.request));
    if(!viewKnown(baseline)||typeof previousCheckpoint!=='string'||!previousCheckpoint)return localStop(state,'unknown','baseline_unknown');
    var p=baseline.position,f=state.request.from;
    if(Math.abs(p[0]-f[0]-0.5)>0.08||Math.abs(p[1]-f[1])>0.08||Math.abs(p[2]-f[2]-0.5)>0.08||baseline.health!==20)return localStop(state,'failed','baseline_mismatch');
    state.baseline=JSON.parse(JSON.stringify(baseline));return state;
  }
  function localRecord(state,stage,e){
    if(state.firstCause)return state; // 后来的成功、清理或保存证据不得覆盖失败/未知首因。
    try{
      if(!e||e.runId!==state.request.runId)return localStop(state,'unknown','local_evidence_unbound');
      if(stage==='actions'){
        if(state.status!=='running')return localStop(state,'failed','local_stage_order');
        if(!viewKnown(e.end)||!Array.isArray(e.blocks)||!e.window||e.window.done!==true||e.window.stopped||
          !Number.isInteger(e.window.stable)||e.window.stable<limits.stableTicks||!Number.isInteger(e.window.start)||!Number.isInteger(e.window.last)||typeof e.window.signature!=='string'||!e.window.signature||e.window.stable>e.window.last-e.window.start||
          e.window.last-e.window.start<limits.stableTicks||e.window.last-e.window.start>=limits.waitTicks)return localStop(state,'unknown','local_action_evidence_unknown');
        var r=state.request,b=state.baseline,p=e.end.position;
        if(e.steps!==1||e.blocks.length!==r.targets.length||e.survival!==true||e.safe!==true||
          Math.abs(p[0]-r.target[0]-0.5)>0.08||Math.abs(p[1]-r.target[1])>0.08||Math.abs(p[2]-r.target[2]-0.5)>0.08||
          e.end.health!==b.health||e.end.food<=0||e.end.balance!==b.balance||e.end.xp<b.xp||e.end.level!==b.level||e.end.stage!==b.stage||
          e.end.researchWater!==b.researchWater||e.end.researchMagic!==b.researchMagic||!same(e.end.ledger,b.ledger))return localStop(state,'failed','local_action_mismatch');
        for(var i=0;i<e.blocks.length;i++){var block=e.blocks[i];if(!same(block.position,r.targets[i])||BREAKABLE.indexOf(block.id)<0||block.nativeBreak!==true||!/^minecraft:(stone|iron|wooden)_pickaxe$/.test(block.tool)||
          !Number.isFinite(block.startTick)||!Number.isFinite(block.endTick)||block.endTick<=block.startTick)return localStop(state,'failed','local_block_mismatch');}
        if(!inventoryAllowed(b.inventory,e.end.inventory,e.blocks))return localStop(state,'failed','local_inventory_changed_unaccounted');
        var countId=function(v,id){return v.inventory.reduce(function(n,it){return n+(it.id===id?it.count:0);},0);};
        for(var j=0;j<3;j++){var id=['minecraft:iron_ingot','minecraft:copper_ingot','create:andesite_alloy'][j];if(countId(b,id)!==countId(e.end,id))return localStop(state,'failed','local_reserved_material_changed',id);}
        state.actions=JSON.parse(JSON.stringify(e));state.status='awaiting_exit';
      }else if(stage==='exit'){
        if(state.status!=='awaiting_exit')return localStop(state,'failed','local_stage_order');
        if(!Array.isArray(e.cleanupErrors)||e.playerRemoved!==true||e.connectionRemoved!==true||e.heartbeatStopped!==true||!viewKnown(e.end))return localStop(state,'unknown','local_exit_unknown');
        if(e.cleanupErrors.length||!same(e.end,state.actions.end))return localStop(state,'failed','local_exit_mismatch');
        state.exit=JSON.parse(JSON.stringify(e));state.status='awaiting_persistence';
      }else if(stage==='persist'){
        if(state.status!=='awaiting_persistence')return localStop(state,'failed','local_stage_order');
        if(e.nativeSaveComplete!==true||e.processStopped!==true||!hash(e.worldAfterSha256)||!hash(e.playerFileSha256)||!hash(e.ledgerFileSha256)||!viewKnown(e.readback))return localStop(state,'unknown','local_persistence_unknown');
        if(e.sourceSha256!==state.request.sourceSha256||e.worldBeforeSha256!==state.request.worldSha256||!same(e.readback,state.actions.end))return localStop(state,'failed','local_persistence_mismatch');
        state.persistence=JSON.parse(JSON.stringify(e));state.status='local_complete';
        state.successCheckpoint={scope:'local_one_step',runId:state.request.runId,worldSha256:e.worldAfterSha256,playerFileSha256:e.playerFileSha256,ledgerFileSha256:e.ledgerFileSha256,
          position:e.readback.position.slice(),failureCount:2,fullMining:false,m1:false};
      }else return localStop(state,'unknown','local_stage_unknown',stage);
      return state;
    }catch(err){return localStop(state,'unknown','local_evidence_unreadable',String(err));}
  }
  function localPhase(flow,phase,runId){
    if(flow.phaseFailure)return stop(flow.phaseFailure);
    var next={setup:'client',client:'resume',resume:'start',start:'finish'},expected=flow.localPhase?next[flow.localPhase]:'setup';
    if((flow.localRunId&&flow.localRunId!==runId)||typeof runId!=='string'||!runId||
      (phase!==expected&&!(phase==='checkpoint'&&flow.localPhase==='start'))){flow.phaseFailure='local_phase_replay_or_order';return stop(flow.phaseFailure);}
    flow.localRunId=runId;if(phase!=='checkpoint')flow.localPhase=phase;return {ok:true};
  }
  // 仅组装证据；不运行保存、不声称进程退出，不生成成功断点。
  function pendingExport(state,preflight,metadata,capture){
    if(!state||state.firstCause||state.status!=='awaiting_persistence'||state.successCheckpoint||state.persistence)
      throw Error('pending_state_invalid');
    var admitted=admission(state.request,preflight);if(!admitted.ok)throw Error('pending_preflight_invalid');
    var r=state.request;
    if(!metadata||metadata.version!==1||metadata.scenario!=='xh12_growth'||metadata.id!==r.runId||
      metadata.sourceSha256!==r.sourceSha256||metadata.worldBeforeSha256!==r.worldSha256||
      typeof metadata.worldName!=='string'||!metadata.worldName||!metadata.dependencies||
      !Object.keys(metadata.dependencies).length||!Object.keys(metadata.dependencies).every(function(k){return hash(metadata.dependencies[k]);}))throw Error('pending_metadata_invalid');
    if(!capture||typeof capture.expectedPlayerSnbt!=='string'||!capture.expectedPlayerSnbt||
      typeof capture.expectedWorldIdentitySnbt!=='string'||!capture.expectedWorldIdentitySnbt||!Array.isArray(capture.nativeStacks)||
      capture.nativeStacks.length!==state.actions.end.inventory.length)throw Error('pending_capture_unknown');
    var slots={};capture.nativeStacks.forEach(function(it){
      if(!it||!Number.isInteger(it.slot)||slots[it.slot]||typeof it.snbt!=='string'||!it.snbt||
        !state.actions.end.inventory.some(function(e){return e.slot===it.slot;}))throw Error('pending_stack_unknown');slots[it.slot]=true;
    });
    return JSON.parse(JSON.stringify({version:1,kind:'xh12_native_pending',state:state,preflight:preflight,metadata:metadata,
      expectedPlayerSnbt:capture.expectedPlayerSnbt,expectedWorldIdentitySnbt:capture.expectedWorldIdentitySnbt,nativeStacks:capture.nativeStacks,
      realExecutionAuthorized:false,failureCount:2,miningComplete:false,m1Complete:false}));
  }
  function fullMining(rawIron,ironBlocks,checks){
    var valid=Number.isFinite(rawIron)&&Number.isFinite(ironBlocks)&&checks&&Object.keys(checks).length>0&&Object.keys(checks).every(function(k){return checks[k]===true;});
    return {miningComplete:!!valid&&rawIron>=12&&ironBlocks>=12,m1Complete:false,rawIronTarget:12,ironBlockTarget:12};
  }
  return {pendingExport:pendingExport,localPhase:localPhase,admission:admission,localView:localView,localBegin:localBegin,localRecord:localRecord,localStop:localStop,fullMining:fullMining,prerequisiteNames:prerequisiteNames,limits:limits,cell:cell,air:air,inspect:inspect,plan:plan,ray:ray,gate:gate,windowState:windowState,observe:observe,moving:moving,drops:drops};
})();
if (typeof module !== 'undefined' && module.exports) {
  module.exports = XH12MiningSafety;
} else {
// 本阶段不安装任何真实准入或停服后读回适配；第一道throw移除后仍缺省拒绝。
var XH12LocalAdmission=null, XH12LocalPreflight=null, XH12LocalReadbackProvider=null;
var XH12Natural = {sequence:0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      // 两轮真实失败止线：任何phase均先拒绝，早于信号、玩家加载和世界动作。仅Dot另段决定解除。
      throw Error('P20两轮真实失败止线：本版本仅静态及离线，禁止原生运行');
      var admitted=XH12MiningSafety.admission(XH12LocalAdmission,XH12LocalPreflight);
      if(!admitted.ok)throw Error('局部准入拒绝 '+admitted.reason);
      if(typeof XH12LocalReadbackProvider!=='function')throw Error('局部准入拒绝 persistence_adapter_unavailable');
      var phase=String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx,'phase'));
      if(typeof LDScenarioRun==='undefined'||admitted.request.runId!==LDScenarioRun.id)throw Error('局部准入拒绝 run_id_mismatch');
      var phaseGate=XH12MiningSafety.localPhase(XH12Natural,phase,admitted.request.runId);
      if(!phaseGate.ok){if(XH12Natural.local)XH12MiningSafety.localStop(XH12Natural.local,'failed',phaseGate.reason);throw Error('局部流程拒绝 '+phaseGate.reason);}
      var server=ctx.source.server, checks={}, notes={}, error='';
      var Pos=Java.loadClass('net.minecraft.core.BlockPos'), Hand=Java.loadClass('net.minecraft.world.InteractionHand');
      var Click=Java.loadClass('net.minecraft.world.inventory.ClickType');
      var FakePlayer=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
      function stableComponents(item,p){
        var tag=item.save(p.serverLevel().registryAccess());
        var components=tag.getCompound('components').copy();components.remove('minecraft:damage');return String(components);
      }
      // 声明已用本机1.21.1 SRG字节码核实；Rhino调用和保存时序仍未验。
      function capturePending(p){
        var NBT=Java.loadClass('net.minecraft.nbt.CompoundTag');
        var player=p['saveWithoutId(net.minecraft.nbt.CompoundTag)'](new NBT());
        var world=server.getWorldData()['createTag(net.minecraft.core.RegistryAccess,net.minecraft.nbt.CompoundTag)'](server.registryAccess(),null);
        var identity=new NBT();['LevelName','WorldGenSettings','SpawnX','SpawnY','SpawnZ'].forEach(function(k){
          if(!world.contains(k))throw Error('pending_world_identity_unknown '+k);identity.put(k,world.get(k).copy());
        });
        var stacks=[];for(var i=0;i<p.getInventory().getContainerSize();i++){
          var it=p.getInventory().getItem(i);if(!it.isEmpty())stacks.push({slot:i,snbt:String(it['save(net.minecraft.core.HolderLookup$Provider)'](server.registryAccess()))});
        }
        return {expectedPlayerSnbt:String(player),expectedWorldIdentitySnbt:String(identity),nativeStacks:stacks};
      }
      function snapshot(p) {
        var a=[]; for(var i=0;i<p.getInventory().getContainerSize();i++){var it=p.getInventory().getItem(i);if(!it.isEmpty())a.push({slot:i,id:String(it.id),count:Number(it.getCount()),damage:Number(it.getDamageValue()),maxDamage:Number(it.getMaxDamage()),components:stableComponents(it,p)});}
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
        if(XH12Natural.local)XH12MiningSafety.localStop(XH12Natural.local,'failed',String(err),XH12Natural.firstFailure);
        if(XH12Natural.heartbeat)XH12Natural.heartbeat.active=false;
        var failure={version:1,run_id:LDScenarioRun.id,failure:XH12Natural.firstFailure,
          status:XH12Natural.status,checks:XH12Natural.checks,actions:XH12Natural.actions,
          local:XH12Natural.local||null,safety:XH12Natural.safety||null,mining:XH12Natural.mining||[],trace:XH12Natural.trace||[],route:XH12Natural.route||[],smelt:XH12Natural.smelt||null};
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
          checks['读取旧档二十三铜一级安身']=XH12Natural.initial.uuid==='57f26225-4ce0-4331-9dfa-1208fc496ad3'&&XH12Natural.initial.balance===23&&XH12Natural.initial.level===1&&XH12Natural.initial.stage===0;
          checks['读取旧档生存模式']=!XH12Natural.initial.creative&&XH12Natural.initial.online;
          checks['旧档非假玩家非旁观非OP']=!XH12Natural.initial.spectator&&!XH12Natural.initial.fakePlayer&&!XH12Natural.initial.op;
          checks['旧档零命令权限']=!XH12Natural.initial.permissions.level1;
          checks['旧档开局物品数量一致']=count(fresh,'minecraft:coal')===1&&count(fresh,'minecraft:raw_copper')===24&&count(fresh,'minecraft:raw_iron')===0&&count(fresh,'minecraft:iron_ingot')===4&&count(fresh,'minecraft:copper_ingot')===16&&count(fresh,'minecraft:cobblestone')===125&&count(fresh,'create:shaft')===7&&count(fresh,'create:andesite_alloy')===2;
          checks['旧档经验和研究连续']=XH12Natural.initial.xp===115&&XH12Natural.initial.researchWater&&!XH12Natural.initial.researchMagic;
          checks['连接原生列表恰有一次']=Java.loadClass('java.util.Collections').frequency(server.getConnection().getConnections(),XH12Natural.conn)===1;
          if(!checks['读取旧档二十三铜一级安身']||!checks['读取旧档生存模式']||!checks['旧档非假玩家非旁观非OP']||!checks['旧档零命令权限']||!checks['旧档开局物品数量一致']||!checks['旧档经验和研究连续']||!checks['连接原生列表恰有一次'])throw Error('旧档连续性未成立，停止并清理');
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
            Math.abs(Number(p.getY())-83)<0.1&&Math.abs(Number(p.getZ())-190.5)<0.1&&Number(LDShop.balance(LDShop.snapshot(p)))===old.balance;
          if(!checks['旧档位置与背包保持'])throw Error('原生登录未恢复先前位置或余额');
          mark('同一玩家旧档连续',p);
        } else if(phase==='start'){
          var p=XH12Natural.p,w=p.serverLevel();
          var Move=Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
          var Action=Java.loadClass('net.minecraft.network.protocol.game.ServerboundPlayerActionPacket$Action');
          var Vec=Java.loadClass('net.minecraft.world.phys.Vec3'),Clip=Java.loadClass('net.minecraft.world.level.ClipContext');
          var ClipBlock=Java.loadClass('net.minecraft.world.level.ClipContext$Block'),ClipFluid=Java.loadClass('net.minecraft.world.level.ClipContext$Fluid');
          XH12Natural.mining=[];XH12Natural.route=[];XH12Natural.trace=[];XH12Natural.checks={};
          XH12Natural.initialHealth=Number(p.getHealth());
          XH12Natural.initialLedger=JSON.stringify(LDShop.getLedger().players[String(p.uuid)]||{});
          // 只保留一格评估入口；已知砂砾将被拒绝，禁止自动延展旧100格路线。
          var path=[admitted.request.target];
          XH12Natural.local=XH12MiningSafety.localBegin(admitted,XH12MiningSafety.localView(XH12Natural.initial,JSON.parse(XH12Natural.initialLedger)),
            'test-server/xh12-growth-resume-20261114-1437');
          if(XH12Natural.local.firstCause)throw Error('局部基线拒绝 '+XH12Natural.local.firstCause.reason);
          var index=0;
          var safe=function(fn){if(!XH12Natural.active)return;try{
            if(!XH12Natural.conn.isConnected()||p.isDeadOrDying()||Number(p.getHealth())<XH12Natural.initialHealth||p.isCreative()||p.isSpectator())throw Error('自然生存连接或生命异常');
            fn();
          }catch(err){XH12Natural.fail(err);}};
          var later=function(t,fn){server.scheduleInTicks(t,function(){safe(fn);});};
          var Safety=XH12MiningSafety,stepFrom=null,stepTarget=null,stepSignature=null,blocksBudget=0;
          var Box=Java.loadClass('net.minecraft.world.phys.AABB');
          var Falling=Java.loadClass('net.minecraft.world.entity.item.FallingBlockEntity');
          var FallingBlock=Java.loadClass('net.minecraft.world.level.block.FallingBlock');
          var Items=Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
          XH12Natural.safety={states:[],samples:[],drops:[]};
          var read=function(q){
            var at=new Pos(q[0],q[1],q[2]);
            if(q[1]<w.getMinBuildHeight()||q[1]>=w.getMaxBuildHeight()||!w.hasChunkAt(at))return null;
            var state=w.getBlockState(at),c=Safety.cell(String(w.getBlock(at.x,at.y,at.z).id));
            if(!c)return null;
            c.fluid=!state.getFluidState().isEmpty();c.full=!!state.isCollisionShapeFullBlock(w,at);
            c.gravity=c.gravity||state.getBlock() instanceof FallingBlock;return c;
          };
          var nearby=function(type){
            var list=[],area=new Box(Math.min(stepFrom[0],stepTarget[0])-2,Math.min(stepFrom[1],stepTarget[1])-1,
              Math.min(stepFrom[2],stepTarget[2])-2,Math.max(stepFrom[0],stepTarget[0])+3,
              Math.max(stepFrom[1],stepTarget[1])+3+Safety.limits.scanHeight,Math.max(stepFrom[2],stepTarget[2])+3);
            w.getEntitiesOfClass(type,area).forEach(function(en){var r={uuid:String(en.uuid),pos:[Number(en.getX()),Number(en.getY()),Number(en.getZ())]};
              if(type===Items){var stack=en.getItem();r.id=String(stack.id);r.count=Number(stack.getCount());r.age=Number(en.getAge());}list.push(r);});
            list.sort(function(a,b){return a.uuid<b.uuid?-1:a.uuid>b.uuid?1:0;});return list;
          };
          var inventoryCounts=function(){var all={};for(var slot=0;slot<36;slot++){var it=p.getInventory().getItem(slot);if(!it.isEmpty())all[String(it.id)]=(all[String(it.id)]||0)+Number(it.getCount());}return all;};
          var sample=function(moving){
            var check=Safety.inspect(read,stepFrom,stepTarget,moving),s={tick:Number(server.tickCount),observable:true,
              check:check,connected:!!XH12Natural.conn.isConnected(),survival:!p.isCreative()&&!p.isSpectator()&&!p.isDeadOrDying(),
              health:Number(p.getHealth()),collision:!w.noCollision(p,p.getBoundingBox()),falling:nearby(Falling)};
            var states=XH12Natural.safety.states,last=states.length?states[states.length-1]:null;
            if(!last||last.signature!==check.signature)states.push({tick:s.tick,signature:check.signature||null,rows:check.rows||null,reason:check.reason||null});
            XH12Natural.safety.samples.push({tick:s.tick,state:states.length-1,health:s.health,collision:s.collision,falling:s.falling});
            var gate=Safety.gate(s);if(!gate.ok)throw Error('采掘安全停止 '+gate.reason+' '+JSON.stringify(check.at));return s;
          };
          var settle=function(moving,done){
            var observation=Safety.windowState();
            var poll=function(){var s=sample(moving),r=Safety.observe(observation,s);if(!r.ok)throw Error('稳定观察停止 '+r.reason);
              if(r.ready){XH12Natural.lastWindow=observation;done(s.check.signature);return;}later(1,poll);};poll();
          };
          var free=function(pos){return Safety.air(read([pos.x,pos.y,pos.z]));};
          var dig=function(pos,done){
            sample(false);
            var target=[pos.x,pos.y,pos.z],c=read(target);if(!c)throw Error('采掘方块未知');
            var id=c.id;if(free(pos)){done();return;}
            if(++blocksBudget>Safety.limits.maxBlocks)throw Error('单阶段破块上限');
            if(['minecraft:stone','minecraft:cobblestone','minecraft:andesite','minecraft:diorite','minecraft:granite','minecraft:smooth_basalt','minecraft:coal_ore','minecraft:iron_ore','minecraft:copper_ore','minecraft:glow_lichen'].indexOf(id)<0)throw Error('矿道遇到未评估方块 '+id+' '+pos);
            var chosen=-1;
            var tools=['minecraft:stone_pickaxe','minecraft:iron_pickaxe','minecraft:wooden_pickaxe'];
            for(var t=0;t<tools.length&&chosen<0;t++)for(var i=0;i<36;i++){var item=p.getInventory().getItem(i);if(String(item.id)===tools[t]&&Number(item.getMaxDamage())-Number(item.getDamageValue())>=3&&(t<2||id.indexOf('_ore')<0)&&!(t===1&&id.indexOf('_ore')<0&&Number(item.getMaxDamage())-Number(item.getDamageValue())<=20)){chosen=i;break;}}
            if(chosen<0)throw Error('本人现有工具不足以安全继续 '+id);
            if(chosen>=9){var Menus=Java.loadClass('cn.xinhuo.compat.ServerMenus');if(!Java.loadClass('java.util.Objects').equals(p.containerMenu,p.inventoryMenu)||!Menus.carried(p).isEmpty())throw Error('原生换工具前菜单或光标不符');var expected=String(p.getInventory().getItem(chosen).id);Menus.click(p,chosen,6,Click.SWAP);chosen=6;if(String(p.getInventory().getItem(6).id)!==expected||!Menus.carried(p).isEmpty())throw Error('原生换工具实际结果不符');}
            p.getInventory().selected=chosen;
            var hit=w.clip(new Clip(p.getEyePosition(),new Vec(pos.x+0.5,pos.y+0.5,pos.z+0.5),ClipBlock.OUTLINE,ClipFluid.NONE,p)),bp=hit.getBlockPos();
            var eye=p.getEyePosition(),distance=Math.sqrt(Math.pow(Number(eye.x)-pos.x-0.5,2)+Math.pow(Number(eye.y)-pos.y-0.5,2)+Math.pow(Number(eye.z)-pos.z-0.5,2));
            if(!Safety.ray({type:String(hit.getType()),pos:[Number(bp.x),Number(bp.y),Number(bp.z)]},target,distance,4.5))throw Error('矿道原生射线或距离不符 '+pos+' hit '+bp);
            var tool=p.getMainHandItem(),row={position:[pos.x,pos.y,pos.z],id:id,startTick:Number(server.tickCount),tool:String(tool.id),damageBefore:Number(tool.getDamageValue()),rawIronBefore:count(p,'minecraft:raw_iron')};
            row.inventoryBefore=inventoryCounts();row.entitiesBefore=nearby(Items);
            XH12Natural.mining.push(row);
            p.gameMode.handleBlockBreakAction(pos,Action.START_DESTROY_BLOCK,hit.getDirection(),w.getMaxBuildHeight(),XH12Natural.mining.length*2);
            var started=Number(server.tickCount),duration=String(tool.id)==='minecraft:wooden_pickaxe'?100:40;
            var monitorBreak=function(){
              sample(false); // 破坏等待期间每原生tick观察，不盲等40/100tick。
              var live=read(target),hand=p.getMainHandItem();
              if(!live||(!Safety.air(live)&&live.id!==id)||String(hand.id)!==row.tool||Number(hand.getMaxDamage())-Number(hand.getDamageValue())<2)throw Error('破坏中目标或工具变化');
              if(Number(server.tickCount)-started<duration){later(1,monitorBreak);return;}
              p.gameMode.handleBlockBreakAction(pos,Action.STOP_DESTROY_BLOCK,hit.getDirection(),w.getMaxBuildHeight(),XH12Natural.mining.length*2+1);
              if(!free(pos))throw Error('计时原生破坏未完成 '+pos);
              row.endTick=Number(server.tickCount);row.damageAfter=Number(p.getMainHandItem().getDamageValue());
              settle(false,function(){row.observedDrops=Safety.drops(row.inventoryBefore,inventoryCounts(),row.entitiesBefore,nearby(Items));
                XH12Natural.safety.drops.push(row.observedDrops);done();});
            };later(1,monitorBreak);
          };
          var walk=function(q,done){
            var sx=Number(p.getX()),sy=Number(p.getY()),sz=Number(p.getZ());
            var dx=q[0]+0.5-sx,dy=q[1]-sy,dz=q[2]+0.5-sz;
            if(Math.abs(Math.abs(dx)+Math.abs(dz)-1)>0.15||Math.abs(dy)>1.1)throw Error('自然路径不连续 '+index);
            var pos=new Pos(q[0],q[1],q[2]),head=new Pos(q[0],q[1]+1,q[2]),below=new Pos(q[0],q[1]-1,q[2]);
            if(!free(pos)||!free(head)||!w.getBlockState(below).isCollisionShapeFullBlock(w,below))throw Error('自然路径头部或支撑不符 '+index);
            var frame=0,duration=Math.abs(dy)>0.1?15:10,falling=false,velocity=0,fallY=sy;
            var entry={index:index,from:[sx,sy,sz],target:q,frames:[]};XH12Natural.trace.push(entry);
            var advance=function(){safe(function(){
              var observation=sample(true),guard=Safety.moving(observation,stepSignature);
              if(!guard.ok)throw Error('逐帧移动安全停止 '+guard.reason);
              frame++;var f=dy>0.1?Math.min(Math.max((frame-2)/6,0),1):Math.min(frame/10,1),x=sx+dx*f,z=sz+dz*f,y=sy;
              if(dy>0.1){var v=0.42,rise=0;for(var t=0;t<frame;t++){rise+=v;v=(v-0.08)*0.98;}y=sy+rise;if(frame>=8&&y<q[1])y=q[1];if(frame===duration)y=q[1];}
              else if(dy < -0.1){var probe=p.getBoundingBox().move(x-Number(p.getX()),-0.05,z-Number(p.getZ()));if(w.noCollision(p,probe))falling=true;if(falling){velocity=(velocity+0.08)*0.98;fallY=Math.max(q[1],fallY-velocity);}y=fallY;}
              var box=p.getBoundingBox().move(x-Number(p.getX()),y-Number(p.getY()),z-Number(p.getZ()));
              if(dy>0.1&&!w.noCollision(p,box)&&y>sy+1.19){y=sy+1.19;box=p.getBoundingBox().move(x-Number(p.getX()),y-Number(p.getY()),z-Number(p.getZ()));}
              if(!w.noCollision(p,box))throw Error('自然原生包围盒碰撞 '+index+' 帧 '+frame);
              var ground=dy>0.1?(frame>=9&&Math.abs(y-q[1])<0.01):(dy < -0.1?(!falling||Math.abs(y-q[1])<0.01):true);
              p.connection.handleMovePlayer(new Move(x,y,z,ground));
              var actual=sample(true);if(!Safety.moving(actual,stepSignature).ok)throw Error('移动后世界变化或位置不安全');
              if(Math.abs(Number(p.getX())-x)>0.08||Math.abs(Number(p.getY())-y)>0.08||Math.abs(Number(p.getZ())-z)>0.08)throw Error('逐帧移动被服务器拒绝 '+index);
              entry.frames.push([frame,Number(p.getX()),Number(p.getY()),Number(p.getZ()),ground]);
              if(frame<duration){later(1,advance);return;}
              if(Math.abs(Number(p.getX())-(q[0]+0.5))>0.08||Math.abs(Number(p.getZ())-(q[2]+0.5))>0.08||Math.abs(Number(p.getY())-q[1])>0.08)throw Error('自然移动被服务器拒绝 '+index);
              XH12Natural.route.push(q);later(20,done);
            });};advance();
          };
          var next=function(){safe(function(){
            if(index>=path.length){settle(true,function(){
              var end=snapshot(p);XH12Natural.end=end;
              var preserved={};
              preserved['晋升原铁铜合金留料不消耗']=count(p,'minecraft:iron_ingot')===4&&count(p,'minecraft:copper_ingot')===16&&count(p,'create:andesite_alloy')===2;
              preserved['自然成长未减少']=end.xp>=115&&end.balance>=23;
              preserved['未重复每日委托']=JSON.stringify(LDShop.getLedger().players[String(p.uuid)]||{})===XH12Natural.initialLedger;
              // 旧完整目标保持12铁/12矿阈值，只供独立报告，局部不得冒用。
              XH12Natural.fullMining=Safety.fullMining(count(p,'minecraft:raw_iron'),XH12Natural.mining.filter(function(r){return r.id==='minecraft:iron_ore'&&r.endTick>r.startTick;}).length,preserved);
              Safety.localRecord(XH12Natural.local,'actions',{runId:admitted.request.runId,steps:XH12Natural.route.length,
                blocks:XH12Natural.mining.map(function(r){return {position:r.position,id:r.id,startTick:r.startTick,endTick:r.endTick,tool:r.tool,nativeBreak:r.endTick>r.startTick};}),
                end:Safety.localView(end,JSON.parse(JSON.stringify(LDShop.getLedger().players[String(p.uuid)]||{}))),
                window:XH12Natural.lastWindow,survival:!p.isCreative()&&!p.isSpectator(),safe:true});
              if(XH12Natural.local.firstCause)throw Error('局部动作未证 '+XH12Natural.local.firstCause.reason);
              mark('局部动作完成待安全退出与保存核验',p,{blocks:XH12Natural.mining.length,steps:XH12Natural.route.length});
              XH12Natural.status='局部动作完成待核验';
            });return;}
            var q=path[index];
            if(index>=Safety.limits.maxSteps)throw Error('单阶段移动上限');
            stepFrom=[Math.floor(Number(p.getX())),Math.floor(Number(p.getY())),Math.floor(Number(p.getZ()))];stepTarget=q;
            var planned=Safety.plan(read,stepFrom,q);if(!planned.ok)throw Error('局部路线安全拒绝 '+planned.reason+' '+JSON.stringify(planned.at));
            if(JSON.stringify(stepFrom)!==JSON.stringify(admitted.request.from)||JSON.stringify(planned.targets)!==JSON.stringify(admitted.request.targets))throw Error('局部准入路线与当前地形不符');
            XH12Natural.status='有界自然采掘 '+index+'/'+path.length;
            settle(false,function(){var n=0;
              var clear=function(){if(n>=planned.targets.length){settle(true,function(signature){stepSignature=signature;walk(q,function(){index++;next();});});return;}
                var t=planned.targets[n++];dig(new Pos(t[0],t[1],t[2]),clear);};clear();});
          });};safe(next);
        } else if(phase==='checkpoint'){
          notes['进度']={status:XH12Natural.status,error:XH12Natural.error,elapsedMs:Date.now()-XH12Natural.started,player:snapshot(XH12Natural.p),blocks:XH12Natural.mining.length,steps:XH12Natural.route.length};
          checks['自然阶段健康']=!XH12Natural.error&&XH12Natural.conn.isConnected();
        } else if(phase==='finish'){
          XH12Natural.active=false;XH12Natural.heartbeat.active=false;
          notes['玩家最终状态']=snapshot(XH12Natural.p);notes['动作与耗时']=XH12Natural.actions;notes['采矿']=XH12Natural.mining;notes['安全观察']=XH12Natural.safety;notes['移动']=XH12Natural.trace;notes['路径']=XH12Natural.route;notes['保活']=XH12Natural.heartbeat;
          var local=XH12Natural.local;
          var captured=capturePending(XH12Natural.p); // 捕获移除前原生完整NBT，绝不从停服读回值倒填期望。
          notes['清理']=cleanup();
          XH12MiningSafety.localRecord(local,'exit',{runId:admitted.request.runId,cleanupErrors:notes['清理'],
            playerRemoved:!server.getPlayerList().getPlayers().contains(XH12Natural.p),connectionRemoved:!server.getConnection().getConnections().contains(XH12Natural.conn),
            heartbeatStopped:!XH12Natural.heartbeat.active,end:XH12MiningSafety.localView(snapshot(XH12Natural.p),JSON.parse(JSON.stringify(LDShop.getLedger().players[String(XH12Natural.p.uuid)]||{})))});
          notes['局部契约']=local;notes['旧完整采铁目标']=XH12Natural.fullMining||{miningComplete:false,m1Complete:false};
          checks['仅局部动作退出完成']=local.status==='awaiting_persistence'&&!local.firstCause&&!local.successCheckpoint;
          checks['保活挑战完整']=XH12Natural.heartbeat.received===XH12Natural.heartbeat.replied&&!XH12Natural.heartbeat.error;
          if(!checks['仅局部动作退出完成']||!checks['保活挑战完整'])throw Error('局部待审未证 '+(local.firstCause?local.firstCause.reason:'keepalive_unknown'));
          notes['原生待审导出']=XH12MiningSafety.pendingExport(local,XH12LocalPreflight,LDScenarioRun,captured);
          XH12Natural.status='等待停服后外审';XH12Natural.signal('awaiting_persistence');
        }
      }catch(err){error=String(err);notes['堆栈']=String(err.stack);XH12Natural.fail(err);}
      JsonIO.write('kubejs/exported/scenario.json',{checks:checks,notes:notes,error:error});return 1;
    })
)));

}
