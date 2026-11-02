# W3c 发现物走查
状态：⬜ ｜ 档位：只自检 ｜ 调度器文书 ｜ 依赖：W3v

## 目标
新玩家捡到每件发现物后，知道下一步干什么。走查（静），按 AGENTS 第 0 节。

## 需读
`docs/任务/W3a-捡到才发现数据.md`、`pack/kubejs/data/liandong/loot_table/discover/`；配方用 `python3 tools/scripts/auditq.py <id>` 查，不整篇读 `docs/全量台账.md`。

## 步骤
对 W3a 7 张表里的每个物品回答，写成本卡「执行记录」的表格：
1. 手里有了它，能不能马上用？不能的话缺什么，缺的东西生存里哪来？
2. 带 lore 的物品，lore 说的和实际一致吗（对证资料库或 auditq）？
3. `ars_nouveau:novice_spell_book` 拿来就能施法吗？（`docs/资料库/专题/05-新生魔艺与附属.md` 第 34 行起）
4. 标出断档（拿到后 5 分钟内做不了任何事）和纯等待。

## 验收
每个物品都有结论；断档项写明建议的改法，结果写「需总监」交 Claude。

## 边界
只写本卡，不改游戏数据，不起服。

## 断点核实
本卡「执行记录」有表格。

## 执行记录
11-02 W3c 执行（沙箱，全静）。7 张表逐条核过：物品、权重、数量、lore 与 W3a 卡一致；物品 ID 均在 `tools/reports/registry/snapshot.json`。工具说明：`auditq.py` 在本工作区跑不了（依赖 `tools/reports/costaudit/full.json`，沙箱未生成），改用 grep `docs/全量台账.md`＋资料库专题＋jar 直查（字节码/数据文件/配置），结论不受影响。

### 逐物品走查表（28 个去重物品）

| 物品 | 出现表 | 1. 拿到马上能干嘛（缺什么、哪来） | 2. lore 一致性 | 3. 断档/等待 |
|---|---|---|---|---|
| `create:andesite_alloy` | ore/mob/chest_0/1 | 手工配方（安山岩＋铁粒/锌粒，专题02:20），可造轴/齿轮/曲柄，无需机器 | —（材料无 lore，正确取舍） | 无 |
| `create:shaft` | ore | 传动件，与水车/磨盘拼机器即用 | — | 轻：单独无机器可插，属组装件 |
| `create:cogwheel` | ore | 同上 | — | 轻：同上 |
| `mekanism:ingot_osmium` | ore | 攒 Mek 线（钢机壳/电路都吃锇）或卖系统回收（16 个 5 币，`liandong_economy.json` sell.osmium） | — | 无（有即时出口） |
| `create:water_wheel`★ | ore/chest_0/1 | 放进流水就转（专题02:20） | ✅「放进流水里，它自己转」 | 无 |
| `irons_spellbooks:scroll`★ | ore/mob/chest_0/1/2 | 右键直接施放一次，绕过法力冷却（专题06:22），念完即耗 | ✅「右键念出来。念完就没了」 | 无 |
| `ars_nouveau:source_gem` | ore/mob/chest_0/1 | 交订单（16 个 30 币，min_level 0）/卖回收/进共振构件（专题05 第五节） | — | 无 |
| `apotheosis:gem_dust` | ore/mob/chest_0/1 | 切割台升级材料（专题07:53）；但订单收 8 粉 50 币要 20 级（线上最高 Lv14 够不着），砸粉得先有神化宝石 | — | **断档**：初期无任何出口，纯囤。见建议① |
| `create:millstone`★ | ore/chest_0/1 | 接动力（水车/曲柄＋轴）、投料即磨 | ✅「接上水车，放东西进去自己磨」 | 无（掉落表件互补） |
| `mekanism:basic_control_circuit` | ore/mob/chest_1/2 | Mek 机器配方件；自制要冶金灌注机（jar：锇锭＋红石 20） | — | **断档**：无回收出口，单独无用。见建议② |
| `farmersdelight:cabbage_seeds` | log | 直接种耕地→卷心菜（收藏收，专题10:156） | — | 无 |
| `farmersdelight:tomato_seeds` | log | 直接种→番茄（收藏收） | — | 无 |
| `ars_nouveau:sourceberry_bush` | log/crop | 直接种出魔源浆果丛（全年作物，专题05 第五节） | — | 无 |
| `ars_nouveau:blue_archwood_sapling` | log | 种下长祖木树 | — | 无（长成有等待，原版常识） |
| `productivebees:bee_cage`★ | log/crop | 找到蜜蜂（原版蜂巢常见）右键装走（专题11:17 蜂笼搬蜂） | ✅「右键蜜蜂装进去，换地方放出来」 | 无 |
| `productivebees:honey_treat` | log/crop | 蜂蜜零食，引蜂/育蜂/遗传（专题11:17），有原版蜜蜂就能喂 | — | 无 |
| `vinery:red_grape_seeds` | log/crop | 种在任意实心方块上（jar 核 `GrapeBushBlock.mayPlaceOn`=实心渲染即过）→采葡萄→踩汁发酵（专题10:86） | — | 无 |
| `farmersdelight:onion` | crop | 直接种/吃（收藏收） | — | 无 |
| `farmersdelight:rice` | crop | 要种在水里（jar 核 `RiceBlock.canSurvive` 要 `FluidTags.WATER`）；附近有水就能种 | — | 轻：没水要找水面，两步能解决 |
| `culturaldelights:corn_kernels` | crop | 种耕地→玉米；玉米粒本包可榨油（专题10:139） | — | 无 |
| `irons_spellbooks:arcane_essence` | mob/chest_0/1 | 交订单（16 个 40 币，min_level 10，线上可达） | — | 无 |
| 门珍珠 `liandong:bone_1/rot_1/void_1`★ | chest_1/2 | 空地对方块右键开门，bone_1 四波（骷髅→流浪→药水怪→变异骷髅首），奖励 2 件词缀装＋精华＋宝石粉（本包 `gateways/bone_1.json` 逐项核）；珍珠是消耗品（专题08:129,147） | ✅「找块空地对着方块右键，打完几波拿装备。带够吃的」（带食物合理：战斗窗口 5 分钟） | 无 |
| `create:hand_crank`★ | chest_0/1 | 右键按住摇即产动力，零门槛试转 | ✅「右键按住摇，先用它试转」 | 无 |
| `create:mechanical_press` | chest_1/2 | 需动力＋轴才开工 | —（无 lore） | **轻断档**：无 lore 提示要动力。见建议⑤ |
| `mekanism:steel_casing` | chest_1/2 | Mek 机器框架；钢链需灌注机（jar：富集铁＋碳 10→钢粉→烧锭），新玩家无 Mek 设备时是纯材料 | — | **断档**：无回收出口。见建议② |
| `ars_nouveau:novice_spell_book` | chest_2 | 拿来就能施法，见下 | —（无 lore） | 无 |
| `create:precision_mechanism` | chest_2 | 阶梯材料：共振构件/燃烧灰烬/深层无尽门；订单 min_level 20 | — | 轻断档，属阶梯设计，不建议改 |
| `mekanismgenerators:heat_generator` | chest_2 | 放下塞固体燃料就发电（Mek 热力发电机） | —（无 lore） | **断档**：电没有去处（需 Mek 电缆＋机器）。见建议④ |

