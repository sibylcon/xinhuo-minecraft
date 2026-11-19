// G4离线逻辑回归：加载真实源/配置，Java对象用最小替身；只能记“静”，不能替代原生场景。
const fs = require('node:fs'), vm = require('node:vm'), assert = require('node:assert/strict');
const base = process.cwd();
const read = path => JSON.parse(fs.readFileSync(base + '/pack/' + path, 'utf8'));
const skillConfig = read('kubejs/config/liandong_skills.json');
const combatConfig = read('kubejs/config/liandong_combat_rules.json');
class Tag {
  constructor() { this.values = {}; }
  getInt(k) { return Number(this.values[k] || 0); }
  getLong(k) { return Number(this.values[k] || 0); }
  getString(k) { return this.values[k] === undefined ? '' : String(this.values[k]); }
  getBoolean(k) { return !!this.values[k]; }
  getCompound(k) { return this.values[k] || new Tag(); }
  contains(k) { return Object.prototype.hasOwnProperty.call(this.values, k); }
  putInt(k,v) { this.values[k]=v; }
  putLong(k,v) { this.values[k]=v; }
  putString(k,v) { this.values[k]=v; }
  putBoolean(k,v) { this.values[k]=v; }
  put(k,v) { this.values[k]=v; }
}
class FakePlayer {}
class IdentityMap {
  constructor() { this.values = new Map(); }
  put(k,v) { this.values.set(k,v); }
  containsKey(k) { return this.values.has(k); }
}
function ranks() {
  const byId = new Map();
  return {
    manager: () => ({
      getRank: id => ({isPresent: () => byId.has(id), get: () => byId.get(id)}),
      createRank: (id, name, power) => {
        const permissions = {};
        const rank = {
          getId: () => id,
          getPower: () => power,
          getCondition: () => ({isDefaultCondition: () => true}),
          getPermissions: () => ({toArray: () => Object.keys(permissions)}),
          getPermission: key => ({asInteger: () => ({
            isPresent: () => Object.prototype.hasOwnProperty.call(permissions, key),
            getAsInt: () => permissions[key]
          })}),
          setPermission: (key, value) => { permissions[key] = Number(value); },
          isAdded: () => false,
          add: () => true
        };
        byId.set(id, rank);
        return rank;
      }
    }),
    getInstance: () => ({parsePermissionValue: value => Number(value)})
  };
}
function fixture({splitCredit = () => 0} = {}) {
  const cats=Object.keys(skillConfig.cats), columns=read('kubejs/config/liandong_collections.json');
  const noop=()=>{}, scoreboard={}, messages=[], deliveries=[];
  const registry={ENTITY_TYPE:{containsKey:()=>true,get:id=>id},ATTRIBUTE:{getHolder:id=>({isPresent:()=>true,get:()=>id})}};
  function Modifier(id,amount,operation) { Object.assign(this,{id,amount,operation}); }
  const homeRanks = ranks();
  const classes={
    'net.minecraft.resources.ResourceLocation':{parse:id=>id},
    'net.minecraft.core.registries.BuiltInRegistries':registry,
    'net.minecraft.world.scores.ScoreHolder':{forNameOnly:id=>id},
    'net.minecraft.world.entity.ai.attributes.AttributeModifier':Modifier,
    'net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation':{ADD_VALUE:'add',ADD_MULTIPLIED_BASE:'base'},
    'dev.ftb.mods.ftbranks.api.FTBRanksAPI':homeRanks,
    'dev.ftb.mods.ftbessentials.config.FTBEConfig':{MAX_HOMES:{get:()=>0}},
    'net.neoforged.neoforge.common.util.FakePlayer':FakePlayer,
    'cn.xinhuo.compat.CombatRules':{
      GROWTH_STAGE_BAND:combatConfig.growth_attributes_stage_band,
      isLimitedStage:stage=>stage>=0&&stage<combatConfig.stages.length
    },
    'net.minecraft.nbt.CompoundTag':Tag,
    'java.util.IdentityHashMap':IdentityMap,
    'java.util.Collections':{max:values=>Math.max(...values)}
  };
  const context={Java:{loadClass:name=>{assert.ok(classes[name],name);return classes[name];}},
    JsonIO:{readString:path=>JSON.stringify(path.includes('migration.json')?{version:2,ready:true,players:{}}:read(path))},
    LDSkills:{CATS:cats,level:(p,cat)=>p.skills[cat]||0,migrate:noop,splitCredit},
    LDCollections:{cfg:columns,points:p=>Object.values(p.persistentData.getCompound('liandong_col_claimed').values).reduce((a,b)=>a+b,0)},
    Item:{of:(id,count)=>({id,count})},Text:{gold:x=>x},
    ServerEvents:{loaded:noop},PlayerEvents:{loggedIn:noop,respawned:noop,advancement:noop},EntityEvents:{death:noop}
  };
  vm.createContext(context);vm.runInContext(fs.readFileSync(base+'/pack/kubejs/server_scripts/27_level.js','utf8'),context);
  const board={getObjective:()=>({}),getPlayerScoreInfo:(name)=>scoreboard[name]===undefined?null:{value:()=>scoreboard[name]},getOrCreatePlayerScore:name=>({set:n=>{scoreboard[name]=n;}})};
  const server={getScoreboard:()=>board,runCommandSilent:noop,tell:x=>messages.push(x),scheduleInTicks:(n,f)=>f(),getAdvancements:()=>({get:id=>id})};
  const attributes={};
  const p={uuid:'test',server,skills:{},killed:{},done:new Set(),persistentData:new Tag(),
    getGameProfile:()=>({getName:()=> '测试玩家'}),isPlayer:()=>true,isCreative:()=>false,isSpectator:()=>false,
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
test('新玩家零经验为Lv1且距离Lv2还差200', () => {
  const {ld, p} = fixture();
  ld.refresh(p);
  assert.equal(ld.xp(p), 0);
  assert.equal(ld.level(p), 1);
  assert.equal(ld.toNext(p), 200);
});
test('100与199经验仍为Lv1且200经验恰为Lv2', () => {
  const {ld, p} = fixture();
  ld.refresh(p);
  p.persistentData.putLong('ld_growth_xp', 100);
  assert.equal(ld.level(p), 1);
  assert.equal(ld.toNext(p), 100);
  p.persistentData.putLong('ld_growth_xp', 199);
  assert.equal(ld.level(p), 1);
  assert.equal(ld.toNext(p), 1);
  p.persistentData.putLong('ld_growth_xp', 200);
  assert.equal(ld.level(p), 2);
  assert.equal(ld.toNext(p), 201);
});
test('双魔法按逐级单价合计237经验并计入魔法方向', () => {
  const {ld, p} = fixture();
  ld.migrate(p);
  p.skills.sorcery = 8;
  p.skills.spellcraft = 11;
  assert.equal(ld.xp(p), 237);
  assert.equal(ld.level(p), 2);
  const directions = ld.directions(p);
  assert.equal(directions.magic.level, 1);
  assert.equal(directions.magic.xp, 237);
  assert.equal(directions.combat.xp, 0);
});
test('收藏五档总960且重复读取不增加', () => {
  const {ld, p} = fixture();
  ld.migrate(p);
  const claimed = new Tag();
  claimed.putInt('cobblestone', 5);
  p.persistentData.put('liandong_col_claimed', claimed);
  assert.equal(ld.xp(p), 960);
  assert.equal(ld.xp(p), 960);
  assert.equal(ld.directions(p).engineering.xp, 960);
});
test('首杀按建议阶且重复击杀只计一次',()=>{let {ld,p}=fixture();ld.migrate(p);p.killed['cataclysm:ender_guardian']=1;assert.equal(ld.xp(p),400);p.killed['cataclysm:ender_guardian']=2;assert.equal(ld.xp(p),400);});
test('讨伐标准100首领150深层60',()=>{let {ld,p}=fixture();ld.migrate(p);p.done.add('liandong:gates/clear_bone_1');p.done.add('liandong:gates/clear_boss_frostmaw');p.done.add('liandong:gates/deep_10');assert.equal(ld.xp(p),310);});
test('旧Lv13及奥术拆分按现行曲线换算且二次迁移不重算补偿', () => {
  // 模拟已完成的技能拆分。旧奥术Lv7的新价50减去两系拆分后12+18，补偿20。
  const {ld, p, scoreboard} = fixture({splitCredit: () => 20});
  assert.ok(skillConfig.legacy_categories.includes('arcane'));
  const data = p.persistentData;
  const split = new Tag();
  split.putBoolean('completed', true);
  split.putInt('old_level', 7);
  split.putInt('sorcery_after_level', 3);
  split.putInt('spellcraft_after_level', 4);
  data.put('liandong_skill_split', split);
  p.skills = {sorcery: 3, spellcraft: 4};
  scoreboard['测试玩家'] = 13;
  data.putInt('liandong_level_claimed', 10);
  assert.equal(ld.migrate(p), true);
  assert.equal(data.getCompound('ld_growth_balance_migration').getInt('previous_level'), 13);
  assert.equal(ld.level(p), 7);
  assert.equal(ld.xp(p), 1300);
  assert.equal(ld.directions(p).magic.xp, 50);
  assert.equal(data.getLong('ld_legacy_xp'), 1090);
  assert.equal(data.getLong('ld_growth_retained_xp'), 160);

  p.skills.spellcraft = 5;
  assert.equal(ld.migrate(p), false);
  assert.equal(data.getLong('ld_legacy_xp'), 1090);
  assert.equal(data.getLong('ld_growth_retained_xp'), 160);
  assert.equal(ld.xp(p), 1308);
  assert.equal(ld.directions(p).magic.xp, 58);
  assert.equal(data.getInt('liandong_level_claimed'), 10);
});
test('快照只抬高既有保底且旧阶不授予有效阶', () => {
  const {ld, p} = fixture();
  const data = p.persistentData;
  const row = {old_level: 1, stage_floor: 4, dir_floor: {combat: 25, magic: 12}};
  ld.snapshot.players.test = row;
  ld.migrate(p);
  const legacyXp = data.getLong('ld_legacy_xp');
  assert.equal(data.getCompound('ld_civilization').getInt('legacy_stage'), 4);
  assert.equal(ld.stage(p), 0);
  assert.equal(ld.directions(p).combat.useLevel, 25);

  row.stage_floor = 1;
  row.dir_floor.combat = 0;
  ld.migrate(p);
  assert.equal(data.getInt('ld_stage_floor'), 4);
  assert.equal(ld.directions(p).combat.useLevel, 25);

  row.stage_floor = 5;
  row.dir_floor.combat = 27;
  ld.migrate(p);
  assert.equal(data.getInt('ld_stage_floor'), 5);
  assert.equal(ld.directions(p).combat.useLevel, 27);
  assert.equal(ld.stage(p), 0);
  assert.equal(data.getLong('ld_legacy_xp'), legacyXp);
});
test('未核快照拒绝写迁移键和floor', () => {
  const {ld, p} = fixture();
  ld.snapshot.ready = false;
  ld.snapshot.players.test = {old_level: 13, stage_floor: 5, dir_floor: {combat: 25}};
  assert.throws(() => ld.migrate(p), /未核完整/);
  assert.equal(p.persistentData.contains('ld_migration_version'), false);
  assert.equal(p.persistentData.contains('ld_growth_version'), false);
  assert.equal(p.persistentData.contains('ld_stage_floor'), false);
  assert.equal(p.persistentData.contains('ld_dir_floor'), false);
});
test('超额经验封顶Lv300且最后一档奖励仅发一次', () => {
  const {ld, p, deliveries} = fixture();
  ld.migrate(p);
  p.persistentData.putLong('ld_growth_xp', 120000);
  p.persistentData.putInt('liandong_level_claimed', 290);
  ld.refresh(p);
  assert.equal(ld.xp(p), 104351);
  assert.equal(ld.level(p), 300);
  assert.equal(ld.toNext(p), 0);
  assert.equal(p.persistentData.getInt('liandong_level_claimed'), 300);
  assert.equal(deliveries.length, 2);
  ld.refresh(p);
  assert.equal(deliveries.length, 2);
});
test('v1旧档保留经验及Lv100领奖键并在Lv110接续发奖', () => {
  const {ld, p, deliveries} = fixture();
  const data = p.persistentData;
  data.putInt('ld_migration_version', 2);
  data.putInt('ld_growth_version', 1);
  data.putInt('liandong_level_claimed', 100);
  data.putLong('ld_growth_xp', 24651);
  ld.refresh(p);
  assert.equal(ld.xp(p), 24651);
  assert.equal(ld.level(p), 100);
  assert.equal(data.getInt('liandong_level_claimed'), 100);
  assert.equal(deliveries.length, 0);

  data.putLong('ld_growth_xp', 27686);
  ld.refresh(p);
  assert.equal(ld.level(p), 110);
  assert.equal(data.getInt('liandong_level_claimed'), 110);
  assert.deepEqual(deliveries, [
    {id: 'apotheosis:gem_dust', count: 16},
    {id: 'relics:relic_experience_bottle', count: 4}
  ]);
  ld.refresh(p);
  assert.equal(deliveries.length, 2);
});
test('预置已证阶的Lv25属性重复挂载不叠加', () => {
  const {ld, p, attributes} = fixture();
  const civilization = new Tag();
  civilization.putInt('version', ld.cfg.civilization.version);
  civilization.putInt('stage', 2);
  civilization.putInt('verified_max', 2);
  p.persistentData.put('ld_civilization', civilization);
  p.persistentData.putLong('ld_growth_xp', 5076);
  assert.equal(ld.attributeLevel(p), 25);
  ld.apply(p);
  ld.apply(p);
  const health = attributes['minecraft:generic.max_health'].mods;
  const attack = attributes['minecraft:generic.attack_damage'].mods;
  const spell = attributes['irons_spellbooks:spell_power'].mods;
  assert.deepEqual(Object.keys(health), ['liandong:level_0']);
  assert.deepEqual(Object.keys(attack), ['liandong:level_1']);
  assert.deepEqual(Object.keys(spell), ['liandong:level_2']);
  assert.equal(health['liandong:level_0'].amount, 2);
  assert.equal(attack['liandong:level_1'].amount, 0.01);
  assert.equal(spell['liandong:level_2'].amount, 0.01);
});
test('一次性经验凭证拒绝重复未知ID',()=>{let {ld,p}=fixture();ld.cfg.awards['test:milestone']={xp:25,source:'milestones',direction:'magic',period:'once'};assert.equal(ld.award(p,'test:milestone'),25);assert.equal(ld.award(p,'test:milestone'),0);assert.equal(ld.award(p,'test:unknown'),0);assert.equal(ld.directions(p).magic.xp,25);});
test('周经验250后按五分之一计价且去重并保留往周累计', () => {
  const {ld, p} = fixture();
  ld.cfg.awards['test:order'] = {xp: 100, source: 'commissions', direction: 'agriculture', period: 'week'};
  assert.equal(ld.award(p, 'test:order', 'a'), 100);
  assert.equal(ld.award(p, 'test:order', 'a'), 0);
  assert.equal(ld.award(p, 'test:order', 'b'), 100);
  assert.equal(ld.award(p, 'test:order', 'c'), 60);
  assert.equal(ld.award(p, 'test:order', 'd'), 20);
  assert.equal(ld.xp(p), 280);
  const ledger = p.persistentData.getCompound('ld_level_week');
  ledger.putLong('week', ledger.getLong('week') - 1);
  p.persistentData.put('ld_level_week', ledger);
  assert.equal(ld.award(p, 'test:order', 'a'), 100);
  assert.equal(ld.xp(p), 380);
  assert.equal(ld.directions(p).agriculture.xp, 380);
});
test('分账之和与不含保留补偿的总经验一致', () => {
  const {ld, p} = fixture();
  ld.migrate(p);
  p.skills = {combat: 4, engineering: 8, sorcery: 5, farming: 7};
  p.killed['minecraft:wither'] = 1;
  p.done.add('liandong:gates/deep_10');
  const directions = ld.directions(p);
  assert.equal(directions.magic.xp, 26);
  assert.equal(Object.values(directions).reduce((total, direction) => total + direction.xp, 0), ld.xp(p));
});
fs.mkdirSync(base+'/tools/reports/g4',{recursive:true});
fs.writeFileSync(base+'/tools/reports/g4/离线逻辑回归.json',JSON.stringify({证据等级:'静（Node替身，只验证逻辑，不代表原生对象/事件/存读）',通过:true,检查:checks},null,2)+'\n');
console.log('G4离线逻辑回归：'+Object.keys(checks).length+'/'+Object.keys(checks).length+'通过（静）');
