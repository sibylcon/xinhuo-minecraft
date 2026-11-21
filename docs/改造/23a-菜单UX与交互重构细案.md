# 23a · 菜单 UX、图文手册与交互体验重构终极施工细案

> **归属**：《薪火》精品化重塑（23 系列）模块一（100% 施工级终极版）｜**生效依据**：11-20 用户拍板 `1A–5A`  
> **适用工单**：`W1`（强模型：总线/HUD）、`W2`（强模型：27 页菜单重构/淬火炉台/命令内化）、`W3`（快模型：《薪火录》35 篇/40 贴图/全量 Tooltip）、`W8`（Java：停用 `!易物` 与工坊助手去刷屏）  
> **严守红线**：不增删第三方模组、不破坏旧存档物品/账本/进城记录、不新增每 tick 轮询脚本、守住 12 Mbps 带宽红线；玩家可见文本 100% 遵循 `23e` 语感宪章（零免责腔、零代码词、零政务腔）。

---

## 一、核心目标与工单边界

1. **瘦身归整（100 页 → 精确 27 页）**：将 [22_guild_ui.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/22_guild_ui.js) 现有 **100 个 ChestGUI 页面（嵌套最深 5 层）** 重构为 **1 个总枢面板（`main`）+ 23 个常规交互页 + 3 个 NPC 专用页 = 精确 27 页**，全站最大层级硬限 **3 层**，所有高频动作 **≤2 步直达**。
2. **根除全部 7 大现存硬伤**：
   - 清零 56 处踩踏灰边框（如 `profile` `(0,3)`/`(7,5)`、`civilization` `(8,4)` 等）；
   - 根治 `shop_sell` 第 30 件下界石英落入 `(4,5)` 被状态槽覆盖不可售（全面改为 21 格标准分页）；
   - 根治 `skills` 页 16 技能溢出至底栏 `y=5` 覆写状态槽；
   - 根治六阶科技/魔法路线页按钮互踩与路线截断（24 个纯说明文字墙页整建制迁入《薪火录》）；
   - 根治窗口标题永远卡死「联动菜单」（落地动态标题切换 + 单次背包恢复架构）；
   - 根治 `main` 委托配额硬编码 `/4`（改读实时 `LDShop.quota(p).daily_orders`）；
   - 根治静态 `backPage` 乱跳错页（改用每玩家真实导航栈 `st.stack[]`）。
3. **图文彻底分离**：启用 Patchouli 93 原生外部书目录 `pack/patchouli_books/xinhuo_chronicle/`，落地 **7 章 × 5 篇 = 35 篇**图文《薪火录》，箱子菜单单格 Lore 严控 **≤6 行、单行 ≤24 字**。
4. **告别手敲玩法命令**：将 `!易物`、`/alchemy_study`、`/rune_confirm`、`/dungeon_study record`、`/trial_run`、`/ld-workshop open` 全部内化为无感自动触发或可视化菜单操作。
5. **全量事前提示 + 轻 HUD + ActionBar 仲裁**：40 种淬火石统一定名与 4 色 3 档贴图；重写 [10_tooltips.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/client_scripts/10_tooltips.js) 注入全部阶位锁标签；启用每玩家独立发包 5 行无红字侧边栏 HUD 与 `XHUiBus` 3 级 ActionBar 仲裁器。

### 工单文件互斥总表（本卷涉及）

| 工单 | 独占写入文件 | 本卷对应章节 |
|---|---|---|
| **W1** | `server_scripts/xh_ui_bus.js`(新), `25_skill_feedback.js`（配合 `20_economy.js` 钱包联算与 `xh_fx.js`） | 第七章 |
| **W2** | `server_scripts/22_guild_ui.js`, `45_quench.js`, `xh_alchemy_study.js`, `xh_runecrafting_study.js`, `xh_dungeon_study.js`, `xh_trial_dungeon.js`, `xh_workshop.js`, `config/liandong_menu.json` | 第二、三、四章 |
| **W3** | `patchouli_books/xinhuo_chronicle/**`, `assets/kubejs/textures/item/**`, `startup_scripts/00_components.js`, `client_scripts/10_tooltips.js`, `assets/liandong/lang/zh_cn.json`（及同步补 2 行 `tools/scripts/datacheck.py` 识别外部 Patchouli 书） | 第五、六章 |
| **W8** | `pack/compat/xinhuo-region/`（`OnlineMaterialBarter.java` 停用 `!易物`、`WorkshopAssistant*.java` 去刷屏与英文 ID、可选 `ServerMenus.sendTitle`） | 第二章 §2.2、第三章 §3.2 |

---

## 二、入口统一、命令内化与 100 页 → 27 页全量归并表

### 2.1 随身入口「薪火仪」与旧物平滑迁移
- **主入口物品**：`kubejs:server_menu` 在 [00_components.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/startup_scripts/00_components.js) 更名为 **`薪火仪`**，移除旧贴图占位，启用自绘 16×16 火纹铜星盘材质 `pack/kubejs/assets/kubejs/textures/item/server_menu.png`。
- **物品自定义名与 Lore**（[22_guild_ui.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/22_guild_ui.js) `menuStack`）：
  - 名称：`§6薪火仪`
  - Lore（2 行）：
    - `§7掌心微暖的铜制星盘，映照十阶前路`
    - `§e右键：打开薪火总枢  §7|  §e潜行右键锻造台：淬火炉台`
- **旧物静默兼容**：继续识别旧版名为 `联动菜单` 的 `minecraft:nether_star`（进包自动静默替换为同数量 `kubejs:server_menu`）与名为 `账房时钟` 的 `minecraft:clock`（右键同样打开新版 `main`），老玩家零断裂。
- **保留命令**：仅保留 `/menu` 打开 `main`；旧 `/guild` 全部重定向为打开 `main`（`/guild skills` 直开 `skills`，不再打印聊天栏旧文字菜单）。

### 2.2 六大反人类玩法命令内化施工细则

| 旧命令 | 所属文件 | 新版无感/可视化触发实现细则 | 旧命令兼容策略 |
|---|---|---|---|
| `!易物`（36 位 UUID 协议） | `OnlineMaterialBarter.java`（W8） | 停用 `ServerChatEvent` 中 `!易物` 监听；玩家在 `social` 页点击在线同伴头颅即可发 `/tpa`、邀入队或直开 `lcterminal`（面对面换物也可直接投掷/用 Lightman 个人交易机），彻底消灭 36 位 UUID。 | 输入 `!易物` 不再拦截聊天或发友好单行提示引导至「玩家市场」 |
| `/alchemy_study` | [xh_alchemy_study.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/xh_alchemy_study.js)（W2） | 废除“先面向酿造台敲命令再 60 秒干等”机制。改为双通道无感触发：① `AlchemyBrewCompleteEvent` 完成时自动扫描该酿造台当前唯一打开界面的生存玩家直接记首证；② 兜底监听 `PlayerContainerEvent` / 槽位取出事件，玩家从酿造台输出槽取出目录药水且未证过时同样触发首证（沿用 `LDShop.skillReward` 原子事务与 `XHFx.play(p, 'research')`）。 | 保留 `/alchemy_study` 只读查看已完成/未完成炼药目录，并提示「酿出药水时已自动记录，无需提前挂号」 |
| `/rune_confirm` | [xh_runecrafting_study.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/xh_runecrafting_study.js)（W2） | `InscriptionStudyEvent` 收到 `e.isReturned() === true`（玩家关闭铭刻台归还物品瞬间）或铭刻完成下一 tick，自动调用 `commit(p)` 结算首证与每日练习经验（复用现有幂等事务），**零手动确认步骤**。 | 保留 `/rune_study` 查看进度；`/rune_confirm` 改为提示「铭刻完成后已自动结算」 |
| `/dungeon_study record <1-3>` | [xh_dungeon_study.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/xh_dungeon_study.js)（W2） | 改为低频位置自动发现：每 **40 tick** 仅对身处 `twilightforest:twilight_forest` 维度的在线生存玩家调用 `XHFieldAtlas.dungeonProof(p, type)` 轻检；首次踏入未登记的娜迦庭院 / 巫妖塔 / 黑暗高塔起点范围时自动入账 +120 地牢经验并触发 `XHFx.play(p, 'research')` 与 `XHUiBus.chat(p, 'xinhuo', ...)`。 | 保留 `/dungeon_study` 打开菜单 `dungeon` 页查看三遗迹统计 |
| `/trial_run <subcmd>` | [xh_trial_dungeon.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/xh_trial_dungeon.js)（W2） | 全部操作收编至菜单 `#12 dungeon` 页按钮（开普通/开凶兆/加入队友/续接/撤离）；模块补充 `XHTrialDungeon.view(p)` 只读状态接口，所有耗时格式化函数 `fmtDuration(ticks)` 统一转为 **`X 分 Y 秒`**（清零“服务器刻”）。 | 保留 `/trial_run` 作为快捷入口直接打开菜单 `dungeon` 页 |
| `/ld-workshop open` | [xh_workshop.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/xh_workshop.js)（W2） | ① 新增 `BlockEvents.rightClicked` 监听：玩家**潜行 + 空手右键**受控共享机器（冶金灌注机/富集室/工厂等）时直接 `LDGui.open(p, 'workshop', {pos, dim})` 打开共享管理页；② 新增 `XHWorkshop.listOwned(p)` 返回该玩家已登记的全部机器坐标列表，在菜单 `#17 workshop` 页支持远程总览、开关队伍共享与一键交接队友。 | 保留 `/ld-workshop open` 直开 `workshop` 页作兼容 |

### 2.3 100 / 100 旧页全量核销归并表（0 遗漏、0 重复）

> 经实测盘点，旧版 [22_guild_ui.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/22_guild_ui.js) `PAGES` 共精确包含 **100 个路由键**。新版压缩为 **27 个交互路由（消化 76 个旧键 + 4 个新功能页）**，其余 **24 个纯文字说明旧键**全量迁入 Patchouli《薪火录》（`76 + 24 = 100` 精确闭合）。

| # | 新版路由 ID | 新版动态标题 | 层级 | 归并的旧版 `PAGES` 键（共 76 键） | 兼容旧路由别名（`ROUTE_ALIASES`） |
|---:|---|---|---:|---|---|
| 1 | `main` | `薪火总枢` | 1 | `main`, `next`, `tools` (3) | `next→main`, `tools→main` |
| 2 | `profile` | `我的档案 · 装备与战力` | 2 | `profile`, `build_compare`, `equipment_changes` (3) | `build_compare→profile`, `equipment_changes→profile` |
| 3 | `promotion` | `文明晋升 · 十阶之路` | 2 | `promotion`, `civilization_stage`, `handbook_research`, `handbook_trial`, `handbook_materials` (5) | `civilization_stage→promotion`, `handbook_research→promotion`, `handbook_trial→promotion`, `handbook_materials→promotion` |
| 4 | `promotion_overview` | `十阶文明全览` | 3 | `civilization` (1) | `civilization→promotion_overview` |
| 5 | `books` | `薪火录与模组典籍` | 2 | `books`, `hints` (2) | `hints→books` |
| 6 | `skills` | `十六系技能` | 2 | `skills`, `craft_discovery`, `craft_specializations` (3) | `craft_discovery→skills`, `craft_specializations→skills` |
| 7 | `collections` | `风物收藏` | 2 | `collections`, `col_points` (2) | `col_points→collections` |
| 8 | `collection_detail` | `收藏 · <系名>` | 3 | `col_mining`, `col_engineering`, `col_farming`, `col_combat`, `col_fishing`, `col_husbandry`, `col_sorcery`, `col_allocate`, `col_amount`, `col_confirm` (10) | `col_<skill>→collection_detail(tab=<skill>)` |
| 9 | `museum` | `薪火典藏与图志` | 2 | `atlas`, `museum`, `museum_food`, `museum_fish`, `museum_spell`, `museum_relic`, `museum_creature`, `field_atlas`, `field_atlas_publication` (9) | `atlas→museum`, `museum_<cat>→museum(tab=<cat>)`, `field_atlas→museum(tab=atlas)` |
| 10 | `hearth` | `心火炉` | 2 | `hearth` (1) | — |
| 11 | `hunting` | `荒原猎场` | 2 | `services`, `service_confirm`, `handbook_hunting`, `expedition_preparation` (4) | `services→hunting`, `handbook_hunting→hunting` |
| 12 | `dungeon` | `秘境试炼` | 2 | *（新增：承接 `/trial_run` 与暮色自动遗迹探索）* (0) | — |
| 13 | `gates` | `讨伐门与纪元挑战` | 2 | `challenge`, `gates`, `epoch` (3) | `challenge→gates`, `epoch→gates(tab=epoch)` |
| 14 | `bosses` | `首领悬赏录` | 2 | `bosses` (1) | — |
| 15 | `orders` | `每日委托与赏金` | 2 | `orders`, `legacy_project` (2) | `legacy_project→orders` |
| 16 | `shop` | `薪火百货 · 购入` / `薪火百货 · 出售` | 2 | `shop`, `shop_sell` (2) | `shop_sell→shop(tab=sell)` |
| 17 | `workshop` | `共享工坊与助手` | 2 | `workshop`, `workshop_handoff` (2) | `workshop_handoff→workshop` |
| 18 | `coop` | `同盟大工程` | 2 | `cooperative_project`, `cooperative_templates`, `cooperative_escrow`, `cooperative_escrow_record`, `cooperative_field_survey` (5) | `cooperative_project→coop` |
| 19 | `travel` | `行旅星图` | 2 | `travel` (1) | — |
| 20 | `homes` | `我的家与远行点` | 3 | `homes`, `home_detail`, `home_confirm` (3) | `home_detail→homes` |
| 21 | `waystones` | `传送石碑名录` | 3 | *（独立自原 `travel` 石碑区，破除 21 座截断）* (0) | — |
| 22 | `quench` | `淬火炉台` | 2 | *（新增：承接锻造台连点淬火，替代 40 次蹲右键）* (0) | — |
| 23 | `social` | `同伴、领地与排行` | 2 | `social`, `players`, `team`, `claim`, `top`, `calendar` (6) | `players→social(tab=players)`, `team→social(tab=team)`, `claim→social(tab=claim)`, `top→social(tab=top)`, `calendar→social(tab=calendar)` |
| 24 | `settings` | `个人偏好设置` | 2 | *（新增：HUD/音效/播报/高危确认偏好）* (0) | — |
| 25 | `hub_warp` | `云舟摆渡` | NPC | `hub_warp` (1) | — |
| 26 | `hub_plot` | `主城商铺租赁` | NPC | `hub_plot` (1) | — |
| 27 | `isle_shop` | `<岛名>行会专卖` | NPC | `isle_fishing`, `isle_farming`, `isle_husbandry`, `isle_mining`, `isle_engineering`, `isle_arcana` (6) + 新增 `isle_nw_project` | `isle_<key>→isle_shop(island=<key>)` |
| **迁入书本** | **《薪火录》** | Patchouli 图文书 | 书本 | `civilization_source`, `handbook_source`, `handbook_tech`, `handbook_gems`, `handbook_magic`, `handbook_magic_production`, `handbook_magic_farm`, `handbook_magic_growth`, `handbook_magic_ink`, `handbook_magic_bow`, `handbook_equipment`, `handbook_equipment_late`, `handbook_equipment_detail`, `living_expedition`, `cuisine_routes`, `bee_production`, `bee_route`, `bee_automation`, `salvage_production`, `expedition_utility_choices`, `expedition_decisions`, `expedition_decision`, `expedition_consumables`, `expedition_material_use` (**24 键**) | 旧入口若被外部引用则自动打开《薪火录》或跳转 `books` 页 |

---

## 三、底层框架与全局交互硬规范（W2 施工铁律）

### 3.1 6×9 槽位坐标与系统框架区硬规
- **网格坐标**：一律 `6×9`（54 格，`slot = y * 9 + x`，`x ∈ [0..8], y ∈ [0..5]`）。
- **业务禁区铁律**：
  - 外框 26 格（`y=0`、`y=5`、`x=0`、`x=8`）为**系统框架区**，默认填充空白名灰玻璃 `minecraft:gray_stained_glass_pane`。
  - **所有业务图标严格限制在 28 格内区 `x ∈ [1..7], y ∈ [1..4]`**；任意脚本尝试向非白名单外框格写入业务按钮时，开发期静态检查直接报错阻断。
- **全站统一系统框架锚点（唯一允许占用的外框格）**：
  - `y=0` 顶栏：
    - 非 `main` 页：仅 `(4,0)[4]` 放页头徽章（展示当前页标题、核心汇总进度或筛选提示）。
    - `main` 总枢页：`(2,0)[2]` 我的档案、`(4,0)[4]` 文明晋升 C 位、`(6,0)[6]` 《薪火录》与典籍；两侧 `(3,0)`/`(5,0)` 用橙黄染色玻璃 `minecraft:orange_stained_glass_pane` 装饰，形成顶部视觉中心。
  - `x=0` 左框：仅 `main` 总枢页 `(0,1)..(0,4)` 放 4 枚只读域色标玻璃（绿/红/黄/蓝），其余 26 页全部灰玻璃。
  - `y=5` 底栏（**全站 27 页 100% 绝对锁死**）：
    - `(0,5)[45]`：`返回`（`minecraft:arrow`，主菜单 `main` 与 NPC 直开且栈空时为灰玻璃）；读取真实栈 `st.stack.pop()` 返回来源页并保留来源页 `tab`/`pageIdx`。
    - `(3,5)[48]`：`上一页`（`minecraft:spectral_arrow` 或 `minecraft:arrow`，仅当前页总页数 `>1` 且 `pageIdx > 0` 时显示，否则灰玻璃）。
    - `(4,5)[49]`：**状态与资产总槽**（默认 `lightmanscurrency:coin_gold` 显示总资产「钱包+背包 `formatCoins`」；刚执行完交互动作时切换为 `minecraft:lime_dye`/`minecraft:red_dye` 展示最近 1 次操作结果简报 + 总资产，**全站 27 页严禁覆写！**）。
    - `(5,5)[50]`：`下一页`（仅总页数 `>1` 且 `pageIdx < totalPages - 1` 时显示，否则灰玻璃）。
    - `(8,5)[53]`：`关闭`（`minecraft:barrier`，左/右/Shift 均触发安全关闭 `close(p)`，**全站 27 页固定右下角！**）。

### 3.2 动态标题刷新与 `openChestGUI` 单次渲染防丢物架构
解决旧版「标题永远卡死联动菜单」及「两次 `render` 导致空背包误判 / `inventoryFaults` 锁死淬炼」两大顽疾：
1. **单次渲染 + 立即归还背包（`openWithState(p, st)` 规范）**：
   - 调用 `p.openChestGUI(titleComponent, 6, gui => { gui.playerSlots = false; holder.gui = gui; })` —— **回调内严禁再跑一遍 `render()`！**
   - `finally` 块立即调用 `restoreInv(p, holder.gui)` 归还 36 格玩家主背包（KubeJS `openChestGUI` 的 `captureInventory(true)` 坑，详见 `docs/踩坑.md` L76）。
   - 确认 `st.inventoryRestored === true` 后，**只执行一次真正的 `render(holder.gui, st, p)` 与 `holder.gui.sync()`**！
2. **同页零闪烁 vs 跨页真换标题（`navigate(gui, st, p, targetPage, params)` 规范）**：
   - 维护状态对象 `st = { page, params, tab, pageIdx, stack: [], confirm: null, sessionId, inventoryRestored }`。
   - **同页刷新**（切页签、翻页、双态确认第 1 下、操作成功原地刷新、且目标标题与当前标题完全一致）：直接 `render(gui, st, p); gui.sync();`（0 闪烁、鼠标指针不重置）。
   - **跨页跳转或标题变化**（如 `main` → `promotion`、或 `shop` 买↔卖）：
     - 将当前 `{page: st.page, params: st.params, tab: st.tab, pageIdx: st.pageIdx}` 压入 `st.stack`（深度上限 8，超限丢最早项；点返回时弹栈而不压栈；若目标已是栈顶则不重复压栈）；
     - 清除 `st.confirm = null`；
     - 若检测到 `ServerMenus.sendTitle`（W8 可选增益）可用，直接原容器发 `ClientboundOpenScreenPacket` 换标题 + `render` + `gui.sync()`；
     - **P0 默认标准路径（零 Java 依赖）**：递增 `st.sessionId`，若 `!inventoryRestoring[uuid]`，直接以同一 `st` 调用 `openWithState(p, st)` 打开带真实新标题的容器（`p.openChestGUI` 自动无缝替换当前屏幕且客户端平滑更新顶栏标题，不需要 `close(p)` 闪黑屏！）。
