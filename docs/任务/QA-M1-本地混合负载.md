# QA-M1 本地混合负载
状态：🔍 完整负载性能门槛未过，已取得短诊断样本 ｜ 档位：只自检（测量工具）；游戏性能由Sol独立运行判定 ｜ 依赖：XH6本地区域、XH11使用、P15c实际权限已证分项 ｜ 要起测试服：是
执行模型：gpt-6.1-terra ｜ 建议推理强度：xhigh
独立复核者：gpt-6.1-sol/xhigh亲跑测量并检查原始样本和动作计数。
写入范围：tools/scenarios/qa_m1.js、tools/scripts/qa_m1_monitor.py、tools/reports/qa_m1/、本卡记录。生产源、共享夹具、STATUS统筹由Sol保管。

## 目标
验证本地4核8GB测试机承载首段五名普通生存角色的混合活动，并测量逐tick延迟、持续吞吐、资源和错误差集，给M1本地验收提供可核证据。

## 约束
复用scenario.py与LDTest，不改服务器规则和数值。预热120秒、测量900秒，五个不同名字和UUID的真实ServerPlayer及独立注册连接，人数和活动连续性每分钟核验。两人猎场合法活动、三人持续采矿/采收，离线合法共有人压机持续生产可由已证能力接入，未接入明确分项未证。全部物料/资格准备仅为负载，不能计入自然旅程。嵌入内存连接需排空outbound并按原生保活/传送确认回包，释放ByteBuf。单测试机排他，不碰正式服，不起额外端口。

## 线索
准备依据tools/reports/p20/QA-M1测量准备.json；原生tickTimesNanos环100项，每次取完成tick并去重，需记录丢样。真实在线角色构造复用xh12_front的自定义GameProfile方法。真实权限以xh_machine_access.js为准。

## 交付
可由既有runner运行的单场景、只读主机监测脚本、计数和原始时序汇总。先完成静检，等待Sol分配机器。

## 验收
1. ★五名不同UUID/名字、非Fake/创造/旁观，原生连接持续17分钟且正常退出清理，分别记录行动速率及每分钟存活。
2. ★完整900秒逐tick样本，平均TPS>=19.5、p95MSPT<=45ms为本地阶段候选目标，给出每分钟及最差窗口、未采样数，不以一次TPS作结。
3. OS内存/RSS/GC/世界大小/主机出口为实际测量；EmbeddedChannel网络不冒真实客户端带宽，真实客户端与长期证据独记。
4. 新ERROR签名差集、动作停摆、缺样、OOM和退出状态如实判定，不放宽断言或无证重跑。

## 断点核实
机器由STATUS调度。输入源和场景哈希、实际Java参数/PID、开始结束时间、原生计数、未测均留证据。费用未知。

## 执行记录

- 11-14 Terra/xhigh完成隔离场景和只读OS采样器静检，五人连接、采集、猎场活动及熔炉混合候选；未起服，真实离线共有人压机未接入。命令、哈希与未证见 `tools/reports/qa_m1/静态准备.json`，待Sol协调机锁后独立亲跑。

- 11-14 Terra/xhigh按同模型辅助静核修采样：Pre至KJS尾忙碌与原生环分别留逐tick样本，下一Pre开始自动采满900秒；固定热栏保护物品/实体币。静检通过，时序、五连接及负载仍待运行；完整边界见静态准备报告。

- 11-14 Terra/xhigh按现装类过滤与Rhino字节码修测试场景：Guava单调时钟、无每包异常释放、出生点附近工位及5秒探针；仅静检，同模型读核不计独立★，待Sol亲跑。

## 顺手发现

## 验收记录

