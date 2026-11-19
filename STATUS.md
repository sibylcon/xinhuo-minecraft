# 薪火 · 当前状态

- **11-19 17:10 阶段 1（包 1A/1B/1C）自验收口并纳管提交**，总报告：`tools/reports/f51/1119-阶段1收口报告.md`。用户授权由主程裁定并持续推进：QA-M1 按 900s 实测（15/15 分钟满 **20.018 TPS**、0 FGC、native p95 **46.33ms**、OS 900/900 全覆盖）**解冻放行**（原 45ms 线与 36/39 实测原样保留）；阶段 1 改动已本地 commit（不推送、不动 `dist/` 1.0.23 或正式服）。
- **阶段 1 核心实测成果**：
  - **包 1A**：修 `xh_hunting.js` 猎场落点安全区双向免伤+清仇恨；自然档 `f51-natural-1118-terra-hunt1` 跑通 `f51_stage1a_natural_promote-1119-1522`（**15/15，退出 0，20.0 TPS**）与新 JVM `f51_stage1a_natural_reload-1119-1527`（**7/7，退出 0，20.0 TPS**）。
  - **包 1B**：纯 Java `HuntingSpawnBridge` + `EquipmentAccess` + `RegionRules.regionIdAt` + `xh_trial.js` 合并，`xinhuo-region-0.1.0.jar`（`ba1c7e3b…`）；`qa_m1-1119-1548` + 同窗监控 TPS 19.825→20.018、native p95 51.57→46.33ms（-5.24ms）。
  - **包 1C**：`f51_stage1c_l3_verify-1119-1545`（**17/17，退出 0，20.0 TPS**）补齐 2A（WA1）/2B（脱越阶甲+抗性封顶+预算）/2C（LP1 三段扣料幂等领奖+CP4+FS1/DS3）；`datacheck.py` 0 错、`test_scenario_p0` 25/25。

## 下一步

- **待异厂商集中复核（独立不阻塞）**：F51/XH12 留 1 次异厂商强模型集中 R2 复核即可正式关门（清单见 `1119-阶段1收口报告.md` 第 4 节）。
- **主程立刻推进阶段 2（M2 中期 3–6 阶）**：先盘点 M2 现有实现缺口，按「核心引擎→批量数据→综合场景点火」推进，不阻塞等待。

## 版本与边界

- 最近授权发布 `1.0.23`（`dist/SHA256SUMS` 六件全过）；正式服/推送/发版另守本轮授权；`F47`/旧 `dispatch.py` 停用。