3. **重入与旧回调防呆**：所有点击回调闭包捕获 `var sid = st.sessionId;`，执行前第一行校验 `if (st.sessionId !== sid || inventoryRestoring[uuid]) return;`，彻底消除连点穿透与过期回调误操作。

### 3.3 双态确认状态机协议（`confirmGate`）
彻底消灭原 4 层确认跳转页，同时防止误删、误退铺、误花大钱：
- **状态结构**：`st.confirm = { key: '<动作唯一键>', expireAt: Date.now() + 5000 }`。
- **行为流**：
  1. 首次点击命中高危动作 → 写入 `st.confirm`，播放轻响 `minecraft:block.note_block.pling`（音量 `0.6` / 音调 `1.0`），原地重绘当前页；该按钮立刻变为**黄色附魔流光态**（给物品加无害微光附魔或 `minecraft:enchantment_glint_override: true`），名称变为 `§e▶ 再次点击确认：<动作名>`，Lore 首行标红/黄明示总消耗（如 `§c将消耗 2 金 50 铜，5 秒内再点生效`）。
  2. 5 秒内再次点击同一 `key` → 清空 `st.confirm`，立即执行实际业务函数。
  3. 超过 5 秒、点击其他任意格、切页签或切页 → 自动清空 `st.confirm` 复原。
- **强制双态确认清单（共 8 类）**：
  1. 点燃文明晋升（`promotion`）；
  2. 一键上交背包全部富余收藏 / Shift 批量上交收藏（`collections` / `collection_detail`）；
  3. 打开随身垃圾桶（`main`）；
  4. 单次消费 ≥ 玩家阈值（默认 **`100 铜`**，可在 `settings` 切严格模式 `20 铜`）的买货、岛主专卖、付费远征传送（猎场/资源界/跨维石碑）；
  5. 房管退铺（`hub_plot`）、购买商铺（`hub_plot`）；
  6. 覆盖已有家位置或删除已有家（`homes`）；
  7. 离开队伍（`social`）与交接共享机器给队友（`workshop`）；
  8. 批量捐献全部富余至全服大工程（`coop`）。
- **免二次确认流畅高频清单**：免费民生传送（回主城/返野/回家/回尸点/摆渡）、首进猎场 I 免票传送、单份日常买卖（<100 铜）、单件委托交货、单个收藏上交 1 份、一键登记典藏（只增不删零损失）、心火炉投 1 级火种、淬火炉台 `+1~+3`（100% 稳成）及炉台内主动连点锻打（已在炉台显式展示成功率与保底条）。

### 3.4 单格 Lore 排版硬规范与货币/文本工具
- **硬限制**：任意菜单格 Lore **严格 ≤6 行**，每行可见字符（不含 `§x` 色码）**≤24 个中文字符**；超出由统一工具 `wrapLore(text, 24)` 自动折行并按需截断（长篇攻略一律跳《薪火录》）。
- **四段式标准结构**：
  - **行 1（状态/数值）**：绿/金/青高亮核心状态（如 `§a进度：14 / 20  §a▮▮▮▮▮▮▮§8▯▯▯`）
  - **行 2–3（作用/收益）**：`§7` 或 `§f` 简洁人话说明（0 黑话、0 英文 ID）
  - **行 4（可选缺口/费用）**：缺料红字 `§c` 或价格金字 `§6费用：1 金 30 铜`（强制经 `LDShop.formatCoins(copper)` 格式化）
  - **末行（操作指引）**：`§e左键：<动作>  §7|  §e右键：<次动作>`
- **物品名组件铁律**：涉及展示物品名时一律拼接 `Item.of(id).getHoverName()`，**禁止服务端 `.getString()` 写死英文名**（`docs/踩坑.md` L198）。

### 3.5 命令执行权限隔离铁律（严守 `K3` 复核红线）
- **玩家自身来源 `runOwn(p, cmd)`**：`home`、`sethome`、`delhome`、`back`、`rtp`、`tpa`、`enderchest`、`trashcan`、`lcterminal`、`ftbchunks claim/unclaim`、`ftbteams party ...`。
- **受控提权来源 `runElevated(p, cmd)`**（仅限目标锁死为玩家本人 `nameOf(p)` 的只读/开窗命令）：`open crafting`、`open stonecutter`、`open anvil`、`open smithing`、`open-patchouli-book <self> <bookId>`、`guideme open <self> <guideId>`。**严禁对任何领地/队伍/交易/传送命令提权！**

---

## 四、全部 27 页 6×9 逐格排布、点击动作与 Lore 范本

> **图例约定**：下列 27 张 6×9 网格中，`#` = 灰玻璃边框，`.` = 留白空气槽，`[名称]` = 有图标的功能槽；底栏统一记号：`◀` = `(0,5)`返回、`◁` = `(3,5)`上一页、`●` = `(4,5)`状态与资产槽、`▷` = `(5,5)`下一页、`✕` = `(8,5)`关闭。所有槽位均满足 **0 踩框、0 覆写 `(4,5)`**。

---

### 页面 #1：`main` — 薪火总枢
- **动态标题**：`§6薪火总枢`｜**层级**：1｜**入口**：右键「薪火仪」/ `/menu` / `/guild`
- **分页**：无｜**核心数据源**：`LDLevel`, `XHPromotion`, `LDSkills`, `LDCollections`, `LDMuseum`, `LDHearth`, `LDShop`, `LDEpoch`, `WaystonesAPI`, `FTBTeams`

```text
y=0:  #     #    [档案]  ◆   [晋升★]  ◆   [薪火录]  #     #
y=1: [绿]  [技能] [收藏] [典藏] [心火]   .   [十阶]  [追踪]  #
y=2: [红]  [猎场] [秘境] [讨伐] [首领]   .   [淬火]  [悬赏]  #
y=3: [黄]  [委托] [百货] [市场] [工坊] [工程]  .    [星图]  #
y=4: [蓝]  [末箱] [工台] [我家] [垃圾] [同伴] [设置] [札记]  #
y=5:  #     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作（左 / 右 / Shift） |
|---|---|---|---|
| `(2,0)[2]` | `player_head(self)` | `我的档案` | **左**：跳 `profile` |
| `(4,0)[4]` | `minecraft:nether_star`（4 门槛齐时附魔流光） | `文明晋升 · <N阶·阶名>` | **左**：跳 `promotion` |
| `(6,0)[6]` | `minecraft:enchanted_book` | `《薪火录》与典籍` | **左**：关闭并直开 `patchouli:xinhuo_chronicle`；**右**：跳 `books` |
| `(0,1)..(0,4)` | `lime`/`red`/`yellow`/`light_blue_stained_glass_pane` | 域色标：`成长与图志`/`冒险与锻造`/`商工与行旅`/`随身与同盟` | 只读视觉导引条（无点击） |
| `(1,1)[10]` | `minecraft:experience_bottle` | `十六系技能` | **左**：跳 `skills` |
| `(2,1)[11]` | `minecraft:item_frame` | `风物收藏` | **左**：跳 `collections` |
| `(3,1)[12]` | `minecraft:bookshelf` | `薪火典藏与图志` | **左**：跳 `museum` |
| `(4,1)[13]` | `kubejs:hearth` | `心火炉` | **左**：跳 `hearth` |
| `(6,1)[15]` | `minecraft:knowledge_book` | `十阶文明全览` | **左**：跳 `promotion_overview` |
| `(7,1)[16]` | `minecraft:compass` | `当前追踪目标` | **左**：按当前首要缺口智能直跳（缺钱→`orders`、缺试炼→`hunting`、可晋升→`promotion`、缺研究→直开《薪火录》） |
| `(1,2)[19]` | `minecraft:iron_sword` | `荒原猎场` | **左**：跳 `hunting` |
| `(2,2)[20]` | `minecraft:trial_key` | `秘境试炼` | **左**：跳 `dungeon` |
| `(3,2)[21]` | `minecraft:ender_eye` | `讨伐门与纪元` | **左**：跳 `gates` |
| `(4,2)[22]` | `minecraft:wither_skeleton_skull` | `首领悬赏录` | **左**：跳 `bosses` |
| `(6,2)[24]` | `minecraft:smithing_table` | `淬火炉台` | **左**：跳 `quench` |
| `(7,2)[25]` | `minecraft:bell`（有可领悬赏时流光） | `本周首领悬赏` | **左**：跳 `bosses`（高亮本周 3 悬赏区） |
| `(1,3)[28]` | `minecraft:wheat` | `每日委托与赏金` | **左**：跳 `orders` |
| `(2,3)[29]` | `minecraft:emerald` | `薪火百货` | **左**：跳 `shop(tab=buy)`；**右**：直进 `shop(tab=sell)` |
| `(3,3)[30]` | `lightmanscurrency:terminal` | `玩家市场与拍卖` | **左**：`close(p)` + `runOwn(p, 'lcterminal')` |
| `(4,3)[31]` | `mekanism:metallurgic_infuser` | `共享工坊与助手` | **左**：跳 `workshop` |
| `(5,3)[32]` | `minecraft:scaffolding` | `同盟大工程` | **左**：跳 `coop` |
| `(7,3)[34]` | `minecraft:ender_pearl` | `行旅星图` | **左**：跳 `travel`；**右**：直跳 `waystones`；**Shift+左**：直跳 `homes` |
| `(1,4)[37]` | `minecraft:ender_chest` | `随身末影箱` | **左**：检查 `LDAccess.allowed(p, 2)`（三阶·精工）；通过则 `close(p)+runOwn(p,'enderchest')`，未达则弹红字提示 |
| `(2,4)[38]` | `minecraft:crafting_table` | `随身工台` | **左**：`open crafting`；**右**：`open stonecutter`；**Shift+左**：`open anvil`；**Shift+右**：`open smithing`（均走 `runElevated`） |
| `(3,4)[39]` | `minecraft:white_bed` | `我的家` | **左**：跳 `homes`；**右**：若已设主家直接免费回主家（`runOwn(p,'home home')`） |
| `(4,4)[40]` | `minecraft:lava_bucket` | `随身垃圾桶` | **左**：**强制双态确认** `confirmGate('trashcan')` 后 `close(p)+runOwn(p,'trashcan')` |
| `(5,4)[41]` | `minecraft:white_banner` | `同伴、领地与排行` | **左**：跳 `social` |
| `(6,4)[42]` | `minecraft:comparator` | `个人偏好设置` | **左**：跳 `settings` |
| `(7,4)[43]` | `minecraft:writable_book` | `版本札记` | 只读展示当前版本 3 条精炼更新要点（读取 `cfg.changelog[0]` 清洗后文本） |

**核心格 Lore 范本**：
- `(4,0)` 文明晋升：
  ```text
  §a当前：一阶·安身  →  目标：二阶·开拓
  §7等级 Lv.8/8 ✓  §7|  研究 1/1 ✓
  §e试炼：古原击退 3/5  §7|  钱料：已备齐
  §7点燃后解锁机械加工、钻石具与猎场二区
  §e左键：查看晋升详情与点燃火台
  ```
- `(1,3)` 每日委托（根治 `/4` 硬编码）：
  ```text
  §a今日已交：2 / 5 单  §7|  已赚 1 金 20 铜
  §7完成日常交货赚取铜钱与对应技能经验
  §7周活跃累计可领额外赏金礼袋
  §e左键：打开每日委托与赏金
  ```
- `(2,4)` 随身工台：
  ```text
  §7旅途随时可用的便携工匠台面
  §e左键：工作台  §7|  §e右键：切石机
  §eShift+左键：铁砧  §7|  §eShift+右键：锻造台
  ```
- **边界态**：玩家尚未升至三阶点 `(1,4)` 末影箱时，不关闭菜单，直接在底栏 `(4,5)` 与 ActionBar P0 反馈 `§c随身末影箱需达【三阶·精工】方可开启`。

---

### 页面 #2：`profile` — 我的档案 · 装备与战力
- **动态标题**：`§6我的档案 · 装备与战力`｜**层级**：2｜**入口**：`main (2,0)` / `/guild skills`
- **分页**：无｜**核心数据源**：`LDLevel`, `XHCombat`, `LDSkills`, `ColdSweat`, `SOLOnionAPI`, `PlayerStatsJS`

```text
y=0:  #     #     #     #    [档案]  #     #     #     #
y=1:  #    [头盔]  .   [角色] [五向] [经验]  .   [对比]  #
y=2:  #    [胸甲]  .   [身板] [饮食] [奖励]  .   [战力]  #
y=3:  #    [护腿] [主手]  .     .     .   [副手] [重计]  #
y=4:  #    [靴子]  .   [足迹] [称号] [晋升]  .   [旧证]  #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(4,0)[4]` | `player_head(self)` | `<玩家名> · <N阶·阶名>` | 只读页头 |
| `(1,1)/(1,2)/(1,3)/(1,4)` | 玩家当前穿戴 4 件护甲（空位用 `light_gray_stained_glass_pane`） | 实际装备名 / `§7未穿戴<部位>` | **左**：若该件可淬火，直跳 `quench(slot=该部位)` 预览强化！ |
| `(2,3)[29]` / `(6,3)[33]` | 玩家当前主手 / 副手物品（空则浅灰玻璃） | 实际装备名 / `§7空手` | **左**：主手可淬火装备直跳 `quench` |
| `(3,1)[12]` | `minecraft:nether_star` | `薪火等级 · Lv.<L>` | 只读：当前等级、距下级经验条、在线小时/击杀/死亡 |
| `(4,1)[13]` | `minecraft:compass` | `五向成长总览` | 只读：战斗/魔法/工程/农业/探索 5 方向等级 |
| `(5,1)[14]` | `minecraft:experience_bottle` | `经验来源分布` | 只读：主线研究试炼 / 16 技能 / 首领秘境 / 典藏探索 / 日常劳动 / 风物收藏 6 池进账（对齐 `23b §4`） |
| `(3,2)[21]` | `minecraft:golden_apple` | `体魄与气候状态` | 只读：生命、护甲、韧性、当前体温（正常/发冷/发热） |
| `(4,2)[22]` | `farmersdelight:chicken_sandwich` | `饮食多样化（SOL）` | 只读：已品尝 `X / 36` 种佳肴、当前生效加成与下一档（4/8/14/22/30/36） |
| `(5,2)[23]` | `minecraft:chest` | `下档等级里程碑` | 只读：下一档薪火等级奖励物品清单 |
| `(7,1)[16]` | `minecraft:spyglass` | `记录配装快照 A` | **左**：调用 `XHCombat.remember(p)` 记录当前全身配装（无需再退出敲 `/guild skills`！）；**右**：清空快照 A |
| `(7,2)[25]` | `minecraft:diamond_sword` | `当前有效战力对比` | 只读：即时呈现当前近战/神化增益/铁魔法法强/冷却缩减/减伤；若已录快照 A，逐项用 `§a+Δ` / `§c-Δ` 对比差值！ |
| `(7,3)[34]` | `minecraft:amethyst_shard` | `立即重采当前战力` | **左**：实时刷新 `XHCombat.summary(p)`（换装后重开即对比） |
| `(3,4)[39]` | `minecraft:filled_map` | `世界足迹` | 只读：已踏足维度、群系探索数、已点亮石碑数 |
| `(4,4)[40]` | `minecraft:name_tag` | `文明进度与便利特权` | 只读：当前家上限、技能有效上限、神化词条上限 |
| `(5,4)[41]` | `minecraft:campfire` | `前往文明晋升` | **左**：跳 `promotion` |
| `(7,4)[43]` | `minecraft:paper` | `历史阶位与旧装说明` | 只读（仅曾有旧档迁移标记的玩家显示，无旧档则留空！）：简明告知旧物与等级全部保留，按现行十阶规则发挥 |

**核心格 Lore 范本**（`(7,2)` 当前有效战力对比）：
```text
§a攻击加成：+42%（对比A §a+12%§a）
§b法术强度：1.28x（对比A §7持平§b）
§f神化减伤：22% / 上限 25%
§7神化词条容量：2.5  |  淬火上限：+6
§7换装后点右上「记录快照 A」随时对照
```

---

### 页面 #3：`promotion` — 文明晋升 · 十阶之路
- **动态标题**：`§6文明晋升 · <目标阶名>`｜**层级**：2｜**入口**：`main (4,0)` / 守火长老·季明 / 圣殿祭司·祝融
- **分页**：无｜**核心数据源**：`XHPromotion`, `LDLevel`, `XHResearch`, `XHTrial`, `LDShop`

```text
y=0:  #     #     #     #    [阶徽]  #     #     #     #
y=1:  #     .    [当前]  .   [进度]  .   [目标]  .     #
y=2:  #    [等级]  .   [研究]  .   [试炼]  .   [钱料]  #
y=3:  #     .    [解锁1] [解锁2] [解锁3]  .   [全览]  #
y=4:  #     .     .    [路线] [点燃★] [攻略]  .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(4,0)[4]` | `minecraft:nether_star` | `文明晋升 · 十阶之路` | 只读页头 |
| `(2,1)[11]` | 当前阶代表物（如一阶 `campfire`） | `当前：<N阶·阶名>` | 只读：当前阶位已享权益汇总 |
| `(4,1)[13]` | `minecraft:lantern` | `晋升总进度（X / 4）` | 只读：4 项门槛完成度可视化进度条 |
| `(6,1)[15]` | 目标阶代表物（如二阶 `create:water_wheel`） | `下一阶：<N+1阶·阶名>` | 只读：该阶简介与祝礼预告（如二阶赠「开拓祝礼」） |
| `(1,2)[19]` | `minecraft:experience_bottle` | `① 薪火等级` | 只读：显示 `Lv.当前 / Lv.目标`（满则绿色附魔）；**左**：跳 `skills` 查升级途径 |
| `(3,2)[21]` | `create:water_wheel` / `ars_nouveau:imbuement_chamber` | `② 工艺研究（二选一）` | 显示机械线 / 魔法线各自悟道状态与可得 XP；**左**：直开《薪火录》对应阶研究指南 |
| `(5,2)[23]` | `minecraft:iron_sword` | `③ 个人试炼` | 显示当前试炼实时击退/探索进度（如 `古原试炼 3/5`）；**左**：直跳 `hunting` 或 `bosses` |
| `(7,2)[25]` | `minecraft:chest` | `④ 晋升材料与铜钱` | 实时扫描主背包材料 + **钱包与背包联合铜币余额**，逐项绿勾/红缺；一升二阶支持点 `(3,4)` 切换机械/魔法双轨交料清单！ |
| `(2,3)/(3,3)/(4,3)` | 3 枚本阶核心解锁预览物（如二阶：`mechanical_press`, `diamond_pickaxe`, `white_bed`） | `本阶解锁：<亮点名>` | 只读：清晰预告点燃后立即解锁的模组/维度/技能上限与家数量 |
| `(6,3)[33]` | `minecraft:knowledge_book` | `十阶文明全览` | **左**：跳 `promotion_overview` |
| `(3,4)[39]` | `create:cogwheel` / `ars_nouveau:source_gem` | `切换晋升材料路线` | 仅 **1→2 阶** 显示：在「机械路线材料（安山合金+传动杆）」与「魔法路线材料（魔源宝石+魔源木）」之间一键切换（落实 `3A` 真二选一！）；其余阶留空 |
| `(4,4)[40]` | 满足=附魔 `minecraft:soul_campfire`；未满足=`minecraft:campfire` | `点燃【<目标阶名>】` | 4 项全满足时：**强制双态确认** `confirmGate('promote_' + target)` → 执行 `XHPromotion.ignite(p, route)`（扣除材料与钱包/背包费用、写入新阶、触发 `XHFx.play(p, 'promotion')` 钟鼓金焰与全服贺电！）；未满时点击在底栏红字提示具体缺项 |
| `(5,4)[42]` | `minecraft:enchanted_book` | `查阅本阶攻略` | **左**：关闭并直开《薪火录》第二章对应阶位词条 |

