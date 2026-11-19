#!/usr/bin/env node
'use strict';
// 只运行纯JS控制逻辑/伪输入；不导入scenario runner、不联网、不启动Java。
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const crypto=require('node:crypto');
const {spawnSync,execFileSync}=require('node:child_process');
const path=require('node:path');
const root=path.resolve(__dirname,'../..');
const contract='tools/scripts/xh12_mining_contract.cjs';
const S=require(path.join(root,contract)),tests=[];
const from=[0,83,0],to=[0,82,-1];
function world(overrides={},roof=87){
  return q=>{const k=q.join(',');if(Object.hasOwn(overrides,k))return S.cell(overrides[k]);
    if(q[1]<=81||q[1]>=roof)return S.cell('minecraft:stone');
    if(q[1]===82&&!(q[0]===0&&q[2]===-1))return S.cell('minecraft:stone');
    return S.cell('minecraft:air');};
}
function sample(tick,read=world(),moving=true){return {tick,observable:true,check:S.inspect(read,from,to,moving),
  connected:true,survival:true,health:20,collision:false,falling:[]};}
function test(name,input,run){const output=run();tests.push({name,input,output});}
test('下降遮挡先上格，射线偏离/超距/非方块命中拒绝',
  {from,to,solid:[[0,84,-1],[0,83,-1],[0,82,-1]]},()=>{
    const r=S.plan(world({'0,84,-1':'minecraft:stone','0,83,-1':'minecraft:stone','0,82,-1':'minecraft:stone'}),from,to);
    assert.equal(r.ok,true);assert.deepEqual(r.targets,[[0,84,-1],[0,83,-1],[0,82,-1]]);
    const rays=[S.ray({type:'BLOCK',pos:[0,84,-1]},[0,83,-1],2,4.5),S.ray({type:'MISS',pos:[0,83,-1]},[0,83,-1],2,4.5),S.ray({type:'BLOCK',pos:[0,83,-1]},[0,83,-1],4.6,4.5),S.ray({type:'BLOCK',pos:[0,83,-1]},[0,83,-1],2,4.5)];
    assert.deepEqual(rays,[false,false,false,true]);return {targets:r.targets,rays};});
test('三格重力回填及相邻危险列拒绝，无破块动作',
  {gravel:[[0,85,-1],[0,86,-1],[0,87,-1]],adjacent:[1,85,-1]},()=>{
    const a=S.plan(world({'0,85,-1':'minecraft:gravel','0,86,-1':'minecraft:gravel','0,87,-1':'minecraft:gravel'}),from,to);
    const b=S.plan(world({'1,85,-1':'minecraft:gravel'}),from,to);
    assert.equal(a.reason,'gravity_column');assert.equal(b.reason,'gravity_column');assert.equal(a.targets,undefined);return [a,b];});
test('未知区块及柱顶均拒绝，不把unknown当空气', {missing:[0,85,-1],roof:200},()=>{
    const a=S.plan(world({'0,85,-1':null}),from,to),b=S.plan(world({},200),from,to);
    assert.equal(a.reason,'unknown_block');assert.equal(b.reason,'unknown_column_top');return [a,b];});
test('安全静止恰好连续40tick后就绪', {ticks:[500,540]},()=>{
    const st=S.windowState();let r;for(let t=500;t<=540;t++){r=S.observe(st,sample(t));assert.equal(r.ready,t===540);}
    return r;});
test('变化重置稳定计数，反复变化200tick内停止，停止后不可重试',
  {ticks:[0,201],changeEvery:20},()=>{
    const st=S.windowState();let r,calls=0;
    for(let t=0;t<=201;t++){const s=sample(t);s.check.signature=String(Math.floor(t/20));r=S.observe(st,s);calls++;if(!r.ok)break;}
    assert.equal(r.reason,'stability_timeout');assert.equal(calls,201);const again=S.observe(st,sample(202));assert.equal(again.reason,'stability_timeout');return {r,calls,again};});
test('动态下落实体立即停止，观察缺失/tick跳跃停止', {entity:{uuid:'fall-1',pos:[0,85,-1]}},()=>{
    const s=sample(0);s.falling=[{uuid:'fall-1',pos:[0,85,-1]}];const a=S.observe(S.windowState(),s);
    const missing=sample(0);delete missing.falling;const b=S.observe(S.windowState(),missing);
    const st=S.windowState();S.observe(st,sample(0));const c=S.observe(st,sample(2));
    assert.equal(a.reason,'falling_entity');assert.equal(b.reason,'observation_unavailable');assert.equal(c.reason,'tick_gap');return [a,b,c];});
test('移动中回填/支撑消失/稳定后的旁列变化均拒绝',
  {refill:[0,82,-1],support:[0,81,-1],neighbor:[1,84,0]},()=>{
    const signature=sample(0).check.signature;
    const a=S.moving(sample(1,world({'0,82,-1':'minecraft:gravel'})),signature);
    const b=S.moving(sample(1,world({'0,81,-1':'minecraft:air'})),signature);
    const c=S.moving(sample(1,world({'1,84,0':'minecraft:stone'})),signature);
    assert.equal(a.reason,'gravity_column');assert.equal(b.reason,'support_missing');assert.equal(c.reason,'world_changed_during_move');return [a,b,c];});
