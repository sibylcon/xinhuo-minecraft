// 心火炉：只在投料、登录、重生时结算；五分支共用配置，不写技能和账本。
var LDHearth = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hearth.json')));
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var Modifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
  var Op = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
  var CombatRules = Java.loadClass('cn.xinhuo.compat.CombatRules');
  var BRANCHES = ['war', 'magic', 'tech', 'farm', 'explore'];
  function level(p, branch) { return Math.max(0, Number(p.persistentData.getCompound('ld_hearth').getInt(branch))); }
  // next 是将要达到的级数，第一档为 (1+1)² = 4。
  function cost(next) { return Math.min(Math.pow(Number(next) + 1, 2), Number(cfg.cost_cap)); }
  function effect(branch, n) { return Number(cfg.branches[branch].cap) * (1 - Math.pow(0.5, Number(n) / Number(cfg.half_levels))); }
  function tinder(p) {
    var inv = p.getInventory(), count = 0;
    for (var i = 0; i < 36; i++) {
      var stack = inv.getItem(i);
      if (!stack.isEmpty() && String(stack.id) === 'kubejs:tinder') count += Number(stack.getCount());
    }
    return count;
  }
  function apply(p) {
    function write(attr, suffix, amount, op) {
      var h = Reg.ATTRIBUTE.getHolder(RL.parse(attr));
      if (!h.isPresent()) { console.error('[心火炉] 属性未注册：' + attr); return; }
      var inst = p.getAttribute(h.get());
      if (!inst) { console.error('[心火炉] 玩家缺少属性：' + attr); return; }
      var id = RL.parse('liandong:hearth_' + suffix);
      if (amount === 0) inst['removeModifier(net.minecraft.resources.ResourceLocation)'](id);
      else inst.addOrReplacePermanentModifier(new Modifier(id, amount,
        op === 'add_value' ? Op.ADD_VALUE : Op.ADD_MULTIPLIED_BASE));
    }
    BRANCHES.forEach(function (key) {
      var branch = cfg.branches[key], n = level(p, key);
      n = Number(CombatRules.hearthLevel(p, n));
      write(branch.attr, key, effect(key, n), branch.op);
      branch.nodes.forEach(function (node) {
        write(node.attr, key + '_n' + node.level, n >= Number(node.level) ? Number(node.amount) : 0, node.op);
      });
    });
    if (p.getHealth() > p.getMaxHealth()) p.setHealth(p.getMaxHealth());
  }
  function invest(p, branch) {
    if (BRANCHES.indexOf(branch) < 0) return '未知的心火方向';
    var lv = Number(LDLevel.level(p)), min = Number(cfg.min_level);
    if (lv < min) return '火候 ' + min + ' 开炉，还差 ' + (min - lv) + ' 级';
    var n = level(p, branch), need = cost(n + 1), held = tinder(p);
    if (Number(CombatRules.hearthLevel(p, n + 1)) < n + 1)
      return '本阶暂不开放更多心火投资；已有投资保留，晋升到开放阶段后恢复。';
    if (held < need) return '火种不足：需要 ' + need + '，背包有 ' + held;
    var root = p.persistentData.getCompound('ld_hearth').copy();
    root.putInt(branch, n + 1);
    var inv = p.getInventory(), remaining = need;
    for (var i = 0; i < 36 && remaining > 0; i++) {
      var stack = inv.getItem(i);
      if (stack.isEmpty() || String(stack.id) !== 'kubejs:tinder') continue;
      var take = Math.min(remaining, Number(stack.getCount()));
      stack.shrink(take); remaining -= take;
    }
    p.persistentData.put('ld_hearth', root);
    apply(p);
    return null;
  }
  return {cfg: cfg, BRANCHES: BRANCHES, level: level, cost: cost, effect: effect, tinder: tinder, invest: invest, apply: apply};
})();

PlayerEvents.loggedIn(e => LDHearth.apply(e.player));
PlayerEvents.respawned(e => LDHearth.apply(e.player));
BlockEvents.rightClicked('kubejs:hearth', function (e) {
  if (String(e.hand) !== 'MAIN_HAND') return;
  try { LDGui.open(e.player, 'hearth'); }
  catch (err) { console.error('[心火炉] 打开失败：' + err); }
  // cancel 抛 EventExit，必须先完成开屏，最后取消方块原交互。
  e.cancel();
});
