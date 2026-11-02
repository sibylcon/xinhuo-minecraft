# W3b 首领录问号＋建议等级
状态：☑ 自检通过（静态；主机场景待跑） ｜ 档位：合并验收（进 1.0.15 批，发布卡把关）｜ 调度器主程 ｜ 依赖：无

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

- 11-02 22:46，Codex：完成指定实现，未修改 STATUS、任务板和配置，未提交、联网或起服。
- `22_guild_ui.js`：模块加载时用一次 `JsonIO.read` 建立首领 ID→建议等级映射；未击败显示灰色 `？？？`、骷髅图标和一行建议等级，缺配置时显示「还没打过」；已击败保留绿名、凋灵骷髅和次数；统计读取失败保留灰色原名和「暂时读不到」。不增加每次开屏读盘。
- `k3.js`：第二只未击败首领改验问号标题、骷髅图标，以及建议等级或缺配置提示。
- 新增 `w3b.js`：使用 `LDTest.player` 和真实菜单数据，逐格核对 27 只未击败首领的灰色问号、单行等级与配置对应；增加 3 次原生击杀统计后核对绿名、准确次数，以及相邻未击败首领仍隐藏。断言逐字段读取字符串/数字，不比较 JSON 序列化文本，不加载 `java.io.File`；结束关闭菜单并清理夹具。
- 静态自检通过：三个 JS 文件各跑 `node --check`；`git -c core.fsmonitor=false diff --check`；Python 读取菜单首领列表和等级配置，确认双方 27 个 ID 唯一且完全对应、阶段索引有效。建议等级分布为 Lv10×2、Lv30×6、Lv60×9、Lv100×7、Lv150×3。
- 当前证据仅「静」；KubeJS 实际加载、真实界面颜色/标题/次数与 `k3` 回归均未验证。按本次执行约束，调度器在主机运行 `python3 tools/scripts/scenario.py w3b`、`python3 tools/scripts/scenario.py k3`；本工作区未运行这两条命令，不宣称达到「对」。统计读取失败和缺配置分支仅静态检查，未做运行验证。

## 验收记录

- 待调度器主机场景输出及发布卡复核；本次未做独立验收。
