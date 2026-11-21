// 四类石/三项互斥专精：攻防沿原附魔，魔只接 Iron 法强共享预算；通用石仅作替代。
// 连续写槽不是断电原子事务；本文件不保存玩家档案。魔法效果需配套 Java 更新。
var LDQuench = (() => {
  var cfg = JsonIO.read('kubejs/config/liandong_quench.json');
  var CombatRules = Java.loadClass('cn.xinhuo.compat.CombatRules');
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
  var ResourceKey = Java.loadClass('net.minecraft.resources.ResourceKey');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var EH = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
  var Mutable = Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
  var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
  var Ticker = Java.loadClass('com.google.common.base.Ticker').systemTicker();
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var ServerMenus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
  var weapons = Ingredient.of(cfg.weapon_tag), armors = Ingredient.of(cfg.armor_tag);
  var quotes = Object.create(null), faults = Object.create(null);
  var PEAK_KEY = 'liandong' + ':quench_peak';
  var TARGET_KEY = 'liandong' + ':quench_pity_target_v1';
  var FAIL_KEY = 'liandong' + ':quench_pity_failures_v1';
  var BRANCH_KEY = 'liandong' + ':enhancement_branch_v1';
  var MAGIC_KEY = 'liandong' + ':enhancement_level_v1';
  var TTL_NS = 30000000000;
  function integer(n, min, max) { return typeof n === 'number' && isFinite(n) && Math.floor(n) === n && n >= min && n <= max; }
  function holder(server, id) {
    return server.registryAccess().registryOrThrow(Registries.ENCHANTMENT)
      .getHolderOrThrow(ResourceKey.create(Registries.ENCHANTMENT, RL.parse(id)));
  }
  function enchantOf(stack) {
    if (weapons.test(stack)) return cfg.enchant.weapon;
    if (armors.test(stack)) return cfg.enchant.armor;
    return null;
  }
  function nativeLevel(server, stack) {
    var id = enchantOf(stack);
    return id ? Number(stack.getEnchantments().getLevel(holder(server, id))) : -1;
  }
  function branch(server,stack,wanted) {
    var id=enchantOf(stack);if(!id) return null;
    var tag=stack.getCustomData(), own=null;
    if(tag.contains(BRANCH_KEY)) {
      if(!tag.contains(BRANCH_KEY,8)) throw Error('强化专精格式未知，未改装备');
      own=String(tag.getString(BRANCH_KEY));
      if(['attack','defense','magic'].indexOf(own)<0) throw Error('强化专精未知，未改装备');
    }
    var natural=id===cfg.enchant.weapon?'attack':'defense';
    if(own==='magic') {
      if(natural!=='attack'||!tag.contains(MAGIC_KEY,3)||!integer(Number(tag.getInt(MAGIC_KEY)),0,10))
        throw Error('魔法专精状态无效，未改装备');
      if(stack.getEnchantments().getLevel(holder(server,cfg.enchant.weapon))>0||stack.getEnchantments().getLevel(holder(server,cfg.enchant.armor))>0)
        throw Error('魔法专精与旧攻防效果冲突，原样保留，不叠加');
    } else if(tag.contains(MAGIC_KEY)) throw Error('装备含未识别魔法等级，原样保留');
    if(own && own!=='magic' && own!==natural) throw Error('专精与装备类型不符');
    // 已有旧等级自动识别原专精，不把投资转换为另一条收益通道。
    if(!own && nativeLevel(server,stack)>0) own=natural;
    if(own && wanted && wanted!=='universal' && wanted!==own) throw Error('本物品已有专精，不能换类洗保底；通用石可替代');
    var result=own||(wanted==='magic'?'magic':natural);
    if(wanted && wanted!=='universal' && wanted!==result) throw Error('强化石类型不适用于本装备');
    if(result==='magic' && natural!=='attack') throw Error('魔法专精仅支持主手武器，与攻击专精互斥');
    if(result==='magic' && (stack.getEnchantments().getLevel(holder(server,cfg.enchant.weapon))>0 || stack.getEnchantments().getLevel(holder(server,cfg.enchant.armor))>0))
      throw Error('旧攻防淬炼投资保留，不能覆盖为魔法专精');
    return result;
  }
  function level(server, stack) {
    var kind=branch(server,stack,null);if(!kind)return -1;
    return kind==='magic'?Number(stack.getCustomData().getInt(MAGIC_KEY)):nativeLevel(server,stack);
  }
  function materialKind(mat) {
    var id=String(mat.id), m=/^kubejs:enhancement_(attack|defense|magic|universal)_(10|[1-9])$/.exec(id);
    return m?m[1]:null;
  }
  function materialId(kind,target) { return 'kubejs:enhancement_'+kind+'_'+target; }
  function setLevel(server, stack, lv) {
    var m = new Mutable(stack.getEnchantments());
    m.set(holder(server, enchantOf(stack)), lv);
    EH.setEnchantments(stack, m.toImmutable());
  }
  function peakOf(stack) {
    var tag = stack.getCustomData();
    if (!tag.contains(PEAK_KEY)) return -1;
    if (!tag.contains(PEAK_KEY, 3)) throw Error('旧淬炼峰值格式未知，保留装备并拒绝改写');
    var n = Number(tag.getInt(PEAK_KEY));
    if (!integer(n,0,10)) throw Error('旧淬炼峰值越界，保留装备并拒绝改写');
    return n;
  }
  function isNewPeak(server, stack, target) { return target > Math.max(peakOf(stack), level(server,stack)); }
  function shouldBroadcast(server, stack, target) { return target >= cfg.broadcast_from && isNewPeak(server,stack,target); }
  function recordPeak(stack, target) {
    var tag = stack.getCustomData();
    tag.putInt(PEAK_KEY, Math.max(peakOf(stack), target));
    stack.setCustomData(tag);
  }
  function pity(stack, lv) {
    var tag = stack.getCustomData(), a = tag.contains(TARGET_KEY), b = tag.contains(FAIL_KEY);
    if (!a && !b) return 0; // 旧装仅在一次主动确认后写入保底；不批量迁移。
    if (!a || !b || !tag.contains(TARGET_KEY,3) || !tag.contains(FAIL_KEY,3)) throw Error('保底组件格式未知，未改装备');
    var target = Number(tag.getInt(TARGET_KEY)), failures = Number(tag.getInt(FAIL_KEY));
    if (!integer(target,1,11) || !integer(failures,0,9)) throw Error('保底组件越界，未清除旧数据');
    var oldCap = target === 11 ? 1 : Number(cfg.steps[target-1].guarantee_attempts);
    if (!integer(oldCap,1,10) || failures >= oldCap) throw Error('旧目标保底记录无效，未清除旧数据');
    // 铁砧/磨除若保留 custom_data 却改变附魔等级，旧目标失败不折算到新目标。
    // 不在读取时改数据；预览披露，只有本人确认的强化才写当前目标，旧峰值保留。
    return target === lv + 1 ? failures : 0;
  }
  function state(server, gear, wanted) {
    var kind=branch(server,gear,wanted), lv = level(server,gear);
    if(kind==='magic') {
      var consumer=Java.loadClass('cn.xinhuo.compat.IronCombatAccess');
      if(typeof consumer.enhancementVersion!=='function' || Number(consumer.enhancementVersion())!==1)
        throw Error('魔法淬火模块暂未就绪，未消耗钱料');
    }
    if (lv < 0) return null;
    if (gear.getCount() !== 1 || !integer(lv,0,10)) throw Error('请只持一件等级有效的装备');
    if (gear.getEnchantments().getLevel(holder(server,cfg.enchant.weapon)) > 0 &&
        gear.getEnchantments().getLevel(holder(server,cfg.enchant.armor)) > 0)
      throw Error('装备含两类旧淬炼，原样保留，不能自动转换');
    peakOf(gear);
    if (lv === 10) return {level:lv,kind:kind};
    var step=cfg.steps[lv], cap=Number(step.guarantee_attempts), fails=pity(gear,lv);
    if (cfg.max_level !== 10 || !integer(cap,1,10) || fails >= cap ||
        typeof step.chance !== 'number' || !isFinite(step.chance) || step.chance <= 0 || step.chance > 1 ||
        !integer(step.fee,0,1000000000) || typeof step.material !== 'string') throw Error('强化规则或保底无效');
    return {level:lv, kind:kind, failures:fails, cap:cap, step:step, guaranteed:fails+1>=cap};
  }
  function preview(p) {
    var s=state(p.server,p.getMainHandItem(),materialKind(p.getOffHandItem()));
    if (!s || s.level >= cfg.max_level) return null;
    var limit=Number(CombatRules.quenchLimit(p));
    if (!integer(limit,0,10) || s.level>=limit) return null;
    var chance=s.guaranteed?1:s.step.chance;
    var labels={attack:'攻击',defense:'防御',magic:'魔法（仅铁魔法主手法强）'};
    var material=materialId(materialKind(p.getOffHandItem())==='universal'?'universal':s.kind,s.level+1);
    var text=Text.gold(labels[s.kind]+'专精，本次冲 +'+(s.level+1)+'：').append(Item.of(material).getHoverName())
      .append(Text.gold(' ×1、手续费 '+s.step.fee+' 铜；成功率 '+Math.round(chance*100)+'%；已失败 '+s.failures+
      ' 次，最迟再 '+(s.cap-s.failures)+' 次必成。失败只耗本次钱料，不降级、不损耐久。'));
    var tag=p.getMainHandItem().getCustomData();
    if(tag.contains(TARGET_KEY,3) && Number(tag.getInt(TARGET_KEY))!==s.level+1)
      text.append(Text.gold(' 旧保底属于 +'+Number(tag.getInt(TARGET_KEY))+'，不转计本级；确认后记录本级保底，历史峰值保留。'));
    return {text:text, state:s, limit:limit, material:material};
  }
  function announce(p, first) {
    var v=preview(p); if (!v) return false;
    p.tell(v.text);
    p.tell(Text.gray('每次均须重新预览：保持背包与双手不变，30 秒内再次蹲右键确认。尚未扣钱料。'));
    return true;
  }
  function requireReady(p) {
    var id=String(p.uuid), server=p.getServer();
    if (!server || !server.isSameThread() || !p.isAlive() || p instanceof FakePlayer ||
        p.isCreative() || p.isSpectator()) throw Error('仅在线生存玩家可强化');
    var pUuid = typeof p.getUUID === 'function' ? p.getUUID() : p.uuid;
    var online=server.getPlayerList().getPlayer(pUuid);
    if (!online || !online.equals(p)) throw Error('玩家连接已变化，请重新预览');
    if (!ServerMenus.isInventoryMenuIdle(p))
      throw Error('请关闭容器并放下鼠标物品');
    if (faults[id]) throw Error('炉台暂歇，请联系管理员查看后再试');
    if (LDShop.hasPending(p)) throw Error('尚有公会交易待核，未进行强化');
    if(typeof LDGui==='undefined' || typeof LDGui.inventoryReady!=='function' || !LDGui.inventoryReady(p))
      throw Error('炉台暂歇，请联系管理员查看后再试');
    // 只检查恢复表，不读取、挪动或删除其中的物品。
    var keys=p.server.restoreInventories().keySet().toArray();
    for (var i=0;i<keys.length;i++) if (String(keys[i])===id) throw Error('菜单库存尚待恢复，未进行强化');
  }
  function snapshot(p) {
    var a=[];for(var i=0;i<36;i++) a.push(p.getInventory().getItem(i).copy());
    a.push(p.getOffHandItem().copy());return a;
  }
  function copies(a) { return a.map(s=>s.copy()); }
  function same(p,q) {
    if (!q.player.equals(p) || Number(p.getInventory().selected)!==q.selected || Number(CombatRules.quenchLimit(p))!==q.limit ||
        q.config!==JSON.stringify(cfg) || q.money!==LDShop.money) return false;
    var now=Number(Ticker.read()); if(now-q.created<0 || now-q.created>TTL_NS) return false;
    var a=snapshot(p); for(var i=0;i<37;i++) if(!Stack.matches(a[i],q.before[i])) return false;
    return true;
  }
  function materialOK(mat,id) { return !mat.isEmpty() && Stack.isSameItemSameComponents(mat,Item.of(id)); }
  // 只修改调用方持有的副本。不调用 LDShop.apply、保存、发物或账本提交。
  function prepare(p,q,s,roll) {
    var a=copies(q.before), gear=a[q.selected], mat=a[36];
    var material=materialId(materialKind(mat)==='universal'?'universal':s.kind,s.level+1);
    if(!materialOK(mat,material)) throw Error('副手需要未改名、无额外组件的本级淬炼料');
    var main=a.slice(0,36); LDShop.money(main,-s.step.fee); // 任意找零失败，丢弃整个副本。
    for(var i=0;i<36;i++) a[i]=main[i];
    if(!Stack.matches(a[q.selected],gear)) throw Error('找零触及装备槽，未进行强化');
    if(typeof roll!=='number'||!isFinite(roll)||roll<0||roll>=1) throw Error('随机结果无效');
    var up=s.guaranteed||roll<s.step.chance, next=s.level+(up?1:0);
    var fresh=up&&shouldBroadcast(p.server,gear,next);
    mat.shrink(1);
    if(up && s.kind!=='magic') setLevel(p.server,gear,next);
    recordPeak(gear,Math.max(s.level,next));
    var tag=gear.getCustomData();tag.putString(BRANCH_KEY,s.kind);
    if(s.kind==='magic') tag.putInt(MAGIC_KEY,next);
    tag.putInt(TARGET_KEY,next+1);tag.putInt(FAIL_KEY,up?0:s.failures+1);gear.setCustomData(tag);
    a[q.selected]=gear;a[36]=mat;
    return {after:a,result:up?'up':'keep',level:next,fresh:fresh,fee:s.step.fee};
  }
  function commit(p,q,after) {
    requireReady(p);
    if(!same(p,q)) throw Error('预览已失效；本次未扣钱料，请重新预览');
    var before=copies(q.before), proposed=copies(after), inv=p.getInventory();
    // 所用槽操作与既有提交桥相同；没有依赖尚未装入 JAR 的新类。
    // 主线程连续写槽，如遇异常则自动尝试回滚至前态。
    try {
      for(var i=0;i<37;i++) inv.setItem(i===36?40:i,proposed[i]);
      inv.setChanged();
    } catch(err) {
      faults[String(p.uuid)]=true;
      try {
        for(var j=0;j<37;j++) inv.setItem(j===36?40:j,before[j]);
        inv.setChanged();
      } catch(restore) { throw Error('强化写入及恢复均异常，请保留现场联系维护；不自动重试：'+String(restore)); }
      throw Error('强化写入异常，已尝试恢复前态；本会话停用重试，请维护核验：'+String(err));
    }
  }
  function interact(p) {
    var id=String(p.uuid), q=quotes[id]; delete quotes[id]; // 确认机会先失效，失败不得重用。
    requireReady(p);
    var v=preview(p);
    if(!v) { p.tell(Text.gray('主手不是可继续淬炼的装备，或已达到本阶上限；旧等级保留。'));return; }
    if(!materialOK(p.getOffHandItem(),v.material)) throw Error('副手材料不匹配；未扣钱料');
    if(!q || !same(p,q)) {
      q={player:p,selected:Number(p.getInventory().selected),before:snapshot(p),limit:v.limit,
         config:JSON.stringify(cfg),money:LDShop.money,created:Number(Ticker.read())};
      if(!integer(q.selected,0,8)) throw Error('选中槽无效');
      // 即便首次预览也验证可找零；随机结果只在确认时产生。
      var rehearsal=copies(q.before).slice(0,36);LDShop.money(rehearsal,-v.state.step.fee);
      announce(p,true);quotes[id]=q;return;
    }
    var out=prepare(p,q,v.state,Math.random());
    commit(p,q,out.after);
    // 反馈不属于提交。发送失败不能宣称未扣款，更不能自动退钱/重试。
    try {
      p.tell((out.result==='up'?Text.gold('强化成功 +'+out.level):Text.gray('本次未成功，等级及耐久不变，保底已累计'))
        .append(Text.darkGray('；消耗材料 1 与 '+out.fee+' 铜。下次需重新预览。')));
      if(out.fresh) p.server.tell(Text.gold(String(p.getGameProfile().getName())+' 把 ').append(p.getMainHandItem().getHoverName())
        .append(Text.gold(' 淬到了 +'+out.level)));
    } catch(feedback) {console.error('[淬炼] 库存已提交，仅反馈失败：'+feedback);}
  }
  // -------------------- W2 淬火炉台 GUI 引擎（连点锻打 + 钱包联算 + 背包自动寻石） --------------------
  function guiCandidates(p) {
    var out = [];
    if (!p || !p.getInventory) return out;
    var inv = p.getInventory();
    var selected = Number(inv.selected);
    // 先放当前主手，再放主背包其余 35 格中所有可淬火装备
    var order = [];
    if (selected >= 0 && selected < 36) order.push(selected);
    for (var i = 0; i < 36; i++) {
      if (i !== selected) order.push(i);
    }
    for (var j = 0; j < order.length; j++) {
      var slot = order[j];
      var st = inv.getItem(slot);
      if (!st || st.isEmpty()) continue;
      if (!enchantOf(st) || st.getCount() !== 1) continue;
      try {
        var info = state(p.server, st, null);
        if (info) {
          out.push({ slot: slot, stack: st.copy(), level: info.level, kind: info.kind, isMainHand: slot === selected });
        }
      } catch (err) {}
    }
    return out;
  }

  function countPlainInInv(inv, itemId) {
    var total = 0;
    for (var i = 0; i < 36; i++) {
      var s = inv.getItem(i);
      if (materialOK(s, itemId)) total += Number(s.getCount());
    }
    var off = inv.player ? inv.player.getOffHandItem() : null;
    if (off && materialOK(off, itemId)) total += Number(off.getCount());
    return total;
  }

  function guiInspect(p, gearSlot, stoneMode) {
    var inv = p.getInventory();
    var slot = Number(gearSlot);
    if (!integer(slot, 0, 35)) slot = Number(inv.selected);
    var gear = inv.getItem(slot);
    if (!gear || gear.isEmpty() || !enchantOf(gear)) {
      var cands = guiCandidates(p);
      if (!cands.length) return { empty: true, candidates: [] };
      slot = cands[0].slot;
      gear = inv.getItem(slot);
    }
    var limit = Number(CombatRules.quenchLimit(p));
    var natural = enchantOf(gear) === cfg.enchant.weapon ? 'attack' : 'defense';
    var wanted = stoneMode === 'magic' ? 'magic' : (stoneMode === 'universal' ? 'universal' : null);
    var s;
    try {
      s = state(p.server, gear, wanted);
    } catch (err) {
      s = state(p.server, gear, null);
      wanted = null;
    }
    if (!s) return { empty: true, candidates: guiCandidates(p) };
    var nextLv = s.level + 1;
    var lockedByStage = !integer(limit, 0, 10) || s.level >= limit;
    var maxed = s.level >= cfg.max_level;
    var specStoneId = !maxed ? materialId(s.kind, nextLv) : null;
    var univStoneId = !maxed ? materialId('universal', nextLv) : null;
    var specCount = specStoneId ? countPlainInInv(inv, specStoneId) : 0;
    var univCount = univStoneId ? countPlainInInv(inv, univStoneId) : 0;
    var useUniversal = stoneMode === 'universal' || (specCount <= 0 && univCount > 0);
    var chosenStoneId = useUniversal ? univStoneId : specStoneId;
    var chosenCount = useUniversal ? univCount : specCount;
    var bal = LDShop.totalBalance ? LDShop.totalBalance(p) : LDShop.balance(LDShop.snapshot(p));
    var canSwitchMagic = (natural === 'attack' && s.level === 0 && !gear.getCustomData().contains(BRANCH_KEY));
    return {
      empty: false,
      slot: slot,
      gear: gear.copy(),
      level: s.level,
      nextLevel: nextLv,
      kind: s.kind,
      natural: natural,
      canSwitchMagic: canSwitchMagic,
      limit: limit,
      maxed: maxed,
      lockedByStage: lockedByStage,
      fee: !maxed && s.step ? s.step.fee : 0,
      chance: !maxed && s.step ? (s.guaranteed ? 1 : s.step.chance) : 0,
      guaranteed: !!s.guaranteed,
      failures: s.failures || 0,
      cap: s.cap || 1,
      specStoneId: specStoneId,
      specCount: specCount,
      univStoneId: univStoneId,
      univCount: univCount,
      useUniversal: useUniversal,
      chosenStoneId: chosenStoneId,
      chosenCount: chosenCount,
      balance: bal,
      ready: !maxed && !lockedByStage && chosenCount >= 1 && bal >= (s.step ? s.step.fee : 0),
      candidates: guiCandidates(p)
    };
  }

  // 在淬火炉台 GUI 内执行一次原子锻打（自动兼容主背包/副手淬火石与钱包联算，永不掉级不碎装）
  function guiForge(p, gearSlot, stoneMode, tablePos) {
    var id = String(p.uuid), server = p.getServer();
    if (!server || !server.isSameThread() || !p.isAlive() || p instanceof FakePlayer || p.isCreative() || p.isSpectator())
      throw Error('仅在线生存玩家可淬火');
    if (faults[id]) throw Error('本次会话曾发生写入异常，请重新登录后再试');
    if (LDShop.hasPending(p)) throw Error('尚有待恢复交易，请重连后再试');
    var slot = Number(gearSlot);
    if (!integer(slot, 0, 35)) throw Error('请先选定要淬火的装备');

    var snap = LDShop.snapshot(p);
    var original = LDShop.snapshot(p);
    var offOrig = p.getOffHandItem().copy();
    var offWork = offOrig.copy();
    var gear = snap[slot];
    if (!gear || gear.isEmpty() || !enchantOf(gear)) throw Error('该格不是可淬火装备');
    var wanted = stoneMode === 'magic' ? 'magic' : (stoneMode === 'universal' ? 'universal' : null);
    var s = state(server, gear, wanted);
    if (!s) throw Error('该装备无法淬火');
    if (s.level >= cfg.max_level) throw Error('这件装备已达满级 +10');
    var limit = Number(CombatRules.quenchLimit(p));
    if (!integer(limit, 0, 10) || s.level >= limit) throw Error('当前阶位淬火上限为 +' + Math.max(0, limit) + '，晋升新阶可解锁更高档');

    var specId = materialId(s.kind, s.level + 1);
    var univId = materialId('universal', s.level + 1);
    var tryOrder = stoneMode === 'universal' ? [univId, specId] : [specId, univId];
    var consumedFrom = null;
    for (var t = 0; t < tryOrder.length && !consumedFrom; t++) {
      var targetMat = tryOrder[t];
      // 优先从主背包寻石，其次副手
      for (var i = 0; i < 36; i++) {
        if (i === slot) continue;
        if (materialOK(snap[i], targetMat)) {
          snap[i].shrink(1);
          consumedFrom = { where: 'bag', index: i, id: targetMat };
          break;
        }
      }
      if (!consumedFrom && materialOK(offWork, targetMat)) {
        offWork.shrink(1);
        consumedFrom = { where: 'offhand', id: targetMat };
      }
    }
    if (!consumedFrom) throw Error('缺少本档所需淬火石（需专精石或通用石 ×1）');

    // 联合结算钱包 + 主背包扣费
    LDShop.money(snap, -s.step.fee);
    if (!Stack.matches(snap[slot], gear)) throw Error('找零触及装备格，本次未扣钱料，请整理一格空位');

    var roll = Math.random();
    var up = s.guaranteed || roll < s.step.chance;
    var next = s.level + (up ? 1 : 0);
    var fresh = up && shouldBroadcast(server, gear, next);
    if (up && s.kind !== 'magic') setLevel(server, gear, next);
    recordPeak(gear, Math.max(s.level, next));
    var tag = gear.getCustomData();
    tag.putString(BRANCH_KEY, s.kind);
    if (s.kind === 'magic') tag.putInt(MAGIC_KEY, next);
    tag.putInt(TARGET_KEY, next + 1);
    tag.putInt(FAIL_KEY, up ? 0 : s.failures + 1);
    gear.setCustomData(tag);
    snap[slot] = gear;

    var offChanged = consumedFrom.where === 'offhand';
    try {
      LDShop.apply(p, snap);
      if (offChanged) {
        p.getInventory().setItem(40, offWork.copy());
        p.getInventory().setChanged();
      }
    } catch (err) {
      faults[id] = true;
      try {
        LDShop.apply(p, original, !!snap._equippedWalletChanged);
        if (offChanged) {
          p.getInventory().setItem(40, offOrig.copy());
          p.getInventory().setChanged();
        }
      } catch (restoreErr) {
        throw Error('淬火写入异常且恢复失败：' + String(restoreErr));
      }
      throw Error('淬火写入异常，已还原前态：' + String(err));
    }

    // 声光景反馈 + HUD 实时刷新
    try {
      var fxPos = tablePos || { x: p.x, y: p.y + 1.1, z: p.z };
      if (typeof XHFx !== 'undefined') {
        if (up) {
          XHFx.play(p, 'quench_success', {
            level: next, pos: fxPos, itemComponent: gear.getHoverName(), broadcast: fresh
          });
        } else {
          XHFx.play(p, 'quench_fail', {
            pos: fxPos, pity: s.failures + 1, pityMax: s.cap
          });
        }
      }
      if (typeof XHCore !== 'undefined') {
        XHCore.events.emit('quench.result', { player: p, success: up, level: next, fee: s.step.fee, kind: s.kind });
        XHCore.events.emit('hud.invalidate', { player: p, force: false });
      }
    } catch (feedbackErr) {
      console.error('[淬火] 反馈异常：' + feedbackErr);
    }

    return {
      success: up,
      level: next,
      fee: s.step.fee,
      failures: up ? 0 : s.failures + 1,
      cap: s.cap,
      fresh: fresh
    };
  }

  PlayerEvents.loggedOut(function(e){delete quotes[String(e.player.uuid)];});
  return {preview:preview,announce:announce,level:level,peak:peakOf,isNewPeak:isNewPeak,
    shouldBroadcast:shouldBroadcast,pity:pity,branch:branch,materialId:materialId,interact:interact,
    guiCandidates:guiCandidates,guiInspect:guiInspect,guiForge:guiForge,cfg:cfg};
})();

