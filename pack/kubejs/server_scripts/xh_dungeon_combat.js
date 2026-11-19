// 地牢战斗：仅既有三种门的真实波次怪，逐人记录实际终结；完成后本人独立结算。
var XHDungeonCombat = (() => {
  var Identity=Java.loadClass('java.util.IdentityHashMap');
  var Player=Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Projectile=Java.loadClass('net.minecraft.world.entity.projectile.Projectile');
  var Registry=Java.loadClass('dev.shadowsoffire.gateways.gate.GatewayRegistry');
  var sessions=new Identity(), mobs=new Identity();
  var gates={'liandong:expedition_advanced_labyrinth':true,'liandong:expedition_extract_second':true,'liandong:expedition_high_pressure':true};
  var maxSessions=128, maxMobs=2048, maxPlayers=64, ttl=72000, dailyLimit=5;
  var pressureServer=null, pressureTick=-1;
  function same(a,b){if(!a||!b)return false;var m=new Identity();m.put(a,true);return m.containsKey(b);}
  function lv(e){return typeof e.level==='function'?e.level():e.level;}
  function real(p){return p instanceof Player && !(p instanceof Fake) && p.isAlive() && !p.isCreative() && !p.isSpectator() && p.server && same(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()),p);}
  function gateId(g){var x=Registry.INSTANCE.holder(g.getGateway()).getId();return x ? String(x) : '';}
  function validSession(s,server,tick){return s && same(s.server,server) && tick>=s.tick && tick-s.tick<=ttl;}
  function prune(server){
    var tick=Number(server.tickCount),it=sessions.entrySet().iterator();
    while(it.hasNext()){var e=it.next(),s=e.getValue();if(!validSession(s,server,tick)||e.getKey().isRemoved())it.remove();}
    var mi=mobs.entrySet().iterator();while(mi.hasNext()){var e=mi.next(),s=e.getValue();if(!validSession(s,server,tick)||!sessions.containsKey(s.gate)||e.getKey().isRemoved())mi.remove();}
  }
  function spawned(e){
    var gate=e.getEntity(),mob=e.getWaveEntity();if(!gate||!mob||gate.isRemoved()||!gate.isValid()||!gates[gateId(gate)])return;
    var server=gate.level().getServer();if(!server)return;
    // 常规批量刷怪不逐只扫描全表；仅容量压力时立即清理，其余由200 tick定期清理。
    var tick=Number(server.tickCount);
    if((sessions.size()>=maxSessions||mobs.size()>=maxMobs)&&(!same(pressureServer,server)||pressureTick!==tick)) {
      pressureServer=server;pressureTick=tick;prune(server);
    }
    var s=sessions.get(gate);
    if(!s){if(sessions.size()>=maxSessions)return;s={gate:gate,server:server,tick:Number(server.tickCount),players:{}};sessions.put(gate,s);}
    if(mobs.size()<maxMobs)mobs.put(mob,s);
  }
  function killed(e){
    var mob=e.getTarget();if(!mob||!mobs.containsKey(mob))return;var s=mobs.remove(mob),src=e.getSource(),p=src?(typeof src.getEntity==='function'?src.getEntity():src.actual):null,direct=src?(typeof src.getDirectEntity==='function'?src.getDirectEntity():src.immediate):null;
    if(!real(p)||!(same(p,direct)||(direct instanceof Projectile && same(direct.getOwner(),p)))||!validSession(s,p.server,Number(p.server.tickCount))||!sessions.containsKey(s.gate)||!same(lv(p),s.gate.level())||p.distanceToSqr(s.gate)>1024)return;
    var id=String(p.uuid),row=s.players[id];if(!row){if(Object.keys(s.players).length>=maxPlayers){p.tell('§e本门战斗记录人数已满64人，本次不计技能经验；原门收益不变。');return;}row={player:p,kills:0};s.players[id]=row;}
    if(same(row.player,p))row.kills++;
  }
  function daily(row,today){
    if(!/^\d{4}-\d{2}-\d{2}$/.test(today))throw Error('日期不可确认');
    var v=row.xh_dungeon_battle_v1;if(v===undefined)return {day:today,count:0};
    if(!v||typeof v!=='object'||Array.isArray(v)||Object.keys(v).sort().join(',')!=='count,day'||typeof v.day!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(v.day)||!Number.isInteger(v.count)||v.count<0||v.count>dailyLimit||v.day>today)throw Error('战斗记录异常，原数据保留');
    return v.day===today?{day:v.day,count:v.count}:{day:today,count:0};
  }
  function award(p,cooperative){
    LDSkills.migrate(p);var l=LDShop.getLedger(),id=String(p.uuid);if(!l||l.pending[id])throw Error('本人事务待恢复');
    var prior=l.players[id];if(prior!==undefined&&(!prior||typeof prior!=='object'||Array.isArray(prior)))throw Error('玩家账本异常');
    var before=JSON.parse(JSON.stringify(prior===undefined?{day:'',earned:0,orders:0,used:{},trained:{}}:prior)),next=JSON.parse(JSON.stringify(before));
    var d=daily(next,LDShop.today());if(d.count>=dailyLimit){p.tell('§e今日地牢战斗经验已达5场；门原有收益不受影响。');return;}
    d.count++;next.xh_dungeon_battle_v1=d;var amount=cooperative?180:120,reward=LDShop.skillReward(p,'dungeoneering',amount),tx=String(Java.loadClass('java.util.UUID').randomUUID());
    if(!reward)throw Error('技能经验暂不可登记');l.players[id]=next;l.pending[id]={version:2,tx:tx,before:before,kind:'dungeon_study',key:'battle',skillReward:reward};
    LDShop.persist();p.persistentData.putString('liandong_shop_tx',tx);LDShop.savePlayer(p.server,p);LDShop.completeReward(p,l.pending[id]);LDSkillFeedback.later(p);
    p.tell('§a本人门战斗经验 +'+amount+(cooperative?'（含同行协作60）':'')+'；今日 '+d.count+'/'+dailyLimit+'。');
  }
  function completed(e){
    var gate=e.getEntity();if(!gate||!sessions.containsKey(gate))return;var s=sessions.remove(gate),server=s.server,tick=Number(server.tickCount);
    if(!validSession(s,server,tick))return;
    var people=Object.keys(s.players).map(k=>s.players[k]).filter(r=>r.kills>0&&real(r.player)&&same(r.player.server,server)&&same(lv(r.player),gate.level())&&r.player.distanceToSqr(gate)<=1024);
    var cooperative=people.length>=2;
    people.forEach(r=>{try{award(r.player,cooperative);}catch(err){console.error('[地牢战斗] 本人结算待恢复 '+err);try{r.player.tell('§c本次地牢战斗记录未确认；请重连查看，门原有收益不变。');}catch(ignored){}}});
  }
  function failed(e){var gate=e.getEntity();if(gate)sessions.remove(gate);}
  return {spawned:spawned,killed:killed,completed:completed,failed:failed,prune:prune};
})();
var XHDungeonPriority=Java.loadClass('net.neoforged.bus.api.EventPriority');
NativeEvents.onEvent(XHDungeonPriority.LOWEST,Java.loadClass('dev.shadowsoffire.gateways.event.GateEvent$WaveEntitySpawned'),e=>XHDungeonCombat.spawned(e));
NativeEvents.onEvent(XHDungeonPriority.LOWEST,Java.loadClass('cn.xinhuo.region.HuntingKillEvent'),e=>XHDungeonCombat.killed(e));
NativeEvents.onEvent(XHDungeonPriority.LOWEST,Java.loadClass('dev.shadowsoffire.gateways.event.GateEvent$Completed'),e=>XHDungeonCombat.completed(e));
NativeEvents.onEvent(XHDungeonPriority.LOWEST,Java.loadClass('dev.shadowsoffire.gateways.event.GateEvent$Failed'),e=>XHDungeonCombat.failed(e));
ServerEvents.tick(e=>{if(Number(e.server.tickCount)%200===0)XHDungeonCombat.prune(e.server);});
