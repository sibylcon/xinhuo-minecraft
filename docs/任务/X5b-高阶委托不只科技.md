# X5b 高阶委托不只科技
状态：✅ 已验收（11-12 Claude 合并复核，x5 14/0，随 1.0.22 上线） ｜ 档位：合并（随 X5 同一维护版复核） ｜ 推荐：数据 ｜ 依赖：X5（同文件，X5 已 ☑，本卡在它之上加单） ｜ 要起测试服：是（只跑回归）
写入范围：`pack/kubejs/config/liandong_economy.json`（只加 `orders` 里的高阶单）、`tools/scripts/datacheck.py`（只加本卡一条检查）、`tools/scenarios/x5.js`（只许加断言，不放宽原有断言）；本卡

## 目标
Lv40 以上不搞工厂的人，打开委托也能抽到配得上他的单：会做饭酿酒的、养蜂养殖的、玩法术的、打怪的，都有一两张要阶 3–4 产物的高阶单。
- 起因：X5 加的四张高阶单（`orders` 里 `bulk_*`）全是工程技能、全要精英控制电路或 ME 控制器（11-10 Claude 读配置）。照现在的数据，Lv40+ 的战斗、奥术、农耕、畜牧、垂钓玩家抽到的仍是 Lv30 以下的单。外部研究闭环 C、第 7 节示例 C 指出同一问题：生产玩法要「手工、自己工业化、向别人买」都能交，一单别逼人转科技（对照见 `docs/改造/15-外部研究对照方案.md`）。
- 借鉴：Hypixel SkyBlock 花园访客订单（每种生活技能都有自己的高阶订单，产物来自玩家自己的农场）；星露谷收集包按房间分方向。
- 玩家口吻：「我不碰机器，就酿酒养蜂，60 级委托里也有一张要 24 瓶陈酿的单，正好清库存。」

## 约束
- 在战斗、奥术、农耕、畜牧、垂钓五个技能里，每个技能至少一张 Lv40+ 的高阶单；工程不再加。
- 技能有 7 个（`liandong_skills.json` `cats` 含 `arcane`），委托的 `skill_names` 只有 6 个，现有魔法单都记在战斗下。新的魔法单记到奥术下，并补上奥术的显示名；老单的技能键不改（玩家进行中的单不受影响）。
- 要的东西是该方向阶 3–4 的产物，能靠该方向自己的自动化或法术持续产出（农业机器、蜂箱离心、自动钓鱼、刷怪塔、法术产线）；不收商店、岛店能直接买到的东西，不收结构箱分档注入里直接出的，不收首领料（首领料只能靠打，改造/14 第二节）。
- 不和 X7a 大工程货单撞成同一样；X7a 还没定货单的话，在记录里写明本卡用了哪几样，交给 X7a 避开。
- 数量和报酬口径照 X5：一条成熟产线约一小时，写明产能假设；报酬与同档工程单同一量级，不能让一张单吃满当天铜上限。每日额度、铜上限、周经验上限都不改。
- 只加数据，不改 `20_economy.js` 抽单逻辑。

## 线索（11-10 Claude 查过）
- 现有单：`liandong_economy.json` `orders` 共 25 张；Lv≥40 的四张都是 `skill:"engineering"`；非工程最高是 Lv30 奥术锭（记在 combat）。
- 委托给技能经验走 `24_skills.js` `orderXp(p, cat)`，技能 20 级以上返回 0；先确认它认 `arcane`，不认就在记录写需总监，别改脚本。
- 各方向阶段与可得性：`python3 tools/scripts/auditq.py <物品>` 查来源和阶；`progression.py` 的实际最早阶在 `tools/reports/numbers/progression.json`。
- 产能：`tools/reports/numbers/output.json`（十几 MB，别整篇读）。
- X5 记录里写了 `bulk_*` 的数量依据，口径照抄。

## 交付
- 五个技能各至少一张 Lv40+ 高阶单，进 `orders`；`skill_names` 补奥术。
- datacheck 一条：每个非工程技能至少有一张 `min_level ≥ 40` 的单，物品存在且不跳阶。
- 停止线：五张以上单加好、检查和回归过了，就收。悬赏、数量曲线、抽单权重都不在本卡。

## 验收
1. ★`python3 tools/scripts/datacheck.py` 0 错误（含套利、跳阶、本卡新检查）。
2. ★`python3 tools/scripts/scenario.py x5` 全过，并加一条断言：Lv60 的玩家多抽几天，能抽到非工程技能的高阶单。
3. 回归 `scenario.py k3` 不退步。
4. 记录里每张新单写清数量依据和该物品的持续产出路线。
5. `git diff --stat` 只含写入范围内的文件。

## 断点核实
## 执行记录
- 11-10 22:27 DeepSeek V4.1 Flash：接卡。战斗/奥术/农耕/畜牧/垂钓各加一张 Lv40+ 单（共 5 张），`skill_names` 补「奥术」；datacheck 加一条覆盖检查；x5.js 加一条断言（只加，不改原有）。
- 新单与依据（数量口径照 X5：一条成熟产线约一小时；产能层宽上界只作来源证明，不当实际速率）：

