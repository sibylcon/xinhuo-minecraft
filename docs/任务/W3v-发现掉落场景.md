# W3v 发现掉落场景
状态：⬜ ｜ 档位：合并验收（进 1.0.15 批，发布卡把关）｜ 调度器主程 ｜ 依赖：W3a

## 目标
证明 W3a 的数据真能掉、掉的东西真能用。这是 W3a 的验证，玩家感知见 W3a。

## 需读
`tools/scenarios/g7b.js`（滚表写法）、`tools/scenarios/_lib.js`（`LDTest.player` 挖掘）、`docs/任务/W3a-捡到才发现数据.md`。

## 步骤
1. 写 `tools/scenarios/w3a.js`，用 `python3 tools/scripts/scenario.py w3a` 跑：
   - 7 张 `liandong:discover/*` 表 `!== LootTable.EMPTY`。
   - 每张表滚 300 次，产出非空；`chest_2`、`ore`、`mob` 出现的卷轴都带法术数据（不是空卷轴）；`chest_1`、`chest_2` 出现的门珍珠带 `gateways:gateway` 组件且值是 W3a 写的三个之一；`chest_0` 不出门珍珠。
   - 带 lore 的物品 lore 含 W3a 的原文；`irons_spellbooks:arcane_essence` 无 lore。
   - 用原生玩家挖 400 块 `minecraft:coal_ore`（`LDTest.player`），收到至少 1 件 `discover/ore` 的物品（理论 0 件概率约百万分之五）。
   - 无实体破坏（放置后 `level.destroyBlock` 带掉落）不触发：这项夹具 2 轮不过就改记「静」，贴条件 JSON。
2. 数据写错就在 `pack/kubejs/data/liandong/loot_table/discover/`、`loot_modifiers/discover_*.json` 里修，修了在记录里写明。
3. 跑 `python3 tools/scripts/scenario.py g7b`，确认档位表回归。这两条写进 `verify`，由调度器在主机跑；沙箱里起不了服就直接写完交出，不要自己想办法起服。

## 验收
★ w3a 全过；g7b 不退步；无本卡脚本新报错。证据等级「对」。

## 边界
只写上述路径。夹具问题按 AGENTS 第 7 节 1a 降级。

## 断点核实
`ls tools/scenarios/w3a.js`。

## 执行记录

## 验收记录