**核心格 Lore 范本**（`(7,2)` 晋升材料与铜钱，1→2 阶机械线）：
```text
§a路线：机械启蒙（点下方齿轮可切魔法线）
§a✓ 铁锭 12/12   §a✓ 铜锭 12/12
§a✓ 安山合金 8/8  §c✗ 传动杆 4/8（缺 4）
§a✓ 费用：80 铜（钱包+背包共 1 金 40 铜）
§7材料齐全即可点正中火台点燃二阶
```
- **边界态**：已达十阶「薪传」时，正中展示金色常亮「十阶·薪传已圆融」，指引前往 `gates` 无尽纪元 Boss Rush 与 `coop` 全服薪传灯塔共建。

---

### 页面 #4：`promotion_overview` — 十阶文明全览
- **动态标题**：`§6十阶文明全览`｜**层级**：3｜**入口**：`main (6,1)` / `promotion (6,3)`
- **分页**：无｜**核心数据源**：`LDLevel.cfg`

```text
y=0:  #     #     #     #    [十阶]  #     #     #     #
y=1:  #     .    [一阶] [二阶] [三阶] [四阶] [五阶]  .     #
y=2:  #     .    [六阶] [七阶] [八阶] [九阶] [十阶]  .     #
y=3:  #     .    [门槛] [研试] [解锁] [上限] [典籍]  .     #
y=4:  #     .     .     .    [去升]   .     .     .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(2,1)..(6,1)` | 依次：`campfire`, `create:water_wheel`, `create:mechanical_mixer`, `ars_nouveau:source_gem`, `mekanism:metallurgic_infuser` | `一阶·安身` ~ `五阶·远征` | **左**：设 `st.tab = stageIdx`，原地刷新 `y=3` 详情栏（已达成绿名附魔、下一阶黄名、未达灰名） |
| `(2,2)..(6,2)` | 依次：`ae2:drive`, `minecraft:ender_eye`, `fluxnetworks:flux_core`, `mekanism:ultimate_control_circuit`, `minecraft:nether_star` | `六阶·御能` ~ `十阶·薪传` | **左**：同上，切换查看 6–10 阶详览 |
| `(2,3)[29]` | `minecraft:experience_bottle` | `<选中阶> · 等级与费用` | 只读：建议薪火等级、晋升费用（`formatCoins`）、核心材料摘要 |
| `(3,3)[30]` | `minecraft:iron_sword` | `<选中阶> · 研究与试炼` | 只读：双轨工艺研究与个人试炼目标（无免责腔） |
| `(4,3)[31]` | `minecraft:chest` | `<选中阶> · 核心解锁` | 只读：本阶开放的关键模组机器、装备与维度（对齐 `23b §3` & `23d §3`） |
| `(5,3)[32]` | `minecraft:enchanted_book` | `<选中阶> · 能力上限` | 只读：16 技能上限（Lv10→60）、家数量、神化词条容量与淬火上限 |
| `(6,3)[33]` | `minecraft:book` | `翻开《薪火录》详阅` | **左**：关闭并打开《薪火录》第二章 |
| `(4,4)[40]` | `minecraft:soul_campfire` | `前往文明晋升` | **左**：跳 `promotion` |

**核心格 Lore 范本**（`(3,1)` 二阶·开拓 勋章）：
```text
§e目标阶位：二阶 · 开拓（Lv.8 · 80 铜）
§7研究：水轮运转 或 灌注室炼魔源
§7解锁：动力压机、风车、钻石具、猎场二区
§7上限：技能 Lv.15 · 我的家 2 处
§e左键：在下方展开本阶详细条目
```

---

### 页面 #5：`books` — 薪火录与模组典籍
- **动态标题**：`§6薪火录与模组典籍`｜**层级**：2｜**入口**：`main (6,0)` 右键
- **分页**：无｜**核心数据源**：`cfg.books`, `LDHints`

```text
y=0:  #     #     #     #    [典籍]  #     #     #     #
y=1:  #   [薪火★] [神化] [铁法] [魔艺] [AE2] [交易] [屠宰]  #
y=2:  #   [蜜蜂]  [女仆]  .     .     .     .     .     #
y=3:  #   [札记1][札记2][札记3][札记4][札记5][札记6][札记7] #
y=4:  #     .     .     .    [说明]   .     .     .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(1,1)[10]` | `minecraft:enchanted_book` | `§6《薪火录》· 本服总典籍` | **左**：`close(p)` + `runElevated(p, 'open-patchouli-book ' + self + ' patchouli:xinhuo_chronicle')` |
| `(2,1)[11]` | `minecraft:enchanted_book` | `神化编年史` | **左**：`open-patchouli-book <self> apotheosis:apoth_chronicle` |
| `(3,1)[12]` | `minecraft:amethyst_shard` | `铁魔法指南` | **左**：`open-patchouli-book <self> irons_spellbooks:iss_guide_book` |
| `(4,1)[13]` | `ars_nouveau:worn_notebook` | `新生魔艺笔记` | **左**：先检查背包是否已有 `ars_nouveau:worn_notebook`；若无则发 1 本并提示右键翻阅，若已有则提示「行囊中已有此书，翻开即可」 |
| `(5,1)[14]` | `ae2:guide` | `应用能源指南` | **左**：`guideme open <self> ae2:guide`（走 `runElevated`） |
| `(6,1)[15]` | `minecraft:emerald` | `交易指南` | **左**：`open-patchouli-book <self> lightmanscurrency:trader_guide` |
| `(7,1)[16]` | `minecraft:iron_axe` | `屠宰指南` | **左**：`open-patchouli-book <self> butchery:butchers_guide` |
| `(1,2)[19]` | `minecraft:honeycomb` | `资源蜜蜂指南` | **左**：`open-patchouli-book <self> productivebees:guide` |
| `(2,2)[20]` | `minecraft:cake` | `女仆手册` | **左**：`open-patchouli-book <self> touhou_little_maid:memorizable_gensokyo` |
| `(1,3)..(7,3)` | `minecraft:paper` | `近期旅途札记 #1..#7` | 只读（承接原 `hints` 页）：按时间倒序展示最近触发的 7 条重要生存/玩法贴士；无记录则只显示 `(4,3)` 一张「旅途才刚启程」 |
| `(4,4)[40]` | `minecraft:writable_book` | `关于典籍阅读` | 只读：说明所有指南书均可随时远程翻阅，不占背包空间 |

**核心格 Lore 范本**（`(1,1)` 《薪火录》）：
```text
§6薪火整合包专属图文大典（7 章 35 篇）
§7收纳十阶之路、工业奥法、料理与猎场全解
§7零占背包格，支持目录翻页与关键词搜索
§e左键：立即翻开《薪火录》
```

---

### 页面 #6：`skills` — 十六系技能（0 踩底栏 `y=5`！）
- **动态标题**：`§6十六系技能`｜**层级**：2｜**入口**：`main (1,1)`
- **分页**：无（通过 `y=4` 原地展开选中技能详览卡）｜**核心数据源**：`LDSkills`, `LDCraftDiscovery`, `LDCuisine`

```text
y=0:  #     #     #     #    [总览]  #     #     #     #
y=1:  #   [采矿] [伐木] [农耕]  .   [垂钓] [畜牧] [烹饪]  #
y=2:  #     .   [工程] [制作] [附魔] [魔艺] [法术]  .     #
y=3:  #     .   [战斗] [狩猎] [炼药] [符文] [地牢]  .     #
y=4:  #     .   [来源]   .   [首作]   .   [上限]   .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名（对应 `liandong_skills.json` 真实键） | 精确点击动作 |
|---|---|---|---|
| `(4,0)[4]` | `minecraft:experience_bottle` | `十六系技能总览` | 只读：平均等级、当前阶位技能有效上限（如 `Lv.15`）、全部生效被动汇总 |
| `(1,1)/(2,1)/(3,1)` | `iron_pickaxe`, `oak_log`, `wheat` | `采矿(mining)` / `伐木(foraging)` / `农耕(farming)` | **左**：选中该技能（附魔高亮），原地刷新 `(2,4)` 显示该系详细经验来源、下一级收益与提升窍门 |
| `(5,1)/(6,1)/(7,1)` | `fishing_rod`, `lead`, `farmersdelight:chicken_sandwich` | `垂钓(fishing)` / `畜牧(husbandry)` / `烹饪(cuisine)` | **左**：同上 |
| `(2,2)..(6,2)` | `create:cogwheel`, `crafting_table`, `enchanting_table`, `ars_nouveau:novice_spell_book`, `irons_spellbooks:scroll_forge` | `工程(engineering)` / `制作(crafting)` / `附魔(enchanting)` / `魔艺(sorcery)` / `法术(spellcraft)` | **左**：同上 |
| `(2,3)..(6,3)` | `iron_sword`, `bow`, `brewing_stand`, `book`, `compass` | `战斗(combat)` / `狩猎(hunting)` / `炼药(alchemy)` / `符文(runecrafting)` / `地牢探索(dungeoneering)` | **左**：同上 |
| `(2,4)[38]` | `minecraft:paper` | `如何精进：<已选技能名>` | 只读：精准展示当前选中技能的 3 条最高效涨经验途径 + 下一 5 级节点被动奖励 |
| `(4,4)[40]` | `minecraft:crafting_table` | `工艺与料理首作记录` | 整合原 `craft_discovery` & `craft_specializations`：显示「首作工艺 `X/N` · 首烹佳肴 `Y/M`」，**左**：切换在聊天栏轻发 3 条推荐未做首作清单（不跳冗余页） |
| `(6,4)[42]` | `minecraft:nether_star` | `阶位技能上限说明` | 只读：展示 1–10 阶上限阶梯 `10→15→20→25→32→40→48→54→60`，注明超出上限的积累经验会在晋升瞬间全额释放 |

**核心格 Lore 范本**（`(2,1)` 伐木，落实 `23b §5.1` 6 新技能收益）：
```text
§a等级：Lv.18 §7（本阶有效 Lv.15）
§a进度：420 / 600  §a▮▮▮▮▮▮▮§8▯▯▯
§f生效：斧掘 +22.5% · 移速 +3% · 双木 +9%
§e晋升三阶后将立即释放至 Lv.18 收益
§e左键：在下方查看伐木涨级窍门
```

---

### 页面 #7：`collections` — 风物收藏
- **动态标题**：`§6风物收藏`｜**层级**：2｜**入口**：`main (2,1)`
- **分页**：无｜**核心数据源**：`LDCollections`, `XHPromotion`

```text
y=0:  #     #     #     #    [收藏]  #     #     #     #
y=1:  #   [采矿] [工程] [农耕] [战斗] [垂钓] [畜牧] [魔艺]  #
y=2:  #    .   [碑1]  [碑2]  [碑3]  [碑4]  [碑5]   .     #
y=3:  #    .   [碑6]  [碑7]  [碑8]  [碑9] [碑10]   .     #
y=4:  #    .     .     .   [一键交★]  .     .     .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(4,0)[4]` | `minecraft:item_frame` | `风物收藏总览` | 只读：已获收藏点 `X / maxPoints`、71 项达 T1/T3/T5 统计 |
| `(1,1)..(7,1)` | `iron_pickaxe`, `create:cogwheel`, `wheat`, `iron_sword`, `fishing_rod`, `lead`, `ars_nouveau:source_gem` | 7 大系入口：`采矿(17)` / `工程(15)` / `农耕(13)` / `战斗(17)` / `垂钓(5)` / `畜牧(3)` / `魔艺(1)` | **左**：跳 `collection_detail(tab=<skill>)` |
| `(2,2)..(6,2)` & `(2,3)..(6,3)` | 已领 `lime_dye` / 可领附魔 `gold_ingot` / 未达 `gray_dye` | `收藏里程碑 #1..#10`（消化原 `col_points`） | **左**（仅可领状态）：一键领取该档里程碑奖励并播升级音 |
| `(4,4)[40]` | 背包有富余时附魔 `minecraft:hopper`，无则灰玻璃或普通 `hopper` | `一键上交富余收藏` | 悬停实时预览本次拟上交的前 3 样物品、总份数与可得薪火 XP（**自动预留当前/下阶晋升所需材料！**）；**左**：**强制双态确认** `confirmGate('col_bulk_all')` → 一次性原子扣物入账并刷新 |

**核心格 Lore 范本**（`(4,4)` 一键上交富余收藏）：
```text
§a检测到背包可交富余：3 项（共 84 份）
§7将交：圆石×64、铁矿石×12、小麦×8
§6🔒 已自动保留二阶晋升所需铁锭与铜锭
§a预计获得：薪火经验 +160 · 收藏点 +2
§e左键：二次确认后一键上交
```

---

### 页面 #8：`collection_detail` — 收藏 · `<系名>`
- **动态标题**：`§6收藏 · <采矿/工程/农耕/战斗/垂钓/畜牧/魔艺>`｜**层级**：3｜**入口**：`collections (1..7, 1)`
- **分页**：**支持分页**（内区 `y=2..4` 每页 21 格，超过 21 项时底栏 `(3,5)(5,5)` 亮起）｜**核心数据源**：`LDCollections`, `XHPromotion`

```text
y=0:  #     #     #     #    [系名]  #     #     #     #
y=1:  #   [采矿] [工程] [农耕] [战斗] [垂钓] [畜牧] [魔艺]  #
y=2:  #   [物1]  [物2]  [物3]  [物4]  [物5]  [物6]  [物7]  #
y=3:  #   [物8]  [物9] [物10] [物11] [物12] [物13] [物14]  #
y=4:  #  [物15] [物16] [物17] [物18] [物19] [物20] [物21]  #
y=5:  ◀     #     #     ◁     ●     ▷     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(1,1)..(7,1)` | 7 系图标（当前选中系附魔高亮） | 7 系快速切换标签 | **左**：切换 `st.tab = skill`、`st.pageIdx = 0`，刷新动态标题与列表 |
| `(1..7, 2..4)` | 对应收藏物品真实图标（若属当前/下阶晋升所需材料且保护开启，名称后缀带 `§6🔒`） | `<物品名> · <T1–T5 阶>` | **左**：交 **1 份**（免确认；若余额 ≤ 晋升预留数则阻拦保护）；<br>**Shift+左**：交 **该品全部富余**（已扣预留；≥64 个或贵重品走双态确认）；<br>**右**：切换本品「开启/解除晋升留料保护」（仅会话内有效，防止想强交时被卡死） |

**核心格 Lore 范本**（受保护晋升料示例）：
```text
§a当前：Ⅱ 阶（140 / 320）§a▮▮▮▮§8▯▯▯▯▯▯
§7背包持有：28 份  §6🔒 晋升预留：12 份
§7本次可交富余：16 份（满 Ⅲ 阶赠 +80 XP）
§e左键：交 1 份  §7|  §eShift+左：交全部富余
§7右键：临时解除本品预留锁
```
- **彻底告别 4 层状态机**：原 `col_allocate` → `col_amount` → `col_confirm` 3 层全部废除，全部收敛为本页单格直交！

---

### 页面 #9：`museum` — 薪火典藏与图志
- **动态标题**：`§6薪火典藏与图志`｜**层级**：2｜**入口**：`main (3,1)` / 博物院主·温书
- **分页**：**支持无限分页**（内区 `y=2..4` 每页 21 格）｜**核心数据源**：`LDMuseum`, `XHFieldAtlas`, `XHAtlasPublication`, `XHHuntingStudy`

```text
y=0:  #     #     #     #    [典藏]  #     #     #     #
y=1:  #   [料理] [鱼类] [法术] [遗物] [生物] [图志] [一键★] #
y=2:  #   [项1]  [项2]  [项3]  [项4]  [项5]  [项6]  [项7]  #
y=3:  #   [项8]  [项9] [项10] [项11] [项12] [项13] [项14]  #
y=4:  #  [项15] [项16] [项17] [项18] [项19] [项20] [项21]  #
y=5:  ◀     #     #     ◁     ●     ▷     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(4,0)[4]` | `minecraft:bookshelf` | `典藏总览与收藏袋加成` | 显示总登记 `X / 288`、典藏收藏袋 5 档（5/10/20/35/50）生效属性；**左**：在「仅看未登记」与「查看全部」筛选间切换！ |
| `(1,1)..(5,1)` | `farmersdelight:chicken_sandwich`, `minecraft:cod`, `irons_spellbooks:common_ink`, `minecraft:amethyst_shard`, `minecraft:bone` | `料理(60)` / `鱼类(80)` / `法术(32)` / `遗物(76)` / `生物(40)` | **左**：切换 `st.tab` 与 `st.pageIdx = 0`，当前页签附魔高亮 |
| `(6,1)[15]` | `minecraft:filled_map` | `遗迹图志与怪物图鉴` | **左**：切换 `st.tab = 'atlas'`，在 `y=2..4` 展示实地遗迹调查记录（原 `field_atlas`）与已记录的怪物掉落剖析（`liandong_bestiary.json`），支持点击编纂图册（原 `field_atlas_publication`） |
| `(7,1)[16]` | 背包有可登新物时附魔 `minecraft:glow_item_frame`，否则 `minecraft:item_frame` | `一键登记背包全部藏品` | **左**：调用 `LDMuseum.register(p)`（只扫描并登记记录，**不消耗原物品**！免二次确认），成功播 `entity.experience_orb.pickup` 并刷新计数 |
| `(1..7, 2..4)` | 对应典藏物品图标（已登记绿勾，未登记灰名） | `<藏品名>` | 只读展示获取提示与是否已登记；在 `atlas` 页签下点击遗迹条可标记/取消回访坐标 |

**核心格 Lore 范本**（`(7,1)` 一键登记背包全部藏品）：
```text
§a检测到背包有 4 件未登记新藏品！
§7登记只录入名册，绝不消耗原物品
§7累计典藏可解锁收藏袋生命与护甲加成
§e左键：一键登记全部未登藏品
```

---

### 页面 #10：`hearth` — 心火炉
- **动态标题**：`§6心火炉`｜**层级**：2｜**入口**：`main (4,1)` / 右键实体方块 `kubejs:hearth`
- **分页**：无｜**核心数据源**：`LDHearth`, `XHCombat`, `LDLevel`

```text
y=0:  #     #     #     #    [心火]  #     #     #     #
y=1:  #     .     .     .   [火种]   .     .     .     #
y=2:  #     .    [战]  [魔]  [工]  [农]  [探]   .     #
y=3:  #     .   [战碑][魔碑][工碑][农碑][探碑]   .     #
y=4:  #     .     .     .   [说明]   .     .     .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(4,1)[13]` | `kubejs:tinder` | `行囊火种：<N> 枚` | 只读：显示开炉条件（六阶·御能 / 薪火等级达标）、当前有效等级上限与火种炼制指引 |
| `(2,2)..(6,2)` | `iron_sword`(战), `ars_nouveau:source_gem`(魔), `create:brass_casing`(工), `wheat`(农), `compass`(探) | `战/魔/工/农/探 · 心火 Lv.<n>` | **左**：调用 `LDHearth.invest(p, key)` 投入 1 级火种（免确认，成功立即播放 `XHFx.play(p, 'hearth')` 火焰音效与粒子并刷新！） |
| `(2,3)..(6,3)` | `minecraft:soul_lantern`（节点全满则附魔） | `<分支名> · 节点里程碑` | 只读：依次列出该分支 Lv.5 / Lv.10 / Lv.20 固定节点属性（绿=已生效，灰=待解锁） |
| `(4,4)[40]` | `kubejs:hearth` | `心火温养说明` | 只读：五分支独立叠加，永久生效不随死亡清零；超本阶上限的投入会在晋升后自动恢复 |

**核心格 Lore 范本**（`(2,2)` 战·心火）：
```text
§a当前：Lv.8 §7（本阶有效 Lv.8）
§f已生效：攻击伤害 +7.4% · 护甲 +2
§7下一级：攻击伤害 +8.1%（需 12 枚火种）
§7Lv.10 节点解锁：生命上限 +2
§e左键：投入 12 枚火种温养心火
```

---

### 页面 #11：`hunting` — 荒原猎场
- **动态标题**：`§6荒原猎场 · 一至七区`｜**层级**：2｜**入口**：`main (1,2)` / `travel (4,3)` / 南岛「荒原猎场总门」
- **分页**：无｜**核心数据源**：`LDServices`, `XHHunting`, `XHTrial`, `LDShop`

