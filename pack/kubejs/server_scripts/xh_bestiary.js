// 原图鉴入口的资料模块；无独立书本入口，不接管既有首证或奖励事务。
var XHBestiary = (() => {
  var cfg=JSON.parse(String(JsonIO.readString('kubejs/config/liandong_bestiary.json')));
  var hunting=JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hunting.json')));
  var Player=Java.loadClass('net.minecraft.server.level.ServerPlayer'), Fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Projectile=Java.loadClass('net.minecraft.world.entity.projectile.Projectile');
  var Reg=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries'), Slot=Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
  var Tier=Java.loadClass('dev.shadowsoffire.apotheosis.tiers.WorldTier');
  var Affix=Java.loadClass('dev.shadowsoffire.apotheosis.affix.AffixHelper');
  var Identity=Java.loadClass('java.util.IdentityHashMap'), links=new Identity();
  var KEY='xh_bestiary_dossier_v1', rows=[], byId={}, throttle={};
  var difficulties=['PEACEFUL','EASY','NORMAL','HARD'];
  if(cfg.version!==2 || cfg.max_targets!==96 || cfg.max_drops_per_target!==8 || cfg.max_seen_per_target!==8 || cfg.max_pickup_links!==256 || cfg.pickup_ttl_ticks!==2400)throw Error('图鉴资料配置版本未知');
  function same(a,b){if(!a||!b)return false;var m=new Identity();m.put(a,true);return m.containsKey(b);}
  function lv(e){return typeof e.level==='function'?e.level():e.level;}
  function uuidOf(e){return typeof e.getUUID==='function'?e.getUUID():e.uuid;}
  function real(p){return p instanceof Player && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator() && p.server && same(p.server.getPlayerList().getPlayer(uuidOf(p)),p);}
  function tell(p,s){p.tell(s);}
  function add(id,name){if(!byId[id]){var x={id:id,name:name||id,regions:[],collections:[],boss:null};rows.push(x);byId[id]=x;}return byId[id];}
  Object.keys(hunting.regions).forEach(region=>{var h=hunting.regions[region];h.monsters.forEach(id=>add(id).regions.push({id:region,stage:h.stage}));});
  LDCollections.cfg.collections.filter(c=>c.kind==='killed').forEach(c=>c.targets.forEach(id=>{var r=add(id);r.collections.push(c.id);if(c.targets.length===1)r.name=c.name;}));
  LDLevel.cfg.bosses.forEach(b=>{add(b.id).boss=b;});
  add('mutantmonsters:mutant_skeleton','变异骷髅');add('mutantmonsters:mutant_enderman','变异末影人');
  var profiles=cfg.profiles||{};
  Object.keys(profiles).forEach(id=>{
    var v=profiles[id];
    if(!byId[id]||!v||typeof v.name!=='string'||typeof v.encounter!=='string'||typeof v.defeated!=='string'||!Array.isArray(v.materials)||v.materials.length>8||v.materials.some(m=>!m||!resource(m.id)||!Number.isInteger(m.count)||m.count<1||m.count>64||typeof m.use!=='string'))throw Error('图鉴资料条目无效');
    byId[id].name=v.name;
  });
  rows.sort((a,b)=>a.id.localeCompare(b.id));rows.forEach((r,i)=>r.number=i+1);
  if(rows.length>cfg.max_targets)throw Error('图鉴目录超出有界容量');
  function target(e){var id=String(Reg.ENTITY_TYPE.getKey(e.getType()));if(!byId[id])return null;if(id==='mutantmonsters:mutant_enderman'&&e.isClone())return null;return byId[id];}
  function fresh(){return {version:1,plan:null,targets:{}};}
  function object(v){return v!==null && typeof v==='object' && !Array.isArray(v);}
  function exact(v,keys){return object(v)&&Object.keys(v).every(k=>keys.indexOf(k)>=0);}
  function resource(v){return typeof v==='string'&&v.length<=256&&/^[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(v);}
  function uuids(v){return Array.isArray(v)&&v.length<=8&&v.every((x,i)=>typeof x==='string'&&/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x)&&v.indexOf(x)===i);}
  function validTerminal(v){return exact(v,['instances','elite','maxWorldDifficulty'])&&uuids(v.instances)&&v.instances.length>0&&uuids(v.elite)&&difficulties.indexOf(v.maxWorldDifficulty)>=0;}
  function validSample(s){
    return exact(s,['health','armor','gear','world','difficulty','playerTier'])&&
      Number.isFinite(s.health)&&s.health>0&&s.health<=1e9&&Number.isFinite(s.armor)&&s.armor>=0&&s.armor<=1e9&&
      Array.isArray(s.gear)&&s.gear.length<=6&&s.gear.every(x=>typeof x==='string'&&x.length<=300&&/^[a-zA-Z_]+:[a-z0-9_.-]+:[a-z0-9_./-]+$/.test(x))&&
      resource(s.world)&&['PEACEFUL','EASY','NORMAL','HARD'].indexOf(s.difficulty)>=0&&['haven','frontier','ascent','summit','pinnacle'].indexOf(s.playerTier)>=0;
  }
  function validate(d){
    if(!exact(d,['version','plan','targets'])||d.version!==1||!object(d.targets)||(d.plan!==null&&!Object.prototype.hasOwnProperty.call(byId,d.plan))||Object.keys(d.targets).length>cfg.max_targets)throw Error('图鉴旧数据版本未知，已保留');
    Object.keys(d.targets).forEach(id=>{
      var t=d.targets[id];
      if(!Object.prototype.hasOwnProperty.call(byId,id)||!exact(t,['seen','sample','drops','eliteSeen','invaderSeen','terminal'])||!uuids(t.seen)||!object(t.drops)||Object.keys(t.drops).length>8||(t.sample!==undefined&&!validSample(t.sample))||(t.eliteSeen!==undefined&&t.eliteSeen!==true)||(t.invaderSeen!==undefined&&t.invaderSeen!==true)||(t.terminal!==undefined&&!validTerminal(t.terminal)))throw Error('图鉴条目未知，已保留');
      Object.keys(t.drops).forEach(k=>{var v=t.drops[k];if(!resource(k)||!exact(v,['count','affix'])||v.count<1||v.count>64||!Number.isInteger(v.count)||typeof v.affix!=='boolean')throw Error('战利品记录未知，已保留');});
    });return d;
  }
  function state(p){
    var n=p.persistentData;if(!n.contains(KEY))return fresh();if(!n.contains(KEY,8))throw Error('图鉴旧数据类型未知，已保留');
    var raw=String(n.getString(KEY));if(raw.length>196608)throw Error('图鉴容量未知，已保留');return validate(JSON.parse(raw));
  }
  function save(p,d){validate(d);var s=JSON.stringify(d);if(s.length>196608)throw Error('图鉴容量已满');p.persistentData.putString(KEY,s);}
  function rowState(d,id){if(!d.targets[id])d.targets[id]={seen:[],drops:{}};return d.targets[id];}
  function sample(p,e){
    var gear=[];[Slot.MAINHAND,Slot.OFFHAND,Slot.HEAD,Slot.CHEST,Slot.LEGS,Slot.FEET].forEach(s=>{var st=e.getItemBySlot(s);if(!st.isEmpty())gear.push(String(s)+':'+String(Reg.ITEM.getKey(st.getItem())));});
    var max=Number(e.getMaxHealth()),armor=Number(e.getArmorValue());if(!Number.isFinite(max)||!Number.isFinite(armor))throw Error('实体属性不可确认');
    return {health:max,armor:armor,gear:gear,world:String(lv(e).dimension().location()),difficulty:String(lv(e).getDifficulty()),playerTier:String(Tier.getTier(p).getSerializedName())};
  }
  function encounter(e){
    if(e.isCanceled())return;var p=e.getEntity(),mob=e.getTarget();
    if(!real(p)||!mob||!mob.isAlive()||!same(lv(p),lv(mob))||p.distanceToSqr(mob)>36||mob.isInvisibleTo(p)||!p.hasLineOfSight(mob))return;
    var r=target(mob);if(!r)return;var tick=Number(p.server.tickCount),id=String(p.uuid);if(throttle[id]!==undefined&&tick>=throttle[id]&&tick-throttle[id]<20)return;throttle[id]=tick;
    try{var d=state(p),t=rowState(d,r.id),uid=String(uuidOf(mob));if(t.seen.indexOf(uid)<0&&t.seen.length<8)t.seen.push(uid);t.sample=sample(p,mob);var n=mob.getPersistentData();if(n.contains('apoth.miniboss',1)&&n.getBoolean('apoth.miniboss'))t.eliteSeen=true;if(n.contains('apoth.boss',1)&&n.getBoolean('apoth.boss'))t.invaderSeen=true;save(p,d);}catch(err){console.warn('[图鉴资料] 接敌未保存 '+err);}
  }
  // 复用旧狩猎脚本已经消费的原生 post 桥；本记录与其奖励事务彼此独立。
  // 只读同一事件的来源/目标，不补发 XP，不把原版历史击杀反推为新精英或难度记录。
  function killed(e){
    var src=e.getSource(),p=src?(typeof src.getEntity==='function'?src.getEntity():src.actual):null,mob=e.getTarget();
    var direct=src?(typeof src.getDirectEntity==='function'?src.getDirectEntity():src.immediate):null;
    if(!real(p)||!mob||!(same(direct,p)||(direct instanceof Projectile && same(direct.getOwner(),p))))return;
    var r=target(mob);if(!r)return;
    try{
      var d=state(p),t=rowState(d,r.id),uid=String(uuidOf(mob));
      var difficulty=String(lv(mob).getDifficulty());
      if(difficulties.indexOf(difficulty)<0)return;
      var v=t.terminal||{instances:[],elite:[],maxWorldDifficulty:difficulty};
      // 两类样本各自封顶且不轮换；普通样本填满后仍可记录后来遇到的精英。
      // 世界难度只取最高值，无累加奖励，不会因重复事件增加收益。
      var before=JSON.stringify(v),first=v.instances.length===0;
      if(v.instances.indexOf(uid)<0&&v.instances.length<8)v.instances.push(uid);
      var n=mob.getPersistentData();
      if(n.contains('apoth.miniboss',1)&&n.getBoolean('apoth.miniboss')&&v.elite.indexOf(uid)<0&&v.elite.length<8)v.elite.push(uid);
      if(difficulties.indexOf(difficulty)>difficulties.indexOf(v.maxWorldDifficulty))v.maxWorldDifficulty=difficulty;
      if(before===JSON.stringify(v))return;
      t.terminal=v;save(p,d);
      if(first){try{tell(p,'§a图鉴记录本人终结：'+r.name+'；/hunting_atlas dossier '+r.number+' 查看下一步与既有用途。');}catch(feedback){console.warn('[图鉴资料] 终结样本已写入，仅反馈失败 '+feedback);}}
    }catch(err){console.warn('[图鉴资料] 终结样本未保存 '+err);}
  }
  function prune(server){var it=links.entrySet().iterator(),now=Number(server.tickCount);while(it.hasNext()){var e=it.next(),v=e.getValue();if(!same(v.server,server)||now<v.tick||now-v.tick>cfg.pickup_ttl_ticks||e.getKey().isRemoved())it.remove();}}
  function drops(e){
    if(e.isCanceled())return;var mob=e.getEntity(),src=e.getSource(),p=src?(typeof src.getEntity==='function'?src.getEntity():src.actual):null,r=target(mob);if(!r||!real(p))return;
    // 只建立本次真实死亡掉落的短期对象链，不改物品组件/归属或掉落数量。
    prune(p.server);e.getDrops().forEach(item=>{if(links.size()>=cfg.max_pickup_links)return;var st=item.getItem();if(st.isEmpty())return;links.put(item,{server:p.server,tick:Number(p.server.tickCount),player:String(p.uuid),target:r.id,stack:st.copy()});});
  }
  function pickup(e){
    var p=e.getPlayer(),item=e.getItemEntity();if(!real(p)||!links.containsKey(item))return;var link=links.get(item);links.remove(item);
    var now=Number(p.server.tickCount);if(!same(link.server,p.server)||link.player!==String(p.uuid)||now<link.tick||now-link.tick>cfg.pickup_ttl_ticks)return;
    var before=e.getOriginalStack(),after=e.getCurrentStack(),Stack=Java.loadClass('net.minecraft.world.item.ItemStack');
    if(!Stack.matches(before,link.stack)||(!after.isEmpty()&&!Stack.isSameItemSameComponents(before,after)))return; // 合并、替换等不明来源拒绝。
    var taken=Number(before.getCount())-Number(after.getCount());if(taken<=0)return;
    try{var d=state(p),t=rowState(d,link.target),id=String(Reg.ITEM.getKey(before.getItem()));if(!t.drops[id]&&Object.keys(t.drops).length>=8)return;var old=t.drops[id]||{count:0,affix:false};t.drops[id]={count:Math.min(64,old.count+taken),affix:old.affix||Affix.hasAffixes(before)};save(p,d);if(!after.isEmpty()){link.stack=after.copy();links.put(item,link);}}catch(err){console.warn('[图鉴资料] 拾取记录未保存 '+err);}
  }
  function kills(p,r){var id=Java.loadClass('net.minecraft.resources.ResourceLocation').parse(r.id);return Reg.ENTITY_TYPE.containsKey(id)?Number(p.getStats().getKilled(Reg.ENTITY_TYPE.get(id))):0;}
  function list(p){if(!real(p))return;var d=state(p);tell(p,'§6实战图鉴：资料/原首胜/收藏共用一个入口，不新增领奖。');rows.forEach(r=>tell(p,'§7'+r.number+' '+r.name+' ['+(r.boss?'首领':'普通/可见神化变体')+']'+(d.plan===r.id?' ← 当前目标':'')));tell(p,'§e/hunting_atlas dossier <编号> 查看；/hunting_atlas plan <编号> 设准备目标。');}
  function plan(p,i){if(!real(p)||!rows[i-1])throw Error('目标不存在');var d=state(p);d.plan=rows[i-1].id;save(p,d);show(p,i);}
  function fieldNotes(p,r,t){
    var profile=profiles[r.id];if(!profile)return;
    var terminal=t.terminal,defeated=terminal&&terminal.instances.length>0;
    tell(p,'§6调查进度：接敌观察 '+(t.seen.length?'已记录':'待完成')+' → 本人近战或本人投射物终结 '+(defeated?'已记录':'待完成')+' → 材料用途。既有旧首证与奖励不重置、不重发。');
    if(r.id==='mutantmonsters:mutant_skeleton'||r.id==='mutantmonsters:mutant_enderman'){
      try{
        var old=XHHuntingStudy.progress(p);
        tell(p,'§a原狩猎首证：'+(old.marks[r.id]===true?'已登记':'未登记')+'；原规则仅本人直接伤害终结，名义奖励120狩猎XP。本页不发奖。');
      }catch(err){tell(p,'§7原狩猎首证状态暂不可确认，请检查原图鉴状态；可能存在待恢复事务或数据异常，不推定已领或补发。');}
    }else tell(p,'§7本资料不发狩猎首证或经验，现有收藏和奖励规则各自生效。');
    if(t.seen.length||defeated)tell(p,'§a'+profile.encounter);
    else tell(p,'§7接敌后解锁已核行为与应对；仅显示真实可见目标，不给出隐藏位置。');
    if(defeated)tell(p,'§a'+profile.defeated);
    else tell(p,'§7本模块启用后的本人近战或本人投射物终结解锁战后提示；原版历史统计不代替新记录。');
    profile.materials.forEach(m=>{
      var recorded=t.drops[m.id],n=recorded?recorded.count:0;
      tell(p,'§b来源链已记 '+m.id+' '+Math.min(n,m.count)+'/'+m.count+'；这是累计取样，不是当前库存，不要求上交。');
      if(defeated||n>0)tell(p,'§a'+m.use);
      else tell(p,'§7完成本人近战或本人投射物终结或记录到该目标战利品后，解锁具体制作用途。');
    });
  }
  function show(p,i){
    if(!real(p)||!rows[i-1])throw Error('目标不存在');var r=rows[i-1],d=state(p),t=d.targets[r.id]||{seen:[],drops:{}},n=kills(p,r);
    tell(p,'§6'+r.name+' · '+r.id+(d.plan===r.id?' · 当前准备目标':''));
    tell(p,'§7配置猎场：'+(r.regions.length?r.regions.map(x=>x.id+'（文明'+(x.stage+1)+'起）').join('、'):'未登记；不保证该实体在此生成。'));
    tell(p,'§e首次观察 '+(t.seen.length?'已记录':'待本人近距可见接敌')+'；原版本人击杀统计 '+n+'。统计不证明自然来源、贡献占比或难度。');
    if(t.terminal)tell(p,'§e本人近战或本人投射物终结取样 '+t.terminal.instances.length+'/8；独立精英终结取样 '+t.terminal.elite.length+'/8。新事件记录的最高原版世界难度 '+t.terminal.maxWorldDifficulty+'，样本满后仍更新最高值；不是怪物生成档或战力。');
    else tell(p,'§7尚无本模块的新终结样本；不从旧统计倒推精英与难度。');
    if(t.sample){var s=t.sample;tell(p,'§b上次实见样本：最大生命 '+s.health+' / 护甲 '+s.armor+'；装备 '+(s.gear.join('、')||'未见装备')+'。仅该样本，不是全物种固定值。');tell(p,'§7观察地点 '+s.world+'；当时原版世界难度 '+s.difficulty+'；本人神化档 '+s.playerTier+'。后者不是怪物生成档位，历史最高生成难度未知。');}
    tell(p,'§7神化精英 '+(t.eliteSeen?'本人见过':'未记录')+'；入侵者 '+(t.invaderSeen?'本人见过':'未记录')+'。猎场入侵生成概率配置为0，不要求刷不到的入侵者来完成。');
    if(r.boss)tell(p,'§a既有首胜成长：'+(n>0?'已符合原杀敌统计条件':'尚无原统计首胜')+'，原配置 '+r.boss.xp+' 综合XP；已计价的不再发放。不会倒推旧战斗难度。');
    var infos=LDCollections.info(p).filter(x=>r.collections.indexOf(x.id)>=0);
    infos.forEach(c=>{tell(p,'§a既有收藏 '+c.name+' '+c.count+'；已达档 '+c.tier+'/5，下一目标 '+(c.next===null?'已达最高档':c.next)+'。');if(c.reward)tell(p,'§7下一档原奖励 '+c.reward.coins+' 铜 / '+c.reward.xp+' '+LDCollections.skillName(c.skill)+'经验；按原收藏链领取，翻页不发奖。');});
    if(!infos.length&&!r.boss)tell(p,'§7该目标无已证综合首胜/击杀收藏奖励；不虚设奖励。');
    var dk=Object.keys(t.drops);tell(p,'§b本人伤害归属的死亡掉落中实际拾取：'+(dk.length?dk.map(k=>k+' ×'+t.drops[k].count+(t.drops[k].affix?'（检出神化词缀，保留原物）':'')).join('；'):'尚无完整来源链记录'));
    tell(p,'§8掉落仅同次在线短期对象链；他人拾取、合并、卸载/重启或未知变更可能少记。不扣物，不把购买/库存当本人掉落。');
    fieldNotes(p,r,t);
    tell(p,'§e下一行动：'+(!t.seen.length?'先按准入和已有来源找到目标，接敌观察实际装备与生命。':n===0?'按实见样本准备装备并完成战斗；来源未知时先确认而非盲刷。':infos.some(x=>x.next!==null)?'选择继续原收藏目标，或保留战利品用于既有制作；无需为图鉴额外上交。':'此目标既有首胜/可用资料已可查看，可改选其他目标。'));
  }
  return {encounter:encounter,killed:killed,drops:drops,pickup:pickup,list:list,show:show,plan:plan,forget:p=>{delete throttle[String(p.uuid)];}};
})();
var XHBestiaryPriority=Java.loadClass('net.neoforged.bus.api.EventPriority');
NativeEvents.onEvent(XHBestiaryPriority.LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.player.AttackEntityEvent'),e=>XHBestiary.encounter(e));
NativeEvents.onEvent(XHBestiaryPriority.LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDropsEvent'),e=>XHBestiary.drops(e));
NativeEvents.onEvent(XHBestiaryPriority.LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.player.ItemEntityPickupEvent$Post'),e=>XHBestiary.pickup(e));
NativeEvents.onEvent(XHBestiaryPriority.LOWEST,Java.loadClass('cn.xinhuo.region.HuntingKillEvent'),e=>XHBestiary.killed(e));
PlayerEvents.loggedOut(e=>XHBestiary.forget(e.player));
