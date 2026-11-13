## 执行记录

### 11-08 12:21 Codex · 步骤 1 暂停
- 已跑接手体检、核对占用、读取需读段落并按全量台账及迁移规则逐件初筛；未修改游戏数据或校验器，未起服、未碰线上、未提交。
- **需总监：矿崖候选需补至少 1 件合规商品。** 本卡矿崖候选正好 6 件；步骤 1 明令排除讨伐门材料，而 `minecraft:amethyst_shard` 实际用于 `liandong:gateways/bone_1`，排除后只剩 5 件，不能满足正好 6 件。请明确补选候选或调整范围，执行窗口不自行扩池。
- 证据：`tools/reports/costaudit/uses.json` 全量「被吃」筛 `epoch/gateway`，紫水晶碎片命中 `gateways:basic/enderman`、`liandong:gateways/bone_1`；源文件 `pack/kubejs/data/liandong/recipe/gateways/bone_1.json:16` 确认为配方材料。`auditq.py` 默认只显示前 8 条用途，单跑该命令看不到后面的门配方，须核全量索引。
- 初筛另已排除 `productivebees:advanced_oak_beehive`（命中 items 中 stage 2）；迁移规则实际数组名是 `items`，按该数组逐件 fnmatch，未改文件。
- 验证：仅到静态筛选；验收 1–4 未测（尚未写源）。本卡不标自检通过，H8b 依赖仍未满足。
- 续接：Claude 补齐矿崖候选后，从步骤 1 继续，其他岛仍需完成定价、36 件表与全部验收。

### 11-08 Claude · 答需总监
- 矿崖：剔除 `minecraft:amethyst_shard`（`liandong:gateways/bone_1`、`gateways:basic/enderman` 用料，Codex 判断正确），补 `mekanism:raw_tin`——Mekanism 青铜/合金起步要锡，野外锡矿比锇少见，玩家「去矿崖买锡」理由充分；备选 `mekanism:raw_lead`、`minecraft:raw_copper`。三件已按全量 `uses.json` 核：无 gateway/epoch 用途、未命中阶锁、不在 `system.buy`/`system.sell`。
- 卡面更正：迁移规则数组名 `items`；门/纪元材料判定改用 `uses.json` 的 `used`（auditq 截断前 8 条）。其余岛按原步骤做，若再遇候选不足，先用该岛候选池注明的 `auditq.py --mod` 补，补的件同样过四条规则，不必再停。

## 顺手发现

### 11-08 12:31 Codex · 步骤 1–4
- 依据：full.json / uses.json 全量台账、迁移规则 items、system；配方由 registry_static.load_resources 静态读 jar。36 件存在，无阶≥2命中、无 gateway/epoch 用途、无菜单重复，各岛≥2模组。用途为 Codex 推算，实际好玩未验证。
- 渔港补普通饵和鱿鱼触手；工坊以基础电路补第二模组，优先保留动力、传动、机壳和工具，舍眼镜；牧场剔除阶2高级蜂箱，补鸡蛋、草料、蜗牛壳，装饰排末。矿崖按总监补锡。
- 定价：世界种子/作物/原矿4个8–10铜；功能方块/书40–80铜。合成件已查材料：饵含种子/骨粉及特殊材料，蜂笼含蜂蜜瓶，甜点含蜜脾，草料9小麦，镐3铁，TNT5火药，轴用合金，齿轮用轴，机壳用合金/原木，扳手用金板，电路用锇/红石，羊皮纸用纤维。材料无菜单售价，按卡的缺价档15–40铜定价，未编造材料单价。触手/蛋/壳为生物或世界产出，每4个8–10铜；墨水1个20铜。
- 唯一与收购表重合的基础电路：30×8=240 > 5×1.5×1×4=30。其余无直接收购重合。原有 economy 各段文本保留，只追加 island；校验器仅改指定末尾与摘要。