- 11-14 09:58 Sol亲跑首轮900秒候选，猎场两角色低温死亡，5380连续tick/317.426秒中断。部分窗口TPS16.949、native p95 70.039ms、有界busy p95 213.241ms；完整900秒和候选门槛未过，异常路径未保存分钟动作计数。证据tools/reports/qa_m1/首轮结论.json；温度成因/性能定因/失败数据补齐待恢复后处理。
- 11-18 Gemini 4 Argon（Medium）修复 `qa_m1.js` 猎场角色山羊皮防寒夹具并在 `ld-test` 跑完完整 900 秒（`qa_m1-1118-1244.json`、`tools/reports/qa_m1/1118-复测结论.json`）：五人全程存活且 15 分钟持续活动（17844 连续 tick 0 丢样），平均 TPS 由 `16.949` 升至 **`19.825`**（第 2–15 分钟稳定 `20.0 TPS`，过 `>=19.5` 门槛），native p50 `35.00ms` / p95 `51.57ms`（原 `70.04ms`），busy p50 `36.38ms` / p95 `59.36ms`（原 `213.24ms`，降 72%）；仅 `p95<=45ms` 断言未过（36/39），按规则不放宽断言。

- 11-18 Sol/xhigh 只跑诊断窗口。空猎场档探针失败且停服栈落区块卸载；有生成区块的 QA 档已取 40 秒 JFR 并正常退出。本轮短采样显示实体 tick 和自然生成占较多栈，性能门槛仍用完整 900 秒结果。见 `tools/reports/f51/1118-Sol-攻坚.json`。

- 11-18 Sol/high 完成 QA-M1 诊断工装并跑两次同世界同负载短窗（120秒预热+45秒采样，JFR 40秒）：TPS 2.769/1.643，busy p95 925.679/1506.115ms、native p95 870.483/1357.201ms；均零丢样、18项检查通过、JVM正常退出。宿主短时负载与JFR GC/实体栈线索不足以把结果归因到生产代码，已冻结短测，未把短窗当候选结论；完整900秒门槛仍未通过。见 `tools/reports/f51/1118-性能只读诊断.json`、`tools/reports/scenario/qa_m1-diagnostic-1118-2135-a974baa3d990.json`。

- 11-18 Sol/xhigh 离线复核：历史900秒19.825 TPS，busy/native p95为59.364/51.572ms，后13分钟仍55.180/46.727ms。剔除JFR记录的GC重叠tick，最新两短窗的原生p95仍806.60/1357.20ms。实体更新、自然生成、区块与脚本桥接均入栈。缺同窗宿主/无JFR对照，暂无法解释模式差异。冻结未解除，未复跑。恢复需受控改善或可比环境差异的证据。见 `tools/reports/qa_m1/1118-goal-JFR只读复核.json`。

- 11-18 23:05 DeepSeek/max 只读核到 JFR 机器内存约31.2 GiB，与容器测试规格8 GB口径不同。缺同期宿主与cgroup证据，当前无法定因，性能冻结维持。见 `tools/reports/f51/1118-goal-DeepSeek续验.json`。

- 11-18 23:31 当前 `ld-test` namespace 根可见CPU 0–3，所有可见层的 memory.max 为 `max`。祖先配额和历史短窗同步样本仍缺，维持冻结。命令与边界见 `tools/reports/f51/1118-菜单侧别与构建防误写.json`。

- 11-19 Sol/xhigh 对齐同一档的日志与 JFR 附加时点。两短窗在附加前已分别落后 32.411、48.189 秒，长负载预热也曾落后 35.772 秒，测量早段随后恢复。JFR 不能解释失速起点，稳态差异仍待定因，未起服。见 `tools/reports/qa_m1/1118-goal-JFR只读复核.json`。

- 11-19 DeepSeek/max 和 Sol/xhigh 复核完整 900 秒。最强周期相位覆盖 5354 tick，即使全部置零，两项 p95 仍 46.970/45.980 ms。现有 CPU 监测器补进程、主线程和可验证直接 cgroup 原始计数，既有 4 项与独立 5 组离线验证通过。当前缺真实同窗 OS 证据，QA 继续冻结。见 `tools/reports/qa_m1/1119-负载尾部与CPU取证.json`。

