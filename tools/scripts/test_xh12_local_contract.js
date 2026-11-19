#!/usr/bin/env node
'use strict';
// 新增契约的纯JS反证，不启动Java/网络或调用scenario runner；旧地形/控制测试不在此重跑。
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),crypto=require('node:crypto');
const {execFileSync}=require('node:child_process');
const root=path.resolve(__dirname,'../..'),sourcePath='tools/scripts/xh12_mining_contract.cjs';
const S=require(path.join(root,sourcePath));
const source=execFileSync('git',['show','b211ae0:tools/scenarios/xh12_growth.js'],{cwd:root,encoding:'utf8'});
const clone=x=>JSON.parse(JSON.stringify(x)),tests=[],H='a'.repeat(64),W='b'.repeat(64),AFTER='c'.repeat(64);
const request={version:1,scope:'local_one_step',failureCount:2,runId:'offline-local-1',decisionId:'synthetic-offline-decision',
 uuid:'57f26225-4ce0-4331-9dfa-1208fc496ad3',sourceSha256:H,worldSha256:W,from:[0,83,0],target:[0,82,-1],targets:[[0,84,-1]]};
const preflight={...clone(request),checks:Object.fromEntries(S.prerequisiteNames.map(k=>[k,{ok:true,evidenceSha256:H}]))};
const baseline={uuid:request.uuid,dimension:'minecraft:overworld',position:[0.5,83,0.5],health:20,food:20,level:1,stage:0,xp:115,balance:23,
 researchWater:true,researchMagic:false,ledger:{daily:{construction:1}},inventory:[
 {slot:0,id:'minecraft:stone_pickaxe',count:1,damage:49,maxDamage:131,components:'{}'},
 {slot:1,id:'minecraft:iron_ingot',count:4,damage:0,maxDamage:0,components:'{}'},
 {slot:2,id:'minecraft:copper_ingot',count:16,damage:0,maxDamage:0,components:'{}'},
 {slot:3,id:'create:andesite_alloy',count:2,damage:0,maxDamage:0,components:'{}'}]};
const end=clone(baseline);end.position=[0.5,82,-0.5];end.inventory[0].damage=50;end.inventory[0].components='{}';
end.inventory.push({slot:4,id:'minecraft:cobblestone',count:1,damage:0,maxDamage:0,components:'{}'});
const action={runId:request.runId,steps:1,blocks:[{position:[0,84,-1],id:'minecraft:stone',tool:'minecraft:stone_pickaxe',nativeBreak:true,startTick:20,endTick:60}],
 end,window:{done:true,stopped:null,start:100,last:140,stable:40,signature:'synthetic-stable-world'},survival:true,safe:true};
const exit={runId:request.runId,cleanupErrors:[],playerRemoved:true,connectionRemoved:true,heartbeatStopped:true,end};
const persisted={runId:request.runId,nativeSaveComplete:true,processStopped:true,sourceSha256:H,worldBeforeSha256:W,
 worldAfterSha256:AFTER,playerFileSha256:H,ledgerFileSha256:H,readback:end};
