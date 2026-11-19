// 双人勘察独立内存场次；个人纪行与旧图志、报酬完全分开。
var XHCooperativeSurvey = (() => {
  var Survey=Java.loadClass('cn.xinhuo.region.CooperativeFieldSurvey');
  var UUID=Java.loadClass('java.util.UUID'), Identity=Java.loadClass('java.util.IdentityHashMap');
  var Stack=Java.loadClass('net.minecraft.world.item.ItemStack'), Items=Java.loadClass('net.minecraft.world.item.Items');
  var Slot=Java.loadClass('net.minecraft.world.entity.EquipmentSlot'), Hand=Java.loadClass('net.minecraft.world.InteractionHand');
  var Components=Java.loadClass('net.minecraft.core.component.DataComponents');
  var Content=Java.loadClass('net.minecraft.world.item.component.WrittenBookContent');
  var Filterable=Java.loadClass('net.minecraft.server.network.Filterable'), ArrayList=Java.loadClass('java.util.ArrayList');
  var generation=Survey.newEpoch(), KEY='xh_cooperative_field_journal_v1';
  var invitations={}, sessions={}, participants={}, serverRef=null, clock=0;
  function same(a,b) { var m=new Identity(); m.put(a,true); return m.containsKey(b); }
  function id(p) { return String(typeof p.getUUID === 'function' ? p.getUUID() : p.uuid); }
  function online(p) { return !!p && same(p.server,serverRef) && XHFieldAtlas.real(p); }
  function member(s,p) { return !!s && (same(s.a,p) || same(s.b,p)); }
  function ownedInvite(v,p) { return same(v.a,p) || same(v.b,p); }
  function inviteState(p) {
    if (!online(p)) return '';
    return Object.keys(invitations).filter(function(k) { var v=invitations[k]; return v.expires>=clock && ownedInvite(v,p); }).map(function(k) { return invitations[k].token; }).sort().join('|');
  }
  function ok(p) {
    if (!XHFieldAtlas.real(p) || !p.gameMode.isSurvival()) return false;
    var area=XHHunting.position(p), route=XHHunting.sector(area,p.blockPosition());
    return !!area && area.id==='hunting_5' && XHHunting.allowed(p,area) && !XHHunting.safe(p.level,p.blockPosition(),area) && !!route && route.id==='foraging';
  }
  function ready(p) { return p && same(p.server,serverRef) && Survey.epoch(p.server,generation) && ok(p); }
  function tell(p,s) { if (p && XHFieldAtlas.real(p)) p.tell('§e双人勘察：'+s); }
  function both(s,msg) { tell(s.a,msg); tell(s.b,msg); }
  function dist(p,x,y,z) { var dx=p.getX()-x,dy=p.getY()-y,dz=p.getZ()-z; return dx*dx+dy*dy+dz*dz; }
  function near(s,p,x) { return dist(p,s.x+x,s.y,s.z)<=9; }
  function live(s) {
    return ready(s.a) && ready(s.b) && same(s.a.serverLevel(),s.level) && same(s.b.serverLevel(),s.level) &&
      dist(s.a,s.x,s.y,s.z)<=400 && dist(s.b,s.x,s.y,s.z)<=400 && clock<=s.end;
  }
  function close(s,msg) {
    if (sessions[s.id]!==s) return;
    delete sessions[s.id]; if(participants[id(s.a)]===s.id) delete participants[id(s.a)]; if(participants[id(s.b)]===s.id) delete participants[id(s.b)];
    Survey.release(serverRef,generation,s.id); both(s,msg);
  }
  function cleanInvites() { Object.keys(invitations).forEach(function(k) { if(invitations[k].expires<clock) delete invitations[k]; }); }
  function invite(p) {
    try {
      if (!ready(p)) throw Error('须本人有猎场V资格，在采集带且远离安全落点。');
      cleanInvites(); if(participants[id(p)]) throw Error('已有活动，请先退出。');
      var found=[]; p.server.getPlayerList().getPlayers().forEach(function(q) {
        if(!same(q,p) && same(q.serverLevel(),p.serverLevel()) && p.distanceToSqr(q)<=36 && ok(q) && !participants[id(q)]) found.push(q);
      });
      if(found.length!==1) throw Error('请让一位符合资格的同伴在6格内；附近须恰好一位可邀请同伴。');
      var q=found[0];
      var keys=Object.keys(invitations), replacing=keys.filter(function(k) { var v=invitations[k]; return v.from===id(p) || v.to===id(p) || v.from===id(q) || v.to===id(q); });
      if(keys.length-replacing.length+1>64) throw Error('邀请过多，请稍后再试。');
      var next={token:String(UUID.randomUUID()),from:id(p),to:id(q),a:p,b:q,expires:clock+1200};
      replacing.forEach(function(k) { delete invitations[k]; }); invitations[id(q)]=next;
      tell(p,'邀请已发出，60秒内等待同伴主动接受。'); tell(q,'附近同伴邀请你勘察；60秒内打开猎场手册点接受。');
    } catch(e) { tell(p,String(e)); }
  }
  function invitationToken(p) { var v=invitations[id(p)]; return online(p) && v && same(v.b,p) && v.expires>=clock ? v.token : ''; }
  function sessionToken(p) { var t=participants[id(p)] || '', s=sessions[t]; return online(p) && member(s,p) ? t : ''; }
  function accept(p,expected) {
    var v=invitations[id(p)]; if(!online(p) || !v || !same(v.b,p) || !expected || v.token!==expected) { tell(p,'没有有效邀请。'); return; }
    delete invitations[id(p)];
    var reserved='';
    try {
      if(v.expires<clock || !same(v.b,p) || !ready(p) || !ready(v.a) || participants[id(p)] || participants[id(v.a)] || !same(p.serverLevel(),v.a.serverLevel()) || p.distanceToSqr(v.a)>36) throw Error('邀请已失效、资格变化或双方距离过远。');
      var token=String(UUID.randomUUID()), err=String(Survey.reserve(v.a,p,generation,token)); if(err) throw Error(err); reserved=token;
      var c=v.a.blockPosition(), s={id:token,a:v.a,b:p,level:p.serverLevel(),center:c,x:Number(c.getX())+.5,y:Number(c.getY()),z:Number(c.getZ())+.5,end:clock+7200,round:0,step:0,hold:0};
      sessions[token]=s; participants[id(s.a)]=token; participants[id(s.b)]=token;
      both(s,'开始：6分钟内完成两轮。第一轮邀请者守观察点，受邀者先到西侧再到东侧各10格取样；观察者守点3秒后主动确认，再由采样者在目标处主动确认。完成后交换角色，最后双方各自在起点确认会合。');
    } catch(e) { if(reserved) { delete sessions[reserved]; delete participants[id(p)]; delete participants[id(v.a)]; Survey.release(p.server,generation,reserved); } tell(p,String(e)); tell(v.a,'邀请未能开始：'+String(e)); }
  }
  function validateJournal(v) {
    if(!v || v.version!==1 || !Array.isArray(v.entries) || v.entries.length>20) throw Error('纪行格式异常，原值保留。');
    v.entries.forEach(function(r) { if(!r || typeof r.time!=='number' || !isFinite(r.time) || Math.floor(r.time)!==r.time || r.time<0 || r.time>8640000000000000) throw Error('纪行内容异常，原值保留。'); });
    return v;
  }
  function parseJournal(raw) {
    if(raw.length>6000) throw Error('纪行数据过长，原值保留。');
    return validateJournal(JSON.parse(raw));
  }
  function load(p) {
    if(!XHFieldAtlas.real(p)) throw Error('本人当前不可读取纪行。');
    var tag=p.persistentData; if(!tag.contains(KEY)) return {version:1,entries:[]};
    if(!tag.contains(KEY,8)) throw Error('纪行数据类型异常，原值保留。');
    return parseJournal(String(tag.getString(KEY)));
  }
  function save(p,v) {
    var raw=JSON.stringify(v); parseJournal(raw); // 按读取时同样的结构与长度检查最终字串。
    p.persistentData.putString(KEY,raw);
  }
  function finish(s) {
    // 先撤销场次，任何异常均不重试。两人的持久写入没有跨玩家事务保证。
    delete sessions[s.id]; delete participants[id(s.a)]; delete participants[id(s.b)]; Survey.release(serverRef,generation,s.id);
    [s.a,s.b].forEach(function(p) { try { var v=load(p); if(v.entries.length>=20) throw Error('纪行已满，原记录保留。'); v.entries.push({time:Date.now()}); save(p,v); tell(p,'会合完成，已写入本人纪行；至多保留20条。'); } catch(e) { tell(p,'本人纪行写入失败或状态不确定，请检查记录；不会自动补写。'); console.error('[双人勘察] 纪行写入异常：'+e); } });
  }
  function act(p,expected) {
    var s=online(p) && expected && expected===participants[id(p)] ? sessions[expected] : null; if(!member(s,p)) { tell(p,'当前没有活动。'); return; }
    try {
      if(!live(s) || !Survey.valid(serverRef,generation,s.id)) { close(s,'资格、在线、场地或时限失效，活动结束。'); return; }
      if(s.round===2) {
        if(!near(s,p,0)) { tell(p,'请回观察点3格内确认会合。'); return; }
        if(s.met && s.met[id(p)]) { tell(p,'你已确认，等待同伴。'); return; }
        if(!s.met) s.met={}; s.met[id(p)]=true;
        if(s.met[id(s.a)] && s.met[id(s.b)]) { if(!near(s,s.a,0)||!near(s,s.b,0)) { s.met={}; both(s,'会合时双方须同时在起点，请重新确认。'); return; } finish(s); }
        else both(s,'一人已确认会合，另一人请在起点主动确认。'); return;
      }
      var observer=s.round===0?s.a:s.b, sampler=s.round===0?s.b:s.a, target=s.step<2?-10:10;
      if(!Survey.targetValid(s.level,s.center,target) || !Survey.targetValid(s.level,s.center,0)) { close(s,'观察点或采样点环境已变化或区块未加载，活动结束。'); return; }
      if(s.step%2===0) {
        if(!same(p,observer) || !near(s,p,0) || s.hold<60) { tell(p,'观察者须在起点连续守候3秒，再主动确认观察。'); return; }
        s.step++; s.hold=0; both(s,'观察已确认，采样者请前往'+(target<0?'西':'东')+'侧10格，抵达后主动确认。');
      } else {
        if(!same(p,sampler) || !near(s,p,target) || !near(s,observer,0)) { tell(p,'须采样者到目标3格内，且观察者仍在起点。'); return; }
        s.step++; s.hold=0;
        if(s.step===4) { s.round++; s.step=0; if(s.round===2) both(s,'两轮采样完成，双方回起点各自确认会合。'); else both(s,'交换角色：受邀者守观察点，邀请者先西后东采样；守点3秒后主动确认。'); }
        else both(s,'西侧取样完成；观察者继续守点3秒并主动确认东侧观察。');
      }
    } catch(e) { close(s,'检查异常，活动安全结束。'); }
  }
  function status(p,expected) {
    var s=online(p) && expected && expected===participants[id(p)] ? sessions[expected] : null; if(!member(s,p)) { tell(p,'当前没有活动。'); return; }
    if(!live(s)) { close(s,'资格、在线、位置或时限失效，活动结束。'); return; }
    if(s.round===2) { tell(p,'两轮完成；回起点双方各自确认会合。剩余约'+Math.ceil((s.end-clock)/20)+'秒。'); return; }
    var observer=s.round===0?s.a:s.b, role=same(p,observer)?'观察者':'采样者';
    tell(p,'第'+(s.round+1)+'轮，'+role+'；'+(s.step%2===0?'观察者在起点守候并确认':'采样者前往'+(s.step<2?'西':'东')+'侧10格确认')+'。剩余约'+Math.ceil((s.end-clock)/20)+'秒。');
  }
  // 事件对象可能已经离线；只清理与该对象同一实例的旧记录。
  function cleanup(p) {
    var s=sessions[participants[id(p)]]; if(member(s,p)) close(s,'一方离线或重生，活动结束，无纪行。');
    Object.keys(invitations).forEach(function(k) { var v=invitations[k]; if(ownedInvite(v,p)) delete invitations[k]; });
  }
  function stop(p,expected,expectedInvites) {
    if(!online(p) || (participants[id(p)] || '')!==expected || inviteState(p)!==expectedInvites) { tell(p,'界面已过期，请重新打开。'); return; }
    var s=expected ? sessions[expected] : null;
    if(expected && !member(s,p)) { tell(p,'界面已过期，请重新打开。'); return; }
    if(s) close(s,'一方主动退出，活动结束，无纪行。');
    else { Object.keys(invitations).forEach(function(k) { var v=invitations[k]; if(ownedInvite(v,p)) delete invitations[k]; }); tell(p,'已撤销本人邀请。'); }
  }
  function tick(server) {
    if(!same(serverRef,server)) { serverRef=server; invitations={}; sessions={}; participants={}; clock=0; }
    if(!Survey.epoch(server,generation)) return; clock++; if(clock%20===0) cleanInvites();
    Object.keys(sessions).forEach(function(k) { var s=sessions[k]; try {
      if(!live(s) || (clock%20===0 && !Survey.valid(serverRef,generation,s.id))) { close(s,'一方离线、死亡、失去资格、离开场地、场地变化或超时，活动结束。'); return; }
      if(s.round<2) { var o=s.round===0?s.a:s.b; if(!near(s,o,0)) { s.hold=0; if(s.step%2===1) { s.step--; both(s,'观察者离开观察点，需重新守点确认。'); } } else if(s.step%2===0 && s.hold<60) s.hold++; }
    } catch(e) { close(s,'检查异常，活动安全结束。'); } });
  }
  function publish(p,stillLive) {
    var phase=false;
    try {
      if(!stillLive() || !XHFieldAtlas.real(p)) throw Error('菜单已失效。');
      var v=load(p); if(!v.entries.length) throw Error('本人还没有合作纪行。');
      var held=p.getItemBySlot(Slot.MAINHAND), selected=Number(p.getInventory().selected);
      if(selected<0 || selected>8 || selected!==Math.floor(selected) || held.isEmpty() || Number(held.getCount())!==1 || !Stack.isSameItemSameComponents(held,Item.of('minecraft:writable_book'))) throw Error('主手须持单本默认组件的空白书与笔。');
      var pages=new ArrayList(); pages.add(Filterable.passThrough(Text.of('薪火·双人实地纪行\n\n两人自愿协作，轮流观察与采样，最后会合。\n\n这不是遗迹发现、晋升或战斗凭证。')));
      pages.add(Filterable.passThrough(Text.of('本人成行记录：'+v.entries.length+'次\n\n分工让观察者守住原点，采样者前往两侧；交换角色后再会合。\n\n自然环境会变化，路线与安全仍需现场判断。')));
      var out=new Stack(Items.WRITTEN_BOOK); out.set(Components.WRITTEN_BOOK_CONTENT,new Content(Filterable.passThrough('薪火·双人实地纪行'),'薪火考察',0,pages,true));
      if(!stillLive() || !XHFieldAtlas.real(p) || !load(p).entries.length || Number(p.getInventory().selected)!==selected || !same(held,p.getItemBySlot(Slot.MAINHAND)) || Number(held.getCount())!==1 || !Stack.isSameItemSameComponents(held,Item.of('minecraft:writable_book'))) throw Error('菜单、本人或主手已变化。');
      phase=true; p.setItemInHand(Hand.MAIN_HAND,out); tell(p,'已出版本人纪行，可放在原生讲台。');
    } catch(e) { tell(p,phase?'出版状态不确定，请先检查主手，勿重复操作。':String(e)); }
  }
  return {invite:invite,accept:accept,act:act,status:status,stop:stop,cleanup:cleanup,tick:tick,publish:publish,invitationToken:invitationToken,sessionToken:sessionToken,inviteState:inviteState};
})();
ServerEvents.tick(e => XHCooperativeSurvey.tick(e.server));
PlayerEvents.loggedOut(e => XHCooperativeSurvey.cleanup(e.player));
PlayerEvents.respawned(e => XHCooperativeSurvey.cleanup(e.player));