```text
y=0:  #     #     #     #    [猎场]  #     #     #     #
y=1:  #    [一区]  .   [二区]  .   [三区]  .   [四区]  #
y=2:  #     .    [五区]  .   [六区]  .   [七区]  .     #
y=3:  #     .     .     .     .     .     .     .     #
y=4:  #     .    [整备]  .   [续传]  .   [图鉴]  .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名（严格对齐 `23c §3.1`） | 精确点击动作 |
|---|---|---|---|
| `(1,1)[10]` | `minecraft:iron_sword` | `一区 · 古原前哨` | 准入一阶·安身；**首次免费（0 铜，单击直传！）**，之后 40 铜（享等级折扣，折后 <100 铜免确认或按用户阈值双态确认）→ 联算钱包+背包扣费并直传中心营地 `(-800, 0)` |
| `(3,1)[12]` | `minecraft:shield` | `二区 · 迷雾幽林` | 准入二阶·开拓；基础 65 铜（折后）→ 传送至 `(800, 0)` |
| `(5,1)[14]` | `minecraft:blaze_powder` | `三区 · 赤岩裂谷` | 准入三阶·精工；基础 95 铜 → 传送至 `(0, -1800)` |
| `(7,1)[16]` | `minecraft:ender_pearl` | `四区 · 瘴泽遗城` | 准入四阶·启灵；基础 130 铜（**双态确认**）→ 传送至 `(0, 1800)` |
| `(2,2)[20]` | `minecraft:snowball` | `五区 · 双线霜瘴原` | 准入五阶·远征；基础 170 铜（**双态确认**）→ 传送至 `(2400, 0)` |
| `(4,2)[22]` | `minecraft:netherite_axe` | `六区 · 重甲荒原` | 准入六阶·御能；基础 220 铜（**双态确认**）→ 传送至 `(-2400, 0)` |
| `(6,2)[24]` | `minecraft:netherite_sword` | `七区 · 烬界禁地` | 准入八阶·化境；基础 300 铜（**双态确认**）→ 传送至 `(0, -3400)` |
| `(2,4)[38]` | `cold_sweat:filled_waterskin` | `远征战前提醒` | 只读：三区炎热需冷饮、四区强毒备解毒茶、五区北线极寒备热汤；营地内均配免费回主城石碑 |
| `(4,4)[40]` | 仅当 `LDServices.receipt(p)` 存在未完行程时显示 `minecraft:ender_pearl`（否则空） | `继续未完行程 / 退回票款` | **左**：续传本次已付款行程（免二次扣费）；**右**：尚未出发时全额退回钱包 |
| `(6,4)[42]` | `minecraft:enchanted_book` | `翻阅猎场生态图鉴` | **左**：直开《薪火录》第六章猎场生态篇 |

**核心格 Lore 范本**（`(1,1)` 一区·古原前哨，新人首次）：
```text
§a准入：一阶·安身  §7|  神化档位：初境
§7出没：僵尸、尸壳、蜘蛛 · 掉淬火石 I
§a★ 新手首进免费！§7（常价 40 铜）
§e试炼进度：古原击退 0 / 5
§e左键：免费出发前往古原前哨
```

---

### 页面 #12：`dungeon` — 秘境试炼
- **动态标题**：`§6秘境试炼`｜**层级**：2｜**入口**：`main (2,2)` / `/trial_run` / `/dungeon_study`
- **分页**：无｜**核心数据源**：`XHTrialDungeon`, `XHDungeonStudy`

```text
y=0:  #     #     #     #    [秘境]  #     #     #     #
y=1:  #     .     .     .   [状态]   .     .     .     #
y=2:  #     .   [常规]  .   [凶兆]  .   [续/撤]  .     #
y=3:  #     .   [娜迦]  .   [巫妖]  .   [高塔]   .     #
y=4:  #     .     .     .   [纪录]   .     .     .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(4,1)[13]` | `minecraft:trial_key` | `当前秘境场次状态` | 只读：若无在途场次显「随时可开启试炼」；若进行中显模式、已耗时 **`X 分 Y 秒`**、当前波次与倒地次数 |
| `(2,2)[20]` | `minecraft:trial_key` | `开启常规秘境试炼` | **左**：调用 `XHTrialDungeon.start(p, false)` 并关闭菜单（开启后播号角声） |
| `(4,2)[22]` | `minecraft:ominous_trial_key` | `开启凶兆秘境试炼` | **左**：调用 `XHTrialDungeon.start(p, true)`（高收益、更高评价权重与高阶淬火石掉落） |
| `(6,2)[24]` | `minecraft:ender_pearl` / `minecraft:red_dye` | `加入队友 / 续接 / 撤离` | 动态按状态渲染：队友有在途场次→**左**加入；本人中断→**左**续接；正在试炼中→**右（双态确认）**安全撤离 |
| `(2,3)/(4,3)/(6,3)` | `twilightforest:naga_scale`, `minecraft:skeleton_skull`, `minecraft:chiseled_stone_bricks` | `暮色遗迹：娜迦庭院` / `巫妖塔` / `黑暗高塔` | 只读：显示自动探访计数 `X / 20`（说明「踏入遗迹核心自动记录，+120 地牢探索经验，无需输入命令」） |
| `(4,4)[40]` | `minecraft:gold_ingot` | `个人最佳试炼纪录` | 只读：常规/凶兆最高评级（S/A/B）、最短用时 **`X 分 Y 秒`**、历史累计通关次数 |

**核心格 Lore 范本**（`(4,2)` 开启凶兆秘境试炼）：
```text
§6高阶挑战 · 更高评分权重与丰厚战利品
§7个人最佳：§6S 级（95 分）§7｜7 分 01 秒
§7支持单人冲榜或邀请队友中途并肩加入
§e左键：立即开启凶兆秘境试炼
```

---

### 页面 #13：`gates` — 讨伐门与纪元挑战
- **动态标题**：`§6讨伐门与纪元挑战`｜**层级**：2｜**入口**：`main (3,2)` / 征讨都尉·萧烈
- **分页**：**支持分页**（内区 `y=2..4` 每页 21 格）｜**核心数据源**：`cfg.gates`, `LDEpoch`, `LDLevel`

```text
y=0:  #     #     #     #    [讨伐]  #     #     #     #
y=1:  #   [初阶] [深层] [首领] [纪元★]  .   [印记] [玩法]  #
y=2:  #   [门1]  [门2]  [门3]  [门4]  [门5]  [门6]  [门7]  #
y=3:  #   [门8]  [门9] [门10] [门11] [门12] [门13] [门14]  #
y=4:  #  [门15] [门16] [门17] [门18] [门19]   .     .     #
y=5:  ◀     #     #     ◁     ●     ▷     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(1,1)..(4,1)` | `kubejs:mark_bone`, `minecraft:ender_eye`, `minecraft:wither_skeleton_skull`, `kubejs:epoch_relic_1` | 页签：`初阶门(6)` / `深层与远征(7)` / `首领召唤门(6)` / `初纪与无尽纪元` | **左**：切换分类筛选 `st.tab`（默认展示当前阶位最适合的分类；当前页签附魔高亮） |
| `(6,1)[15]` | `kubejs:token_bone` | `印记与讨伐令用途` | 只读：骸骨/腐朽/虚空印记 6 枚合初阶门；通关讨伐令 4 枚换镶孔符石/遗物经验瓶/陈旧布匹 |
| `(7,1)[16]` | `minecraft:paper` | `如何开启讨伐门` | 只读：合成门珍珠后，在开阔平坦空地右键地面即可开启波次讨伐 |
| `(1..7, 2..4)` | 对应门珍珠/代表图标 | `<讨伐门名>` | 只读显示建议阶位、通关次数、**背包实时钥匙缺料清单**（绿=齐/红=缺）；在 `纪元` 页签下集中呈现「初纪·终极门（4 线核心料实时缺口）」+「普通/英雄/神话三档无尽纪元 Boss Rush」卡片（对齐 `23d §4.10`） |

**核心格 Lore 范本**（`纪元` 页签 · 初纪·终极门）：
```text
§6十阶终局试炼 · 三王连战（已通关 0 次）
§a✓ 精密构件 2/2   §a✓ 奥术锭 2/2
§a✓ 牛排配土豆 2/2 §c✗ 焰魔锭 0/1（缺 1）
§7通关掉落「初纪遗物·烬心」与顶级重锻材
§7凑齐四料即可合成终极门珍珠于空地开启
```

---

### 页面 #14：`bosses` — 首领悬赏录
- **动态标题**：`§6首领悬赏录`｜**层级**：2｜**入口**：`main (4,2)` / `main (7,2)` / 征讨都尉·萧烈
- **分页**：**支持分页**（27 只首领，内区 `y=2..4` 每页 21 格，共 2 页：21 + 6）｜**核心数据源**：`cfg.bosses`, `LDShop.bounties`, `LDLevel`

```text
y=0:  #     #     #     #    [首领]  #     #     #     #
y=1:  #     .   [悬赏1]  .   [悬赏2]  .   [悬赏3]  .     #
y=2:  #   [王1]  [王2]  [王3]  [王4]  [王5]  [王6]  [王7]  #
y=3:  #   [王8]  [王9] [王10] [王11] [王12] [王13] [王14]  #
y=4:  #  [王15] [王16] [王17] [王18] [王19] [王20] [王21]  #
y=5:  ◀     #     #     ◁     ●     ▷     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(4,0)[4]` | `minecraft:wither_skeleton_skull` | `首领悬赏录（已首杀 X / 27）` | 只读：总首杀数与已获首杀经验统计 |
| `(2,1)/(4,1)/(6,1)` | 未完成 `minecraft:bell` / 可领奖附魔 `minecraft:gold_ingot` / 已领 `minecraft:lime_dye` | `本周悬赏 #<1-3>：<首领名>` | 清晰列出所在维度/寻找线索、本周赏金（铜币+经验）；击败后变成附魔金锭，**左**：一键领取本周悬赏并播放号角音！ |
| `(1..7, 2..4)` | 已首杀带附魔流光、未首杀常规图标（27 只按建议等级升序排列） | `<首领中文名>` | 只读：显示建议薪火等级、所属维度、个人击杀次数、首杀经验奖励与核心稀有掉落用途（如深渊蛋→通量电网、风暴精华→无线终端） |

**核心格 Lore 范本**（`(2,1)` 本周可领悬赏）：
```text
§a✓ 本周已击退：暮色娜迦！
§7所在：暮色森林 · 娜迦庭院
§6悬赏奖励：1 金 50 铜 + 薪火经验 +120
§e左键：立即领取本周悬赏！
```

---

### 页面 #15：`orders` — 每日委托与赏金
- **动态标题**：`§6每日委托与赏金`｜**层级**：2｜**入口**：`main (1,3)` / 悬赏管事·秦歌
- **分页**：无（单页最多容纳 14 个委托格）｜**核心数据源**：`LDShop.todayOrders`, `LDShop.quota`, `LDShop.weeklyView`, `LDShop.projectView`

```text
y=0:  #     #     #     #    [委托]  #     #     #     #
y=1:  #     .   [额度]   .   [周赏]   .   [专精]   .     #
y=2:  #   [单1]  [单2]  [单3]  [单4]  [单5]  [单6]  [单7]  #
y=3:  #   [单8]  [单9] [单10] [单11] [单12] [单13] [单14]  #
y=4:  #     .     .     .   [刷新]   .     .     .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(2,1)[11]` | `minecraft:paper` | `今日委托额度` | 只读：实时读取 `LDShop.quota(p)` 显示 `已交 X / Y 单` 与 `已赚 A / B 铜`（4/5/6/7/8 单平滑阶梯），标明每日 00:00（北京时间）刷新 |
| `(4,1)[13]` | 可领奖时附魔 `minecraft:chest`，否则 `minecraft:bundle` | `本周活跃补回赏金` | 读取 `LDShop.weeklyView(p)`；满额可领时 **左**：一键领取周赏铜钱直入钱包 |
| `(6,1)[15]` | `minecraft:nether_star` | `长期专精筹备` | 整合原 `legacy_project`：展示个人已完成的长期项目计数与当前进行中专精目标；**左**：提交进行中项目或切换四类专精之一 |
| `(1..7, 2..3)` | 委托所需物品真实图标（已交变绿勾 `lime_dye`） | `<委托名> · 报酬 <formatCoins>` | **左**：交货 1 单（免确认），调用 `LDShop.transact(server, p, 'order', key)`，铜币自动入钱包、同步加对应正确技能经验（`arcana→sorcery`, `bulk_stew→cuisine`）并播放硬币清响！ |
| `(4,4)[40]` | `minecraft:clock` | `委托说明` | 只读：按自身阶位与等级每日刷新，交货时自动保留附魔/改名贵重物品不误收 |

**核心格 Lore 范本**（委托单示例）：
```text
§a需要：小麦 × 32  §7（背包已有 48）
§6报酬：28 铜 + 农耕经验 +45
§7进度：今日剩余 3 / 5 单
§e左键：立即交货领赏（自动入钱包）
```

---

### 页面 #16：`shop` — 薪火百货 · 购入 / 出售（彻底根治第 30 件下界石英溢出！）
- **动态标题**：`§6薪火百货 · 购入` / `§6薪火百货 · 出售`（随页签动态刷新！）｜**层级**：2｜**入口**：`main (2,3)` / 百货掌柜·钱满仓
- **分页**：**严格每页 21 格分页（`y=2..4`）**，22 件购入分 2 页（21+1），30 件出售分 2 页（21+9），彻底根治原第 30 件落入 `(4,5)` 被覆写！｜**核心数据源**：`LDShop.cfg.system`, `LDShop.price`, `LDShop.featured`

```text
y=0:  #     #     #     #    [百货]  #     #     #     #
y=1:  #     .   [购入] [出售]  .   [特惠] [绿宝]  .     #
y=2:  #   [货1]  [货2]  [货3]  [货4]  [货5]  [货6]  [货7]  #
y=3:  #   [货8]  [货9] [货10] [货11] [货12] [货13] [货14]  #
y=4:  #  [货15] [货16] [货17] [货18] [货19] [货20] [货21]  #
y=5:  ◀     #     #     ◁     ●     ▷     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(2,1)[11]` | `minecraft:emerald`（选中时附魔） | `购入基础物资` | **左**：切换 `st.tab = 'buy'`、`st.pageIdx = 0`，动态标题刷为 `薪火百货 · 购入` |
| `(3,1)[12]` | `lightmanscurrency:coin_copper`（选中时附魔） | `出售富余杂物` | **左**：切换 `st.tab = 'sell'`、`st.pageIdx = 0`，动态标题刷为 `薪火百货 · 出售` |
| `(5,1)[14]` | `minecraft:sunflower` | `今日收购特惠` | 只读：展示今日高价收购/特惠品类（`featuredLine()`） |
| `(6,1)[15]` | `minecraft:emerald_block` | `铜钱 ↔ 绿宝石兑换` | 对齐 `23d §4.9`：左键用合理汇率买 1 颗绿宝石 / 右键将 1 颗绿宝石换铜钱（≥100 铜走双态确认） |
| `(1..7, 2..4)` | 商品真实物品图标（显示 `count` 数量） | `<商品名> ×<数量>` | **购入页签**：**左**买 1 份 / **Shift+左**买 4 份（总价 ≥ 确认阈值走双态确认；联算钱包+背包扣款，找零自动回钱包）；<br>**出售页签**：**左**卖 1 份 / **Shift+左**卖背包全部整份（实时显示当前阶梯回收价，入账直入钱包！） |

**核心格 Lore 范本**（出售页签第 2 页第 9 格 `下界石英`）：
```text
§a单份：下界石英 × 16  →  §64 铜
§7背包可售：48 个（共 3 份，预计得 12 铜）
§7大量同品连续出售时收购价会温和回落
§e左键：卖 1 份  §7|  §eShift+左：卖全部 3 份
```

---

### 页面 #17：`workshop` — 共享工坊与助手
- **动态标题**：`§6共享工坊与助手`｜**层级**：2｜**入口**：`main (4,3)` / 潜行+空手右键已登记机器 / `/ld-workshop open`
- **分页**：**支持分页**（`y=2..4` 每页 21 格列出本人已登记全部机器；进入交接态时切换为在线队友列表）｜**核心数据源**：`XHWorkshop`, `FTBTeams`

```text
y=0:  #     #     #     #    [工坊]  #     #     #     #
y=1:  #     .   [当前机]  .  [共享开关]  .  [交接队员]  .  #
y=2:  #   [机1]  [机2]  [机3]  [机4]  [机5]  [机6]  [机7]  #
y=3:  #   [机8]  [机9] [机10] [机11] [机12] [机13] [机14]  #
y=4:  #  [机15] [机16] [机17] [机18] [机19] [机20] [助手]  #
y=5:  ◀     #     #     ◁     ●     ▷     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(2,1)[11]` | 当前选中机器图标（未选中则 `minecraft:paper`） | `当前聚焦：<机器中文名>` | 只读：**彻底删除 36 位 UUID 与 `ONLINE_PROFILE` 枚举英文！** 仅显示机器中文名、维度与坐标、管理者昵称、你当前身份（管理者/共享队员）与队伍共享状态 |
| `(4,1)[13]` | 开启=`minecraft:lime_dye` / 未登或关闭=`minecraft:gray_dye` | `登记机器 / 开关队伍共享` | **左**：未登记时一键登记为本人管理；已登记时一键开启/关闭「与本队成员共享使用」 |
| `(6,1)[15]` | `minecraft:name_tag` | `将本机交接给队友` | **左**：原地切换 `st.tab = 'handoff'`，下方 `y=2..4` 列出当前队伍在线成员头颅，点击某位队友头像经**双态确认**即完成交接（消化原 `workshop_handoff` 页！） |
| `(1..7, 2..4)` | 已登记各机器图标（当前聚焦带附魔） | `<机器名> · (<x>,<y>,<z>)` | **左**：选中该机器为顶部聚焦目标，可远程一键切共享或交接，告别来回跑路敲命令！ |
| `(7,4)[43]` | `minecraft:chest` | `工坊助手快捷贴士` | 只读：潜行空手右键空箱工坊助手可一键打包搬迁，界面支持 Shift 快捷存取（对齐 `23e §4.2`） |

**核心格 Lore 范本**（`(2,1)` 当前聚焦机器，彻底无 UUID/英文枚举）：
```text
§a已登记 · 管理者：星河（你的身份：管理者）
§7位置：生存世界 · (128, 65, -42)
§f队伍共享：§a已开启（队友可共用本机）
§7潜行空手右键任意机器可随时切到此页
```

---

### 页面 #18：`coop` — 同盟大工程
- **动态标题**：`§6同盟大工程 · 林间共建`｜**层级**：2｜**入口**：`main (5,3)` / 西北岛工坊总管·鲁衡
- **分页**：无｜**核心数据源**：`XHPlanning`, `XHCooperative`, `LDShop`

```text
y=0:  #     #     #     #    [共建]  #     #     #     #
y=1:  #     .   [总览]   .   [光环]   .   [筹备]   .     #
y=2:  #     .   [料1]  [料2]  [料3]  [料4]  [料5]   .     #
y=3:  #     .   [清1]  [清2]  [清3]  [清4]   .     .     #
y=4:  #     .     .     .   [旧托管]   .     .     .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(2,1)[11]` | `minecraft:beacon` | `西北岛三期共建总览` | 只读：显示全服当前共建期数（一期灯塔 / 二期商路 / 三期秘阁）总完成度与个人累计贡献 |
| `(4,1)[13]` | `minecraft:lantern` | `共建常驻奖励与光环` | 只读：已点亮的西北岛灯饰、「林间秘宝工坊」解锁货品清单与全服小幅幸运加成 |
| `(6,1)[15]` | `minecraft:writable_book` | `团队自愿筹备清单` | 整合原 `cooperative_templates`：点击切换查看当前队伍自愿协作清单（如「基础炼钢角」「魔源园」，已彻底清洗原免责腔） |
| `(2,2)..(6,2)` | 本期全服大工程所需材料图标 | `捐献：<材料名>` | 显示全服 `已捐 / 需总` 与背包持有；**左**：捐 1 份（免确认）；**Shift+左**：**双态确认**捐背包全部富余，得贡献积分与微额薪火 XP |
| `(2,3)..(5,3)` | 当前团队筹备清单各项任务物品 | `清单：<事项名>` | **左**：勾选/标记自己已备妥该项（给 3–5 人好友分工看进度） |
| `(4,4)[40]` | **仅当 `XHCooperative.legacyList(p).length > 0` 时显示 `minecraft:chest`，否则完全隐藏留空！** | `历史旧托管资产领回` | **左**：一次性安全领回旧版本托管剩余物品或余额（无旧资产玩家永不见此格，零视觉干扰） |

