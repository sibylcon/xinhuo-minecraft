// D&T 4.4.4 的 wander_add_map 引用了不存在的 choose_wander。
// 本整合包用精确交互对象承接该入口，沿用包内真实酒馆地图表和14绿宝石+指南针价格。
// 每个流浪商人只加一次；不依赖最近实体选择器，避免把货物加给旁边另一位商人。
var liandongWanderingMaps = function(target) {
  if (String(target.type) !== 'minecraft:wandering_trader' || target.tags.contains('liandong_maps')) return false;
  target.server.runCommandSilent('execute as ' + target.uuid + ' at @s run function nova_structures:add_trade');
  target.addTag('liandong_maps');
  return true;
};
ItemEvents.entityInteracted(event => {
  if (!event.level.isClientSide()) liandongWanderingMaps(event.target);
});

// 制图师提供基础探路图；档位地图的结构定位由战利品表生成。
VillagerTradesEvent.addTrades(event => {
  event.addTrade('minecraft:cartographer', 3,
    [Item.of('minecraft:emerald', 14), Item.of('minecraft:compass')],
    Item.of('minecraft:map').withName('档2探路图'));
});
