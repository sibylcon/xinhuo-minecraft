# E 任务书总纲（E2a–E11、D6 共用，P5 10-26 Claude；同日按 p5-review 修订）

> **历史用途（2026-11-13）**：FTB任务书已按 [E13](E13-任务书下线与旅人手记.md) 下线。本文保留原格式、预算与校验事实，只供追溯，不是当前任务书恢复或同步指令；新版文明手册以 [22b](../改造/22b-差距与落地.md) 与 [XH9](XH9-文明手册首段.md) 为准。

只按需读相关一节：`sed -n '/^## 1/,/^## 2/p' docs/任务/E-任务书总纲.md`。数字只在 `tools/scripts/quest_rules.json`，本文只讲依据。

## 1 文件与格式（FTB Quests 2101.1.37；E2b 实测，静/对级；端/人/久未测）
- 目录 `pack/config/ftbquests/quests/`：`data.snbt`、空的 `chapter_groups.snbt`（`chapter_groups:[]`）、`chapters/<文件名>.snbt`（一章一文件）、`lang/zh_cn.snbt`（全部中文）；首版不建 `reward_tables/`（第 3 节），不用章节分组。✅ BaseQuestFile 710–835 行
- E2b 实测：加载调用 `Chapter.addQuest` 就无条件标脏，停服总会执行原生保存；源必须使用原生保存格式（样板已规范化），否则即使 version 正确也会漂移。空 chapter_groups 文件也必须随源保留。
- data.snbt 必写 `version: 13`：版本不符也会标脏；保持原生格式才能避免哈希漂移。✅ VERSION 与 786 行。`fallback_locale: "zh_cn"`：键名 ✅，作用是英文客户端也显示中文。另须 `drop_loot_crates: false`、不配应急物品。E2b 实测默认值分别为 `false`、`false`、`"disabled"`；不配置 `emergency_items` 或写空列表，`allow_emergency_items` 不是原生字段。英文 locale 回退中文已通过服务端翻译接口确认，图形显示仍未测。
- ID 是 16 位大写十六进制，全局唯一，范围 `0000000000000002`～`7FFFFFFFFFFFFFFF`。E2b 实测：0/1 保留，8～F 开头超出 `Long.parseLong` 范围会重生成并丢失依赖。生成：`python3 -c "import secrets;print(f'{secrets.randbelow(2**63-2)+2:016X}')"`。
- 文本只写 lang，键为 `<类型>.<ID>.<子键>`：类型 chapter/quest/task/reward，子键 `title`/`quest_subtitle` 为字符串，`quest_desc`/`chapter_subtitle` 为字符串列表。✅ TranslationKey、TranslationManager 213 行
- 字段 ✅：
  - 任务：`id x y dependencies tasks rewards`，可选 `shape size optional can_repeat repeat_cooldown(秒) hide_until_deps_visible`。
  - 章节：`id filename order_index quests default_repeatable_quest consume_items`（E2b 实测：按总纲章节顺序，将当前存在的章节从 0 连续编号；两章样板是 0/1，全书八章是 0～7）。
  - 物品任务：`type:"item" item count(L) consume_items`。
  - 物品奖励：`item count`（`random_bonus` 首版不写，第 3 节）。命令奖励：`command permission_level silent`。奖励通用：`team_reward`（三态）。
  - E2b 实测：`item` 字符串可以读取，原生保存为 `{id,count:1}`；任务数量只读外层 `count`（省略=1），物品奖励外层 `count` 非零时优先，否则取内层数量。样板采用原生格式，P1 内层 1 + 外层 3 实发 3 铜。
- 领取 ✅（TeamData 345–395、Quest 1021、Reward 265）：
  - 进度按队伍记。`team_reward:false` 的奖励每个队员各领一次。
  - 可重复任务里，**某个玩家领完全部奖励**就整队重置并开始冷却，只清掉这个人的领取记录，其他队员本轮领不到。
  - 所以：一次性任务的奖励全部用 `team_reward:false`；悬赏奖励全部用 `team_reward:true`，由领取者代全队领。
  - 冷却存在 `world/ftbquests/<队伍>.snbt` 的 `repeatable` 键里，跨重启保留（E2b 实测：首领后写入，冷重启仍保留且阻止交货；600 秒到期后可再交货领取；E10 用正式章复测）。
