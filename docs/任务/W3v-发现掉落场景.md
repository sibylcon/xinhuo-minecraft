# W3v 发现掉落场景
状态：☑ 静态自检通过（运行待调度器） ｜ 档位：合并验收（进 1.0.15 批，发布卡把关）｜ 调度器主程 ｜ 依赖：W3a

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
11-02 22:49–22:52，Codex 执行（沙箱，不起服）：
- 新建 `tools/scenarios/w3a.js`，单阶段 `run`。7 张发现表分别核原生加载且不为 `LootTable.EMPTY`，各滚 300 次，逐次核非空、产物白名单；卷轴逐个核法术容器组件、非空法术及等级；1/2 档箱子逐个核门珍珠组件、三个许可 ID 与门已加载，且三种均需抽到；其余表不得出门珍珠。
- 说明断言使用 W3a 的六句原文；每张表的入口件须实际抽到且含原文，其余材料不加说明；出现奥术精华的表另核完全没有 lore 组件。Java 包装值逐字段用 `Number`/`String` 转换，未比较序列化文本。
- 原生路径用公用 `LDTest.player` 生存玩家、无附魔下界合金镐，连续 `gameMode.destroyBlock` 挖 400 块煤矿；将真实掉落实体移入同一玩家背包，断言 400 次破坏成功、煤炭基线存在、至少收到一件 ore 表奖励。自动拾取动画未验证。
- 无实体路径连续 `level.destroyBlock(pos, true)` 破坏 400 块煤矿，核煤炭基线和发现奖励为零；同时用原生条件 Codec 核 ore/log/crop 的 `this` 玩家条件拒绝缺实体上下文，并输出条件原文。当前未发生运行失败，未预先按夹具降级。
- 运行使用的卷轴 `ISpellContainer.get`、`getActiveSpellCount`、`getSpellAtIndex`、法术等级/ID，以及门珍珠 `GatewayObjects.GATEWAY_COMPONENT`、`GatePearlItem.getGate` 接口已按本地模组 jar 的 `javap` 签名/字节码核实。运行调用仍标「未运行」。未发现需要修改掉落数据的问题，7 表与 4 修改器未改。
- 静态自检：`node --check tools/scenarios/w3a.js` 通过；7 表＋4 修改器 JSON 解析、表类型/单池/rolls、修改器引用及方块掉落玩家条件检查通过；`git -c core.fsmonitor=false diff --check` 通过。
- 证据等级：当前仅「静」。`python3 tools/scripts/scenario.py w3a`、`python3 tools/scripts/scenario.py g7b` 按用户要求留给调度器主机运行，均未运行；「对」级、g7b 回归及运行时新报错未验证。不改 STATUS、任务板或全局夹具，不连服务器、不提交。

## 验收记录
