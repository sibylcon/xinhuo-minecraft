// H7b 灵萤：完成记录直接复用等级系统的一次性条目，避免两份进度漂移。
var LDHubTreasure = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hub_treasure.json')));
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var Modifier = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
  var Op = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
  var modifier = RL.fromNamespaceAndPath('liandong', 'hub_treasure');
  function awardId(point) { return cfg.award_prefix + ('0' + point.id).slice(-2); }
  function found(p, point) { return p.persistentData.getCompound('ld_level_awards').getBoolean(awardId(point)); }
  function progress(p, island) {
    var total = 0, done = 0;
    cfg.points.forEach(point => {
      if (island && point.island !== island) return;
      total++; if (found(p, point)) done++;
    });
    return {done: done, total: total};
  }
  function apply(p) {
    var n = progress(p).done, amount = 0;
    cfg.milestones.forEach(m => { if (n >= m) amount += cfg.health_per; });
    var inst = p.getAttribute(Reg.ATTRIBUTE.getHolder(RL.parse('minecraft:generic.max_health')).get());
    if (!inst) return;
    if (amount === 0) inst['removeModifier(net.minecraft.resources.ResourceLocation)'](modifier);
    else inst.addOrReplacePermanentModifier(new Modifier(modifier, amount, Op.ADD_VALUE));
    if (p.getHealth() > p.getMaxHealth()) p.setHealth(p.getMaxHealth());
  }
  function pickup(p, point) {
    if (!LDHub.isHub(p) || found(p, point)) return false;
    var xp = LDLevel.award(p, awardId(point));
    if (xp <= 0) return false;
    var n = progress(p).done;
    apply(p);
    p.tell(Text.gold('找到第 ' + n + '/' + cfg.points.length + ' 只灵萤！').append(Text.green(' +' + xp + ' 探索经验')));
    if (cfg.milestones.indexOf(n) >= 0) p.tell(Text.green('灵萤的祝福：最大生命 +' + cfg.health_per + '！'));
    else {
      var next = cfg.milestones.filter(m => m > n);
      if (next.length) p.tell(Text.gray('再找 ' + (next[0] - n) + ' 只灵萤，最大生命 +' + cfg.health_per));
    }
    if (n === cfg.points.length) p.tell(Text.gold('全城灵萤找齐了！每座岛都留下了你的足迹。'));
    var name = String(p.getGameProfile().getName());
    p.server.runCommandSilent('execute at ' + name + ' run playsound minecraft:entity.experience_orb.pickup player ' + name + ' ~ ~ ~ 0.7 1.4');
    LDHub.tel('treasure', name, point.id + ' ' + n + '/' + cfg.points.length);
    return true;
  }
  function tick(p, show) {
    // 每两 tick 判距离，正常疾跑不会跨过拾取球；粒子每半秒仅发给该玩家。
    if (!LDHub.isHub(p) || p.isSpectator()) return;
    var name = String(p.getGameProfile().getName());
    cfg.points.forEach(point => {
      if (found(p, point)) return;
      var x = point.x + 0.5, y = point.y + 0.5, z = point.z + 0.5;
      var dx = p.getX() - x, dy = p.getY() - point.y, dz = p.getZ() - z;
      var distance = dx * dx + dy * dy + dz * dz;
      if (distance <= cfg.radius * cfg.radius) pickup(p, point);
      else if (show && distance <= cfg.show * cfg.show)
        p.server.runCommandSilent('execute in liandong:hub run particle minecraft:end_rod ' + x + ' ' + y + ' ' + z + ' 0.12 0.18 0.12 0.01 3 force ' + name);
    });
  }
  return {cfg: cfg, awardId: awardId, found: found, progress: progress, apply: apply, pickup: pickup, tick: tick};
})();
ServerEvents.loaded(e => {
  var phase = 0;
  e.server.scheduleRepeatingInTicks(2, function () {
    phase = (phase + 1) % 5;
    e.server.players.forEach(p => LDHubTreasure.tick(p, phase === 0));
  });
});
PlayerEvents.loggedIn(e => LDHubTreasure.apply(e.player));
PlayerEvents.respawned(e => LDHubTreasure.apply(e.player));
