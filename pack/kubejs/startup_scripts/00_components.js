// 中间件与讨伐印记、令牌，材质复用已入包资源。
StartupEvents.registry('item', event => {
  event.create('sealed_component').displayName('蜡封机械组件').texture('create:item/brass_hand');
  event.create('resonant_mechanism').displayName('共鸣精密构件').texture('create:item/precision_mechanism');
  event.create('mark_bone').displayName('骸骨印记').texture('minecraft:item/bone_meal');
  event.create('mark_rot').displayName('腐朽印记').texture('minecraft:item/rotten_flesh');
  event.create('mark_void').displayName('虚空印记').texture('minecraft:item/ender_pearl');
  event.create('token_bone').displayName('骸骨讨伐令').texture('minecraft:item/bone').rarity('rare');
  event.create('token_rot').displayName('腐朽讨伐令').texture('minecraft:item/fermented_spider_eye').rarity('rare');
  event.create('token_void').displayName('虚空讨伐令').texture('minecraft:item/ender_eye').rarity('rare');
  event.create('epoch_relic_1').displayName('初纪遗物·烬心').texture('minecraft:item/nether_star').maxStackSize(1);
});
