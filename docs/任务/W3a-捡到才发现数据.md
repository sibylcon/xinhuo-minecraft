# W3a 捡到才发现：数据
状态：✅ 11-03 随 1.0.14 上线，K17 合并验收通过（11-03 Claude 校正旧状态行） ｜ 档位：合并验收（进 1.0.15 批，发布卡把关）｜ 调度器数据 ｜ 依赖：无

## 目标（玩家 30 分钟内能感到什么）
挖矿、砍树、收菜、打怪、开箱时偶尔多掉一件「没见过的东西」，手里有了才想去试：水车放进水里、卷轴念出来、门珍珠对空地开战。对标 `docs/SkyBlock对标.md` 第 2 节第 3、4 条（产物真有去处、各方向模组互相接上）；门珍珠进箱子后第 6 条「重复可刷」才有人碰。

## 借鉴（好玩三问）
① 泰拉瑞亚：箱子和怪直接掉法杖、配件，玩家因为捡到才走上那条线；几千万玩家这样玩。改：掉落按「你正在干什么」分表。
② 玩家口吻：「挖矿蹦出一张卷轴，念一下看看。」
③ 不读说明也能玩：入口件只带一句做法。

依据（线上遥测，非用户原话）：5 名玩家约 53 小时，门珍珠合成/拾取/使用 0、精密构件合成 0、魔法物品合成 0；挖掘 11543，是最主要的活动。

## 取舍（11-02 Claude 定）
- 箱子不新增修改器：`tier_N` 已按结构分档，直接给奖励表加一个池，免得再复制 992 条箱子表 ID。
- 方块来源加 `entity_properties this {"type":"minecraft:player"}`，只给玩家亲手挖的，机器不触发。矿石再排除精准采集，防放了又挖。
- lore 只加在入口件上。材料（合金、粉尘、精华、种子、宝石）不加：带 lore 会和普通同名物叠不到一起。
- 门珍珠只进 1、2 档箱子。阶 3+ 的东西不进此批：线上最高 Lv14。

## 需读
- `pack/kubejs/data/liandong/loot_modifiers/mark_bone.json`（add_table 写法）
- `pack/kubejs/data/liandong/loot_table/tier/tier_0.json`、`tier_1.json`、`tier_2.json`
- `pack/kubejs/data/neoforge/loot_modifiers/global_loot_modifiers.json`
- `pack/kubejs/data/liandong/recipe/gateways/bone_1.json`（门珍珠组件写法）

## 步骤
1. 新建 `pack/kubejs/data/liandong/loot_table/discover/` 下 7 张表，均 `rolls:1`、`type:"minecraft:generic"`（chest_* 用 `minecraft:chest`），条目用 `weight`，数量用 `minecraft:set_count`：

| 表 | 条目（权重；数量缺省 1；★带 lore） |
|---|---|
| `ore` | `create:andesite_alloy`(20,1-2) `create:shaft`(15,2-4) `create:cogwheel`(15,2-4) `mekanism:ingot_osmium`(12,1-2) ★`create:water_wheel`(12) ★`irons_spellbooks:scroll`(12) `ars_nouveau:source_gem`(10,1-2) `apotheosis:gem_dust`(10,1-2) ★`create:millstone`(8) `mekanism:basic_control_circuit`(8) |
| `log` | `farmersdelight:cabbage_seeds`(20,1-2) `farmersdelight:tomato_seeds`(20,1-2) `ars_nouveau:sourceberry_bush`(15) `ars_nouveau:blue_archwood_sapling`(10) ★`productivebees:bee_cage`(10) `productivebees:honey_treat`(10) `vinery:red_grape_seeds`(10) |
| `crop` | `farmersdelight:onion`(20,1-2) `farmersdelight:rice`(20,1-2) `culturaldelights:corn_kernels`(20,1-2) `vinery:red_grape_seeds`(15) ★`productivebees:bee_cage`(10) `productivebees:honey_treat`(10) `ars_nouveau:sourceberry_bush`(10) |
| `mob` | `irons_spellbooks:arcane_essence`(25,1-2) ★`irons_spellbooks:scroll`(20) `apotheosis:gem_dust`(15) `ars_nouveau:source_gem`(15) `create:andesite_alloy`(10,1-2) `mekanism:basic_control_circuit`(5) |
| `chest_0` | ★`create:water_wheel`(15) ★`create:millstone`(15) ★`create:hand_crank`(15) ★`irons_spellbooks:scroll`(15) `irons_spellbooks:arcane_essence`(15,2-4) `ars_nouveau:source_gem`(10,2-3) `apotheosis:gem_dust`(10,2-3) `create:andesite_alloy`(10,2-4) |
| `chest_1` | `chest_0` 的全部条目，外加 ★门珍珠 `liandong:bone_1`、`liandong:rot_1`、`liandong:void_1`(各 8)、`create:mechanical_press`(6)、`mekanism:steel_casing`(4) |
| `chest_2` | ★门珍珠三种(各 10) `create:mechanical_press`(10) `mekanism:steel_casing`(10) ★卷轴 quality 0.2–0.6(15) `ars_nouveau:novice_spell_book`(8) `create:precision_mechanism`(6) `mekanismgenerators:heat_generator`(6) `mekanism:basic_control_circuit`(10,2-3) |


