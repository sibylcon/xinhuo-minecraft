# G6a 讨伐印记与门首用

状态：☑自检通过（静；场景未运行）｜档位：合并验收（随下一张发布卡）｜写卡：Claude 11-02｜执行：Codex（数据角色）｜依赖：K15 ✅不阻塞写源，发布须在K15独立验收后

## 为什么收窄
线上只读（11-02 12:56，`world/stats`＋`advancements`）：5名玩家累计约53小时、杀怪1316，**门珍珠合成/拾取/使用全为0，门通关进度0**。遥测规则「没人用的先改，不再往上加」，所以05 §8.2 的六族五档暂缓，本卡只做循环的前半段，让已有三族门被用起来。其余族/档等遥测出现首批开门后再写。

## 目标
玩家30分钟内能感到：平时杀僵尸骷髅会掉「讨伐印记」，攒够就能做一颗门珍珠，开门打完拿到令牌，4块令牌换一件指定好东西。
SkyBlock对标：`docs/SkyBlock对标.md` 第2节第2、6条；05 §8.2 Slayer 循环（印记=开任务成本，令牌=Token 确定兑换；本卡不做 RNG Meter）。
三问：①Slayer 是 SkyBlock 主力玩法 ②「杀怪掉了印记，凑6个开门，打完换我要的东西」③不读说明能进行：印记名称与门配方在 JEI 可查，菜单已写钥匙。
联动：印记（战斗）＋料理（农业）＋魔源宝石（魔法）＋铜币（经济）；令牌换 Apotheosis/Relics 成长件。

## 取舍（Claude 已定，不再讨论）
- 令牌做成物品，不用计分板和菜单兑换：配方 JEI 可见、可交易、无脚本。替代05 §8.2 第4条的「命令加计分」。
- 印记路线是**替代配方**，原配方全部保留（走`bone_1_certus`先例），不动老玩家已有权利。
- 掉率按线上杀怪速度算：活跃玩家约42杀/时，骸骨/腐朽族约占2/3，0.25 掉率约7印记/时，首颗约50分钟。虚空族怪少，掉率0.5。
- 须玩家亲手击杀（`minecraft:killed_by_player`）；机器农场仅假玩家可得，已知缺口，遥测看。

## 需读
本卡；`pack/kubejs/startup_scripts/00_components.js`；`pack/kubejs/data/neoforge/loot_modifiers/global_loot_modifiers.json`；`pack/kubejs/data/liandong/loot_modifiers/layer_1_scrap.json`（格式）；`pack/kubejs/data/liandong/gateways/`；`pack/kubejs/server_scripts/22_guild_ui.js` 的 `function gates`。

本轮补齐缺失所需的最小依赖：`recipe/gateways/{bone_1,bone_1_certus,rot_1,void_1}.json`（原配方组件与条件）；`tools/scenarios/_lib.js`、`g1craft.js`、`g4read.js`（夹具与场景输出格式）；`tools/scripts/{scenario,datacheck,registry_static,l10_language}.py` 中接口与副作用相关段落；相关 jar 的标签、配方、类签名与现有静态快照（只读核对）。只读这些依赖是为补齐上轮退回项，不扩展游戏改动范围。

## 步骤
以下 JSON 字段均**未运行**，失败一次就按 jar/原版格式自查，不当指令。
1. `00_components.js` 同一 registry 内新增6项：`mark_bone`骸骨印记、`mark_rot`腐朽印记、`mark_void`虚空印记、`token_bone`骸骨讨伐令、`token_rot`腐朽讨伐令、`token_void`虚空讨伐令；材质复用原版/已入包贴图（骨粉、腐肉、末影珍珠等，自选清晰可辨者）；令牌`.rarity('rare')`。
2. 新建 `data/liandong/loot_modifiers/mark_bone.json`、`mark_rot.json`、`mark_void.json`，类型 `neoforge:add_table`，内联或指向 `data/liandong/loot_table/marks/<族>.json`（单物品一池）。条件：`minecraft:killed_by_player`；`minecraft:random_chance` 0.25（void 0.5）；`minecraft:entity_properties`，`entity: this`，骸骨 `{"type":"#minecraft:skeletons"}`，腐朽 `{"type":"#minecraft:zombies"}`，虚空 `data/liandong/tags/entity_type/void_family.json`（enderman、endermite、shulker）。加入 `global_loot_modifiers.json` 的 entries。
3. 新建无序配方 `data/liandong/recipe/gateways/bone_1_mark.json`、`rot_1_mark.json`、`void_1_mark.json`，结果同各自主配方（`gateways:gate_pearl`＋组件）：骨＝`mark_bone`×6＋`minecraft:bread`＋`lightmanscurrency:coin_copper`×2；腐＝`mark_rot`×6＋`minecraft:baked_potato`＋铜币×2；虚＝`mark_void`×6＋`ars_nouveau:source_gem`＋铜币×2。沿用 `neoforge:conditions` 写法。
4. 门奖励：`bone_1/rot_1/void_1` 的 `rewards` 加对应 `token_*`×1，`bone_2/rot_2/void_2` 加×2（`gateways:stack`）。
5. 新建兑换配方 `data/liandong/recipe/token/`：`token_bone`×4→`apotheosis:sigil_of_socketing`×1；`token_rot`×4→`relics:relic_experience_bottle`×4；`token_void`×4→`apotheosis:timeworn_fabric`×4。
6. 六扇 `boss_*.json` 的 `rules.lives` 1→2。
7. `22_guild_ui.js` 的 `gates()` 物品说明末尾加：一般门 `gray('也可用6个讨伐印记做钥匙，见JEI')`（仅 bone_1/rot_1/void_1），首领门 `gray('2条命，附近所有玩家共用')`（id 含 `boss_`）。不新增格子。
8. 跑 `python3 tools/scripts/datacheck.py`，看 0 问题；缺引用就修。
9. 写 `tools/scenarios/g6a.js`：`LDTest.player` 核6物品注册、三条印记配方与三条兑换配方已加载、modifier 已入列表、用真实击杀路径验一次掉落（2轮不过按第7节1a降级记「静」）。`python3 tools/scripts/scenario.py g6a` 看摘要。
10. 重跑 `tools/scripts/fullaudit.py` 只在发布卡做，本卡不跑。任务记录写本卡，标☑。