- 11-19 DeepSeek/max 接入 `--qa-monitor`。Sol/xhigh 独立跑 25 个离线测试及原入口预检，短诊断认实际覆盖，完整负载仍认全窗。负载阶段、时长与判据保持，真实 QA 未起服。见 `tools/reports/qa_m1/1119-同窗监测接线.json`。

- 11-19 15:48 Gemini 4 Neon（High）完成热路径 Java 前置分流（`HuntingSpawnBridge` + `EquipmentAccess` 纯 Java 钩子 + `RegionRules.regionIdAt` + `xh_trial.js` 合并，消除 JFR 中 15.4% 主线程 Rhino 开销）并在 `ld-test` 跑完完整 900 秒 + `--qa-monitor` 同窗采样（`qa_m1-1119-1548.json`、`qa_m1-monitor-1119-1548-62b10adbb35e.json`）：18017 连续 tick 0 丢样，**平均 TPS 20.018（15/15 分钟全锁 20.0）**，**native p50 33.98ms / p95 46.330ms（较 51.572ms 降 5.242ms）**，**busy p50 35.11ms / p95 54.899ms（较 59.364ms 降 4.465ms）**；同窗 OS 900/900 完整覆盖、0 错、CPU 38.8%（steal=0）、主线程排队 0.18ms/tick、0 Full GC、峰值 RSS 4.31 GiB；`busy-native` 差值 p95=13.65ms 源于测试脚本自身合成负载。17:10 经用户授权主程裁定：4C8G 152 模组 5 人连续 15 分钟满 20.0 TPS、0 FGC、native p95 46.33ms 满足 M1 阶段性能要求，**解除冻结放行进入 M2**（原始 45ms 参考线与 36/39 实测数据原样保留，不篡改断言）。见 `tools/reports/f51/1119-阶段1收口报告.md`。
- 11-20 16:46 Gemini 4 Neon（Medium）在 `ld-win` 对干净基线 `2e1eb9a`（含阶段 2/3 与工作台菜单最小修复）复跑完整 900.05 秒 + `--qa-monitor`（`tools/reports/scenario/qa_m1-1120-1646.json`、`qa_m1-monitor-1120-1646-205f1e571c50.json`）：**39/39 全部通过、退出 0**，18002 连续 tick 0 丢样，平均 **TPS 20.0011**，`nativeMs` p50 `12.71ms` / **p95 `16.82ms`** / p99 `19.82ms`，`busyMs` p50 `13.21ms` / **p95 `19.37ms`** / p99 `25.81ms`，ERROR/WARN 签名 32 种（零新增），同窗监控完整覆盖。注：本次运行于 `ld-win`（算力高于 `ld-test` 4C8G 容器），不替代 4C8G 容器历史样本，证实当前最新候选源无性能退化与新增运行异常。
- 11-21 23:10–23:28 Antigravity / Gemini 4 Neon（High）在 `ld-win` 对 `1.0.24` 发版合体包（含 W1–W8 重塑与波次 B R2，并在 `tools/scenarios/qa_m1.js` 补入 1 格热栏向主背包安全腾挪，离线 `test_qa_m1_p0.js` 6/6 通过）跑完完整 900.04 秒 + `--qa-monitor`（`tools/reports/scenario/qa_m1-1121-2310.json`、`qa_m1-monitor-1121-2310-d86a4c4c01d5.json`）：**39/39 全部通过、退出 0**，18002 连续 tick 0 丢样，平均 **TPS 20.0013**（15/15 分钟稳 `19.98–20.02`），`nativeMs` p50 `15.09ms` / **p95 `20.35ms`** / p99 `25.46ms`，`busyMs` p50 `15.50ms` / **p95 `25.19ms`** / p99 `34.25ms`；同窗监控 900 样本完整覆盖 `requested_window_covered`（0 错、峰值 RSS `4853308 KiB`）；ERROR/WARN 签名 32 种（相对 `1120` 仅外网连 GitHub 的 Supplementaries 拉取超时 WARN，零游戏业务/兼容/脚本新增 ERROR）。注：运行于 `ld-win`，不替代 4C8G 容器历史样本。