卷轴条目（jar 已证）：`{"type":"minecraft:item","name":"irons_spellbooks:scroll","functions":[{"function":"irons_spellbooks:randomize_spell","quality":{"min":0,"max":0.3}}]}`；`chest_2` 用 0.2–0.6。

门珍珠条目（**未运行**）：`{"type":"minecraft:item","name":"gateways:gate_pearl","functions":[{"function":"minecraft:set_components","components":{"gateways:gateway":"liandong:bone_1"}}]}`。

lore 函数（**未运行**）：`{"function":"minecraft:set_lore","mode":"append","lore":[{"text":"…","color":"gray","italic":false}]}`。文字固定为：
- 水车：放进流水里，它自己转。
- 石磨：接上水车，放东西进去自己磨。
- 手摇曲柄：右键按住摇，先用它试转。
- 卷轴：右键念出来。念完就没了。
- 蜂笼：右键蜜蜂装进去，换地方放出来。
- 门珍珠：找块空地对着方块右键，打完几波拿装备。带够吃的。

2. 新建 4 个修改器 `pack/kubejs/data/liandong/loot_modifiers/discover_{ore,log,crop,mob}.json`，类型 `neoforge:add_table`，`table` 指向对应表：
   - `discover_ore`：`minecraft:any_of` 列 `neoforge:loot_table_id`：`minecraft:blocks/` 下 coal、iron、copper、gold、redstone、lapis、diamond、emerald 的 `*_ore` 与 `deepslate_*_ore`，`nether_quartz_ore`、`nether_gold_ore`，`create:blocks/zinc_ore`、`create:blocks/deepslate_zinc_ore`，`mekanism:blocks/osmium_ore`、`mekanism:blocks/deepslate_osmium_ore`；加 `minecraft:random_chance` 0.03；加玩家条件 `{"condition":"minecraft:entity_properties","entity":"this","predicate":{"type":"minecraft:player"}}`；加排除精准采集（`minecraft:inverted` 包 `minecraft:match_tool`，内容照抄原版 `data/minecraft/loot_table/blocks/coal_ore.json` 里的 silk_touch 判定，jar 在 `/Users/tirn/Documents/minecraft/tools/client-test/versions/1.21.1/1.21.1.jar`）。
   - `discover_log`：oak、spruce、birch、jungle、acacia、dark_oak、mangrove、cherry 的 `minecraft:blocks/*_log`；chance 0.01；玩家条件。
   - `discover_crop`：`minecraft:blocks/{wheat,carrots,potatoes,beetroots}`；chance 0.02；玩家条件；每种用 `minecraft:block_state_property` 限最大龄（前三种 `age:7`，甜菜根 `age:3`），各写成 any_of 的一项（all_of 包 loot_table_id＋block_state_property＋block）。
   - `discover_mob`：`minecraft:killed_by_player`＋`random_chance` 0.04＋`{"condition":"minecraft:entity_properties","entity":"this","predicate":{"type_specific":{"type":"apotheosis:is_monster"}}}`。

3. `pack/kubejs/data/neoforge/loot_modifiers/global_loot_modifiers.json`：`entries` 末尾追加 `liandong:discover_ore`、`discover_log`、`discover_crop`、`discover_mob`。

