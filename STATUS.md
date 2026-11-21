# 薪火 · 当前状态

- **11-21 1.0.24 已正式发布至 `mc-node` 与 8080 客户端增量（执行入口：Antigravity / `Gemini 4 Neon (High)`；未提供 Codex 元数据）**：已完成 23 精品化重塑（W1–W8）归档提交（`643a5c1`）、发版前合体 `QA-M1` 900s 压测、升版构建与全门禁校验、正式服平滑升级及客户端自动更新切换与公网校验。
- **发版前验证与构建**：
  - `ld-win` 合体 `QA-M1` 900.04s + `--qa-monitor`（`qa_m1.js` 补入 1 格热栏腾挪，`test_qa_m1_p0.js` 6/6 通过）：`39/39` 通过、退出 `0`，`18002` 连续 tick 0 丢样，平均 **TPS `20.0013`**，`nativeMs` p50 `15.09ms` / p95 `20.35ms`，`busyMs` p50 `15.50ms` / p95 `25.19ms`；同窗监控 900 样本完整覆盖（峰值 RSS `4853308 KiB`）；ERROR/WARN 签名 32 种（零游戏业务新增）；见 `tools/reports/scenario/qa_m1-1121-2310.json`。
  - 静态与构建：`pw refresh`（1230 entries）、`datacheck.py` 退出 0（引用 2590 项 0 错，通道 52611 行 0 错）、`verify_release.py` 退出 0（内容 1077、客户端 131、服务端 145）。
- **正式服 `mc-node` 与 8080 增量**：
  - `mc update` 退出 `0`：永久 `pre-update,keep` 快照 **`e92c80e0`**；新服 `active/running`，自动拉起 `0`，**`20.000 TPS`（`2.479 ms/tick`）**，`release.json` 为 `1.0.24`；KubeJS startup `4/4`、server `77/77`、联动验收 `149` 项全过、0 错误；启动段 ERROR 签名 `18` 种（较旧版 `19` 降 1，零新增）；24 项玩家/进度/账本文件零变化。
  - `publish_autoupdate.sh 1.0.24` 退出 `0`（1363 文件，`/srv/liandong-pack/current -> 1.0.24`）；公网 8080 校验 `pack.toml` / `index.toml` / `xinhuo-region` / `liandong_menu.json` 全过。
- **发布证据与公告**：`docs/公告/1.0.24.md`、`docs/玩家安装说明.md`、`tools/reports/release/1.0.24-发版核对.md`、`tools/reports/release/1.0.24-发布执行.json`。

## 下一步

- 观察正式服 `1.0.24` 上线后日志与运行稳定性；未测边界（图形客户端实际画面交互、野外自然战斗与长程在线）随实际运行观察收口。

## 版本与边界

- 当前已发布线上版本：`1.0.24`（永久快照 `e92c80e0`）；`F47`/旧 `dispatch.py` 停用；`main` 分支已提交并推送 `origin/main`。
