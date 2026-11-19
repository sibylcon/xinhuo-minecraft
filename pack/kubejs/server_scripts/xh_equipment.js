// 首段四件钻石甲：策略统一读取 LDAccess，原生装备槽、每tick/受伤/重生钩子由兼容模组纯 Java 处理。
var XHEquipmentBridge = Java.loadClass('cn.xinhuo.compat.EquipmentAccess');
var XHEquipmentPolicy = Java.loadClass('java.util.function.BiPredicate');
XHEquipmentBridge.install(new XHEquipmentPolicy({test: function(player, stack) {
  return LDAccess.allowed(player, LDAccess.itemStage(stack));
}}));
