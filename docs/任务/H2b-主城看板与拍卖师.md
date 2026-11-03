# H2b 主城看板与拍卖师
状态：⬜ ｜ 档位：合并验收（进 1.0.16 批，K19 开头复核）｜ 主程 ｜ 依赖：H2

## 目标（玩家 30 分钟内能感到什么）
走到中央塔岛就能抬头看到全服谁等级最高、谁先拿到纪元遗物；东岛除了系统商店，旁边还有拍卖师，右键直接进玩家市场。规划 `docs/改造/09-驿站主城规划.md` 第 4 节「中央塔岛」「东岛」两行。

## 借鉴（好玩三问）
① 各大服务器大厅的全息排行榜（Hypixel 大厅的排行榜墙）：看到别人名字和等级，就想往上爬。
② 玩家口吻：「塔下看板上我排第三，再升两级就压过他。」
③ 不读说明：看板就是名字＋等级；拍卖师头顶写着名字，右键就是市场。

## 需读
- `pack/kubejs/server_scripts/50_hub.js` 全文（LDHub：`spawnNpc`、`npcPage`、`npcInteract`、`ensureNpcs`、`tel`）。
- `pack/kubejs/config/liandong_hub.json`。
- `pack/kubejs/server_scripts/22_guild_ui.js` 第 169 行 `run(p, key, target)` 与第 1260 行导出表；`COMMANDS.market` = `lcterminal`（玩家自己执行）。
- `pack/kubejs/server_scripts/27_level.js`：`LDLevel.level(p)`；第 228 行升级处（调 `LDHints.onLevel` 的地方）。
- `pack/kubejs/server_scripts/30_epoch.js` 第 9 行 `LDEpoch.owners(server)` → `[{name, date}]`。
- `tools/scenarios/h2.js`（照抄它的夹具写法与 `h2Level`）。

## 步骤
1. `22_guild_ui.js` 导出表加 `run: run`（只加这一项）。
2. `liandong_hub.json`：
   - `npcs` 加 `{"name": "拍卖师", "command": "market", "x": 94, "y": 117, "z": 17}`（商人旁 2 格；场景第 4 步核站得住，站不住依次换 `(92,117,19)`、`(90,117,17)`、`(92,117,15)`，选第一个脚下实心、脚和头两格都是空气的点，写回此文件）。
   - 加 `"board": {"x": 2.5, "y": 103, "z": -0.5, "refresh_ticks": 6000, "top": 5}`（中央塔岛落脚点 (2,100,-1) 上方 3 格）。
3. `50_hub.js`：
   - NPC 支持 `command`：`spawnNpc` 对有 `command` 的 NPC 加标签 `ld_hub_cmd_<command>`（不加 page 标签）；新函数 `npcCommand(target)` 同 `npcPage` 取标签后缀；`npcInteract` 里 page 为空时取 command，有就 `LDGui.run(p, cmd)`，遥测 `tel('npc', 名字, 'cmd:' + cmd)`，返回 `'cmd:' + cmd`。
   - 等级记录：导出 `noteLevel(p)`：把 `{名字: 等级}` 写进 `server.persistentData` 的 `ld_hub_levels`（CompoundTag，putInt）；在 `PlayerEvents.loggedIn` 的处理里调用一次；在 `27_level.js` 第 228 行旁加 `if (typeof LDHub !== 'undefined') LDHub.noteLevel(p);`（50_hub 晚于 27 加载，运行时已定义）。
   - 看板：导出 `boardLines(server)` → 字符串数组：`'§6等级榜'`，按等级降序前 `top` 名 `'§f' + 序号 + '. ' + 名字 + ' §7Lv' + 等级`；空行；`'§6纪元遗物首获'`，`LDEpoch.owners(server)` 前 3 名 `名字 · 日期`，没有则 `'§7还没有人拿到'`。导出 `refreshBoard(server)`：主城维度里找带标签 `ld_hub_board` 的 `minecraft:text_display`，没有就在 board 坐标用 `execute in liandong:hub run summon minecraft:text_display x y z {Tags:["ld_hub_board"],billboard:"center",line_width:200,text:'""'}` 生成，然后 `data modify entity @e[tag=ld_hub_board,limit=1] text set value '<JSON 文本>'`（JSON 文本把各行用 `\n` 连起来，`JSON.stringify({text: ...})`）。只在区块已加载时动（同 `ensureNpcs` 的 `hasChunk` 判断），未加载就跳过。
   - 刷新：`ServerEvents.tick` 不用；用 `server.scheduleRepeatingInTicks(refresh_ticks, ...)` 在 `ServerEvents.loaded` 里挂一次；另外玩家进主城（`toHub` 末尾）时调一次 `refreshBoard`。
4. 场景 `tools/scenarios/h2b.js`（PHASES: `enter,wait:8,check`）：enter 阶段 forceload 东岛与塔岛区块、`LDHub.ensureNpcs`、造两个 `LDTest.player`（`LDH2bA` 记等级 12、`LDH2bB` 记等级 30，直接调 `noteLevel` 前用 `persistentData.putLong('ld_legacy_xp', ...)` 凑等级，xp_per_level 见 `liandong_level.json`）、`refreshBoard`。check 阶段核：
   - ★拍卖师在位且只有一个、带 `ld_hub_cmd_market`；拍卖师站点脚下实心、脚和头是空气。
   - ★`LDHub.npcInteract(pA, 拍卖师)` 返回 `'cmd:market'`，`LDHub.telLog` 有 `npc LDH2bA cmd:market`（命令效果属模组行为，不核界面）。
   - ★`boardLines` 第 2 行含 `LDH2bB`、第 3 行含 `LDH2bA`；主城里 `ld_hub_board` 的 text_display 恰 1 个，再调一次 `refreshBoard` 仍是 1 个，其 `text` 含 `LDH2bB`。
   - ★h2 原有各项不退步：`python3 tools/scripts/scenario.py h2 --dim ops/hub/lihuajing3/dimension-1.21.1` 全过。
5. `python3 tools/scripts/datacheck.py` 0 问题。

## 验收
★datacheck 0；★`python3 tools/scripts/scenario.py h2b --dim ops/hub/lihuajing3/dimension-1.21.1` 全过；★h2 全过；★`grep -n "EVENT_BUS\|ChunkEvent" pack/kubejs` 为空。

## 边界
只改：`50_hub.js`、`liandong_hub.json`、`22_guild_ui.js`（导出一行）、`27_level.js`（一行）、`tools/scenarios/h2b.js`、本卡。不裸挂 NeoForge 总线（踩坑 11-03 H2），不每 tick 跑脚本。

## 断点核实
`grep -n "noteLevel\|refreshBoard\|ld_hub_cmd_" pack/kubejs/server_scripts/50_hub.js`；`ls -t tools/reports/scenario/h2b-*.json | head -1`。

## 执行记录

## 验收记录
