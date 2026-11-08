# H7b 寻宝脚本（全城灵萤）
状态：☑ 自检通过 Codex 11-08 20:38（等发布卡合并复核） ｜ 档位：合并 ｜ 推荐：主程 ｜ 依赖：H7a ☑、H5 ☑ ｜ 要起测试服：是
写入范围：`pack/kubejs/server_scripts/51_hub_treasure.js`（新建）、`50_hub.js`（只导出遥测函数）、`22_guild_ui.js`（只改 H5 摆渡页每格说明）、`pack/kubejs/config/liandong_hub_treasure.json`（只为站位不合格的点就近改选）、`tools/scripts/datacheck.py`（`hub_script()`）、`tools/scenarios/h7.js`（新建）

## 目标
玩家 30 分钟内能感到：主城里有只有我看得见的发光小点，走过去「叮」一声、经验到账、提示「找到第 N/41 只灵萤」；每满 10 只最大生命 +半颗心——于是想把每座岛逛一遍。
- 玩家口吻：「广场边有个发光小点，走过去叮一声，全城还有 40 只，每 10 只多半颗心，那我把每座岛都逛一遍。」
- 借鉴：SkyBlock Fairy Souls（全图藏点攒数换永久属性）、原神神瞳。改动：不用右键，走到就拾取；只给没找过的人看。

## 约束
- 点位、经验、里程碑数值用 H7a 的配置与 `liandong_level.json` 里 `liandong:hub_treasure_NN`，不改数值。
- 只在主城里跑；不放实体或方块；不做谜语、排行榜、单独寻宝页——摆渡页每岛显示「灵萤 a/b」就够。
- 生命奖励只用一个属性修饰，登录、重生后要还在，重复套不叠加。
- 重复拾取不重复给奖励；拾取判定要密到正常跑过不会漏。
- 拾取记一条 `[ldtel] hub treasure …`。

## 线索
- `LDLevel.award`（`27_level.js`）对一次性条目第二次调用返回 0，可直接防重复给经验。
- 属性修饰的写法与类加载照 `27_level.js` 的 `apply`；等级系统在重生时重套属性，本卡同理。
- `LDHub.tel` 目前没导出；`LDHub.isHub`、H5 的岛表可直接用。
- 原版 `particle … force <玩家>` 可只让一个人看到（未实跑核实，执行者自证）。

## 交付
- 灵萤脚本：粒子、拾取、提示与音效、里程碑生命、全满提示。
- 摆渡页每岛灵萤进度。
- datacheck 校验点位配置（数量、编号、坐标在主城、所属岛存在、经验条目存在且算探索）。
- 场景 `h7` 覆盖：41 点站位、拾取一次给一次、满 10 加生命且不叠加、主世界同坐标不触发。

## 验收
1. ★`python3 tools/scripts/datacheck.py` 0 错误；把一个点的所属岛改成不存在的 → 报错，改回。
2. ★`scenario.py h7` 全过，41 点站位全为真。
3. ★`h5`、`h2` 回归全过，摘要无 `51_hub_treasure.js` 报错。
4. `git diff --stat` 只在写入范围内。

## 断点核实
本会话写源并跑静态校验；下一会话读取本卡执行记录，核对源改动后编写并运行 h7、h5、h2。未完成场景前不标自检通过。

## 执行记录
- 11-08 20:21 Codex：本会话完成写源，按大卡拆会话规则未起测试服，尚未自检通过。
- 新增 `51_hub_treasure.js`：复用 `ld_level_awards` 去重与进度；仅主城每 2 tick 检查距离，每 10 tick 给未找到者发送定向 end_rod 粒子；拾取音效、经验、计数、里程碑与全满提示；固定永久生命修饰，登录/重生重套。导出 `LDHub.tel`，摆渡格显示各岛灵萤进度。未改配置数值及点位。
- 实现取舍：定时任务而非玩家逐 tick 事件，沿用主城脚本已有调度方式；完成记录只保留等级系统一份，避免经验和寻宝进度漂移。粒子命令及属性运行效果仍待场景实证。
- 静级：`python3 tools/scripts/datacheck.py` 退出 0、0 错误；overlay 5 项均已有记录、未记录 0、过期 0。结论 `tools/reports/t5/datacheck.json`、`tools/reports/overlay/overlay.json`。`node --check` 与 `git diff --check` 通过。
- 反例：调用 `Check.hub_script()` 时将配置读取结果中首点 island 注入 `h7b_missing_island`，准确报「灵萤 1 所属岛不存在」，源文件未改动。
- 未测：h7（尚未编写）、h5/h2 回归、41 点实际站位、定向粒子、登录重生生命修饰、端/人/久。下一会话先核对脚本，再编写 h7，测试站位不合格才就近改点；按卡运行三场景，未过不得标 ☑。

- 11-08 Codex 场景续接：新增 h7；首轮漏带 --dim 测到空主城（41 点空气），属夹具参数错误，证据 h7-1108-2029.json。补带 `--dim ops/hub/lihuajing3/dimension-1.21.1` 后 64 过/9 失败，失败仅站位；拾取/去重/配置经验/各档生命不叠加/全点与分岛计数/原生重生恢复均过，证据 h7-1108-2031.json。
- 站位修复：9 个脚下草/藤蔓点用 hub_stand 离线读地图，就近找脚下实心、脚头空气的位置，仅修改原不合格点；坐标只保留配置一处。未改数量、岛归属及奖励数值。修改后 datacheck 0 错误，overlay 未记录 0 项。

- 复测命令：`python3 tools/scripts/scenario.py h7 --dim /Users/tirn/Documents/minecraft/ops/hub/lihuajing3/dimension-1.21.1` → 73/73（41 点站位全真）；h5 同参数 → 23/23。证据 `tools/reports/scenario/h7-1108-2033.json`、`h5-1108-2034.json`。
- 再跑 `datacheck.py` 退出 0、0 错；在内存中把首点所属岛改为不存在值，调用真实 `Check.hub_script()` 准确拒绝「灵萤 1 所属岛不存在」，源未改动。`node --check tools/scenarios/h7.js` 与 `git diff --check` 通过。

- 收尾：h2 同地图参数实跑 36/36，证据 `tools/reports/scenario/h2-1108-2036.json`；三场景对已验收 `h2-1108-1626.json` 的异常签名差集均为 0，日志均无 `51_hub_treasure.js` 报错，测试服已停并由 runner 还原。
- 证据等级：静＋对。定向粒子只核原生命令可执行；重生为真实死亡/原生重生后自动恢复。登录回调仅静态核到调用 apply，客户端粒子/音效/提示观感、真人/长期遥测、另一模型路线走查未测，好玩仍未验证，交发布卡补证。
- 范围核对：本次仅新增 h7、修配置中不合格点、更新本卡和 STATUS；其余源为上会话 H7b 改动。工作区同期出现 K26 卡与任务板修改，属别窗，未动、未覆盖。无提交、无线上操作。

## 顺手发现

## 验收记录
