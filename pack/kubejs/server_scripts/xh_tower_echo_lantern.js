// 本人主动查询已加载实体；不读取物品堆栈、方块、玩家或容器。
var XHTowerEcho = (() => {
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Mob = Java.loadClass('net.minecraft.world.entity.Mob');
  var ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
  var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
  var Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var TypeTest = Java.loadClass('net.minecraft.world.level.entity.EntityTypeTest');
  var ArrayList = Java.loadClass('java.util.ArrayList');
  var Predicate = Java.loadClass('java.util.function.Predicate');
  var all = new Predicate({test:function() { return true; }});
  var states = new (Java.loadClass('java.util.WeakHashMap'))();
  // 按 UUID 保留短冷却，断线重连不能重置；容量满时拒绝新查询，不驱逐未到期项。
  var cooldowns = new (Java.loadClass('java.util.HashMap'))();
  var attempts = new (Java.loadClass('java.util.HashMap'))();
  var windowStart = 0, windowCount = 0;
  var MAX_RESULTS = 5, MAX_CANDIDATES = 256, MAX_COOLDOWNS = 1024, COOLDOWN_MS = 30000;
  function say(p,s) { p.displayClientMessage(Text.of(s),true); }
  function pruneMap(map,now) {
    var it = map.entrySet().iterator();
    while (it.hasNext()) if (Number(it.next().getValue()) <= now) it.remove();
  }
  function allowQuery(key,now) {
    pruneMap(attempts,now);
    if (attempts.containsKey(key) || attempts.size() >= MAX_COOLDOWNS) return false;
    if (now < windowStart || now - windowStart >= 1000) { windowStart=now; windowCount=0; }
    if (windowCount >= 16) return false;
    attempts.put(key,now+1000); windowCount++; return true;
  }
  function same(a,b) { var m = new Identity(); m.put(a,true); return m.containsKey(b); }
  function online(p) {
    return p instanceof Player && !(p instanceof Fake) && p.isAlive() && !p.isSpectator() &&
      same(p,p.server.getPlayerList().getPlayer(p.getGameProfile().getId()));
  }
  function state(p) {
    var s = states.get(p);
    if (!s) { s = {mode:'enemy', busy:false, lastToggle:0}; states.put(p,s); }
    return s;
  }
  function label(mode) { return mode === 'enemy' ? '勘敌' : '寻回'; }
  function direction(dx,dz) {
    if (dx*dx + dz*dz < 1) return '附近';
    var a = Math.atan2(dx,-dz), i = (Math.round(a/(Math.PI/4))+8)%8;
    return ['北','东北','东','东南','南','西南','西','西北'][i];
  }
  function select(p,mode) {
    var lv = p.serverLevel(), radius = mode === 'enemy' ? 12 : 16;
    // 实体管理器仅查询本维度已加载实体，不取得或生成区块。
    var candidates = new ArrayList();
    lv.getEntities(TypeTest.forClass(mode === 'enemy' ? Mob : ItemEntity),
      p.getBoundingBox().inflate(radius), all, candidates, MAX_CANDIDATES + 1);
    if (candidates.size() > MAX_CANDIDATES) throw Error('附近实体过密，请移动后重试');
    var out = [], px = Number(p.getX()), py = Number(p.getY()), pz = Number(p.getZ());
    for (var i = 0; i < candidates.size(); i++) {
      var entity = candidates.get(i);
      if (!entity.isAlive() || (mode === 'enemy' && String(entity.getType().getCategory()) !== 'MONSTER')) continue;
      var dx = Number(entity.getX())-px, dy = Number(entity.getY())-py, dz = Number(entity.getZ())-pz;
      var d2 = dx*dx+dy*dy+dz*dz;
      if (!isFinite(d2) || d2 > radius*radius) continue;
      out.push({d2:d2, dx:dx, dz:dz, dy:dy});
    }
    out.sort(function(a,b) { return a.d2-b.d2; });
    return out.slice(0,MAX_RESULTS);
  }
  function use(p) {
    if (!online(p)) return;
    var s = state(p);
    if (s.busy) return;
    s.busy = true;
    var phase = '准备';
    try {
      if (p.isShiftKeyDown()) {
        var toggleNow = Date.now();
        if (toggleNow >= s.lastToggle && toggleNow - s.lastToggle < 250) return;
        s.lastToggle = toggleNow;
        s.mode = s.mode === 'enemy' ? 'item' : 'enemy';
        say(p,'回响灯：已切换为' + label(s.mode) + '。'); return;
      }
      var now = Date.now(), key = String(p.uuid);
      pruneMap(cooldowns,now);
      var ready = cooldowns.get(key);
      if (ready !== null && now < Number(ready)) { say(p,'回响灯冷却中，还需约 ' + Math.ceil((Number(ready)-now)/1000) + ' 秒。'); return; }
      if (cooldowns.size() >= MAX_COOLDOWNS) { say(p,'回响灯暂时繁忙，请稍后再试。'); return; }
      var held = p.getItemBySlot(Slot.MAINHAND), fuel = p.getItemBySlot(Slot.OFFHAND);
      if (held.isEmpty() || String(held.id) !== 'kubejs:tower_echo_lantern') return;
      if (fuel.isEmpty() || !Stack.isSameItemSameComponents(fuel,Item.of('twilightforest:torchberries'))) {
        say(p,'副手请持普通火炬浆果；带额外组件的浆果不会消耗。'); return;
      }
      if (!allowQuery(key,now)) { say(p,'回响灯查询过快，请稍后再试。'); return; }
      var results = select(p,s.mode);
      if (!results.length) { say(p,'回响灯：附近已加载范围内没有符合目标；未消耗浆果。'); return; }
      // 查询同步完成后再次核对真人、手持和精确组件；不跨 tick 保留物品引用。
      if (!online(p) || !same(held,p.getItemBySlot(Slot.MAINHAND)) ||
          !same(fuel,p.getItemBySlot(Slot.OFFHAND)) || fuel.isEmpty() ||
          !Stack.isSameItemSameComponents(fuel,Item.of('twilightforest:torchberries'))) return;
      var lines = results.map(function(r) {
        var vertical = r.dy > 3 ? '偏上' : r.dy < -3 ? '偏下' : '同层附近';
        return direction(r.dx,r.dz) + ' · ' + Math.round(Math.sqrt(r.d2)) + '格 · ' + vertical;
      });
      // 构造反馈也在提交前；开始写冷却即进入提交阶段，异常时不回补或重试。
      var message = Text.of('回响灯 · ' + label(s.mode) + '：' + lines.join('；') + (s.mode === 'item' ? '（不代表归属）' : ''));
      phase = '提交中';
      cooldowns.put(key,now + COOLDOWN_MS);
      fuel.shrink(1);
      phase = '已消费';
      p.displayClientMessage(message,true);
    } catch (err) {
      console.error('[高塔回响灯] ' + phase + '阶段异常：' + err);
      try {
        var notice = phase === '准备' ? '回响灯查询未提交，未消耗浆果。' :
          phase === '提交中' ? '回响灯提交状态不确定，请先检查浆果和冷却，不要重复操作。' :
          '回响灯已消耗浆果，但结果显示失败。';
        say(p,notice);
      } catch (noticeErr) { console.error('[高塔回响灯] 异常提示发送失败：' + noticeErr); }
    } finally { s.busy = false; }
  }
  return {use:use, clear:function(p) { states.remove(p); }};
})();
ItemEvents.rightClicked('kubejs:tower_echo_lantern', function(e) {
  if (String(e.hand) !== 'MAIN_HAND') return;
  try { XHTowerEcho.use(e.player); }
  catch (err) { console.error('[高塔回响灯] 事件处理异常：' + err); try { e.player.displayClientMessage(Text.of('回响灯状态未知，请先检查浆果和冷却。'),true); } catch (ignored) {} }
  e.cancel();
});
PlayerEvents.loggedOut(e => XHTowerEcho.clear(e.player));
