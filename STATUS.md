# 薪火 · 当前状态

- **11-20 17:04 QA-M1 完整压测全绿（`2e1eb9a`）**：Gemini 4 Neon（Medium）在 `ld-win` 对干净基线 `2e1eb9a` 跑完 900.05 秒 + 同窗监控（`qa_m1-1120-1646.json`），**39/39 通过、退出 0**、18002 tick 0 丢样、平均 **20.0011 TPS**、`native p95 16.82ms`、`busy p95 19.37ms`（均远低于 45ms）、异常签名 32 种（零新增）；注：`ld-win` 性能高于 `ld-test` 4C8G 容器（旧 `ld-test` 4C8G 记录为 20.018 TPS / native p95 46.33ms）。
- **11-20 16:45 本地收拢提交 + 17 条战利品表定性**：确认既有日志 17 条 `LootDataType` ERROR 为未装可选模组 `dye_depot` 等无害残留；37 个已验改动提交 `2e1eb9a`，`verify_release --source-only --require-checkout` **1061 项 0 错**，`datacheck.py` 退出 0（各层未记录问题 0）。
- **11-20 16:25 规则减负与工具防呆**：修订 `AGENTS.md`/`协作流程.md`/`ACCEPTANCE.md` 确立机/人分界与夹具止损逃生阀；`remote.sh` 补 JAR 哈希对齐、配套 reload 留档与 `_reload` 禁跑基础世界三项硬防呆。阶段 3 龙伤多 `1.0` 已定性为原版 `EnderDragon.hurt()` 濒死 `setHealth(1.0F)` 外层观测偏差（业务账本精确），并补齐末地 `cleanup` 断言（`ld-test` 已证 `cleanup=[]`）。
- **工作台与阶段 2/3 核心链**：工作台菜单修复经 Terra/high 独立冷 JVM **103/103**（`RecipeBookCategories` 1→0）；阶段 3 关键链经 DeepSeek V4.1 Flash/max 独立亲跑全绿；阶段 2 已提交（`99c86bd`+`7623916`）；阶段 1A 停止折腾无头战斗 AI，自然战斗转真人客户端验。

## 下一步

- 服务端基线已清洁就绪；直接进入**真人客户端试玩验收**，按真实游玩反馈迭代体验/数值；
- 若准备上线发版，需用户本轮另行明确授权构建新候选包、推送与正式服更新（另注意正式服 12 Mbps 公网出口带宽上限）。

## 版本与边界

- 最近授权发布 `1.0.23`；`F47`/旧 `dispatch.py` 停用；本轮未提交/推送/发版，正式服操作另守本轮授权。
