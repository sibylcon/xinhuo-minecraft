// P20 局部控制和停服读回的离线契约，源自 b211ae0 的 xh12_growth.js。
// 现行场景脚本不加载本模块。这里只判定输入证据，保持原失败与准入边界。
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
module.exports = XH12MiningSafety;
