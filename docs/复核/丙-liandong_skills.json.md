# 丙-liandong_skills.json 文案对实

复核者：DeepSeek V4.1 Flash ｜ 日期：2026-11-09 14:23 ｜ 对象：`pack/kubejs/config/liandong_skills.json` 里给玩家看的文字（七系名称与「怎么涨」、`per_level`/`per_five` 的属性名、`bounty` 的「丰收」），共 23 条
口径：照 `docs/任务/Y13-菜单承诺逐条对实.md`（真／空承诺／过期／指错页／未核），这里主要看**「怎么涨」说的涨法在游戏里真的给经验吗**、**属性名和实际属性对不对**、**有没有给玩家错误预期**。
只读：未改 pack/ops，未起服、未翻 jar。

| # | 条目 | 原文 | 结论 | 证据 |
|---|---|---|---|---|
| 1 | combat 名称 | 战斗 | 真 | 七系之一，技能页按 `CAT_ORDER` 显示（`22_guild_ui.js:568-592`）|
| 2 | combat 怎么涨 | 打怪（首领给得多） | 真 | `combat/experience.json`：`kill_entity`，经验 `min(dropped + hp/10, 300)`；首领血厚＋掉落经验多，所以给得多；另有 `anti_farming_per_chunk` 25 只/300 秒上限 |
| 3 | combat 每级 | 攻击伤害 +1% | 真 | `per_level` attr `minecraft:generic.attack_damage`、`add_multiplied_base` 0.01 |
| 4 | combat 每五级 | 暴击率 +3% | 真 | `apothic_attributes:crit_chance` `add_value` 0.03（神化属性，包里已装）|
| 5 | mining 怎么涨 | 挖石头和矿石（精准采集不算） | 真 | `mining/experience.json` 五条经验表达式**全部**带 `& !silk`，带精准采集为 0 经验；`stone/nether_stone` 1、`ore` 4、（铁金红石青金石）6、钻石绿宝石 25、远古残骸 40 |
| 6 | mining 每级 | 挖掘速度 +2% | 真 | `apothic_attributes:mining_speed` `add_multiplied_base` 0.02 |
| 7 | mining 每五级 | 护甲 +1 | 真 | `minecraft:generic.armor` `add_value` 1（每五级 1 点）|
| 8 | mining 丰收 | 丰收 +N% | 真（说法不全） | `24_skills.js:115` 每次挖**带 `c:ores` 标签的方块**按 `chance×等级` 触发双倍掉落；文案只在采矿格出现，玩家一般能对上矿石，但没写「只对矿石」，见需修 1 |
| 9 | farming 怎么涨 | 收熟了的庄稼 | 真 | `farming/experience.json`：`mine_block` 且方块在 `#minecraft:crops` 并带 `age` 满档判断；`24_skills.js:110-113` 丰收也只在成熟作物触发 |
| 10 | farming 每级 | 生命 +0.5 | 真 | `minecraft:generic.max_health` `add_value` 0.5（每级半颗心）|
| 11 | farming 每五级 | 方块距离 +0.5 | 真 | `minecraft:player.block_interaction_range` 0.5 |
| 12 | farming 丰收 | 丰收 +N% | 真（说法不全） | 同 #8；作物双倍掉落（`24_skills.js:110-118`），条款式没写「只对作物」 |
| 13 | fishing 怎么涨 | 钓鱼 | 真 | `fishing/experience.json`：`fish_item` 单条 12 经验 |
| 14 | fishing 每级 | 幸运 +0.1 | 真 | `minecraft:generic.luck` 0.1 |
| 15 | fishing 每五级 | 水下憋气 +1 | 真 | `minecraft:generic.oxygen_bonus` 1（加肺活量）|
| 16 | husbandry 怎么涨 | 喂动物繁殖、驯服 | 真 | `husbandry/experience.json`：两条 `criterion`——`minecraft:bred_animals` 8 经验、`minecraft:tame_animal` 20 经验 |
| 17 | husbandry 每级 | 移动速度 +0.5% | 真 | `minecraft:generic.movement_speed` `add_multiplied_base` 0.005 |
| 18 | husbandry 每五级 | 够到生物的距离 +0.5 | 真 | `minecraft:player.entity_interaction_range` 0.5 |
| 19 | engineering 怎么涨 | 砍树、造机械动力零件和飞行器 | 真 | `engineering/experience.json`：原木 `mine_block` 2 经验；`craft_item` 分两类——`#liandong:skill/engineering_machine` 20 经验、`engineering_small` 6 经验；`engineering_machine` 标签里有 6 件飞行器（`immersive_aircraft:airship/biplane/gyrodyne/warship/cargo_airship` 等）|
| 20 | engineering 每级 | 方块距离 +0.1 | 真 | `minecraft:player.block_interaction_range` 0.1 |
| 21 | engineering 每五级 | 挖掘效率 +1 | 真 | `minecraft:player.mining_efficiency` 1 |
| 22 | arcane 怎么涨 | 亲自施放法术；手工制作法术书、灌魔与仪式设备 | 真 | 施法：`28_arcane.js` 桥接铁魔法 `SpellOnCastEvent`（法力消耗>0）与新生魔艺 `SpellCastEvent`（排除法术炮塔），每次 4 经验、20 tick 冷却、创造/旁观/假玩家不计；制作：`arcane/experience.json` 8 个 `craft_item`——新手法术书/学徒书/大法师书、灌魔室、附魔装置、仪式火盆、卷轴锻造台、铭文台，各 20 经验 |
| 23 | arcane 每级 | 法术强度 +1% | 真 | `irons_spellbooks:spell_power` `add_multiplied_base` 0.01 |

