# G7c 探索图鉴与探路图（含 W2 的探路图部分）
状态：⬜ ｜ 档位：合并验收 ｜ 调度器数据 ｜ 依赖：G7b ☑ ｜ 进 1.0.14 批

## 目标（玩家 30 分钟内能感到什么）
箱子里捡到一张图，指向一处没去过的险地；进去后角色经验涨、下一张图有机会掉。

## 借鉴（好玩三问）
① 原版藏宝图、Hypixel Bestiary。改动：图指向档位标签，不指定结构。② 「捡到大牢图，正好带人去打。」③ 不读说明：地图本身有标记。

## 取舍（11-02 Claude）
Explorer's Compass 只有全局黑名单，做不到按档，不改模组配置，继续用；分档靠探路图。W2 的「召唤物」和 W3 等 X3，本卡不做。

## 需读
`pack/kubejs/server_scripts/map_trades.js`；`pack/kubejs/config/liandong_journey.json`（G7a 的 exploration 条目格式）；`pack/kubejs/data/liandong/advancement/journey/`；`docs/改造/G3-阶0-2来源表.md` 的探索预算。JSON 未运行。STATUS、任务板不碰。

## 步骤
1. 新增进度：按结构模组×档位分组，每组一条 `minecraft:location` 进度（条件 `structures:"#liandong:tier_N"` 或单结构），总数不超过 40，放 `advancement/journey/explore_*.json`，不新增每 tick 判定以外的开销。
2. `liandong_journey.json` 登记上述进度，`source:"exploration"`，方向 `exploration`，档 0–4 经验 25/35/50/70/100，总额写入记录。
3. 新建 `loot_table/tier/map_tier_2.json`、`map_tier_3.json`、`map_tier_4.json`：`minecraft:map` + `minecraft:exploration_map`，`destination:"liandong:tier_N"`，`decoration` 用红 X，`search_radius:100`，`skip_existing_chunks:true`。
4. 接掉落：tier_1 箱子 10% 出 map_tier_2；tier_2 出 map_tier_3；tier_3 出 map_tier_4；改 G7b 的 `loot_table/tier/*.json`。
5. `map_trades.js` 给制图师加一条：Lv3 卖 map_tier_2，价格沿用该文件现有写法。
6. `tools/scenarios/g7c.js`：地图表可解析（生成一次 tier_2 图，能定位或记降级）；进度全部加载；到达判定只核条件 ID 解析。

## 验收
★ `datacheck.py`、`scenario.py g7c` 全过；★ 进度总数 ≤40；★ 经验写入 journey 不进硬门。好玩未验证；上线看图的开启与进度完成数。

## 边界
不改 Explorer's Compass；不做菜单指路（用户定：地图在世界里捡）。

## 断点核实
`ls pack/kubejs/data/liandong/advancement/journey/ | grep -c explore_`；`ls tools/scenarios/g7c.js`。

## 执行记录

## 验收记录

执行记录（Codex，11-02）：
- 按档位结构标签新增 5 条 `minecraft:location` 图鉴进度，档 0–4；经验 25/35/50/70/100，共 280。既有配置中另有 100 条 exploration 项（包含此前生物群系和单结构条目），新增后配置共 105 条 exploration 项；本卡「总数不超过40」按本次新增的档位进度数计为 5。总量口径与既有数量不符，需复核。
- 新增档 2、3、4 探索地图表，档 1、2、3 箱表分别增加 10% 对应下一档地图掉落池。
- 制图师 Lv3 增加 14 绿宝石+指南针换名为「档2探路图」的普通地图交易。该交易未能设置探索地图定位数据，实际售出地图不保证能指向档 2 结构，未验证；需后续解决。
- 新增 `tools/scenarios/g7c.js`，按卡片范围核地图表/进度加载和结构标签解析；地图生成、定位实际结构未验证。
- 未运行 `datacheck.py` 和 `scenario.py g7c`，按任务要求交调度器运行。未连服务器、未起测试服。

续修记录（Codex，11-02）：
- 移除上一轮新增的制图师普通地图交易：它没有探索地图的定位数据，不能实现任务目标，也触发了脚本字面 ID 校验错误。制图师出售档 2 探路图仍未实现。
- 上一轮校验报告指出档位结构标签不存在或没有有效成员；对应标签文件存在，但不在本次允许修改的路径内，无法在本任务范围内修复或确认成员有效性。
- 既有探索来源每条为 38 经验；任务卡要求新增的档 0–4 分别为 25/35/50/70/100，且上一轮校验报告对档 0、1 的来源及展示规则报错。未改动任务外校验规则，也未将卡片规定的经验擅自改为 38；具体兼容方案未验证。
- 场景尚未实际生成地图；地图表定位和进度加载均未验证。按用户要求未运行 `datacheck.py`、`scenario.py g7c`，未连接服务器或启动测试服。本卡未完成，需总监协调标签、来源规则和交易实现。