- 部署 ✅（mc-update 35–40 行）：只覆盖、不删除。章节文件名一经上线，永不改名、不删；线上不用游戏内编辑器。
- 已知限制：玩家换队后，能在新队已完成的任务上再领个人奖励（FTB 按队记领取）。影响有上限：技能点受 12 投入上限约束，铜币受队伍数限制。接受，列入真人观察。

## 2 章节与成长顺序（任务数、铜币、技能点见 JSON）
| 序 | 文件名 | 章 | 卡 | 主线 |
|---|---|---|---|---|
| 0 | pioneer | 拓荒 | E3 | 生存起步、公会柜台与第一枚铜币、四季提示、领地/传送 |
| 1 | farmstead | 田园 | E4 | 四季作物、温室、农夫乐事、酒与茶、饮食多样 |
| 2 | ranch_harbor | 牧场与渔港 | E5 | 屠宰鞣制、蜜蜂与蜡、潮汐钓鱼、海鲜、蜡封组件 |
| 3 | gears | 齿轮时代 | E6 | 机械动力→黄铜→电力/通用机械/AE2 入门；动力农业、生物柴油、飞机 |
| 4 | adventurers | 冒险者公会 | E7 | 地牢、暮色、灾变/莫氏 Boss、下界末地、地下花园、神化 |
| 5 | arcana | 奥术 | E8 | 新生魔艺、铁魔法、稀有鱼/兽皮/蜡入魔、共鸣机构 |
| 6 | endgame | 终局 | E9 | 聚变、MekaSuit、终极电路、终极 Boss、神话装备、图鉴 |
| 7 | weekly_bounty | 每周悬赏 | E10 | 可重复、上交物资、队伍奖励 |

规则：
- 跨章依赖只能指向更早的章，除拓荒外每个任务至少有一个依赖。
- 因此跨线节点放在后一章：动力收割、生物柴油、飞机放齿轮时代；燃烧灰烬召唤 Ignis 放冒险者公会；共鸣机构放奥术。
- 拓荒章末解锁 1–4 章入口，每章 1 个章末任务。

## 3 奖励预算（与 B 对账）
- B 的数字：订单每人每天最多 4 单、80～120 铜；研习 80 铜/点（每系最多 2 点）、重置 20；催化物 240/240/600；领地每区块 200。B 的预算模型里任务奖励为 0（`tools/reports/review/stage4b-budget.json`）。
- 铜币（一次性，每人各领）：全书 ≤1200 铜，即 10 个满额订单日，按 6 周通关摊销约 29 铜/天。悬赏每队每周 ≤60 铜，约 9 铜/天。
  - 最低档订单玩家：80+29+9=118，仍在 B 的 80～120 区间内。
  - 满额订单玩家约 158/天，多出的部分是一次性里程碑，不会随天数增长。80～120 是 B 的订单区间，不是加上任务后的总收入上限；长期平衡未测，留给久级观察。
  - 1200 够买齐六系研习（960），但不够同时再买齐三种催化物（1080），订单仍是主收入。
- 技能点：每系 3 点，全书 18 点，在 B 建议的 2～4 内。起始 2 + 实践 ≤8 + 研习 ≤2 + 任务 3 = 15，超过投入上限 12，所以任务点只加速、不加强度。每个任务最多 1 点，只发一次；悬赏不发技能点。
- 物品：
  - 不发订单交货物、催化物（两者都读经济配置）、翡翠及以上硬币、创造/刷怪/指令类物品。
  - 共鸣机构全书最多 1 个（4A：可作阶段奖励，但不能绕过工业链）。
- 奖励全是确定值（首版）：
  - 只用 item、command（仅技能点）、xp、xp_levels。random/choice/loot/all_table 等要引用奖励表的类型都不用，也不建 `reward_tables/`。
  - 物品奖励不写 `random_bonus`（或写 0）；奖励物品只写 ID 和数量，不带 components，防止钱包、潜影盒、收纳袋夹带硬币或禁发物品。
  - 于是每个奖励数量固定，静态加总就是上界；技能点只能出现在任务自己的命令奖励里，没处可藏。
  - 理由：随机奖励乐趣有限，却要多一套表文件、权重和抽取次数估算、嵌套表环检测，还多一处可能被 FTB 改写的文件。以后要加，先开规划卡定保守上界：random/choice 取表内最大项，loot 取抽取次数×最大项，all_table 取总和，嵌套表递归，遇环或未知表引用直接拒绝，表里不放硬币和技能点。
