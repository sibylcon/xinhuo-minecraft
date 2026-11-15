// CP1：共享进度只汇总各人事务行；没有第二份可回滚的公共资产账。
var XHCooperative = (() => {
  var Teams = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI');
  var config = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_cooperative_project.json')));
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function empty() { return {version:1, active:null, runs:{}, entries:{}}; }
  function state(row) {
    var s = copy(row && row.cooperative_project || empty());
    if (s.version !== 1 || !s.runs || !s.entries || Array.isArray(s.runs) || Array.isArray(s.entries)) throw Error('协作记录版本待核，请保留原记录');
    return s;
  }
  function actor(p) {
    var opt = Teams.api().getManager().getTeamForPlayer(p), t = opt.isPresent() ? opt.get() : null;
    return {id:String(p.uuid), name:String(p.getGameProfile().getName()), team:t && t.isValid() && t.isPartyTeam() ? String(t.getId()) : null};
  }
  function definition(d) {
    if (!d || d.version !== 1 || typeof d.name !== 'string' || !Array.isArray(d.tasks) || d.tasks.length !== 4) throw Error('工程配置待核');
    d.tasks.forEach(t => {
      if (!t || !Number.isInteger(t.units) || t.units < 1 || t.units > 16 || !Array.isArray(t.inputs) || !t.inputs.length || !Array.isArray(t.outputs) || !t.outputs.length) throw Error('工程工作包待核');
      t.inputs.concat(t.outputs).forEach(x => { if (!x || !/^[a-z0-9_.-]+:[a-z0-9_/.\-]+$/.test(x.id) || !Number.isInteger(x.count) || x.count < 1 || x.count > 4096) throw Error('工程物料待核'); });
    });
  }
  function canonical(v) {
    if(v===null || typeof v!=='object')return JSON.stringify(v);
    if(Array.isArray(v))return '['+v.map(canonical).join(',')+']';
    return '{'+Object.keys(v).sort().map(k=>JSON.stringify(k)+':'+canonical(v[k])).join(',')+'}';
  }
  function equal(a,b) { return canonical(a)===canonical(b); }
  function digest(v) { return String(JsonIO.getJsonHashString(canonical(v))); }
  function local(s,ref) { return copy({anchor:s.runs[ref]||null,entry:s.entries[ref]||null,active:s.active||null,last:s.last||null}); }
  function asset(def,units,key) {
    var rows=[];units.forEach((n,i)=>{if(n)def.tasks[i][key].forEach(x=>rows.push({id:x.id,count:x.count*n}));});return rows;
  }
  function projection(e) {
    var out=copy(e.before),removed=[],added=[],b=out.entry;
    definition(e.definition);
    if(e.kind==='coop_start') {
      if(out.anchor || out.entry || out.active)throw Error('创建前态不兼容');
      out.anchor={id:e.ref,owner:e.actor,team:e.team,definition:copy(e.definition),revision:e.definitionRevision};
      out.entry={name:e.name,joined:true,claimed:false,units:[0,0,0,0],revision:1};out.active=e.ref;
    } else if(e.kind==='coop_join') {
      if(out.active || (b && (b.claimed || b.units.some(n=>n!==0))))throw Error('加入前态不兼容');
      out.entry={name:e.name,joined:true,claimed:false,units:[0,0,0,0],revision:b ? b.revision+1 : 1};out.active=e.ref;
    } else {
      if(!b || !b.joined || b.claimed || out.active!==e.ref)throw Error('本人前态不兼容');
      entryValid(b,e.definition);b.revision++;
      if(e.kind==='coop_deliver') {
        if(!Number.isInteger(e.task) || e.task<0 || e.task>3 || b.units[e.task]>=e.definition.tasks[e.task].units)throw Error('工作包不兼容');
        removed=copy(e.definition.tasks[e.task].inputs);b.units[e.task]++;
      } else if(e.kind==='coop_leave') {
        added=asset(e.definition,b.units,'inputs');b.units=[0,0,0,0];b.joined=false;out.active=null;out.last={ref:e.ref,result:'退料退出'};
      } else if(e.kind==='coop_claim') {
        added=asset(e.definition,b.units,'outputs');b.claimed=true;b.joined=false;out.active=null;out.last={ref:e.ref,result:'成果已领'};
      } else throw Error('未知协作证据种类');
    }
    return {after:out,removed:removed,added:added};
  }
  function entryValid(e,d) {
    if(!e || typeof e.name!=='string' || !Array.isArray(e.units) || e.units.length!==4 || typeof e.joined!=='boolean' || typeof e.claimed!=='boolean' || !Number.isSafeInteger(e.revision) || e.revision<1)throw Error('个人投入记录待核');
    e.units.forEach((n,i)=>{if(!Number.isInteger(n) || n<0 || n>d.tasks[i].units)throw Error('个人投入数量待核');});
    if(e.claimed && e.joined)throw Error('领取归属待核');
  }
  function evidence(ledger,a,kind,key,own,anchor,removed,added) {
    var e={version:1,actor:a.id,ref:anchor.id,kind:kind,requestKey:String(key),componentPolicy:'exact_default_components_v1',name:a.name,team:anchor.team,
      definition:copy(anchor.definition),definitionRevision:anchor.revision,definitionHash:digest(anchor.definition),
      before:local(state(ledger.players[a.id]),anchor.id),after:local(own,anchor.id),removed:copy(removed),added:copy(added)};
    if(kind==='coop_deliver')e.task=Number(String(key).split('|')[2]);
    var p=projection(e);
    if(!equal(p.after,e.after) || !equal(p.removed,e.removed) || !equal(p.added,e.added))throw Error('协作局部收据预演不一致');
    e.seal=digest(e);return e;
  }
  function validRun(r) {return !!(r && /^[a-f0-9-]{36}$/.test(String(r.ref)) && typeof r.owner==='string' && r.owner.length && (r.team===null || (typeof r.team==='string' && r.team.length)));}
  function candidates(tx,id,ref,anchor,current) {
    var e=tx.cooperativeEvidence,r=tx.cooperativeRun;
    if(tx.version!==2 || tx.skillReward!==null || !/^[a-f0-9-]{36}$/.test(String(tx.tx)) || !e || e.version!==1 || e.actor!==id || e.ref!==ref || e.kind!==tx.kind || !r || r.ref!==ref || r.owner!==anchor.owner || r.team!==anchor.team)throw Error('旧格式或缺协作前后证据');
    var unsigned=copy(e);delete unsigned.seal;
    if(e.seal!==digest(unsigned) || e.definitionHash!==digest(anchor.definition) || !equal(e.definition,anchor.definition) || e.definitionRevision!==anchor.revision)throw Error('冻结定义或证据不一致');
    var parts=String(tx.key).split('|');
    if(e.requestKey!==String(tx.key) || e.componentPolicy!=='exact_default_components_v1' || parts.length!==(e.kind==='coop_deliver'?3:2) || !parts[1] || (e.kind==='coop_start'?parts[0]!==String(e.definitionRevision):parts[0]!==ref) || (e.kind==='coop_deliver' && (!/^[0-3]$/.test(parts[2]) || Number(parts[2])!==e.task)))throw Error('工程引用/工作包/组件策略不一致');
    if(!equal(e.before,local(state(tx.before),ref)) || (!equal(current,e.before) && !equal(current,e.after)))throw Error('当前态不属于记录候选，保留待核');
    var p=projection(e);
    if(!equal(p.after,e.after) || !equal(p.removed,e.removed) || !equal(p.added,e.added))throw Error('预期状态或精确物料不一致');
    if(!equal(e.before.anchor,e.after.anchor))throw Error('创建锚点仍未确认');
    if(e.before.entry)entryValid(e.before.entry,anchor.definition);
    if(e.after.entry)entryValid(e.after.entry,anchor.definition);
    return [e.before.entry,e.after.entry];
  }
  function scan(ledger, ref) {
    var anchor=null,owner=null,rows=[],min=[0,0,0,0],max=[0,0,0,0],totals=[0,0,0,0],pendingRows=[],unknown=false,joined=0;
    Object.keys(ledger.players).sort().forEach(id=>{
      var s=state(ledger.players[id]);
      if(s.runs[ref]) {if(anchor)throw Error('工程锚点冲突，保留待核');anchor=s.runs[ref];owner=id;}
    });
    if(!anchor || anchor.id!==ref || anchor.owner!==owner)throw Error('工程不存在或锚点待核');
    definition(anchor.definition);
    Object.keys(ledger.players).sort().forEach(id=>{
      var s=state(ledger.players[id]),cur=local(s,ref),e=cur.entry,options=[e],tx=ledger.pending[id];
      if(e) {entryValid(e,anchor.definition);rows.push({id:id,entry:e});if(e.joined)joined++;}
      if(tx) {
        var before=local(state(tx.before),ref),r=tx.cooperativeRun,coop=String(tx.kind||'').indexOf('coop_')===0;
        var related=!equal([cur.anchor,cur.entry],[before.anchor,before.entry]) || (r && r.ref===ref) || (coop && (!validRun(r) || String(tx.key).split('|')[0]===ref));
        if(related) {
          var reason='可核前后候选';
          try {options=candidates(tx,id,ref,anchor,cur);} catch(err) {unknown=true;reason=String(err.message||err);}
          pendingRows.push({id:id,name:e?e.name:before.entry?before.entry.name:id,tx:String(tx.tx),kind:String(tx.kind),reason:reason,summary:digest(tx)});
        }
      }
      for(var i=0;i<4;i++) {
        var ns=options.map(x=>x ? x.units[i] : 0);min[i]+=Math.min.apply(null,ns);max[i]+=Math.max.apply(null,ns);totals[i]+=e?e.units[i]:0;
      }
    });
    if(joined>5 || max.some((n,i)=>n>anchor.definition.tasks[i].units))throw Error('工程汇总待核');
    var complete=!unknown && min.every((n,i)=>n===anchor.definition.tasks[i].units);
    var incomplete=!unknown && max.some((n,i)=>n<anchor.definition.tasks[i].units);
    if(!complete && rows.some(r=>r.entry.claimed)) {unknown=true;incomplete=false;}
    return {ref:ref,anchor:anchor,rows:rows,totals:totals,min:min,max:max,joined:joined,complete:complete,incomplete:incomplete,
      pending:pendingRows.length>0,pendingRows:pendingRows,unknown:unknown};
  }
  function refs(ledger,a) {
    var out=[];
    Object.keys(ledger.players).sort().forEach(id=>Object.keys(state(ledger.players[id]).runs).sort().forEach(ref=>{
      var anchor=state(ledger.players[id]).runs[ref];
      // 仅可证明邀请边界不同的锚点不进入查找；未知/坏归属仍保护。
      if(a && anchor && anchor.id===ref && anchor.owner===id && (anchor.team===null || typeof anchor.team==='string') && !available({anchor:anchor},a))return;
      out.push(ref);
    }));return out;
  }
  function quote(v) {return digest([v.anchor,v.rows,v.pendingRows,Math.floor(Date.now()/300000)]);}
  function available(v,a) {return v.anchor.team ? a.team===v.anchor.team : a.id===v.anchor.owner;}
  function creationPending(ledger,a) {
    return Object.keys(ledger.pending).some(id=>{
      var tx=ledger.pending[id],r=tx.cooperativeRun;
      if(!validRun(r))return String(tx.kind||'').indexOf('coop_')===0;
      if(r.owner!==a.id && (r.team===null || r.team!==a.team))return false;
      // 只豁免已证所有候选完工的他人claim；本人原pending guard不变。
      if(id!==a.id && tx.kind==='coop_claim') {try {var v=scan(ledger,r.ref);if(v.complete && !v.unknown)return false;}catch(err){}}
      return true;
    });
  }
  function select(ledger,a) {
    var own=state(ledger.players[a.id]);if(own.active)return scan(ledger,own.active);
    var found=null;
    refs(ledger,a).forEach(ref=>{var v=scan(ledger,ref);if(!v.complete && available(v,a)){if(found)throw Error('当前队伍存在多个未完工程，请保留待核');found=v;}});
    return found;
  }
  function startQuote(ledger,a) {
    var relevant=[];Object.keys(ledger.pending).sort().forEach(id=>{var t=ledger.pending[id],r=t.cooperativeRun;
      if((validRun(r) && (r.owner===a.id || (r.team!==null && r.team===a.team))) || (!validRun(r) && String(t.kind||'').indexOf('coop_')===0))relevant.push([id,t]);});
    return String(config.revision)+'|'+digest([a,state(ledger.players[a.id]),refs(ledger,a).map(ref=>scan(ledger,ref)),relevant,Math.floor(Date.now()/300000)]);
  }
  function permit(v,ledger,a,kind) {
    if(ledger.pending[a.id])return false;
    if(kind==='coop_leave')return v.incomplete;
    if(kind==='coop_claim')return v.complete;
    return !v.pending && !v.unknown;
  }
  function change(ledger,a,kind,key,newId) {
    if(kind==='coop_start' || kind==='coop_join')throw Error('新合作请用自愿筹备清单；旧托管仅处理本人既有权益');
    if(ledger.pending[a.id])throw Error('本人有待恢复事务，请本人重新连接');
    var own=state(ledger.players[a.id]), removed=[],added=[], parts=String(key).split('|');
    if (kind==='coop_start') {
      if(!config.enabled)throw Error('协作工程材料方案尚未冻结');
      if(key!==startQuote(ledger,a))throw Error('工程报价已更新，请重新打开');
      if(creationPending(ledger,a))throw Error('本队或本人有协作事务待恢复；相关成员重连后再开始');
      if(own.active || select(ledger,a))throw Error('请先处理当前工程');
      definition(config.project);
      if(!/^[a-f0-9-]{36}$/.test(newId)||refs(ledger).indexOf(newId)>=0)throw Error('工程编号冲突');
      own.runs[newId]={id:newId,owner:a.id,team:a.team,definition:copy(config.project),revision:config.revision};
      var touched=own.runs[newId];
      own.entries[newId]={name:a.name,joined:true,claimed:false,units:[0,0,0,0],revision:1};own.active=newId;
    } else {
      if(parts.length<2)throw Error('工程报价无效');
      var ref=parts[0],v=scan(ledger,ref),entry=own.entries[ref];
      var touched=v.anchor;
      if(!permit(v,ledger,a,kind))throw Error(v.unknown?'本工程缺少可核前后证据，相关成员须重连恢复':'本操作依赖尚未确认的完工状态，相关成员须重连恢复');
      if(parts[1]!==quote(v))throw Error('工程进度已变化，请重新打开后办理');
      if(kind==='coop_join') {
        if(parts.length!==2 || own.active || v.complete || !available(v,a) || v.joined>=5)throw Error('当前不能加入此工程');
        if(entry && (entry.claimed || entry.units.some(n=>n!==0)))throw Error('既有投入待处理');
        own.entries[ref]={name:a.name,joined:true,claimed:false,units:[0,0,0,0],revision:entry ? entry.revision+1 : 1};own.active=ref;
      } else {
        if(!entry || !entry.joined || own.active!==ref || entry.claimed)throw Error('请办理本人当前参与的工程');
        entry.revision++;
        if(kind==='coop_deliver') {
          if(parts.length!==3 || !/^[0-3]$/.test(parts[2]) || v.complete || !available(v,a))throw Error('当前不能交付；离队仍可退料或领取');
          var i=Number(parts[2]),t=v.anchor.definition.tasks[i];
          if(v.totals[i]>=t.units)throw Error('该分工已交齐');
          t.inputs.forEach(x=>removed.push(copy(x)));entry.units[i]++;
        } else if(kind==='coop_leave') {
          if(parts.length!==2 || v.complete)throw Error('完工后请领取本人成果再离开');
          entry.units.forEach((n,i)=>{if(n)v.anchor.definition.tasks[i].inputs.forEach(x=>added.push({id:x.id,count:x.count*n}));});
          entry.units=[0,0,0,0];entry.joined=false;own.active=null;own.last={ref:ref,result:'退料退出'};
        } else if(kind==='coop_claim') {
          if(parts.length!==2 || !v.complete)throw Error('工程尚未完成');
          entry.units.forEach((n,i)=>{if(n)v.anchor.definition.tasks[i].outputs.forEach(x=>added.push({id:x.id,count:x.count*n}));});
          entry.claimed=true;entry.joined=false;own.active=null;own.last={ref:ref,result:'成果已领'};
        } else throw Error('未知协作操作');
      }
    }
    var proof=evidence(ledger,a,kind,key,own,touched,removed,added);
    return {state:own,removed:removed,added:added,run:{ref:touched.id,owner:touched.owner,team:touched.team},evidence:proof};
  }
  function view(p) {
    var ledger=LDShop.getLedger(),a=actor(p),v=select(ledger,a);
    if(v) {v.quote=quote(v);v.mine=state(ledger.players[a.id]).entries[v.ref]||null;v.allowed=available(v,a);v.canLeave=permit(v,ledger,a,'coop_leave');v.canClaim=permit(v,ledger,a,'coop_claim');v.selfPending=!!ledger.pending[a.id];}
    var own=state(ledger.players[a.id]),last=own.last,waiting=[];
    Object.keys(ledger.pending).sort().forEach(id=>{var t=ledger.pending[id],r=t.cooperativeRun;
      if(id!==a.id && validRun(r) && r.owner!==a.id && (r.team===null || r.team!==a.team))return;
      if(id!==a.id && !validRun(r) && String(t.kind||'').indexOf('coop_')!==0)return;
      var name=id;try {var entry=state(ledger.players[id]).entries[r?r.ref:''] || state(t.before).entries[r?r.ref:''];if(entry)name=entry.name;}catch(err){}
      waiting.push({id:id,name:name,kind:String(t.kind)});
    });
    return {project:v,config:copy(config),startQuote:v?null:startQuote(ledger,a),waiting:waiting,blocked:!!ledger.pending[a.id] || creationPending(ledger,a),last:last ? {result:last.result,entry:own.entries[last.ref],ref:last.ref} : null};
  }
  // CP4只读适配：不迁移、不删除旧行；本人历史及pending引用独立可寻址。
  function legacyRefs(ledger,id) {
    var current=state(ledger.players[id]),tx=ledger.pending[id],before=tx?state(tx.before):empty(),all={};
    [current,before].forEach(s=>{Object.keys(s.runs).forEach(ref=>all[ref]=true);Object.keys(s.entries).forEach(ref=>all[ref]=true);if(s.active)all[s.active]=true;});
    if(tx && tx.cooperativeRun && tx.cooperativeRun.ref)all[tx.cooperativeRun.ref]=true;
    if(tx && String(tx.kind||'').indexOf('coop_')===0 && /^[a-f0-9-]{36}$/.test(String(tx.key).split('|')[0]))all[String(tx.key).split('|')[0]]=true;
    return Object.keys(all).sort();
  }
  function legacyList(p) {
    var ledger=LDShop.getLedger(),id=String(p.uuid),own=state(ledger.players[id]);
    return {pending:!!ledger.pending[id],records:legacyRefs(ledger,id).map(ref=>({ref:ref,active:own.active===ref,entry:copy(own.entries[ref]||null)}))};
  }
  function legacyView(p,ref) {
    var ledger=LDShop.getLedger(),a=actor(p);
    if(legacyRefs(ledger,a.id).indexOf(ref)<0)throw Error('没有本人的旧托管记录');
    var v=scan(ledger,ref),own=state(ledger.players[a.id]);
    v.quote=quote(v);v.mine=copy(own.entries[ref]||null);v.allowed=available(v,a);
    v.canLeave=permit(v,ledger,a,'coop_leave');v.canClaim=permit(v,ledger,a,'coop_claim');v.selfPending=!!ledger.pending[a.id];
    return {project:v};
  }
  return {change:change,view:view,actor:actor,legacyList:legacyList,legacyView:legacyView};
})();
