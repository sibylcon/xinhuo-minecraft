# STATUS · 当前看板

- 阶段：线上 1.0.21（11-10 13:51）。观察窗到 11-16 只是看遥测；做好测过的就进包，不再等窗后（11-11 用户定）。
- 执行者（卡号 模型 时间 写入范围；做完删）：
  - V7 Claude 11-11 17:10 permissions_ledger.json、stability_ledger.json、tools/scenarios/v7.js、tools/reports/v7/
  - F39 DeepSeek 11-11 17:08 pack/kubejs/server_scripts/53_legacy_charm.js、tools/scenarios/f39.js、tools/scenarios/_lib.js（onlineAs 夹具）
- 断点：F39-1 写护符改水脚本与场景；核实 datacheck、remote.sh scenario f39 全过。
- 断点：V7-建账，写 v7.js 导指令树（测试服被占，空了再跑）并按规则生成 H/I 两本底账；以 channelscan.py 本域未入账为 0 核实。
- 可接的卡（〔窗后〕标记作废，按依赖顺序直接做；测试服同时一个）：
  - **DeepSeek 起服**：**F39 护符改水** → **F43 无敌心**、**F40 野稻**（赶 11-14）→〔窗后〕O10 → X9 → X7b（A2 后）→ Y22 → F41。
  - **DeepSeek 不起服**：Y21 → **V5、V6、V7 底账**（可并行；V8 等 V5）→ G12 →〔窗后〕A7（A2、X10a 后）、X7c（X7b 后）、A10（A4a 后）。
  - **DeepSeek 复核**：R1——V4 定性抽查★（`tools/reports/v4/疑似定性.md`）→ ☑ 卡初审。
  - **Codex 道**：F39★、F43★复核→〔窗后〕A2 → A3 → A11 → A12 → A4a（等 X9）→ X10a → O12＋A8 → A5 → X10b → A6b → A13、A14、X10c、G10c。
  - **Claude 窗口**：11-14 修复版发布卡（F35✅/F38✅/F39/F43＋☑ 卡合并复核＋找无限叠加＋motd＋超限书冒烟）。
  - 同文件排队：`22_guild_ui.js` A2→X7b→Y22→A7、A8；技能配置 F28→Y21。
- 11-11 已裁：V5/V6 共用 item_ledger、扫描器加规则行（V5 改）；V4 疑似 57 条已定性，确认项归 X10a、F43；闸门现报 52_/53_ 4 条未入账，归 F42、F39。
- 待验收：
  - ☑ 等维护版合并复核：F42（已在 pack/，随 11-14 版一起进包；底账 3 行待它入账）、Y19、A15、F31、V2、F29、F28、A1、Y18、F30、F33、X6、X7a、F34、Y16、Y20、F37、F36、F27；X5、X5b 排观察窗后。
  - 🔍 独立档：F39、F43 做完要★（F38 扣料/注魔与 F39 联验随发布卡）。
- 下一步：①F39、F43 11-13 前齐→Claude 出修复版；②V5–V8 底账→封口卡；③窗后开 O10、X9、A2；11-17 取遥测。

## 版本与环境
| 项 | 状态 |
|---|---|
| 线上 | 1.0.21（K29＋F32）；新增ERROR签名0、20TPS |
| world | 种子5793672937690117538，出生(-160,68,128)，睡眠50 |
| 永久备份 | 1.0.11–1.0.21 前各一份（最新 d1ce9969） |
