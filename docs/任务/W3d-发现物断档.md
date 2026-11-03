# W3d 发现物断档
状态：✅ 11-03 随 1.0.14 上线，K17 合并验收通过（11-03 Claude 校正旧状态行） ｜ 档位：合并验收（1.0.15） ｜ 调度器数据 ｜ 依赖：W3c

## 目标
玩家 30 分钟内感到：捡到的 Mek 件和宝石粉不是废物，没机器也能换铜；压机和热力发电机一看说明就知道怎么用。
对标 `docs/SkyBlock对标.md` 的「集市/拍卖行」行（浮动收购）：掉落物有即时出口，手里不攒死货。

## 需读
`docs/任务/W3c-发现物走查.md`「断档清单与建议改法」。

## 步骤（Claude 已定）
1. `pack/kubejs/config/liandong_economy.json` 的 `system.sell` 末尾加三行：
   - `"gem_dust": {"name": "宝石粉", "item": "apotheosis:gem_dust", "count": 8, "pay": 5}`
   - `"circuit": {"name": "基础控制电路", "item": "mekanism:basic_control_circuit", "count": 8, "pay": 5}`
   - `"casing": {"name": "钢质机壳", "item": "mekanism:steel_casing", "count": 4, "pay": 6}`
   收购页 7 列 4 行共 28 格，现 22 项，加后 25 项放得下。价格都低于自制材料回收价（机壳约 3 铜材料卖 1.5 铜，电路约 1.1 铜材料卖 0.6 铜），不构成套利。`gem_dust` 订单的 `min_level` 20 不动。
2. `discover/chest_1.json` 与 `discover/chest_2.json` 的 `create:mechanical_press` 加 `set_lore`，写法照抄同表水车：`放到东西上方，接上动力，它就往下压。`
3. `discover/chest_2.json` 的 `mekanismgenerators:heat_generator` 加 `set_lore`：`塞煤就发电，接上导线才送得出去。`
4. `tools/scenarios/w3a.js` 的 `loreText` 加这两个物品。该文件对没登记的物品要求 lore 为空，不加会失败。
5. 跑 `python3 tools/scripts/datacheck.py`，看 0 错误。

## 验收
★1 datacheck 全过；★2 主机 `w3a`、`k3`、`t9` 三个场景全过；★3 收购页 25 项都能显示（`t9` 核格位）。证据等级「对」。

## 边界
只写步骤里列的文件和本卡。不改订单、不改价格公式、不改其他 lore。

## 断点核实
`liandong_economy.json` 有 `casing` 键，`w3a.js` 有 `heat_generator` 的 lore。

## 执行记录
- `liandong_economy.json` `system.sell` 末尾加 3 条：`gem_dust` 8粉5币、`circuit` 8电路5币、`casing` 4机壳6币；订单 `gem_dust`（min_level 20）未动。收购页 22→25 项。
- `discover/chest_1.json`、`chest_2.json` 的 `create:mechanical_press` 加 `set_lore`「放到东西上方，接上动力，它就往下压。」（照抄水车写法，gray、italic false、append）。
- `chest_2.json` 的 `mekanismgenerators:heat_generator` 加 `set_lore`「塞煤就发电，接上导线才送得出去。」
- `tools/scenarios/w3a.js` `loreText` 登记压机与热力发电机两条原文（该脚本要求未登记物品 lore 为空，不登记会失败）。
- `python3 tools/scripts/datacheck.py` 通过：0 问题（完整结论 tools/reports/t5/datacheck.json）。
- 主机场景 `w3a`/`k3`/`t9`、收购页 25 项显示：未验证（由调度器在主机跑）。

## 验收记录
