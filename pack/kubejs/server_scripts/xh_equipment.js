// 首段四件钻石甲：策略统一读取 LDAccess，原生装备槽及真实脱装由兼容桥接处理。
var XHEquipmentBridge = Java.loadClass('cn.xinhuo.compat.EquipmentAccess');
var XHEquipmentPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
var XHEquipmentFake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
var XHEquipmentPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
var XHEquipmentPolicy = Java.loadClass('java.util.function.BiPredicate');
XHEquipmentBridge.install(new XHEquipmentPolicy({test: function(player, stack) {
  return LDAccess.allowed(player, LDAccess.itemStage(stack));
}}));
NativeEvents.onEvent(XHEquipmentPriority.HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.tick.PlayerTickEvent$Pre'), e => {
    var player = e.getEntity();
    if (player instanceof XHEquipmentPlayer && !(player instanceof XHEquipmentFake)) XHEquipmentBridge.reconcile(player);
  });
// 直接装备后同 tick 受伤时，先执行真实退装再进入原生护甲和附魔减伤。
NativeEvents.onEvent(XHEquipmentPriority.HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent'), e => {
    var player = e.getEntity();
    if (player instanceof XHEquipmentPlayer && !(player instanceof XHEquipmentFake)) XHEquipmentBridge.reconcile(player);
  });
NativeEvents.onEvent(XHEquipmentPriority.HIGHEST,
  Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$Clone'), e => {
    var oldPlayer = e.getOriginal(), newPlayer = e.getEntity();
    if (oldPlayer instanceof XHEquipmentPlayer && newPlayer instanceof XHEquipmentPlayer)
      XHEquipmentBridge.copyOnClone(oldPlayer, newPlayer);
  });
