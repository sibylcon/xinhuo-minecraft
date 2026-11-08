# E1 FTB Quests 任务书调研（只读）
状态：✅ ｜ 风险：低 ｜ 推荐：DeepSeek ｜ 依赖：— ｜ 可并行：是（可与 D 同时做）

## 目标
产出一份带出处的事实表，让 P5 不用再翻 jar 就能规划 7 章任务和每周悬赏。只调研，不做任务内容。

## 需读
本卡；`docs/历史/阶段5交接.md`（2KB，上次停在哪里）；`docs/总体规划.md` 第 4.2–4.3 节（`sed -n '/^### 4.2/,/^### 4.4/p'`）。

## 要查清的问题
1. 当前 FTB Quests / FTB Library / FTB Teams / FTB XMod Compat 的版本号（看 `pack/mods/*.pw.toml`）；任务文件放在哪、什么格式（SNBT 目录结构，标题和描述是写在任务文件里还是 lang 文件里，中文怎么放）；服务端配置会不会自动同步给客户端。
2. 可用的任务类型和奖励类型清单；命令奖励在什么身份/权限下执行，有哪些占位符（如玩家名）。
3. 进度和奖励是按个人还是按队伍算；队伍奖励怎么只领一次。
4. 有没有按时间重置的「重复任务」；没有的话，能用什么命令或 KubeJS 接口每周重置指定任务（列出确切命令语法）。
5. XMod Compat 给 KubeJS 提供了哪些 FTB Quests 事件（自定义任务、自定义奖励、完成事件）。
6. 与现有系统怎么接：发铜币（Lightman's Currency 物品 ID）、加技能点（Pufferfish Skills 的确切命令）、公会账本（`pack/kubejs/server_scripts/20_economy.js` 有没有可调用的命令）。

## 方法
只读：`unzip -l`；`tools/temurin-21` 里的 javap；`java -jar tools/cfr.jar` 只反编译需要的类；官方文档可以作为补充。jar 来源优先 `test-server/mods/`（只读，不启动测试服）。

## 产出
`tools/reports/stage5/ftbq-facts.md`（≤4KB）：每条写「结论 · 出处（jar 内路径/类名/文档链接）· 可信度（已证实 / 推测 / 需运行验证）」。

## 验收（★）
1. ★ 6 个问题都有答案，或者明确写「查不到，需运行验证」。
2. ★ 随机抽 3 条，按出处能复现。
3. 没有写入 pack/、ops/、test-server/。

## 边界
不启动测试服、不改任何源、不碰线上；不写任务内容。

## 断点核实
看产出文件已经写到哪一题，接着写后面的。

## 执行记录
- 执行者/时间：Claude · 10-25 20:18
- 产出：`tools/reports/stage5/ftbq-facts.md`（6 题，每条带出处与可信度）
- 关键结论：任务文件放 `config/ftbquests/quests/`，文本放 `quests/lang/zh_cn.snbt`，由服务端同步；每周悬赏用 `can_repeat` + `repeat_cooldown:604800`（真实秒数，领奖后按队伍滚动计时）；命令奖励以玩家身份执行，可设 permission_level；发钱用 LC 实体硬币的 Item 奖励；发技能点用 customReward + SkillsAPI
- 自检：1✅ 6 题都有答案；需运行确认的 4 项标了 🔶（回退语言键名、冷却跨重启、change_progress 参数顺序、Skills 命令语法）· 2✅ 每条注明了类名和行号，可复现 · 3✅ 没有写入 pack/ops/test-server
- 环境：只读解包到系统临时目录，已删除；未启动测试服
- 下一步：E1 待另一模型验收；P5 依赖 D5 ✅ 和 E1 ✅

## 验收记录
- DeepSeek · 10-25 20:48：★1 6 题都有答案，4 项如实标 🔶 · ★2 抽 4 条按出处复现：TranslationManager 的 `^\w+\.snbt$` 与 locale/translate 键、ServerQuestFile 的 `ftbquests/quests`、Quest 的 canRepeat/repeatCooldown、CommandReward 的 `createCommandSourceStack` 与 permission_level/silent、FTBQuestsKubeJSEvents 的 CUSTOM_TASK/CUSTOM_REWARD · 3 未写 pack/ops/test-server（20:00 后这些目录无改动）
- 结论：✅ 通过。备注：事实表 4990B，超 ≤4KB 约定约 0.9KB，内容准确、不影响 P5；冷却跨重启、回退语言键名、Skills 命令语法仍待运行验证
