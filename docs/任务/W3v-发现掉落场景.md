# W3v 发现掉落场景
状态：🔄 需总监（g7b 回归触发地图定位超时，处理超出写入范围） ｜ 档位：合并验收（进 1.0.15 批，发布卡把关）｜ 调度器主程 ｜ 依赖：W3a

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

11-02 22:57，Codex 首轮校验返修：
- 主机证据：`/Users/tirn/Documents/minecraft/tools/reports/ai/W3v/1-场景.json`、`1-校验.log`；首轮 40 项通过、6 项失败。卷轴、门珍珠、原生玩家挖矿、无实体破坏均已通过；仅修滚表白名单和精华说明断言，其余检查保留。
- 3 项精华断言误用了 `stack.has(LORE)`。原版 jar 的 `DataComponents.COMMON_ITEM_COMPONENTS` 默认设置 `LORE = ItemLore.EMPTY`，首轮说明行检查也已通过。因此改为说明行数为 0，检查名改「奥术精华无lore文字」，不删物品默认组件、不改掉落数据。
- 3 项箱子白名单失败的额外物品均仅为 `touhou_little_maid:power_point`。女仆 jar 的 `data/touhou_little_maid/loot_modifiers/chest_power_point.json` 按 `minecraft:chest` 类型注入 P 点，属于现成模组行为。7 表抽样改用 `getRandomItemsRaw(LootContext, Consumer)`，保持种子 1–300；此原生接口仍执行本表池及组件函数，只把子表断言与全局追加分开。完整全局掉落链继续由原生玩家挖矿断言覆盖，不扩大白名单、不改全局修改器或公用夹具。
- 新写法已核原版 jar 的方法签名/字节码，`Consumer` 写法沿用 `_lib.js` 的现有接口适配。返修代码 **未运行**；`node --check tools/scenarios/w3a.js`、`git -c core.fsmonitor=false diff --check` 通过。按首轮证据与表源逐表核实：三个箱子额外产物只含 P 点，三个精华对应表原说明行检查均通过。
- 已通过部分有首轮「对」级证据；整卡仍待调度器重跑 `w3a`、`g7b`。首轮记录 32 种 ERROR/异常签名，缺基线差集，是否新增未验证；不处理范围外模组错误。本轮不起服、不提交，不改 STATUS 或任务板。

## 验收记录

11-02 23:02，Codex 第二轮校验异常核实：
- 用户提供 `g7b` 失败；`/Users/tirn/Documents/minecraft/tools/reports/ai/W3v/2-校验.log` 只记录控制台 `Server PTY closed` 及 `Unclean stop: 1`，没有场景断言失败明细。
- 对应原始服务端证据 `tools/reports/scenario/g7b-1102-2259.log:1120`：23:01:07 单 tick 耗时 60.11 秒，Watchdog 强制停服。崩溃栈包含 `ExplorationMapFunction.run → ServerLevel.findNearestMapStructure → ChunkGenerator.findNearestMapStructure`，以及结构模板加载、DataFixer 转换与 Lithostitched 结构生成。可确定停服发生在滚表触发地图定位期间；具体地图/结构及修法未验证。
- 归类「需总监」：涉及范围外 `tools/scenarios/g7b.js` 的回归场景或测试环境；本轮没有证据要求修改 W3a 掉落数据。由 Claude 安排范围外处理并在主机复跑 g7b。未改已通过部分、脚本、数据、公用夹具、STATUS 或任务板，未起服、未提交。
- 本轮仅更新任务卡与结果报告，`git -c core.fsmonitor=false diff --check` 通过。g7b 回归未通过；本次未取得新的 w3a 结果，不据此推定其已通过。
