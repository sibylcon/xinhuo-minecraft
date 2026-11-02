# X3b 菜单顶格与首获榜
状态：⬜ ｜ 档位：合并验收 ｜ 调度器主程 ｜ 依赖：X3a ☑ ｜ 进 1.0.14 批

## 目标（玩家 30 分钟内能感到什么）
打开菜单就看到这一纪元要什么：当期遗物、四样材料差多少、谁已经拿到。

## 借鉴（好玩三问）
① Hypixel 菜单的 Collection 进度和排行榜。② 「看一眼差几样，缺的去做。」③ 不读说明：格子上就是进度。

## 取舍（11-02 Claude 定）
- 入口放 `(4,1)`：顶行 `(4,0)` 已是我的档案，`(4,1)` 紧贴其下且是真空位（预研第 7 节）。不挪现有入口。
- 三问：①点开详情页看四料进度和首获名单，能办成「知道还缺什么」；②开菜单时主手是菜单物品，所以进度数**只数背包**，不读主手；③纪元内容只此一处入口。
- 首获名单用进度触发写服务器持久数据，不改账本和技能数据。

## 需读
`pack/kubejs/server_scripts/22_guild_ui.js` 的 `clear()`、`main()` 和任一子页写法；`pack/kubejs/config/liandong_epoch.json`；`tools/scenarios/_lib.js` 用法。

## 步骤
1. 新建 `pack/kubejs/data/liandong/advancement/epoch/relic_1.json`：`minecraft:inventory_changed`，物品 `kubejs:epoch_relic_1`，隐藏且不广播、无奖励。
2. 新建 `pack/kubejs/server_scripts/30_epoch.js`：读 `liandong_epoch.json`；`PlayerEvents.advancement` 收到 `liandong:epoch/relic_1` 时，把玩家名和日期追加到 `server.persistentData.ld_epoch["1"]`，同名不重复；导出 `LDEpoch.owners()`、`LDEpoch.progress(p)`（按配置 key 数背包）。
3. `22_guild_ui.js` 的 `main()` 在 `(4,1)` 加一格：图标为遗物，名称「初纪·终极门」，说明写 `已备 n/4 样`。详情页列四样材料（`线 名称 持有/需要`，够了标绿）、前 10 位首获名单、返回按钮。
4. 写 `tools/scenarios/x3b.js`：用 `LDTest.player` 核：进度数 0→放入后变化；给物品后名单加一人、再触发不重复；存读后名单还在；菜单格说明含 `n/4`；模拟主手拿菜单物品时进度不变。
5. `python3 tools/scripts/scenario.py x3b`，再跑 `python3 tools/scripts/datacheck.py`。

## 验收
★ 场景全过；★ 主手是菜单物品时进度正确；★ 名单存读不丢、不重复。界面观感端未测。

## 边界
不改账本、技能数据，不动其他菜单格；夹具问题按 AGENTS 1a 处理。

## 断点核实
看 `30_epoch.js`、`tools/scenarios/x3b.js` 是否存在及场景结果。

## 执行记录
