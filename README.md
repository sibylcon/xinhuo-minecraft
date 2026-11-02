# 薪火 · 项目入口

MC 1.21.1 / NeoForge 21.1.264，面向 2～5 人长期游玩的自制联动整合包。

由 Claude、ChatGPT（Codex）、DeepSeek 交替制作。换模型后只要说“继续”，模型会按下面这些文件自己接上。

- [AGENTS.md](AGENTS.md)：所有模型共用的规则和接手流程（Codex 自动读取，Claude/DeepSeek 经 CLAUDE.md 导入）。
- [STATUS.md](STATUS.md)：当前看板：下一步做什么、推荐用哪个模型。
- [docs/任务/README.md](docs/任务/README.md)：任务板和任务卡。
- [docs/验收矩阵.md](docs/验收矩阵.md)：各功能验证到哪一级、已知缺口。
- [docs/真人验收清单.md](docs/真人验收清单.md)：只有你本人能做的试玩检查。
- [PROJECT.md](PROJECT.md)、[docs/总体规划.md](docs/总体规划.md)：目标、约束与设计决策。

你可以对任何模型说：继续 / 状态 / 验收 / 规划 / 真人验收反馈：……（含义见 AGENTS.md 第 2 节）。

本目录本身没有 Git；Git 仅在 `pack/` 内，当前尚无提交。不要在根目录执行破坏性 Git 操作，也不要把 `pack/` 的已有暂存内容当成本次新增内容。
