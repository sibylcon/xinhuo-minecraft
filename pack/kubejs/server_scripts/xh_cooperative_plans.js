// CP4：只记录自愿声明，物品从不进入此清单；独立于经济行及旧恢复协议。
var XHPlanning = (() => {
  var Teams=Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI');
  var UUID=Java.loadClass('java.util.UUID');
  var Player=Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake=Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Root=Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  var config=JSON.parse(String(JsonIO.readString('kubejs/config/liandong_cooperative_plans.json')));
  var data=null,generation=0,file=null,healthy=false,session='unloaded';
  function copy(x) {return JSON.parse(JSON.stringify(x));}
  function integer(n) {return Number.isInteger(n) && n>=0 && n<9007199254740991;}
  function object(x) {return x && typeof x==='object' && !Array.isArray(x);}
  function digest(x) {return String(JsonIO.getJsonHashString(JSON.stringify(x)));}
  function template(d) {
    if(!d || !integer(d.revision) || d.revision<1 || typeof d.name!=='string' || !Array.isArray(d.tasks) || d.tasks.length<1 || d.tasks.length>4 || !Array.isArray(d.prerequisites) || !Array.isArray(d.milestones))throw Error('清单模板待核');
    var keys={};d.tasks.forEach(t=>{if(!t || !/^[a-z0-9_]+$/.test(t.id) || keys[t.id] || !Array.isArray(t.items) || !t.items.length)throw Error('工作项待核');keys[t.id]=true;
      t.items.forEach(x=>{if(!x || !/^[a-z0-9_.-]+:[a-z0-9_/.\-]+$/.test(x.id) || !integer(x.count) || x.count<1)throw Error('建议物品待核');});});
    d.milestones.forEach(m=>{if(!m || !Array.isArray(m.tasks) || !m.tasks.length || m.tasks.some(k=>!keys[k]))throw Error('声明里程碑待核');});
  }
  function boardValid(b) {
    if(!b || typeof b.id!=='string' || typeof b.creator!=='string' || (b.team!==null && typeof b.team!=='string') || !integer(b.revision) || b.revision<1 || !object(b.members))throw Error('清单记录待核');
    template(b.definition);
    if(!Array.isArray(b.slots) || b.slots.length!==b.definition.tasks.length)throw Error('认领记录待核');
    Object.keys(b.members).forEach(id=>{var m=b.members[id];
      if(!m || typeof m.name!=='string' || typeof m.joined!=='boolean' || !integer(m.revision) || !Array.isArray(m.lines) || m.lines.length!==b.slots.length || !Array.isArray(m.everPrepared) || m.everPrepared.length!==b.slots.length)throw Error('成员声明待核');
      m.lines.forEach((x,i)=>{if(!x || !Number.isInteger(x.status) || x.status<0 || x.status>2 || !integer(x.assignment) || typeof x.changedAt!=='string' || typeof m.everPrepared[i]!=='boolean' || (!m.joined && x.status!==0))throw Error('声明状态待核');});
    });
    b.slots.forEach((s,i)=>{if(!s || (s.owner!==null && typeof s.owner!=='string') || !integer(s.assignment))throw Error('分工记录待核');
      if(s.owner!==null) {var m=b.members[s.owner];if(!m || !m.joined || !m.lines[i].status || m.lines[i].assignment!==s.assignment)throw Error('认领引用待核');}});
  }
  function storeValid(s) {
    if(!s || s.version!==1 || !integer(s.revision) || !object(s.boards))throw Error('清单存储版本待核');
    Object.keys(s.boards).forEach(id=>{var b=s.boards[id];boardValid(b);if(id!==b.id)throw Error('清单编号待核');});
  }
  function scoped(a,solo) {return solo || !a.team ? {team:null,creator:a.id,key:'p:'+a.id} : {team:a.team,creator:a.id,key:'t:'+a.team};}
  function refFor(a,id,solo) {
    var d=config.templates[id];if(!d)throw Error('未知用途模板');template(d);
    return scoped(a,solo).key+'/'+id+'@'+d.revision;
  }
  function current(b,a) {return b.team===null ? b.creator===a.id : a.team===b.team && (a.rosters[b.team]||[]).indexOf(a.id)>=0;}
  function eligible(b,a,id) {return b.team===null ? id===b.creator : (a.rosters[b.team]||[]).indexOf(id)>=0;}
  function visible(b,a) {return current(b,a) || !!b.members[a.id];}
  function owner(b,a,i) {
    var s=b.slots[i];return s.owner && eligible(b,a,s.owner) && b.members[s.owner].joined ? s.owner : null;
  }
  function quote(b,a) {return digest([session,b.id,b.revision,a.id,a.team,b.team===null?[]:a.rosters[b.team]||[],Math.floor(Date.now()/300000)]);}
  function createQuote(s,a,id,solo) {
    var ref=refFor(a,id,solo),b=s.boards[ref];
    return digest([session,'create',ref,a.id,a.team,a.team?a.rosters[a.team]||[]:[],config.templates[id],b?b.revision:null,Math.floor(Date.now()/300000)]);
  }
  function freshMember(b,a) {return {name:a.name,joined:true,revision:1,lines:b.slots.map(()=>({status:0,assignment:0,changedAt:''})),everPrepared:b.slots.map(()=>false)};}
  function change(s,a,r,when) {
    storeValid(s);var next=copy(s),b,m;
    if(r.kind==='create') {
      if(typeof r.solo!=='boolean' || r.quote!==createQuote(s,a,r.templateId,r.solo))throw Error('清单已变化，请刷新后再建');
      var ref=refFor(a,r.templateId,r.solo);if(s.boards[ref])throw Error('该用途清单已存在，请直接打开');
      var scope=scoped(a,r.solo);
      if(scope.team!==null && (a.rosters[scope.team]||[]).indexOf(a.id)<0)throw Error('当前队伍身份已变化');
      var d=copy(config.templates[r.templateId]);b={id:ref,creator:a.id,creatorName:a.name,team:scope.team,definition:d,revision:1,members:{},slots:d.tasks.map(()=>({owner:null,assignment:0}))};
      b.members[a.id]=freshMember(b,a);next.boards[ref]=b;
    } else {
      b=next.boards[r.ref];if(!b || !visible(b,a))throw Error('没有可查看的本人或当前队伍清单');
      if(r.quote!==quote(s.boards[r.ref],a))throw Error('队员声明或队伍已变化，请刷新再操作');
      m=b.members[a.id];
      if(r.kind==='leave') {
        if(!m || !m.joined)throw Error('本人当前未参与');
        m.lines.forEach((x,i)=>{if(b.slots[i].owner===a.id && b.slots[i].assignment===x.assignment)b.slots[i]={owner:null,assignment:b.revision+1};x.status=0;x.changedAt=when;});m.joined=false;
      } else {
        if(!Number.isInteger(r.line) || r.line<0 || r.line>=b.slots.length)throw Error('未知工作项');
        var i=r.line,holder=owner(b,a,i);
        if(r.kind==='withdraw') {
          if(!m || !m.lines[i].status)throw Error('没有本人的当前声明');
          if(b.slots[i].owner===a.id && b.slots[i].assignment===m.lines[i].assignment)b.slots[i]={owner:null,assignment:b.revision+1};
          m.lines[i].status=0;m.lines[i].changedAt=when;
        } else {
          if(!current(b,a))throw Error('已非当前队伍成员；仍可撤回本人声明或退出');
          if(!m) {m=freshMember(b,a);b.members[a.id]=m;}
          if(r.kind==='claim') {
            if(holder)throw Error(holder===a.id?'本人已认领，可确认已准备或撤回':'队友已认领，请刷新查看');
            m.joined=true;m.lines[i]={status:1,assignment:b.revision+1,changedAt:when};b.slots[i]={owner:a.id,assignment:b.revision+1};
          } else if(r.kind==='prepare' || r.kind==='unprepare') {
            if(holder!==a.id || !m.joined || m.lines[i].assignment!==b.slots[i].assignment)throw Error('只能确认本人当前有效认领');
            var wanted=r.kind==='prepare'?2:1;if(m.lines[i].status===wanted)throw Error('该声明已经记录，请刷新');
            m.lines[i].status=wanted;m.lines[i].changedAt=when;if(wanted===2)m.everPrepared[i]=true;
          } else throw Error('未知声明操作');
        }
      }
      if(m) {m.name=a.name;m.revision++;}b.revision++;
    }
    next.revision++;storeValid(next);return {data:next,ref:b.id};
  }
  function model(s,a,ref) {
    storeValid(s);var boards=[];
    Object.keys(s.boards).forEach(id=>{var b=s.boards[id];if(visible(b,a))boards.push({id:id,name:b.definition.name,current:current(b,a),revision:b.revision});});
    var templates=Object.keys(config.templates).map(id=>({id:id,definition:copy(config.templates[id]),ref:refFor(a,id,false),soloRef:refFor(a,id,true),quote:createQuote(s,a,id,false),soloQuote:createQuote(s,a,id,true)}));
    var out={boards:boards,templates:templates,board:null};
    if(ref) {
      var b=s.boards[ref];if(!b || !visible(b,a))throw Error('没有可查看的本人或当前队伍清单');
      var holders=b.slots.map((x,i)=>owner(b,a,i)),ready=holders.map((id,i)=>!!id && b.members[id].lines[i].status===2);
      out.board={record:copy(b),mine:b.members[a.id]?copy(b.members[a.id]):null,current:current(b,a),holders:holders,ready:ready,quote:quote(b,a),
        members:Object.keys(b.members).map(id=>({id:id,name:b.members[id].name,joined:b.members[id].joined,current:eligible(b,a,id),everPrepared:b.members[id].everPrepared.filter(Boolean).length,lines:copy(b.members[id].lines)})),
        milestones:b.definition.milestones.map(x=>({name:x.name,ready:x.tasks.every(k=>ready[b.definition.tasks.findIndex(t=>t.id===k)])}))};
    }return out;
  }
  function actor(p) {
    if(!(p instanceof Player) || p instanceof Fake)throw Error('请用本人玩家角色填写清单');
    var opt=Teams.api().getManager().getTeamForPlayer(p),t=opt.isPresent()?opt.get():null;
    var a={id:String(p.uuid),name:String(p.getGameProfile().getName()),team:t && t.isValid() && t.isPartyTeam()?String(t.getId()):null,rosters:{}};
    var teams={};if(a.team)teams[a.team]=true;
    if(data)Object.keys(data.boards).forEach(id=>{if(data.boards[id].team)teams[data.boards[id].team]=true;});
    Object.keys(teams).sort().forEach(id=>{var found=Teams.api().getManager().getTeamByID(UUID.fromString(id)),members=[];
      if(found.isPresent() && found.get().isValid() && found.get().isPartyTeam())found.get().getMembers().forEach(member=>members.push(String(member)));
      a.rosters[id]=members.sort();});return a;
  }
  function readSlot(n) {
    try {
      var raw=JsonIO.readString(file+'.'+n+'.json');if(!raw)return null;
      var v=JSON.parse(String(raw));
      if(!integer(v.generation) || v.generation<1 || typeof v.payload!=='string' || v.checksum!==digest(v.payload))return null;
      var saved=JSON.parse(v.payload);storeValid(saved);return {generation:v.generation,data:saved};
    }catch(err){return null;}
  }
  function save(next) {
    var gen=generation+1,slot=gen%2,payload=JSON.stringify(next);
    try {JsonIO.write(file+'.'+slot+'.json',{generation:gen,payload:payload,checksum:digest(payload)});
      var read=readSlot(slot);if(!read || read.generation!==gen || JSON.stringify(read.data)!==payload)throw Error('清单保存未确认');
    }catch(err){healthy=false;throw Error('本次声明未确认，清单暂缓写入；物品仍由本人保管，请稍后重新查看');}
    data=next;generation=gen;
  }
  function load(server) {
    healthy=false;data=null;generation=0;session=String(UUID.randomUUID());
    var root=server.getWorldPath(Root.ROOT);file=String(root)+'/data/xh_cooperative_plans';
    var worldFileExists=rel=>Boolean(root['resolve(java.lang.String)'](rel).toFile().exists());
    var present=[0,1].map(n=>worldFileExists('data/xh_cooperative_plans.'+n+'.json'));
    var a=readSlot(0),b=readSlot(1);
    if(present[0]!==!!a || present[1]!==!!b)throw Error('有清单文件未能确认，保留全部原记录待核；不会回退覆盖声明');
    if(a && b && a.generation===b.generation && JSON.stringify(a.data)!==JSON.stringify(b.data))throw Error('清单记录冲突，保留文件待核');
    if((a && !b) || (b && !a))throw Error('清单缺少一份可核记录，保留原文件待核；初始化中断也不猜测回退');
    var best=!a?b:!b?a:a.generation>b.generation?a:b;
    if(best) {data=best.data;generation=best.generation;}
    else {
      var exists=['.0.json','.1.json','.initialized.json'].some(suffix=>worldFileExists('data/xh_cooperative_plans'+suffix));
      if(exists)throw Error('清单记录不可读，保留文件待核');
      save({version:1,revision:0,boards:{}});
      save({version:1,revision:0,boards:{}});
      JsonIO.write(file+'.initialized.json',{version:1});
    }
    healthy=true;
  }
  function view(p,ref) {if(!healthy || !data)throw Error('筹备清单暂不可用；旧托管入口仍保留');return model(data,actor(p),ref);}
  function act(p,request) {
    if(!healthy || !data)throw Error('清单暂缓写入，请稍后重新查看');
    var next=change(data,actor(p),copy(request),new Date().toISOString());save(next.data);
    return {ref:next.ref,message:'声明已更新；物品仍由本人保管，按原生方式制作或布置。'};
  }
  return {view:view,act:act,load:load};
})();
ServerEvents.loaded(e=>{try {XHPlanning.load(e.server);}catch(err){console.error('[合作清单] '+String(err.message||err));}});
