# 薪火 · 项目入口

MC 1.21.1 / NeoForge 21.1.264，为 2～5 人长期游玩自制的联动整合包：科技、冒险、生活、魔法、建筑通过配方、经济、技能、等级和世界里的地点事件串起来。最终标准是好玩；稳定、互不冲突、可回退是底线。线上服务器已开服，世界和玩家数据一直保留。

由 Claude、Codex、DeepSeek 分窗口制作。对任何模型说「继续 / 状态 / 验收 / 规划 / 真人验收反馈：……」即可（含义见 AGENTS.md 第 2 节）；你只管玩，想到什么随口说。

| 看什么 | 文件 |
|---|---|
| 所有模型的共用规则 | [AGENTS.md](AGENTS.md) |
| 现在在做什么、下一步 | [STATUS.md](STATUS.md) |
| 任务板 | [docs/任务/README.md](docs/任务/README.md) |
| 玩法方向 | [docs/改造/README.md](docs/改造/README.md) |
| 怎么定玩法、怎么写卡 | [docs/设计标准.md](docs/设计标准.md) |
| 你说过的话、各功能验证到哪 | [docs/验收矩阵.md](docs/验收矩阵.md) |
| 玩家安装与开服指南 | [docs/玩家安装说明.md](docs/玩家安装说明.md)、[docs/玩家开服指南.md](docs/玩家开服指南.md) |

## 目录
| 路径 | 用途 |
|---|---|
| `pack/` | 唯一游戏源：packwiz、KubeJS、自制数据和配置 |
| `ops/` | 唯一运维源：服务器配置、部署与管理脚本（不入库） |
| `test-server/` | 本地测试服 |
| `dist/` | 发布产物（只留最近两版） |
| `tools/scripts/` | 体检、构建、场景测试脚本；`tools/reports/` 只留结论 |
| `docs/` | 规划、设计、运维、玩家说明；旧资料在 `docs/历史/` |

常用：`bash tools/scripts/handoff_check.sh`（接手体检）、`python3 tools/scripts/datacheck.py`（数据全量体检）。构建发布见 `docs/更新与分发流程.md`，服务器见 `docs/运维手册.md`。
