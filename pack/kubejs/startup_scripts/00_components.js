// 中间件与讨伐印记、令牌，材质复用已入包资源。
StartupEvents.registry('item', event => {
  // 独立身份，不加入下界之星标签；补发不能成为配方材料来源。
  event.create('server_menu').displayName('联动菜单').texture('minecraft:item/nether_star');
  event.create('sealed_component').displayName('蜡封机械组件').texture('create:item/brass_hand');
  event.create('resonant_mechanism').displayName('共鸣精密构件').texture('create:item/precision_mechanism');
  event.create('mark_bone').displayName('骸骨印记').texture('minecraft:item/bone_meal');
  event.create('mark_rot').displayName('腐朽印记').texture('minecraft:item/rotten_flesh');
  event.create('mark_void').displayName('虚空印记').texture('minecraft:item/ender_pearl');
  event.create('token_bone').displayName('骸骨讨伐令').texture('minecraft:item/bone').rarity('rare');
  event.create('token_rot').displayName('腐朽讨伐令').texture('minecraft:item/fermented_spider_eye').rarity('rare');
  event.create('token_void').displayName('虚空讨伐令').texture('minecraft:item/ender_eye').rarity('rare');
  event.create('epoch_relic_1').displayName('初纪遗物·烬心').texture('minecraft:item/nether_star').maxStackSize(1);
  event.create('tinder').displayName('火种').texture('minecraft:item/blaze_powder')
    .tooltip(Text.translate('item.kubejs.tinder.desc'));
});

StartupEvents.registry('block', event => {
  // 本包 KubeJS 的全表面纹理入口是 texture，自动生成 cube_all 模型。
  event.create('hearth').displayName('心火炉').stoneSoundType().hardness(3.5)
    .requiresTool(true).lightLevel(0.8).texture('minecraft:block/magma')
    .tagBlock('minecraft:mineable/pickaxe');
});
