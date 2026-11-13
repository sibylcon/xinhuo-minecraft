# R1 冒险旅程提示复核

Codex · 11-11 · 静态复核。经验读取路径为 pack/kubejs/server_scripts/27_level.js 第24、55、268行。按个人原生进度完成状态计一次经验，无建议阶门槛。

## 表格统一口径

以下口径仅解释11-11原复核，不是本轮新增验证；各行结论保持原样。
- **定义未核**：配置已接角色经验计算；缺本行“条目”ID对应的原版或模组进度定义，名称与完成动作未核。表内短语“定义未核（见统一口径）”均指此完整限制，不表示该进度存在或玩法已通过。
- **同意（真，静）**：该行列出的条件目标、标题、经验与单组 OR 一致；仅原文静态核对，实际注册、生成及触发未实测。

| 条目 | 原提示 | 结论 | 证据 |
|---|---|---|---|
| `minecraft:story/upgrade_tools` | 获得石镐，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:story/smelt_iron` | 获得铁锭，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:story/iron_tools` | 获得铁镐，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:story/obtain_armor` | 获得铁甲，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:adventure/kill_a_mob` | 击败一只怪物，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:story/deflect_arrow` | 用盾牌挡住弹射物，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:husbandry/plant_seed` | 种下第一株作物，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:husbandry/fishy_business` | 钓起一条鱼，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:husbandry/tame_an_animal` | 驯服一只动物，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:husbandry/breed_an_animal` | 繁殖一对动物，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:husbandry/safely_harvest_honey` | 安全采收蜂蜜，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:adventure/sleep_in_bed` | 在床上入睡，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/craft_knife` | 获得一把厨刀，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/place_campfire` | 放下营火，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/place_cooking_pot` | 放下厨锅，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/place_skillet` | 放下煎锅，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/use_cutting_board` | 使用砧板，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/use_skillet` | 吃一份煎锅料理，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/harvest_straw` | 获得稻草，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/get_fd_seed` | 获得农夫作物种子，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/plant_rice` | 种下水稻，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `create:andesite_alloy` | 获得安山合金，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `create:water_wheel` | 使用水车供能，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `cold_sweat:insulate_armor` | 为衣物加装保温材料，经验 25 | 未核 | 定义未核（见统一口径）。 |
| `liandong:journey/door` | 放下木门，经验 25 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/door.json` 的条件目标为 `minecraft:oak_door、minecraft:spruce_door、minecraft:birch_door、minecraft:jungle_door、minecraft:acacia_door、minecraft:dark_oak_door、minecraft:mangrove_door、minecraft:cherry_door、minecraft:bamboo_door、minecraft:crimson_door、minecraft:warped_door`。 |
| `liandong:journey/barrel` | 放下木桶，经验 25 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/barrel.json` 的条件目标为 `minecraft:barrel`。 |
| `liandong:journey/furnace` | 放下熔炉，经验 25 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/furnace.json` 的条件目标为 `minecraft:furnace`。 |
| `liandong:journey/backpack` | 获得基础背包，经验 25 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/backpack.json` 的条件目标为 `sophisticatedbackpacks:backpack`。 |
| `liandong:journey/waterskin` | 获得装水的水袋，经验 25 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/waterskin.json` 的条件目标为 `cold_sweat:filled_waterskin`。 |
| `liandong:journey/bread` | 获得面包，经验 25 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/bread.json` 的条件目标为 `minecraft:bread`。 |
| `create:andesite_casing` | 制作安山机壳，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:hand_crank_000` | 转动手摇曲柄直至耗尽饥饿值，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:millstone` | 使用磨石，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:mechanical_press` | 使用机械压力机，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:mechanical_mixer` | 使用动力搅拌器，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:encased_fan` | 使用鼓风机，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:fan_processing` | 用气流加工物品，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:belt` | 建设传送带，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:chute` | 使用溜槽，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:funnel` | 使用漏斗，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:saw_processing` | 用锯加工材料，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:deployer` | 使用机械手，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:mechanical_pump_0` | 使用动力泵，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:glass_pipe` | 制作透明流体管道，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:water_supply` | 接入无限水源，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:spout` | 使用注液器，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:drain` | 使用分液池，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:windmill` | 使用风车，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:stressometer` | 查看应力网络，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:shifting_gears` | 调整传动齿轮，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:super_glue` | 用强力胶组装结构，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:copper_casing` | 制作铜机壳，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:wrench_goggles` | 获得扳手与工程师护目镜，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `create:rose_quartz` | 获得玫瑰石英，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:novice_spell_book` | 获得新手法术书，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:imbuement_chamber` | 获得灌注室，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:source_jar` | 获得魔源罐，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:magebloom_crop` | 获得魔艺花种子，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:ritual_brazier` | 获得仪式火盆，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:enchanting_apparatus` | 获得附魔装置，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:starby_charm` | 获得星宝石兽护符，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:whirlisprig_charm` | 获得旋风花护符，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:wixie_charm` | 获得维克精护符，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:amethyst_golem_charm` | 获得紫水晶魔像护符，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:potion_jar` | 获得药水罐，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:potion_flask` | 获得药水瓶，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:warp_scroll` | 获得传送卷轴，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:familiar` | 结契一位使魔，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:lesser_air_focus` | 获得初级风之焦点，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:lesser_earth_focus` | 获得初级地之焦点，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:lesser_fire_focus` | 获得初级火之焦点，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:lesser_water_focus` | 获得初级水之焦点，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `irons_spellbooks:irons_spellbooks/make_inscription_table` | 获得誊写台，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `irons_spellbooks:irons_spellbooks/ink_root` | 获得魔法墨水，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `irons_spellbooks:irons_spellbooks/spell_book_equip` | 装备法术书，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `irons_spellbooks:irons_spellbooks/spell_book_iron` | 获得铁质法术书，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/place_organic_compost` | 放下有机堆肥，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/get_rich_soil` | 获得沃土，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/place_feast` | 放下盛宴，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `farmersdelight:main/eat_nourishing_food` | 获得滋养效果，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `herbalbrews:main/place_tea_kettle` | 放下茶壶，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `herbalbrews:main/let_it_dry` | 放下茶叶晾晒，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `herbalbrews:main/let_it_dry_2` | 获得干红茶，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `herbalbrews:main/drink_coffee` | 喝一杯咖啡，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:story/lava_bucket` | 取得熔岩桶，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:story/form_obsidian` | 获得黑曜石，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:story/mine_diamond` | 获得钻石，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `minecraft:story/enchant_item` | 给物品附魔，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `cold_sweat:use_hearth` | 使用温控炉，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `brewinandchewin:main/brew_drink` | 获得发酵饮品，经验 35 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:metallurgic_infuser` | 获得冶金灌注机，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:infused_alloy` | 获得灌注合金，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:basic_control_circuit` | 获得基础控制电路，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:steel_ingot` | 获得钢锭，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:steel_casing` | 获得钢制机壳，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:enricher` | 获得富集仓，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:purification_chamber` | 获得净化仓，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:factory` | 获得工厂，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:energy_cube` | 获得能量立方，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:energy_transport` | 获得通用线缆，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:item_transport` | 获得物流管道，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:fluid_transport` | 获得机械管道，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:chemical_transport` | 获得加压管道，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:fluid_tank` | 获得流体储罐，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:chemical_tank` | 获得化学品储罐，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:configurator` | 获得配置器，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:pump` | 获得电动泵，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:sawmill` | 获得精密锯木机，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:logistical_sorter` | 获得物流分拣机，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:advanced_control_circuit` | 获得高级控制电路，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:reinforced_alloy` | 获得强化合金，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:installer` | 获得工厂安装器，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:infusing_efficiency` | 提高灌注利用率，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:alloy_upgrading` | 升级传输网络，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:personal_storage` | 获得个人储物箱，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:simple_mass_storage` | 获得基础储物桶，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:stone_generator` | 获得造石升级，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `mekanism:robit` | 激活机器小人，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:brass` | 获得黄铜，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:brass_casing` | 制作黄铜机壳，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:precision_mechanism` | 获得精密构件，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:burner` | 获得烈焰人燃烧室，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:mechanical_crafter` | 使用动力合成器，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:crushing_wheel` | 使用粉碎轮，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:mechanical_arm` | 使用机械臂，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:speed_controller` | 使用转速控制器，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:sturdy_sheet` | 获得坚固板，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:steam_engine` | 使用蒸汽机，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:track_0` | 获得铁轨，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:train` | 建造列车，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `create:portable_storage_interface` | 使用移动式存储接口，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:apprentice_spell_book` | 获得学徒法术书，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:alteration_table` | 获得改造台，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:drygmy_charm` | 获得德格米护符，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:basic_spell_turret` | 获得基础法术炮台，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:spell_prism` | 获得法术棱镜，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:potion_diffuser` | 获得药水扩散器，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:potion_melder` | 获得药水调配器，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:mob_jar` | 获得生物罐，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:caster_bag` | 获得施法者背包，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `ars_nouveau:curio_bag` | 获得饰品包，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `apothic_enchanting:enchanter` | 获得附魔台，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `apothic_enchanting:bookshelf` | 获得书架，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `apothic_enchanting:30ench` | 完成30级附魔，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `apothic_enchanting:seashelf` | 获得海晶书架，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `apothic_enchanting:hellshelf` | 获得地狱书架，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `apothic_enchanting:upgrade_seashelf` | 升级海晶书架，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `apothic_enchanting:upgrade_hellshelf` | 升级地狱书架，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `undergarden:undergarden/catalyst` | 获得地下世界催化剂，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `undergarden:undergarden/mine_ore` | 获得地下世界矿石，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `undergarden:undergarden/shard_torch` | 获得碎片火把，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `undergarden:undergarden/slingshot` | 获得弹弓，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `undergarden:undergarden/craft_infuser` | 获得地下灌注器，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `undergarden:undergarden/plant_gloomgourd` | 种下幽暗葫芦，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `irons_spellbooks:irons_spellbooks/make_arcane_anvil` | 获得奥术铁砧，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `irons_spellbooks:irons_spellbooks/make_scroll_forge` | 获得卷轴锻造台，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `irons_spellbooks:irons_spellbooks/spell_book_gold` | 获得金质法术书，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `irons_spellbooks:irons_spellbooks/spell_book_diamond` | 获得钻石法术书，经验 45 | 未核 | 定义未核（见统一口径）。 |
| `liandong:journey/centrifuge` | 获得蜂巢离心机，经验 45 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/centrifuge.json` 的条件目标为 `productivebees:centrifuge`。 |
| `liandong:journey/bee_cage` | 获得捕蜂笼，经验 45 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/bee_cage.json` 的条件目标为 `productivebees:bee_cage`。 |
| `liandong:journey/explore/biome/minecraft/plains` | 首达平原，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/plains.json` 的条件目标为 `{'biomes': 'minecraft:plains'}`。 |
| `liandong:journey/explore/biome/minecraft/forest` | 首达森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/forest.json` 的条件目标为 `{'biomes': 'minecraft:forest'}`。 |
| `liandong:journey/explore/biome/minecraft/birch_forest` | 首达桦木林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/birch_forest.json` 的条件目标为 `{'biomes': 'minecraft:birch_forest'}`。 |
| `liandong:journey/explore/biome/minecraft/taiga` | 首达针叶林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/taiga.json` 的条件目标为 `{'biomes': 'minecraft:taiga'}`。 |
| `liandong:journey/explore/biome/minecraft/river` | 首达河流，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/river.json` 的条件目标为 `{'biomes': 'minecraft:river'}`。 |
| `liandong:journey/explore/biome/minecraft/beach` | 首达沙滩，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/beach.json` 的条件目标为 `{'biomes': 'minecraft:beach'}`。 |
| `liandong:journey/explore/biome/minecraft/meadow` | 首达草甸，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/meadow.json` 的条件目标为 `{'biomes': 'minecraft:meadow'}`。 |
| `liandong:journey/explore/biome/minecraft/flower_forest` | 首达繁花森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/flower_forest.json` 的条件目标为 `{'biomes': 'minecraft:flower_forest'}`。 |
| `liandong:journey/explore/biome/minecraft/sunflower_plains` | 首达向日葵平原，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/sunflower_plains.json` 的条件目标为 `{'biomes': 'minecraft:sunflower_plains'}`。 |
| `liandong:journey/explore/biome/minecraft/desert` | 首达沙漠，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/desert.json` 的条件目标为 `{'biomes': 'minecraft:desert'}`。 |
| `liandong:journey/explore/biome/minecraft/savanna` | 首达热带草原，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/savanna.json` 的条件目标为 `{'biomes': 'minecraft:savanna'}`。 |
| `liandong:journey/explore/biome/minecraft/swamp` | 首达沼泽，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/swamp.json` 的条件目标为 `{'biomes': 'minecraft:swamp'}`。 |
| `liandong:journey/explore/biome/minecraft/snowy_plains` | 首达雪原，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/snowy_plains.json` 的条件目标为 `{'biomes': 'minecraft:snowy_plains'}`。 |
| `liandong:journey/explore/biome/minecraft/cherry_grove` | 首达樱花林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/cherry_grove.json` 的条件目标为 `{'biomes': 'minecraft:cherry_grove'}`。 |
| `liandong:journey/explore/structure/ruins` | 首达小型废墟，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/ruins.json` 的条件目标为 `{'structures': 'terralith:rubble_desert'}、{'structures': 'terralith:rubble_forest'}、{'structures': 'terralith:rubble_jungle'}、{'structures': 'terralith:rubble_mesa'}、{'structures': 'terralith:rubble_mountain'}、{'structures': 'terralith:rubble_taiga'}`。 |
| `liandong:journey/explore/structure/village` | 首达村庄，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/village.json` 的条件目标为 `{'structures': 'minecraft:village_plains'}、{'structures': 'minecraft:village_desert'}、{'structures': 'minecraft:village_savanna'}、{'structures': 'minecraft:village_snowy'}、{'structures': 'minecraft:village_taiga'}、{'structures': 'terralith:fortified_village'}、{'structures': 'terralith:fortified_desert_village'}`。 |
| `liandong:journey/explore/structure/mineshaft` | 首达矿井，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/mineshaft.json` 的条件目标为 `{'structures': 'minecraft:mineshaft'}、{'structures': 'minecraft:mineshaft_mesa'}、{'structures': 'bettermineshafts:mineshaft_oak'}、{'structures': 'bettermineshafts:mineshaft_acacia'}、{'structures': 'bettermineshafts:mineshaft_spruce'}、{'structures': 'bettermineshafts:mineshaft_desert'}、{'structures': 'bettermineshafts:mineshaft_dripstone'}、{'structures': 'bettermineshafts:mineshaft_ice'}、{'structures': 'bettermineshafts:mineshaft_jungle'}、{'structures': 'bettermineshafts:mineshaft_lush'}、{'structures': 'bettermineshafts:mineshaft_mesa'}、{'structures': 'bettermineshafts:mineshaft_mushroom'}、{'structures': 'bettermineshafts:mineshaft_overgrown'}、{'structures': 'bettermineshafts:mineshaft_red_desert'}、{'structures': 'bettermineshafts:mineshaft_spruce_snowy'}`。 |
| `liandong:journey/explore/structure/mage_tower` | 首达法师塔或尖塔，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/mage_tower.json` 的条件目标为 `{'structures': 'terralith:mage_tower'}、{'structures': 'terralith:mage_tower_autumn'}、{'structures': 'terralith:mage_tower_spring'}、{'structures': 'terralith:mage_tower_summer'}、{'structures': 'terralith:mage_tower_winter'}、{'structures': 'terralith:spire'}`。 |
| `liandong:journey/explore/structure/hut` | 首达冰屋或女巫小屋，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/hut.json` 的条件目标为 `{'structures': 'minecraft:igloo'}、{'structures': 'minecraft:swamp_hut'}、{'structures': 'terralith:glacial_hut'}、{'structures': 'terralith:igloo'}、{'structures': 'terralith:witch_hut'}、{'structures': 'betterwitchhuts:witch_hut'}`。 |
| `liandong:journey/explore/structure/cabin` | 首达地下小屋，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/cabin.json` 的条件目标为 `{'structures': 'terralith:underground_cabin'}、{'structures': 'terralith:underground/oak_cabin'}、{'structures': 'nova_structures:underground_house'}`。 |
| `liandong:journey/explore/biome/minecraft/jungle` | 首达丛林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/jungle.json` 的条件目标为 `{'biomes': 'minecraft:jungle'}`。 |
| `liandong:journey/explore/biome/minecraft/bamboo_jungle` | 首达竹林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/bamboo_jungle.json` 的条件目标为 `{'biomes': 'minecraft:bamboo_jungle'}`。 |
| `liandong:journey/explore/biome/minecraft/mangrove_swamp` | 首达红树林沼泽，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/mangrove_swamp.json` 的条件目标为 `{'biomes': 'minecraft:mangrove_swamp'}`。 |
| `liandong:journey/explore/biome/minecraft/badlands` | 首达恶地，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/badlands.json` 的条件目标为 `{'biomes': 'minecraft:badlands'}`。 |
| `liandong:journey/explore/biome/minecraft/dark_forest` | 首达黑森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/dark_forest.json` 的条件目标为 `{'biomes': 'minecraft:dark_forest'}`。 |
| `liandong:journey/explore/biome/minecraft/lush_caves` | 首达繁茂洞穴，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/lush_caves.json` 的条件目标为 `{'biomes': 'minecraft:lush_caves'}`。 |
| `liandong:journey/explore/biome/minecraft/dripstone_caves` | 首达溶洞，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/dripstone_caves.json` 的条件目标为 `{'biomes': 'minecraft:dripstone_caves'}`。 |
| `liandong:journey/explore/biome/minecraft/old_growth_birch_forest` | 首达原始桦木林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/old_growth_birch_forest.json` 的条件目标为 `{'biomes': 'minecraft:old_growth_birch_forest'}`。 |
| `liandong:journey/explore/biome/minecraft/old_growth_pine_taiga` | 首达原始松木针叶林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/old_growth_pine_taiga.json` 的条件目标为 `{'biomes': 'minecraft:old_growth_pine_taiga'}`。 |
| `liandong:journey/explore/biome/minecraft/mushroom_fields` | 首达蘑菇岛，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/mushroom_fields.json` 的条件目标为 `{'biomes': 'minecraft:mushroom_fields'}`。 |
| `liandong:journey/explore/biome/minecraft/ice_spikes` | 首达冰刺平原，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/ice_spikes.json` 的条件目标为 `{'biomes': 'minecraft:ice_spikes'}`。 |
| `liandong:journey/explore/biome/minecraft/frozen_peaks` | 首达冰封山峰，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/frozen_peaks.json` 的条件目标为 `{'biomes': 'minecraft:frozen_peaks'}`。 |
| `liandong:journey/explore/biome/twilightforest/forest` | 首达暮色森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/twilightforest/forest.json` 的条件目标为 `{'biomes': 'twilightforest:forest'}`。 |
| `liandong:journey/explore/biome/twilightforest/clearing` | 首达暮色空地，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/twilightforest/clearing.json` 的条件目标为 `{'biomes': 'twilightforest:clearing'}`。 |
| `liandong:journey/explore/biome/twilightforest/oak_savannah` | 首达暮色橡树草原，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/twilightforest/oak_savannah.json` 的条件目标为 `{'biomes': 'twilightforest:oak_savannah'}`。 |
| `liandong:journey/explore/biome/twilightforest/firefly_forest` | 首达萤火虫森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/twilightforest/firefly_forest.json` 的条件目标为 `{'biomes': 'twilightforest:firefly_forest'}`。 |
| `liandong:journey/explore/biome/twilightforest/mushroom_forest` | 首达暮色蘑菇森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/twilightforest/mushroom_forest.json` 的条件目标为 `{'biomes': 'twilightforest:mushroom_forest'}`。 |
| `liandong:journey/explore/biome/twilightforest/lake` | 首达暮色湖泊，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/twilightforest/lake.json` 的条件目标为 `{'biomes': 'twilightforest:lake'}`。 |
| `liandong:journey/explore/biome/twilightforest/stream` | 首达暮色溪流，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/twilightforest/stream.json` 的条件目标为 `{'biomes': 'twilightforest:stream'}`。 |
| `liandong:journey/explore/structure/shipwreck` | 首达沉船，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/shipwreck.json` 的条件目标为 `{'structures': 'minecraft:shipwreck'}、{'structures': 'minecraft:shipwreck_beached'}`。 |
| `liandong:journey/explore/structure/ocean_ruin` | 首达海底废墟，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/ocean_ruin.json` 的条件目标为 `{'structures': 'minecraft:ocean_ruin_cold'}、{'structures': 'minecraft:ocean_ruin_warm'}`。 |
| `liandong:journey/explore/structure/portal` | 首达主世界废弃传送门，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/portal.json` 的条件目标为 `{'structures': 'minecraft:ruined_portal'}、{'structures': 'minecraft:ruined_portal_desert'}、{'structures': 'minecraft:ruined_portal_jungle'}、{'structures': 'minecraft:ruined_portal_mountain'}、{'structures': 'minecraft:ruined_portal_ocean'}、{'structures': 'minecraft:ruined_portal_swamp'}`。 |
| `liandong:journey/explore/structure/desert_temple` | 首达沙漠神殿，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/desert_temple.json` 的条件目标为 `{'structures': 'minecraft:desert_pyramid'}、{'structures': 'betterdeserttemples:desert_temple'}`。 |
| `liandong:journey/explore/structure/jungle_temple` | 首达丛林神庙，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/jungle_temple.json` 的条件目标为 `{'structures': 'minecraft:jungle_pyramid'}、{'structures': 'betterjungletemples:jungle_temple'}`。 |
| `liandong:journey/explore/structure/outpost` | 首达前哨站，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/outpost.json` 的条件目标为 `{'structures': 'minecraft:pillager_outpost'}、{'structures': 'terralith:desert_outpost'}`。 |
| `liandong:journey/explore/structure/small_dungeon` | 首达小型地牢，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/small_dungeon.json` 的条件目标为 `{'structures': 'betterdungeons:small_dungeon'}、{'structures': 'betterdungeons:skeleton_dungeon'}、{'structures': 'betterdungeons:spider_dungeon'}、{'structures': 'betterdungeons:zombie_dungeon'}`。 |
| `liandong:journey/explore/structure/archwood` | 首达魔艺林野生巢穴，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/archwood.json` 的条件目标为 `{'structures': 'ars_nouveau:hunter_wilden_den'}、{'structures': 'ars_nouveau:stalker_wilden_den'}、{'structures': 'ars_nouveau:guardian_wilden_den'}`。 |
| `liandong:journey/explore/structure/twilight_hill` | 首达暮色小型空心山，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/twilight_hill.json` 的条件目标为 `{'structures': 'twilightforest:small_hollow_hill'}`。 |
| `liandong:journey/explore/structure/hedge` | 首达树篱迷宫，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/hedge.json` 的条件目标为 `{'structures': 'twilightforest:hedge_maze'}`。 |
| `liandong:journey/explore/structure/naga_courtyard` | 首达娜迦庭院，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/naga_courtyard.json` 的条件目标为 `{'structures': 'twilightforest:naga_courtyard'}`。 |
| `liandong:journey/explore/structure/quest_grove` | 首达任务公羊树林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/quest_grove.json` 的条件目标为 `{'structures': 'twilightforest:quest_grove'}`。 |
| `liandong:journey/explore/biome/ars_nouveau/archwood_forest` | 首达魔艺木森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/ars_nouveau/archwood_forest.json` 的条件目标为 `{'biomes': 'ars_nouveau:archwood_forest'}`。 |
| `liandong:journey/explore/biome/minecraft/nether_wastes` | 首达下界荒地，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/nether_wastes.json` 的条件目标为 `{'biomes': 'minecraft:nether_wastes'}`。 |
| `liandong:journey/explore/biome/minecraft/crimson_forest` | 首达绯红森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/crimson_forest.json` 的条件目标为 `{'biomes': 'minecraft:crimson_forest'}`。 |
| `liandong:journey/explore/biome/minecraft/warped_forest` | 首达诡异森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/warped_forest.json` 的条件目标为 `{'biomes': 'minecraft:warped_forest'}`。 |
| `liandong:journey/explore/biome/minecraft/soul_sand_valley` | 首达灵魂沙峡谷，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/soul_sand_valley.json` 的条件目标为 `{'biomes': 'minecraft:soul_sand_valley'}`。 |
| `liandong:journey/explore/biome/minecraft/basalt_deltas` | 首达玄武岩三角洲，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/minecraft/basalt_deltas.json` 的条件目标为 `{'biomes': 'minecraft:basalt_deltas'}`。 |
| `liandong:journey/explore/biome/undergarden/smogstem_forest` | 首达烟梗森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/undergarden/smogstem_forest.json` 的条件目标为 `{'biomes': 'undergarden:smogstem_forest'}`。 |
| `liandong:journey/explore/biome/undergarden/wigglewood_forest` | 首达扭木森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/undergarden/wigglewood_forest.json` 的条件目标为 `{'biomes': 'undergarden:wigglewood_forest'}`。 |
| `liandong:journey/explore/biome/undergarden/forgotten_field` | 首达遗忘旷野，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/undergarden/forgotten_field.json` 的条件目标为 `{'biomes': 'undergarden:forgotten_field'}`。 |
| `liandong:journey/explore/biome/undergarden/indigo_mushroom_bog` | 首达靛蓝蘑菇沼泽，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/undergarden/indigo_mushroom_bog.json` 的条件目标为 `{'biomes': 'undergarden:indigo_mushroom_bog'}`。 |
| `liandong:journey/explore/biome/undergarden/frostfields` | 首达霜原，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/undergarden/frostfields.json` 的条件目标为 `{'biomes': 'undergarden:frostfields'}`。 |
| `liandong:journey/explore/biome/undergarden/dense_forest` | 首达地下密林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/undergarden/dense_forest.json` 的条件目标为 `{'biomes': 'undergarden:dense_forest'}`。 |
| `liandong:journey/explore/biome/undergarden/ancient_sea` | 首达远古海洋，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/undergarden/ancient_sea.json` 的条件目标为 `{'biomes': 'undergarden:ancient_sea'}`。 |
| `liandong:journey/explore/biome/undergarden/gronglegrowth` | 首达格朗勒林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/undergarden/gronglegrowth.json` 的条件目标为 `{'biomes': 'undergarden:gronglegrowth'}`。 |
| `liandong:journey/explore/biome/undergarden/puff_mushroom_forest` | 首达蓬蘑菇林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/undergarden/puff_mushroom_forest.json` 的条件目标为 `{'biomes': 'undergarden:puff_mushroom_forest'}`。 |
| `liandong:journey/explore/biome/undergarden/blood_mushroom_bog` | 首达血蘑菇沼泽，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/undergarden/blood_mushroom_bog.json` 的条件目标为 `{'biomes': 'undergarden:blood_mushroom_bog'}`。 |
| `liandong:journey/explore/biome/terralith/amethyst_canyon` | 首达紫水晶峡谷，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/amethyst_canyon.json` 的条件目标为 `{'biomes': 'terralith:amethyst_canyon'}`。 |
| `liandong:journey/explore/biome/terralith/amethyst_rainforest` | 首达紫水晶雨林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/amethyst_rainforest.json` 的条件目标为 `{'biomes': 'terralith:amethyst_rainforest'}`。 |
| `liandong:journey/explore/biome/terralith/ancient_sands` | 首达远古沙原，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/ancient_sands.json` 的条件目标为 `{'biomes': 'terralith:ancient_sands'}`。 |
| `liandong:journey/explore/biome/terralith/desert_oasis` | 首达沙漠绿洲，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/desert_oasis.json` 的条件目标为 `{'biomes': 'terralith:desert_oasis'}`。 |
| `liandong:journey/explore/biome/terralith/blooming_valley` | 首达花繁山谷，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/blooming_valley.json` 的条件目标为 `{'biomes': 'terralith:blooming_valley'}`。 |
| `liandong:journey/explore/biome/terralith/lavender_forest` | 首达薰衣草森林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/lavender_forest.json` 的条件目标为 `{'biomes': 'terralith:lavender_forest'}`。 |
| `liandong:journey/explore/biome/terralith/sakura_valley` | 首达樱花山谷，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/sakura_valley.json` 的条件目标为 `{'biomes': 'terralith:sakura_valley'}`。 |
| `liandong:journey/explore/biome/terralith/moonlight_grove` | 首达月光林地，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/moonlight_grove.json` 的条件目标为 `{'biomes': 'terralith:moonlight_grove'}`。 |
| `liandong:journey/explore/biome/terralith/orchid_swamp` | 首达兰花沼泽，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/orchid_swamp.json` 的条件目标为 `{'biomes': 'terralith:orchid_swamp'}`。 |
| `liandong:journey/explore/biome/terralith/volcanic_crater` | 首达火山口，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/volcanic_crater.json` 的条件目标为 `{'biomes': 'terralith:volcanic_crater'}`。 |
| `liandong:journey/explore/biome/terralith/yellowstone` | 首达黄石地貌，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/yellowstone.json` 的条件目标为 `{'biomes': 'terralith:yellowstone'}`。 |
| `liandong:journey/explore/biome/terralith/yosemite_cliffs` | 首达优胜美地峭壁，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/biome/terralith/yosemite_cliffs.json` 的条件目标为 `{'biomes': 'terralith:yosemite_cliffs'}`。 |
| `liandong:journey/explore/structure/fortress` | 首达下界要塞，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/fortress.json` 的条件目标为 `{'structures': 'minecraft:fortress'}、{'structures': 'betterfortresses:fortress'}`。 |
| `liandong:journey/explore/structure/bastion` | 首达堡垒遗迹，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/bastion.json` 的条件目标为 `{'structures': 'minecraft:bastion_remnant'}`。 |
| `liandong:journey/explore/structure/ug_catacombs` | 首达地下陵墓，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/ug_catacombs.json` 的条件目标为 `{'structures': 'undergarden:catacombs'}`。 |
| `liandong:journey/explore/structure/ug_camp` | 首达地居民营地，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/ug_camp.json` 的条件目标为 `{'structures': 'undergarden:denizen_camp'}`。 |
| `liandong:journey/explore/structure/ug_mine` | 首达地下废弃矿井，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/ug_mine.json` 的条件目标为 `{'structures': 'undergarden:depleted_mine'}`。 |
| `liandong:journey/explore/structure/ug_vestige` | 首达遗忘遗址，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/ug_vestige.json` 的条件目标为 `{'structures': 'undergarden:forgotten_vestige'}`。 |
| `liandong:journey/explore/structure/lich_tower` | 首达巫妖塔，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/lich_tower.json` 的条件目标为 `{'structures': 'twilightforest:lich_tower'}`。 |
| `liandong:journey/explore/structure/labyrinth` | 首达暮色迷宫，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/labyrinth.json` 的条件目标为 `{'structures': 'twilightforest:labyrinth'}`。 |
| `liandong:journey/explore/structure/medium_hill` | 首达暮色中型空心山，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/medium_hill.json` 的条件目标为 `{'structures': 'twilightforest:medium_hollow_hill'}`。 |
| `liandong:journey/explore/structure/large_hill` | 首达暮色大型空心山，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/large_hill.json` 的条件目标为 `{'structures': 'twilightforest:large_hollow_hill'}`。 |
| `liandong:journey/explore/structure/manor` | 首达林地府邸，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/manor.json` 的条件目标为 `{'structures': 'minecraft:mansion'}`。 |
| `liandong:journey/explore/structure/monument` | 首达海底神殿，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/monument.json` 的条件目标为 `{'structures': 'minecraft:monument'}、{'structures': 'betteroceanmonuments:ocean_monument'}`。 |
| `liandong:journey/explore/structure/trial` | 首达试炼密室，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/trial.json` 的条件目标为 `{'structures': 'minecraft:trial_chambers'}`。 |
| `liandong:journey/explore/structure/wrought` | 首达钢铁战魂密室，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/wrought.json` 的条件目标为 `{'structures': 'mowziesmobs:wrought_chamber'}`。 |
| `liandong:journey/explore/structure/frostmaw` | 首达霜颚栖息地，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/frostmaw.json` 的条件目标为 `{'structures': 'mowziesmobs:frostmaw_spawn'}`。 |
| `liandong:journey/explore/structure/grove` | 首达乌姆塔纳树林，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/grove.json` 的条件目标为 `{'structures': 'mowziesmobs:umvuthana_grove'}`。 |
| `liandong:journey/explore/structure/monastery` | 首达莫氏寺院，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/monastery.json` 的条件目标为 `{'structures': 'mowziesmobs:monastery'}`。 |
| `liandong:journey/explore/structure/pyromancer` | 首达烈焰法师塔，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/pyromancer.json` 的条件目标为 `{'structures': 'irons_spellbooks:pyromancer_tower'}`。 |
| `liandong:journey/explore/structure/mining_outpost` | 首达地下采矿哨站，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/mining_outpost.json` 的条件目标为 `{'structures': 'terralith:underground/mining_outpost'}`。 |
| `liandong:journey/explore/structure/refinery` | 首达废弃精炼厂，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/refinery.json` 的条件目标为 `{'structures': 'terralith:underground/old_refinery'}`。 |
| `liandong:journey/explore/structure/sunken_tower` | 首达地下沉塔，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore/structure/sunken_tower.json` 的条件目标为 `{'structures': 'terralith:underground/sunken_tower'}`。 |
| `liandong:journey/explore_tier_0_born_in_chaos_v1` | 档0探访：混沌生灵，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_0_born_in_chaos_v1.json` 的条件目标为 `{'structures': 'born_in_chaos_v1:grave_2003wise'}、{'structures': 'born_in_chaos_v1:grave_2_dling'}、{'structures': 'born_in_chaos_v1:grave_d_4rk_devil_x'}、{'structures': 'born_in_chaos_v1:grave_darktitan'}、{'structures': 'born_in_chaos_v1:grave_derivas'}、{'structures': 'born_in_chaos_v1:grave_euthymia'}、{'structures': 'born_in_chaos_v1:grave_feral'}、{'structures': 'born_in_chaos_v1:grave_fubuki_banzai'}、{'structures': 'born_in_chaos_v1:grave_memesus'}、{'structures': 'born_in_chaos_v1:grave_mike_and_rory'}`。 |
| `liandong:journey/explore_tier_0_born_in_chaos_v1_part_2` | 档0探访：混沌生灵（二），经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_0_born_in_chaos_v1_part_2.json` 的条件目标为 `{'structures': 'born_in_chaos_v1:grave_nino_4416'}、{'structures': 'born_in_chaos_v1:grave_orion'}、{'structures': 'born_in_chaos_v1:grave_petasi'}、{'structures': 'born_in_chaos_v1:grave_plug'}、{'structures': 'born_in_chaos_v1:grave_rotborne'}、{'structures': 'born_in_chaos_v1:grave_somfunambulist'}、{'structures': 'born_in_chaos_v1:grave_tem_187'}、{'structures': 'born_in_chaos_v1:grave_the_gentleman_frog'}、{'structures': 'born_in_chaos_v1:gravecarrionexe'}、{'structures': 'born_in_chaos_v1:infernal_pumpkin'}`。 |
| `liandong:journey/explore_tier_0_minecraft` | 档0探访：原版遗迹，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_0_minecraft.json` 的条件目标为 `{'structures': 'minecraft:buried_treasure'}、{'structures': 'minecraft:nether_fossil'}、{'structures': 'minecraft:ruined_portal_nether'}`。 |
| `liandong:journey/explore_tier_0_nova_structures` | 档0探访：新生遗迹，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_0_nova_structures.json` 的条件目标为 `{'structures': 'nova_structures:bunker'}、{'structures': 'nova_structures:conduit_ruin'}、{'structures': 'nova_structures:desert_ruins'}、{'structures': 'nova_structures:end_ship'}、{'structures': 'nova_structures:jungle_ruins'}、{'structures': 'nova_structures:nether_port'}、{'structures': 'nova_structures:piglin_outstation'}、{'structures': 'nova_structures:remnant_bee_keeper'}、{'structures': 'nova_structures:remnant_birch_graveyard'}、{'structures': 'nova_structures:remnant_bridge_remnant'}、{'structures': 'nova_structures:remnant_bunny_base'}、{'structures': 'nova_structures:remnant_desert_remnant'}、{'structures': 'nova_structures:remnant_forest_smith'}、{'structures': 'nova_structures:remnant_frog_ranch'}、{'structures': 'nova_structures:remnant_graveyard'}`。 |
| `liandong:journey/explore_tier_0_nova_structures_part_2` | 档0探访：新生遗迹（二），经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_0_nova_structures_part_2.json` 的条件目标为 `{'structures': 'nova_structures:remnant_mud_brick_constructor'}、{'structures': 'nova_structures:remnant_ominous_shop'}、{'structures': 'nova_structures:remnant_ruin_smith'}、{'structures': 'nova_structures:remnant_sawmill'}、{'structures': 'nova_structures:remnant_school_remnant'}、{'structures': 'nova_structures:remnant_woodland_hud'}、{'structures': 'nova_structures:remnant_zombie_horse_ranch'}、{'structures': 'nova_structures:stray_fort'}、{'structures': 'nova_structures:well_birch'}、{'structures': 'nova_structures:well_dark_oak'}、{'structures': 'nova_structures:well_jungle'}、{'structures': 'nova_structures:well_oak'}、{'structures': 'nova_structures:well_savana'}、{'structures': 'nova_structures:well_spruce'}、{'structures': 'nova_structures:wild_ruin'}、{'structures': 'nova_structures:witch_villa'}`。 |
| `liandong:journey/explore_tier_0_supplementaries` | 档0探访：锦致装饰，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_0_supplementaries.json` 的条件目标为 `{'structures': 'supplementaries:road_sign'}`。 |
| `liandong:journey/explore_tier_0_terralith` | 档0探访：大地新生，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_0_terralith.json` 的条件目标为 `{'structures': 'terralith:mage_complex'}、{'structures': 'terralith:underground/frosted_dungeon'}`。 |
| `liandong:journey/explore_tier_0_terralith_part_2` | 档0探访：大地新生（二），经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_0_terralith_part_2.json` 的条件目标为 `{'structures': 'terralith:underground/giant_bee_hive'}、{'structures': 'terralith:underground/witch_hut'}、{'structures': 'terralith:valley_lodge'}`。 |
| `liandong:journey/explore_tier_1_ae2` | 档1探访：应用能源，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_ae2.json` 的条件目标为 `{'structures': 'ae2:meteorite'}`。 |
| `liandong:journey/explore_tier_1_betterdungeons` | 档1探访：更好的地牢，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_betterdungeons.json` 的条件目标为 `{'structures': 'betterdungeons:small_nether_dungeon'}`。 |
| `liandong:journey/explore_tier_1_betterwitchhuts` | 档1探访：更好的女巫小屋，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_betterwitchhuts.json` 的条件目标为 `{'structures': 'betterwitchhuts:witch_circle'}`。 |
| `liandong:journey/explore_tier_1_born_in_chaos_v1` | 档1探访：混沌生灵，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_born_in_chaos_v1.json` 的条件目标为 `{'structures': 'born_in_chaos_v1:clown_caravan_plains'}、{'structures': 'born_in_chaos_v1:clown_caravan_savanna'}、{'structures': 'born_in_chaos_v1:clown_caravan_taiga'}、{'structures': 'born_in_chaos_v1:farm'}`。 |
| `liandong:journey/explore_tier_1_born_in_chaos_v1_part_2` | 档1探访：混沌生灵（二），经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_born_in_chaos_v1_part_2.json` 的条件目标为 `{'structures': 'born_in_chaos_v1:firewell'}、{'structures': 'born_in_chaos_v1:mound_of_hounds'}、{'structures': 'born_in_chaos_v1:observation_tower_forest'}、{'structures': 'born_in_chaos_v1:observation_tower_plains'}`。 |
| `liandong:journey/explore_tier_1_butchery` | 档1探访：屠宰工艺，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_butchery.json` 的条件目标为 `{'structures': 'butchery:vindicator_butchers_house'}`。 |
| `liandong:journey/explore_tier_1_dungeons_arise` | 档1探访：地牢崛起，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_dungeons_arise.json` 的条件目标为 `{'structures': 'dungeons_arise:fishing_hut'}、{'structures': 'dungeons_arise:illager_campsite'}、{'structures': 'dungeons_arise:merchant_campsite'}、{'structures': 'dungeons_arise:mushroom_house'}、{'structures': 'dungeons_arise:wishing_well'}`。 |
| `liandong:journey/explore_tier_1_friendsandfoes` | 档1探访：亦敌亦友，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_friendsandfoes.json` 的条件目标为 `{'structures': 'friendsandfoes:citadel'}、{'structures': 'friendsandfoes:iceologer_cabin'}、{'structures': 'friendsandfoes:illusioner_shack'}、{'structures': 'friendsandfoes:illusioner_training_grounds'}`。 |
| `liandong:journey/explore_tier_1_minecraft` | 档1探访：原版遗迹，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_minecraft.json` 的条件目标为 `{'structures': 'minecraft:trail_ruins'}`。 |
| `liandong:journey/explore_tier_1_nova_structures` | 档1探访：新生遗迹，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_nova_structures.json` 的条件目标为 `{'structures': 'nova_structures:badlands_miner_outpost'}、{'structures': 'nova_structures:deepslate_camp'}、{'structures': 'nova_structures:end_lighthouse'}、{'structures': 'nova_structures:firewatch_tower_birch'}、{'structures': 'nova_structures:firewatch_tower_cherry'}、{'structures': 'nova_structures:firewatch_tower_dark_oak'}、{'structures': 'nova_structures:firewatch_tower_forest'}、{'structures': 'nova_structures:firewatch_tower_jungle'}、{'structures': 'nova_structures:firewatch_tower_mangrove'}、{'structures': 'nova_structures:firewatch_tower_savanna'}、{'structures': 'nova_structures:firewatch_tower_swamp'}、{'structures': 'nova_structures:firewatch_tower_taiga'}、{'structures': 'nova_structures:hamlet'}、{'structures': 'nova_structures:illager_camp'}、{'structures': 'nova_structures:illager_hideout'}、{'structures': 'nova_structures:mangrove_witch_hut'}、{'structures': 'nova_structures:nether_skeleton_tower_crimson'}、{'structures': 'nova_structures:nether_skeleton_tower_soul'}、{'structures': 'nova_structures:nether_skeleton_tower_warped'}、{'structures': 'nova_structures:nether_skeleton_tower_waste'}、{'structures': 'nova_structures:piglin_camp'}、{'structures': 'nova_structures:remnant_classic_village'}、{'structures': 'nova_structures:remnant_medium_remnant'}`。 |
| `liandong:journey/explore_tier_1_nova_structures_part_2` | 档1探访：新生遗迹（二），经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_nova_structures_part_2.json` 的条件目标为 `{'structures': 'nova_structures:remnant_medium_remnant_2'}、{'structures': 'nova_structures:remnant_miner_hut'}、{'structures': 'nova_structures:remnant_ruin_farmer'}、{'structures': 'nova_structures:shrine_combat_tier_1'}、{'structures': 'nova_structures:shrine_combat_tier_2'}、{'structures': 'nova_structures:shrine_tower'}、{'structures': 'nova_structures:skeleton_camp_crimson'}、{'structures': 'nova_structures:skeleton_camp_soul'}、{'structures': 'nova_structures:skeleton_camp_warped'}、{'structures': 'nova_structures:skeleton_camp_waste'}、{'structures': 'nova_structures:tavern_acacia'}、{'structures': 'nova_structures:tavern_birch'}、{'structures': 'nova_structures:tavern_cherry'}、{'structures': 'nova_structures:tavern_dark_oak'}、{'structures': 'nova_structures:tavern_desert'}、{'structures': 'nova_structures:tavern_jungle'}、{'structures': 'nova_structures:tavern_mangrove'}、{'structures': 'nova_structures:tavern_oak'}、{'structures': 'nova_structures:tavern_snowy'}、{'structures': 'nova_structures:tavern_spruce'}、{'structures': 'nova_structures:tavern_swamp'}、{'structures': 'nova_structures:village_birch'}、{'structures': 'nova_structures:village_jungle'}、{'structures': 'nova_structures:village_swamp'}`。 |
| `liandong:journey/explore_tier_1_supplementaries` | 档1探访：锦致装饰，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_1_supplementaries.json` 的条件目标为 `{'structures': 'supplementaries:galleon'}`。 |
| `liandong:journey/explore_tier_2_apotheosis` | 档2探访：神化，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_2_apotheosis.json` 的条件目标为 `{'structures': 'apotheosis:tower_leaf'}、{'structures': 'apotheosis:tower_main'}`。 |
| `liandong:journey/explore_tier_2_apotheosis_part_2` | 档2探访：神化（二），经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_2_apotheosis_part_2.json` 的条件目标为 `{'structures': 'apotheosis:tower_sand'}、{'structures': 'apotheosis:tower_spruce'}`。 |
| `liandong:journey/explore_tier_2_ars_additions` | 档2探访：魔艺增补，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_2_ars_additions.json` 的条件目标为 `{'structures': 'ars_additions:arcane_library'}、{'structures': 'ars_additions:nexus_tower'}、{'structures': 'ars_additions:ruined_portal'}、{'structures': 'ars_additions:ruined_portal_large'}`。 |
| `liandong:journey/explore_tier_2_betterstrongholds` | 档2探访：更好的要塞，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_2_betterstrongholds.json` 的条件目标为 `{'structures': 'betterstrongholds:stronghold'}`。 |
| `liandong:journey/explore_tier_2_irons_spellbooks` | 档2探访：铁魔法，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_2_irons_spellbooks.json` 的条件目标为 `{'structures': 'irons_spellbooks:ancient_battleground'}、{'structures': 'irons_spellbooks:citadel'}`。 |
| `liandong:journey/explore_tier_2_irons_spellbooks_part_2` | 档2探访：铁魔法（二），经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_2_irons_spellbooks_part_2.json` 的条件目标为 `{'structures': 'irons_spellbooks:ice_spider_den'}、{'structures': 'irons_spellbooks:impaled_icebreaker'}`。 |
| `liandong:journey/explore_tier_2_nova_structures` | 档2探访：新生遗迹，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_2_nova_structures.json` 的条件目标为 `{'structures': 'nova_structures:creeping_crypt'}、{'structures': 'nova_structures:illager_manor'}、{'structures': 'nova_structures:lone_citadel'}、{'structures': 'nova_structures:remnant_big_remnant'}、{'structures': 'nova_structures:remnant_big_remnant_2'}、{'structures': 'nova_structures:remnant_big_remnant_3'}`。 |
| `liandong:journey/explore_tier_2_nova_structures_part_2` | 档2探访：新生遗迹（二），经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_2_nova_structures_part_2.json` 的条件目标为 `{'structures': 'nova_structures:remnant_taiga_castle'}、{'structures': 'nova_structures:ruin_town'}、{'structures': 'nova_structures:shrine_combat_tier_3'}、{'structures': 'nova_structures:shrine_combat_tier_4'}、{'structures': 'nova_structures:toxic_lair'}、{'structures': 'nova_structures:trident_trial_monument'}、{'structures': 'nova_structures:undead_crypt'}`。 |
| `liandong:journey/explore_tier_3_born_in_chaos_v1` | 档3探访：混沌生灵，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_3_born_in_chaos_v1.json` 的条件目标为 `{'structures': 'born_in_chaos_v1:dark_tower_forest'}、{'structures': 'born_in_chaos_v1:dark_tower_plain'}、{'structures': 'born_in_chaos_v1:dark_tower_taiga'}`。 |
| `liandong:journey/explore_tier_3_dungeons_arise` | 档3探访：地牢崛起，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_3_dungeons_arise.json` 的条件目标为 `{'structures': 'dungeons_arise:abandoned_temple'}、{'structures': 'dungeons_arise:aviary'}、{'structures': 'dungeons_arise:bandit_towers'}、{'structures': 'dungeons_arise:bandit_village'}、{'structures': 'dungeons_arise:bathhouse'}、{'structures': 'dungeons_arise:ceryneian_hind'}、{'structures': 'dungeons_arise:coliseum'}、{'structures': 'dungeons_arise:foundry'}、{'structures': 'dungeons_arise:giant_mushroom'}、{'structures': 'dungeons_arise:greenwood_pub'}、{'structures': 'dungeons_arise:heavenly_challenger'}、{'structures': 'dungeons_arise:heavenly_conqueror'}、{'structures': 'dungeons_arise:heavenly_rider'}、{'structures': 'dungeons_arise:illager_corsair'}、{'structures': 'dungeons_arise:illager_fort'}、{'structures': 'dungeons_arise:illager_galley'}、{'structures': 'dungeons_arise:illager_windmill'}`。 |
| `liandong:journey/explore_tier_3_dungeons_arise_part_2` | 档3探访：地牢崛起（二），经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_3_dungeons_arise_part_2.json` 的条件目标为 `{'structures': 'dungeons_arise:infested_temple'}、{'structures': 'dungeons_arise:jungle_tree_house'}、{'structures': 'dungeons_arise:keep_kayra'}、{'structures': 'dungeons_arise:kisegi_sanctuary'}、{'structures': 'dungeons_arise:lighthouse'}、{'structures': 'dungeons_arise:mechanical_nest'}、{'structures': 'dungeons_arise:mining_complex'}、{'structures': 'dungeons_arise:mining_system'}、{'structures': 'dungeons_arise:monastery'}、{'structures': 'dungeons_arise:mushroom_mines'}、{'structures': 'dungeons_arise:mushroom_village'}、{'structures': 'dungeons_arise:plague_asylum'}、{'structures': 'dungeons_arise:scorched_mines'}、{'structures': 'dungeons_arise:shiraz_palace'}、{'structures': 'dungeons_arise:small_blimp'}、{'structures': 'dungeons_arise:thornborn_towers'}、{'structures': 'dungeons_arise:typhon'}、{'structures': 'dungeons_arise:undead_pirate_ship'}`。 |
| `liandong:journey/explore_tier_3_nova_structures` | 档3探访：新生遗迹，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_3_nova_structures.json` 的条件目标为 `{'structures': 'nova_structures:end_castle'}、{'structures': 'nova_structures:nether_keep'}、{'structures': 'nova_structures:piglin_donjon'}、{'structures': 'nova_structures:shrine_combat_tier_5'}`。 |
| `liandong:journey/explore_tier_4_cataclysm` | 档4探访：灾变，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_4_cataclysm.json` 的条件目标为 `{'structures': 'cataclysm:abandoned_spire'}、{'structures': 'cataclysm:abandoned_temple'}、{'structures': 'cataclysm:abandoned_village'}、{'structures': 'cataclysm:acropolis'}、{'structures': 'cataclysm:amethyst_nest'}、{'structures': 'cataclysm:ancient_factory'}、{'structures': 'cataclysm:burning_arena'}`。 |
| `liandong:journey/explore_tier_4_cataclysm_part_2` | 档4探访：灾变（二），经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_4_cataclysm_part_2.json` 的条件目标为 `{'structures': 'cataclysm:cursed_pyramid'}、{'structures': 'cataclysm:desert_occupied_village'}、{'structures': 'cataclysm:desert_site'}、{'structures': 'cataclysm:desert_temple'}、{'structures': 'cataclysm:frosted_prison'}、{'structures': 'cataclysm:ruined_citadel'}、{'structures': 'cataclysm:soul_black_smith'}、{'structures': 'cataclysm:sunken_city'}`。 |
| `liandong:journey/explore_tier_4_minecraft` | 档4探访：原版遗迹，经验 38 | 同意（真，静） | `pack/kubejs/data/liandong/advancement/journey/explore_tier_4_minecraft.json` 的条件目标为 `{'structures': 'minecraft:ancient_city'}、{'structures': 'minecraft:end_city'}`。 |

## 需修

可核部分未发现需修。原版及模组定义缺失的152条均逐行记未核，需后续读取对应进度定义。自有进度的地点和物品条件已列出，实际注册、生成及触发未实测。

## 抽查与反证

- 木门假设只有橡木门算完成，door.json 实际有11种木门并为单组 OR，假设不成立。
- 水袋假设空水袋也算，waterskin.json 唯一物品条件是 cold_sweat:filled_waterskin，假设不成立。
- 档4原版遗迹组含 ancient_city 与 end_city 两项 OR，+38经验且只计一次。配置 stage=2 为建议阶，角色经验循环无 stage 判断。

## 自检

表格295行，真143、未核152，需修0。本题只写文档及领卡记录。pack/ops 前后仅有 F39 的53_legacy_charm.js 已有改动。证据等级为静，端、人、久未测。最终把关归 Claude。
