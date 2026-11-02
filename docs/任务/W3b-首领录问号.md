# W3b 首领录问号＋建议等级
状态：⬜ ｜ 档位：合并验收（进 1.0.15 批，发布卡把关）｜ 调度器主程 ｜ 依赖：无

## 目标（玩家 30 分钟内能感到什么）
打开首领录，没打过的是一格问号，只写「建议 Lv10 起」。打完一只，问号变成名字和次数。对标 `docs/SkyBlock对标.md` 第 2 节第 2 条（进度看得见，下一档还差多少）。

## 借鉴（好玩三问）
① 泰拉瑞亚怪物图鉴、空洞骑士猎人日志：未遭遇是剪影或问号，打了才解锁。改：加建议等级，免得 27 个问号里不知先打谁。
② 玩家口吻：「还差 20 个问号，这个 Lv10 的我能打。」
③ 不读说明：问号自解释。

界面三问：①点开知道下一个该找多少级的；②纯查看，不读主手；③入口不变，只改这一格的内容。

## 需读
`pack/kubejs/server_scripts/22_guild_ui.js:735` 起的 `bosses()` 和 `bossRows`；`pack/kubejs/config/liandong_level.json` 的 `stages`、`bosses`；`tools/scenarios/k3.js:210-214`。

## 步骤
1. 改 `22_guild_ui.js` `bosses()`：
   - `b.count > 0`：照旧，绿色名字＋「击败 N 次」。
   - `b.count === null`：照旧灰色名字＋「暂时读不到」，不把名字换问号。
   - 其余：物品仍 `minecraft:skeleton_skull`，标题 `Text.gray('？？？')`，lore 一行「建议 Lv10 起」（数字来自 `stages[boss.stage]`）；`liandong_level.json` 没配这只就写「还没打过」。
2. 在文件里用现有 `JsonIO.read` 读一次 `kubejs/config/liandong_level.json`，建 `id → stages[stage]` 映射，放模块级，不要每次开屏读盘。
3. 改 `tools/scenarios/k3.js:214`：断言改为第 2 格 lore 以「建议 Lv」开头或等于「还没打过」，标题是 `？？？`；保留骷髅断言。
4. 写 `tools/scenarios/w3b.js`：一只已杀（绿名、次数对）、一只未杀（`？？？`、等级与配置一致）、配置 27 只都能取到映射。
5. `verify` 由调度器在主机跑 `python3 tools/scripts/scenario.py w3b` 和 `k3`。

## 验收
★1 未打过的不泄露名字；★2 建议等级与 `liandong_level.json` 一致；★3 k3 全过。证据等级「对」。

## 边界
不改其他页、不改 `liandong_level.json`、`liandong_menu.json`；不写读主手逻辑。

## 断点核实
`grep -n '？？？' pack/kubejs/server_scripts/22_guild_ui.js`。

## 执行记录

## 验收记录