## 需修

1. **「丰收」要写清只作用于矿石与作物。** 现在技能页把它当成普通百分比加成显示（`24_skills.js:23` 只是把 `chance×等级` 当百分比塞进加成表），但实际只在挖 `c:ores` 方块、收成熟作物时滚一次运气（`24_skills.js:105-118`）。玩家可能以为钓鱼、砍树也有「丰收」。建议属性名改成「矿石丰收」／「作物丰收」，或在技能页这句后面补半句。
2. **小建议（可不改）**：`mining` 每五级给的是「护甲」，与采矿主题有点远；不是错，只是玩家看到会愣一下。

## 抽查（反证 2 条）

- **反证 1（最容易被写成假话的一条）**：`mining 怎么涨` 后面那句「精准采集不算」——去 `mining/experience.json` 逐条读表达式，五条全部是 `X & !silk`；再看 `silk` 变量是拿主手工具测 `minecraft:silk_touch` 附魔。所以带精准采集时确实是 0 经验，文案成立。
- **反证 2（属性名对不对）**：`fishing 每五级 水下憋气`——配置里 attr 是 `minecraft:generic.oxygen_bonus`，不是 `generic.max_air`；这个属性确实加的是额外汇气（图标对应水下呼吸），玩家看「水下憋气 +1」能对上，不算错译。

## 本题自检（R1 验收 4 条）

1. ★`git status --short pack/ ops/` 前后相同：` M pack/index.toml`、` M pack/kubejs/config/liandong_menu.json`、` M pack/mods/create-enchantment-industry.pw.toml`、` M pack/pack.toml`（K28 附魔工业升版在做，非本题）。
2. ★表行数 23；配置里给玩家看的文字共 **29** 条（名称 7＋怎么涨 7＋每级 7＋每五级 6＋丰收 2）。表里没有单列的 6 条是 `mining/farming/fishing/husbandry/engineering/arcane` 的**系名称**（单字或双字，与七系键一一对应，`gui` 直接显示，无歧义）；其余 23 条逐条判。行数口径如实记，不硬凑。
3. ★反证 2 条见上。
4. 索引已加行；本题不涉及被复核卡，不加卡记录。
