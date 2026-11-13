# XH5 前期技能与双魔法成长
状态：⬜ 11-12 Codex 总监按薪火新设计写卡 ｜ 档位：独立 ｜ 推荐：主程 ｜ 依赖：XH4 ｜ 要起测试服：是
写入范围：`pack/kubejs/config/liandong_skills.json`、`pack/kubejs/data/liandong/puffish_skills/`、`pack/kubejs/server_scripts/24_skills.js`、`pack/kubejs/server_scripts/25_skill_feedback.js`、`pack/kubejs/server_scripts/27_level.js`（技能来源接入）、`pack/kubejs/server_scripts/22_guild_ui.js`（技能页）、对应中文语言文件、`tools/scenarios/xh5.js`、`tools/scenarios/g4.js`、`tools/reports/xh5/`；本卡；STATUS 自己那行；`docs/踩坑.md` 追加
执行模型：gpt-6.1-sol ｜ 建议推理强度：high
独立复核者：gpt-6.1-terra/high
顾问复审：关键卡，GitHub材料待Sol整理，未收到顾问复审

## 目标
一阶玩家从采集、工程或魔法入门都能获得有用的技能成长，二阶得到新的能力选择。先完成现有技能和双魔法的前期闭环。借鉴 SkyBlock 技能支柱及对标第 2 节的可见进度、双方向联动；不以技能名称数量当完成证据。玩家口吻「造水轮涨工程，施法涨对应的魔法技能」。上线观察各路线首个升级与技能页点击。

## 约束
- 完整目标为 22 第 2.2 节的 17 项技能。本卡沿用现有七系，奥术拆为魔艺和法术；先落实这些方向在一、二阶的经验、收益、里程碑与相关收藏。其余技能归 M4，手册仅展示已有可玩的入口。
- 上限按总设计各技能表设置，后段曲线与奖励依阶位生效；不得沿用「七系都在 20 级后仅给钱」的旧统一规则。只补本段可用内容，后段能力待所属里程碑验收。
- 旧奥术经验采用可解释的版本化分配规则，无法区分来源的存量默认等分，两边之和保持原总额；旧属性残留清理，不双重领奖。
- 工程研究由有效首次生产或项目证明，反复拆装不计。施法用真实事件，自动化贡献单列。不得新增持续扫描机器的逐 tick 循环。
- g4 只准把 arcane 分类断言改为两系归属与总额守恒，原有取消事件、机器代施法不计经验的断言保留。

## 线索
- 本次读 `24_skills.js`，分类含 engineering、arcane，info/nextText/订单折经验写死上限；数据入口是现有 Pufferfish 目录。
- `g4.js` 分别覆盖铁魔法与 Ars 经验，现都写入 arcane，可用作拆分回归。

## 交付
- 前期技能收益、双魔法拆分、显示与迁移报告。
- 一、二阶成长与收藏关联表写在 `tools/reports/xh5/首段技能.md`。停止线为现有方向的首段可用与迁移过验收。

## 验收
1. ★`tools/scripts/remote.sh scenario xh5` → 玩家真实生产、采集和两系施法分别加对经验，升级奖励有用且不越阶。
2. ★同场景 → 带旧奥术经验与加成的玩家重登两次，总经验守恒、无残留双加成、无重复领奖。
3. 回归 g4、f28；`python3 tools/scripts/datacheck.py` → 防放拆、假玩家规则保持，分类引用可解析。

## 断点核实
核对本卡交付文件、执行记录和场景结论；已写源而无结果时先核现状再继续，沿用已有改动。

## 执行记录

## 顺手发现

## 验收记录
