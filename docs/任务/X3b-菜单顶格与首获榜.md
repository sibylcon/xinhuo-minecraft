# X3b 菜单顶格与首获榜
状态：✅ 11-03 随 1.0.14 上线，K17 合并验收通过（11-03 Claude 校正旧状态行） ｜ 档位：合并验收 ｜ 调度器主程 ｜ 依赖：X3a ☑ ｜ 进 1.0.14 批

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
不改账本、技能数据，不动其他菜单格；夹具问题按 AGENTS 1a 处理。本轮按复核指明的修法扩展至 `pack/kubejs/data/liandong/gateways/epoch_1.json`，仅修正遗物奖励 lore 编码，不改门的战斗或奖励数值。

## 断点核实
看 `30_epoch.js`、`tools/scenarios/x3b.js` 是否存在及场景结果。

## 执行记录

### 11-02 执行（Codex）
- 完成：新增隐藏遗物进度 `liandong:epoch/relic_1`，关闭提示与聊天广播，无奖励；新增 `30_epoch.js`，按配置统计主背包 0–35 槽，按进度事件把姓名及北京时间日期写入 `server.persistentData.ld_epoch["1"]` 的 NBT 列表，同名只留首次记录。
- 菜单：仅增加主菜单 `(4,1)` 入口；显示当期遗物图标、「初纪·终极门」及 `已备 n/4 样`。详情列四方向材料、保留客户端翻译组件的物品名、持有/需要、缺口及备齐绿色提示；首获榜按登记顺序展示前十位姓名和日期，空榜有明确说明，沿用返回按钮。不挪已有入口。
- 取舍：保留完整首获记录，只限制菜单展示十位；背包数量包含快捷栏，但不额外读取主手，也不计盔甲、副手。菜单导出同一套 `render` 给场景调用，使用真实 `ChestMenuData` 槽位与点击回调，避免拿假连接测试网络开屏。
- 场景 `tools/scenarios/x3b.js` 原 23 项检查已由调度器运行通过（`tools/reports/scenario/x3b-1102-1746.json`）：覆盖空包、数量不足、分槽累计、主手菜单不影响进度、副手排除、入口名称图标与 `1/4→4/4`、四料文案与绿色、空榜、进入和返回；沿原生 `INVENTORY_CHANGED.trigger` 触发进度，核首次入榜、撤销重触发与同名不同对象不重复、不同玩家顺序、前十展示及压缩 NBT 文件存读。结束恢复原 `ld_epoch`，移除临时文件及进度监听。该轮不证明来源门可用，见返修二。
- 静态自检通过：三个 JS 文件 `node --check`；遗物 JSON 解析并断言触发器、目标物品、隐藏/提示/广播及无奖励；`git diff --check`。用本地 jar 的 `javap` 核对进度事件、`AdvancementNode.id` 扩展、原生物品进度触发、NBT 存读和菜单槽位接口；未使用卡外修法。
- 验证等级：原 23 项达到「对」（原生玩家、进度、槽位与 NBT 文件存读），证据 `tools/reports/scenario/x3b-1102-1746.json`；`tools/reports/t5/datacheck.json` 显示 `通过: true`、`错误: []`。同轮存在来源门解析错误，不把 23/23 写成整条获取路线通过。整服停服重启未测；图形界面观感端未测；好不好玩未验证。
- 未连接服务器、未起测试服、未提交 git、未运行 packwiz 或一次性生成器；未改 STATUS、任务板、账本和技能数据。

### 11-02 校验返修一（Codex）
- 调度器返回：场景在加载 `java.io.File` 时被类过滤器拦截，0 项通过；本轮只修此夹具接口问题，不改玩法与菜单。
- 按本地 jar 自查：`BuiltinKubeJSPlugin` 注册内置 `NBTIO` 及字符串到 `Path` 的类型转换；`NBTIOWrapper.read(path)` 读取压缩 NBT，`write(path, tag)` 写入压缩 NBT，`write(path, null)` 删除文件。场景改用这些内置接口，不再加载 `java.io.File`、`java.nio.file.Files` 或自行创建路径对象，保留原有 NBT 文件存读检查及清理。
- 自检：`node --check tools/scenarios/x3b.js`、`git diff --check` 通过；后续调度器证据 `tools/reports/scenario/x3b-1102-1746.json` 确认替换接口后的原场景 23/23 通过。

### 11-02 复核返修二（Codex）
- 范围变更：按本轮复核指明的问题与修法，一并修 `pack/kubejs/data/liandong/gateways/epoch_1.json`；只把遗物奖励 `minecraft:lore` 元素从组件对象改为包含组件 JSON 的字符串，保留翻译键与 `italic: false`。其他门配置、菜单与生产登记逻辑不变。
- 场景补两项前置断言：`GatewayRegistry.INSTANCE.getValue` 能取得配置中的门，且该门已解析出的 `StackReward` 包含当期遗物；任一失败立即报错，不能再让门未加载而场景全过。登记检查改用该门解析出的奖励栈副本，不另造裸遗物；仍只触发原生进度，不冒充开门战斗通关验收。
- 记录纠正：直接读取已有证据，确认原场景 23/23 通过、datacheck 0 错误；旧“场景待运行”描述已同步。该结果只适用于本轮修改之前，不能代替新增两项检查或门修正的运行证据。
- 自检：本地 Gateways/Placebo jar 的 `javap` 核对 `getValue`、`rewards`、`StackReward.stack`；JS 语法、JSON 双层解析和 lore 格式、差异检查通过。本轮修正运行效果尚无证据，交调度器重验门加载与全部 25 项；开门战斗、整服重启和端观感未测。未起服、未连服务器、未提交。

### 11-02 第四轮接续核对（Codex）
- 范围核实：本轮用户明确放开 `pack/kubejs/data/liandong/gateways/epoch_1.json`，任务卡边界亦已列入；保留第三轮的 lore 编码修正，不再作为越权改动退回。本轮没有修改游戏源或场景。
- 自检通过：`22_guild_ui.js`、`30_epoch.js`、`tools/scenarios/x3b.js` 的 `node --check`；Python 静态断言核对门奖励 lore 的字符串及内层组件 JSON、四料配置、隐藏且无奖励的首获进度、25 个不同检查项及门奖励栈副本引用；`git diff --check` 通过。检查项数量仅是静态核对，不代表运行通过。
- 按本轮执行限制，未运行 `datacheck.py` 或 `scenario.py x3b`，由调度器在主机统一运行；门加载、奖励解析及修正后的完整 25/25 结果仍未验证，不沿用旧 23/23 代替。没有连接服务器、启动测试服、提交或修改 STATUS 与任务板。
- 交付：执行工作完成，结果写入 `tools/reports/ai/X3b/结果.md`；等待调度器返回校验与场景结果。验证等级为「静」，开门战斗、整服重启与界面观感仍未测。