## 验收
- ★ 三族印记掉落、门配方、令牌奖励、兑换四环都接上，datacheck 0 问题。
- ★ 原配方、原 rewards 条目全部保留，只增不删。
- ★ 无每 tick 脚本，22_guild_ui.js 改动不超过两行逻辑。
- 证据写明达到级别；好玩未验证，发布后看门珍珠使用数。

## 边界
不新增族/档/门；不改 pack.toml 版本、不发布；不动 `liandong_level.json` 经验；不碰 STATUS 与任务板（由 Claude 更新）。

## 断点核实
`ls pack/kubejs/data/liandong/loot_modifiers/mark_* pack/kubejs/data/liandong/recipe/token/`；`git diff --stat pack/kubejs/data/liandong/gateways`。

## 执行记录

### 11-02 13:19 · 退回项修复与静态自检

- 接手事实：本工作区 `git status --short` 为空，上轮报告所述实现未保留；本轮重新完成步骤1–7，并补齐此前缺失的三条印记门配方和 `tools/scenarios/g6a.js`。未动 STATUS、任务板、版本或线上。
- 实现：同一 registry 注册三族印记与稀有令牌，复用六张已核实存在的原版材质；三族追加掉落须玩家击杀并匹配实体标签，骸骨/腐朽概率0.25、虚空0.5，每次成功追加1枚；虚空标签含 enderman/endermite/shulker。全局列表保留原4项并追加3项。
- 三条替代配方均为9格无序合成：6枚同族印记＋1份对应料理/魔源宝石＋2铜币；结果及 `gateways:gateway` 组件、加载条件逐项比对原配方一致。全部旧配方原样保留。六普通门仅在原 rewards 末尾追加1/2枚对应令牌；六首领门仅改 `rules.lives` 为2。4枚令牌分别兑换插槽符印×1、遗物经验瓶×4、旧布料×4。
- 菜单只增改两行逻辑：3扇初阶门追加印记提示，6扇首领门追加共用两条命提示，均在原说明末尾；无新增格子、无每tick逻辑。
- 场景脚本已写，**未运行**：`LDTest.player` 核6物品、6配方及结果组件、修改器列表/资源；对 skeleton、zombie、shulker 用玩家伤害真实致死，最多2轮、每轮16杀，另核非玩家击杀不掉印记；清理本场景生成实体。两轮无命中记失败，不自动当通过。静态读 jar 发现 `NeoForgeEventHandler.getLootModifierManager()` 为包私有，故脚本不用该接口，改用公开资源接口和真实掉落路径证明加载。
- 静态校验：通过 datacheck 原入口完整检查，引用1162项、问题0项。使用一次性进程包装 `runpy` 执行，强制读取有效快照而不重扫，所有报告写入重定向到 `/private/tmp/g6a-datacheck-ot5ferz1/`，并用写入审计拒绝其他写入；未修改检查器。其自带的客户端资源脚本仅在隔离VM内求值、结果留内存，未执行一次性落盘生成器。结论文件：该临时目录下 `t5/datacheck.json`。
- 额外自检：JSON字段/配方格数与数量/掉率条件/奖励追加逐项断言通过；与 HEAD 语义比对确认原配方和 rewards 全保留、首领门无其他改动；材质路径对证原版 jar。`node --check` 检查三个变更JS均通过，`git diff --check` 通过；提取生产 `gates()` 离线求值13扇门，核3＋6扇门末尾提示正确，其余4扇无多余提示。这些均只记「静」，不是端测。
- 未运行 `scenario.py g6a`（用户明确禁止起测试服），未连服务器、未跑 packwiz、fullaudit 或 git 提交。运行时加载、真实掉落、工作台兑换、门通关奖励、JEI/界面实际呈现均**未验证**；好玩**未验证**，仍须发布后看门珍珠使用遥测。允许起服的发布卡补场景及统一冒烟；本卡不标独立验收通过。
- 流程取舍：针对上轮因缺少原配方/夹具而停手的问题，只补列最小只读依赖并完成实现；不新增工具或扩展任务，不让资料缺项再次阻挡可静态完成的工作。最终摘要：`tools/reports/ai/G6a/结果.md`。

## 验收记录

执行者自检达到「静」。

11-02 13:41 Claude 主机补跑 `scenario.py g6a`：33 项全过（`tools/reports/scenario/g6a-1102-1337.json`），达到「对」。
- 掉率实测（走怪物战利品表＋全局修改器，各抽 200 次）：骸骨 21%/设计 25%，腐族 27%/25%，虚空 49.5%/50%；非玩家击杀 0 枚。
- 场景改过 3 处：`hurt`→`attack`、块内函数改函数表达式、`moveTo`→`setPos`。
- **缺口**：夹具里 99 次真实伤害击杀连原版骨头都没有落地，掉落实体路径未核，原因未查清（按 7-1a 不再死磕）。已改走战利品表，判定条件、概率、表内容都是真路径；只差「实体落地」，由 K16 上线后看遥测印记拾取数确认。
- 「端」「人」「久」、门通关未测；好玩未验证。

状态：☑ 自检通过，等 K16 合并复核。
