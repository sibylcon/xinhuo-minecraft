// 原版试炼密室挑战样板：使用真实结构片段、原版刷怪笼与宝库；不改方块、物品或原生战利品。
var XHTrialDungeon = (() => {
  var Player=Java.loadClass('net.minecraft.server.level.ServerPlayer'),Fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Identity=Java.loadClass('java.util.IdentityHashMap'),Projectile=Java.loadClass('net.minecraft.world.entity.projectile.Projectile');
  var Registries=Java.loadClass('net.minecraft.core.registries.Registries'),RL=Java.loadClass('net.minecraft.resources.ResourceLocation');
  var EntityTypes=Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ENTITY_TYPE;
  var Nbt=Java.loadClass('net.minecraft.nbt.NbtUtils');
  var TrialBE=Java.loadClass('net.minecraft.world.level.block.entity.TrialSpawnerBlockEntity'),VaultBE=Java.loadClass('net.minecraft.world.level.block.entity.vault.VaultBlockEntity');
  var TrialBlock=Java.loadClass('net.minecraft.world.level.block.TrialSpawnerBlock'),VaultBlock=Java.loadClass('net.minecraft.world.level.block.VaultBlock');
  var sessions={},members={},serverRef=null,maxRuns=32,maxRooms=8,maxPlayers=5,limit=36000;
  var scanServer=null,scanNext={},scanWindow=-1,scans=0;
  function same(a,b){if(!a||!b)return false;var m=new Identity();m.put(a,true);return m.containsKey(b);}
  function lv(e){return typeof e.level==='function'?e.level():e.level;}
  function uid(p){return String(p.getGameProfile().getId());}
  function real(p){return p instanceof Player&&!(p instanceof Fake)&&p.isAlive()&&!p.isCreative()&&!p.isSpectator()&&p.server&&same(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()),p);}
  function poskey(p){return Number(p.getX())+','+Number(p.getY())+','+Number(p.getZ());}
  function containsUUID(tag,name,uuid){
    if(!tag.contains(name,9))return false;var list=tag.getList(name,11);
    for(var i=0;i<list.size();i++){try{if(String(Nbt.loadUUID(list.get(i)))===uuid)return true;}catch(ignored){return false;}}
    return false;
  }
  function entityTag(be,level){return be.saveWithoutMetadata(level.registryAccess());}
  function booleanValue(value){var v=String(value);if(v!=='true'&&v!=='false')throw Error('原生难度状态不可确认');return v==='true';}
  function spawnerOminous(be){
    var state=booleanValue(be.getBlockState().getValue(TrialBlock.OMINOUS));
    if(state!==booleanValue(be.getTrialSpawner().isOminous()))throw Error('刷怪笼难度正在切换');
    return state;
  }
  function vaultOminous(be){return booleanValue(be.getBlockState().getValue(VaultBlock.OMINOUS));}
  function structure(p){
    if(!real(p))throw Error('只有在线生存或冒险玩家可参加');var level=p.serverLevel();
    if(String(level.dimension)!=='minecraft:overworld')throw Error('请在主世界试炼密室内开始');
    var tick=Number(p.server.tickCount),id=uid(p),window=Math.floor(tick/20);
    if(!same(scanServer,p.server)){scanServer=p.server;scanNext={};scanWindow=-1;scans=0;}
    Object.keys(scanNext).forEach(k=>{if(scanNext[k]<=tick)delete scanNext[k];});
    if(scanNext[id]!==undefined&&tick<scanNext[id])throw Error('操作过快，请稍后再试');
    if(window!==scanWindow){scanWindow=window;scans=0;}
    if(scans>=16||Object.keys(scanNext).length>=1024)throw Error('密室查找繁忙，请稍后再试');
    scanNext[id]=tick+40;scans++;
    var reg=level.registryAccess().registryOrThrow(Registries.STRUCTURE),type=reg.get(RL.parse('minecraft:trial_chambers'));
    if(!type)throw Error('试炼密室结构不可用');
    var pos=p.blockPosition(),cx=Math.floor(Number(pos.getX())/16),cz=Math.floor(Number(pos.getZ())/16),source=level.getChunkSource(),best=null,dist=Infinity;
    for(var x=-8;x<=8;x++)for(var z=-8;z<=8;z++){
      var chunk=source.getChunkNow(cx+x,cz+z);if(!chunk)continue;var start=chunk.getStartForStructure(type);
      if(!start||!start.isValid()||!start.getBoundingBox().isInside(pos))continue;
      var cp=start.getChunkPos(),d=x*x+z*z;if(d<dist){dist=d;best={level:level,start:start,x:Number(cp.x),z:Number(cp.z)};}
    }
    if(!best)throw Error('附近已加载区块找不到包含本人的密室起点；请在密室内靠近起点重试');
    if(!Number.isInteger(best.x)||!Number.isInteger(best.z)||Math.abs(best.x)>1875001||Math.abs(best.z)>1875001)throw Error('结构坐标不可确认');
    best.key=best.x+','+best.z;return best;
  }
  function inRun(s,p){return real(p)&&same(p.server,s.server)&&same(p.serverLevel(),s.level)&&s.start.getBoundingBox().isInside(p.blockPosition());}
  function piece(s,pos){
    var list=s.start.getPieces(),best=-1,volume=Infinity;
    for(var i=0;i<list.size();i++){var box=list.get(i).getBoundingBox();if(!box.isInside(pos))continue;
      var v=Number(box.getXSpan())*Number(box.getYSpan())*Number(box.getZSpan());if(v>0&&v<volume){best=i;volume=v;}}
    return best;
  }
  function member(p){var key=members[uid(p)],s=key&&sessions[key],row=s&&s.people[uid(p)];return row&&!row.away&&same(row.player,p)?s:null;}
  function fmtDuration(ticks) {
    var sec = Math.max(0, Math.floor(Number(ticks || 0) / 20));
    if (typeof XHCore !== 'undefined' && XHCore.text && XHCore.text.formatDurationSeconds) {
      return XHCore.text.formatDurationSeconds(sec);
    }
    var m = Math.floor(sec / 60), s = sec % 60;
    return m > 0 ? (m + ' 分 ' + s + ' 秒') : (s + ' 秒');
  }
  function announce(s,msg){
    Object.keys(s.people).forEach(k=>{
      var row=s.people[k],p=row.player;
      if(!row.away&&real(p)) {
        if (typeof XHUiBus !== 'undefined') XHUiBus.chat(p, 'xinhuo', '§e试炼密室：' + msg);
        else p.tell('§e试炼密室：'+msg);
      }
    });
  }
  function close(s,msg){if(sessions[s.key]!==s)return;delete sessions[s.key];Object.keys(s.people).forEach(k=>{if(members[k]===s.key)delete members[k];});announce(s,msg);}
  function active(s){var tick=Number(s.server.tickCount);return sessions[s.key]===s&&same(serverRef,s.server)&&tick>=s.started&&tick-s.started<=limit;}
  function start(p,ominous){
    if(typeof ominous!=='boolean')throw Error('请选择普通或凶兆难度');
    var proof=structure(p),id=uid(p);if(members[id])throw Error('请先退出当前挑战');if(sessions[proof.key])throw Error('此密室已有挑战；在战斗开始前可加入队友队伍');
    if(Object.keys(sessions).length>=maxRuns)throw Error('当前秘境较忙，请稍后再试');
    serverRef=p.server;var s={key:proof.key,server:p.server,level:proof.level,start:proof.start,started:Number(p.server.tickCount),owner:id,people:{},rooms:{},cleared:{},breeze:false,deaths:0,pending:false,ominous:ominous,side:null};
    s.people[id]={player:p,kills:0};sessions[s.key]=s;members[id]=s.key;
    var msg = '§a' + (ominous ? '凶兆' : '普通') + '密室挑战已开启！同伴在 12 格内打开「薪火仪 → 秘境试炼」即可加入（最多 5 人）。';
    if (typeof XHUiBus !== 'undefined') {
      XHUiBus.chat(p, 'xinhuo', msg);
      XHUiBus.chat(p, 'xinhuo', '§7激活并清理两处不同区段的同难度刷怪笼与疾风人，最后开启本难度宝库完成评级。');
    } else {
      p.tell(msg);
    }
  }
  function join(p){
    if(members[uid(p)]){resume(p);return;}var proof=structure(p),s=sessions[proof.key];
    if(!s||!active(s)||!inRun(s,p))throw Error('此密室没有可加入的挑战');
    var owner=s.people[s.owner]&&s.people[s.owner].player;if(!inRun(s,owner)||p.distanceToSqr(owner)>144)throw Error('请靠近发起者12格内');
    if(Object.keys(s.rooms).length||Object.keys(s.cleared).length)throw Error('战斗开始后不能加入');
    if(Object.keys(s.people).length>=maxPlayers)throw Error('本场最多5人');var id=uid(p);s.people[id]={player:p,kills:0};members[id]=s.key;announce(s,'新同伴加入；每人须亲自参与击杀才能获得成长。');
  }
  function roomClick(s,p,pos,be){
    if(!inRun(s,p)||!s.start.getBoundingBox().isInside(pos))return;
    var segment=piece(s,pos),key=poskey(pos);if(segment<0)throw Error('该刷怪笼无法归属一个已加载的结构片段');
    if(s.cleared[String(segment)])throw Error('这个结构区段已完成，请寻找另一处');
    if(s.rooms[key]){p.tell('§7此刷怪笼已登记，继续清敌。');return;}
    if(Object.keys(s.rooms).length>=maxRooms)throw Error('当前登记的刷怪笼过多，请先完成已有战斗');
    if(String(be.getState())!=='ACTIVE')throw Error('请先靠近激活刷怪笼，待它开始战斗后再右键登记');
    if(spawnerOminous(be)!==s.ominous)throw Error('刷怪笼难度与本场不一致');
    var tag=entityTag(be,s.level);if(!containsUUID(tag,'registered_players',uid(p)))throw Error('原生刷怪笼尚未识别本人，请靠近后重试');
    s.rooms[key]={pos:pos,be:be,segment:segment,kills:0,contributors:{},breeze:false};announce(s,'已登记一个活跃战斗点；请亲自击败该刷怪笼的敌人。');
  }
  function killed(e){
    var src=e.getSource(),p=src?(typeof src.getEntity==='function'?src.getEntity():src.actual):null,mob=e.getTarget(),direct=src?(typeof src.getDirectEntity==='function'?src.getDirectEntity():src.immediate):null;
    if(!real(p)||!mob||!(same(p,direct)||(direct instanceof Projectile&&same(direct.getOwner(),p))))return;
    var s=member(p);if(!s||!active(s)||!inRun(s,p)||!same(lv(mob),s.level)||!s.start.getBoundingBox().isInside(mob.blockPosition()))return;
    var target=String(typeof mob.getUUID==='function'?mob.getUUID():mob.uuid);Object.keys(s.rooms).some(k=>{
      var r=s.rooms[k];if(!s.level.hasChunkAt(r.pos)||!same(s.level.getBlockEntity(r.pos),r.be))return false;
      try{if(spawnerOminous(r.be)!==s.ominous){close(s,'已登记刷怪笼难度改变，本场结束；原生物品保留。');return true;}}
      catch(err){close(s,'已登记刷怪笼难度不可确认，本场结束；原生物品保留。');return true;}
      var tag=entityTag(r.be,s.level);if(!containsUUID(tag,'current_mobs',target))return false;
      var who=uid(p);r.kills++;r.contributors[who]=(r.contributors[who]||0)+1;
      if(String(EntityTypes.getKey(mob.getType()))==='minecraft:breeze'){r.breeze=true;announce(s,'已击败疾风人，等待该战斗点原生出奖确认。');}return true;
    });
  }
  function count(s){return Object.keys(s.cleared).length;}
  function daily(row,today){var v=row.xh_dungeon_battle_v1;if(!/^\d{4}-\d{2}-\d{2}$/.test(today))throw Error('日期不可确认');if(v===undefined)return {day:today,count:0};
    if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!=='count,day'||typeof v.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.day)||!Number.isInteger(v.count)||v.count<0||v.count>5||v.day>today)throw Error('战斗记录异常');return v.day===today?{day:v.day,count:v.count}:{day:today,count:0};}
  function reward(p,amount){
    LDSkills.migrate(p);var l=LDShop.getLedger(),id=uid(p);if(!l||l.pending[id])throw Error('本人事务待恢复');var prior=l.players[id];
    if(prior!==undefined&&(!prior||typeof prior!=='object'||Array.isArray(prior)))throw Error('玩家账本异常');
    var before=JSON.parse(JSON.stringify(prior===undefined?{day:'',earned:0,orders:0,used:{},trained:{}}:prior)),next=JSON.parse(JSON.stringify(before)),d=daily(next,LDShop.today());
    if(d.count>=5){p.tell('§e今日地牢战斗经验已达5场；原生宝库奖励不受影响。');return;}
    d.count++;next.xh_dungeon_battle_v1=d;var r=LDShop.skillReward(p,'dungeoneering',amount),tx=String(Java.loadClass('java.util.UUID').randomUUID());if(!r)throw Error('技能奖励暂不可确认');
    l.players[id]=next;l.pending[id]={version:2,tx:tx,before:before,kind:'dungeon_study',key:'trial_chamber',skillReward:r};
    LDShop.persist();p.persistentData.putString('liandong_shop_tx',tx);LDShop.savePlayer(p.server,p);LDShop.completeReward(p,l.pending[id]);LDSkillFeedback.later(p);p.tell('§a密室成长 +'+amount+' 地牢经验，今日 '+d.count+'/5。');
  }
  function scoreResult(ticks,deaths,participants,ominous,side){
    if(!Number.isInteger(ticks)||ticks<0||ticks>limit||!Number.isInteger(deaths)||deaths<0||!Number.isInteger(participants)||participants<0||participants>maxPlayers||typeof ominous!=='boolean'||typeof side!=='boolean')throw Error('评分数据异常');
    var score=Math.max(0,100-Math.min(40,deaths*10)-(ticks>12000?10:0));
    var grade=score>=90?'A':score>=70?'B':'C';
    return {score:score,grade:grade,amount:(grade==='A'?240:grade==='B'?210:180)+(participants>=2?60:0)+(ominous?90:0)+(side?60:0)};
  }
  function finish(s,opener,pos){
    if(!active(s)||member(opener)!==s||!inRun(s,opener)||count(s)<2||!s.breeze)return;
    var side=false;
    if(s.side){
      try{side=s.level.hasChunkAt(s.side.pos)&&same(s.level.getBlockEntity(s.side.pos),s.side.be)&&vaultOminous(s.side.be)!==s.ominous&&
        poskey(pos)!==s.side.key&&piece(s,pos)>=0&&piece(s,pos)!==s.side.segment;}catch(err){side=false;}
      if(!side)announce(s,'支线宝库已变化、未加载或不在不同区段，不发支线加成；本场仍可完成。');
    }
    var list=Object.keys(s.people).map(k=>s.people[k]).filter(r=>!r.away&&r.kills>0&&inRun(s,r.player));
    var ticks=Number(s.server.tickCount)-s.started,result=scoreResult(ticks,s.deaths,list.length,s.ominous,side);
    close(s,'挑战完成！评级 §6'+result.grade+'（'+result.score+'分）§e，耗时 '+fmtDuration(ticks)+'，倒地 '+s.deaths+' 次；'+(s.ominous?'凶兆':'普通')+'难度，寻宝支线'+(side?'已完成':'未触发')+'。');
    list.forEach(r=>{
      try{
        reward(r.player,result.amount);
        if (typeof XHFx !== 'undefined') XHFx.play(r.player, 'trial_complete', { area: s.ominous ? '凶兆试炼密室' : '试炼密室' });
      }catch(err){console.error('[密室] 成长记录待恢复 '+err);try{r.player.tell('§c成长记录将在重连后自动补发，宝库战利品已保留。');}catch(ignored){}}
    });
  }
  function settleRooms(s){
    Object.keys(s.rooms).forEach(key=>{var r=s.rooms[key];try{
      if(!active(s))return;
      if(!s.level.hasChunkAt(r.pos)||!same(s.level.getBlockEntity(r.pos),r.be)){delete s.rooms[key];return;}
      if(spawnerOminous(r.be)!==s.ominous){close(s,'已登记刷怪笼难度改变，本场结束；原生物品保留。');return;}
      var state=String(r.be.getState());
      if((state==='WAITING_FOR_REWARD_EJECTION'||state==='EJECTING_REWARD'||state==='COOLDOWN')&&r.kills>0){
        s.cleared[String(r.segment)]=true;if(r.breeze)s.breeze=true;
        Object.keys(r.contributors).forEach(id=>{if(s.people[id])s.people[id].kills+=r.contributors[id];});
        delete s.rooms[key];announce(s,'完成不同结构区段 '+count(s)+'/2；疾风人 '+(s.breeze?'已确认':'待确认')+'。');
      }
    }catch(err){close(s,'战斗点状态不可确认，本场结束；原生物品保留。');console.warn('[密室] 战斗点不可确认 '+err);}});
  }
  function vaultClick(s,p,pos,be){
    if(!active(s)||!inRun(s,p)||!s.start.getBoundingBox().isInside(pos))return;
    if(s.pending){p.tell('§e上一宝库尚在确认；原生交互不会被拦截，请等确认后再打开其他宝库。');return;}
    // 开宝库之前先读取原生完成态，避免最后一间已完成但尚未到轮询刻时漏记。
    settleRooms(s);if(!active(s)||count(s)<2||!s.breeze)return;
    var ominous=vaultOminous(be),key=poskey(pos),segment=piece(s,pos);
    if(ominous!==s.ominous&&s.side){p.tell('§e寻宝支线已记录；请在其他区段开启本难度宝库结束挑战。');return;}
    if(ominous!==s.ominous&&segment<0){p.tell('§e宝库无法归属结构区段，本次不计寻宝支线。');return;}
    var before=entityTag(be,s.level).getCompound('server_data');if(containsUUID(before,'rewarded_players',uid(p)))return;
    s.pending=true;var owner=p,ownerId=uid(p),level=s.level;
    s.server.scheduleInTicks(1,()=>{s.pending=false;if(!active(s)||member(owner)!==s||!inRun(s,owner)||!level.hasChunkAt(pos)||!same(level.getBlockEntity(pos),be))return;
      try{if(uid(owner)!==ownerId||vaultOminous(be)!==ominous)return;var after=entityTag(be,level).getCompound('server_data');
        if(!containsUUID(after,'rewarded_players',ownerId))return;
        if(ominous!==s.ominous){s.side={pos:pos,be:be,key:key,segment:segment,player:ownerId};announce(s,'寻宝支线已确认；请在不同区段开启本难度宝库结束。');}
        else finish(s,owner,pos);
      }catch(err){console.warn('[密室] 原生宝库结果不可确认 '+err);}});
  }
  function click(e){
    if(e.isCanceled())return;var p=e.getEntity();if(!real(p))return;var s=member(p);if(!s||!active(s))return;
    try{var pos=e.getPos();if(!s.level.hasChunkAt(pos))return;var be=s.level.getBlockEntity(pos);
      if(be instanceof TrialBE)roomClick(s,p,pos,be);else if(be instanceof VaultBE)vaultClick(s,p,pos,be);
    }catch(err){p.tell('§e密室提示：'+String(err.message||err));}
  }
  function death(e){
    if(e.isCanceled())return;var p=e.getEntity();if(!(p instanceof Player))return;var s=member(p);
    if(s&&active(s)){s.deaths++;s.people[uid(p)].returnUntil=Number(s.server.tickCount)+2400;}
  }
  function tick(e){
    var server=e.server;if(!serverRef||!same(serverRef,server))return;var now=Number(server.tickCount);if(now%20!==0)return;
    Object.keys(sessions).forEach(k=>{var s=sessions[k];if(!active(s)){close(s,'超时或服务状态变化，挑战结束，原生战利品保留。');return;}
      Object.keys(s.people).forEach(id=>{var row=s.people[id];
        if(row.returnUntil!==undefined&&now>row.returnUntil&&!inRun(s,row.player)){
          delete s.people[id];if(members[id]===s.key)delete members[id];
          if(id===s.owner){var remaining=Object.keys(s.people).sort();s.owner=remaining.length?remaining[0]:null;}
          announce(s,'一名成员返回宽限已过，已退出本场。');
        }
      });
      if(!s.owner){close(s,'返回宽限已过，本场结束；原生战利品保留。');return;}
      var anyInside=Object.keys(s.people).some(id=>!s.people[id].away&&inRun(s,s.people[id].player));
      Object.keys(s.people).forEach(id=>{var row=s.people[id];if(!row.away&&inRun(s,row.player))delete row.returnUntil;});
      var awaiting=Object.keys(s.people).some(id=>{var row=s.people[id],p=row.player;
        if(row.returnUntil===undefined||now>row.returnUntil||!p||!same(p.server,s.server))return false;
        if(row.away)return true;
        return same(s.server.getPlayerList().getPlayer(p.getGameProfile().getId()),p)&&!p.isCreative()&&!p.isSpectator();});
      if(!anyInside&&!awaiting){close(s,'成员已离开密室或离线，挑战结束。');return;}
      settleRooms(s);
    });
  }
  function view(p) {
    var id = uid(p), key = members[id], s = key && sessions[key], row = s && s.people[id];
    var dailyCount = 0;
    try {
      var l = LDShop.getLedger();
      if (l && l.players && l.players[id]) dailyCount = daily(l.players[id], LDShop.today()).count;
    } catch (err) {}
    if (!s || !active(s) || !row) {
      return { active: false, away: false, dailyCount: dailyCount, dailyMax: 5 };
    }
    var elapsedTicks = Math.max(0, Number(s.server.tickCount) - s.started);
    return {
      active: true,
      away: !!row.away,
      isOwner: s.owner === id,
      ominous: !!s.ominous,
      cleared: count(s),
      roomsTotal: 2,
      breeze: !!s.breeze,
      side: !!s.side,
      deaths: Number(s.deaths || 0),
      members: Object.keys(s.people).length,
      maxPlayers: maxPlayers,
      elapsedText: fmtDuration(elapsedTicks),
      dailyCount: dailyCount,
      dailyMax: 5
    };
  }
  function show(p){
    if (typeof LDGui !== 'undefined' && LDGui && LDGui.open) { LDGui.open(p, 'dungeon'); return; }
    var v = view(p);
    if(!v.active){
      p.tell('§6试炼密室：打开「薪火仪 → 秘境试炼」即可一键发起普通/凶兆挑战或加入队友。');
      return;
    }
    p.tell('§6本场 '+(v.ominous?'凶兆':'普通')+'：已完成区段 '+v.cleared+'/2，疾风人 '+(v.breeze?'已击败':'待击败')+'；队伍 '+v.members+'/5，耗时 '+v.elapsedText+'。');
  }
  function leave(p){var s=member(p);if(!s)throw Error('当前没有进行中的挑战');if(uid(p)===s.owner){close(s,'队长已撤退，本场挑战结束，宝库战利品保留。');return;}delete s.people[uid(p)];delete members[uid(p)];p.tell('§e已退出本场挑战，战利品不受影响。');}
  function logout(p){
    var id=uid(p),key=members[id],s=key&&sessions[key],row=s&&s.people[id];
    if(!row||!same(row.player,p))return;
    row.away=true;row.returnUntil=Number(s.server.tickCount)+2400;
    announce(s,'一名同伴暂离，2 分钟内重连可自动续接本场挑战。');
  }
  function resume(p){
    var id=uid(p),key=members[id],s=key&&sessions[key],row=s&&s.people[id],now=Number(p.server.tickCount);
    if(!row||!row.away||!active(s)||!real(p)||!same(p.server,s.server)||row.returnUntil===undefined||now>row.returnUntil)throw Error('当前没有可续接的挑战，或已超过 2 分钟重连宽限');
    row.player=p;row.away=false;p.tell('§a已续接本场密室挑战，请尽快返回密室继续战斗。');
  }
  function login(p){
    var key=members[uid(p)],s=key&&sessions[key],row=s&&s.people[uid(p)];
    if(row&&row.away)resume(p);
  }
  function respawn(p){
    var id=uid(p),key=members[id],s=key&&sessions[key],row=s&&s.people[id];
    if(!row||!active(s)||!real(p)||!same(p.server,s.server)||row.player.isAlive())return;
    row.player=p;
  }
  return {start:start,join:join,show:show,view:view,fmtDuration:fmtDuration,leave:leave,logout:logout,login:login,resume:resume,respawn:respawn,click:click,killed:killed,death:death,tick:tick};
})();
var XHTrialDungeonPriority=Java.loadClass('net.neoforged.bus.api.EventPriority');
function xhTrialDungeonSafe(label,fn){try{fn();}catch(err){console.warn('[密室] '+label+' 未能确认：'+err);}}
NativeEvents.onEvent(XHTrialDungeonPriority.LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock'),e=>xhTrialDungeonSafe('交互',()=>XHTrialDungeon.click(e)));
NativeEvents.onEvent(XHTrialDungeonPriority.LOWEST,Java.loadClass('cn.xinhuo.region.HuntingKillEvent'),e=>xhTrialDungeonSafe('击杀',()=>XHTrialDungeon.killed(e)));
NativeEvents.onEvent(XHTrialDungeonPriority.LOWEST,Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDeathEvent'),e=>xhTrialDungeonSafe('死亡',()=>XHTrialDungeon.death(e)));
ServerEvents.tick(e=>xhTrialDungeonSafe('活动',()=>XHTrialDungeon.tick(e)));
PlayerEvents.loggedOut(e=>xhTrialDungeonSafe('登出',()=>XHTrialDungeon.logout(e.player)));
PlayerEvents.loggedIn(e=>xhTrialDungeonSafe('登录',()=>XHTrialDungeon.login(e.player)));
PlayerEvents.respawned(e=>xhTrialDungeonSafe('重生',()=>XHTrialDungeon.respawn(e.player)));
ServerEvents.commandRegistry(e=>{
  function run(c,fn){var p=c.source.getPlayerOrException();try{fn(p);return 1;}catch(err){p.tell('§c'+String(err.message||err));return 0;}}
  var root=e.commands.literal('trial_run').executes(c=>run(c,p=>XHTrialDungeon.show(p)));
  var start=e.commands.literal('start').executes(c=>run(c,p=>XHTrialDungeon.start(p,false)));
  start.then(e.commands.literal('ominous').executes(c=>run(c,p=>XHTrialDungeon.start(p,true))));root.then(start);
  root.then(e.commands.literal('join').executes(c=>run(c,p=>XHTrialDungeon.join(p))));
  root.then(e.commands.literal('resume').executes(c=>run(c,p=>XHTrialDungeon.resume(p))));
  root.then(e.commands.literal('leave').executes(c=>run(c,p=>XHTrialDungeon.leave(p))));e.register(root);
});
