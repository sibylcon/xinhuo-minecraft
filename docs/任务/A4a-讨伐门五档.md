# A4a 讨伐门五档，删外来门
状态：⬜ 11-10 Claude 写卡 ｜ 档位：合并 ｜ 推荐：数据 ｜ 依赖：A3（讨伐场先能进），A2（世界等级档位对应） ｜ 要起测试服：是（只跑一条场景）
写入范围：`pack/kubejs/data/liandong/gateways/` 新建讨伐门五个文件；`pack/kubejs/data/liandong/recipe/gateways/`（新建五档配方，删旧腐、骨、虚六扇门及其 `_mark`、`_certus` 配方）；`pack/kubejs/data/liandong/advancement/gates/` 对应进度；`pack/kubejs/server_scripts/10_recipes.js`（只加删外来门配方的几行）；`pack/kubejs/config/liandong_level.json` 的 `gates` 键；`pack/kubejs/config/liandong_menu.json` 里 `page:"gates"` 的提示条；语言文件里门名；`tools/scenarios/a4a.js`，以及验收 4 点名的回归场景；本卡

## 目标
门的头一档是「讨伐门 I–V」：可反复刷的**词缀装备和宝石**产地。I 档对应安身、V 档对应远征（档位对照见 `docs/改造/14-冒险与装备一套系统.md` 第二、三节）。四波普通怪，末波出变异怪。其余门（首领门、深层门、大师门）在别的卡。
- 借鉴：Hypixel SkyBlock 地牢楼层 F1–F7（一层一档，越高掉越好）、暗黑 3 秘境层级。
- 玩家口吻：「我在攀升档了，开 III 档讨伐门刷宝石，掉的词缀剑比我手上的好。」
- 删掉的：神化分级门 4 扇、永恒之门自带 7 扇、我们旧的腐、骨、虚六扇门，都只删获取配方。

## 约束
- **只删配方，不删门定义**：玩家手里已有的旧门珍珠还能打开（门定义在 jar 或 `gateways/` 里留着），所以不用转换、不用扫线上。执行记录写清每扇外来门的配方 ID 在哪个 jar。
- 新门的波次怪按档变强；奖励出神化词缀装备和宝石，稀有度、纯度随档升。不出首领料（首领料只能打首领，见 14 号第二节最后一条）。
- 钥匙配方用普通材料加本档前一阶段的东西，不用商店能买到的直通材料；印记（`kubejs:mark_*`）路线保留给 I 档，让新玩家第一扇门不卡。
- 门的 `leash_range` 等规则以 A3 讨伐场的竞技场大小为准。
- 首领门、深层门、终极门（`epoch_1`）不动。

## 线索（11-10 Claude 查过）
- 我们的门：`pack/kubejs/data/liandong/gateways/`；现有腐、骨、虚各两档，都是 4 波、`lives` 3。配方在 `recipe/gateways/`，其中 `bone_1`、`rot_1`、`void_1` 另有 `_mark` 变体，`bone_1` 另有 `_certus`。
- 外来门产出（`auditq.py gateways:gate_pearl`）：`apotheosis:gateways/tiered/{frontier,ascent,summit,pinnacle}` 和 `gateways:*`（如 `overworldian_nights`）。现有配方删除都写在 `10_recipes.js`。
- 门清通进度和经验在 `liandong_level.json` 的 `gates` 键（`liandong:gates/clear_*`，每扇 100 经验）。旧门的进度条目留着，让已打过的玩家不丢经验记录。
- 菜单门页（`22_guild_ui.js` 约 1018 行）按 `cfg.gates` 列门；菜单提示条 `liandong_menu.json` 第 28–32 行写死了「骨Ⅰ门珍珠」，要跟着改。

## 交付
- 五扇讨伐门：定义、配方、清通进度、经验条目、门名、菜单提示。
- 外来门和旧六扇门的配方删掉。
- 停止线：五档能做能打、奖励按档、旧配方没了，就收。数值细调留给遥测。

## 验收
1. ★`python3 tools/scripts/datacheck.py` 通过，阶段体检里宝石和词缀装备没有跳阶；五扇门的钥匙都做得出（配方体检无断链）。
2. ★`python3 tools/scripts/scenario.py a4a`：用 I 档、V 档钥匙各开一次门，玩家用真实攻击打完，拿到对应档的奖励。
3. ★外来门 11 扇、旧六扇门的配方都查不到（贴 datacheck 或 recipe 查询输出）；一颗旧 `bone_1` 珍珠仍能开门。
4. 回归 `scenario.py k3`、`g4`、`g7a`、`k5`、`w3a` 不退步。这几条写死了旧门 ID 或按旧门配方核菜单（11-10 grep `rot_1|bone_1|void_1` 和 k3 第 257–264 行查到），这类断言准许按新门改写，文件列入写入范围；不许放宽别的断言。
5. `git diff --stat` 只含写入范围内的文件。

## 断点核实
## 执行记录
## 顺手发现
## 验收记录