BlockEvents.rightClicked('minecraft:smithing_table', e => {
  if(String(e.hand)!=='MAIN_HAND'||!e.player.isShiftKeyDown()) return;
  try {
    if (typeof LDGui !== 'undefined' && LDGui && LDGui.open) {
      var pos = e.block && e.block.pos ? { x: Number(e.block.pos.x) + 0.5, y: Number(e.block.pos.y) + 1.05, z: Number(e.block.pos.z) + 0.5 } : null;
      LDGui.open(e.player, 'quench', { tablePos: pos });
    } else {
      LDQuench.interact(e.player);
    }
  }
  catch(err) {console.error('[淬火] '+err); e.player.tell(Text.red(String(err && err.message?err.message:err)));}
  e.cancel(); // EventExit 必须在 try/catch 外。
});

// F29：数据附魔没有“同级不合升”的开关。仅在两个淬炼等级相等时，
// 让原生铁砧算完修理、改名和普通附魔，再把淬炼限回输入最大值。
// NativeEvents 随 server_scripts 重载清理；重入标记只包住同步原生计算。
(() => {
  var busy = false;
  var EH = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
  var Mutable = Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
  var Menu = Java.loadClass('net.minecraft.world.inventory.AnvilMenu');
  var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
  NativeEvents.onEvent(Priority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.AnvilUpdateEvent'), e => {
    if (busy || !e.getPlayer() || e.getPlayer().level.isClientSide()) return;
    var left = EH.getEnchantmentsForCrafting(e.getLeft());
    var right = EH.getEnchantmentsForCrafting(e.getRight());
    var caps = [], same = false;
    left.entrySet().forEach(entry => {
      var h = entry.getKey(), id = String(h.getKey().location());
      if (id !== 'liandong:quench_weapon' && id !== 'liandong:quench_armor') return;
      var a = entry.getIntValue(), b = right.getLevel(h);
      caps.push({holder: h, max: Math.max(a, b)});
      if (a > 0 && a === b) same = true;
    });
    if (!same) return;
    var out = e.getOutput(), cost = e.getCost(), material = e.getMaterialCost();
    if (out.isEmpty()) {
      busy = true;
      try {
        var menu = new Menu(-1, e.getPlayer().getInventory());
        menu.getSlot(0).set(e.getLeft().copy());
        menu.getSlot(1).set(e.getRight().copy());
        if (e.getName() !== null) menu.setItemName(e.getName());
        menu.createResult();
        out = menu.getSlot(2).getItem().copy();
        cost = menu.getCost();
        // 只处理附魔合并（非修理材料），原生消耗整个右槽。
        material = 0;
      } finally { busy = false; }
    } else out = out.copy();
    if (out.isEmpty()) return;
    var m = new Mutable(EH.getEnchantmentsForCrafting(out));
    caps.forEach(c => { if (m.getLevel(c.holder) > c.max) m.set(c.holder, c.max); });
    EH.setEnchantments(out, m.toImmutable());
    e.setOutput(out);
    e.setCost(cost);
    e.setMaterialCost(material);
  });
})();
