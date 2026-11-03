# H2b 主城看板与拍卖师
状态：🔄 实现已写，静态自检通过，运行验收待调度器 ｜ 档位：合并验收（进 1.0.16 批，K19 开头复核）｜ 主程 ｜ 依赖：H2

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
只改：`50_hub.js`、`liandong_hub.json`、`22_guild_ui.js`（导出一行）、`27_level.js`（一行）、`tools/scenarios/h2b.js`、本卡。11-03 总监补充授权 `tools/scenarios/h2.js` 按 page/command 分流，其余断言不改；`tools/reports/ai/H2b/结果.md` 可写。不裸挂 NeoForge 总线（踩坑 11-03 H2），不每 tick 跑脚本。

## 断点核实
`grep -n "noteLevel\|refreshBoard\|ld_hub_cmd_" pack/kubejs/server_scripts/50_hub.js`；`ls -t tools/reports/scenario/h2b-*.json | head -1`。

## 执行记录

### 11-03 Codex（H2b 专用工作区）
- 步骤 1–3 已实现：`LDGui` 只新增 `run` 导出；配置新增拍卖师 `(94,117,17)` 与塔岛看板；NPC 命令标签和右键分流走 `LDGui.run(p, 'market')`，记录 `npc <玩家名> cmd:market`。NPC 邻近查找同时匹配功能标签，避免两格旁的商人挡住拍卖师生成。
- `noteLevel` 用服务器 `ld_hub_levels` CompoundTag 存姓名与整型等级，登录与升级时调用。`boardLines` 按等级降序取配置前五名（同级按姓名稳定排序），并显示纪元首获前三人或空榜提示。`refreshBoard` 仅在塔岛区块已加载时查找/生成 `text_display`，用经过 SNBT 转义的 JSON 写入换行文本；进城、首次登录进城后及每 6000 tick 调用。定时器只在 `ServerEvents.loaded` 登记，没有新增每 tick 处理或裸挂总线。
- 步骤 4 已新写 `tools/scenarios/h2b.js`，阶段 `enter,wait:8,check`。两个等级夹具直接生在主城，用 `setPos` 定位，每条阶段命令结束前移除；临时隔离并最终恢复原等级榜。断言覆盖等级 12/30 留档、排序、纪元文案、拍卖师唯一性/站点/标签/命令遥测、商人与拍卖师共存、看板实体文字及重复刷新。若初次区块未就绪，40 tick 后补位和刷新。备选站点按卡顺序写入场景 notes，实际地形未验证，暂保留首选点。
- 静态自检（已运行）：四个改动 JS 文件均通过 `node --check`；Python 解析配置并逐字段断言六个 NPC、拍卖师坐标/命令、看板配置及每级经验 100；`git diff --check` 通过；`rg -n 'EVENT_BUS|ChunkEvent' pack/kubejs` 无匹配。用现有 KubeJS jar 的 `javap` 确认 `MinecraftEnvironmentKJS` 提供两参 `scheduleRepeatingInTicks(TickDuration, Callback)`。这些仅为「静」证据，不代表 Rhino 或服务端运行通过。
- 步骤 4–5 的运行验收未运行：遵照本次任务约束，未运行 datacheck、h2b/h2 场景，未起测试服或连线上。由调度器执行任务指定三条命令；拍卖师站点、市场命令实际执行、实体文字、原 H2 回归均未验证。
- **上一轮范围问题（本轮已按补充授权处理）**：`tools/scenarios/h2.js` 原先把 NPC 数写死为 5，并假定每个 NPC 都有 `page`。上一轮未越界修改；总监本轮已授权修复，处理见下一条记录。

