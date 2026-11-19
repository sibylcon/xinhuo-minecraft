// 高塔回响灯借用安装版暮色森林余烬灯贴图；能力在服务端实现。
StartupEvents.registry('item', event => {
  event.create('tower_echo_lantern').displayName('高塔回响灯').maxStackSize(1)
    .texture('twilightforest:item/lamp_of_cinders')
    .tooltip(Text.of('主手右键探知；潜行右键切换勘敌/寻回'))
    .tooltip(Text.of('副手普通火炬浆果：有结果消耗1；冷却30秒'))
    .tooltip(Text.of('寻回不证明物品归属；只显示附近已加载目标'));
});
