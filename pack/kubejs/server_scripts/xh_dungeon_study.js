// 地牢探索首段：只记录本人实地遗迹；技能奖励复用既有可恢复事务。
var XHDungeonStudy = (() => {
  var Player=Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Identity=Java.loadClass('java.util.IdentityHashMap');
  var types=['twilightforest:naga_courtyard','twilightforest:lich_tower','twilightforest:dark_tower'];
  var names=['娜迦庭院','巫妖塔','黑暗高塔'], xp=120, maxPerType=20;
  function same(a,b){if(!a||!b)return false;var m=new Identity();m.put(a,true);return m.containsKey(b);}
  function real(p){return p instanceof Player && !(p instanceof Fake) && p.isAlive() && !p.isCreative() && !p.isSpectator() && p.server && same(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()),p);}
  function integer(n){return Number.isInteger(n)&&Math.abs(n)<=1875001;}
  function records(row){
    if(row===undefined)return [];
    if(!row||typeof row!=='object'||Array.isArray(row))throw Error('探索账本异常，原数据保留');
    var list=row.xh_dungeon_study_v1;if(list===undefined)return [];
    if(!Array.isArray(list)||list.length>60)throw Error('探索记录异常，原数据保留');
    var keys={},counts={};
    list.forEach(r=>{
      if(!r||typeof r!=='object'||Array.isArray(r)||Object.keys(r).sort().join(',')!=='type,x,z'||types.indexOf(r.type)<0||!integer(r.x)||!integer(r.z))throw Error('探索记录异常，原数据保留');
      var k=r.type+'|'+r.x+'|'+r.z;if(keys[k])throw Error('探索记录重复，原数据保留');keys[k]=true;
      counts[r.type]=(counts[r.type]||0)+1;if(counts[r.type]>maxPerType)throw Error('探索记录超限，原数据保留');
    });return list;
  }
  function progress(p){
    if(!real(p))throw Error('只有在线本人可查看');
    var l=LDShop.getLedger(), id=String(p.uuid);if(!l||l.pending[id])throw Error('本人事务待恢复');
    var rows=records(l.players[id]);return {count:rows.length,counts:types.map(t=>rows.filter(r=>r.type===t).length)};
  }
  function record(p,n){
    if(!real(p)||!Number.isInteger(n)||n<1||n>types.length)throw Error('只有在线本人可选择有效遗迹');
    var type=types[n-1],proof=XHFieldAtlas.dungeonProof(p,type);
    if(!real(p)||proof.type!==type||!integer(proof.startX)||!integer(proof.startZ))throw Error('现场证据不可确认');
    LDSkills.migrate(p);var l=LDShop.getLedger(),id=String(p.uuid);if(!l||l.pending[id])throw Error('本人事务待恢复');
    var prior=l.players[id];if(prior!==undefined&&(!prior||typeof prior!=='object'||Array.isArray(prior)))throw Error('玩家账本异常，原数据保留');
    var before=JSON.parse(JSON.stringify(prior===undefined?{day:'',earned:0,orders:0,used:{},trained:{}}:prior));
    var next=JSON.parse(JSON.stringify(before)),rows=records(next);
    if(rows.some(r=>r.type===type&&r.x===proof.startX&&r.z===proof.startZ))throw Error('这处遗迹已经登记');
    if(rows.filter(r=>r.type===type).length>=maxPerType)throw Error('这一类遗迹已登记20处');
    rows.push({type:type,x:proof.startX,z:proof.startZ});next.xh_dungeon_study_v1=rows;
    var reward=LDShop.skillReward(p,'dungeoneering',xp),tx=String(Java.loadClass('java.util.UUID').randomUUID());
    if(!reward)throw Error('技能经验暂不可登记');
    l.players[id]=next;l.pending[id]={version:2,tx:tx,before:before,kind:'dungeon_study',key:type,skillReward:reward};
    LDShop.persist();p.persistentData.putString('liandong_shop_tx',tx);LDShop.savePlayer(p.server,p);LDShop.completeReward(p,l.pending[id]);
    LDSkillFeedback.later(p);p.tell('§a已登记本人到访 '+names[n-1]+'；地牢探索经验 +'+xp+'。不代表清场或开箱。');
  }
  function show(p){
    var x=progress(p);p.tell('§6地牢探索 '+x.count+'/60：本人在暮色遗迹现场登记，同地点只计一次。');
    names.forEach((name,i)=>p.tell('§e'+(i+1)+' '+name+'：'+x.counts[i]+'/20；在遗迹内输入 /dungeon_study record '+(i+1)));
    p.tell('§7需要已加载的遗迹起点和当前位置位于结构范围；找不到时靠近起点重试，不证明结构不存在。');
    p.tell('§7每处120技能经验；技能等级贡献探索方向与综合成长，升级铜币按现有阶位上限结算。');
    p.tell('§7暮境迷阵、黏弹与跳扑、书页与重枪：本人终结波次敌人且本人在场时完成门，可得战斗经验；每日本人最多5场，每场最多记录64人。');
    p.tell('§7至少两名在场玩家各自终结过本门敌人时，两人均有协作加成；仅站在附近不算贡献。');
    p.tell('§7只认本人近身或本人投射物终结；召唤物和持续伤害不保证计入。门卸载、本人掉线或服务重启会丢失当场成长记录。');
    p.tell('§7一场超过72000服务器刻或服务器记录容量已满时，本场可能不记成长；原门战利品不受此限制。');
    p.tell('§7遗迹登记不代表清场或开箱；门战斗保留原奖励，不代表正式副本评分。');
  }
  return {record:record,progress:progress,show:show};
})();
ServerEvents.commandRegistry(e=>{
  var IntArg=Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType');
  function run(c,fn){var p=c.source.getPlayerOrException();try{fn(p);return 1;}catch(err){p.tell('§c'+String(err.message||err));return 0;}}
  var root=e.commands.literal('dungeon_study').executes(c=>run(c,p=>XHDungeonStudy.show(p)));
  root.then(e.commands.literal('record').then(e.commands.argument('number',IntArg.integer(1,3)).executes(c=>run(c,p=>XHDungeonStudy.record(p,IntArg.getInteger(c,'number'))))));
  e.register(root);
});
