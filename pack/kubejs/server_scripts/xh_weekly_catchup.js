// 周补回纯规则：只处理个人行中的独立字段，不读取玩家、不扣物、不发币。
// today 必须是调用方提供的北京时间民用日期；record 必须在真实日委托交付事务中调用。
var XHWeeklyCatchup = (() => {
  var FIELD='xh_weekly_catchup_v1', DAY=86400000, MAX_DAILY=10000;
  var SKILLS=['combat','engineering','farming','fishing','husbandry','mining','spellcraft','craft_discovery','cuisine_discovery','bounty'];
  function fail(s){throw Error(s);}
  function exact(o,keys){
    if(!o || typeof o!=='object' || Array.isArray(o))return false;
    var a=Object.keys(o).sort(), b=keys.slice().sort();
    return a.length===b.length && a.every((x,i)=>x===b[i]);
  }
  function date(s){
    if(typeof s!=='string' || !/^\d{4}-\d{2}-\d{2}$/.test(s))fail('周补回日期格式异常');
    var y=Number(s.slice(0,4)),m=Number(s.slice(5,7)),d=Number(s.slice(8,10));
    if(y<1971 || y>9998)fail('周补回日期超出范围');
    var n=Date.UTC(y,m-1,d), v=new Date(n);
    if(v.getUTCFullYear()!==y || v.getUTCMonth()!==m-1 || v.getUTCDate()!==d)fail('周补回日期无效');
    return Math.floor(n/DAY);
  }
  function text(day){
    var v=new Date(day*DAY), y=v.getUTCFullYear(), m=v.getUTCMonth()+1, d=v.getUTCDate();
    if(y<1971 || y>9998)fail('周补回日期超出范围');
    return String(y)+'-'+(m<10?'0':'')+m+'-'+(d<10?'0':'')+d;
  }
  function monday(day){return day-((new Date(day*DAY).getUTCDay()+6)%7);}
  function blank(start){return {start:text(start),days:[0,0,0,0,0,0,0],claimed:false};}
  function checkWeek(w){
    if(!exact(w,['start','days','claimed']) || !Array.isArray(w.days) || w.days.length!==7 || typeof w.claimed!=='boolean')fail('周补回周记录异常');
    var n=date(w.start);if(monday(n)!==n)fail('周补回周首异常');
    for(var i=0;i<7;i++)if(!Number.isInteger(w.days[i]) || w.days[i]<0 || w.days[i]>MAX_DAILY)fail('周补回交付次数异常');
    return n;
  }
  function checkState(s){
    if(!exact(s,['version','firstWeek','lastDay','week','previous']) || s.version!==1)fail('周补回存档版本异常');
    var first=date(s.firstWeek), last=date(s.lastDay), start=checkWeek(s.week);
    if(monday(first)!==first || first>start || monday(last)!==start)fail('周补回日期记录异常');
    for(var i=last-start+1;i<7;i++)if(s.week.days[i]!==0)fail('周补回未来日期已有交付');
    if(first===start){if(s.previous!==null || s.week.claimed)fail('周补回首周记录异常');}
    else {
      if(s.previous===null || checkWeek(s.previous)!==start-7)fail('周补回上周记录异常');
      if(s.previous.claimed && (s.previous.start===s.firstWeek || total(s.previous.days)<2))fail('周补回历史领取记录异常');
      if(s.week.claimed && (s.week.days.reduce((a,b)=>a+b,0)<2 ||
         s.previous.start===s.firstWeek || s.previous.days.every(n=>n===0) || s.previous.days.every(n=>n>0)))fail('周补回领取记录异常');
    }
  }
  function copy(s){return JSON.parse(JSON.stringify(s));}
  function read(row){
    if(!row || typeof row!=='object' || Array.isArray(row))fail('周补回玩家记录异常');
    if(!Object.prototype.hasOwnProperty.call(row,FIELD))return null;
    var s=row[FIELD];checkState(s);return copy(s);
  }
  function advance(s,day){
    var last=date(s.lastDay);if(day<last)fail('日期回拨，周补回暂不可用');
    var now=monday(day), old=date(s.week.start);
    if(now>old){
      s.previous=now-old===7?s.week:blank(now-7);
      s.week=blank(now);
    }
    // 操作在独立副本上；view 不会保存这个用于检查的投影视图。
    s.lastDay=text(day);
    return s;
  }
  function total(days){return days.reduce((a,b)=>a+b,0);}
  function active(days){return days.filter(n=>n>0).length;}
  function view(row,today){
    var day=date(today),s=read(row);
    if(s===null)return {initialized:false,weekStart:text(monday(day)),weekActions:0,weekActiveDays:0,previousStart:null,previousComplete:false,previousActions:0,previousActiveDays:0,missingDays:0,claimed:false,coins:0,available:false};
    advance(s,day);
    var prior=s.previous,complete=!!prior && date(prior.start)>date(s.firstWeek);
    var priorOrders=prior?total(prior.days):0,priorActive=prior?active(prior.days):0;
    var missing=complete && priorOrders>0?Math.min(3,7-priorActive):0;
    var eligible=!s.week.claimed && total(s.week.days)>=2 && missing>0;
    return {initialized:true,weekStart:s.week.start,weekActions:total(s.week.days),weekActiveDays:active(s.week.days),
      previousStart:prior?prior.start:null,previousComplete:complete,previousActions:priorOrders,previousActiveDays:priorActive,
      missingDays:missing,claimed:s.week.claimed,coins:eligible?missing*30:0,available:eligible};
  }
  function record(row,today,orderSkill){
    var day=date(today);if(SKILLS.indexOf(orderSkill)<0)fail('不支持的周任务类型');
    var s=read(row);
    if(s===null){var start=monday(day);s={version:1,firstWeek:text(start),lastDay:today,week:blank(start),previous:null};}
    else advance(s,day);
    var index=day-date(s.week.start);
    if(s.week.days[index]>=MAX_DAILY)fail('本日委托记录已达上限');
    s.week.days[index]++;s.lastDay=today;checkState(s);return s;
  }
  function claim(row,today){
    var day=date(today),s=read(row);if(s===null)fail('尚无周补回记录');
    advance(s,day);
    var temporary={};temporary[FIELD]=s;
    var offer=view(temporary,today);
    if(!offer.available)fail('本周尚无可领取的补回奖励');
    s.week.claimed=true;s.lastDay=today;checkState(s);return {state:s,coins:offer.coins};
  }
  return {field:FIELD,record:record,view:view,claim:claim};
})();
