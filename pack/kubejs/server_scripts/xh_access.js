// 首段使用端权限。设备持续生产与未证入口由对应卡补证。
var LDAccess = (() => {
  var cfg = JsonIO.read('kubejs/config/liandong_access.json');
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var TriState = Java.loadClass('net.neoforged.neoforge.common.util.TriState');
  var ServerMenus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
  var requiredByItem = {};
  cfg.items.forEach(rule => rule.ids.forEach(id => {
    requiredByItem[id] = Math.max(requiredByItem[id] || 0, Number(rule.required_stage));
  }));

  function itemStage(stack) {
    return stack && !stack.isEmpty() ? requiredByItem[String(stack.id)] || 0 : 0;
  }
  function allowed(p, required) {
    if (required === 0) return true;
    if (!(p instanceof ServerPlayer) || p instanceof FakePlayer) return false;
    var base = LDLevel.stage(p);
    // 维护固定关闭；接口异常或返回不等于原阶位均沿用原资格。
    try {
      if (typeof XHMaintenance !== 'undefined') {
        var result = XHMaintenance.resolve({enabled:false, baseStage:base});
        if (result && result.status === 'DISABLED' && result.stage === base) return result.stage >= required;
      }
    } catch (err) { /* 保留原规则 */ }
    return base >= required;
  }
  function reject(e, required, player) {
    var p = player || e.getEntity();
    if (allowed(p, required)) return;
    e.setCanceled(true);
    if (p instanceof ServerPlayer && !(p instanceof FakePlayer))
      p.displayClientMessage(Text.of('§c此物蕴含【' + LDLevel.cfg.stage_names[required] + '】之力，火候未至尚难驾驭 §7(薪火仪可查晋升条件)').red(), true);
  }
  function rightBlock(e) {
    var p = e.getEntity();
    if (!(p instanceof ServerPlayer)) return;
    var held = itemStage(e.getItemStack());
    var target = requiredByItem[String(p.serverLevel().getBlock(e.getPos()).id)] || 0;
    var workshop = target > 0 && typeof XHWorkshop !== 'undefined' &&
      XHWorkshop.sharedInteraction(p, p.serverLevel().getBlockEntity(e.getPos()));
    if (!allowed(p, target) && !workshop) {
      reject(e, target);
      return;
    }
    if (!allowed(p, held)) {
      // 普通设施仍走原生交互，只禁止手持物品的 useOn/放置。
      e.setUseItem(TriState.FALSE);
      var menuBefore = ServerMenus.containerId(p);
      p.server.scheduleInTicks(1, () => {
        if (ServerMenus.containerId(p) === menuBefore && !(p instanceof FakePlayer))
          p.displayClientMessage(Text.of('§c此物蕴含【' + LDLevel.cfg.stage_names[held] + '】之力，火候未至尚难驾驭 §7(薪火仪可查晋升条件)').red(), true);
      });
    }
  }
  function rightItem(e) {
    if (e.getEntity() instanceof ServerPlayer) reject(e, itemStage(e.getItemStack()));
  }
  function attack(e) {
    var p = e.getEntity();
    if (p instanceof ServerPlayer) reject(e, itemStage(p.getMainHandItem()));
  }
  function breakBlock(e) {
    var p = e.getPlayer();
    if (p instanceof ServerPlayer) reject(e, itemStage(p.getMainHandItem()), p);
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
    rightBlock: rightBlock, rightItem: rightItem, attack: attack, breakBlock: breakBlock, iron: iron, ars: ars};
})();
var LDAccessPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock'), e => LDAccess.rightBlock(e));
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickItem'), e => LDAccess.rightItem(e));
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.player.AttackEntityEvent'), e => LDAccess.attack(e));
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$LeftClickBlock'), e => {
    if (String(e.getAction()) === 'START') LDAccess.attack(e);
  });
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.level.BlockEvent$BreakEvent'), e => LDAccess.breakBlock(e));
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('io.redspace.ironsspellbooks.api.events.SpellPreCastEvent'), e => LDAccess.iron(e));
NativeEvents.onEvent(LDAccessPriority.HIGHEST,
  Java.loadClass('com.hollingsworth.arsnouveau.api.event.SpellCastEvent'), e => LDAccess.ars(e));