4. `tier_0.json`、`tier_1.json`、`tier_2.json` 的 `pools` 末尾各加一个池：`{"rolls":1,"conditions":[{"condition":"minecraft:random_chance","chance":0.5}],"entries":[{"type":"minecraft:loot_table","value":"liandong:discover/chest_N"}]}`。不动原有池。

5. `pack/kubejs/assets/relics/lang/zh_cn.json` 加一行 `"tooltip.relics.researching.info": "没研究的能力不生效。按住 [%1$s] 研究"`，保留 `%1$s`。原文「按住 [%1$s] 进行研究...」，来自用户 10-30 原话「按shift了 被动直接没了」的待办（`docs/验收矩阵.md:362`）。

6. 跑 `python3 tools/scripts/datacheck.py`，看无新增报错；`python3 -m json.tool` 过每个新文件。

## 验收
★1 7 张表、4 个修改器、3 个档位池都在，全局注册各一次。
★2 物品 ID 全部存在（datacheck 或 `tools/scripts/auditq.py <id>`）；`novice_spell_book` 只在 `chest_2`；门珍珠不进 `chest_0`。
★3 lore 只在标 ★ 的条目上，材料无 lore。
★4 datacheck 无新增报错。行为由 W3v 场景证实。

## 边界
不动 `tier_3`、`tier_4`、`map_tier_*`、`liandong_level.json`、`22_guild_ui.js`；不跑 `tools/scripts/structure_tiers.py` 的写出；不起服。

## 断点核实
`ls pack/kubejs/data/liandong/loot_table/discover/` 与 `grep -c discover_ pack/kubejs/data/neoforge/loot_modifiers/global_loot_modifiers.json`（应 4）。

## 执行记录
11-02 W3a 执行（沙箱，不起服）：
- 新建 `loot_table/discover/` 7 张表：ore/log/crop/mob 用 `minecraft:generic`，chest_0/1/2 用 `minecraft:chest`，均 `rolls:1`、单池、条目按卡上权重与数量。
- 新建 4 个修改器 `discover_{ore,log,crop,mob}.json`，均 `neoforge:add_table`：ore 表 22 个 `neoforge:loot_table_id`（原版 8 矿 ×2＋下界 2＋锌 2＋锇 2）、chance 0.03、玩家条件、inverted+match_tool 排精准采集（内容照抄原版 jar `data/minecraft/loot_table/blocks/coal_ore.json` 实测）；log 8 原木、chance 0.01、玩家条件；crop 4 作物 any_of，各 all_of＝loot_table_id＋block_state_property（age 7/7/7/3）、chance 0.02、玩家条件；mob＝killed_by_player＋chance 0.04＋type_specific `apotheosis:is_monster`（同包 mob_gear.json 已有写法）。
- `global_loot_modifiers.json` 末尾追加 4 条，各一次。
- tier_0/1/2 末尾各加一个池（random_chance 0.5 → `liandong:discover/chest_N`），原池未动。
- relics 语言文件加 `tooltip.relics.researching.info`，保留 `%1$s`。
- 卡上两处「未运行」已按 jar 自查证实：门珍珠 `set_components` 组件写法与 `recipe/gateways/{bone,rot,void}_1.json` 配方一致（组件键、三个 gateway 值逐一核对）；`set_lore` 格式与包内 dungeons_arise 战利品表一致；`irons_spellbooks:randomize_spell` 的 ID 与 `quality:{min,max}` 字段从模组 jar `data/irons_spellbooks/loot_table/chests/additional_ancient_city_loot.json` 实测确认。
- 物品 ID 用 `tools/reports/registry/snapshot.json`（11-02 静态注册表导出）核对，28 个全部存在；矿石/原木方块 ID 同样核对无缺。
- 验证：所有改动文件过 `python3 -m json.tool` 全过；自检脚本核★1（7 表＋4 修改器＋3 池＋全局各一次）、★2（novice_spell_book 仅 chest_2、门珍珠不进 chest_0）、★3（lore 仅在标★条目、材料无 lore）0 错误。`datacheck.py` 未跑（按分工由调度器在主机跑）。

## 验收记录
