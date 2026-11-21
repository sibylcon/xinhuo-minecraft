// 十阶穿戴门禁：策略与受控物品清单统一从 LDAccess 读取，原生装备槽、每tick/受伤/重生钩子由兼容模组纯 Java 处理。
var XHEquipmentBridge = Java.loadClass('cn.xinhuo.compat.EquipmentAccess');
var XHEquipmentPolicy = Java.loadClass('java.util.function.BiPredicate');
var XHRestrictedIds = new (Java.loadClass('java.util.ArrayList'))();
(LDAccess.cfg.items || []).forEach(function(rule) {
  if (!rule || Number(rule.required_stage) <= 0 || !Array.isArray(rule.ids)) return;
  rule.ids.forEach(function(id) { XHRestrictedIds.add(String(id)); });
});
XHEquipmentBridge.installRestrictedIds(XHRestrictedIds);
XHEquipmentBridge.install(new XHEquipmentPolicy({test: function(player, stack) {
  return LDAccess.allowed(player, LDAccess.itemStage(stack));
}}));