**核心格 Lore 范本**（`(2,2)` 大工程捐料格）：
```text
§a全服进度：320 / 500  §a▮▮▮▮▮▮§8▯▯▯▯
§7你的累计贡献：48 份（背包持有 24）
§7建成后西北岛亮起常驻灯饰并开珍品货架
§e左键：捐 1 份  §7|  §eShift+左：捐全部富余
```

---

### 页面 #19：`travel` — 行旅星图
- **动态标题**：`§6行旅星图`｜**层级**：2｜**入口**：`main (7,3)`
- **分页**：无｜**核心数据源**：`LDHub`, `LDServices`, `LDLevel`, `WaystonesAPI`, `FTBEPlayerData`

```text
y=0:  #     #     #     #    [星图]  #     #     #     #
y=1:  #   [回城] [返野] [尸点] [我家] [铺子] [远行]  .     #
y=2:  #     .     .     .     .     .     .     .     #
y=3:  #     .   [资源★]  .   [猎场★]  .   [石碑★]  .     #
y=4:  #     .   [摆渡]   .     .     .   [行囊]   .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(1,1)[10]` | `minecraft:bell` | `回薪火主城（免费）` | **左**：免费立即传回主城中央广场 `(2,100,3)`（自动记忆原野外坐标供返野；免确认，播柔风音） |
| `(2,1)[11]` | `minecraft:oak_sapling` | `返回生存野外（免费）` | **左**：免费返回离城前位置（无记录则返回睡床或主世界驿站废墟；免确认） |
| `(3,1)[12]` | 有未用免费回尸点=`minecraft:recovery_compass`（附魔）；无=`minecraft:compass`（灰） | `返回最近遗体处（免费 1 次）` | 读取 `p.persistentData` 的 `ld_last_death`（对齐 `23e §4.3` 无床死亡仍保留！）；有效时显坐标，**左**：免费安全送回遗体附近并附短暂保护 |
| `(4,1)[13]` | `minecraft:white_bed` | `我的家（X / Y）` | **左**：跳 `#20 homes`；**右**：直接免费回主家 `home` |
| `(5,1)[14]` | `minecraft:oak_door` | `我的主城商铺（免费）` | 已领铺时 **左**：免费直传自己铺内；未领铺只读指引去中央广场找商铺主事·沈墨 |
| `(6,1)[15]` | `minecraft:spyglass` | `生存主世界随机远行（免费）` | **左**：仅在生存主世界可执行 `runOwn(p, 'rtp')`（猎场/资源界/异界礼貌拦截并说明原因） |
| `(2,3)[29]` | `minecraft:diamond_pickaxe` | `前往资源世界` | 显示折后票价（基础 60 铜，随等级低至 65 折）与「多群系矿产丰富 · 每 4 周重置」；**左**：按确认阈值（默认 <100 铜直传，严格模式双态确认）联算钱包+背包扣费直传 |
| `(4,3)[31]` | `minecraft:iron_sword` | `前往荒原猎场（一至七区）` | **左**：跳 `#11 hunting` |
| `(6,3)[33]` | `waystones:waystone` | `传送石碑名录（已点亮 N 座）` | **左**：跳 `#21 waystones`（支持无限分页，不再截断 21 座！） |
| `(2,4)[38]` | 仅当玩家身处主城 `liandong:hub` 时显示 `minecraft:feather`，否则留空 | `主城云舟摆渡` | **左**：跳 `#25 hub_warp` 畅游主城 14 岛 |
| `(6,4)[42]` | `lightmanscurrency:wallet_iron` | `行旅与费用说明` | 只读：民生传送永久免费；远征扣费优先从钱包自动结算；猎场与资源界禁设家与放石碑 |

**核心格 Lore 范本**（`(3,1)` 免费回尸点，刚死亡有记录）：
```text
§a已记下最近一次倒下位置（免费 1 次）
§7坐标：生存世界 (412, 68, -195)
§7落地附短暂无伤缓冲，放心拾回行囊
§e左键：立即免费回返遗体附近
```

---

### 页面 #20：`homes` — 我的家与远行点
- **动态标题**：`§6我的家与远行点`｜**层级**：3｜**入口**：`main (3,4)` / `travel (4,1)`
- **分页**：无（最多支持 7 个家槽，当前十阶上限 1–5 个）｜**核心数据源**：`FTBEPlayerData`, `LDLevel.homeLimit`

```text
y=0:  #     #     #     #    [我家]  #     #     #     #
y=1:  #     .     .     .   [当前位]  .     .     .     #
y=2:  #    [家1]  [家2]  [家3]  [家4]  [家5]  [家6]  [家7]  #
y=3:  #     .     .     .     .     .     .     .     #
y=4:  #     .     .     .   [解锁]   .     .     .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(4,1)[13]` | `minecraft:compass` | `你当前所在位置` | 只读：显示当前维度中文名、坐标与是否允许在此设家（主世界/下界/暮色/幽暗/末地允许；主城/猎场/资源界禁设） |
| `(1,2)..(7,2)` | 已设=`minecraft:white_bed`；空槽=`minecraft:light_gray_bed`；未解锁槽=`minecraft:gray_stained_glass_pane` | `主家 (home)` / `远行点 #2..#N` | **已设槽位**：**左**免费立即回家（免确认）；**右**触发**双态确认** `confirmGate('overwrite_home_' + i)` 用当前位置覆盖此家；**Shift+右**触发**双态确认** `confirmGate('del_home_' + i)` 删除此家。<br>**空槽位**：**左**直接将当前脚下设为该家（无需再跳 2 层确认页！若在禁设维度直接红字礼貌拦截）。 |
| `(4,4)[40]` | `minecraft:nether_star` | `家数量与晋升扩容` | 只读：显示当前 `已用 / 上限` 与下一阶可新增的家数 |

**核心格 Lore 范本**（`(1,2)` 已设主家槽位）：
```text
§a已设定 · 生存世界 (210, 71, -88)
§7民生传送永久免费，随时一键归家
§e左键：免费传送回家
§7右键：覆盖位置  |  Shift+右：删除此家
```

---

### 页面 #21：`waystones` — 传送石碑名录（破除 21 座截断！）
- **动态标题**：`§6传送石碑名录`｜**层级**：3｜**入口**：`travel (6,3)` / `main (7,3)` 右键
- **分页**：**支持无限分页**（`y=2..4` 每页 21 格，底栏 `(3,5)(5,5)` 翻页）｜**核心数据源**：`WaystonesAPI`

```text
y=0:  #     #     #     #    [石碑]  #     #     #     #
y=1:  #   [全部] [主界] [下界] [暮色] [幽暗] [末地]  .     #
y=2:  #   [碑1]  [碑2]  [碑3]  [碑4]  [碑5]  [碑6]  [碑7]  #
y=3:  #   [碑8]  [碑9] [碑10] [碑11] [碑12] [碑13] [碑14]  #
y=4:  #  [碑15] [碑16] [碑17] [碑18] [碑19] [碑20] [碑21]  #
y=5:  ◀     #     #     ◁     ●     ▷     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(1,1)..(6,1)` | `waystones:waystone`, `grass_block`, `netherrack`, `oak_leaves`, `deepslate`, `end_stone` | 维度筛选：`全部` / `生存世界` / `下界` / `暮色森林` / `幽暗花园` / `末地` | **左**：切换 `st.tab = dimFilter`、`st.pageIdx = 0`（当前筛选附魔高亮） |
| `(1..7, 2..4)` | `waystones:waystone`（同维亮名、跨维标金价） | `<石碑名>` | 同维度：**左**免费（或原生微额经验）直接传送；跨维度：显示跨维消耗（按 `23d §4.3` 规则，若走铜币费 ≥ 阈值则**双态确认**后通过 `WaystonesAPI.tryTeleport` 传送）。若未点亮任何石碑，在 `(4,3)` 显示温和指引卡。 |

**核心格 Lore 范本**（跨维石碑示例）：
```text
§b维度：暮色森林 · (-320, 42, 615)
§6跨维传送费用：30 铜（钱包自动结算）
§7同维度石碑之间传送永久免费
§e左键：经确认后前往此座石碑
```

---

### 页面 #22：`quench` — 淬火炉台（终结 40 次蹲右键地狱！）
- **动态标题**：`§6淬火炉台 · 锻造强化`｜**层级**：2｜**入口**：潜行右键任意实体锻造台 / 主城西远岛「锻炉老匠·铁山」/ `main (6,2)` / `profile` 点穿戴装备
- **分页**：无｜**核心数据源**：`LDQuench`, `CombatRules.quenchLimit`, `LDShop`

```text
y=0:  #     #     #     #    [炉台]  #     #     #     #
y=1:  #     .     .     .   [上限]   .     .     .     #
y=2:  #     .   [装备★]  .  [推演★]  .   [淬石★]  .     #
y=3:  #     .     .   [赤焰攻]  .  [星芒魔]  .     .     #
y=4:  #     .   [护肝]   .  [锻打★]  .   [图鉴]   .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(4,1)[13]` | `minecraft:anvil` | `当前阶位淬火上限：+<limit>` | 只读：显示当前阶位可淬最高等级、下一阶开放上限与铁律「失败永不掉级、永不损耐久」 |
| `(2,2)[20]` | 当前选中待强化装备实体拷贝（无可选装备则 `minecraft:barrier`） | `待淬装备：<实际装备名>` | 默认载入玩家主手装备（若主手不可淬，自动搜快捷栏与背包第 1 件可淬武器/护甲）；**左**：切换到背包下一件可淬装备；**右**：切回上一件可淬装备！（零手忙脚乱换主手！） |
| `(4,2)[22]` | 可锻=`minecraft:blaze_powder` / 满级=`minecraft:nether_star` / 缺料=`minecraft:paper` | `淬火推演：+<n> → +<n+1>` | 只读：精炼显示专精（赤焰攻/苍铁防/星芒魔）、属性提升前后对比（如 `伤害 +12% → +16%` 或 `护甲 +1.5/+0.6 → +2.0/+0.8`）、当前成功率（如 `80%`）、可视化保底条 `§e▮▮§8▯▯▯ (2/5，保底必成)`、手续费（`formatCoins`） |
| `(6,2)[24]` | 当前匹配到的淬火石实际物品（缺石则显示所需淬火石图标并标红） | `所用淬石：<淬火石名>` | 自动优先匹配背包/快捷栏中对应的专精淬火石；若背包同时拥有同级「鎏金淬火石（通用）」，**左**：一键在「专精石 ↔ 鎏金通用石」间切换！ |
| `(3,3)[30]` / `(5,3)[32]` | `kubejs:enhancement_attack_1` / `kubejs:enhancement_magic_1` | `定专精：赤焰·攻击` / `定专精：星芒·魔法` | **仅当选中装备为 `+0` 武器（尚未定专精）时显示**！左键选中其一（附魔高亮）；护甲固定为苍铁·防御、已强化 `+1+` 装备自动锁定原专精，此时 `(3,3)(5,3)` 留空避免干扰 |
| `(2,4)[38]` | `minecraft:shield` | `护肝保底说明` | 只读：+1~+3 百分百成功；+4 起每次失败自动积攒保底，达上限下一次必成；失败仅耗本次 1 颗淬石与铜钱 |
| `(4,4)[40]` | 可锻附魔 `minecraft:smithing_table`；预览态/缺料 `minecraft:gray_dye` | `🔨 开始锻打（+<n+1>）` | **仅允许在「潜行右键实体锻造台进入 / 距锻造台 6 格内 / 西远岛锻炉老匠旁」执行锻打**（纯远程主菜单进入时显示「当前为方案预演 · 靠近任意锻造台即可开锻」）。<br>**执行逻辑 (`LDQuench.forgeInGui`)**：点击当场即时读取该装备所在背包真实槽位 + 实时匹配淬石 + 联算钱包/背包扣费 → 校验完毕原子写入装备等级与保底 → 播放 `XHFx.play(p, 'quench_ok' / 'quench_fail')` → **原地刷新炉台，允许畅快连续点击 +1→+2→+3→+4，彻底不再因背包整理或拾物作废！**（达到 +7/+10 首次突破发全服金字祝贺） |
| `(6,4)[42]` | `minecraft:enchanted_book` | `翻阅淬火与神化指南` | **左**：关闭并直开《薪火录》第六章 `quench_guide` 词条 |

**核心格 Lore 范本**（`(4,2)` 推演卡 & `(4,4)` 锻打按钮）：
```text
§6专精：赤焰·攻击  §7|  当前 §e+3 §7→ §a+4
§a属性：攻击伤害 +12% → +16%
§f成功率：§e80%  §7|  保底：§e▮▮§8▯▯▯ §7(2/5)
§6本次消耗：赤焰淬火石 IV ×1 + 8 铜
§7失败不掉级、不损耐久，保底计数自动累积
```
```text
§a条件齐全！随时可挥锤锻打
§7钱包+背包余额：2 金 15 铜（余量充足）
§7可连续点击锻打，无需关闭界面重读背包
§e左键：立即锻打冲击 +4！
```

---

### 页面 #23：`social` — 同伴、领地与排行
- **动态标题**：`§6同伴、领地与排行`｜**层级**：2｜**入口**：`main (5,4)`
- **分页**：**支持分页**（在线同伴 / 排行榜页签下 `y=2..4` 每页 21 格）｜**核心数据源**：`Server.players`, `FTBTeams`, `FTBChunks`, `SereneSeasons`, `ColdSweat`

```text
y=0:  #     #     #     #    [同盟]  #     #     #     #
y=1:  #   [同伴] [队伍] [领地] [排行] [日历]  .   [市场]  #
y=2:  #   [内1]  [内2]  [内3]  [内4]  [内5]  [内6]  [内7]  #
y=3:  #   [内8]  [内9] [内10] [内11] [内12] [内13] [内14]  #
y=4:  #  [内15] [内16] [内17] [内18] [内19] [内20] [内21]  #
y=5:  ◀     #     #     ◁     ●     ▷     #     #     ✕
```

| 页签 `(1..5, 1)` | 图标 ID | `y=2..4` 内区精确排布与点击动作 |
|---|---|---|
| `(1,1)` **在线同伴**（默认） | `player_head(self)` | 列出除自己外所有在线旅人头颅（显示阶位、薪火等级、所在维度）：**左**发起 `/tpa <对方>`；**右**邀请入队 `ftbteams party invite <对方>`；**Shift+左**打开玩家市场与对方交易（彻底替代 `!易物` 36 位 UUID！） |
| `(2,1)` **队伍管理** | `minecraft:white_banner` | 未组队：`(4,3)` 一键建队 `ftbteams party create`；已组队：`y=2` 展示全部队友头颅（标在线/离线与位置），`(4,4)` **离开队伍（强制双态确认！）** |
| `(3,1)` **领地区块** | `minecraft:grass_block` | `(2,3)` 认领脚下区块 `ftbchunks claim`（走 `runOwn`！）；`(4,3)` 当前已认领/上限与保护说明卡；`(6,3)` 取消认领脚下区块 `ftbchunks unclaim`（走 `runOwn`！） |
| `(4,1)` **薪火榜单** | `minecraft:gold_ingot` | `(2,2)/(4,2)/(6,2)` 三枚子切钮：「薪火等级榜」「在线时长榜」「首领与击杀榜」；`y=3..4`（14 格）展示前 14 名旅人头颅与成绩 |
| `(5,1)` **四季与月相日历** | `minecraft:clock` | `(2,3)` 当前季节与天数（春夏秋冬早/中/晚）；`(4,3)` 气候温度与穿衣/茶饮提示；`(6,3)` 今夜月相与效果说明 |
| `(7,1)` 快捷直达 | `lightmanscurrency:terminal` | **左**：`close(p)` + `runOwn(p, 'lcterminal')` 直开玩家市场 |

**核心格 Lore 范本**（在线同伴页签 · 玩家头颅）：
```text
§a三阶 · 精工  §7|  薪火 Lv.36
§7当前所在：生存世界（同队伙伴）
§e左键：请求传送  §7|  §e右键：邀请入队
§eShift+左键：打开玩家市场交易
```

---

### 页面 #24：`settings` — 个人偏好设置
- **动态标题**：`§6个人偏好设置`｜**层级**：2｜**入口**：`main (6,4)`
- **分页**：无｜**核心数据源**：`p.persistentData` 持久化键（重启永久保留）

```text
y=0:  #     #     #     #    [设置]  #     #     #     #
y=1:  #     .     .     .     .     .     .     .     #
y=2:  #     .   [HUD]   .   [音效]  .   [播报]  .     #
y=3:  #     .     .   [确认]  .   [重置]  .     .     #
y=4:  #     .     .     .     .     .     .     .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID（开/关双态） | 显示名 | 持久化键与精确点击动作 |
|---|---|---|---|
| `(2,2)[20]` | 开=`lime_dye` / 关=`gray_dye` | `右侧状态栏 HUD` | 键 `xh_hud_enabled`（默认 `true`）；**左**：切换开关，立即调用 `XHUiBus.syncHud(p, true)` 显示或清空侧边栏 |
| `(4,2)[22]` | 开=`lime_dye` / 关=`gray_dye` | `技能升级与提示音效` | 键 `xh_sfx_skill`（默认 `true`）；**左**：切换开关，关闭后静默挖矿/升级叮咚音 |
| `(6,2)[24]` | 关静音=`lime_dye` / 已静音=`red_dye` | `全服捷报播报` | 键 `xh_mute_broadcast`（默认 `false`）；**左**：开启静音后屏蔽他人淬火 +7/+10 与首杀全服公告 |
| `(3,3)[30]` | 常规=`gold_ingot` / 严格=`shield` | `大额消费二次确认阈值` | 键 `xh_confirm_strict`（默认 `false`=≥100 铜确认，`true`=≥20 铜即确认）；**左**：切换两档阈值 |
| `(5,3)[32]` | `minecraft:paper` | `重置菜单会话缓存` | **左**：仅清空本会话残留确认态与临时界面状态，**绝不改动任何物品/等级/资产** |

**核心格 Lore 范本**（`(2,2)` 右侧状态栏 HUD 开关）：
```text
§a当前状态：已开启
§7在屏幕右侧精简展示阶位、资产与目标
§7仅数值变动时轻刷新，不遮挡视野
§e左键：立即关闭 / 开启右侧状态栏
```

---

### 页面 #25：`hub_warp` — 云舟摆渡（NPC 专用）
- **动态标题**：`§6云舟摆渡 · 薪火十四岛`｜**层级**：NPC（支持 `travel` 在主城内跳转，此时有返回键）｜**入口**：主城各岛「云舟渡客」NPC / 主城内 `travel (2,4)`
- **分页**：底行已开张玩家商铺支持翻页｜**核心数据源**：`LDHub.cfg.warps`, `LDHub.plots`

```text
y=0:  #     #     #     #    [摆渡]  #     #     #     #
y=1:  #   [广场] [东商] [北委] [西典] [擂台]  .   [原野★] #
y=2:  #     .   [南殿★]  .  [西北★]  .  [西远★]  .     #
y=3:  #   [渔港] [农庄] [牧场] [矿崖] [工坊] [灵亭]  .     #
y=4:  #   [铺1]  [铺2]  [铺3]  [铺4]  [铺5]  [铺6]  [铺7]  #
y=5:  ◀     #     #     ◁     ●     ▷     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(1,1)..(5,1)` | `bell`, `emerald`, `writable_book`, `item_frame`, `iron_sword` | **核心五岛**：`中央广场` / `东岛·商铺` / `北岛·委托` / `西岛·典藏` / `北擂台·讨伐` | **左**：免费乘云舟传送，播放柔风音效 `XHFx.play(p, 'warp')` + 2 秒精简岛名 Title（免确认） |
| `(7,1)[16]` | `minecraft:oak_sapling` | `返回生存原野（免费）` | **左**：免费离开主城回到野外，省去切回行旅星图 |
| `(2,2)/(4,2)/(6,2)` | `soul_lantern`, `spruce_sapling`, `smithing_table` | **三座活化秘岛**：`南岛·薪火圣殿与远征港` / `西北岛·林间秘宝工坊` / `西远岛·淬火秘阁` | **左**：免费直飞对应功能秘岛（全面盘活原 3 座空岛！） |
| `(1,3)..(6,3)` | `fishing_rod`, `wheat`, `lead`, `iron_pickaxe`, `create:cogwheel`, `ars_nouveau:source_gem` | **六座行会岛**：`东南·渔港` / `西南·农庄` / `北远·牧场` / `东北远·矿崖` / `东远·工坊` / `东北·灵亭` | **左**：免费直飞各行会岛逛专卖与领每日行会赠礼 |
| `(1,4)..(7,4)` | 已开张商铺房主头颅 `player_head(owner)`（分页，无开张铺则 `(4,4)` 放提示卡） | `<房主名> 的商铺 · <楼名>` | **左**：免费传送至该玩家商铺门口逛店！ |

