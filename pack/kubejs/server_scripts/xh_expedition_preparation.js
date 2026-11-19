// EP1：短期本人整备计划与只读携带采样；不写物品、NBT、账本或研究。
var XHExpeditionPreparation = (() => {
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
  var ES = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
  var states = new (Java.loadClass('java.util.WeakHashMap'))();
  var contexts = new (Java.loadClass('java.util.WeakHashMap'))();
  var TTL = 300000, SAMPLE_TTL = 120000, LIMIT = 128;
  var targets = [
    {id:'hunting_v', name:'猎场 V · 双线采材', icon:'ae2:certus_quartz_crystal', page:'handbook_hunting',
      use:'北线晶材接处理器/线缆；南线奥术料接奥术锭/戒指/魔法布',
      note:'沿原猎场行程报价；箱中收益不保证，牛奶也会清除有益效果'},
    {id:'labyrinth', name:'暮境迷阵', icon:'minecraft:tripwire_hook', page:'gates', gate:'liandong:expedition_advanced_labyrinth',
      use:'整场一套水晶4/矿石2，可另备材料接线缆或重现方块；非人均',
      note:'原门珠：宝石4/钢2/奥术精华2/铁币1；共享3命，失败耗珠'},
    {id:'high_pressure', name:'书页与重枪', icon:'mekanism:alloy_atomic', page:'gates', gate:'liandong:expedition_high_pressure',
      use:'整场一套强化黑曜石锭1/原子合金1，另备材料接原子拆解器；非人均',
      note:'原门珠：强化合金2/强化黑曜石粉4/壳1/宝石1/铁币1；失败耗珠'}
  ];
  var goods = {
    chicken:{id:'farmersdelight:chicken_sandwich', name:'鸡肉三明治', max:16, step:1, page:'cuisine_routes', source:'面包/熟鸡肉/叶菜/胡萝卜各1，原生手合；可另选鳕鱼卷'},
    cod:{id:'farmersdelight:cod_roll', name:'鳕鱼卷', max:16, step:1, page:'cuisine_routes', source:'刀切鳕鱼；2鱼片+熟米饭1原生手合2卷'},
    bow:{id:'minecraft:bow', name:'原版弓', max:2, step:1, page:'handbook_equipment', source:'原生线3+木棍3；持有不证明耐久、资格或伤害'},
    arrow:{id:'minecraft:arrow', name:'普通箭', max:256, step:8, page:'handbook_equipment', source:'原生燧石/木棍/羽毛各1得4；已有二阶压机骨头路线得8'},
    shield:{id:'minecraft:shield', name:'盾', max:2, step:1, page:'handbook_equipment', source:'原生木板6+铁锭1；格挡和剩余耐久未读取'},
    pick:{id:'minecraft:iron_pickaxe', name:'铁镐', max:4, step:1, page:'handbook_equipment', source:'原生铁锭3+木棍2；不表示能挖所有目标，也不合并其它材质'},
    milk:{id:'minecraft:milk_bucket', name:'牛奶桶', max:4, step:1, page:'living_expedition', source:'铁锭3造桶，对牛取奶；清负面也清有益效果'},
    scroll:{id:'irons_spellbooks:scroll', name:'可选 · 隐形 I 卷轴', max:8, step:1, page:'handbook_magic_ink', source:'原卷轴台：稀有墨1+纸1+绿宝石1，选原生允许的隐形I；不保证避敌', component:'invisibility'},
    torch:{id:'minecraft:torch', name:'火把', max:64, step:4, page:'handbook_hunting', source:'原生煤或木炭1+木棍1得4；采材照明自备'},
    gate_labyrinth:{id:'gateways:gate_pearl', name:'暮境迷阵 · 门珠', max:4, step:1, page:'gates', component:'liandong:expedition_advanced_labyrinth', source:'原门珠配方；一场由开门者带1即可，可调0由队友开门'},
    gate_high_pressure:{id:'gateways:gate_pearl', name:'书页与重枪 · 门珠', max:4, step:1, page:'gates', component:'liandong:expedition_high_pressure', source:'原门珠配方含壳1；一场开门者带1，可调0由队友开门'}
  };
  function same(a, b) { var ids = new Identity(); ids.put(a, true); return ids.containsKey(b); }
  function online(p) {
    return p instanceof Player && !(p instanceof Fake) && p.isAlive() &&
      same(p, p.server.getPlayerList().getPlayer(p.getGameProfile().getId()));
  }
  function expired(s, now) { return !s || now < s.createdAt || now >= s.expiresAt; }
  function state(p) {
    var s = states.get(p);
    if (!online(p) || expired(s, Date.now())) { states.remove(p); return null; }
    if (s.snapshot && (Date.now() < s.snapshot.at || Date.now() >= s.snapshot.expiresAt)) s.snapshot = null;
    return s;
  }
  function target(id) { return targets.filter(function(t) { return t.id === id; })[0] || null; }
  function keys(s) { return [s.meal, 'bow', 'arrow', 'shield', 'pick', 'milk', 'scroll', s.target === 'hunting_v' ? 'torch' : 'gate_' + s.target]; }
  function defaults(s) {
    var ranged = s.focus === 'ranged', hunting = s.target === 'hunting_v';
    s.amounts = {food:4, bow:1, arrow:ranged ? (s.target === 'high_pressure' ? 48 : 32) : 16,
      shield:1, pick:ranged ? (hunting ? 1 : 0) : (hunting ? 2 : 1), milk:s.target === 'high_pressure' ? 0 : 2,
      scroll:0, entry:hunting ? 16 : 1};
  }
  function amountKey(key) { return key === 'chicken' || key === 'cod' ? 'food' : key.indexOf('gate_') === 0 || key === 'torch' ? 'entry' : key; }
  function changed(s) { s.request = null; s.version++; }
  function select(p, id) {
    if (!online(p) || !target(id)) throw Error('当前本人或目标不可用');
    // 容量仅统计弱键；不建立离线玩家名册，也不持有玩家/物品强引用。
    if (states.size() >= LIMIT && !states.containsKey(p)) throw Error('临时整备已满，请稍后再试');
    var now = Date.now(), s = {target:id, focus:'ranged', meal:'chicken', createdAt:now, expiresAt:now + TTL, version:1,
      snapshot:null, request:null, message:'已选择本次目标；建议量均可调至0，不是准入条件'};
    defaults(s); states.put(p, s); return s;
  }
  function change(p, kind, key, delta) {
    var s = state(p); if (!s) throw Error('本次整备已过期，请重选目标');
    if (kind === 'meal') s.meal = s.meal === 'chicken' ? 'cod' : 'chicken';
    else if (kind === 'focus') { s.focus = s.focus === 'ranged' ? 'tools' : 'ranged'; defaults(s); }
    else if (kind === 'amount') {
      if (keys(s).indexOf(key) < 0 || !goods[key] || (delta !== 1 && delta !== -1)) throw Error('请重新选择本项数量');
      var k = amountKey(key), g = goods[key];
      s.amounts[k] = Math.max(0, Math.min(g.max, s.amounts[k] + delta * g.step));
    } else throw Error('未知整备调整');
    changed(s); s.message = kind === 'focus' ? '已切换侧重并重置为该组建议量，请按需调整' : '已调整本次建议；携带仍以上次快照为准';
  }
  function bind(p, token, active) {
    contexts.remove(p);
    if (!active || !online(p) || contexts.size() >= LIMIT) return;
    var now = Date.now(); contexts.put(p, {token:token, createdAt:now, expiresAt:now + TTL});
  }
  function contextLive(p, token) {
    var c = contexts.get(p);
    if (expired(c, Date.now())) { contexts.remove(p); return false; }
    return c.token === token;
  }
  function cancel(p) { contexts.remove(p); var s = state(p); if (s) s.request = null; }
  function begin(p) {
    var s = state(p); if (!s) throw Error('请先选择本次目标');
    var now = Date.now(), r = {token:{}, version:s.version, createdAt:now, deadline:now + 3000};
    s.request = r.token; s.message = '菜单已关闭，等待一次本人携带采样；稍后重开查看'; return r;
  }
  function pending(p, r) {
    var s = state(p);
    var now = Date.now();
    return !!(s && r && s.request === r.token && s.version === r.version && now >= r.createdAt && now < r.deadline);
  }
  // 仅读取精确组件；不调用会补建默认组件的 getOrCreate / Scroll.getSpellSlotFromStack。
  function componentMatches(stack, key) {
    if (key.indexOf('gate_') === 0) {
      var Objects = Java.loadClass('dev.shadowsoffire.gateways.GatewayObjects');
      var holder = stack.get(Objects.GATEWAY_COMPONENT);
      if (!holder || !holder.isBound()) throw Error('门珠组件缺失或未绑定，本次目标珠数量未知');
      return String(holder.getId()) === goods[key].component;
    }
    if (key === 'scroll') {
      var Container = Java.loadClass('io.redspace.ironsspellbooks.api.spells.ISpellContainer');
      var c = Container.get(stack);
      if (!c) throw Error('卷轴法术组件缺失，本次隐形I数量未知');
      if (Number(c.getActiveSpellCount()) !== 1) return false;
      var spell = c.getSpellAtIndex(0);
      if (!spell || !spell.getSpell()) throw Error('卷轴法术不可读，本次数量未知');
      return String(spell.getSpell().getSpellId()) === 'irons_spellbooks:invisibility' && Number(spell.getLevel()) === 1;
    }
    return true;
  }
  function naturalInventory(p) {
    if (!online(p) || Menus.containerId(p) !== 0 || Menus.slotCount(p) !== 46) return false;
    // 只看本人是否仍有未恢复条目；不get内容/remove/restore，不触动原捕获与恢复机制。
    var ids = p.server.restoreInventories().keySet().toArray();
    for (var i = 0; i < ids.length; i++) if (String(ids[i]) === String(p.uuid)) return false;
    return true;
  }
  function sample(p) {
    if (!naturalInventory(p)) throw Error('请保持菜单关闭，待原背包恢复后重新刷新');
    var inv = p.getInventory();
    if (Number(inv.getContainerSize()) !== 41) throw Error('本人库存结构不可确认，本次未读');
    var out = {}, unknown = [], all = Object.keys(goods);
    all.forEach(function(k) { out[k] = 0; });
    function read(stack) {
      if (!stack) throw Error('本人库存有未读槽位，保留旧快照');
      if (stack.isEmpty()) return;
      var id = String(stack.id), n = Number(stack.getCount());
      if (!isFinite(n) || n < 1 || n !== Math.floor(n) || n > 1000000) throw Error('本人库存数量不可确认');
      all.forEach(function(k) {
        if (id !== goods[k].id || out[k] === null) return;
        try { if (componentMatches(stack, k)) out[k] += n; }
        catch (err) { out[k] = null; unknown.push(goods[k].name + '：组件未读'); }
      });
    }
    for (var i = 0; i < 36; i++) read(inv.getItem(i));
    read(p.getItemBySlot(ES.OFFHAND));
    if (!naturalInventory(p)) throw Error('采样上下文已变，保留旧快照');
    var now = Date.now();
    return {counts:out, unknown:unknown, at:now, expiresAt:now + SAMPLE_TTL};
  }
  function accept(p, r, snapshot) {
    if (!pending(p, r)) return false;
    var s = state(p); s.request = null;
    if (snapshot.unknown.length && s.snapshot) {
      s.message = '本次组件未完整读取，保留上次有效快照；未更新：' + snapshot.unknown.join('、'); return false;
    }
    s.snapshot = snapshot;
    s.message = snapshot.unknown.length ? '已读普通物资；组件未知项不填0：' + snapshot.unknown.join('、') : '已读取本人主背包36格＋副手；不含装备、箱子或容器内部';
    return true;
  }
  function fail(p, r) {
    if (!pending(p, r)) return;
    var s = state(p); s.request = null; s.message = '本次采样未完成，旧有效快照保留；请关其它菜单后重试';
  }
  function view(p) {
    var s = state(p); if (!s) return null;
    return {target:target(s.target), focus:s.focus, meal:s.meal, message:s.message, expiresAt:s.expiresAt,
      at:s.snapshot ? s.snapshot.at : null, rows:keys(s).map(function(k) {
        var count = s.snapshot ? s.snapshot.counts[k] : null, need = s.amounts[amountKey(k)];
        return {key:k, good:goods[k], need:need, count:count, missing:count === null ? null : Math.max(0, need - count)};
      })};
  }
  return {targets:targets, view:view, select:select, change:change, begin:begin, pending:pending, sample:sample,
    accept:accept, fail:fail, cancel:cancel, online:online, bind:bind, contextLive:contextLive,
    clear:function(p) { states.remove(p); contexts.remove(p); },
    expire:function(p) { state(p); var c = contexts.get(p); if (expired(c, Date.now())) contexts.remove(p); }};
})();
PlayerEvents.loggedIn(function(e) { XHExpeditionPreparation.clear(e.player); });
PlayerEvents.loggedOut(function(e) { XHExpeditionPreparation.clear(e.player); });
PlayerEvents.respawned(function(e) { XHExpeditionPreparation.clear(e.player); });
// 每秒仅检查一个本人的内存期限，无库存扫描/自动请求/自动补给。
ServerEvents.tick(function(e) {
  if (Number(e.server.tickCount) % 20 === 0) {
    e.server.getPlayerList().getPlayers().forEach(function(p) { XHExpeditionPreparation.expire(p); });
  }
});
