# E2b 任务书运行探针与注册表快照
状态：✅ ｜ 风险：中 · 闸门 ｜ 推荐：Codex ｜ 依赖：E2a ✅ ｜ 可并行：否

## 目标
真实服务端确认：样板原样加载、不被改写，fallback 显示中文；奖励、个人/队伍领取、悬赏重复符合总纲第 1 节；导出注册表快照。

## 需读
本卡；总纲第 1 节、第 4 节「模式」；`docs/踩坑.md`「本地测试服」「KubeJS 与模组运行时」两段；F1 卡执行记录「非联网 ServerPlayer」一条。

## 步骤
0. STATUS 写检查点；记下 `test-server/server.properties` 的 SHA256 和 `test-server/world/ftbquests/` 文件清单。
1. 快照：`tools/scripts/quest_registry_dump.js` 复制为 `test-server/kubejs/server_scripts/99_quest_registry_dump.js`，启动后导出总纲 4e 所列各类 ID 及标签（名称和成员）；本机 `verify_quests.py --stamp-registry <导出文件>` 生成 `tools/reports/stage5/registry-snapshot.json`。
2. 探针集 `tools/quests/probe/` = 样板 + 3 个任务（文本不含 forbidden_text）：
   - P1 拓荒：3 铜 + 1 铁，team_reward:false。P2 拓荒：farming 技能点命令，permission_level 2，silent。P1、P2 用物品任务。
   - P3 悬赏：字段同 T3（依赖 T1，物品任务 consume_items:true，1 铜 team_reward:true，can_repeat，源文件冷却 604800）。
   - `--fixture --root tools/quests/probe` → 退出 0；摘要（2 章；拓荒 4、悬赏 2）用于第 3 步对账。
   - 复制进 `test-server/config/ftbquests/quests/`，**只在副本里**把 P3 冷却改成 600（长于一次重启）；存 diff（只这一行）和改后全部文件 SHA256。
3. 用有 TTY 的终端启动：无 FTB 报错；章节数、任务数与摘要一致；记下 `/ftbquests change_progress` 参数顺序。
4. 两名玩家同队，完成并领取全部任务（真实客户端或 F1 同款非联网 ServerPlayer，写明哪种；离线模式先记 SHA256，测完恢复）。冷却判定只用正常提交（交物品），不用 change_progress（强制完成可能绕过冷却）。期望：
   - P1：两人各 +13 铜（T1 各 +10 分开记）。P2：两人 `puffish_skills points get <玩家> liandong:farming liandong:quest` 各 +1。
   - T3：A 领取后全队只得 1 铜并整队重置，B 本轮领不到，冷却中不能再完成。
   - P3：领取后队伍文件出现 `repeatable`，冷却中不能再完成；重启后仍不能完成且键仍在；600 秒到后可再完成并领取。
5. 停服比对 `test-server/config/ftbquests` 清单和 SHA256：应与第 2 步改后的副本完全一致、无新文件。被改写就查原因（多半缺字段或 version），修好样板、探针和 E2a 后重测。
6. 收尾：用快照跑 `--fixture --root tools/quests/template` 和 `--fixture --root tools/quests/probe`，都退出 0；quest_rules.json 预填的 ID（required_*、forbidden ids）逐个对快照，不存在的改成真实 ID，逐条记录。
7. 清理：删 99 脚本和 `test-server/config/ftbquests`，server.properties 哈希复原；探针产生的进度和技能点只记录、不回滚。总纲第 1 节的 🔶 改成实测结论，注明「E2b 实测」。
8. 写执行记录；卡片改 🔍；STATUS 下一步写「E2b 闸门验收（推荐 Claude）」。

## 验收（★=验收者必复核）
1. ★ 快照指纹与 pack 一致；`--find sealed_component` 能找到 `kubejs:sealed_component`。
2. ★ 第 4 步四项都有前后数值，证据在 `tools/reports/stage5/e2b-*`；抽查 P2、P3。
3. ★ 第 5 步哈希一致；副本与 probe 源只差 P3 冷却一行，probe 源仍是 604800；改过样板要写明改了什么、为什么。
4. 第 6 步两次 `--fixture` 都退出 0；总纲第 1 节无 🔶，或写明原因。
5. 已清理：无 99 脚本、无 `config/ftbquests`、server.properties 哈希复原、无 java 进程。

## 边界
不改 pack；quest_rules.json 只改 ID 和 `file` 节的格式事实（附证据），不改数值与放宽项；探针集不进 pack；缩短的冷却只在测试服副本；不碰线上；不删测试世界原有数据。

## 断点核实
看快照是否已生成、test-server 是否还有 99 脚本或 `config/ftbquests`、有无 java 进程，从缺的那步接着做。

