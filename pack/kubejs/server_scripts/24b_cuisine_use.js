// 完成使用后仅补充饱和度；不更改原食物或 Finish 的结果物品（含容器）。
var LDCuisineUse = (() => {
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Objects = Java.loadClass('java.util.Objects');
  var ids = {};
  LDSkills.cfg.cuisine_growth.routes.forEach(route => route.targets.forEach(row => { ids[row.id] = true; }));
  function bonus(effective) { return Math.min(1, Math.floor(Math.max(0, effective) / 5) * 0.25); }
  function finished(e) {
    var p = e.getEntity();
    if (!(p instanceof ServerPlayer) || p instanceof FakePlayer || p.isCreative() || p.isSpectator()) return;
    var server = p.getServer();
    var pUuid = typeof p.getUUID === 'function' ? p.getUUID() : p.uuid;
    if (!server || !Objects.equals(server.getPlayerList().getPlayer(pUuid), p)) return;
    if (!ids[String(e.getItem().id)]) return;
    var extra = bonus(LDSkills.effectiveLevel(p, 'cuisine'));
    if (extra <= 0) return;
    var food = p.getFoodData(), current = Number(food.getSaturationLevel());
    // 饱和不超过当前饥饿值，也不把已有超过该值的饱和度削低。
    var next = Math.max(current, Math.min(Number(food.getFoodLevel()), current + extra));
    if (next > current) food.setSaturation(next);
  }
  return {bonus:bonus, finished:finished};
})();
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingEntityUseItemEvent$Finish'), e => LDCuisineUse.finished(e));