### 专项 3：`ars_nouveau:novice_spell_book` 拿来就能施法吗——能（静核）
- jar 证：`SpellBook` 物品只挂 `SPELL_CASTER` 组件，新书槽位空；但 `GuiSpellBook` 打开时用 `GlyphRegistry.getDefaultStartingSpells()` 预填初始法术，该列表按 `Config.isStarterEnabled` 过滤。
- 测试服默认配置 `config/ars_nouveau/glyph_*.toml` 里 `starter = true` 的只有 5 个：break、harm、projectile、self、touch（一阶，novice 书都能用）。
- 结论：新玩家捡到书，打开即可拼「投射＋伤害」这类初始法术并用自身魔力施放，不缺前置；进阶走抄写台/菜单领笔记（专题05:34–36）。端未测。

### 断档清单与建议改法（都属数据改动，不属本卡边界，交总监）
① `apotheosis:gem_dust`：加进 `liandong_economy.json` 的 `system.sell`（量级参照锇锭 16 个 5 币，如 8 粉 5 币），或把 `gem_dust` 订单 `min_level` 从 20 降到 10 左右。理由：它出现在 4 张表、权重不低，且门奖励一次就给 8 个，容易囤积但无处可用。
② `mekanism:basic_control_circuit`、`mekanism:steel_casing`：加进 `system.sell` 回收表。理由：两者是 Mek 机器配方件，玩家没有灌注机前纯囤货；同表其他材料都有回收出口，只这两件没有。
③ `create:mechanical_press`：可考虑补一句 lore「接上动力，东西放进去自己压」（写法照抄水车/石磨）。理由：压机是 chest_1/2 唯一不提示怎么用的机器件；是否加由总监定（本卡未改数据）。
④ `mekanismgenerators:heat_generator`：同理可补 lore「塞煤发电，用电要接导线」。轻断档，可不动。
⑤ 纯等待：无新增。作物生长、发酵 6000t 等属过程时间，不是「拿到后无事可做」的纯等待；磨盘/压机开工所需件在同池掉落表互补。

## 验收记录