**核心格 Lore 范本**（`(2,2)` 南岛·薪火圣殿与远征港）：
```text
§6南岛 · 薪火圣殿与远征总港
§7驻岛：圣殿祭司·祝融（文明晋升与史览）
§7地标：资源界之门 · 荒原猎场总门
§e左键：免费乘云舟前往南岛圣殿
```

---

### 页面 #26：`hub_plot` — 主城商铺租赁（NPC 房管沈墨专用）
- **动态标题**：`§6主城商铺租赁 · 甲乙丙十二楼`｜**层级**：NPC｜**入口**：中央广场「商铺主事 · 沈墨」
- **分页**：无｜**核心数据源**：`LDHub.plots`, `LDHub.plotOwner`, `LDLevel`, `LDShop`

```text
y=0:  #     #     #     #    [商铺]  #     #     #     #
y=1:  #   [甲标]  .    [P1]   [P2]   [P3]    .     .     #
y=2:  #   [乙标]  .    [P4]   [P5]   [P7]    .     .     #
y=3:  #   [丙标] [P6]  [P8]   [P9]  [P10]  [P11]  [P12]  #
y=4:  #     .     .     .   [须知]   .     .     .     #
y=5:  ◀     #     #     #     ●     #     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(1,1)/(1,2)/(1,3)` | `gold_block` / `iron_block` / `copper_block` | 分级说明标：`甲级大阁(三阶·5金)` / `乙级中铺(二阶·2金)` / `丙级雅摊(一阶·50铜)` | 只读分级标牌（对齐 `23c §2.3`） |
| **甲级** `(3,1)(4,1)(5,1)` | 空=`dark_oak_door`；己有=`oak_door`（附魔）；他有=`player_head` | `P1 东岛高阁` / `P2 东崖楼` / `P3 东南水榭` | **空铺**：**左**经**双态确认**校验三阶·精工并扣 5 金购置（钱包+背包联算）；<br>**己铺**：**左**免费回铺；**右**经**强制双态确认**退铺（须先清空自放方块，退还 **70% 购置费**）；<br>**他铺**：**左**免费传送去逛店 |
| **乙级** `(3,2)(4,2)(5,2)` | 同上 | `P4 中岛南楼` / `P5 西南阁` / `P7 东北亭楼` | 同上（门槛二阶·开拓，购置费 2 金） |
| **丙级** `(2,3)..(7,3)` | 同上 | `P6 西崖小楼` / `P8–P10 南街一至三号` / `P11–P12 大殿东西厢` | 同上（门槛一阶·安身，购置费 50 铜） |
| `(4,4)[40]` | `minecraft:paper` | `开铺与产权须知` | 只读：老玩家已领旧铺完整保留产权；每人限领 1 栋，楼内可自由摆设莱特曼售货机与装饰，退房退还 70% 费用 |

**核心格 Lore 范本**（`(3,1)` 甲级空铺 P1 东岛高阁）：
```text
§6甲级大阁 · 东岛高处（宽敞 12,673 格）
§7入驻门槛：三阶 · 精工
§6购置费用：5 金（退铺可退 70%，即 3 金 50 铜）
§e左键：二次确认后购置此楼开铺
```

---

### 页面 #27：`isle_shop` — `<岛名>`行会专卖（NPC 通用模板，覆盖 6 岛 + 西北岛林间工坊）
- **动态标题**：`§6<渔港/农庄/牧场/矿崖/工坊/灵亭>行会专卖` 或 `§6西北岛 · 林间秘宝工坊`｜**层级**：NPC｜**入口**：六岛师傅（老沧/麦香/阿古/石刚/公输/白薇）+ 西北岛工坊总管·鲁衡
- **分页**：支持分页（超过 14 件货品时自动翻页）｜**核心数据源**：`LDShop.cfg.island[key]`, `LDShop.cfg.project_shop`

```text
y=0:  #     #     #     #    [岛店]  #     #     #     #
y=1:  #     .   [秘传]   .   [赠礼★]  .   [联动]   .     #
y=2:  #   [品1]  [品2]  [品3]  [品4]  [品5]  [品6]  [品7]  #
y=3:  #   [品8]  [品9] [品10] [品11] [品12] [品13] [品14]  #
y=4:  #     .     .     .   [掌柜]   .     .     .     #
y=5:  ◀     #     #     ◁     ●     ▷     #     #     ✕
```

| 坐标 [slot] | 图标 ID | 显示名 | 精确点击动作 |
|---|---|---|---|
| `(2,1)[11]` | `minecraft:book` | `<师傅名> · 行会秘传` | **左**：在聊天框发送 1 句该行会今日实用秘诀（`XHUiBus.chat(p, 'whisper', ...)`，带轻音效，5 秒防刷屏节流） |
| `(4,1)[13]` | 未领附魔 `minecraft:bundle` / 已领 `minecraft:gray_dye`（西北岛为 `minecraft:beacon`） | `每日行会小礼`（六岛）/ `全服大工程进度`（西北岛） | 六岛：需薪火等级 Lv.3+，每日免费领 1 份本岛特色小礼（渔港鱼饵/农庄种子/牧场小麦/矿崖煤炭/工坊安山合金/灵亭魔源浆果）；西北岛：**左**直跳 `#18 coop` |
| `(6,1)[15]` | 对应系图标 | `前往本系收藏 / 典藏` | **左**：按岛一键直达关联页面（渔/农/牧/矿/工→`collection_detail(tab=对应系)`；灵亭→`museum(tab=spell)`；西北岛→`coop`） |
| `(1..7, 2..3)` | 专卖商品真实图标 | `<商品名> ×<数量>` | **左**：买 1 份 / **Shift+左**：买 4 份（总价 ≥ 确认阈值走双态确认；钱包+背包联算扣费；注：东远岛工坊彻底移除 30 铜穿帮基础控制电路，西北岛正式接线 `project_shop` 出售 300–3,000 铜高阶珍品！） |
| `(4,4)[40]` | `minecraft:lantern` | `专卖说明` | 只读：行会专卖只在本岛有售，支持钱包直接结算 |

**核心格 Lore 范本**（`(4,1)` 渔港每日行会小礼）：
```text
§a渔翁·老沧 今日为你备好了一份小礼！
§7内含：精选鱼饵 × 4（需薪火 Lv.3+）
§7每日 00:00 刷新，常来外环六岛逛逛吧
§e左键：免费领取今日渔港赠礼
```

---

## 五、Patchouli《薪火录》完整施工规格与逐篇词条目录（W3）

### 5.1 Patchouli 93-NEOFORGE 实测硬规范（严防踩坑）
根据本项目历史实测（`docs/踩坑.md` E13 10-27 & `tools/scripts/build_release.py`）：
1. **唯一生效目录**：Patchouli `1.21.1-93-NEOFORGE` 不自动注册 KubeJS `data/assets` 内的自建书，**必须放在原生外部书目录 `pack/patchouli_books/xinhuo_chronicle/`**（`build_release.py`、`build_autoupdate.py`、`verify_release.py` 均已原生打包 `patchouli_books/`）。
2. **书本 ID 与打开方式**：书 ID 自动注册为 **`patchouli:xinhuo_chronicle`**；在 `liandong_menu.json` `books` 数组第 1 项配 `{"name": "薪火录", "icon": "minecraft:enchanted_book", "patchouli": "patchouli:xinhuo_chronicle"}`，经 `open-patchouli-book <玩家名> patchouli:xinhuo_chronicle` 零占包直开。
3. **强制语言目录铁律**：Patchouli 93 外部书**只从 `en_us/` 扫描条目骨架**，若只放 `zh_cn/` 会整本漏页！因此所有分类与词条文件**直接放在 `en_us/categories/` 与 `en_us/entries/<章节>/` 并直接书写简体中文**，确保中/英文客户端 100% 完整展示。
4. **`datacheck.py` 同步补扫（2 行改动）**：现行 `tools/scripts/datacheck.py` L1448–1465 仅扫描 `test-server/mods/*.jar` 内的 `book.json`。W3 落盘《薪火录》时同步在 `datacheck.py` 补扫 `(self.pack / 'patchouli_books').glob('*/book.json')` 并登记 `data/patchouli/patchouli_books/<dir>/book.json`，使静态校验原生通过 `patchouli:xinhuo_chronicle`。
5. **标准 `pack/patchouli_books/xinhuo_chronicle/book.json` 完整模板**：
```json
{
  "name": "薪火录",
  "landing_text": "薪火相传，工巧与奥法并行。$(br2)本录收纳从初入云海主城到十阶薪传的全部脉络：工业产线、双系奥法、农牧酿造、荒原猎场、淬火锻造与同盟共筑。$(br2)$(o)愿每一盏炉火，都照亮你的远行。$()",
  "version": 1,
  "book_texture": "patchouli:textures/gui/book_red.png",
  "model": "patchouli:book_red",
  "show_progress": false,
  "show_toasts": false,
  "use_resource_pack": false,
  "creative_tab": "minecraft:tools_and_utilities"
}
```
6. **全书撰写与排版红线**：
   - 全书 35 篇词条统一设 `"read_by_default": true`（零红点催促焦虑），不设任何强制任务解锁锁页（随时可查、随时可搜）；
   - 严禁出现 `23e §1.1` 黑话禁用词（零免责腔、零英文裸 ID、零政务腔）；
   - 善用 `patchouli:text`、`patchouli:spotlight`（高亮代表物品）、`patchouli:crafting`（配关键合成图）、`patchouli:relations`（章节互跳）4 种原生页型，每篇控制在 **2–4 页**，单页正文 **≤140 字**，留足图文呼吸感。

### 5.2 七章三十五篇逐篇词条施工目录表（100% 消化原 24 个纯文字页）

> 全部文件根路径：`pack/patchouli_books/xinhuo_chronicle/en_us/`。分类文件在 `categories/<cat>.json`（`category` 字段统一写 `patchouli:<cat>`），词条文件在 `entries/<cat>/<entry>.json`。

#### 第一章 · `01_starting`（启程安身｜图标：`minecraft:campfire`｜排序 `1`）
| # | 词条文件 | 词条名 | 图标 ID | 页型与页数 | 核心必写内容 | 消化旧页 |
|---:|---|---|---|---|---|---|
| 1 | `first_30min.json` | 初入薪火：前 30 分钟开荒 | `minecraft:compass` | `text` + `spotlight`(薪火仪) + `text` (3页) | 主城中央广场黄金三角（守火长老·季明、原野星门、摆渡人阿川）→ 穿星门领火盆与睡床 → 选机械水轮或魔法灌注室真二选一 → 首进猎场一区免票试炼 → 80 铜点燃二阶开拓 | 原 `next` 文字指南 |
| 2 | `hub_overview.json` | 薪火主城十四岛巡礼 | `minecraft:bell` | `text` × 3 (3页) | 核心五岛职能、新活化三座空岛（南岛薪火圣殿与远征港 / 西北岛林间秘宝工坊 / 西远岛淬火秘阁）、外环六行会岛专卖与每日小礼 | — |
| 3 | `menu_and_wallet.json` | 薪火仪、铜币钱包与死亡找回 | `lightmanscurrency:wallet_iron` | `spotlight`(钱包) + `text` × 2 (3页) | 薪火仪总枢快捷键、铜铁金 `1:10:100` 换算、钱包与背包自动联合扣款找零规则、无床死亡回主城后免费回尸点 1 次指引 | — |
| 4 | `survival_basics.json` | 安营设家、四季体温与饮食 | `minecraft:white_bed` | `text` + `spotlight`(温度计) + `text` (3页) | 设家上限与禁设维度、四季轮转与冷汗体温基础、SOL Onion 36 种料理 6 档永久成长奖励表 | — |
| 5 | `faq_qol.json` | 旅人窍门与常见问题 | `minecraft:lantern` | `text` × 2 (2页) | 随身工台 4 键（左/右/Shift）、潜行右键锻造台开淬火炉台、潜行空手右键搬迁工坊助手、偏好设置开关 HUD/静音 | — |

#### 第二章 · `02_civilization`（十阶文明｜图标：`minecraft:nether_star`｜排序 `2`）
| # | 词条文件 | 词条名 | 图标 ID | 页型与页数 | 核心必写内容 | 消化旧页 |
|---:|---|---|---|---|---|---|
| 6 | `stage_overview.json` | 十阶文明总览：从安身到薪传 | `minecraft:knowledge_book` | `text` × 2 + `relations` (3页) | 一阶安身至十阶薪传全景简表、永久取消维护降阶承诺、旧档进度无条件保留与提前造机自动追溯悟道说明 | `civilization_source` |
| 7 | `stage_1_to_3.json` | 初途三阶（安身 · 开拓 · 精工） | `create:water_wheel` | `text` × 3 (3页) | 1→2 开拓（Lv.8/80铜/水轮或灌注室/古原5敌）与 2→3 精工（Lv.22/2金/压机磨石或卷轴台/幽林8敌/解锁下界、暮色、锇套与飞艇）完整材料与来路 | `handbook_source`（前段） |
| 8 | `stage_4_to_6.json` | 中坚三阶（启灵 · 远征 · 御能） | `mekanism:metallurgic_infuser` | `text` × 3 (3页) | 3→4 启灵（幽暗花园/Ars元素/图书馆）、4→5 远征（Mek工业/中阶产矿蜂）、5→6 御能（AE2仓储/柴油钻井/心火炉）精确研究、试炼与跨线材料来源 | `handbook_source`（中段） |
| 9 | `stage_7_to_10.json` | 登峰四阶（破界 · 化境 · 登极 · 薪传） | `fluxnetworks:flux_core` | `text` × 4 (4页) | 6→7 破界（末地/AE2自合/高阶矿蜂）、7→8 化境（Flux无线电/无线终端/数字矿机）、8→9 登极（末影龙20%决战/裂聚变能源甲）、9→10 薪传（终极门/无尽纪元） | `handbook_source`（后段） |
| 10 | `xp_and_skills.json` | 薪火经验来源与十六系技能 | `minecraft:experience_bottle` | `text` × 3 (3页) | 6 大经验池配比（主线/技能/首领/典藏/日常/收藏，无需强肝 T5）、16 技能全系涨经验方式、1–10 阶 Lv10→60 上限释放与 6 新技能专属被动详情 | — |

#### 第三章 · `03_industry`（工业产线｜图标：`create:cogwheel`｜排序 `3`）
| # | 词条文件 | 词条名 | 图标 ID | 页型与页数 | 核心必写内容 | 消化旧页 |
|---:|---|---|---|---|---|---|
| 11 | `create_basics.json` | 机械动力启蒙：水轮、风车与初加工 | `create:mechanical_press` | `spotlight`(水轮) + `text` × 2 (3页) | 水轮通水自动悟道（无需右键）、二阶动力压机/磨石/风车/机械农机、铁板铜板与小麦面粉初产线 | `handbook_tech`（前段） |
| 12 | `create_advanced.json` | 精密工业：黄铜、生物柴油与矿脉钻井 | `create:precision_mechanism` | `spotlight`(蜡封机械组件) + `text` × 2 (3页) | 三阶烈焰搅拌黄铜与序列装配、四阶柴油发酵产生物柴油、五阶无限矿脉钻井与精密构件/蜡封组件批量产线 | `handbook_tech`（中段） |
| 13 | `mekanism_power.json` | 通用机械跃迁：炼钢、工厂与批量减肝 | `mekanism:enrichment_chamber` | `spotlight`(冶金灌注机) + `text` × 2 (3页) | 五阶冶金灌注炼钢与富集室、块级 9× 批量减肝压块配方（省时省实体）、六阶工厂、八阶数字矿机、九阶聚变与能源甲 | `handbook_tech`（后段）、`handbook_equipment_late`（能源段） |
| 14 | `ae2_and_flux.json` | 应用能源仓储与通量跨维电网 | `ae2:drive` | `spotlight`(通量核心) + `text` × 2 (3页) | 六阶 ME 驱动器与终端建网、七阶分子装配自动合成、八阶首领料合成通量核心与无线合成终端的完整跨模组路线 | `expedition_material_use`、`expedition_decisions`（存储段） |
| 15 | `vehicles_and_gear.json` | 云端飞艇、补给坪与科技装备路线 | `immersive_aircraft:airship` | `spotlight`(飞艇) + `text` × 2 (3页) | 三阶轻型飞艇与六阶载货飞艇制造要点、飞艇柴油补给坪自动加油用法、铁轨气候车厢、三阶至九阶战士与工程装备演进 | `handbook_equipment`、`handbook_equipment_detail` |

#### 第四章 · `04_magic`（双系奥法｜图标：`ars_nouveau:source_gem`｜排序 `4`）
| # | 词条文件 | 词条名 | 图标 ID | 页型与页数 | 核心必写内容 | 消化旧页 |
|---:|---|---|---|---|---|---|
| 16 | `ars_basics.json` | 新生魔艺入门：灌注、魔源与魔符 | `ars_nouveau:imbuement_chamber` | `spotlight`(魔源宝石) + `text` × 2 (3页) | 灌注室产首颗魔源宝石自动悟道、三类基础魔源通道对比、二阶治疗/收获魔符学习与三阶学徒法术书升级 | `handbook_magic` |
| 17 | `ars_rituals.json` | 魔源仪式、元素法袍与隐藏联动 | `ars_nouveau:agronomic_sourcelink` | `text` × 3 (3页) | 四阶 Ars 元素法袍（需铁魔法布+符文）、魔源畜牧站自动照料回血、蓝图大炮魔源供能、稻田农艺育土与魔源收获炮塔 | `handbook_magic_production`、`handbook_magic_farm`、`handbook_magic_growth` |
| 18 | `irons_spells.json` | 铁魔法工坊：卷轴、秘墨与自动铭刻 | `irons_spellbooks:scroll_forge` | `spotlight`(普通墨水) + `text` × 2 (3页) | 三阶卷轴锻造台、铭刻台自动结算符文经验（免敲命令）、坩埚提炼秘墨与史诗/传奇升级球跨模组配方 | `handbook_magic_ink` |
| 19 | `magic_synergy.json` | 双法交融：施法弓、法术书与战力配装 | `irons_spellbooks:arcane_ingot` | `text` × 3 (3页) | 新生魔艺 × 铁魔法互融配装思路、施法弓远征备战、星芒淬火石法强流派、八阶下界合金书与九阶大法师书路线 | `handbook_magic_bow`、`handbook_equipment_late`（法术段）、`expedition_decision` |
| 20 | `alchemy_and_runes.json` | 自动炼药研习与神化附魔图书馆 | `apothic_enchanting:library` | `spotlight`(酿造台) + `text` × 2 (3页) | 酿造台取出目录药水自动记炼药首证、炼药技能延长药水/酒茶时长收益、四阶神化附魔图书馆存书提取高阶附魔 | — |

