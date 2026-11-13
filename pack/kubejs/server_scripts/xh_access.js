// 首段使用端权限。设备持续生产与未证入口由对应卡补证。
var LDAccess = (() => {
  var cfg = JsonIO.read('kubejs/config/liandong_access.json');
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var requiredByItem = {};
  cfg.items.forEach(rule => rule.ids.forEach(id => {
    requiredByItem[id] = Math.max(requiredByItem[id] || 0, Number(rule.required_stage));
  }));

  function itemStage(stack) {
    return stack && !stack.isEmpty() ? requiredByItem[String(stack.id)] || 0 : 0;
  }
  function allowed(p, required) {
    return required === 0 || (p instanceof ServerPlayer && !(p instanceof FakePlayer) && LDLevel.stage(p) >= required);
  }
  function reject(e, required) {
    var p = e.getEntity();
    if (allowed(p, required)) return;
    e.setCanceled(true);
    if (p instanceof ServerPlayer && !(p instanceof FakePlayer))
      p.displayClientMessage(Text.of('需要文明' + LDLevel.cfg.stage_names[required] + '，可先持有，晋升后使用。').red(), true);
  }
  function rightBlock(e) {
    var p = e.getEntity();
    if (!(p instanceof ServerPlayer)) return;
    var held = itemStage(e.getItemStack());
    var target = requiredByItem[String(p.serverLevel().getBlock(e.getPos()).id)] || 0;
    reject(e, Math.max(held, target));
  }
  function rightItem(e) {
    if (e.getEntity() instanceof ServerPlayer) reject(e, itemStage(e.getItemStack()));
  }
  function attack(e) {
    var p = e.getEntity();
    if (p instanceof ServerPlayer) reject(e, itemStage(p.getMainHandItem()));
  }
  function iron(e) {
    if (!(e.getEntity() instanceof ServerPlayer) || e.getEntity() instanceof FakePlayer) return;
    var rule = cfg.iron_spells[String(e.getSpellId())];
    if (rule) reject(e, Number(rule.required_stage));
  }
  function ars(e) {
    if (!(e.getEntity() instanceof ServerPlayer) || e.getEntity() instanceof FakePlayer || e.context.castingTile) return;
    var required = itemStage(e.context.getCasterTool());
    e.spell.unsafeList().forEach(part => {
      var rule = cfg.ars_parts[String(part.getRegistryName())];
      if (rule) required = Math.max(required, Number(rule.required_stage));
    });
    reject(e, required);
  }
  return {cfg: cfg, allowed: allowed, itemStage: itemStage,
    rightBlock: rightBlock, rightItem: rightItem, attack: attack, iron: iron, ars: ars};
})();
var LDAccessPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock'), e => LDAccess.rightBlock(e));
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickItem'), e => LDAccess.rightItem(e));
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.player.AttackEntityEvent'), e => LDAccess.attack(e));
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('io.redspace.ironsspellbooks.api.events.SpellPreCastEvent'), e => LDAccess.iron(e));
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('com.hollingsworth.arsnouveau.api.event.SpellCastEvent'), e => LDAccess.ars(e));