## 执行记录
- Codex，10-26 10:40 开卡；仅本地测试服，未改 pack/线上/端口/玩家既有数据，properties 原件 SHA256 见 `e2b-baseline.json`。
- 快照：129 个服务端模组逐 jar 哈希与 pack 元数据一致；六份旧技能定义先同步 pack 后重启导出；源核对 `e2b-runtime-source.json`，注册表八类及标签见 `registry-snapshot.json`。
- 格式修正（原生证据 `e2b-format-facts.txt`）：ID 必须 2～Long.MAX_VALUE（旧 E 开头会重生成并丢依赖）；加载 addQuest 无条件标脏，采用原生 SNBT/空 chapter_groups；章序按当前章连续编号；应急物品实际字段 emergency_items；任务 count 只读外层，奖励非零外层 count 优先。预算、奖励白名单与四项放宽不变。
- 样板/探针 ID 改为 62/62B 开头，更新全部依赖/翻译；probe 源冷却均 604800，测试副本只改 P3 一行为 600（`e2b-cooldown.diff`）；最终两组均冷启停哈希一致（各5文件、无新增文件），见 `e2b-config-{before,after}.json`、`e2b-template-{before,after}.json`。
- 非联网原生 ServerPlayer A/B 经 FTB 原生队伍创建/加入；提交用原生库存摘要、submitTask，入口保留 canStartTasks 和 CAN_CLAIM 判定；冷却测试从未调用 change_progress。实际命令树参数：`ftbquests change_progress <players> reset|complete <quest_object>`。
- 首轮 `e2b-initial.json`：T1 两人各 0→10 铜，P1 各 10→23，P2 各 0→1 田园任务点（原生 points get 两次均1）；T3 A/B 合计46→47，仅A得1并整队重置，B不可领；P3 A25/B23，600秒冷却写入 repeatable。
- 命令奖励原生排队执行，探针等待2 tick 再读取；初期调试失败保留 `e2b-initial-command-timing.json` 和日志，不视为成功证据。新生成调试队伍/技能/玩家记录保留不回滚。
- 重启后 `e2b-restart.json`：同队、T2已完成、repeatable键和原截止时间保留，正常交货被冷却阻止；10:59:53 到期后正常提交，B23→24铜、A25不变，新冷却约600秒（`e2b-final.json`）；17+7+8项检查均通过。
- 预填 required_* / forbidden ids 共34条对快照全存在；唯一 ID 修正 coin_mint→coinmint（`e2b-rules-id-audit.json`）。校验器65/65自测通过，新增格式负例7项；两次真实快照 fixture 通过，证据 `e2b-template-verify.json`、`e2b-probe-verify.json`。

- 11:02 收尾：`e2b-summary.json` 汇总所有自检；测试服正常 stop，无99脚本/config/ftbquests/java，properties 自动时间戳也恢复到原哈希；原有2份队伍文件哈希不变，新增测试队伍与玩家NBT/技能点保留。游戏源/线上未改。总纲格式与领取结论已回填，端/人/久未测；交另一模型独立验收（须复核本卡对E2a校验器的格式修订），E3未开。

## 验收记录
- Claude，10-26 11:11–11:20 独立复核（只读，未启测试服）。结论 ✅，闸门放行 E3；等级静/对（非联网原生 ServerPlayer），端/人/久未测。
- ★1：`--find sealed_component` 退出 0 并找到 `kubejs:sealed_component`（含指纹比对）；指纹 fb1584bd… 与 pack 一致，129 个模组 jar 无不符。
- ★2：P2 两人技能点 0→1，原生 `points get` 各 1；P3 首领后冷却 600 s，冷重启后剩 70.6 s 时交货被拒、键仍在，到期后 B 再领 +1、新冷却约 600 s；T1/P1/T3 前后数值齐全。读探针源码：冷却只走 canStartTasks+submitTask，未用 change_progress。
- ★3：独立复算哈希：probe 源加 P3 一行补丁 = 副本前 = 副本后 = FTB 原生写出（5 文件全等）；样板源 = 前 = 后；probe 源冷却仍 604800。首轮实测时 FTB 写出的就是现探针源，首轮奖励结论适用于现源。
- 4/5：复跑两次 `--fixture` 退出 0，`--self-test` 65/65，总纲无 🔶；无 99 脚本/config/ftbquests/java，properties 与原队伍文件哈希复原，pack 零改动。
- 校验器格式修订逐条对照 e2b-format-facts.txt 原生代码一致（ID 范围、order_index、空 chapter_groups、emergency_items、任务/奖励 count）；规则 38 个预置 ID 全在快照，数值与 P5 复核一致，放宽仍 4 项。小瑕疵：任务分支 `nested_count` 未用，不影响结果。
- 遗留已改卡：校验器不查逐字节格式，手写章节停服后大概率被 FTB 重排。E3 第 1 步补复制空 chapter_groups.snbt；E11 第 5 步补「语义比对后回写 FTB 原生输出」并加边界例外。
- 复跑覆盖了 verify-quests-selftest/fixture.json（root 最终为仓库 probe）。