#### 第五章 · `05_living`（农牧酿造与气候｜图标：`farmersdelight:cooking_pot`｜排序 `5`）
| # | 词条文件 | 词条名 | 图标 ID | 页型与页数 | 核心必写内容 | 消化旧页 |
|---:|---|---|---|---|---|---|
| 21 | `farming_and_seasons.json` | 四季农耕、自动灌溉与中央厨房 | `minecraft:wheat` | `text` × 3 (3页) | 四季作物适种提示、自动灌溉水罐绑定（重启永久保留）、三阶 Create 中央厨房与切片机全自动做菜流水线 | `living_expedition`（农园段） |
| 22 | `cuisine_and_diet.json` | 三十六味佳肴与远征口粮图谱 | `farmersdelight:steak_and_potatoes` | `text` × 3 (3页) | SOL Onion 6 档 36 种多元成长表（+8 血/移速/韧性/幸运）、首烹佳肴经验奖励、两叶两份汤与一鱼两份炖菜高性价比路线 | `cuisine_routes`、`living_expedition`（渔牧段） |
| 23 | `brewing_and_climate.json` | 酒茶温控对照表与抗毒补给 | `herbalbrews:tea_kettle` | `spotlight`(装水的水袋) + `text` × 2 (3页) | 抗寒热汤/热茶/陈酿（应对五区霜原）、降温冷饮/水袋（应对三区赤岩与下界）、四区瘴泽抗毒草本茶与炽焰啤酒制备 | `expedition_consumables` |
| 24 | `fishing_and_husbandry.json` | 潮汐垂钓秘宝、畜牧与屠宰特产 | `minecraft:fishing_rod` | `text` × 2 (2页) | 穿水靴潮汐垂钓额外秘宝机制、渔港/农庄/牧场三岛特色专卖、五阶潮汐/屠宰特产精华在文明晋升与料理中的用途 | — |
| 25 | `productive_bees.json` | 资源蜜蜂指南：从蜂蜡到十阶产矿 | `productivebees:advanced_oak_beehive` | `spotlight`(蜂脾) + `text` × 3 (4页) | 基础育蜂产线与蜂蜡（做蜡封组件）、五阶中阶产矿蜂（铁/铜/煤/红石/青金石）、七阶高阶产矿蜂（钻/锇/铀/萤石/下界合金）与防卡服自动收集布置 | `bee_production`、`bee_route`、`bee_automation` |

#### 第六章 · `06_adventure`（猎场、秘境与淬火｜图标：`minecraft:iron_sword`｜排序 `6`）
| # | 词条文件 | 词条名 | 图标 ID | 页型与页数 | 核心必写内容 | 消化旧页 |
|---:|---|---|---|---|---|---|
| 26 | `hunting_zones_1_4.json` | 荒原猎场（一至四区）生态与掉落 | `minecraft:shield` | `text` × 3 (3页) | 一区古原（首进免票）、二区幽林、三区赤岩（炎热）、四区瘴泽（强毒）的怪物池、中心营地 4 件套、无缝跨区规则与淬火石 I–IV 掉落 | — |
| 27 | `hunting_zones_5_7.json` | 深域猎场（五至七区）攻略与采样 | `minecraft:netherite_sword` | `text` × 3 (3页) | 五区霜瘴原（北霜弩/南瘴箭/东暮色采集带方位）、六区重甲荒原（生于混沌重甲敌）、七区烬界禁地（神化入侵者与 IX–X 淬火石） | `expedition_utility_choices` |
| 28 | `quench_guide.json` | 淬火炉台全解：四色淬石与保底 | `minecraft:smithing_table` | `spotlight`(赤焰淬火石 I) + `text` × 3 (4页) | 潜行右键锻造台或去西远岛找铁山开炉台、赤焰/苍铁/星芒/鎏金四系区分、+1~+10 成功率/保底/手续费/攻防收益表、失败永不掉级承诺 | `handbook_gems`（淬火段） |
| 29 | `apotheosis_and_salvage.json` | 神化词条十阶阶梯与装备拆解 | `apotheosis:gem` | `text` × 3 (3页) | 神化 1–10 阶词条上限与共享容量解锁曲线、重复神化装备的拆解与重锻选优指南、四至七阶通用淬石的暮色/幽暗省肝炼法 | `handbook_gems`（神化段）、`salvage_production` |
| 30 | `dimensions_and_bosses.json` | 异界探险、秘境试炼与终局纪元 | `kubejs:epoch_relic_1` | `text` × 3 (3页) | 下界/暮色/幽暗花园/末地准入阶位、暮色三遗迹自动登记、试炼密室常规/凶兆评分机制、首领稀有掉落产线去向与三档无尽纪元 Boss Rush | `expedition_decisions`（战斗段） |

#### 第七章 · `07_alliance`（同盟与共享工坊｜图标：`minecraft:white_banner`｜排序 `7`）
| # | 词条文件 | 词条名 | 图标 ID | 页型与页数 | 核心必写内容 | 消化旧页 |
|---:|---|---|---|---|---|---|
| 31 | `team_and_claims.json` | 组队协作、领地保护与在线同伴 | `minecraft:grass_block` | `text` × 2 (2页) | 建队与邀人、领地认领上限与防破坏机制、多人协作分工推荐（3–5 人工业/魔法/农厨/战探互补） | — |
| 32 | `shared_workshop.json` | 共享工坊：机器登记与队员交接 | `mekanism:metallurgic_infuser` | `text` × 2 (2页) | 潜行空手右键高阶机器打开共享管理、开启队伍共用规则、主菜单远程查看全部已登记机器与交接队友操作 | — |
| 33 | `workshop_assistant.json` | 工坊助手全解：存取、升级与搬迁 | `minecraft:chest` | `text` × 2 (2页) | Shift 快捷存取材料与产物、升级扩容、空箱态潜行空手右键一键打包搬迁（保留等级不丢失） | — |
| 34 | `hub_shops_and_market.json` | 主城甲乙丙商铺与玩家拍卖市场 | `lightmanscurrency:terminal` | `text` × 3 (3页) | 甲/乙/丙三级商铺面积与门槛、退铺退 70% 费用、摆设莱特曼售货机开店与拍卖行 3% 微税规则 | — |
| 35 | `coop_projects.json` | 西北岛全服大工程与林间秘宝工坊 | `minecraft:beacon` | `text` × 2 (2页) | 西北岛三期共建（灯塔/商路/秘阁）捐料方式、全服常驻灯饰与幸运光环、林间秘宝工坊高阶珍品目录 | — |

---

## 六、40 种淬火石统一定名、贴图规范与全量 Tooltip 规格（W3）

### 6.1 40 种淬火石视觉资产与代码绑定规范
1. **零损迁移原则**：全部 40 种淬火石的物品注册 ID **严格保留原 `kubejs:enhancement_{attack|defense|magic|universal}_{1..10}`**，确保现有 40 张合成配方与老玩家仓库中已存强化石 **100% 零断裂**。
2. **代码改动（[00_components.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/startup_scripts/00_components.js)）**：
   - 将全部 40 行 `.displayName(...)` 更新为下表新定名，**同时删除全部 40 处 `.texture('minecraft:item/amethyst_shard')`**（省略 `.texture()` 时 KubeJS 自动按 `kubejs:item/<id>` 绑定自绘材质，已在 L2 注释确认）。
   - `I–III` 默认 `common`（白名）、`IV–VI` 追加 `.rarity('uncommon')`（黄名）、`VII–IX` 追加 `.rarity('rare')`（水蓝名）、`X` 追加 `.rarity('epic')`（品红名）！背包一眼分清品阶！
   - 将 `server_menu` 改为 `event.create('server_menu').displayName('薪火仪').rarity('uncommon');`。
3. **4 色 × 3 档 16×16 像素材质规范**（落盘路径：`pack/kubejs/assets/kubejs/textures/item/enhancement_<kind>_<1..10>.png`，共 40 张 PNG + `server_menu.png`）：
   - **4 色专精高辨识色板**（确保色觉清晰区隔，绝不撞色）：
     - **赤焰 (`attack`)**：主色 `#E63946` / 高光 `#FFB703` / 暗影 `#7A121C`（炽烈红金）
     - **苍铁 (`defense`)**：主色 `#2A9D8F`~`#3B82F6` / 高光 `#BAE6FD` / 暗影 `#1E3A5F`（沉稳钢蓝）
     - **星芒 (`magic`)**：主色 `#9B5DE5` / 高光 `#F5D0FE` / 暗影 `#4C1D95`（幽邃奥紫）
     - **鎏金 (`universal`)**：主色 `#F4B400` / 高光 `#FFF7CC` / 暗影 `#92400E`（璀璨圣金）
   - **3 档递进轮廓形态（16×16 像素，透明底，右下角带清晰 3×5 像素极简数字或星点标识）**：
     - **I–III 碎晶**：不规则三瓣原生矿晶簇（I 暗微光、II 中亮棱、III 顶闪星点）；
     - **IV–VI 棱晶**：精雕八角菱形宝石 + 内嵌高光切面（IV 素棱、V 嵌金属细边、VI 浮现双像素光晕）；
     - **VII–X 辉核**：八芒星圣徽晶核 + 四角星芒射线（VII 蓝银芒、VIII 双环芒、IX 炽白核、**X 满级附加四角金辉环与脉冲亮边**）。
   - **「薪火仪」贴图（`server_menu.png`）**：16×16 古铜鎏金浑天星盘（外环古铜 `#B87333`、内嵌 4 枚刻度指针、中心跳动赤金火芯 `#FF6B35`/`#FFD166`）。

### 6.2 40 种淬火石全量定名与精确 Tooltip 总表（逐一列出，零省略）

> **参数基线**（对齐 `liandong_quench.json` & `23b §5.2`）：
> - 赤焰攻：武器每级 `+4%` 攻击伤害（+10 共 `+40%`）；
> - 苍铁防：护甲每级 `+0.5` 护甲 + `+0.2` 韧性（单件 +10 共 `+5 护甲 / +2 韧性`）；
> - 星芒魔：主手武器（与攻击互斥）每级提升铁魔法法强；
> - 鎏金通：同级通用替代品，可在淬火炉台替代同级任意专精石（不产生第四属性）。
> - 成功率/保底/手续费严格按段位：`+1(100%/1/2铜)`、`+2(100%/1/3铜)`、`+3(100%/1/5铜)`、`+4(80%/5次保底/8铜)`、`+5(70%/6次/12铜)`、`+6(60%/7次/18铜)`、`+7(50%/8次/25铜)`、`+8(40%/9次/35铜)`、`+9(35%/10次/50铜)`、`+10(30%/10次/70铜)`。

#### A. 赤焰淬火石系（攻击专精武器，10 种）
| 物品 ID | 新定名（含稀有度） | 适用与段位 | 配方核心 / 推荐获取 | 全量精确 Tooltip（`10_tooltips.js` 逐行） |
|---|---|---|---|---|
| `kubejs:enhancement_attack_1` | 赤焰淬火石 I (`common`) | 武器 `0→+1` | 神秘废金属+铁锭 / 猎场一区 | `§7蕴含【赤焰·锋锐】之力的初阶晶石`<br>`§e用途：锻造台将武器淬火至 +1（100% 稳成，2 铜）` |
| `kubejs:enhancement_attack_2` | 赤焰淬火石 II (`common`) | 武器 `+1→+2` | 神秘废金属+铜/铁锭 / 猎场二区 | `§7蕴含【赤焰·锋锐】之力的初阶晶石`<br>`§e用途：锻造台将武器淬火至 +2（100% 稳成，3 铜）` |
| `kubejs:enhancement_attack_3` | 赤焰淬火石 III (`common`) | 武器 `+2→+3` | 神秘废金属+红石+铁锭 / 猎场三区 | `§7蕴含【赤焰·锋锐】之力的初阶晶石`<br>`§e用途：锻造台将武器淬火至 +3（100% 稳成，5 铜）` |
| `kubejs:enhancement_attack_4` | 赤焰淬火石 IV (`uncommon`) | 武器 `+3→+4` | 陈旧布匹+石英+红石+铁锭 / 猎场四区 | `§7经千锤凝炼的【赤焰·锋锐】棱晶`<br>`§e用途：武器淬火至 +4（80%·5 次保底·8 铜，不掉级）` |
| `kubejs:enhancement_attack_5` | 赤焰淬火石 V (`uncommon`) | 武器 `+4→+5` | 陈旧布匹+蜡封组件+金/铁锭 / 猎场五区 | `§7经千锤凝炼的【赤焰·锋锐】棱晶`<br>`§e用途：武器淬火至 +5（70%·6 次保底·12 铜，不掉级）` |
| `kubejs:enhancement_attack_6` | 赤焰淬火石 VI (`uncommon`) | 武器 `+5→+6` | 陈旧布匹+钻石+黑曜石+铁锭 / 猎场五区 | `§7经千锤凝炼的【赤焰·锋锐】棱晶`<br>`§e用途：武器淬火至 +6（60%·7 次保底·18 铜，不掉级）` |
| `kubejs:enhancement_attack_7` | 赤焰淬火石 VII (`rare`) | 武器 `+6→+7` | 璀璨晶簇+共鸣构件+末影珍珠 / 猎场六区 | `§7炽烈如熔心的【赤焰·锋锐】辉核`<br>`§e用途：武器淬火至 +7（50%·8 次保底·25 铜，不掉级）` |
| `kubejs:enhancement_attack_8` | 赤焰淬火石 VIII (`rare`) | 武器 `+7→+8` | 璀璨晶簇+共鸣构件+原子合金 / 猎场六区 | `§7炽烈如熔心的【赤焰·锋锐】辉核`<br>`§e用途：武器淬火至 +8（40%·9 次保底·35 铜，不掉级）` |
| `kubejs:enhancement_attack_9` | 赤焰淬火石 IX (`rare`) | 武器 `+8→+9` | 璀璨晶簇+共鸣构件+原子合金 / 猎场七区 | `§7炽烈如熔心的【赤焰·锋锐】辉核`<br>`§e用途：武器淬火至 +9（35%·10 次保底·50 铜，不掉级）` |
| `kubejs:enhancement_attack_10` | 赤焰淬火石 X (`epic`) | 武器 `+9→+10` | 奥术之砂+下界之星+原子合金+共鸣构件 / 猎场七区 | `§7登峰造极的【赤焰·锋锐】至臻辉核`<br>`§e用途：武器淬火至 +10 圆满（30%·10 次保底·70 铜）` |

#### B. 苍铁淬火石系（防御专精护甲，10 种）
| 物品 ID | 新定名（含稀有度） | 适用与段位 | 配方核心 / 推荐获取 | 全量精确 Tooltip（`10_tooltips.js` 逐行） |
|---|---|---|---|---|
| `kubejs:enhancement_defense_1` | 苍铁淬火石 I (`common`) | 护甲 `0→+1` | 神秘废金属+皮革 / 猎场一区 | `§7蕴含【苍铁·坚御】之力的初阶晶石`<br>`§e用途：锻造台将护甲淬火至 +1（100% 稳成，2 铜）` |
| `kubejs:enhancement_defense_2` | 苍铁淬火石 II (`common`) | 护甲 `+1→+2` | 神秘废金属+铜锭+皮革 / 猎场二区 | `§7蕴含【苍铁·坚御】之力的初阶晶石`<br>`§e用途：锻造台将护甲淬火至 +2（100% 稳成，3 铜）` |
| `kubejs:enhancement_defense_3` | 苍铁淬火石 III (`common`) | 护甲 `+2→+3` | 神秘废金属+红石+皮革 / 猎场三区 | `§7蕴含【苍铁·坚御】之力的初阶晶石`<br>`§e用途：锻造台将护甲淬火至 +3（100% 稳成，5 铜）` |
| `kubejs:enhancement_defense_4` | 苍铁淬火石 IV (`uncommon`) | 护甲 `+3→+4` | 陈旧布匹+石英+红石+皮革 / 猎场四区 | `§7沉厚如壁垒的【苍铁·坚御】棱晶`<br>`§e用途：护甲淬火至 +4（80%·5 次保底·8 铜，不掉级）` |
| `kubejs:enhancement_defense_5` | 苍铁淬火石 V (`uncommon`) | 护甲 `+4→+5` | 陈旧布匹+蜡封组件+金锭+皮革 / 猎场五区 | `§7沉厚如壁垒的【苍铁·坚御】棱晶`<br>`§e用途：护甲淬火至 +5（70%·6 次保底·12 铜，不掉级）` |
| `kubejs:enhancement_defense_6` | 苍铁淬火石 VI (`uncommon`) | 护甲 `+5→+6` | 陈旧布匹+钻石+黑曜石+皮革 / 猎场五区 | `§7沉厚如壁垒的【苍铁·坚御】棱晶`<br>`§e用途：护甲淬火至 +6（60%·7 次保底·18 铜，不掉级）` |
| `kubejs:enhancement_defense_7` | 苍铁淬火石 VII (`rare`) | 护甲 `+6→+7` | 璀璨晶簇+共鸣构件+末影珍珠+皮革 / 猎场六区 | `§7坚不可摧的【苍铁·坚御】辉核`<br>`§e用途：护甲淬火至 +7（50%·8 次保底·25 铜，不掉级）` |
| `kubejs:enhancement_defense_8` | 苍铁淬火石 VIII (`rare`) | 护甲 `+7→+8` | 璀璨晶簇+共鸣构件+原子合金+皮革 / 猎场六区 | `§7坚不可摧的【苍铁·坚御】辉核`<br>`§e用途：护甲淬火至 +8（40%·9 次保底·35 铜，不掉级）` |
| `kubejs:enhancement_defense_9` | 苍铁淬火石 IX (`rare`) | 护甲 `+8→+9` | 璀璨晶簇+共鸣构件+原子合金+皮革 / 猎场七区 | `§7坚不可摧的【苍铁·坚御】辉核`<br>`§e用途：护甲淬火至 +9（35%·10 次保底·50 铜，不掉级）` |
| `kubejs:enhancement_defense_10` | 苍铁淬火石 X (`epic`) | 护甲 `+9→+10` | 奥术之砂+下界之星+原子合金+共鸣构件+皮革 / 猎场七区 | `§7万钧难破的【苍铁·坚御】至臻辉核`<br>`§e用途：护甲淬火至 +10 圆满（30%·10 次保底·70 铜）` |

#### C. 星芒淬火石系（魔法专精主手武器，与赤焰互斥，10 种）
| 物品 ID | 新定名（含稀有度） | 适用与段位 | 配方核心 / 推荐获取 | 全量精确 Tooltip（`10_tooltips.js` 逐行） |
|---|---|---|---|---|
| `kubejs:enhancement_magic_1` | 星芒淬火石 I (`common`) | 主手武器 `0→+1` | 神秘废金属+紫水晶碎片 / 猎场一区 | `§7蕴含【星芒·奥法】之力的初阶晶石`<br>`§e用途：主手武器法强淬火至 +1（100% 稳成，2 铜）` |
| `kubejs:enhancement_magic_2` | 星芒淬火石 II (`common`) | 主手武器 `+1→+2` | 神秘废金属+铜锭+紫水晶 / 猎场二区 | `§7蕴含【星芒·奥法】之力的初阶晶石`<br>`§e用途：主手武器法强淬火至 +2（100% 稳成，3 铜）` |
| `kubejs:enhancement_magic_3` | 星芒淬火石 III (`common`) | 主手武器 `+2→+3` | 神秘废金属+红石+紫水晶 / 猎场三区 | `§7蕴含【星芒·奥法】之力的初阶晶石`<br>`§e用途：主手武器法强淬火至 +3（100% 稳成，5 铜）` |
| `kubejs:enhancement_magic_4` | 星芒淬火石 IV (`uncommon`) | 主手武器 `+3→+4` | 陈旧布匹+石英+红石+紫水晶 / 猎场四区 | `§7流转奥术辉光的【星芒·奥法】棱晶`<br>`§e用途：主手武器法强淬火至 +4（80%·5 次保底·8 铜）` |
| `kubejs:enhancement_magic_5` | 星芒淬火石 V (`uncommon`) | 主手武器 `+4→+5` | 陈旧布匹+蜡封组件+金锭+紫水晶 / 猎场五区 | `§7流转奥术辉光的【星芒·奥法】棱晶`<br>`§e用途：主手武器法强淬火至 +5（70%·6 次保底·12 铜）` |
| `kubejs:enhancement_magic_6` | 星芒淬火石 VI (`uncommon`) | 主手武器 `+5→+6` | 陈旧布匹+钻石+黑曜石+紫水晶 / 猎场五区（含霜魔冰晶并行方） | `§7流转奥术辉光的【星芒·奥法】棱晶`<br>`§e用途：主手武器法强淬火至 +6（60%·7 次保底·18 铜）` |
| `kubejs:enhancement_magic_7` | 星芒淬火石 VII (`rare`) | 主手武器 `+6→+7` | 璀璨晶簇+共鸣构件+末影珍珠+紫水晶 / 猎场六区 | `§7凝聚群星魔力的【星芒·奥法】辉核`<br>`§e用途：主手武器法强淬火至 +7（50%·8 次保底·25 铜）` |
| `kubejs:enhancement_magic_8` | 星芒淬火石 VIII (`rare`) | 主手武器 `+7→+8` | 璀璨晶簇+共鸣构件+原子合金+紫水晶 / 猎场六区 | `§7凝聚群星魔力的【星芒·奥法】辉核`<br>`§e用途：主手武器法强淬火至 +8（40%·9 次保底·35 铜）` |
| `kubejs:enhancement_magic_9` | 星芒淬火石 IX (`rare`) | 主手武器 `+8→+9` | 璀璨晶簇+共鸣构件+原子合金+紫水晶 / 猎场七区 | `§7凝聚群星魔力的【星芒·奥法】辉核`<br>`§e用途：主手武器法强淬火至 +9（35%·10 次保底·50 铜）` |
| `kubejs:enhancement_magic_10` | 星芒淬火石 X (`epic`) | 主手武器 `+9→+10` | 奥术之砂+下界之星+原子合金+共鸣构件+紫水晶 / 猎场七区 | `§7辉映穹宇的【星芒·奥法】至臻辉核`<br>`§e用途：主手武器法强淬火至 +10 圆满（30%·10 次保底·70 铜）` |

