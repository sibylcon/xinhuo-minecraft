// G4离线逻辑回归：加载真实源/配置，Java对象用最小替身；只能记“静”，不能替代原生场景。
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const base = process.cwd();
const read = path => JSON.parse(fs.readFileSync(base + '/pack/' + path, 'utf8'));
const config = read('kubejs/config/liandong_level.json');
class Tag {
  constructor() { this.values = {}; }
  getInt(k) { return Number(this.values[k] || 0); }
  getLong(k) { return Number(this.values[k] || 0); }
  getBoolean(k) { return !!this.values[k]; }
  getCompound(k) { return this.values[k] || new Tag(); }
  putInt(k,v) { this.values[k]=v; }
  putLong(k,v) { this.values[k]=v; }
  putBoolean(k,v) { this.values[k]=v; }
  put(k,v) { this.values[k]=v; }
}
function fixture() {
  const cats=Object.keys(config.skill_directions), columns=read('kubejs/config/liandong_collections.json');
  const noop=()=>{}, scoreboard={}, messages=[], deliveries=[];
  const registry={ENTITY_TYPE:{containsKey:()=>true,get:id=>id},ATTRIBUTE:{getHolder:id=>({isPresent:()=>true,get:()=>id})}};
  function Modifier(id,amount,operation) { Object.assign(this,{id,amount,operation}); }
  const classes={
    'net.minecraft.resources.ResourceLocation':{parse:id=>id},
    'net.minecraft.core.registries.BuiltInRegistries':registry,
    'net.minecraft.world.scores.ScoreHolder':{forNameOnly:id=>id},
    'net.minecraft.world.entity.ai.attributes.AttributeModifier':Modifier,
    'net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation':{ADD_VALUE:'add',ADD_MULTIPLIED_BASE:'base'}
  };
  const context={Java:{loadClass:name=>{assert.ok(classes[name],name);return classes[name];}},
    JsonIO:{readString:path=>JSON.stringify(path.includes('migration.json')?{version:2,ready:true,players:{}}:read(path))},
    LDSkills:{CATS:cats,level:(p,cat)=>p.skills[cat]||0},
    LDCollections:{cfg:columns,points:p=>Object.values(p.persistentData.getCompound('liandong_col_claimed').values).reduce((a,b)=>a+b,0)},
    Item:{of:(id,count)=>({id,count})},Text:{gold:x=>x},
    ServerEvents:{loaded:noop},PlayerEvents:{loggedIn:noop,respawned:noop,advancement:noop},EntityEvents:{death:noop}
  };
  vm.createContext(context);vm.runInContext(fs.readFileSync(base+'/pack/kubejs/server_scripts/27_level.js','utf8'),context);
  const board={getObjective:()=>({}),getPlayerScoreInfo:(name)=>scoreboard[name]===undefined?null:{value:()=>scoreboard[name]},getOrCreatePlayerScore:name=>({set:n=>{scoreboard[name]=n;}})};
  const server={getScoreboard:()=>board,runCommandSilent:noop,tell:x=>messages.push(x),scheduleInTicks:(n,f)=>f(),getAdvancements:()=>({get:id=>id})};
  const attributes={};
  const p={uuid:'test',server,skills:{},killed:{},done:new Set(),persistentData:new Tag(),
    getGameProfile:()=>({getName:()=> '测试玩家'}),isPlayer:()=>true,
    getStats:()=>({getKilled:id=>p.killed[id]||0}),getAdvancements:()=>({getOrStartProgress:id=>({isDone:()=>p.done.has(id)})}),
    give:x=>deliveries.push(x),tell:x=>messages.push(x),setStatusMessage:noop,getHealth:()=>20,getMaxHealth:()=>100,setHealth:noop,
    getAttribute:id=>{
      if (!attributes[id]) attributes[id]={mods:{},addOrReplacePermanentModifier(m){this.mods[m.id]=m;},'removeModifier(net.minecraft.resources.ResourceLocation)'(id){delete this.mods[id];}};
      return attributes[id];
    }};
  return {ld:context.LDLevel,p,scoreboard,messages,deliveries,attributes};
}
const checks={};
function test(name,fn) { fn(); checks[name]=true; }
test('新玩家0级且下一档100',()=>{let {ld,p}=fixture();ld.refresh(p);assert.equal(ld.level(p),0);assert.equal(ld.toNext(p),100);});
test('技能每级30且分到对应方向',()=>{let {ld,p}=fixture();ld.migrate(p);p.skills.arcane=7;assert.equal(ld.xp(p),210);assert.equal(ld.level(p),2);assert.equal(ld.directions(p).magic.level,1);assert.equal(ld.directions(p).magic.xp,210);});
test('收藏五档总126且重复读取不增加',()=>{let {ld,p}=fixture();ld.migrate(p);let t=new Tag();t.putInt('cobblestone',5);p.persistentData.put('liandong_col_claimed',t);assert.equal(ld.xp(p),126);assert.equal(ld.xp(p),126);assert.equal(ld.directions(p).engineering.xp,126);});
test('首杀按建议阶且重复击杀只计一次',()=>{let {ld,p}=fixture();ld.migrate(p);p.killed['cataclysm:ender_guardian']=1;assert.equal(ld.xp(p),400);p.killed['cataclysm:ender_guardian']=2;assert.equal(ld.xp(p),400);});
test('讨伐标准100首领150深层60',()=>{let {ld,p}=fixture();ld.migrate(p);p.done.add('liandong:gates/clear_bone_1');p.done.add('liandong:gates/clear_boss_frostmaw');p.done.add('liandong:gates/deep_10');assert.equal(ld.xp(p),310);});
test('老等级13保留且二次迁移不重算补偿',()=>{let {ld,p,scoreboard}=fixture();scoreboard['测试玩家']=13;p.persistentData.putInt('liandong_level_claimed',10);ld.migrate(p);assert.equal(ld.level(p),13);let old=p.persistentData.getLong('ld_legacy_xp');p.skills.arcane=1;ld.migrate(p);assert.equal(p.persistentData.getLong('ld_legacy_xp'),old);assert.equal(ld.xp(p),1330);assert.equal(p.persistentData.getInt('liandong_level_claimed'),10);});
test('floor永久且刷新快照只能向上并不重算legacy',()=>{let {ld,p}=fixture();ld.snapshot.players.test={old_level:1,stage_floor:4,dir_floor:{combat:25,magic:12}};ld.migrate(p);assert.equal(ld.stage(p),4);assert.equal(ld.directions(p).combat.useLevel,25);ld.snapshot.players.test.stage_floor=1;ld.snapshot.players.test.dir_floor.combat=0;ld.migrate(p);assert.equal(ld.stage(p),4);assert.equal(ld.directions(p).combat.useLevel,25);});
test('未核快照拒绝写迁移键和floor',()=>{let {ld,p}=fixture();ld.snapshot.ready=false;ld.snapshot.players.test={old_level:13,stage_floor:5,dir_floor:{combat:25}};assert.throws(()=>ld.migrate(p),/未核完整/);assert.equal(p.persistentData.getInt('ld_migration_version'),0);assert.equal(p.persistentData.getInt('ld_stage_floor'),0);});
test('300以后继续升级且每十级奖励不重发',()=>{let {ld,p,deliveries}=fixture();p.persistentData.putInt('ld_migration_version',2);p.persistentData.putLong('ld_legacy_xp',31050);p.persistentData.putInt('liandong_level_claimed',300);ld.refresh(p);assert.equal(ld.level(p),310);assert.equal(ld.toNext(p),50);assert.equal(deliveries.length,2);ld.refresh(p);assert.equal(deliveries.length,2);});
test('100旧档保留且110奖励接续',()=>{let {ld,p,deliveries}=fixture();p.persistentData.putInt('ld_migration_version',2);p.persistentData.putInt('liandong_level_claimed',100);p.persistentData.putLong('ld_legacy_xp',11000);ld.refresh(p);assert.equal(deliveries.length,2);assert.equal(p.persistentData.getInt('liandong_level_claimed'),110);});
test('角色属性重复挂载不叠加',()=>{let {ld,p,attributes}=fixture();p.persistentData.putLong('ld_legacy_xp',2500);ld.apply(p);ld.apply(p);assert.equal(Object.keys(attributes['minecraft:generic.max_health'].mods).length,1);assert.equal(attributes['minecraft:generic.max_health'].mods['liandong:level_0'].amount,2);assert.equal(attributes['irons_spellbooks:spell_power'].mods['liandong:level_2'].amount,0.01);});
test('一次性经验凭证拒绝重复未知ID',()=>{let {ld,p}=fixture();ld.cfg.awards['test:milestone']={xp:25,source:'milestones',direction:'magic',period:'once'};assert.equal(ld.award(p,'test:milestone'),25);assert.equal(ld.award(p,'test:milestone'),0);assert.equal(ld.award(p,'test:unknown'),0);assert.equal(ld.directions(p).magic.xp,25);});
test('周经验总上限150且去重并保留往周累计',()=>{let {ld,p}=fixture();ld.cfg.awards['test:order']={xp:100,source:'commissions',direction:'agriculture',period:'week'};assert.equal(ld.award(p,'test:order','a'),100);assert.equal(ld.award(p,'test:order','a'),0);assert.equal(ld.award(p,'test:order','b'),50);assert.equal(ld.award(p,'test:order','c'),0);let w=p.persistentData.getCompound('ld_level_week');w.putLong('week',w.getLong('week')-1);assert.equal(ld.award(p,'test:order','a'),100);assert.equal(ld.xp(p),250);assert.equal(ld.directions(p).agriculture.xp,250);});
test('分账之和与不含保留补偿的总经验一致',()=>{let {ld,p}=fixture();ld.migrate(p);p.skills={combat:4,engineering:8,arcane:5,farming:7};p.killed['minecraft:wither']=1;p.done.add('liandong:gates/deep_10');assert.equal(Object.values(ld.directions(p)).reduce((n,d)=>n+d.xp,0),ld.xp(p));});
fs.mkdirSync(base+'/tools/reports/g4',{recursive:true});
fs.writeFileSync(base+'/tools/reports/g4/离线逻辑回归.json',JSON.stringify({证据等级:'静（Node替身，只验证逻辑，不代表原生对象/事件/存读）',通过:true,检查:checks},null,2)+'\n');
console.log('G4离线逻辑回归：'+Object.keys(checks).length+'/'+Object.keys(checks).length+'通过（静）');
