# 薪火 · 当前状态

- **11-19 18:58 阶段 2（M2-1 / M2-2 / M2-3）全量自验通过，待确认本地 commit**（基于 HEAD `5a67678`）：
  - **M2-1**：3–6 阶晋升（扣料扣币/凭证/防重/缺条件拦截）、猎场 II–VI（含 `hunting_5` 三分区）安全区与区域判定、强化石 I–VI 累计保底（`stage6_quench_limit=7`）、下界/暮色/地下花园维度准入与中期讨伐门 `liandong:rot_1` 真机珍珠开启（`CONSUME`、`spawned_gates=1`）；修复 `22_guild_ui.js` `LDHighStageGateName` Rhino 重载歧义与 `xh_world_rules.js` 动态维度提示。
  - **M2-2**：新增独立资源世界 `liandong:resource`（禁床/重生锚、`fixed(meadow)+overworld` 错开主世界地形、接入血月），`xh_resource_world.js`（边界 4000、中心 5×5 安全台与 ±16 保护区、禁设家）与纯 Java `HuntingSpawnBridge.installFinalize` / `onPositionCheck`（根治 `Worker-Main` 与 `Server thread` Rhino 全局锁 60s Watchdog 死锁，`xinhuo-region-0.1.0.jar` `4ac4da95…`）。
  - **M2-3**：补齐 `liandong_services.json`（`resource_world`）与 `liandong_economy.json` 6 条中期可再生收购（`nether_quartz`、`blaze_rod`、`glowstone_dust`、`cloggrum_ingot`、`ironwood_ingot`、`nether_wart`），周维护保持关闭不硬控。
  - **真机与门禁实证**：`ld-win` 运行 `f51_stage2_m2_verify-1119-1856.json`（**75/75 通过，退出码 0，20.0 TPS，cleanup=[]**）；`datacheck.py` 0 错、`verify_release.py --source-only` 通过（1061 项，0 错误）。

## 下一步

- **本地 commit 阶段 2**：确认后本地 `git commit` 阶段 2 改动（不推送、不动 `dist/` 1.0.23 或正式服）。
- **待异厂商集中复核（独立不阻塞）**：阶段 1（清单见 `tools/reports/f51/1119-阶段1收口报告.md`）与阶段 2（`f51_stage2_m2_verify` 等）可合并或分批做异厂商 R2 复核。
- **接续阶段 3（M3 终局 7–10 阶）**：提交阶段 2 后推进末地/7–10 阶晋升与终局副本。

## 版本与边界

- 最近授权发布 `1.0.23`（`dist/SHA256SUMS` 六件全过）；正式服/推送/发版另守本轮授权；`F47`/旧 `dispatch.py` 停用。