#### D. 鎏金淬火石系（全专精同级通用替代，10 种）
| 物品 ID | 新定名（含稀有度） | 适用与段位 | 配方核心 / 推荐获取 | 全量精确 Tooltip（`10_tooltips.js` 逐行） |
|---|---|---|---|---|
| `kubejs:enhancement_universal_1` | 鎏金淬火石 I (`common`) | 任意专精 `0→+1` | 废金属+铁+革+紫晶 / 首晋开拓祝礼 | `§7百炼相融的【鎏金·万用】初阶晶石`<br>`§e用途：替代任意 I 级专精石淬火至 +1（100%·2 铜）` |
| `kubejs:enhancement_universal_2` | 鎏金淬火石 II (`common`) | 任意专精 `+1→+2` | 废金属+铜+三系基底 / 秘境与悬赏 | `§7百炼相融的【鎏金·万用】初阶晶石`<br>`§e用途：替代任意 II 级专精石淬火至 +2（100%·3 铜）` |
| `kubejs:enhancement_universal_3` | 鎏金淬火石 III (`common`) | 任意专精 `+2→+3` | 废金属+红石+三系基底 / 秘境与悬赏 | `§7百炼相融的【鎏金·万用】初阶晶石`<br>`§e用途：替代任意 III 级专精石淬火至 +3（100%·5 铜）` |
| `kubejs:enhancement_universal_4` | 鎏金淬火石 IV (`uncommon`) | 任意专精 `+3→+4` | 陈旧布匹+石英+三系基底 / 暮色娜迦鳞并行方 | `§7万法相通的【鎏金·万用】精雕棱晶`<br>`§e用途：替代任意 IV 级专精石冲 +4（80%·5 次保底）` |
| `kubejs:enhancement_universal_5` | 鎏金淬火石 V (`uncommon`) | 任意专精 `+4→+5` | 陈旧布匹+蜡封组件+三系基底 / 暮色炽热之血并行方 | `§7万法相通的【鎏金·万用】精雕棱晶`<br>`§e用途：替代任意 V 级专精石冲 +5（70%·6 次保底）` |
| `kubejs:enhancement_universal_6` | 鎏金淬火石 VI (`uncommon`) | 任意专精 `+5→+6` | 陈旧布匹+钻石+黑曜石+三系基底 / 幽暗霜钢并行方 | `§7万法相通的【鎏金·万用】精雕棱晶`<br>`§e用途：替代任意 VI 级专精石冲 +6（60%·7 次保底）` |
| `kubejs:enhancement_universal_7` | 鎏金淬火石 VII (`rare`) | 任意专精 `+6→+7` | 璀璨晶簇+共鸣构件+珍珠+三系基底 / 异界首领并行方 | `§7圆融无碍的【鎏金·万用】璀璨辉核`<br>`§e用途：替代任意 VII 级专精石冲 +7（50%·8 次保底）` |
| `kubejs:enhancement_universal_8` | 鎏金淬火石 VIII (`rare`) | 任意专精 `+7→+8` | 璀璨晶簇+共鸣构件+原子合金+三系基底 / 猎场六区 | `§7圆融无碍的【鎏金·万用】璀璨辉核`<br>`§e用途：替代任意 VIII 级专精石冲 +8（40%·9 次保底）` |
| `kubejs:enhancement_universal_9` | 鎏金淬火石 IX (`rare`) | 任意专精 `+8→+9` | 璀璨晶簇+共鸣构件+原子合金+三系基底 / 猎场七区 | `§7圆融无碍的【鎏金·万用】璀璨辉核`<br>`§e用途：替代任意 IX 级专精石冲 +9（35%·10 次保底）` |
| `kubejs:enhancement_universal_10` | 鎏金淬火石 X (`epic`) | 任意专精 `+9→+10` | 奥术之砂+下界之星+原子合金+共鸣构件+三系基底 / 纪元门 | `§7包罗万象的【鎏金·万用】至臻辉核`<br>`§e用途：替代任意 X 级专精石冲 +10 圆满（30%·10 次保底）` |

### 6.3 `10_tooltips.js` 全量客户端覆写施工规格（W3）

1. **立即彻底删除的 5 条过期/误导旧 Tooltip（原 L4、L6–L9）**：
   - 删除 `immersive_aircraft:airship` 的旧修 Bug 免责提醒；
   - 删除 `apotheosis:mysterious_scrap_metal`、`timeworn_fabric`、`luminous_crystal_shard`、`arcane_sands` 4 条假称“副手拿着直接淬炼/+6退级/+9崩口子”的过期错误说明！替换为真实新用途说明：`§7神化拆解所得精材 · 可用于合成对应阶位淬火石`！
2. **12 个自制核心物品 + 4 纪元原料 + 温控标签完整双行重写表**：

| 物品 ID / 标签 | 精确第 1 行（诗意简介 `§7`） | 精确第 2 行（明确用途 `§e`） |
|---|---|---|
| `kubejs:server_menu` | `§7掌心微暖的铜制星盘，映照十阶前路` | `§e右键：打开薪火总枢  §7\|  §e潜行右键锻造台：淬火炉台` |
| `kubejs:tinder` | `§7从金铁与魔源中凝炼的一缕不灭微火` | `§e用途：投入心火炉，长久温养自身体魄与技艺` |
| `kubejs:hearth` | `§7铭刻薪火纹路的黑石炉灶，炉火经久不息` | `§e用途：六阶·御能起可投入火种永久强化五系属性` |
| `kubejs:sealed_component` | `§7浸过蜂蜡的精铁构件，防潮耐蚀` | `§e用途：制造云端飞艇引擎、高阶器械与 V 级淬火石` |
| `kubejs:resonant_mechanism` | `§7融合首领残响与魔源的精密齿轮心脏` | `§e用途：铸造终极控制电路与高阶辉核淬火石的核心` |
| `kubejs:mark_bone` | `§7枯骨战魂散落的冷白残印` | `§e用途：集齐 6 枚合成「骸骨讨伐门」珍珠` |
| `kubejs:mark_rot` | `§7腐朽亡灵凝结的暗绿残印` | `§e用途：集齐 6 枚合成「腐朽讨伐门」珍珠` |
| `kubejs:mark_void` | `§7虚空行者遗落的幽紫星印` | `§e用途：集齐 6 枚合成「虚空讨伐门」珍珠` |
| `kubejs:token_bone` | `§7通关骸骨讨伐门颁予的战功令牌` | `§e用途：4 枚可合成神化镶孔符石，拓展装备宝石槽` |
| `kubejs:token_rot` | `§7通关腐朽讨伐门颁予的战功令牌` | `§e用途：4 枚可兑换遗物经验瓶，助力成长进阶` |
| `kubejs:token_void` | `§7通关虚空讨伐门颁予的战功令牌` | `§e用途：4 枚可兑换陈旧布匹，炼制中阶棱晶淬火石` |
| `kubejs:epoch_relic_1` | `§7初纪三王陨落后凝成的不灭烬心` | `§e用途：佩戴于纪元遗物饰品槽，铭刻十阶至高荣耀` |
| `create:precision_mechanism` / `irons_spellbooks:arcane_ingot` / `farmersdelight:steak_and_potatoes` / `cataclysm:ignitium_ingot` | （保留原物品说明，仅追加一行金字） | `§6★ 初纪·终极讨伐门核心筹备料之一` |
| `#liandong:warming_meals` | `§7热气腾腾的暖身佳肴，抵御凛冽风霜` | `§e效果：食用后御寒保暖 10 分钟（霜原猎场必备）` |
| `#liandong:cooling_drinks` | `§7清凉解暑的冰爽饮品，抚平炽烈燥热` | `§e效果：饮用后清凉消暑（赤岩裂谷与下界必备）` |

3. **全量阶位锁物品动态自动 Tooltip（零双份配置漂移！）**：
   - 因 `pack/kubejs/config/liandong_access.json` 随整合包完整同步至客户端，[10_tooltips.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/client_scripts/10_tooltips.js) 启动时**直接 `JSON.parse(String(JsonIO.readString('kubejs/config/liandong_access.json')))`**！
   - 映射表 `STAGE_LABELS = ['一阶·安身','二阶·开拓','三阶·精工','四阶·启灵','五阶·远征','六阶·御能','七阶·破界','八阶·化境','九阶·登极','十阶·薪传']`。
   - 遍历 `access.items` 的每一组 `{ required_stage, ids }`，自动对组内全部物品追加一行清晰标签：`Text.gold('[需' + STAGE_LABELS[required_stage] + ' 启用]')`！
   - 同步遍历 `access.ars_parts` 中各魔符 ID（`ars_nouveau:glyph_*`）直接追加同格式阶位标签；针对 `irons_spellbooks:scroll`（法术卷轴）使用动态回调 `e.addAdvanced('irons_spellbooks:scroll', (item, adv, text) => ...)` 读取卷轴法术组件，命中 `access.iron_spells` 时动态追加对应阶位标签！
   - 这样当 `W7` 后续在 `liandong_access.json` 补齐锇套、Ars 元素法袍、产矿蜜蜂、AE2、Flux、数字矿机、能源甲等全部十阶受控物时，**客户端 JEI 与背包 Tooltip 自动 100% 同步生效，永不脱节！**

---

## 七、轻量侧边栏 HUD 与 3 级 ActionBar 仲裁总线（`xh_ui_bus.js`，W1）

### 7.1 `XHUiBus` 模块接口与 3 级 ActionBar 仲裁协议
新建 `pack/kubejs/server_scripts/xh_ui_bus.js`（加载顺序靠前，供全服脚本调用），彻底终结 9 路脚本散落直调 `p.setStatusMessage` 互顶刷屏：

```js
// W1 施工标准公开接口
XHUiBus.action(player, priority, ttlTicks, component)
XHUiBus.actionThrottled(player, throttleKey, cooldownTicks, priority, ttlTicks, component)
XHUiBus.chat(player, channel, component)        // channel: 'xinhuo' | 'travel' | 'workshop' | 'whisper'
XHUiBus.broadcast(server, channel, component)   // 自动跳过开启 xh_mute_broadcast 的玩家
XHUiBus.syncHud(player, force)                  // 增量同步右侧 5 行无红字侧边栏
```

- **3 级 ActionBar 优先级仲裁规则**：
  - 每位在线玩家在内存维护 `barState[uuid] = { priority: 2, untilTick: 0 }`（登出立即释放）：
    - **`P0`（`priority = 0`，默认锁定 `40 tick / 2.0s`）**：阶位门禁拦截、猎场未解锁边界警告、禁设家/禁逃票提示、余额不足或危险警告；
    - **`P1`（`priority = 1`，默认锁定 `30 tick / 1.5s`）**：试炼杀怪进度、淬火成功/失败、心火投料、交易成功简报、训练假人伤害、回响灯寻回；
    - **`P2`（`priority = 2`，`ttl = 0`，可随时被 `P0/P1` 覆盖）**：[25_skill_feedback.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/25_skill_feedback.js) 的挖矿/伐木/打怪技能经验条。
  - **仲裁判定**：收到消息时，若 `nowTick < st.untilTick && priority > st.priority`，**静默丢弃低优消息**（绝不顶掉正在停留的红字门禁或试炼进度！）；否则更新 `st = { priority, untilTick: nowTick + ttlTicks }` 并下发 `p.setStatusMessage(component)`。
  - **防刷屏节流（`actionThrottled`）**：对门禁拦截、主城保护、NPC 问候内置 `30–100 tick`（`1.5s–5s`）同 key 节流，防止玩家长按右键疯狂刷屏与噪音。
- **4 色聊天框前缀强制收口**：
  - `'xinhuo'` → `§6[薪火] `｜`'travel'` → `§b[行旅] `｜`'workshop'` → `§e[工坊] `｜`'whisper'` → `§7[低语] `
  - 同步在 `25_skill_feedback.js` 校验 `p.persistentData.getByte('xh_sfx_skill') !== 0` 决定是否播放升级叮咚音，实现 `settings` 页音效静音权。

### 7.2 每玩家私有发包 5 行无红字侧边栏 HUD（守住 12 Mbps 带宽红线！）
- **严禁使用全局原版 Scoreboard `sidebar`**（全局计分板无法让 5 个玩家各自看到自己的阶位、资产与追踪目标）。
- **标准实现**：服务端直接向单个 `ServerPlayer.connection.send(...)` 发送虚拟计分板数据包（objective 名固定 `'xh_hud'`，显示标题 `§6§l═ 薪 火 ═`，渲染类型 `ObjectiveCriteria$RenderType.INTEGER`）：
  - **隐藏右侧红字数字**：MC 1.21.1 原生 `ClientboundSetScorePacket` 第 5 参数支持传入 `Optional.of(BlankFormat.INSTANCE)`（`net.minecraft.network.chat.numbers.BlankFormat`），彻底隐藏原版难看的红色分数 `5/4/3/2/1`，呈现顶级纯净商业服 HUD 质感！
  - **5 行固定内容规格**（使用固定槽位名 `xh_l5`..`xh_l1`，通过 `display` 参数动态更新每行显示文本，**仅当某行内容相对上次缓存字符串有变化时才发 1 个增量包，无变化 0 流量！**）：
    1. 行 5：`§7阶位：§e<二阶 · 开拓>`
    2. 行 4：`§7等级：§aLv.<14> §7(<38%>）`
    3. 行 3：`§7资产：§6<1 金 85 铜>`（钱包+背包联算，经 `formatCoins`）
    4. 行 2：`§7坐标/界：§f<生存世界>`（或简短区名如 `一区·古原`）
    5. 行 1：**动态追踪目标**（按优先级取首条：`§b▶ 试炼：古原 3/5` → `§b▶ 研究：启动水轮/灌注室` → `§a▶ 四项齐备！可点燃晋升` → `§b▶ 今日委托：2/5 单` → `§b▶ 悬赏：暮色娜迦`）
- **刷新频率与开关**：
  - 绑定在既有每 **40 tick（2 秒）** 心跳（复挂 `25_skill_feedback.js` 同周期，不新增独立 tick 轮询！）+ 晋升/交易/切维事件即时触发一次 `syncHud(p, false)`；
  - 读取 `p.persistentData` 的 `xh_hud_enabled`（默认开启；玩家在 `#24 settings` 关闭时立即发 `ClientboundSetObjectivePacket(..., METHOD_REMOVE)` 清空右侧栏，之后 0 发包！）。

---

## 八、静态校验对接与肉眼验收标准（12 项逐条核验）

### 8.1 需同步联动适配的静态校验与配置点
1. `tools/scripts/datacheck.py` L1448–1465：补 2 行扫描 `pack/patchouli_books/*/book.json`，让 `patchouli:xinhuo_chronicle` 原生通过静态检查。
2. `pack/kubejs/config/liandong_menu.json`：
   - `books` 数组第 1 项插入 `{"name": "薪火录", "icon": "minecraft:enchanted_book", "patchouli": "patchouli:xinhuo_chronicle"}`；
   - `next_steps`、`cell_notes`、`changelog` 按新版 27 路由与 `23e` 黑话禁用词表同步更新清零免责腔；
   - `22_guild_ui.js` 保留 `ROUTE_ALIASES` 映射旧路由名，过渡期不打断尚未更新的 NPC 或历史触发点。
3. 既有 `tools/scenarios/` 中硬编码了旧文案（如“联动菜单”“主背包硬币不足”“猎场 I 50 铜”）或旧 100 页路由的回归夹具，由 W2 按总纲四.2 守则同步更新断言。

### 8.2 十二项真机 / 肉眼必过验收清表
1. **入口与总枢**：新旧玩家背包中「薪火仪」显示 16×16 火纹铜星盘材质；右键 1 步打开 `薪火总枢`，顶栏正中为「文明晋升」，关闭键在右下角 `(8,5)`，所有高频操作 ≤2 次点击直达。
2. **动态标题与真返回栈**：依次点入 `薪火总枢 → 风物收藏 → 收藏 · 采矿 → 点返回 → 点返回`，顶部窗口标题逐级真实刷新，每次返回精确退回上一来源页且保留页签；背包 36 格全程 0 闪烁、0 丢物、`inventoryFaults` 为 0。
3. **0 踩边框与 0 覆盖**：遍历全部 27 页，外框 `x=0/x=8/y=0/y=5` 无任何业务按钮误入；`十六系技能` 16 图标整齐排入 `y=1..3` 零溢出至 `y=5`；`薪火百货 · 出售` 翻至第 2 页顺利卖出第 30 件「下界石英」；`每日委托` 正确实时显示当前配额（非写死 `/4`）。
4. **双态确认体验**：点击垃圾桶、点燃晋升、一键交富余收藏、房管退铺、≥100 铜大额购买时，按钮首次点击变为黄色流光确认态并响轻音，5 秒内再点即执行；点击免费回城、卖 1 份杂物、交 1 单委托流畅免确认。
5. **收藏 2 步极速上交**：背包有晋升铁锭 + 富余圆石时，在 `风物收藏` 点「一键上交富余」预览明确标出已保留铁锭并仅上交圆石；在 `收藏 · 采矿` 左键直交 1 份、Shift+左键交全部富余。
6. **淬火炉台丝滑连点**：潜行右键实体锻造台打开「淬火炉台」，自动载入装备与淬火石，连续点击将铁剑从 `+0` 顺滑锻至 `+4`，中途捡物/整理背包界面不失效，打铁声、火星粒子与保底条实时更新。
7. **六大命令全面退休**：酿造台取出药水自动记炼药首证；铭刻台关闭自动记符文经验；踏入暮色娜迦庭院自动记地牢探索；`秘境试炼` 面板一键开局且耗时显 `X 分 Y 秒`；潜行空手右键冶金灌注机直开共享工坊管理且无 36 位 UUID / 英文枚举。
8. **Patchouli《薪火录》**：在主菜单顶栏 `(6,0)` 左键 1 步直接翻开《薪火录》，7 章 35 篇在简体中文与英文客户端均 0 漏页、0 未读红点、0 禁用黑话、搜索与跨章跳转正常。
9. **40 种淬火石与全量 Tooltip**：创造/背包并排摆放 4 色（赤焰红/苍铁蓝/星芒紫/鎏金黄）× 3 档（I/V/X）淬火石，肉眼一眼辨清色系与形态；JEI 悬停钻石镐、动力压机、锇甲、通量核心均有清晰 `§6[需N阶·阶名 启用]` 标签；旧 4 条神化废料假淬炼说明已清零。
10. **侧边栏 HUD**：进入游戏右侧平稳显示 5 行无红色数字的「薪火」HUD；在 `settings` 一键关闭后立即清空，重登保持关闭偏好。
11. **ActionBar 3 级仲裁**：挖矿持续刷 `P2` 经验条期间，故意右键未解锁二阶压机，红色 `P0` 门禁提示稳稳停留 2 秒不被经验条顶掉，连点不刷屏。
12. **零黑话静态扫描**：全量正则扫描本模块所有配置、脚本与《薪火录》35 篇正文，`待验证|未实测|仅静验|不承诺|不保证|服务器刻|完整UUID|消费者|本人放室|ONLINE_PROFILE` 命中数必须严格为 **0**。
