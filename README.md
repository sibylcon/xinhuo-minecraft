# Xinhuo （薪火） — an AI-built Minecraft modpack & live server

**Minecraft 1.21.1 · NeoForge · Java 21** — a long-running co-op modpack
for 2–5 players where technology, adventure, daily life, magic and
building are wired together through custom recipes, an in-game economy,
skills, levels and world events, instead of sitting side by side as
disconnected mods.

This project is developed primarily by orchestrating AI coding agents —
planning, implementation, static checks, scenario QA and release
verification — under human direction and review. Current release
**v1.0.24** (2026-11-21) runs on a live server with client auto-update;
the pre-release gate included a 900-second combined QA run (39/39 checks,
avg. 20.0 TPS) and 149 cross-mod linkage acceptance checks, all passing.

> 中文：薪火是一个为 2～5 人长期游玩设计的联动整合包（MC 1.21.1 /
> NeoForge / Java 21），科技、冒险、生活、魔法、建筑由配方、经济、
> 技能、等级与世界事件串联。项目主要由 AI 编码 agent 在人工指挥与
> 审核下推进规划、实现、静检、场景 QA 与发版验证；当前线上版本
> v1.0.24（2026-11-21），含客户端自动更新。

（以下为项目内部入口文档 / Internal project entry below.）

---

# 薪火 · 项目入口

MC 1.21.1 / NeoForge / Java 21，为2～5人长期游玩的联动整合包；科技、冒险、生活、魔法、建筑由配方、经济、技能、等级与世界事件串联。

新会话只需 [共用规则](AGENTS.md) → [当前状态](STATUS.md) → 当前任务卡；已经载入的文件不重复读。需要找任务时看 [当前任务板](docs/任务/README.md)，需要查资料时看 [按需索引](docs/索引.md)。

| 路径 | 唯一用途 |
|---|---|
| `pack/` | 游戏源（packwiz、KubeJS、Java兼容模块、数据、配置） |
| `ops/` | 运维源，不入库 |
| `tools/scripts/`、`tools/scenarios/` | 静检、构建、真实交互场景 |
| `tools/reports/` | 验证结论，按当前卡定位，不全量读取 |
| `docs/` | 现行设计、规则、玩家说明、任务卡及按需底账 |
| `test-server/`、`dist/` | 测试环境、发布产物，不能倒灌覆盖源 |

查文件：`python3 tools/scripts/docs_index.py find 关键词`。按节读：`python3 tools/scripts/docs_index.py read docs/运维手册.md --section '21'`。维护索引：`python3 tools/scripts/docs_index.py build` 后 `check`。

[项目管理网页](docs/项目管理/index.html)是派生快照，使用前核来源新鲜度；[历史](docs/历史/)和旧任务板只作追溯。F47与旧dispatch持续停用；具体派工与授权以当前规则和STATUS为准。
