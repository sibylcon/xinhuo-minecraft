# X3b 菜单顶格与首获榜
状态：☑ 实现完成、静态自检通过（场景待调度器运行） ｜ 档位：合并验收 ｜ 调度器主程 ｜ 依赖：X3a ☑ ｜ 进 1.0.14 批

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

### 11-02 执行（Codex）
- 完成：新增隐藏遗物进度 `liandong:epoch/relic_1`，关闭提示与聊天广播，无奖励；新增 `30_epoch.js`，按配置统计主背包 0–35 槽，按进度事件把姓名及北京时间日期写入 `server.persistentData.ld_epoch["1"]` 的 NBT 列表，同名只留首次记录。
- 菜单：仅增加主菜单 `(4,1)` 入口；显示当期遗物图标、「初纪·终极门」及 `已备 n/4 样`。详情列四方向材料、保留客户端翻译组件的物品名、持有/需要、缺口及备齐绿色提示；首获榜按登记顺序展示前十位姓名和日期，空榜有明确说明，沿用返回按钮。不挪已有入口。
- 取舍：保留完整首获记录，只限制菜单展示十位；背包数量包含快捷栏，但不额外读取主手，也不计盔甲、副手。菜单导出同一套 `render` 给场景调用，使用真实 `ChestMenuData` 槽位与点击回调，避免拿假连接测试网络开屏。
- 场景 `tools/scenarios/x3b.js` 已写，**未运行**：覆盖空包、数量不足、分槽累计、主手菜单不影响进度、副手排除、入口名称图标与 `1/4→4/4`、四料文案与绿色、空榜、进入和返回；沿原生 `INVENTORY_CHANGED.trigger` 触发进度，核首次入榜、撤销重触发与同名不同对象不重复、不同玩家顺序、前十展示及压缩 NBT 文件存读。结束恢复原 `ld_epoch`，移除临时文件及进度监听。
- 静态自检通过：三个 JS 文件 `node --check`；遗物 JSON 解析并断言触发器、目标物品、隐藏/提示/广播及无奖励；`git diff --check`。用本地 jar 的 `javap` 核对进度事件、`AdvancementNode.id` 扩展、原生物品进度触发、NBT 存读和菜单槽位接口；未使用卡外修法。
- 验证等级：仅静态语法、JSON 和接口签名核对；`datacheck.py` 与 `scenario.py x3b` 按本次指令均未运行，交调度器主机执行，运行时行为尚未验证。NBT 文件往返场景未运行，整服停服重启未测；图形界面观感端未测；好不好玩未验证。
- 未连接服务器、未起测试服、未提交 git、未运行 packwiz 或一次性生成器；未改 STATUS、任务板、账本和技能数据。

### 11-02 校验返修一（Codex）
- 调度器返回：场景在加载 `java.io.File` 时被类过滤器拦截，0 项通过；本轮只修此夹具接口问题，不改玩法与菜单。
- 按本地 jar 自查：`BuiltinKubeJSPlugin` 注册内置 `NBTIO` 及字符串到 `Path` 的类型转换；`NBTIOWrapper.read(path)` 读取压缩 NBT，`write(path, tag)` 写入压缩 NBT，`write(path, null)` 删除文件。场景改用这些内置接口，不再加载 `java.io.File`、`java.nio.file.Files` 或自行创建路径对象，保留原有 NBT 文件存读检查及清理。
- 自检：`node --check tools/scenarios/x3b.js`、`git diff --check` 通过；仅核对 jar 签名与字节码，替换后的场景**未运行**，待调度器重新校验，未宣称已修到运行通过。
