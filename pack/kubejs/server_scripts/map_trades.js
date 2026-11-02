// D&T 4.4.4 的 wander_add_map 引用了不存在的 choose_wander。
// 本整合包用精确交互对象承接该入口，沿用包内真实酒馆地图表和14绿宝石+指南针价格。
// 每个流浪商人只加一次；不依赖最近实体选择器，避免把货物加给旁边另一位商人。
var liandongWanderingMaps = function(target) {
  if (String(target.type) !== 'minecraft:wandering_trader' || target.tags.contains('liandong_maps')) return false;
  target.server.runCommandSilent('execute as ' + target.uuid + ' at @s run function nova_structures:add_trade');
  target.addTag('liandong_maps');
  return true;
};

// 箱子和制图师共用原生探索地图表。找不到未探索结构时，原版会返回普通地图；
// 普通地图不能上架，且不写成功标记，后续仍可重试。没有每 tick 搜索。
var LDTierMaps = {
  generate: function(level, origin, tier) {
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
    var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
    var Builder = Java.loadClass('net.minecraft.world.level.storage.loot.LootParams$Builder');
    var Params = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParams');
    var Sets = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParamSets');
    var key = RK.create(Registries.LOOT_TABLE, RL.parse('liandong:tier/map_tier_' + tier));
    // 从注册表取真实条目；getLootTable 的缺省 EMPTY 不能靠 Rhino 包装对象的 === 判断。
    var registry = level.getServer().reloadableRegistries().get().registryOrThrow(Registries.LOOT_TABLE);
    var table = registry.getHolderOrThrow(key).value();
    var params = new Builder(level).withParameter(Params.ORIGIN, origin).create(Sets.CHEST);
    // 商店只取本表的地图，不执行全局掉落修饰器（箱子仍沿用正常掉落流程）。
    // Raw 仍完整执行 exploration_map / set_name；仅绕过表外的额外掉落修改。
    var maps = [];
    table.getRandomItemsRaw(params, stack => maps.push(stack));
    return maps;
  },
  located: function(stack) {
    var Items = Java.loadClass('net.minecraft.world.item.Items');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var RedX = Java.loadClass('net.minecraft.world.level.saveddata.maps.MapDecorationTypes').RED_X;
    if (!stack.is(Items.FILLED_MAP) || stack.get(Components.MAP_ID) == null) return false;
    var marks = stack.get(Components.MAP_DECORATIONS);
    if (marks == null) return false;
    var it = marks.decorations().values().iterator();
    while (it.hasNext()) if (it.next().type().is(RedX)) return true;
    return false;
  },
  addCartographer: function(target) {
    if (String(target.type) !== 'minecraft:villager' || target.tags.contains('liandong_tier_2_map')) return false;
    var Professions = Java.loadClass('net.minecraft.world.entity.npc.VillagerProfession');
    var data = target.getVillagerData();
    if (!data.getProfession().equals(Professions.CARTOGRAPHER) || data.getLevel() < 3 || target.isBaby()) return false;
    var maps = LDTierMaps.generate(target.level, target.position(), 2);
    var map = null;
    for (var i = 0; i < maps.length; i++) {
      if (LDTierMaps.located(maps[i])) { map = maps[i]; break; }
    }
    if (map == null) return false;
    var Cost = Java.loadClass('net.minecraft.world.item.trading.ItemCost');
    var Offer = Java.loadClass('net.minecraft.world.item.trading.MerchantOffer');
    var Items = Java.loadClass('net.minecraft.world.item.Items');
    var Optional = Java.loadClass('java.util.Optional');
    // 沿用既有地图价格：14 绿宝石＋指南针；12 次库存，补货沿用原版村民。
    var offer = new Offer(new Cost(Items.EMERALD, 14), Optional.of(new Cost(Items.COMPASS)), map.copy(), 12, 10, 0.2);
    target.getOffers().add(offer);
    target.addTag('liandong_tier_2_map');
    return true;
  }
};
ItemEvents.entityInteracted(event => {
  if (!event.level.isClientSide()) {
    liandongWanderingMaps(event.target);
    LDTierMaps.addCartographer(event.target);
  }
});

