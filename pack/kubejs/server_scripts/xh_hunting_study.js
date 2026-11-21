// 有限狩猎图鉴：只记录目录实体的真人生存/冒险终结；来源未知不称自然。
var XHHuntingStudy = (() => {
  var Player=Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Identity=Java.loadClass('java.util.IdentityHashMap');
  var Types=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ENTITY_TYPE;
  function same(a,b) { if(!a||!b)return false;var m=new Identity();m.put(a,true);return m.containsKey(b); }
  function lv(e) { return typeof e.level==='function'?e.level():e.level; }
  var rows={
    'mutantmonsters:mutant_skeleton':{name:'变异骷髅',info:'会射击和多重射击；利用掩体观察射击间隙。骷髅肢体可用于合成骷髅靴。'},
    'mutantmonsters:mutant_enderman':{name:'变异末影人',info:'会瞬移、投掷方块和制造分身；保持观察，提防位置变化。'}
  };
  var materials={
    'mutantmonsters:mutant_skeleton_limb':{name:'变异骷髅肢体',need:2,use:'2个肢体可合成变异骷髅靴'},
    'minecraft:ender_pearl':{name:'末影珍珠',need:2,use:'2颗可用于注源台制作奥术淬砂，另需魔力和其他材料'}
  };
  function eligible(p) { return p instanceof Player && !(p instanceof Fake) && !p.isCreative() && !p.isSpectator(); }
  function records(row) {
    if(row===undefined)return {};
    if(!row || typeof row!=='object' || Array.isArray(row))throw Error('狩猎记录异常');
    var v=row.xh_hunting_study_v1;
    if(v===undefined)return {};
    if(!v || typeof v!=='object' || Array.isArray(v) || Object.keys(v).some(k=>!Object.prototype.hasOwnProperty.call(rows,k)||v[k]!==true))throw Error('狩猎记录异常');
    return v;
  }
  function progress(p) {
    var l=LDShop.getLedger(),id=String(p.uuid);if(!l||l.pending[id])throw Error('账本待核');
    var marks=records(l.players[id]), keys=Object.keys(rows), missing=keys.filter(k=>marks[k]!==true);
    return {completed:keys.length-missing.length,total:keys.length,missing:missing.map(k=>rows[k].name),marks:marks,atlas:atlas(l.players[id])};
  }
  // 仅本人主动动作记录的有限快照。历史杀敌首证不倒推发现或物资来源。
  function atlas(row) {
    var v=row===undefined ? undefined : row.xh_hunting_atlas_v1;
    if(v===undefined)return {version:1,targets:{},materials:{}};
    if(!v || typeof v!=='object' || Array.isArray(v) || v.version!==1 || !v.targets || typeof v.targets!=='object' || Array.isArray(v.targets) || !v.materials || typeof v.materials!=='object' || Array.isArray(v.materials) || Object.keys(v).some(k=>['version','targets','materials'].indexOf(k)<0))throw Error('狩猎图鉴记录异常');
    Object.keys(v.targets).forEach(k=>{var t=v.targets[k];if(!Object.prototype.hasOwnProperty.call(rows,k)||!t||typeof t!=='object'||Array.isArray(t)||!Array.isArray(t.seen)||t.seen.length>8||t.seen.some((x,i)=>typeof x!=='string'||!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(x)||t.seen.indexOf(x)!==i)||Object.keys(t).some(x=>['seen','eliteSeen','eliteKilled'].indexOf(x)<0)||(t.eliteSeen!==undefined&&t.eliteSeen!==true)||(t.eliteKilled!==undefined&&t.eliteKilled!==true))throw Error('狩猎目标记录异常');});
    Object.keys(v.materials).forEach(k=>{if(!Object.prototype.hasOwnProperty.call(materials,k)||!Number.isInteger(v.materials[k])||v.materials[k]<0||v.materials[k]>materials[k].need)throw Error('狩猎材料记录异常');});
    return v;
  }
  function updateAtlas(p,change) {
    var l=LDShop.getLedger(),uuid=String(p.uuid);if(!l||l.pending[uuid])throw Error('账本待核');
    var previous=l.players[uuid];
    if(previous!==undefined&&(!previous||typeof previous!=='object'||Array.isArray(previous)))throw Error('玩家账本异常');
    var next=JSON.parse(JSON.stringify(previous===undefined?{day:'',earned:0,orders:0,used:{},trained:{}}:previous));
    var a=atlas(next),before=JSON.stringify(a);change(a);
    if(before===JSON.stringify(a))return false;
    next.xh_hunting_atlas_v1=a;l.players[uuid]=next;
    try { LDShop.persist(); } catch(err) { if(previous===undefined)delete l.players[uuid];else l.players[uuid]=previous;throw err; }
    return true;
  }
  function targetId(target) {
    if(!target)return null;
    var id=String(Types.getKey(target.getType()));
    if(!Object.prototype.hasOwnProperty.call(rows,id))return null;
    if(id==='mutantmonsters:mutant_enderman' && target.isClone())return null;
    return id;
  }
  function elite(target) { var data=target.getPersistentData();return data.contains('apoth.miniboss',1) && data.getBoolean('apoth.miniboss'); }
  function encounter(e) {
    if(e.isCanceled())return;
    var p=e.getEntity(),target=e.getTarget();
    if(!eligible(p)||!target||!p.server||!same(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()),p)||!target.isAddedToLevel()||target.isRemoved()||!target.isAlive()||!same(lv(p),lv(target))||p.distanceToSqr(target)>36||target.isInvisibleTo(p)||!p.hasLineOfSight(target))return;
    var id=targetId(target);if(!id)return;
    var entityId=String(typeof target.getUUID==='function'?target.getUUID():target.uuid),isElite=elite(target),fresh=false;
    try {
      var changed=updateAtlas(p,a=>{var t=a.targets[id]||{seen:[]};if(t.seen.indexOf(entityId)<0 && t.seen.length<8){t.seen.push(entityId);fresh=true;}if(isElite)t.eliteSeen=true;a.targets[id]=t;});
      if(changed&&fresh)p.tell('§a狩猎图鉴：接敌发现 '+rows[id].name+'；输入 /hunting_atlas 查看。');
    } catch(err) { console.error('[狩猎图鉴] 接敌未保存 '+err); }
  }
  function observeMaterials(p) {
    var found={}, inv=p.getInventory();Object.keys(materials).forEach(k=>found[k]=0);
    for(var i=0;i<36;i++){var stack=inv.getItem(i);if(stack.isEmpty())continue;var id=String(Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ITEM.getKey(stack.getItem()));if(Object.prototype.hasOwnProperty.call(materials,id))found[id]+=Number(stack.getCount());}
    updateAtlas(p,a=>{Object.keys(materials).forEach(k=>{var n=Math.min(materials[k].need,found[k]);if(n>0 && n>(a.materials[k]||0))a.materials[k]=n;});});
    return found;
  }
  function commit(p,id,isElite) {
    LDSkills.migrate(p);var l=LDShop.getLedger(),uuid=String(p.uuid);if(!l||l.pending[uuid])throw Error('账本待核');
    var prior=l.players[uuid];
    if(prior!==undefined&&(!prior||typeof prior!=='object'||Array.isArray(prior)))throw Error('玩家账本异常');
    var before=JSON.parse(JSON.stringify(prior===undefined?{day:'',earned:0,orders:0,used:{},trained:{}}:prior));
    if(records(before)[id]===true){if(isElite)updateAtlas(p,a=>{var t=a.targets[id]||{seen:[]};t.eliteKilled=true;a.targets[id]=t;});return;}
    var next=JSON.parse(JSON.stringify(before)),marks=records(next),tx=String(Java.loadClass('java.util.UUID').randomUUID());
    marks[id]=true;next.xh_hunting_study_v1=marks;
    if(isElite){var a=atlas(next),t=a.targets[id]||{seen:[]};t.eliteKilled=true;a.targets[id]=t;next.xh_hunting_atlas_v1=a;}
    var reward=LDShop.skillReward(p,'hunting',120);
    l.players[uuid]=next;l.pending[uuid]={version:2,tx:tx,before:before,kind:'hunting_study',key:id,skillReward:reward};
    LDShop.persist();p.persistentData.putString('liandong_shop_tx',tx);LDShop.savePlayer(p.server,p);LDShop.completeReward(p,l.pending[uuid]);
    LDSkillFeedback.later(p);p.tell('§a狩猎图鉴：本人终结 '+rows[id].name+'；狩猎经验 +120。输入 /hunting_atlas 查看记录。');
  }
  var Projectile = Java.loadClass('net.minecraft.world.entity.projectile.Projectile');
  function killed(e) {
    var src=e.getSource(),p=src?(typeof src.getEntity==='function'?src.getEntity():src.actual):null,target=e.getTarget(),direct=src?(typeof src.getDirectEntity==='function'?src.getDirectEntity():src.immediate):null;
    var bySelf = same(direct, p) || (direct instanceof Projectile && same(direct.getOwner(), p));
    if(!eligible(p) || !target || !bySelf || !p.server || !same(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()),p))return;
    var id=targetId(target);if(!id)return;
    try { commit(p,id,elite(target)); } catch(err) { console.error('[狩猎图鉴] 事务待恢复 '+err);p.tell('§c狩猎记录暂未确认，请重新连接后查看。'); }
  }
  function show(p) {
    if (!eligible(p)) throw Error('请以生存或冒险状态查阅狩猎图鉴');
    var held = observeMaterials(p), state = progress(p);
    p.tell('§6[薪火] §e狩猎图鉴（' + state.completed + '/' + state.total + '）§7— 亲手击败特殊强敌即可点亮条目');
    Object.keys(rows).forEach(id => {
      var t = state.atlas.targets[id] || {seen: []};
      p.tell('§e' + rows[id].name + '§7：交锋 ' + t.seen.length + '/8 · ' + (state.marks[id] === true ? '§a已点亮' : '§7待讨伐') +
        (t.eliteKilled ? ' · §6已斩精英' : t.eliteSeen ? ' · §e曾遇精英' : ''));
      if (t.seen.length || state.marks[id]) p.tell('§a  ' + rows[id].info);
    });
    Object.keys(materials).forEach(id => {
      var m = materials[id], n = Math.min(m.need, held[id]), best = state.atlas.materials[id] || 0;
      p.tell('§b' + m.name + '§7：行囊 ' + n + '/' + m.need + '（最高 ' + best + '/' + m.need + '）— ' + m.use);
    });
    p.tell('§7[低语] 近战、弓弩与法术亲手终结皆可入册；荒原深处与常见群系均有它们的踪迹。');
  }
  return {progress:progress,killed:killed,show:show,encounter:encounter};
})();
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST,Java.loadClass('cn.xinhuo.region.HuntingKillEvent'),e=>XHHuntingStudy.killed(e));
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.player.AttackEntityEvent'),e=>XHHuntingStudy.encounter(e));
// 原入口及120经验事务不变；资料子命令不触发旧show的持有观察写入。
ServerEvents.commandRegistry(e=>{
  var IntArg=Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType');
  function run(c,fn){var p=c.source.getPlayerOrException();try{fn(p);return 1;}catch(err){p.tell('§c'+String(err.message||err));return 0;}}
  var root=e.commands.literal('hunting_atlas').executes(c=>run(c,p=>{XHHuntingStudy.show(p);p.tell('§e/hunting_atlas dossier 查看普通、精英与首领资料目录。');}));
  root.then(e.commands.literal('dossier').executes(c=>run(c,p=>XHBestiary.list(p))).then(e.commands.argument('number',IntArg.integer(1,96)).executes(c=>run(c,p=>XHBestiary.show(p,IntArg.getInteger(c,'number'))))));
  root.then(e.commands.literal('plan').then(e.commands.argument('number',IntArg.integer(1,96)).executes(c=>run(c,p=>XHBestiary.plan(p,IntArg.getInteger(c,'number'))))));
  e.register(root);
});