- 悬赏只用原生 `can_repeat` + `repeat_cooldown:604800`：领奖后按队伍滚动计时 7 天，不设统一周一刷新，也不罚断签（同 B）。

## 4 校验项（E2a 实现，各卡验收靠它）
模式（退出码：0 通过，1 有规则错误，2 用法被拒）：
- 生产模式（默认，唯一可作证据）：root 默认 quest_dir，a–h 全部严格，没有任何放宽开关，并拒绝 `tools/quests/` 下样板、探针里出现过的任何 ID（防止照抄时把样板任务带进 pack）；报告写 JSON 的 `report`，记 mode、root、final、快照指纹。章节卡、E10、E11、D6 只认它。
- 样板模式 `--fixture --root <目录>`：只给 `tools/quests/template`、`tools/quests/probe` 和验收负例副本用。按 JSON `fixture.relax` 只放宽四项：任务数下限、各系点数由「恰好等于」改为「不超过」、必含节点、`--final` 齐全；上限、结构、重复、禁发、中文照常。root 在 pack/ 内或与 `--final` 同用 → 退出 2；报告单独写 `fixture.report`。
- `--registry builtin`（脚本内置小注册表）只能与 `--fixture` 或 `--self-test` 同用，生产模式必须用真实快照。
- 测试服里临时把冷却缩短为 600 秒（长于一次重启，才能证明重启后仍在冷却）的副本不跑校验器：只许改那一行并留 diff，对账用改动前源目录的摘要。

检查项：
- a 文件：只允许第 1 节列出的文件（JSON `file.allowed_dirs`，没有 reward_tables/）。章节文件名属于 JSON；data.snbt 的 version/fallback_locale/drop_loot_crates 与 JSON 一致，emergency_items 空或省略；chapter_groups 只能为空。
- b ID：格式合法、全局唯一、非全 0；依赖存在、无自依赖、无环；同章坐标不重叠。
- c 顺序：`order_index` 按 JSON 章序对当前章节连续编号；跨章依赖只指向更早的章；除拓荒外无根任务；悬赏只依赖拓荒。
- d 中文：每章有 title；每个任务有 title 和 quest_desc，含汉字、至少 10 字；lang 里没有孤儿键；标题/描述/文件名不含 forbidden_text。
- e 注册表：物品、流体、实体、进度、维度、生物群系、结构、统计 ID（含 `#标签`）都在快照里。快照指纹（mods 元数据 + kubejs startup/data 的哈希）与 pack 不符就报错；没有快照时报「先做 E2b」。
- f 奖励：
  - 类型只能是 JSON 白名单四种；random/choice/loot 等奖励表类型、random_bonus>0、奖励物品带 components 都报错。铜币按面值折算，单任务、每章、全书、悬赏每周都不超上限。
  - 命令只允许技能点正则，permission_level 2、silent。各系点数与 JSON 完全一致（样板模式为不超过），`--final` 时全书每系 2～4 点。
  - 禁发物品查全部物品奖励；纯勾选任务不发铜币和技能点。
- g 重复：只有悬赏章可重复，章节默认值和任务字段都要看。悬赏冷却 604800、奖励全部 team_reward:true、物品任务 consume_items:true；一次性任务反之。
- h 必含节点：JSON 里每章的 required_task_items、required_kill_entities 都出现在该章任务里（样板模式不查）；`--final` 要求 8 章齐全。

## 5 写作规范与命令
- 标题不超过 14 字。描述 1–4 行，写清做什么、在哪做（JEI、`/guild`、`/farmguide`）、通往哪条联动线；不写没核实的数值；颜色码用 `&`。可选支线设 `optional:true`。
- 查 ID：`python3 tools/scripts/verify_quests.py --find 关键词`（在快照中搜索）。
- 自检：`python3 tools/scripts/verify_quests.py --chapter <文件名>`，退出码 0，摘要里的任务数、铜币、各系点数与 JSON 一致。章节卡只用生产模式，不加 `--fixture`。
- 改动范围核对：`find pack -type f -newermt '<开卡时间>' | grep -v config/ftbquests/quests` 应为空。
- 测试服同步（只用于运行卡）：`rsync -a --delete pack/config/ftbquests/ test-server/config/ftbquests/`，测试服原本没有这个目录。
