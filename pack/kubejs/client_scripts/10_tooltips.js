// T2 物品说明：故事最多两行，机制数字另起一行深灰（总设计第 8 节）。数字与 T0b 实测一致：热汤 12000 tick = 10 分钟。
ItemEvents.modifyTooltips(e => {
  e.add('#liandong:warming_meals', [Text.darkGray('吃下去身上暖和，10 分钟')]);
e.add('apotheosis:mysterious_scrap_metal', [Text.darkGray('副手拿着，主手拿武器或盔甲，蹲下右键锻造台：淬炼 +1～+3')]);
e.add('apotheosis:timeworn_fabric', [Text.darkGray('淬炼 +4～+6 用它；+6 起失败会退一级')]);
e.add('apotheosis:luminous_crystal_shard', [Text.darkGray('淬炼 +7～+9 用它；+9 失败还会崩口子')]);
e.add('apotheosis:arcane_sands', [Text.darkGray('淬炼 +10 用它')]);
});
