// 账房：单线程、先模拟完整背包、两槽代际日志、玩家存档提交标记。
// 只处理主背包36格实体币；钱包/银行需先从LC取出。绝不以标签估价。
var LDShop = (() => {
  var NbtIo = Java.loadClass('net.minecraft.nbt.NbtIo');
  var NbtSize = Java.loadClass('net.minecraft.nbt.NbtAccounter');
  var LevelResource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  var Skills = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
  var Compound = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var cfg = JsonIO.read('kubejs/config/liandong_economy.json');
  var cats = Object.keys(JSON.parse(String(JsonIO.readString('kubejs/config/liandong_economy.json'))).skill_names);
  var coins = ['copper','iron','gold','emerald','diamond','netherite'].map(n=>'lightmanscurrency:coin_'+n);
  var ledger, file, generation=0;
  function copy(v) { return JSON.parse(JSON.stringify(v)); }
  function day() { return String(Java.loadClass('java.time.LocalDate').now(Java.loadClass('java.time.ZoneId').of('Asia/Shanghai'))); }
  var LocalDate = Java.loadClass('java.time.LocalDate');
  // X1：按上海日期、玩家和等级纯计算，不写账本。可传日期供隔离场景复用。
  function hash(s) {
    var h=0x811c9dc5;
    for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h+=(h<<1)+(h<<4)+(h<<7)+(h<<8)+(h<<24);h|=0;}
    return h>>>0;
  }
  var levelCfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_level.json')));
  var projectCfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_economy.json'))).legacy_projects;
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  function projectView(p) {
    var row = ledger && ledger.players[String(p.uuid)];
    return copy(row && row.legacy_project || {version:1, active:null, completed:{}, lastStartWeek:null});
  }
  function projectDefinitions() { return copy(projectCfg); }
  function projectPhase(active) {
    for (var i=0;i<3;i++) if (!active.done[i][0] || !active.done[i][1]) return i;
    return 3;
  }
  function projectValid(x) {
    return x && x.version===1 && x.active && x.active.definition && x.active.definition.version===1 &&
      x.active.definition.phases && x.active.definition.phases.length===3 && x.active.done && x.active.done.length===3 &&
      x.active.done.every(r=>r && r.length===2) && x.active.definition.phases.every(r=>r.items && r.items.length===2) &&
      x.active.definition.rewards && x.active.definition.rewards.length===2;
  }
  function quota(p) {
    var q={daily_orders:cfg.daily_orders,daily_copper:cfg.daily_copper}, lv=LDLevel.level(p);
    (cfg.quota_tiers||[]).forEach(t=>{if(lv>=t.min_level)q=t;});return q;
  }
  function bountyWeek(date) { return Math.floor((Number(LocalDate.parse(String(date||day())).toEpochDay())+3)/7); }
  function bounties(date) {
    var w=bountyWeek(date), all=levelCfg.bosses.slice(), low=all.filter(b=>b.stage<=1);
    function pick(rows,n) {return rows[((n%rows.length)+rows.length)%rows.length];}
    var first=pick(low,w), rest=all.filter(b=>b.id!==first.id);
    // 新手位逐周轮值，额外两位沿全名单轮值；与玩家无关。
    return [first,pick(rest,w*2),pick(rest,w*2+1)];
  }
  function bountyLocation(id) {return levelCfg.bounty.locations[id]||levelCfg.bounty.locations[id.split(':')[0]];}
  function bountyState(p,id,date) {
    var w=bountyWeek(date), r=ledger&&ledger.players[String(p.uuid)];
    if(r&&r.bounty&&r.bounty.week>=w&&r.bounty.used[id])return '已领取';
    return p.persistentData.getString('ld_bounty_kill_'+id)===String(w)?'可领取':'击败后领取';
  }
  function todayOrders(p,date) {
    var lv=LDLevel.level(p), id=String(p.uuid), d=String(date||day());
    var keys=Object.keys(cfg.orders).filter(k=>(cfg.orders[k].min_level||0)<=lv && (cfg.orders[k].min_stage||0)<=LDLevel.stage(p));
    function ranked(seed) {return (a,b)=>{var diff=hash(seed+a)-hash(seed+b);return diff||a.localeCompare(b);};}
    keys.sort(ranked(id+'/'));
    // 首次晋升前保留生活与建设两个自给入口，其余名额沿原轮值。
    var starter = [];
    if (LDLevel.stage(p) < 1) (cfg.starter_orders || []).forEach(key => {
      var id = String(key);
      if (keys.indexOf(id) >= 0) starter.push(id);
    });
    // 薪传三种供货自选；占用原有订单名额与每日额度，不创建额外收入池。
    if (LDLevel.stage(p) >= 9) (cfg.legacy_orders || []).forEach(key => { if (keys.indexOf(String(key)) >= 0) starter.push(String(key)); });
    keys = keys.filter(k => starter.indexOf(k) < 0);
    var limit=quota(p).daily_orders-starter.length;
    if(keys.length<=limit)return starter.concat(keys);
    // 非固定项今天含轮值项且排除明天轮值项，保证新人相邻两天也有换单。
    var epoch=Number(LocalDate.parse(d).toEpochDay()), at=((epoch%keys.length)+keys.length)%keys.length;
    var anchor=keys[at], tomorrow=keys[(at+1)%keys.length];
    var result=[anchor].concat(keys.filter(k=>k!==anchor&&k!==tomorrow).sort(ranked(d+'/'+id+'/')).slice(0,limit-1));
    var high=keys.filter(k=>cfg.orders[k].min_level>=40);
    if(high.length&&!result.some(k=>cfg.orders[k].min_level>=40))result[result.length-1]=high[at%high.length];
    return starter.concat(result);
  }
  // 五个奖励键沿用技能名，方向在等级配置中映射；垂钓共用农耕奖励，仍按委托键去重。
  function commissionId(o) {return 'liandong:commission_'+(o.skill==='fishing'?'farming':o.skill);}
  function elapsed(from, to) { return from && to > from ? Number(LocalDate.parse(to).toEpochDay()) - Number(LocalDate.parse(from).toEpochDay()) : 0; }
  // 面板和报价只用副本，不因打开菜单刷新、创建或保存账本。
  function marketView(today) {
    var m=copy(ledger && ledger.market || {day:'',s:{}}), date=String(today || day());
    var d=elapsed(m.day,date);
    if(d>0)Object.keys(m.s).forEach(k=>{m.s[k]*=Math.pow(0.5,d);if(m.s[k]<0.01)delete m.s[k];});
    if(date>m.day)m.day=date;
    return m;
  }
  function market(today) { ledger.market=marketView(today);return ledger.market; }
  function featured(today) {
    var keys=Object.keys(cfg.system.sell).sort(), result=[], date=String(today || day());
    if(!keys.length)return result;
    // 按上海日期的天数逐日轮换；日期字符串哈希在29→30等日期会模22碰撞。
    var epoch=Number(LocalDate.parse(date).toEpochDay());
    var start=((epoch%keys.length)+keys.length)%keys.length;
    var offsets=[0,7,13], count=Math.min(cfg.system.featured_count,keys.length);
    for(var i=0;i<count;i++) {
      var at=(start+(i<offsets.length?offsets[i]:i))%keys.length;
      while(result.indexOf(keys[at])>=0)at=(at+1)%keys.length;
      result.push(keys[at]);
    }
    return result;
  }
  function price(key,today) {
    var o=cfg.system.sell[key];if(!o)throw Error('未知收购物品');
    var m=marketView(today), mult=featured(today).indexOf(key)>=0?cfg.system.featured_mult:1;
    return Math.round(o.pay*mult*cfg.system.market_k/(cfg.system.market_k+(m.s[key]||0)));
  }
  // 恢复未提交的卖出时只扣回这一批；其他玩家已成交的卖量与跨日衰减必须保留。
  function undoMarket(pending) {
    if(!pending.marketSale || !ledger.market)return;
    var sale=pending.marketSale, m=ledger.market;
    var amount=Math.pow(0.5,elapsed(sale.day,m.day));
    var left=Math.max(0,(m.s[sale.key]||0)-amount);
    if(left<0.01)delete m.s[sale.key];else m.s[sale.key]=left;
  }
  // 两槽代际日志：写新槽且读回成功后才允许变更库存；部分写入保留上一代。
  function readSlot(n) {
    try {
      var v=JsonIO.read(file+'.'+n+'.json');
      if(!v||v.checksum!==JsonIO.getJsonHashString(v.payload))return null;
      return {generation:v.generation,data:JSON.parse(v.payload)};
    }catch(err){return null;}
  }
  function persist() {
    var gen=generation+1,payload=JSON.stringify(ledger),slot=gen%2;
    JsonIO.write(file+'.'+slot+'.json',{generation:gen,payload:payload,checksum:JsonIO.getJsonHashString(payload)});
    var check=readSlot(slot);
    if(!check||check.generation!==gen||JSON.stringify(check.data)!==payload)throw Error('公会账本写入核验失败');
    generation=gen;
  }
  function load(server) {
    file=String(server.getWorldPath(LevelResource.ROOT))+'/data/liandong_economy';
    var a=readSlot(0),b=readSlot(1),v=!a?b:!b?a:a.generation>b.generation?a:b;
    if(v){ledger=v.data;generation=v.generation;}
    else {
      if(JsonIO.read(file+'.initialized.json'))throw Error('公会账本损坏，已停用交易，请从备份恢复');
      ledger={version:1,players:{},pending:{}};persist();JsonIO.write(file+'.initialized.json',{version:1});
    }
    if(ledger.version!==1)throw Error('公会账本版本不兼容');
    var CoinVal=Java.loadClass('io.github.lightman314.lightmanscurrency.api.money.value.builtin.CoinValue');
    coins.forEach((coin,i)=>{if(CoinVal.fromItemOrValue(Item.of(coin).getItem(),1,0).getCoreValue()!==Math.pow(10,i))throw Error('莱特曼货币币制已改变，请维护价格表后再交易');});
  }
  function category(cat) {
    if (cats.indexOf(cat)<0) throw Error('未知技能系');
    var opt=Skills.getCategory(RL.parse('liandong:'+cat));
    if (!opt.isPresent()) throw Error('技能树未加载');
    return opt.get();
  }
  function snapshot(p) {var a=[];for(var i=0;i<36;i++) a.push(p.getInventory().getItem(i).copy());return a;}
  function apply(p,a) {for(var i=0;i<36;i++)p.getInventory().setItem(i,a[i].copy());p.getInventory().setChanged();}
  function plain(s,id) {return !s.isEmpty() && Stack.isSameItemSameComponents(s,Item.of(id));}
  function remove(a,id,n) {
    var available=0;a.forEach(s=>{if(plain(s,id))available+=s.getCount();});
    if(available<n)throw Error('物品不足：还差 '+(n-available)+' 个（改名、附魔过的不算）');
    for(var i=0;i<36&&n>0;i++)if(plain(a[i],id)){var take=Math.min(n,a[i].getCount());a[i].shrink(take);n-=take;}
  }
  function add(a,id,n) {
    for(var i=0;i<36&&n>0;i++)if(plain(a[i],id)){var take=Math.min(n,a[i].getMaxStackSize()-a[i].getCount());a[i].grow(take);n-=take;}
    for(var i=0;i<36&&n>0;i++)if(a[i].isEmpty()){var take=Math.min(n,Item.of(id).getMaxStackSize());a[i]=Item.of(id,take);n-=take;}
    if(n>0)throw Error('主背包空间不足，请先整理');
  }
  function balance(a) {var v=0;a.forEach(s=>{coins.forEach((id,i)=>{if(plain(s,id))v+=s.getCount()*Math.pow(10,i);});});return v;}
  function money(a,delta) {
    var v=balance(a)+delta;if(v<0)throw Error('实体币不足：还差 '+(-v)+' 铜，钱包/银行里的币要取出放到主背包');
    a.forEach(s=>{coins.forEach(id=>{if(plain(s,id))s.setCount(0);});});
    for(var i=coins.length-1;i>=0;i--){var n=Math.floor(v/Math.pow(10,i));if(n)add(a,coins[i],n);v-=n*Math.pow(10,i);}
  }
  function flushSkills(server,p) {
    server.overworld().getDataStorage().save();
    // NeoForge21.1.264 的 SavedData/玩家存档使用异步IO；必须等待真实写入完成。
    Java.loadClass('net.neoforged.neoforge.common.IOUtilities').waitUntilIOWorkerComplete();
    var expected=new Compound();Skills.exportPlayerData(p,expected);
    var saved=NbtIo.readCompressed(String(server.getWorldPath(LevelResource.ROOT))+'/data/puffish_skills.dat',NbtSize.unlimitedHeap());
    if(!saved.getCompound('data').getCompound('players').getCompound(String(p.uuid)).equals(expected))throw Error('技能存档写入核验失败，交易锁定等待恢复');
  }
  function recover(p) {
    if(!ledger)load(p.server);
    var id=String(p.uuid),pending=ledger.pending[id];if(!pending)return;
    var hadMarket=!!ledger.market, marketBefore=copy(ledger.market||{day:'',s:{}}), playerBefore=ledger.players[id];
    try {
      if(String(p.getPersistentData().getString('liandong_shop_tx'))!==pending.tx){
        // 技能写盘先完成；它失败时不能提前扣卖量，否则重试会重复扣除。
        if(pending.beforeSkills){Skills.importPlayerData(p,Java.loadClass('net.minecraft.nbt.TagParser').parseTag(pending.beforeSkills));flushSkills(p.server,p);}
        ledger.players[id]=pending.before;undoMarket(pending);
      }
      delete ledger.pending[id];persist();
    }catch(err){
      ledger.players[id]=playerBefore;ledger.pending[id]=pending;
      if(hadMarket)ledger.market=marketBefore;else delete ledger.market;
      throw err;
    }
    console.info('[公会] 恢复事务 '+pending.tx);
  }
  function savePlayer(server, p, saveAdapter) {
    if (saveAdapter) saveAdapter(p); else server.getPlayerList().saveAll();
    Java.loadClass('net.neoforged.neoforge.common.IOUtilities').waitUntilIOWorkerComplete();
    var saved = NbtIo.readCompressed(String(server.getWorldPath(LevelResource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat', NbtSize.unlimitedHeap());
    var tx = String(p.getPersistentData().getString('liandong_shop_tx'));
    // WithPersistentData 将 JS getPersistentData 映射到 KubeJS 独立存档。
    var data = saved.getCompound('KubeJSPersistentData');
    if (!tx || String(data.getString('liandong_shop_tx')) !== tx ||
        String(data.getString('liandong_service_receipt')) !== String(p.getPersistentData().getString('liandong_service_receipt')))
      throw Error('玩家存档未确认；已锁定交易，请重连恢复');
    return saved;
  }
  function transact(server,p,kind,key,date,saveAdapter) {
    if(!ledger)load(server);
    var id=String(p.uuid);if(ledger.pending[id])throw Error('有待恢复事务，请重新连接后再交易');
    var before=copy(ledger.players[id]||{day:'',earned:0,orders:0,used:{},trained:{}});
    var hadMarket=!!ledger.market, marketBefore=copy(ledger.market||{day:'',s:{}});
    var next=copy(before), today=date||day();
    // 时钟回拨不重复刷新；时间仅允许单调前进，睡觉/游戏时间不能刷新。
    if(today>next.day){next.day=today;next.earned=0;next.orders=0;next.used={};next.trained={};}
    var a=snapshot(p), original=snapshot(p);var cat=null, reward=null, o=null, g=null, got=0, service=null, promotion=null;
    if(kind==='sell') {
      o=cfg.orders[key];if(!o)throw Error('未知订单');
      if(todayOrders(p,today).indexOf(key)<0)throw Error('这单今天没有');
      if(next.orders>=quota(p).daily_orders||next.earned+o.pay>quota(p).daily_copper||(next.used[key]||0)>=1)throw Error('今日委托额度已用完，明日可再来，也可自由发展其他玩法');
      remove(a,o.item,o.count);money(a,o.pay);
      next.orders++;next.earned+=o.pay;next.used[key]=(next.used[key]||0)+1;
      cat=category(o.skill);
      if(!next.trained[o.skill]){reward='practice';next.trained[o.skill]=true;}
    } else if(kind==='bounty') {
      var w=bountyWeek(today);
      if(!bounties(today).some(b=>b.id===key)||bountyState(p,key,today)!=='可领取')throw Error('本周悬赏尚未完成或已领取');
      if(next.bounty&&next.bounty.week>w)throw Error('服务器时间回拨，暂不能领取');
      if(!next.bounty||next.bounty.week!==w)next.bounty={week:w,used:{}};
      next.bounty.used[key]=true;
      g=levelCfg.bounty.reward;add(a,g.item,g.count);
    } else if(kind==='buy') {
      g=cfg.goods[key];if(!g)throw Error('未知商品');money(a,-g.cost);add(a,g.item,g.count);
    } else if(kind==='sysbuy') {
      g=cfg.system.buy[key];if(!g)throw Error('未知商品');money(a,-g.cost);add(a,g.item,g.count);
    } else if(kind==='islebuy') {
      var ik=String(key).split('/'), isle=cfg.island&&cfg.island[ik[0]];
      g=isle&&isle.goods[ik[1]];if(!g)throw Error('没有这件货');
      if(typeof LDHub==='undefined'||!LDHub.isHub(p))throw Error('只有在主城的岛上才能找师傅买');
      money(a,-g.cost);add(a,g.item,g.count);
    } else if(kind==='project_start' || kind==='project_deliver' || kind==='project_claim') {
      if (!(p instanceof ServerPlayer) || p instanceof FakePlayer || p.isCreative() || p.isSpectator()) throw Error('请用本人生存角色办理薪传项目');
      var project = next.legacy_project || {version:1, active:null, completed:{}, lastStartWeek:null};
      if (project.version !== 1 || !project.completed) throw Error('项目存档版本不兼容，请联系管理员');
      if (kind==='project_start') {
        var startDay=day(), definition=projectCfg[String(key)];
        if (LDLevel.stage(p)<9) throw Error('达到薪传阶后可以开始项目');
        if (project.active) throw Error('请先完成当前项目再选择');
        if (project.lastStartDay && String(project.lastStartDay)>=startDay) throw Error('今天已开始过项目，明天可再次选择');
        if (!definition || definition.version!==1) throw Error('项目不可用');
        project.active={id:String(key),token:String(Java.loadClass('java.util.UUID').randomUUID()),definition:copy(definition),done:[[false,false],[false,false],[false,false]]};
        if (!projectValid(project)) throw Error('项目定义不兼容');
        project.lastStartDay=startDay;
      } else {
        if (!projectValid(project)) throw Error('项目记录不可用，请联系管理员');
        var parts=String(key).split('|'), active=project.active;
        if (parts.length!==3 || parts[0]!==active.token) throw Error('项目已变化，请重新打开');
        var index=Number(parts[2]), phase=projectPhase(active);
        if (!Number.isInteger(index) || index<0 || index>1) throw Error('项目选项无效');
        if (kind==='project_deliver') {
          if (parts[1] !== String(phase)) throw Error('项目阶段已变化，请重新打开');
          if (phase>=3 || active.done[phase][index]) throw Error('该项已交付或项目已完成');
          var material=active.definition.phases[phase].items[index];
          remove(a,material.id,Number(material.count));
          active.done[phase][index]=true;
        } else {
          if (phase!==3 || parts[1]!=='claim') throw Error('请先完成全部阶段');
          active.definition.rewards[index].items.forEach(row=>add(a,row.id,Number(row.count)));
          project.completed[active.id]=Number(project.completed[active.id]||0)+1;
          project.active=null;
        }
      }
      next.legacy_project=project;
    } else if(kind==='promotion') {
      promotion=XHPromotion.validate(p,key);
      promotion.items.forEach(row=>remove(a,row.id,row.count));
      money(a,-promotion.coins);
    } else if(kind==='service') {
      service = LDServices.validate(p, key);
      money(a, -service.cost);
    } else if(kind==='service_refund') {
      service = LDServices.refundable(p, key);
      money(a, service.cost);
    } else if(kind==='syssell') {
      o=cfg.system.sell[key];if(!o)throw Error('未知收购物品');
      got=price(key,today);
      if(got<1)throw Error('最近收得太多了，过两天价钱会回来。');
      remove(a,o.item,o.count);money(a,got);
    } else throw Error('未知交易');
    var oldSkills=new Compound();Skills.exportPlayerData(p,oldSkills);
    var oldData=p.getPersistentData().copy();
    var tx=String(Java.loadClass('java.util.UUID').randomUUID());
    var gained=0, applied=false;
    try {
      ledger.players[id]=next;ledger.pending[id]={tx:tx,before:before,beforeSkills:String(oldSkills),kind:kind,key:key};
      if(kind==='syssell') {
        var m=market(today);m.s[key]=(m.s[key]||0)+1;
        ledger.pending[id].marketSale={key:key,day:m.day};
      }
      persist();
      applied=true;apply(p,a);
      if(reward==='practice')gained=LDSkills.orderXp(p,o.skill);
      if(kind==='sell')LDLevel.award(p,commissionId(o),today+key);
      if(kind==='promotion')XHPromotion.paid(p,promotion,tx);
      if(kind==='service')LDServices.paid(p, service);
      if(kind==='service_refund')LDServices.refunded(p, service);
      p.getPersistentData().putString('liandong_shop_tx',tx);
    } catch(e) {
      if(applied){
        apply(p,original);Skills.importPlayerData(p,oldSkills);
        var data=p.getPersistentData(), keys=[];data.getAllKeys().forEach(k=>keys.push(String(k)));
        keys.forEach(k=>data.remove(k));data.merge(oldData);
      }
      ledger.players[id]=before;
      if(hadMarket)ledger.market=marketBefore;else delete ledger.market;
      // 回滚本身写盘失败仍保留日志，禁止该玩家继续交易，重连按提交标记恢复。
      var pending=ledger.pending[id];delete ledger.pending[id];
      try{persist();}catch(rollbackError){delete pending.marketSale;ledger.pending[id]=pending;throw rollbackError;}
      throw e;
    }
    // 技能与玩家库存分别落盘后才清理日志。崩溃时登录恢复识别是否已提交。
    // Skills保存在独立SavedData；先落盘，再保存库存提交标记。
    // 若库存未提交，重连以日志中的beforeSkills恢复，避免订单经验与技能存档脱节。
    flushSkills(server,p);
    savePlayer(server, p, saveAdapter);
    delete ledger.pending[id];persist();
    var delta = promotion ? -promotion.coins : service ? (kind === 'service' ? -service.cost : service.cost) :
      kind === 'syssell' ? got : kind === 'sell' ? o.pay : kind === 'bounty' || kind.indexOf('project_') === 0 ? 0 : -g.cost;
    console.info('[ldtel] trade '+String(p.getGameProfile().getName())+' '+kind+' '+key+' '+delta);
    if(kind==='promotion')return '已晋升文明'+levelCfg.stage_names[promotion.target]+'，可使用本阶设备和装备。';
    if(kind==='service')return '行程已付款：'+service.name+'，'+service.cost+' 铜。';
    if(kind==='service_refund')return '行程已退款，返还 '+service.cost+' 铜。';
    if(kind==='bounty')return '本周悬赏奖励已领取：骸骨印记 ×'+g.count+'。';
    if(kind==='project_start')return '项目已开始；按阶段交付材料。';
    if(kind==='project_deliver')return '材料已交付，项目进度已记录。';
    if(kind==='project_claim')return '项目完成，所选补给已领取。';
    if(kind==='syssell')return '成交，得 '+got+' 铜。现价 '+price(key,today)+' 铜。';
    if(kind==='sysbuy'||kind==='islebuy')return '购买成功。';
    return '成交'+(gained>0?'，'+cfg.skill_names[o.skill]+'经验 +'+gained:'')+'。今天 '+next.orders+'/'+quota(p).daily_orders+' 单，收入 '+next.earned+'/'+quota(p).daily_copper+' 铜。';
  }
  function textMenu(p) {
    p.tell('§6【账房】§r 账房只认主背包里的钱和货。10 铜 = 1 铁币，10 铁 = 1 金币；北京时间零点换新，每天 '+quota(p).daily_orders+' 张委托、最多 '+quota(p).daily_copper+' 铜，每张限交一次。');
    todayOrders(p).forEach(k=>{var o=cfg.orders[k];p.tell(Text.of('§a[交货] '+o.name+'：'+o.count+' × '+o.item_name+' → '+o.pay+'铜').clickRunCommand('/guild sell '+k));});
    p.tell(Text.of('§b[我的档案]').clickRunCommand('/guild'));
    p.tell('领地扩容走莱特曼原生命令 /lcclaims buy claim：每区块 2 金币，最多 64 块；/lcclaims info 查询。强加载买不到。/lcterminal 开交易终端，能建店、拍卖。');
  }
  function menu(p) {
    try {
      if (typeof LDGui !== 'undefined' && LDGui && LDGui.open) { LDGui.open(p); return; }
    } catch (err) { console.error('[公会] 图形菜单打开失败，回退聊天菜单：'+err); }
    textMenu(p);
  }
  return {quota:quota,bountyWeek:bountyWeek,bounties:bounties,bountyState:bountyState,bountyLocation:bountyLocation,load:load,recover:recover,transact:transact,projectView:projectView,projectDefinitions:projectDefinitions,projectPhase:projectPhase,projectValid:projectValid,menu:menu,textMenu:textMenu,today:day,todayOrders:todayOrders,category:category,cfg:cfg,cats:cats,snapshot:snapshot,apply:apply,savePlayer:savePlayer,balance:balance,money:money,price:price,featured:featured,getLedger:()=>ledger,persist:persist};
})();
ServerEvents.loaded(e=>{LDShop.load(e.server);console.info('[公会] 账本已加载；订单与六系技能接口就绪');});
PlayerEvents.loggedIn(e=>{LDShop.recover(e.player);});
ServerEvents.commandRegistry(e=>{
 var C=e.commands;
 var root=C.literal('guild').executes(c=>{LDShop.menu(c.source.getPlayerOrException());return 1;});
 ['sell','buy'].forEach(kind=>{
   var branch=C.literal(kind);var keys=kind==='sell'?Object.keys(LDShop.cfg.orders):Object.keys(LDShop.cfg.goods);
   keys.forEach(key=>branch.then(C.literal(key).executes(c=>{
     var p=c.source.getPlayerOrException();
     try{p.tell(LDShop.transact(c.source.server,p,kind,key));return 1;}catch(err){p.tell('§c'+String(err.message||err));return 0;}
   })));root.then(branch);
 });
 root.then(C.literal('skills').executes(c=>{LDGui.open(c.source.getPlayerOrException(),'profile');return 1;}));
 e.register(root);
 e.register(C.literal('menu').executes(c=>{LDShop.menu(c.source.getPlayerOrException());return 1;}));
});

EntityEvents.death(e=>{
  var p=e.source?e.source.player:null;
  if(!p||!p.isPlayer())return;
  var id=String(e.entity.type);
  if(!LDShop.bounties().some(b=>b.id===id))return;
  p.persistentData.putString('ld_bounty_kill_'+id,String(LDShop.bountyWeek()));
  p.tell('§6本周悬赏已完成，到讨伐官的首领录领取奖励。');
});