test('空气/碰撞/生命/模式/液体保护保持，安全移动可通过', {},()=>{
    const signature=sample(0).check.signature,out=[];
    for(const patch of [{collision:true},{health:19},{survival:false},{connected:false},{observable:false}]){
      const s=Object.assign(sample(1),patch),r=S.moving(s,signature);assert.equal(r.ok,false);out.push(r);}
    for(const id of ['minecraft:glow_lichen','minecraft:water']){const r=S.moving(sample(1,world({'0,82,-1':id})),signature);assert.equal(r.ok,false);out.push(r);}
    const good=S.moving(sample(1),signature);assert.equal(good.ok,true);return {rejected:out,good};});
test('掉落未拾/已拾/实体消失如实分列，不补库存不认领实体',
  {before:{'minecraft:cobblestone':125},entity:{uuid:'old-1',id:'minecraft:cobblestone',count:1,age:23}},()=>{
    const before={'minecraft:cobblestone':125},e=[{uuid:'old-1',id:'minecraft:cobblestone',count:1,age:23}];
    const a=S.drops(before,before,e,e),b=S.drops(before,{'minecraft:cobblestone':126},e,[]),c=S.drops(before,before,e,[]);
    assert.equal(a.inventoryDelta['minecraft:cobblestone'],0);assert.equal(b.inventoryDelta['minecraft:cobblestone'],1);assert.equal(c.inventoryDelta['minecraft:cobblestone'],0);
    assert.deepEqual(before,{'minecraft:cobblestone':125});assert.equal(e[0].age,23);return {unpicked:a,inventoryIncrease:b,missingEntity:c};});
test('P20归档入口所有phase均先硬停止，不加载玩家/信号/动作', {phases:['setup','client','resume','start','checkpoint','finish']},()=>{
    let execute,registry=0;
    const chain={then(){return this;},requires(){return this;},executes(fn){execute=fn;return this;}};
    const context={ServerEvents:{commandRegistry(fn){registry++;fn({register(){},commands:{literal(){return chain;},argument(){return chain;}}});}},
      Java:{loadClass(name){assert.equal(name,'com.mojang.brigadier.arguments.StringArgumentType');return {word(){return {};}};}},
      JsonIO:{write(){throw Error('禁止调用JsonIO');}}};
    const archived=execFileSync('git',['show','b211ae0:tools/scenarios/xh12_growth.js'],{cwd:root,encoding:'utf8'});
    vm.runInNewContext(archived,context,{timeout:1000});assert.equal(registry,1);
    const phases=['setup','client','resume','start','checkpoint','finish'];
    for(const phase of phases)assert.throws(()=>execute({phase}),/P20两轮真实失败止线/);
    return {refused:phases,playerLoads:0,worldActions:0};});
// 同一安全函数比较固定局部候选；Python仅解码已保存NBT，不启动游戏。
const local=spawnSync('python3',[path.join(root,'tools/scripts/xh12_local_candidates.py')],{cwd:root,encoding:'utf8',timeout:15000});
assert.equal(local.status,0,local.stderr);const input=JSON.parse(local.stdout),candidateResults=[];
for(const [name,steps] of Object.entries(input.routes)){
  let prev=input.from,breaks=0;const results=[];
  for(const target of steps){const r=S.plan(q=>S.cell(input.cells[q.join(',')]),prev,target);results.push({from:prev,to:target,result:r.ok?{ok:true,targets:r.targets}:r});
    if(!r.ok)break;breaks+=r.targets.length;prev=target;}
  candidateResults.push({name,plannedSteps:steps.length,checkedSteps:results.length,breaks,complete:results.length===steps.length&&results.every(r=>r.result.ok),results});
}
const sha=p=>crypto.createHash('sha256').update(fs.readFileSync(path.join(root,p))).digest('hex');
const report={性质:'纯脚本离线控制反证及只读局部NBT；不等于Minecraft物理、原生动作或独立验收',
  时间:new Date().toISOString(),真实测试失败累计:2,归档原生适配:'P20所有phase硬拒绝，现行入口由场景预检验证',limits:S.limits,
  passed:tests.length,tests,candidateInput:input,candidateResults,source_sha256:Object.fromEntries([
    contract,'tools/scripts/test_xh12_mining_safety.js','tools/scripts/xh12_local_candidates.py',
    'tools/scripts/hub_terrain.py','tools/scripts/hub_city.py'].map(p=>[p,sha(p)]))};
if(process.argv.includes('--json'))process.stdout.write(JSON.stringify(report,null,2)+'\n');
else console.log(JSON.stringify({passed:tests.length,candidates:candidateResults.map(r=>({name:r.name,complete:r.complete,firstStop:r.results.find(s=>!s.result.ok)?.result}))},null,2));
