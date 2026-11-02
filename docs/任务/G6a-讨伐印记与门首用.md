# G6a 讨伐印记与门首用

状态：⬜待办｜档位：合并验收（随下一张发布卡）｜写卡：Claude 11-02｜执行：数据角色｜依赖：K15 ✅不阻塞写源，发布须在K15独立验收后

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

## 验收记录