| 岛（师傅） | 物品 ID | 模组 | count | cost（铜） | 阶段锁（阶 / 规则） | 玩家用途（推算） |
|---|---|---|---:|---:|---|---|
| 渔夫 | `tide:lucky_bait` | tide | 4 | 20 | 未命中 | 挂幸运饵继续钓鱼 |
| 渔夫 | `tide:magnetic_bait` | tide | 4 | 30 | 未命中 | 挂磁性饵继续钓鱼 |
| 渔夫 | `tide:bait` | tide | 4 | 15 | 未命中 | 补充普通鱼饵 |
| 渔夫 | `tide:angling_table` | tide | 1 | 60 | 未命中 | 改装钓具 |
| 渔夫 | `oceansdelight:tentacles` | oceansdelight | 4 | 10 | 未命中 | 切成海鲜食材 |
| 渔夫 | `tide:fish_display` | tide | 1 | 40 | 未命中 | 展示钓获 |
| 农夫 | `farmersdelight:cabbage_seeds` | farmersdelight | 4 | 8 | 未命中 | 种卷心菜做饭 |
| 农夫 | `farmersdelight:tomato_seeds` | farmersdelight | 4 | 8 | 未命中 | 种番茄做饭 |
| 农夫 | `farmersdelight:onion` | farmersdelight | 4 | 8 | 未命中 | 种洋葱补齐菜园 |
| 农夫 | `vinery:red_grape_seeds` | vinery | 4 | 10 | 未命中 | 种红葡萄酿酒 |
| 农夫 | `vinery:white_grape_seeds` | vinery | 4 | 10 | 未命中 | 种白葡萄酿酒 |
| 农夫 | `farmersdelight:rich_soil` | farmersdelight | 1 | 20 | 未命中 | 铺土种作物 |
| 牧人 | `productivebees:bee_cage` | productivebees | 1 | 20 | 未命中 | 捕捉野蜂带回家 |
| 牧人 | `productivebees:sturdy_bee_cage` | productivebees | 1 | 40 | 未命中 | 用结实蜂笼收蜂 |
| 牧人 | `productivebees:honey_treat` | productivebees | 1 | 20 | 未命中 | 喂蜜蜂甜点 |
| 牧人 | `minecraft:egg` | minecraft | 4 | 8 | 未命中 | 尝试孵小鸡 |
| 牧人 | `minecraft:hay_block` | minecraft | 1 | 15 | 未命中 | 给牲畜备草料 |
| 牧人 | `naturalist:capture_net` | naturalist | 1 | 20 | 未命中 | 拿捕虫网抓蝴蝶、蜗牛带回家养（{T} Claude 替换蜗牛壳） |
| 矿工 | `create:raw_zinc` | create | 4 | 8 | 未命中 | 熔炼锌作黄铜原料 |
| 矿工 | `mekanism:raw_osmium` | mekanism | 4 | 10 | 未命中 | 熔炼锇作科技原料 |
| 矿工 | `mekanism:raw_tin` | mekanism | 4 | 8 | 未命中 | 熔炼锡作青铜原料 |
| 矿工 | `minecraft:iron_pickaxe` | minecraft | 1 | 24 | 未命中 | 拿铁镐挖矿 |
| 矿工 | `minecraft:tnt` | minecraft | 1 | 20 | 未命中 | 去野外炸矿 |
| 矿工 | `minecraft:lapis_lazuli` | minecraft | 4 | 8 | 未命中 | 补附魔青金石 |
| 匠师 | `create:water_wheel` | create | 1 | 40 | 1 / create:water_wheel | 装水车给产线供动力 |
| 匠师 | `create:shaft` | create | 4 | 15 | 1 / create:shaft | 接传动轴 |
| 匠师 | `create:cogwheel` | create | 4 | 20 | 1 / create:cogwheel | 接齿轮传动 |
| 匠师 | `create:andesite_casing` | create | 1 | 20 | 未命中 | 搭建安山机器 |
| 匠师 | `create:wrench` | create | 1 | 30 | 未命中 | 调整机器朝向 |
| 匠师 | `mekanism:basic_control_circuit` | mekanism | 1 | 30 | 未命中 | 备科技机器电路 |
| 术士 | `ars_nouveau:novice_spell_book` | ars_nouveau | 1 | 80 | 1 / ars_nouveau:novice_spell_book | 打开新手书施法 |
| 术士 | `ars_nouveau:worn_notebook` | ars_nouveau | 1 | 40 | 未命中 | 打开手册查配方 |
| 术士 | `ars_nouveau:sourceberry_bush` | ars_nouveau | 4 | 8 | 未命中 | 种魔源浆果 |
| 术士 | `ars_nouveau:magebloom` | ars_nouveau | 4 | 8 | 未命中 | 加工魔艺花 |
| 术士 | `ars_nouveau:blank_parchment` | ars_nouveau | 1 | 20 | 未命中 | 备魔法用品材料 |
| 术士 | `irons_spellbooks:common_ink` | irons_spellbooks | 1 | 20 | 未命中 | 用墨水制作卷轴 |
