// 账房：单线程、先模拟完整背包与钱包、两槽代际日志、玩家存档提交标记。
// 支持主背包散币 + 装备钱包（含 Curios 槽）+ 主背包钱包联合结算，绝不以标签估价。
var LDShop = (() => {
  var NbtIo = Java.loadClass('net.minecraft.nbt.NbtIo');
  var NbtSize = Java.loadClass('net.minecraft.nbt.NbtAccounter');
  var LevelResource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
  var Skills = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
  var Compound = Java.loadClass('net.minecraft.nbt.CompoundTag');
  var WalletItem = Java.loadClass('io.github.lightman314.lightmanscurrency.common.items.WalletItem');
  var WalletHandler = Java.loadClass('io.github.lightman314.lightmanscurrency.common.attachments.WalletHandler');
  var WalletMenuBase = Java.loadClass('io.github.lightman314.lightmanscurrency.common.menus.wallet.WalletMenuBase');
  var cfg = JsonIO.read('kubejs/config/liandong_economy.json');
  var cats = Object.keys(JSON.parse(String(JsonIO.readString('kubejs/config/liandong_economy.json'))).skill_names);
  var coins = ['copper','iron','gold','emerald','diamond','netherite'].map(n=>'lightmanscurrency:coin_'+n);
  var customKinds = {}; // 供未来新玩法扩展 registerKind(kind, handler)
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
      x.active.definition.rewards && x.active.definition.rewards.length===2 &&
      ((Number(x.active.definition.revision||1)<3 && x.active.rewardIndex===undefined) || (Number.isInteger(x.active.rewardIndex) && x.active.rewardIndex>=0 && x.active.rewardIndex<2));
  }
  // 只计算项目状态及物料清单；库存预演、提交和恢复沿用 transact。
  function projectChange(previous, kind, key, today, newToken) {
    var project=copy(previous || {version:1, active:null, completed:{}, lastStartWeek:null}), removed=[], added=[];
    if (project.version !== 1 || !project.completed) throw Error('项目存档版本不兼容，请联系管理员');
    if (kind==='project_start') {
      var startParts=String(key).split('|'), projectId=startParts[0], startDay=today, definition=projectCfg[projectId];
      if (project.active) throw Error('请先完成当前项目再选择');
      if (project.lastStartDay && String(project.lastStartDay)>=startDay) throw Error('今天已开始过项目，明天可再次选择');
      if (!definition || definition.version!==1) throw Error('项目不可用');
      // 新项目先选成果，再快照对应的三段账单；旧快照不读当前配置。
      var chosen=null, frozen=copy(definition);
      if (Number(definition.revision||0)>=3) {
        chosen=startParts.length===2 && (startParts[1]==='0' || startParts[1]==='1') ? Number(startParts[1]) : null;
        if (chosen===null || !frozen.rewards[chosen] || !frozen.rewards[chosen].phases) throw Error('请先选择本次筹备成果');
        frozen.phases=copy(frozen.rewards[chosen].phases);
      } else if (startParts.length!==1) throw Error('项目已变化，请重新打开');
      project.active={id:projectId,token:newToken,definition:frozen,done:[[false,false],[false,false],[false,false]]};
      if (chosen!==null) project.active.rewardIndex=chosen;
      if (!projectValid(project)) throw Error('项目定义不兼容');
      project.lastStartDay=startDay;
    } else {
      if (!projectValid(project)) throw Error('项目记录不可用，请联系管理员');
      var parts=String(key).split('|'), active=project.active;
      if (parts.length!==3 || parts[0]!==active.token) throw Error('项目已变化，请重新打开');
      // 旧入口 Number('')/Number(' ') 会当作0；先仅接受单字符0或1，再转数值。
      if (parts[2]!=='0' && parts[2]!=='1') throw Error('项目选项无效');
      var index=Number(parts[2]), phase=projectPhase(active);
      if (!Number.isInteger(index) || index<0 || index>1) throw Error('项目选项无效');
      if (kind==='project_deliver') {
        if (parts[1] !== String(phase)) throw Error('项目阶段已变化，请重新打开');
        if (phase>=3 || active.done[phase][index]) throw Error('该项已交付或项目已完成');
        var material=active.definition.phases[phase].items[index];
        removed.push(copy(material));
        active.done[phase][index]=true;
      } else {
        if (phase!==3 || parts[1]!=='claim') throw Error('请先完成全部阶段');
        // revision 1/2 没有 rewardIndex，继续保留原来的结算时二选一。
        if (active.rewardIndex!==undefined && index!==active.rewardIndex) throw Error('请领取开始时选择的成果');
        var result=active.definition.rewards[index];
        added=copy(result.items);
        project.rewardCounts=project.rewardCounts||{};
        var resultKey=active.id+'|'+Number(active.definition.revision||1)+'|'+index;
        project.rewardCounts[resultKey]=Number(project.rewardCounts[resultKey]||0)+1;
        project.lastCompletion={id:active.id,name:active.definition.name,revision:Number(active.definition.revision||1),reward:result.name,index:index,day:today};
        project.completed[active.id]=Number(project.completed[active.id]||0)+1;
        project.active=null;
      }
    }
    return {project:project,removed:removed,added:added};
  }
  function quota(p) {
    var q={daily_orders:cfg.daily_orders,daily_copper:cfg.daily_copper}, lv=LDLevel.level(p);
    (cfg.quota_tiers||[]).forEach(t=>{if(lv>=t.min_level)q=t;});return q;
  }
  // 周补回记录本人有效委托、首作和原悬赏领奖，不改变旧日限与轮换。
  var WEEKLY_HOLD='xh_weekly_catchup_hold_v1';
  function weeklyHuman(server,p,allowDead) {
    if (!(p instanceof ServerPlayer) || p instanceof FakePlayer || p.isCreative() || p.isSpectator() || (!allowDead && !p.isAlive()) ||
        !server || !server.isSameThread()) return false;
    var ids=new (Java.loadClass('java.util.IdentityHashMap'))();ids.put(p,true);
    var pUuid = typeof p.getUUID === 'function' ? p.getUUID() : p.uuid;
    return ids.containsKey(server.getPlayerList().getPlayer(pUuid));
  }
  // 首作取物瞬间捕获日期与在线本人资格；失败仅让周记录待核，不影响原首作。
  function weeklyStamp(p) {
    try { return weeklyHuman(p.server,p,false) ? day() : 'invalid'; }
    catch(err) { return 'invalid'; }
  }
  // 仅供已核实的旧事务在其 next 副本中记录；失败只冻结周补回，不阻断原行为。
  function trackWeekly(before,next,p,action,actualDate) {
    if(!(p instanceof ServerPlayer) || p instanceof FakePlayer || Object.prototype.hasOwnProperty.call(before,WEEKLY_HOLD))return;
    try {
      var delayed=(action==='craft_discovery' || action==='cuisine_discovery') && actualDate!==undefined;
      if(!weeklyHuman(p.server,p,delayed))throw Error('本人行动资格不可核');
      if(typeof XHWeeklyCatchup==='undefined')throw Error('周补回规则不可用');
      next[XHWeeklyCatchup.field]=XHWeeklyCatchup.record(before,actualDate===undefined?day():actualDate,action);
    } catch(err) {
      next[WEEKLY_HOLD]={version:1};
      console.error('[公会] 周补回记录待核，原行为继续：'+String(err));
    }
  }
  function weeklyView(p) {
    if(!ledger || !ledger.players || !ledger.pending)throw Error('公会账本暂不可用');
    var id=String(p.uuid),row=ledger.players[id];
    if(row===undefined)row={};
    else if(!row || typeof row!=='object' || Array.isArray(row))throw Error('公会记录异常，保留原数据');
    if(Object.prototype.hasOwnProperty.call(row,WEEKLY_HOLD))throw Error('周补回记录待核；原日委托仍可使用');
    if(typeof XHWeeklyCatchup==='undefined')throw Error('周补回规则暂不可用');
    var view=XHWeeklyCatchup.view(row,day());
    view.pending=!!ledger.pending[id];return view;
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
    if(!check||check.generation!==gen||JSON.stringify(check.data)!==payload)throw Error('账房暂歇，请联系管理员查看');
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
  function formatCoins(copper) {
    if (typeof XHCore !== 'undefined' && XHCore.text && XHCore.text.formatCoins) {
      return XHCore.text.formatCoins(copper);
    }
    var raw = Math.floor(Number(copper) || 0);
    var neg = raw < 0;
    var v = Math.abs(raw);
    if (v === 0) return '0 铜';
    var parts = [];
    if (v >= 100000) { var n = Math.floor(v / 100000); parts.push(n + ' 下界币'); v -= n * 100000; }
    if (v >= 10000) { var d = Math.floor(v / 10000); parts.push(d + ' 钻'); v -= d * 10000; }
    if (v >= 100) { var g = Math.floor(v / 100); parts.push(g + ' 金'); v -= g * 100; }
    if (v > 0 || !parts.length) parts.push(v + ' 铜');
    return (neg ? '-' : '') + parts.join(' ');
  }
  function isWalletStack(s) {
    if (!s || s.isEmpty()) return false;
    try { return s.getItem() instanceof WalletItem; } catch (err) { return false; }
  }
  function readEquippedWallet(p) {
    if (!p) return null;
    try {
      var wh = WalletHandler.get(p);
      if (!wh) return null;
      var w = wh.getWallet();
      return isWalletStack(w) ? w.copy() : null;
    } catch (err) { return null; }
  }
  function writeEquippedWallet(p, walletStack) {
    if (!p || !walletStack) return;
    try {
      var wh = WalletHandler.get(p);
      if (wh) {
        wh.setWallet(walletStack.copy());
        try { WalletMenuBase.OnWalletUpdated(p); } catch (e2) {}
      }
    } catch (err) {
      throw Error('同步装备钱包失败：' + String(err));
    }
  }
  function attachWalletMeta(arr, equippedWallet) {
    Object.defineProperty(arr, '_equippedWallet', {
      value: equippedWallet || null, writable: true, enumerable: false, configurable: true
    });
    Object.defineProperty(arr, '_equippedWalletChanged', {
      value: false, writable: true, enumerable: false, configurable: true
    });
    return arr;
  }
  function snapshot(p) {
    var a=[];
    for(var i=0;i<36;i++) a.push(p.getInventory().getItem(i).copy());
    return attachWalletMeta(a, readEquippedWallet(p));
  }
  function apply(p,a,forceWallet) {
    for(var i=0;i<36;i++)p.getInventory().setItem(i,a[i].copy());
    p.getInventory().setChanged();
    if((a._equippedWalletChanged || forceWallet) && a._equippedWallet) {
      writeEquippedWallet(p, a._equippedWallet);
    } else {
      try { WalletMenuBase.OnWalletUpdated(p); } catch (err) {}
    }
  }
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
  function looseBalance(a) {
    var v=0;
    for(var idx=0;idx<a.length;idx++){
      var s=a[idx];
      if(!s || s.isEmpty()) continue;
      for(var i=0;i<coins.length;i++){
        if(plain(s,coins[i])){v+=s.getCount()*Math.pow(10,i);break;}
      }
    }
    return v;
  }
  function walletCopper(walletStack) {
    if (!isWalletStack(walletStack)) return 0;
    try {
      var wrapper = WalletItem.getDataWrapper(walletStack);
      if (!wrapper || !wrapper.valid()) return 0;
      var cont = wrapper.getContents();
      var size = cont.getContainerSize();
      var total = 0;
      for (var slot = 0; slot < size; slot++) {
        var st = cont.getItem(slot);
        if (!st || st.isEmpty()) continue;
        for (var i = 0; i < coins.length; i++) {
          if (plain(st, coins[i])) { total += st.getCount() * Math.pow(10, i); break; }
        }
      }
      return total;
    } catch (err) { return 0; }
  }
  // 将目标铜数按最大面额整币写回钱包副本，保留钱包中非硬币项；返回因格数不足未能装入的余铜
  function setWalletCopper(walletStack, targetCopper) {
    var v = Math.max(0, Math.floor(Number(targetCopper) || 0));
    var wrapper = WalletItem.getDataWrapper(walletStack);
    if (!wrapper || !wrapper.valid()) return v;
    var cont = wrapper.getContents();
    var size = cont.getContainerSize();
    // 1. 清空原有合法硬币槽，保留非硬币项
    for (var slot = 0; slot < size; slot++) {
      var st = cont.getItem(slot);
      if (!st || st.isEmpty()) continue;
      for (var c = 0; c < coins.length; c++) {
        if (plain(st, coins[c])) { cont.setItem(slot, Stack.EMPTY); break; }
      }
    }
    // 2. 从大面额到小面额尽量填入空槽
    var rem = v;
    for (var i = coins.length - 1; i >= 0 && rem > 0; i--) {
      var unit = Math.pow(10, i);
      var count = Math.floor(rem / unit);
      if (count <= 0) continue;
      var maxStack = Item.of(coins[i]).getMaxStackSize();
      for (var slot2 = 0; slot2 < size && count > 0; slot2++) {
        if (cont.getItem(slot2).isEmpty()) {
          var put = Math.min(count, maxStack);
          cont.setItem(slot2, Item.of(coins[i], put));
          count -= put;
          rem -= put * unit;
        }
      }
    }
    wrapper.setContents(cont, null);
    return rem;
  }
  function collectWallets(a) {
    var list = [];
    if (a._equippedWallet && isWalletStack(a._equippedWallet)) {
      list.push({ kind: 'equipped', stack: a._equippedWallet, copper: walletCopper(a._equippedWallet) });
    }
    for (var i = 0; i < a.length; i++) {
      if (isWalletStack(a[i])) {
        list.push({ kind: 'bag', index: i, stack: a[i], copper: walletCopper(a[i]) });
      }
    }
    return list;
  }
  function rewriteLooseCoins(a, targetCopper) {
    var v = Math.max(0, Math.floor(Number(targetCopper) || 0));
    for (var idx = 0; idx < a.length; idx++) {
      var s = a[idx];
      if (!s || s.isEmpty()) continue;
      for (var c = 0; c < coins.length; c++) {
        if (plain(s, coins[c])) { s.setCount(0); break; }
      }
    }
    for (var i = coins.length - 1; i >= 0; i--) {
      var unit = Math.pow(10, i);
      var n = Math.floor(v / unit);
      if (n > 0) add(a, coins[i], n);
      v -= n * unit;
    }
  }
  function walletBalance(p) {
    var total = 0;
    var eq = readEquippedWallet(p);
    if (eq) total += walletCopper(eq);
    if (p && p.getInventory) {
      for (var i = 0; i < 36; i++) {
        var st = p.getInventory().getItem(i);
        if (isWalletStack(st)) total += walletCopper(st);
      }
    }
    return total;
  }
  function bagBalance(p) {
    if (!p || !p.getInventory) return 0;
    var a = [];
    for (var i = 0; i < 36; i++) a.push(p.getInventory().getItem(i));
    return looseBalance(a);
  }
  function totalBalance(p) {
    return bagBalance(p) + walletBalance(p);
  }
  // 兼容两种入参：传 Player 返回「钱包+主背包总额」；传 snapshot 数组返回「数组散币+数组内钱包+附着装备钱包总额」
  function balance(target) {
    if (!target) return 0;
    if (!Array.isArray(target)) {
      if (target.getInventory) return totalBalance(target);
      return 0;
    }
    var v = looseBalance(target);
    var wallets = collectWallets(target);
    for (var i = 0; i < wallets.length; i++) v += wallets[i].copper;
    return v;
  }
  // 钱包 + 主背包联合结算（优先扣散币、不足自动扣钱包；收款/找零优先入钱包，放不下自动入主背包）
  function money(a, delta) {
    var d = Math.floor(Number(delta) || 0);
    if (d === 0) return;
    var loose = looseBalance(a);
    var wallets = collectWallets(a);
    var walletSum = 0;
    for (var i = 0; i < wallets.length; i++) walletSum += wallets[i].copper;
    var total = loose + walletSum;
    if (total + d < 0) {
      throw Error('余额不足：还差 ' + formatCoins(-(total + d)) + '（已合并计算钱包与主背包）');
    }
    if (d > 0) {
      // 发奖/收款/找零：优先合并入装备钱包 -> 主背包钱包 -> 主背包散币
      var remAdd = d;
      for (var wIdx = 0; wIdx < wallets.length && remAdd > 0; wIdx++) {
        var w = wallets[wIdx];
        var overflow = setWalletCopper(w.stack, w.copper + remAdd);
        if (overflow < w.copper + remAdd) {
          if (w.kind === 'equipped') a._equippedWalletChanged = true;
          remAdd = overflow;
        }
      }
      if (remAdd > 0) {
        rewriteLooseCoins(a, loose + remAdd);
      }
      return;
    }
    // d < 0 扣款：先用主背包散币，不够再依次从装备钱包、主背包钱包无缝扣减
    var need = -d;
    if (loose >= need) {
      rewriteLooseCoins(a, loose - need);
      return;
    }
    var remNeed = need - loose;
    var looseAfter = 0;
    for (var k = 0; k < wallets.length && remNeed > 0; k++) {
      var wk = wallets[k];
      if (wk.copper <= 0) continue;
      var take = Math.min(wk.copper, remNeed);
      var leftInWallet = wk.copper - take;
      var spill = setWalletCopper(wk.stack, leftInWallet);
      if (wk.kind === 'equipped') a._equippedWalletChanged = true;
      remNeed -= take;
      looseAfter += spill;
    }
    rewriteLooseCoins(a, looseAfter);
  }
  // 供外部模块（如独立服务/工坊/未来新系统）直接执行原子扣/发款（含钱包联算与回滚保护）
  function pay(p, delta) {
    var a = snapshot(p);
    money(a, delta);
    apply(p, a);
    if (typeof XHCore !== 'undefined') {
      XHCore.events.emit('trade.completed', { player: p, kind: 'direct_pay', key: '', delta: delta });
    }
    return totalBalance(p);
  }
  // 面向未来扩展：允许新玩法注册自定义金融级事务类型（自动继承两槽账本 + 钱包联算 + 回滚）
  function registerKind(kind, handler) {
    if (!kind || typeof handler !== 'function') throw Error('注册交易类型需要有效名称与处理函数');
    customKinds[String(kind)] = handler;
  }
  function flushSkills(server,p) {
    server.overworld().getDataStorage().save();
    // NeoForge21.1.264 的 SavedData/玩家存档使用异步IO；必须等待真实写入完成。
    Java.loadClass('net.neoforged.neoforge.common.IOUtilities').waitUntilIOWorkerComplete();
    var expected=new Compound();Skills.exportPlayerData(p,expected);
    var saved=NbtIo.readCompressed(String(server.getWorldPath(LevelResource.ROOT))+'/data/puffish_skills.dat',NbtSize.unlimitedHeap());
    if(!saved.getCompound('data').getCompound('players').getCompound(String(p.uuid)).equals(expected))throw Error('技艺记录暂时无法保存，请联系管理员查看');
  }
  function hasPending(p) { return !!(ledger && ledger.pending[String(p.uuid)]); }
  // 独立的锁定收据槽；未注册为技能类别，无经验/点数/节点，不出现在技能页。
  // 0.19.2 PlayerData读写保留未配置的category；每人只保留一个，随XP同文件落盘。
  var receiptPrefix = 'liandong:reward_receipt_v1_';
  function rewardReceipt(tag) {
    var categories = tag.getCompound('categories'), found = '';
    categories.getAllKeys().forEach(k => {
      k = String(k);
      if (k.indexOf(receiptPrefix) !== 0) return;
      var data = categories.getCompound(k);
      if (found || data.getBoolean('unlocked') || data.getInt('experience') !== 0 || data.getInt('level') !== 0 ||
          !data.getCompound('points').isEmpty() || !data.getList('unlocked_skills', 8).isEmpty())
        throw Error('技艺奖励暂时无法结算，请联系管理员查看');
      found = k.slice(receiptPrefix.length);
      if (!/^[a-f0-9-]{36}$/.test(found)) throw Error('技艺奖励暂时无法结算，请联系管理员查看');
    });
    return found;
  }
  function skillReward(p, cat, amount) {
    if (!amount) return null;
    if (LDSkills.CATS.indexOf(cat) < 0 || !Number.isInteger(amount) || amount < 0) throw Error('技能奖励定义无效');
    var current = new Compound(); Skills.exportPlayerData(p, current);
    return {cat:cat, amount:amount, previousReceipt:rewardReceipt(current)};
  }
  function awardSkillReward(p, pending) {
    var r = pending.skillReward;
    if (!r) return;
    if (LDSkills.CATS.indexOf(r.cat) < 0 || !Number.isInteger(r.amount) || r.amount <= 0 ||
        typeof r.previousReceipt !== 'string' || !/^[a-f0-9-]{36}$/.test(pending.tx)) throw Error('技能奖励日志无效');
    var current = new Compound(); Skills.exportPlayerData(p, current);
    var receipt = rewardReceipt(current);
    if (receipt === pending.tx) return;
    if (receipt !== r.previousReceipt) throw Error('技艺奖励暂时无法结算，请联系管理员查看');
    // 同一同步调用中写XP与收据；无落盘/延迟回调间隙。恢复只前向追加一次。
    try {
      LDSkills.experience(r.cat).addTotal(p, r.amount);
      var marked = new Compound(); Skills.exportPlayerData(p, marked);
      var categories = marked.getCompound('categories');
      if (receipt) categories.remove(receiptPrefix + receipt);
      categories.put(receiptPrefix + pending.tx, new Compound());
      marked.put('categories', categories);
      Skills.importPlayerData(p, marked);
      var check = new Compound(); Skills.exportPlayerData(p, check);
      if (rewardReceipt(check) !== pending.tx) throw Error('技艺奖励暂时无法结算，请联系管理员查看');
    } catch (err) {
      // 仅回滚本同步调用；current是刚导出的当前态，绝不使用pending历史快照。
      Skills.importPlayerData(p, current);
      throw err;
    }
  }
  function clearPending(id) {
    var pending = ledger.pending[id]; delete ledger.pending[id];
    try { persist(); } catch (err) { ledger.pending[id] = pending; throw err; }
  }
  function completeReward(p, pending) {
    awardSkillReward(p, pending);
    flushSkills(p.server, p);
    clearPending(String(p.uuid));
  }
  function reservedMaintenanceKind(kind) {
    return kind === 'xh_civilization_maintenance_v1' || kind === 'xh_civilization_recovery_v1';
  }
  // 仅辨认预留包的严格字段，不据此清理 pending 或判定提交。
  function maintenancePendingShape(pending, playerId) {
    try {
      if (!pending || typeof pending !== 'object' || Array.isArray(pending) ||
          Object.keys(pending).sort().join(',') !== 'kind,player,snapshot,tx,version' || pending.version !== 1 ||
          !reservedMaintenanceKind(pending.kind) || pending.player !== playerId ||
          typeof pending.tx !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(pending.tx) ||
          typeof pending.snapshot !== 'string' || pending.snapshot.length > 4096 ||
          typeof XHCivilizationMaintenanceRules === 'undefined') return false;
      var v = JSON.parse(pending.snapshot);
      return !!v && typeof v === 'object' && !Array.isArray(v) && Object.keys(v).sort().join(',') === 'player,record,tx,version' &&
        v.version === 1 && v.player === playerId && v.tx === pending.tx &&
        XHCivilizationMaintenanceRules.validRecord(v.record);
    } catch (err) { return false; }
  }
  // 只读、仅36格：用原生 ItemStack 编码得到实际物品/组件证据；绝不应用预演副本。
  function maintenanceInventoryTag(server, stacks) {
    if (!stacks || stacks.length !== 36) throw Error('维护库存范围不可核');
    var List = Java.loadClass('net.minecraft.nbt.ListTag'), items = new List(), root = new Compound();
    stacks.forEach((stack, slot) => {
      if (!stack.isEmpty()) {
        var tag = stack.save(server.registryAccess());
        if (!(tag instanceof Compound)) throw Error('维护物品组件不可编码');
        tag.putByte('Slot', slot); items.add(tag);
      }
    });
    root.put('Inventory', items);
    return String(Java.loadClass('cn.xinhuo.compat.OfflineStageData').maintenanceMainInventoryFingerprint(root));
  }
  function maintenancePreview(p, invoice) {
    if (!(p instanceof ServerPlayer) || p instanceof FakePlayer || p.isCreative() || p.isSpectator()) throw Error('维护身份不可核');
    var original = snapshot(p), trial = original.map(stack => stack.copy());
    invoice.items.forEach(row => remove(trial,row.id,row.count));
    money(trial,-invoice.coins); // 任一错误只丢弃试算副本。
    return {fresh:true,slots:trial,inventory:{before:maintenanceInventoryTag(p.server,original),after:maintenanceInventoryTag(p.server,trial)}};
  }
  // 只读落盘证据；无法匹配即 false，调用方始终保留 pending。
  function maintenanceSavedEvidence(p, pending) {
    try {
      var server=p.server, id=String(p.uuid), identity=new (Java.loadClass('java.util.IdentityHashMap'))();
      identity.put(p,true);
      if (id !== pending.actor || !identity.containsKey(server.getPlayerList().getPlayer(p.getGameProfile().getId()))) return false;
      var saved=NbtIo.readCompressed(String(server.getWorldPath(LevelResource.PLAYER_DATA_DIR)) + '/' + id + '.dat', NbtSize.create(67108864));
      if (!saved.hasUUID('UUID') || String(saved.getUUID('UUID')) !== id || !saved.contains('KubeJSPersistentData',10)) return false;
      var data=saved.getCompound('KubeJSPersistentData');
      if (String(data.getString('liandong_shop_tx')) !== pending.tx || !data.contains('xh_civilization_maintenance_v1',8) || !data.contains('ld_civilization',10)) return false;
      var raw=String(data.getString('xh_civilization_maintenance_v1')); if (raw.length > 4096) return false;
      var value=JSON.parse(raw), civ=data.getCompound('ld_civilization');
      if (!value || Object.keys(value).sort().join(',') !== 'player,record,tx,version' || value.version !== 1 ||
          value.player !== id || value.tx !== pending.tx || !XHCivilizationMaintenanceRules.sameRecord(value.record,pending.after.record) ||
          !civ.contains('stage',3) || !civ.contains('verified_max',3) ||
          Number(civ.getInt('stage')) !== pending.after.stage || Number(civ.getInt('verified_max')) !== pending.after.historical) return false;
      if (String(Java.loadClass('cn.xinhuo.compat.OfflineStageData').maintenanceMainInventoryFingerprint(saved)) !== pending.inventory.after) return false;
      return identity.containsKey(server.getPlayerList().getPlayer(p.getGameProfile().getId())) &&
        !!ledger && JSON.stringify(ledger.pending[id]) === JSON.stringify(pending);
    } catch (err) { return false; }
  }
  function knownV2Kind(kind) {
    if (typeof kind !== 'string') return false;
    if (customKinds[kind]) return true;
    return ['sell','bounty','weekly_claim','buy','sysbuy','islebuy','project_start','project_deliver','project_claim',
      'coop_start','coop_join','coop_deliver','coop_leave','coop_claim','promotion','service','service_refund','syssell',
      'craft_discovery','cuisine_discovery','enchant_study','alchemy_study','hunting_study','runecrafting_study','dungeon_study'].indexOf(kind) >= 0;
  }
  function validV2Minimum(pending) {
    return !!pending.before && typeof pending.before === 'object' && !Array.isArray(pending.before) &&
      typeof pending.tx === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(pending.tx);
  }
  function recover(p) {
    if(!ledger)load(p.server);
    var id=String(p.uuid),pending=ledger.pending[id];if(!pending)return;
    // 预留维护日志尚无恢复协议：保留原记录和玩家资产，禁止按旧奖励事务清理。
    if (reservedMaintenanceKind(pending.kind)) {
      if (pending.protocol === 'xh_civilization_transaction_v1' && typeof XHMaintenanceTransaction !== 'undefined') {
        var review = XHMaintenanceTransaction.productionRecovery(pending,id,row => maintenanceSavedEvidence(p,row));
        throw Error(review === 'HOLD_MATCHED' ? '维护存盘证据相符，但恢复未开放；保留原日志待核' : '维护存盘证据未能确认；保留原日志待核');
      }
      var shape = maintenancePendingShape(pending, id);
      throw Error(shape ? '文明维护事务字段符合预留格式但仍待核，保留原日志' : '文明维护事务字段不明，保留原日志待核');
    }
    // 只处理明确已核的 v2 类型；其他记录保留，不猜其提交或回退语义。
    if (pending.version === 2 && !knownV2Kind(pending.kind))
      throw Error('未知v2事务类型，保留原日志待核');
    if (pending.version === 2 && !validV2Minimum(pending))
      throw Error('v2事务基础字段异常，保留原日志待核');
    var committed=String(p.getPersistentData().getString('liandong_shop_tx'))===pending.tx;
    if (pending.version !== 2 && !committed && pending.beforeSkills) {
      // 旧日志没有技能同存收据：无法区分奖励与后来合法经验，禁止覆盖或猜测补发。
      if (!pending.review) {
        var current = new Compound(); Skills.exportPlayerData(p, current);
        pending.review = {reason:'legacy_skill_snapshot_ambiguous', currentSkills:String(current),
          currentData:String(p.getPersistentData()), observedTx:String(p.getPersistentData().getString('liandong_shop_tx'))};
        try { persist(); } catch (err) { delete pending.review; throw err; }
      }
      console.error('[公会] 旧奖励事务需核对，已保留原日志及当前证据 '+pending.tx);
      p.tell('§e历史奖励记录待核对；当前经验保留，升级铜币暂缓结算。');
      return;
    }
    // 未知新版不可按旧协议清理。
    if (pending.version && pending.version !== 2) throw Error('未知奖励事务版本，保留日志待核');
    if (committed) {
      completeReward(p, pending);
    } else {
      if (pending.version === 2 && pending.skillReward) {
        var current = new Compound(); Skills.exportPlayerData(p, current);
        if (rewardReceipt(current) === pending.tx) throw Error('技能奖励已存在但玩家提交标记缺失，保留日志待核');
      }
      var hadMarket=!!ledger.market, marketBefore=copy(ledger.market||{day:'',s:{}}), playerBefore=ledger.players[id];
      try {
        // v2在玩家提交前绝不发事务XP，恢复不导入历史技能数据。
        ledger.players[id]=pending.before;undoMarket(pending);
        clearPending(id);
      } catch(err) {
        ledger.players[id]=playerBefore;ledger.pending[id]=pending;
        if(hadMarket)ledger.market=marketBefore;else delete ledger.market;
        throw err;
      }
    }
    console.info('[公会] 恢复事务 '+pending.tx);
  }
  // 仅供未来维护事务显式调用；实际交易尚未开放，旧调用不触碰此字段。
  function maintenanceSnapshot(text, p) {
    if (typeof text !== 'string' || text.length > 4096 || typeof XHCivilizationMaintenanceRules === 'undefined') throw Error('维护快照不可核');
    var v; try { v = JSON.parse(text); } catch (err) { throw Error('维护快照格式无效'); }
    if (!v || typeof v !== 'object' || Array.isArray(v) || Object.keys(v).sort().join(',') !== 'player,record,tx,version' ||
        v.version !== 1 || typeof v.player !== 'string' || v.player !== String(p.uuid) ||
        !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v.player) ||
        typeof v.tx !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(v.tx) ||
        v.tx !== String(p.getPersistentData().getString('liandong_shop_tx')) ||
        !XHCivilizationMaintenanceRules.validRecord(v.record)) throw Error('维护快照结构或身份不可核');
    if (String(p.getPersistentData().getString('xh_civilization_maintenance_v1')) !== text) throw Error('维护内存快照不一致');
    return text;
  }
  function savePlayer(server, p, saveAdapter, expectedMaintenance) {
    var maintenance = expectedMaintenance === undefined ? null : maintenanceSnapshot(expectedMaintenance, p);
    if (saveAdapter) saveAdapter(p); else server.getPlayerList().saveAll();
    Java.loadClass('net.neoforged.neoforge.common.IOUtilities').waitUntilIOWorkerComplete();
    var saved = NbtIo.readCompressed(String(server.getWorldPath(LevelResource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat', NbtSize.unlimitedHeap());
    var tx = String(p.getPersistentData().getString('liandong_shop_tx'));
    // WithPersistentData 将 JS getPersistentData 映射到 KubeJS 独立存档。
    var data = saved.getCompound('KubeJSPersistentData');
    if (!tx || String(data.getString('liandong_shop_tx')) !== tx ||
        String(data.getString('liandong_service_receipt')) !== String(p.getPersistentData().getString('liandong_service_receipt')))
      throw Error('玩家存档未确认；已锁定交易，请重连恢复');
    if (maintenance !== null) {
      if (String(data.getString('xh_civilization_maintenance_v1')) !== maintenance)
        throw Error('维护字段存档未确认；保留原事务待核');
      maintenanceSnapshot(maintenance, p); // 保存回调后重新核内存、身份和事务标记。
    }
    return saved;
  }
  function transact(server,p,kind,key,date,saveAdapter) {
    // 收费与恢复均未开放；拒绝预留类型，不创建账本、库存或玩家记录。
    if (reservedMaintenanceKind(kind)) {
      // 生产适配器只返回不可用；不取玩家、库存或测试策略。
      if (typeof XHMaintenanceTransaction !== 'undefined') return XHMaintenanceTransaction.production();
      throw Error('文明维护及恢复交易尚未开放');
    }
    if(!ledger)load(server);
    var id=String(p.uuid);if(ledger.pending[id])throw Error('有待恢复事务，请重新连接后再交易');
    if(kind==='weekly_claim' && Object.prototype.hasOwnProperty.call(ledger.players,id) &&
       (!ledger.players[id] || typeof ledger.players[id]!=='object' || Array.isArray(ledger.players[id])))throw Error('公会记录异常，保留原数据');
    var before=copy(ledger.players[id]||{day:'',earned:0,orders:0,used:{},trained:{}});
    var hadMarket=!!ledger.market, marketBefore=copy(ledger.market||{day:'',s:{}});
    var next=copy(before), actualToday=day(), today=kind==='weekly_claim'?actualToday:(date||actualToday);
    // 时钟回拨不重复刷新；时间仅允许单调前进，睡觉/游戏时间不能刷新。
    if(today>next.day){next.day=today;next.earned=0;next.orders=0;next.used={};next.trained={};}
    var a=snapshot(p), original=snapshot(p);var cat=null, reward=null, o=null, g=null, got=0, service=null, promotion=null, cooperative=null, weeklyCredit=0, customResult=null;
    if(kind==='sell') {
      o=cfg.orders[key];if(!o)throw Error('未知订单');
      if(todayOrders(p,today).indexOf(key)<0)throw Error('这单今天没有');
      if(next.orders>=quota(p).daily_orders||next.earned+o.pay>quota(p).daily_copper||(next.used[key]||0)>=1)throw Error('今日委托额度已用完，明日可再来，也可自由发展其他玩法');
      remove(a,o.item,o.count);money(a,o.pay);
      next.orders++;next.earned+=o.pay;next.used[key]=(next.used[key]||0)+1;
      trackWeekly(before,next,p,o.skill,today===actualToday?actualToday:'invalid');
      cat=category(o.skill);
      if(!next.trained[o.skill]){reward='practice';next.trained[o.skill]=true;}
    } else if(kind==='weekly_claim') {
      if(key!=='catchup' || !weeklyHuman(server,p))throw Error('请由本人领取周补回');
      if(date && String(date)!==actualToday)throw Error('周补回日期不可指定');
      if(Object.prototype.hasOwnProperty.call(before,WEEKLY_HOLD))throw Error('周补回记录待核；原日委托仍可使用');
      if(typeof XHWeeklyCatchup==='undefined')throw Error('周补回规则暂不可用');
      var weekly=XHWeeklyCatchup.claim(before,actualToday);
      if(!weekly || !Number.isInteger(weekly.coins) || [30,60,90].indexOf(weekly.coins)<0)throw Error('周补回金额不可核');
      weeklyCredit=weekly.coins;money(a,weeklyCredit);next[XHWeeklyCatchup.field]=weekly.state;
    } else if(kind==='bounty') {
      var w=bountyWeek(today);
      if(!bounties(today).some(b=>b.id===key)||bountyState(p,key,today)!=='可领取')throw Error('本周悬赏尚未完成或已领取');
      if(next.bounty&&next.bounty.week>w)throw Error('服务器时间回拨，暂不能领取');
      if(!next.bounty||next.bounty.week!==w)next.bounty={week:w,used:{}};
      next.bounty.used[key]=true;
      g=levelCfg.bounty.reward;add(a,g.item,g.count);
      trackWeekly(before,next,p,'bounty',today===actualToday?actualToday:'invalid');
    } else if(kind==='buy') {
      g=cfg.goods[key];if(!g)throw Error('未知商品');money(a,-g.cost);add(a,g.item,g.count);
    } else if(kind==='sysbuy') {
      g=cfg.system.buy[key];if(!g)throw Error('未知商品');money(a,-g.cost);add(a,g.item,g.count);
    } else if(kind==='islebuy') {
      var ik=String(key).split('/');
      if(ik[0]==='nw_project') {
        g=cfg.project_shop && cfg.project_shop.goods && cfg.project_shop.goods[ik[1]];
      } else {
        var isle=cfg.island&&cfg.island[ik[0]];
        g=isle&&isle.goods[ik[1]];
      }
      if(!g)throw Error('没有这件货');
      if(typeof LDHub==='undefined'||!LDHub.isHub(p))throw Error('只有在主城的岛上才能找师傅买');
      money(a,-g.cost);add(a,g.item,g.count);
    } else if(kind==='project_start' || kind==='project_deliver' || kind==='project_claim') {
      if (!(p instanceof ServerPlayer) || p instanceof FakePlayer || p.isCreative() || p.isSpectator()) throw Error('请以生存旅人的身份参与薪传项目');
      if (kind==='project_start' && LDLevel.stage(p)<9) throw Error('达到薪传阶后可以开始项目');
      var change=projectChange(next.legacy_project,kind,key,day(),kind==='project_start' ? String(Java.loadClass('java.util.UUID').randomUUID()) : null);
      change.removed.forEach(row=>remove(a,row.id,Number(row.count)));
      change.added.forEach(row=>add(a,row.id,Number(row.count)));
      next.legacy_project=change.project;
    } else if(['coop_start','coop_join','coop_deliver','coop_leave','coop_claim'].indexOf(kind)>=0) {
      if (!(p instanceof ServerPlayer) || p instanceof FakePlayer || p.isCreative() || p.isSpectator()) throw Error('请以生存旅人的身份参与协作工程');
      cooperative=XHCooperative.change(ledger,XHCooperative.actor(p),kind,key,String(Java.loadClass('java.util.UUID').randomUUID()));
      cooperative.removed.forEach(row=>remove(a,row.id,row.count));
      cooperative.added.forEach(row=>add(a,row.id,row.count));
      next.cooperative_project=cooperative.state;
    } else if(kind==='promotion') {
      promotion=XHPromotion.validate(p,key);
      promotion.items.forEach(row=>remove(a,row.id,row.count));
      money(a,-promotion.coins);
      if (promotion.starterGift) {
        for (var giftIndex = 0; giftIndex < 2; giftIndex++)
          add(a, Math.random() < 0.5 ? 'kubejs:enhancement_attack_1' : 'kubejs:enhancement_defense_1', 1);
        money(a,50);
      }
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
    } else if(customKinds[kind]) {
      customResult = customKinds[kind]({
        server: server, player: p, kind: kind, key: key, today: today,
        before: before, next: next, snapshot: a,
        remove: function (id, n) { remove(a, id, n); },
        add: function (id, n) { add(a, id, n); },
        money: function (d) { money(a, d); },
        formatCoins: formatCoins
      });
    } else throw Error('未知交易');
    var oldData=p.getPersistentData().copy();
    var tx=String(Java.loadClass('java.util.UUID').randomUUID());
    var gained=reward==='practice'?LDSkills.orderXpAmount(p,o.skill):0, applied=false;
    var xpReward=skillReward(p, o && o.skill, gained);
    try {
      ledger.players[id]=next;ledger.pending[id]={version:2,tx:tx,before:before,skillReward:xpReward,kind:kind,key:key};
      if(cooperative) {ledger.pending[id].cooperativeRun=cooperative.run;ledger.pending[id].cooperativeEvidence=cooperative.evidence;}
      if(kind==='syssell') {
        var m=market(today);m.s[key]=(m.s[key]||0)+1;
        ledger.pending[id].marketSale={key:key,day:m.day};
      }
      persist();
      applied=true;apply(p,a);
      if(kind==='sell')LDLevel.award(p,commissionId(o),today+key);
      if(kind==='promotion')XHPromotion.paid(p,promotion,tx);
      if(kind==='service')LDServices.paid(p, service);
      if(kind==='service_refund')LDServices.refunded(p, service);
      if(customResult && typeof customResult.onCommit === 'function') customResult.onCommit(p, tx);
      p.getPersistentData().putString('liandong_shop_tx',tx);
    } catch(e) {
      if(applied){
        apply(p,original,!!a._equippedWalletChanged);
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
    // 先确认库存提交，再用技能同存收据结算经验；pending期间不结算技能铜币。
    flushSkills(server,p);
    savePlayer(server, p, saveAdapter);
    completeReward(p, ledger.pending[id]);
    if (promotion) {
      try { XHPromotion.celebrate(p, promotion); }
      catch (feedback) { console.warn('[薪火] 晋升庆贺未能播放：' + feedback); }
    }
    var delta = customResult ? Number(customResult.delta || 0) :
      promotion ? -promotion.coins + (promotion.starterGift ? 50 : 0) : service ? (kind === 'service' ? -service.cost : service.cost) :
      kind === 'syssell' ? got : kind === 'weekly_claim' ? weeklyCredit : kind === 'sell' ? o.pay : kind === 'bounty' || kind.indexOf('project_') === 0 || kind.indexOf('coop_') === 0 ? 0 : -g.cost;
    console.info('[ldtel] trade '+String(p.getGameProfile().getName())+' '+kind+' '+key+' '+delta);
    if (typeof XHCore !== 'undefined') {
      XHCore.events.emit('trade.completed', { player: p, kind: kind, key: key, delta: delta });
    }
    if(customResult && customResult.message)return String(customResult.message);
    if(kind==='promotion')return '已晋升文明'+levelCfg.stage_names[promotion.target]+'，可使用本阶设备和装备。';
    if(kind==='service')return '行程已付款：'+service.name+'，'+formatCoins(service.cost)+'。';
    if(kind==='service_refund')return '行程已退款，返还 '+formatCoins(service.cost)+'。';
    if(kind==='bounty')return '本周悬赏奖励已领取：骸骨印记 ×'+g.count+'。';
    if(kind==='weekly_claim')return '周补回已领取：'+formatCoins(weeklyCredit)+'；不占今日委托额度。';
    if(kind.indexOf('coop_')===0)return '协作记录已提交；共享进度与本人材料权益已更新。';
    if(kind==='project_start')return '项目已开始；按所选成果的三阶段清单交付。';
    if(kind==='project_deliver')return '材料已交付，项目进度已记录。';
    if(kind==='project_claim')return '项目完成，所选成果已领取并记入个人记录。';
    if(kind==='syssell')return '成交，得 '+formatCoins(got)+'。现价 '+formatCoins(price(key,today))+'。';
    if(kind==='sysbuy'||kind==='islebuy')return '购买成功。';
    return '成交'+(gained>0?'，'+cfg.skill_names[o.skill]+'经验 +'+gained:'')+'。今天 '+next.orders+'/'+quota(p).daily_orders+' 单，收入 '+formatCoins(next.earned)+'/'+formatCoins(quota(p).daily_copper)+'。';
  }
  function textMenu(p) {
    p.tell('§6【账房】§r 自动合并结算钱包与主背包货币（100 铜 = 1 金）；北京时间零点换新，每天 '+quota(p).daily_orders+' 张委托、最多 '+formatCoins(quota(p).daily_copper)+'，每张限交一次。');
    todayOrders(p).forEach(k=>{var o=cfg.orders[k];p.tell(Text.of('§a[交货] '+o.name+'：'+o.count+' × '+o.item_name+' → '+formatCoins(o.pay)).clickRunCommand('/guild sell '+k));});
    p.tell(Text.of('§b[周补回] 查看资格或领取').clickRunCommand('/guild weekly'));
    p.tell(Text.of('§b[我的档案]').clickRunCommand('/guild'));
    p.tell('领地扩容走 /lcclaims buy claim（每区块 2 金，最多 64 块）；/lcterminal 可开交易终端。');
  }
  function menu(p) {
    try {
      if (typeof LDGui !== 'undefined' && LDGui && LDGui.open) { LDGui.open(p); return; }
    } catch (err) { console.error('[公会] 图形菜单打开失败，回退聊天菜单：'+err); }
    textMenu(p);
  }
  return {weeklyStamp:weeklyStamp,trackWeekly:trackWeekly,weeklyView:weeklyView,hasPending:hasPending,skillReward:skillReward,completeReward:completeReward,quota:quota,bountyWeek:bountyWeek,bounties:bounties,bountyState:bountyState,bountyLocation:bountyLocation,load:load,recover:recover,transact:transact,projectView:projectView,projectDefinitions:projectDefinitions,projectPhase:projectPhase,projectValid:projectValid,menu:menu,textMenu:textMenu,today:day,todayOrders:todayOrders,category:category,cfg:cfg,cats:cats,snapshot:snapshot,apply:apply,maintenancePreview:maintenancePreview,savePlayer:savePlayer,balance:balance,totalBalance:totalBalance,walletBalance:walletBalance,bagBalance:bagBalance,formatCoins:formatCoins,pay:pay,registerKind:registerKind,money:money,price:price,featured:featured,getLedger:()=>ledger,persist:persist};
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
 root.then(C.literal('weekly').executes(c=>{var p=c.source.getPlayerOrException();try{var v=LDShop.weeklyView(p);p.tell('§e周补回：本周行动 '+v.weekActions+' 项；上周有效行动 '+v.previousActiveDays+' 天；'+(v.claimed?'本周已领取':v.available?'可领取 '+v.coins+' 铜':'当前不可领取')+'。');p.tell('§7有效行动：日常委托、料理/工艺首作、领取首领悬赏；同次批量首作只计1项。');p.tell('§7上周须有有效行动，本周完成2项后补上周未行动日，每日30铜最多90铜；首个记录周不补；记录跨过完整自然周后次周可领，只补紧接上周。');if(v.available&&!v.pending)p.tell(Text.of('§a[领取周补回]').clickRunCommand('/guild weekly_claim'));return 1;}catch(err){p.tell('§c'+String(err.message||err));return 0;}}));
 root.then(C.literal('weekly_claim').executes(c=>{var p=c.source.getPlayerOrException();try{p.tell(LDShop.transact(c.source.server,p,'weekly_claim','catchup'));return 1;}catch(err){p.tell('§c'+String(err.message||err));return 0;}}));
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