| 单 | 物品 | 数量 | 报酬 | 技能/等级 | 一小时产能假设 | 持续产出路线 |
|---|---|---|---|---|---|---|
| `bulk_stew` 大锅炖菜 | `farmersdelight:beef_stew` | 32 | 140 | farming/40 | 自动炖锅 32 份 | Create 机械臂+炖锅阵列（产能层 `beef_stew` Create 加工 72000/h 宽上界） |
| `bulk_honey` 蜂场蜜块 | `minecraft:honey_block` | 16 | 100 | husbandry/40 | 4–5 个蜂箱约 64 瓶 → 压实 16 块 | 蜂箱自动采蜜 + 机械臂灌瓶 + Create 压实 |
| `bulk_puffer` 河豚急单 | `minecraft:pufferfish` | 24 | 96 | fishing/40 | 自动钓鱼机约 24 条 | Create 部署器持鱼竿自动钓（产能层女仆/蜜蜂钓鱼链） |
| `bulk_gunpowder` 火药备货 | `minecraft:gunpowder` | 128 | 160 | combat/50 | 刷怪塔 128 份 | 苦力怕/恶魂刷怪塔（产能层 Apothic 刷怪笼源） |
| `bulk_magiccloth` 魔法布大单 | `irons_spellbooks:magic_cloth` | 16 | 120 | arcane/50 | 16 布 | 铁魔法注魔 + 机械臂（产能层 Create 加工源） |

- 选物过程（含放弃的）：
  - 先用过 `vinery:red_wine`（陈酿，最贴玩家口吻）：产能层没有红酒自动源，报「未建模:vinery:red_wine」。写入范围不含产能层/known，改选已有源的 `beef_stew` 大单（同做饭，炖锅可自动化）。
  - 先用过 `minecraft:prismarine_shard`：它的一步配方 `create:haunting/lapis_recycling`（青金石→海晶碎片）触发「边界:Create 加工」上界未验证，且套利检查报「买青金石 2 铜交委托 2.5 铜」；换成 `gunpowder`。
  - 先用过 `ars_nouveau:magebloom_fiber`：岛店魔花 2 铜 → 4 纤维 → 交委托赚，套利报错；换成 `magic_cloth`（一步配方无商店可买材料）。
  - 5 件都不在系统商店/岛店直购、不在 `pack/kubejs/data/liandong/loot_table/tier/` 分档注入、不是首领料；5 件都已在产能层有自动源（`产出源` 非空），改完产能层「未完成连接 0」。
- 套利：`overlaycheck.py` 改完报 6 项全已记录、未记录 0（此前新增单一度报 prismarine/magebloom 两条，换物后消失）。
- 检查与回归：`datacheck.py` **rc=0**（静态 0、叠加未记录 0、阶段跳阶已记录 6/未记录 0、产能 25 条未记录 0、各层未记录 0），日志 `/tmp/dc-x5b2.log`；`scenario.py x5` **14/14**（含新断言「Lv60能抽到非工程高阶单」True，`tools/reports/scenario/x5-1110-2240.json`）；`scenario.py k3` **79/79**（`k3-1110-2241.json`）。
- 与 X7a 的货单没有撞：本卡用了炖菜、蜂蜜块、河豚、火药、魔法布五样，X7a 定货单时避开即可（X7a 卡还未写货单）。

## 顺手发现
- 生活技能物品在 `progression_anchors.json` 里没有锚点（items rules 只覆盖 Mek/ME/飞机/列车等科技里程碑），实际最早阶被箱子/基础配方压到 0，所以「阶 3–4」只能按产线后期判断，阶段体检也不会报跳阶。要按阶写卡，得先给生活技能补锚点（建议 Claude 开卡，不在本卡范围）。
- 产能层对食物类几乎不建模（`apple_pie`/`honey_bottle` 等都无源），农耕/畜牧高阶单的可选面因此很窄；这次只能选 `beef_stew` 这种已有 Create 产线建模的。

## 验收记录
- 11-10 22:45 DeepSeek V4.1 Flash 自检（合并验收档，达「静＋对」级）：
  1. ★`datacheck.py` **rc=0**，含套利、跳阶与本卡新检查（非工程五技能各一张 ≥40 单；奥术显示名）。✅
  2. ★`scenario.py x5` **14/14**，新断言「Lv60能抽到非工程高阶单」True。✅
  3. `scenario.py k3` **79/79** 不退步。✅
  4. 每张新单的数量依据与持续产出路线见上表。✅
  5. `git diff --stat` 本卡只 `liandong_economy.json`（orders + skill_names）、`datacheck.py`（X5b 检查）、`x5.js`（一条断言）。✅
  - 未测：端（委托页新单显示与中文名）、人（Lv40+ 玩家实际抽单体验）；数量仍是产线假设，未实机计时。
- 11-12 00:40 Claude 合并复核（非执行者）：亲手跑 `remote.sh scenario x5` 14/0（`tools/reports/scenario/x5-1112-0026.json`，ld-test，20 TPS），合并树 datacheck 0，随 K30 发 1.0.22。✅
