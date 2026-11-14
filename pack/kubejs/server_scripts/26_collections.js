// T11 收藏：41 种东西各一根 Ⅰ–Ⅴ 进度条，奖励与里程碑都在 kubejs/config/liandong_collections.json。
// 挖/砍/杀读原版统计（开服以来的进度登录即补），作物只数长熟的，鱼与繁殖每 200 tick 兜底，
// 机器产物在菜单「收藏 → 上交」整组交进来。触发后一律下一 tick 再查：统计在事件之后才加 1。
var LDCollections = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_collections.json')));
  var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var IdentityMap = Java.loadClass('java.util.IdentityHashMap');
  var pending = {}, customSeen = {}, warned = {};
  function samePlayer(a, b) { if (!a || !b) return false; var refs = new IdentityMap(); refs.put(a, true); return refs.containsKey(b); }
  var minedByBlock = {}, harvestByBlock = {}, killedBy = {}, depositByItem = {};
  var maxPoints = 5 * cfg.collections.length;

  cfg.collections.forEach(c => {
    if (c.kind === 'mined') c.targets.forEach(t => { minedByBlock[t] = true; });
    else if (c.kind === 'harvest') c.targets.forEach(t => { (harvestByBlock[t] = harvestByBlock[t] || []).push(c); });
    else if (c.kind === 'killed') c.targets.forEach(t => { killedBy[t] = true; });
    else if (c.kind === 'deposit') c.targets.forEach(t => { depositByItem[t] = c; });
  });

  function nameOf(p) { return String(p.getGameProfile().getName()); }
  // 机器/炮塔假玩家（Ars 炮塔为空名+主人 UUID）不进收藏、不交东西、不播报。
  function isFake(p) { return !p || !p.isPlayer() || p instanceof FakePlayer; }
  function pile(p, key) { return p.persistentData.getCompound(key); }
  function bump(p, key, id, n) {
    var t = pile(p, key);
    t.putInt(String(id), t.getInt(String(id)) + Number(n));
    p.persistentData.put(key, t);
  }
  function customValue(p, id) {
    var s = p.getStats();
    if (id === 'minecraft:fish_caught') return Number(s.getFishCaught());
    if (id === 'minecraft:animals_bred') return Number(s.getAnimalsBred());
    return 0;
  }
  function count(p, c) {
    var n = 0;
    if (c.kind === 'mined') {
      c.targets.forEach(t => {
        var b = Reg.BLOCK.get(RL.parse(t));
        if (b) n += Math.max(0, Number(p.getStats().getBlocksMined(b)) - Number(pile(p, 'liandong_col_placed').getInt(t)));
      });
    } else if (c.kind === 'killed') {
      c.targets.forEach(t => {
        var e = Reg.ENTITY_TYPE.get(RL.parse(t));
        if (e) n += Number(p.getStats().getKilled(e));
      });
    } else if (c.kind === 'custom') {
      c.targets.forEach(t => { n += customValue(p, t); });
    } else if (c.kind === 'harvest') {
      n = Number(pile(p, 'liandong_col_harvest').getInt(c.id));
    } else if (c.kind === 'deposit') {
      n = Number(pile(p, 'liandong_col_deposit').getInt(c.id));
    }
    return n;
  }
  function tier(c, n) {
    var t = 0;
    c.tiers.forEach(v => { if (n >= Number(v)) t++; });
    return t;
  }
  function claimed(p, id) { return Number(pile(p, 'liandong_col_claimed').getInt(id)); }
  function setClaimed(p, id, t) {
    var x = pile(p, 'liandong_col_claimed');
    x.putInt(id, Number(t));
    p.persistentData.put('liandong_col_claimed', x);
  }
  function points(p) {
    var x = pile(p, 'liandong_col_claimed'), n = 0;
    cfg.collections.forEach(c => { n += Number(x.getInt(c.id)); });
    return n;
  }
  function giveCoins(p, n) {
    if (!n) return true;
    var a = LDShop.snapshot(p);
    try { LDShop.money(a, Number(n)); }
    catch (err) {
      if (String(err.message || err).indexOf('主背包空间不足') >= 0) return false;
      throw err;
    }
    LDShop.apply(p, a);
    console.info('[ldtel] trade ' + String(p.getGameProfile().getName()) + ' colpay collection ' + Number(n));
    return true;
  }
  function itemText(items) {
    if (!items || !items.length) return Text.of('');
    var out = Text.of(' · ');
    items.forEach(function (it, i) {
      if (i) out.append(Text.of('、'));
      out.append(Item.of(it.id).getHoverName()).append(Text.of('×' + it.count));
    });
    return out;
  }
  function giveXp(p, skill, n) {
    if (!n) return;
    try {
      var opt = API.getCategory(RL.parse('liandong:' + skill));
      if (opt.isPresent()) opt.get().getExperience().get().addTotal(p, Number(n));
    } catch (err) { console.warn('[收藏] 经验发放失败 ' + err); }
    LDSkillFeedback.later(p);
  }
  function sound(p, volume) {
    p.server.runCommandSilent('playsound minecraft:ui.toast.challenge_complete player ' +
      nameOf(p) + ' ' + p.x + ' ' + p.y + ' ' + p.z + ' ' + volume + ' 1');
  }
  function warnFull(p) {
    var key = String(p.uuid), now = Number(p.server.tickCount);
    if (now - (warned[key] || -100000) < 1200) return;
    warned[key] = now;
    p.tell(Text.red('背包满了，腾出空位后会自动补发收藏奖励'));
  }
  function milestones(p) {
    var pts = points(p), got = Number(p.persistentData.getInt('liandong_col_points_claimed'));
    while (got < cfg.milestones.length && pts >= Number(cfg.milestones[got].points)) {
      var m = cfg.milestones[got];
      (m.items || []).forEach(it => p.give(Item.of(it.id, Number(it.count))));
      got++;
      p.persistentData.putInt('liandong_col_points_claimed', got);
      p.tell(Text.gold('收藏点达到 ' + m.points + '！').bold(true).append(Text.gray(itemText(m.items))));
      sound(p, 0.8);
      if (m.broadcast) p.server.tell(Text.gold(nameOf(p) + ' 集齐了全部收藏'));
    }
  }
  function check(p) {
    if (isFake(p)) return;
    var stopped = false;
    for (var i = 0; i < cfg.collections.length && !stopped; i++) {
      var c = cfg.collections[i];
      var old = claimed(p, c.id), now = tier(c, count(p, c));
      for (var t = old + 1; t <= now; t++) {
        var r = cfg.tier_rewards[t - 1];
        // 先发铜币：背包满就整档不发、不记已领，下次检查重试。
        if (!giveCoins(p, r.coins)) { warnFull(p); stopped = true; break; }
        (r.items || []).forEach(it => p.give(Item.of(it.id, Number(it.count))));
        giveXp(p, c.skill, r.xp);
        setClaimed(p, c.id, t);
        if (typeof LDLevel !== 'undefined') LDLevel.refresh(p);
        p.tell(Text.gold('收藏升级 ' + c.name + ' ' + cfg.tier_names[t - 1]).bold(true));
        p.tell(Text.gray('+' + r.coins + ' 铜 · +' + r.xp + ' ' + cfg.skill_names[c.skill] + '经验').append(itemText(r.items)));
        sound(p, 0.6);
      }
    }
    if (!stopped) milestones(p);
  }
  function later(p) {
    if (isFake(p)) return;
    var key = String(p.uuid);
    if (pending[key] && samePlayer(pending[key].player, p)) return;
    // 新登录或重生的新对象有自己的令牌；旧回调不能清掉它的队列。
    var task = {player: p}, server = p.server, id = p.getGameProfile().getId();
    pending[key] = task;
    server.scheduleInTicks(1, () => {
      if (pending[key] !== task) return;
      delete pending[key];
      var current = server.getPlayerList().getPlayer(id);
      if (current && samePlayer(current, task.player)) check(current);
    });
  }
  // 只收普通成品的富余量：预留当前下一次晋升材料，满档收藏不再消耗。
  function reservation(p) {
    var rule = LDLevel.cfg.civilization.promotions[String(LDLevel.stage(p) + 1)], out = {};
    if (rule && rule.enabled) rule.items.forEach(row => { out[String(row.id)] = Number(row.count); });
    return out;
  }
  function depositPlan(p) {
    if (isFake(p)) return {rows: [], slots: [], kept: {}, special: {}, overflow: {}};
    var reserve = reservation(p), capacity = {}, rows = {}, slots = [], keptItems = {}, special = {}, overflow = {};
    var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
    for (var i = 0; i < 36; i++) {
      var stack = p.getInventory().getItem(i), id = String(stack.id), c = depositByItem[id];
      if (stack.isEmpty() || !c) continue;
      if (!Stack.isSameItemSameComponents(stack, Item.of(id))) {
        special[id] = (special[id] || 0) + Number(stack.getCount());
        continue;
      }
      if (capacity[c.id] === undefined) capacity[c.id] = Math.max(0, Number(c.tiers[c.tiers.length - 1]) - count(p, c));
      var available = Number(stack.getCount()), kept = Math.min(available, reserve[id] || 0);
      reserve[id] = Math.max(0, (reserve[id] || 0) - kept);
      if (kept) keptItems[id] = (keptItems[id] || 0) + kept;
      var n = Math.min(available - kept, capacity[c.id]);
      if (available - kept - n > 0) overflow[id] = (overflow[id] || 0) + available - kept - n;
      if (n <= 0) continue;
      capacity[c.id] -= n;
      if (!rows[c.id]) rows[c.id] = {id: c.id, name: c.name, count: 0, items: {}};
      rows[c.id].count += n;
      rows[c.id].items[id] = (rows[c.id].items[id] || 0) + n;
      slots.push({slot: i, count: n, collection: c.id});
    }
    return {rows: Object.keys(rows).sort().map(function (id) { return rows[id]; }), slots: slots,
      kept: keptItems, special: special, overflow: overflow};
  }
  function preview(p) { return depositPlan(p).rows; }
  // 预览只存于本次菜单内；复制36格组件，任何背包变化都需重新核对。
  function depositState(p) {
    return JSON.stringify({stage: LDLevel.stage(p), reserve: reservation(p),
      progress: cfg.collections.map(c => [c.id, count(p, c), claimed(p, c.id)]),
      points: points(p), milestones: Number(p.persistentData.getInt('liandong_col_points_claimed'))});
  }
  function quote(p) {
    if (isFake(p)) throw Error('只有玩家本人可以预览收藏上交');
    var owner = p, plan = depositPlan(p), state = depositState(p), signature = JSON.stringify(plan);
    var menus = Java.loadClass('cn.xinhuo.compat.ServerMenus'), menuId = menus.containerId(p);
    var inventory = [], used = false, Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
    for (var i = 0; i < 36; i++) inventory.push(p.getInventory().getItem(i).copy());
    return {rows: plan.rows, kept: plan.kept, special: plan.special, overflow: plan.overflow,
      reserve: reservation(p), stage: LDLevel.stage(p),
      cancel: function () { used = true; },
      consume: function (current) {
        if (used) throw Error('本次预览已结束，请重新预览收藏上交');
        used = true; // 校验失败也失效；重复请求不可消费同一预览。
        if (!samePlayer(owner, current) || menus.containerId(current) !== menuId)
          throw Error('本次菜单已关闭，请重新预览收藏上交');
        if (state !== depositState(current))
          throw Error('阶位或收藏进度已变化，本次未上交，请重新预览');
        for (var j = 0; j < 36; j++) {
          var stack = current.getInventory().getItem(j), before = inventory[j];
          if (Number(stack.getCount()) !== Number(before.getCount()) || !Stack.isSameItemSameComponents(stack, before))
            throw Error('背包已变化，本次未上交，请重新预览');
        }
        var currentPlan = depositPlan(current);
        if (signature !== JSON.stringify(currentPlan)) throw Error('上交清单已变化，本次未上交，请重新预览');
        return currentPlan;
      }};
  }
  function deposit(p, request) {
    if (isFake(p)) return null;
    if (!request || typeof request.consume !== 'function') throw Error('请先预览并确认收藏上交');
    var plan = request.consume(p);
    if (!plan.rows.length) {
      var empty = '没有可上交的富余材料；晋升留料、特殊物品和满档收藏已保留';
      p.tell(Text.gray(empty));
      return empty;
    }
    var tag = pile(p, 'liandong_col_deposit');
    plan.slots.forEach(row => { p.getInventory().getItem(row.slot).shrink(row.count); });
    p.getInventory().setChanged();
    plan.rows.forEach(row => { tag.putInt(row.id, tag.getInt(row.id) + row.count); });
    p.persistentData.put('liandong_col_deposit', tag);
    var msg = '上交：' + plan.rows.map(row => row.name + '×' + row.count).join('、') + '；已保留晋升用料';
    p.tell(Text.green(msg));
    check(p);
    return msg;
  }
  function info(p) {
    return cfg.collections.map(c => {
      var n = count(p, c), t = tier(c, n);
      return {id: c.id, name: c.name, skill: c.skill, icon: c.icon, kind: c.kind,
        count: n, tier: t, next: t < 5 ? Number(c.tiers[t]) : null, reward: t < 5 ? cfg.tier_rewards[t] : null,
        first_segment: c.first_segment || null};
    });
  }
  function guidance(row, p) {
    if (!row.first_segment) return [];
    var hint = row.first_segment, lines = [hint.source, hint.use, row.kind === 'deposit' ? '收藏自动预留当前晋升料；设备和研究用料另留' : hint.reserve];
    if (row.kind === 'deposit') {
      var promotion = LDLevel.cfg.civilization.promotions[String(p ? LDLevel.stage(p) + 1 : 1)];
      var reserve = promotion ? promotion.items.filter(it => it.id === row.icon)[0] : null;
      if (reserve) lines.push('收藏上交自动预留下次晋升所需 ' + row.name + '×' + reserve.count);
      lines.push('只收未满档收藏的普通成品富余量，机器和法术书用料请自行另留');
      lines.push('上交累计与本人研究分别记录');
    }
    return lines;
  }
  // 破坏：作物自己数成熟株，矿物/原木/南瓜交给原版统计（下一 tick 才加 1）。
  BlockEvents.broken(e => {
    var p = e.player;
    if (!p || !p.isPlayer() || !e.block) return;
    var id = String(e.block.id), h = harvestByBlock[id], placed = LDSkills.wasPlaced(e);
    if (typeof LDLevel !== 'undefined') LDLevel.onBreak(e, placed);
    LDSkills.forgetPlaced(e);
    if (isFake(p)) return;
    if (placed) {
      if (minedByBlock[id]) bump(p, 'liandong_col_placed', id, 1);
      return;
    }
    if (h) {
      var st = e.block.blockState, prop = st.getBlock().getStateDefinition().getProperty('age');
      var age = prop ? Number(st.getValue(prop)) : -1;
      if (age >= 0) h.forEach(c => { if (Number(c.age) === age) bump(p, 'liandong_col_harvest', c.id, 1); });
      later(p);
      return;
    }
    if (minedByBlock[id]) later(p);
  });
  EntityEvents.death(e => {
    var p = e.source ? e.source.player : null;
    if (isFake(p) || !e.entity) return;
    var key = Reg.ENTITY_TYPE.getKey(e.entity.type);
    if (key && killedBy[String(key)]) later(p);
  });
  PlayerEvents.loggedIn(e => later(e.player));
  PlayerEvents.respawned(e => later(e.player));
  PlayerEvents.loggedOut(e => {
    var p = e.player, key = String(p.uuid);
    var current = p.server.getPlayerList().getPlayer(p.getGameProfile().getId());
    if (current && !samePlayer(current, p)) return;
    delete customSeen[key];
    if (pending[key] && samePlayer(pending[key].player, p)) delete pending[key];
    delete warned[key];
  });
  // 鱼与繁殖没有合适的方块事件：每 200 tick 只读这两个自定义统计，涨了才查。
  ServerEvents.tick(e => {
    if (e.server.tickCount % 200 !== 0) return;
    e.server.players.forEach(p => {
      if (!p) return;
      var key = String(p.uuid);
      var now = {fish: customValue(p, 'minecraft:fish_caught'), breed: customValue(p, 'minecraft:animals_bred')};
      var old = customSeen[key];
      customSeen[key] = now;
      if (old && (now.fish > old.fish || now.breed > old.breed)) later(p);
    });
  });
  return {
    cfg: cfg, info: info, guidance: guidance, check: check, later: later, deposit: deposit, quote: quote, preview: preview, reservation: reservation, points: points, isFake: isFake,
    maxPoints: maxPoints, milestones: () => cfg.milestones,
    claimedMilestones: p => Number(p.persistentData.getInt('liandong_col_points_claimed')),
    skillName: skill => cfg.skill_names[skill],
    tierName: t => t > 0 ? cfg.tier_names[t - 1] : '未入门'
  };
})();
