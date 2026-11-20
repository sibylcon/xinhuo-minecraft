# 薪火 · 当前状态

- **11-20 16:25 规则减负与工具防呆**：经用户授权更新 `AGENTS.md`、`docs/规则/协作流程.md`、`ACCEPTANCE.md`，确立机/人验收分界与夹具止损逃生阀（停止无头战斗 AI 内耗、纯夹具/文档改动 R0 自检）。`tools/scripts/remote.sh` 补齐三项硬防呆（`pack/mods` 与 `test-server/mods` JAR 哈希对齐、配套 reload 漏 `--keep-world` 拦截、`_reload` 误跑基础世界拦截），`bash -n` 及预检实测通过。
- **11-20 16:25 阶段3小尾巴定性与修脚本**：复核 `1456` 第 18 击（`before=11.03998 → after=1.00000`）证实“龙伤多 1.0”系原版 `EnderDragon.hurt()` 致命一击 `reallyHurt()` 扣至 0 后立刻 `setHealth(1.0F)` 切入 `Dying` 导致的外层脚本观测偏差，`DragonTrialAccess` 业务账本完全精确；已修 `f51_stage3_dragon_receipt_promote.js` 濒死钳位统计并加精确对齐断言，同时为 `f51_stage3_end_walk_promote.js` 补齐 `cleanup` 清理与断言（均过 `node --check`）。
- **11-20 15:52 工作台**：最小修复完成，Terra/high 在 ld-win 候选 JAR 冷 JVM 独立 **103/103**、20.0 TPS、`cleanup=[]`，`RecipeBookCategories` 1→0。证据 `tools/reports/f51/1120-工作台菜单最小修复.md`、`1120-工作台菜单独立R2.md`。
- **11-20 15:08 阶段3异模型复核**：DeepSeek V4.1 Flash/max 亲跑原生龙 **20/20**、工作台接目标9 **21/21**、新 JVM **6/6**、末地步行晋升7 **11/11**（9 唯一），均退出 0、20.0 TPS；证据 `tools/reports/f51/1120-阶段3异模型独立复核.md`。
- **11-20 15:50 阶段1A停写战斗机器人**：`1545` 获自然探索/Lv10 但东出口回撤 11 次 0/3 杀；业务源未反证，按新夹具止损逃生阀不再折腾无头战斗 AI，自然战斗转真人客户端验。证据 `tools/reports/f51/1120-阶段1A独立R2续跑与止损.md`。
- **阶段2已提交**：`99c86bd` + `7623916`（HEAD）；**性能缺口**：旧负载 native p95 46.33ms、busy p95 54.90ms（目标 ≤45ms），待重验。

## 下一步

- 授权窗口统一整理提交当前已验改动，清零 `--require-checkout`；
- 重跑并达标 QA-M1 性能压测（p95 ≤45ms）；
- 转入真人客户端实玩验收（自然战斗、成长节奏与界面手感）。

## 版本与边界

- 最近授权发布 `1.0.23`；`F47`/旧 `dispatch.py` 停用；本轮未提交/推送/发版，正式服操作另守本轮授权。