### 11-03 23:47 Codex（H2b-2 续做）
- 保留并核对 `ai/H2b-1` 已有步骤 1–4 实现：拍卖师走 `LDGui.run`，登录/升级登记 `noteLevel`，看板用 `scheduleRepeatingInTicks` 定时刷新，`h2b.js` 的无连接夹具直接在主城维度创建并 `setPos`，每阶段结束移除。没有改动这些已有源文件。
- 按总监补充修改 `tools/scenarios/h2.js`：NPC 数改为 6；仅配置有 `page` 的 NPC 参与原在位/属性、站点和菜单交互检查；配置有 `command` 的 NPC 检查功能标签唯一存在，并对照 `LDGui.commands(pNpc).own` 核 `market → lcterminal`，用玩家命令源解析且确认没有未消费输入和解析异常，不执行开屏命令。原有保护、传送、真事件和遥测等断言均保留。
- 已运行静态自检：`node --check` 检查 `50_hub.js`、`22_guild_ui.js`、`27_level.js`、`h2b.js`、`h2.js` 全通过；Python 解析并逐字段核配置（6 个 NPC，其中 5 个 page、1 个 market command；拍卖师首选坐标；看板 6000 tick、前 5 名）；`git -c core.fsmonitor=false diff --check` 通过；`rg -n 'EVENT_BUS|ChunkEvent' pack/kubejs` 无匹配，主城脚本和 h2b 场景无 `ServerEvents.tick`。
- 结论：实现完成，证据达到「静」。遵照执行约束，datacheck、h2b/h2 场景均未运行，交调度器执行指定 verify；站点地形、Rhino 命令解析、实体文本与全链路回归仍为「未验证」。若首选站点不合格，按 h2b notes 的候选点顺序选首个合格点后写回配置。本轮未连接服务器、未起测试服、未提交、未更新 STATUS 或任务板。

### 11-03 23:55 Codex（H2b-4 续做）
- 已逐项核对步骤 1–4 的现有实现，本轮无需再改游戏源或场景：`LDGui.run` 已导出，`COMMANDS.market` 为 `lcterminal`；拍卖师仅配置 `command: market`，标签、交互和遥测均走命令分支；等级在登录与升级时登记；看板包含等级排序和纪元首获，区块未加载时跳过，用 `scheduleRepeatingInTicks(6000, ...)` 刷新；h2b 无连接玩家以主城 level 参数直接创建并 `setPos`，h2 已按 page/command 分流。
- 上轮 datacheck 的两项失败均为旧校验规则强制要求拍卖师有 `page`。按总监补充，main 已支持以 `COMMANDS` 内的 command 代替 page；本轮保留正确的命令配置，不添加无用 page、不改校验器。main 修复后的完整 datacheck 结果仍为「未验证」，交调度器合并后执行。
- 本轮实际运行：五个 JS 文件的 `node --check` 全通过；Python 解析配置并核对 6 个 NPC（5 page、1 command）、拍卖师首选坐标、market 命令模板、看板坐标/刷新周期/榜单名额、等级登记调用与夹具创建方式，全通过；`git -c core.fsmonitor=false diff --check` 通过；`rg -n 'EVENT_BUS|ChunkEvent' pack/kubejs` 无匹配；主城脚本与 h2b 无 `ServerEvents.tick` 注册。
- 结论：完成，当前证据为「静」。遵照用户约束，未运行 datacheck、h2b 或 h2，未起测试服、未连接服务器、未提交；拍卖师站点、Rhino 运行、实体文字与 H2 回归未验证，交调度器执行指定 verify。本轮仅补执行记录与结果文件，未更新 STATUS 或任务板。

### 11-03 23:58 Codex（站点失败续修）
- 根据调度器证据 `/Users/tirn/Documents/minecraft/tools/reports/ai/H2b/4-场景.json`，h2b 已通过 15 项，仅拍卖师站点失败。候选点 `(94,117,17)`、`(92,117,19)` 脚下均非实心；按卡顺序的首个合格点是 `(90,117,17)`，实测 `solid=true`、脚和头均为 `minecraft:air`。
- 仅将 `liandong_hub.json` 拍卖师 x 从 94 改为 90，y/z 和 command 保持不变；不改场景断言或已通过的脚本逻辑。场景已有配置取坐标与候选点采样，无需修改。
- 本轮静态核对：JSON 可解析，新站点逐字段匹配上述场景中首个合格候选点；对比本轮基线确认配置仅这一处坐标变化；`git -c core.fsmonitor=false diff --check` 通过。候选点地形已有「对」级证据，但改位后的 NPC 生成、交互及完整 h2b/h2 回归仍未验证，交调度器执行；本轮未起服、未运行场景或 datacheck、未提交。报告内其余 ERROR/异常签名不属本次指定修复，未处理。

## 验收记录