function begin(){const a=S.admission(clone(request),clone(preflight));assert.equal(a.ok,true);return S.localBegin(a,clone(baseline),'unchanged-natural-checkpoint');}
function actions(){const state=begin();S.localRecord(state,'actions',clone(action));assert.equal(state.status,'awaiting_exit');return state;}
function exited(){const state=actions();S.localRecord(state,'exit',clone(exit));assert.equal(state.status,'awaiting_persistence');return state;}
function noCheckpoint(s){assert.equal(s.successCheckpoint,null);assert.equal(s.previousCheckpoint,'unchanged-natural-checkpoint');assert.equal(s.miningComplete,false);assert.equal(s.m1Complete,false);}
function test(name,input,fn){tests.push({name,input,output:fn()});}
test('缺少准入/逐项缺证/绑定不符一律拒绝', {request,prerequisites:S.prerequisiteNames},()=>{
 const outputs=[S.admission(null,null)];assert.equal(outputs[0].reason,'local_prerequisites_missing');
 for(const key of S.prerequisiteNames){const p=clone(preflight);delete p.checks[key];const r=S.admission(request,p);assert.equal(r.reason,'local_prerequisite_unverified');outputs.push(r);}
 for(const key of ['runId','decisionId','sourceSha256','worldSha256','uuid','failureCount']){const p=clone(preflight);p[key]=key==='failureCount'?0:'changed';const r=S.admission(request,p);assert.equal(r.reason,'local_binding_mismatch');outputs.push(r);}
 return outputs;
});
test('零重置失败数、过多步骤/破块、越界/重复破块目标拒绝', {failureCount:2,maxSteps:1,maxBlocks:3},()=>{
 const patches=[{failureCount:0},{scope:'full_mining'},{target:[0,82,-2]},
  {targets:[[0,84,-1],[0,83,-1],[0,82,-1],[0,81,-1]]},{targets:[[0,81,-1]]},{targets:[[0,84,-1],[0,84,-1]]}];
 return patches.map(p=>{const r=S.admission({...clone(request),...p},preflight);assert.equal(r.ok,false);return r;});
});
test('动作完成和安全退出仅待核验，不推进成功断点', {action,exit},()=>{
 const s=actions();noCheckpoint(s);const first=s.status;S.localRecord(s,'exit',clone(exit));noCheckpoint(s);return {afterAction:first,afterExit:s.status,successCheckpoint:s.successCheckpoint};
});
test('动作、退出、停服保存读回全齐，只能局部完成', {persisted},()=>{
 const s=exited();S.localRecord(s,'persist',clone(persisted));assert.equal(s.status,'local_complete');assert.equal(s.successCheckpoint.scope,'local_one_step');
 assert.equal(s.successCheckpoint.fullMining,false);assert.equal(s.successCheckpoint.m1,false);assert.equal(s.successCheckpoint.failureCount,2);assert.equal(s.miningComplete,false);assert.equal(s.m1Complete,false);return s.successCheckpoint;
});
test('漏退出/未停服/未保存/无读回/读回缺组件为失败或未知', {},()=>{
 const skipped=actions();S.localRecord(skipped,'persist',clone(persisted));assert.equal(skipped.firstCause.reason,'local_stage_order');noCheckpoint(skipped);
 const outputs=[skipped.firstCause];
 for(const patch of [{nativeSaveComplete:false},{processStopped:false},{readback:null},{playerFileSha256:null},{ledgerFileSha256:null}]){
  const s=exited();S.localRecord(s,'persist',{...clone(persisted),...patch});assert.equal(s.status,'unknown');noCheckpoint(s);outputs.push(s.firstCause);}
 const s=exited(),p=clone(persisted);delete p.readback.inventory[0].components;S.localRecord(s,'persist',p);assert.equal(s.status,'unknown');noCheckpoint(s);outputs.push(s.firstCause);return outputs;
});
test('保存UUID/源/世界/账本/位置/背包/组件不一致拒绝', {},()=>{
 const outputs=[];
 for(const key of ['sourceSha256','worldBeforeSha256']){const s=exited(),p=clone(persisted);p[key]='d'.repeat(64);S.localRecord(s,'persist',p);assert.equal(s.status,'failed');noCheckpoint(s);outputs.push(s.firstCause);}
 for(const change of [v=>v.uuid='other',v=>v.ledger.daily.construction=2,v=>v.position[0]+=1,v=>v.inventory[0].damage=49,v=>v.inventory[0].components='lost enchantment']){
  const s=exited(),p=clone(persisted);change(p.readback);S.localRecord(s,'persist',p);assert.ok(['unknown','failed'].includes(s.status));noCheckpoint(s);outputs.push(s.firstCause);}
 return outputs;
});
test('异常退出、动作超限、无稳定证据、账本与留料变化拒绝', {},()=>{
 const out=[];
 for(const patch of [{playerRemoved:false},{connectionRemoved:false},{heartbeatStopped:false},{cleanupErrors:['remove failed']},{end:null}]){
  const s=actions();S.localRecord(s,'exit',{...clone(exit),...patch});assert.notEqual(s.status,'awaiting_persistence');noCheckpoint(s);out.push(s.firstCause);}
 for(const mutate of [e=>e.steps=2,e=>e.blocks[0].nativeBreak=false,e=>e.window.stable=undefined,e=>e.end.ledger.daily.construction=2,e=>e.end.inventory[1].count=3,e=>e.end.health=19]){
  const s=begin(),e=clone(action);mutate(e);S.localRecord(s,'actions',e);assert.ok(s.firstCause);noCheckpoint(s);out.push(s.firstCause);}
 return out;
});
test('失败与未知首因锁存，后续成功证据不能洗成成功断点', {},()=>{
 return ['failed','unknown'].map(kind=>{const s=exited();S.localStop(s,kind,'first-'+kind,{tick:99});const first=clone(s.firstCause);
  S.localStop(s,'failed','later-cleanup');S.localRecord(s,'persist',clone(persisted));assert.deepEqual(s.firstCause,first);assert.equal(s.status,kind);noCheckpoint(s);return {firstCause:s.firstCause,successCheckpoint:s.successCheckpoint};});
});
test('局部与旧12铁完整目标分离，完整采矿也不能宣称M1', {},()=>{
 const s=exited();S.localRecord(s,'persist',clone(persisted));const partial=S.fullMining(0,0,{reserved:true});assert.equal(partial.miningComplete,false);assert.equal(s.status,'local_complete');
 const eleven=S.fullMining(11,12,{reserved:true}),twelve=S.fullMining(12,12,{reserved:true}),unknown=S.fullMining(12,12,{});
 assert.equal(eleven.miningComplete,false);assert.equal(twelve.miningComplete,true);assert.equal(twelve.m1Complete,false);assert.equal(unknown.miningComplete,false);return {partial,eleven,twelve,unknown};
});
function lockedVM(code,pattern){
 let execute,sideEffects=0;const chain={then(){return this;},requires(){return this;},executes(fn){execute=fn;return this;}};
 const sandbox={ServerEvents:{commandRegistry(fn){fn({register(){},commands:{literal(){return chain;},argument(){return chain;}}});}},
  Java:{loadClass(name){assert.equal(name,'com.mojang.brigadier.arguments.StringArgumentType');return {word(){return {};}};}},
  JsonIO:{write(){sideEffects++;throw Error('不可写');}}};
 vm.runInNewContext(code,sandbox,{timeout:1000});
 for(const phase of ['setup','client','resume','start','checkpoint','finish'])assert.throws(()=>execute({phase}),pattern);
 assert.equal(sideEffects,0);return {allPhasesRefused:true,sideEffects};
}
test('库存全丢/空组件/组件替换/虚增掉落/未用工具增损均拒绝', {},()=>{
 const out=[];
 for(const mutate of [e=>e.end.inventory=[],e=>e.end.inventory[0].components='',e=>e.end.inventory[0].components='{enchanted:1}',
  e=>e.end.inventory[4].count=2,e=>e.blocks[0].tool='minecraft:iron_pickaxe',e=>e.end.inventory[0].damage=48]){
  const s=begin(),e=clone(action);mutate(e);S.localRecord(s,'actions',e);assert.ok(s.firstCause);noCheckpoint(s);out.push(s.firstCause);}
 const emptyBaseline=clone(baseline);emptyBaseline.inventory=emptyBaseline.inventory.filter(i=>i.id!=='minecraft:stone_pickaxe');
 const missing=S.localBegin(S.admission(request,preflight),emptyBaseline,'unchanged-natural-checkpoint'),missingAction=clone(action);missingAction.end.inventory=missingAction.end.inventory.filter(i=>i.id!=='minecraft:stone_pickaxe');
 S.localRecord(missing,'actions',missingAction);assert.ok(missing.firstCause);noCheckpoint(missing);out.push(missing.firstCause);
 const b=clone(baseline);b.inventory[0].components='';const invalid=S.localBegin(S.admission(request,preflight),b,'unchanged-natural-checkpoint');assert.equal(invalid.status,'unknown');noCheckpoint(invalid);out.push(invalid.firstCause);
 return out;
});
test('阶段重放和跳步/换run失败锁存，不能再start重置动作预算', {},()=>{
 const good={};for(const phase of ['setup','client','resume','start','checkpoint','checkpoint','finish'])assert.equal(S.localPhase(good,phase,request.runId).ok,true);
 const repeat=S.localPhase(good,'start',request.runId);assert.equal(repeat.reason,'local_phase_replay_or_order');
 const bypass=S.localPhase(good,'setup',request.runId);assert.equal(bypass.reason,repeat.reason);
 const skip=S.localPhase({},'start',request.runId);assert.equal(skip.ok,false);
 const changed={};S.localPhase(changed,'setup',request.runId);const changedRun=S.localPhase(changed,'client','other');assert.equal(changedRun.ok,false);
 return {repeat,bypass,skip,changedRun};
});
test('P20归档的硬拒绝与准入缺失反证', {},()=>{
 const hard=lockedVM(source,/P20两轮真实失败止线/);
 const unlocked=source.replace("throw Error('P20两轮真实失败止线：本版本仅静态及离线，禁止原生运行');",'/* 仅离线内存反证：模拟删除第一道throw */');
 const second=lockedVM(unlocked,/局部准入拒绝 local_prerequisites_missing/);
 const installed=unlocked.replace('var XH12LocalAdmission=null, XH12LocalPreflight=null, XH12LocalReadbackProvider=null;',
  'var XH12LocalAdmission='+JSON.stringify(request)+', XH12LocalPreflight='+JSON.stringify(preflight)+', XH12LocalReadbackProvider=null;');
 const third=lockedVM(installed,/局部准入拒绝 persistence_adapter_unavailable/);return {hard,second,third};
});
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
const report={性质:'新增局部契约的纯脚本反证；合成批准/存档证明仅作为输入，不是实际授权或真实保存证据',时间:new Date().toISOString(),
 passed:tests.length,tests,真实失败累计:2,归档原生适配:'保留 P20 三层拒绝反证，现行入口由场景预检验证',
 priorSafetySuite:'旧10组结论及原报告保留；本轮仅跑变更相关契约，不为模型名义重复全部测试',
 source_sha256:Object.fromEntries([sourcePath,'tools/scripts/test_xh12_local_contract.js'].map(p=>[p,sha(p)]))};
if(process.argv.includes('--json'))process.stdout.write(JSON.stringify(report,null,2)+'\n');else console.log(JSON.stringify({passed:tests.length,tests:tests.map(t=>t.name)},null,2));
