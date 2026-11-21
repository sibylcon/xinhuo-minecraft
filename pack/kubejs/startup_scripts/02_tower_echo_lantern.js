// 高塔回响灯借用安装版暮色森林余烬灯贴图；能力在服务端实现。
StartupEvents.registry('item', event => {
  event.create('tower_echo_lantern').displayName('高塔回响灯').maxStackSize(1)
    .texture('twilightforest:item/lamp_of_cinders')
    .tooltip(Text.of('§7主手右键探知；潜行右键切换勘敌/寻回'))
    .tooltip(Text.of('§7副手备妥火炬浆果，探知成功时耗 1 枚（冷却 30 秒）'))
    .tooltip(Text.of('§e用途：感应附近生灵或散落遗物的大致方位'));
});
