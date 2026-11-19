// T2 物品说明：故事最多两行，机制数字另起一行深灰（总设计第 8 节）。数字与 T0b 实测一致：热汤 12000 tick = 10 分钟。
// Y2：自制物品两行说明，文字出自 docs/改造/Y0-走查.md 第二节
ItemEvents.modifyTooltips(e => {
  e.add('immersive_aircraft:airship', [Text.darkGray('货运换型只接受默认组件飞艇；先取回货物、燃料和升级'), Text.darkGray('旧机取空仍不能合成时，保留旧机使用，另制干净飞艇')]);
  e.add('#liandong:warming_meals', [Text.darkGray('吃下去身上暖和，10 分钟')]);
e.add('apotheosis:mysterious_scrap_metal', [Text.darkGray('副手拿着，主手拿武器或盔甲，蹲下右键锻造台：淬炼 +1～+3')]);
e.add('apotheosis:timeworn_fabric', [Text.darkGray('淬炼 +4～+6 用它；+6 起失败会退一级')]);
e.add('apotheosis:luminous_crystal_shard', [Text.darkGray('淬炼 +7～+9 用它；+9 失败还会崩口子')]);
e.add('apotheosis:arcane_sands', [Text.darkGray('淬炼 +10 用它')]);
// Y2：11 个自制物品两行＋纪元四料一行
e.add('kubejs:tinder', [Text.darkGray('从哪来：灌注室注金锭；加压反应室转圆石64'), Text.darkGray('拿来干嘛：多余材料炼它，投心火炉')]);
e.add('kubejs:hearth', [Text.darkGray('从哪来：黑石砖5+黄铜机壳+魔源宝石2+高炉'), Text.darkGray('拿来干嘛：火候60后投火种加属性')]);
e.add('kubejs:sealed_component', [Text.darkGray('从哪来：Create压实：皮革+蜡+铁板'), Text.darkGray('拿来干嘛：合沉浸飞机引擎等机器')]);
e.add('kubejs:resonant_mechanism', [Text.darkGray('从哪来：加热搅拌：精密构件2+首领料+魔源宝石'), Text.darkGray('拿来干嘛：合Mek终极电路')]);
e.add('kubejs:mark_bone', [Text.darkGray('从哪来：亲手杀骷髅，25%掉'), Text.darkGray('拿来干嘛：凑6个合骨Ⅰ门珍珠')]);
e.add('kubejs:mark_rot', [Text.darkGray('从哪来：亲手杀僵尸，25%掉'), Text.darkGray('拿来干嘛：凑6个合腐Ⅰ门珍珠')]);
e.add('kubejs:mark_void', [Text.darkGray('从哪来：亲手杀虚空族怪，50%掉'), Text.darkGray('拿来干嘛：凑6个合末影Ⅰ门珍珠')]);
e.add('kubejs:token_bone', [Text.darkGray('从哪来：骨Ⅰ门打完给'), Text.darkGray('拿来干嘛：4块合镶孔符石')]);
e.add('kubejs:token_rot', [Text.darkGray('从哪来：腐Ⅰ门打完给'), Text.darkGray('拿来干嘛：4块换遗物经验瓶4瓶')]);
e.add('kubejs:token_void', [Text.darkGray('从哪来：末影Ⅰ门打完给'), Text.darkGray('拿来干嘛：4块换陈旧布匹4块')]);
e.add('kubejs:epoch_relic_1', [Text.darkGray('从哪来：终极门三首领打完掉'), Text.darkGray('拿来干嘛：装进纪元遗物饰品槽改打法')]);
e.add('create:precision_mechanism', [Text.darkGray('初纪终极门要 2 个')]);
e.add('irons_spellbooks:arcane_ingot', [Text.darkGray('初纪终极门要 2 个')]);
e.add('farmersdelight:steak_and_potatoes', [Text.darkGray('初纪终极门要 2 个')]);
e.add('cataclysm:ignitium_ingot', [Text.darkGray('初纪终极门要 1 个')]);
});
