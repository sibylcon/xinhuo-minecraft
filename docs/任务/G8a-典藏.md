# G8a 典藏：登记过的东西都算数
状态：✅ 11-03 随 1.0.14 上线，K17 合并验收通过（11-03 Claude 校正旧状态行） ｜ 档位：合并验收 ｜ 调度器主程 ｜ 依赖：X1 ☑ ｜ 进 1.0.14 批

## 目标（玩家 30 分钟内能感到什么）
打开典藏点「一键登记」，背包里没登记过的料理、鱼、遗物立刻计数并涨角色经验，东西不消失；看到还差哪些，就想去做新菜、钓新鱼。

对标 `docs/SkyBlock对标.md` 第 2 节第 3、4 条。

## 借鉴（好玩三问）
① Hypixel SkyBlock Museum、星露谷收集册：首次捐赠记一笔。改动：不交走物品，避免舍不得登记。② 「抓到新鱼先点一下，经验就到手。」③ 不读说明：页面直接显示已登记/未登记和差几个。

## 需读
`docs/改造/05-角色等级主线总规划.md` 第 14 节；`pack/kubejs/server_scripts/27_level.js:52-56,237-257`；`22_guild_ui.js:33,385,809` 起的收藏页写法；`liandong_level.json` 的 `sources.museum`。

代码未运行，失败一次按源自查。STATUS、任务板不碰，记录写本卡。

## 步骤
1. 新建 `pack/kubejs/config/liandong_museum.json`：`{"version":1,"min_stage":3,"categories":[{"id","name","direction","items":[...]}]}`。分类五个：`food` 料理（`farmersdelight` 及其他烹饪模组的成品菜）、`fish` 鱼（`tide` 等模组的可钓鱼）、`spell` 法术卷轴以外的法术书与法术物（`irons_spellbooks`、`ars_nouveau` 的书）、`relic` 遗物（`artifacts`、`relics`）、`creature` 蜂/女仆/生物相关的可持有物。物品 ID 从 `docs/全量台账.md` 取（`python3 tools/scripts/auditq.py <关键词>`，用法未运行），必须在注册表里；每类 30–100 条，总数记入卡片。
2. 写 `tools/scripts/gen_museum.py`：读上表，往 `liandong_level.json` 的 `awards` 写 `liandong:museum_<类>_<序号>`（datacheck 要求带命名空间），`source:"museum"`，方向取分类 `direction`，`xp` 取 3800/总条数向下取整（至少 1），不够整除的余数不补。不改其他键。
3. 新建 `pack/kubejs/server_scripts/29_museum.js`：`LDMuseum.register(p)` 扫主背包全部物品，匹配未登记的逐条 `LDLevel.award(p, id)`，返回新增列表，不扣物品；`LDMuseum.status(p)` 返回各类已登记/总数。已登记由 award 记录判定，不另存。
4. `22_guild_ui.js` 加 `museum` 页与主菜单入口：每类一格显示 已登记/总数，点开列前若干未登记物名；一格「一键登记」（扫背包，开菜单时不依赖主手）。`LDLevel.stage(p) < min_stage` 时入口显示还差多少级并不可登记，提前登记会吞经验，所以不开。
5. 场景 `tools/scenarios/g8a.js`：阶不足不登记；阶够时登记 2 件得对应经验且物品数不变；重复登记 0 经验；重进后记录仍在；未登记物页显示正确。

## 验收
- ★ `datacheck.py` 全过；★ `scenario.py g8a` 全过；★ 物品不被扣、无每 tick 逻辑、不改旧账本。
- 好玩未验证，上线看登记次数。

## 边界
不碰商店、账本、STATUS；只写下列文件；发布走发布卡。

## 断点核实
`ls pack/kubejs/config/liandong_museum.json tools/scenarios/g8a.js`；`grep -c liandong:museum_ pack/kubejs/config/liandong_level.json`。

## 执行记录

- 2026-11-02，Codex 执行：完成清单、经验生成脚本、登记逻辑、菜单和 `g8a` 场景；未改 STATUS、任务板，未提交、联网、启动测试服或触碰线上。
- 清单共 **288** 个物品 ID：料理 60（农夫乐事＋新生魔艺成品菜）、鱼 80（潮汐原鱼，不将同种鱼桶重复计入）、法术 32（铁魔法＋新生魔艺书籍、法术器物，不含卷轴）、遗物 76（Artifacts 48＋Relics 28，排除研究台、内部方块与经验消耗品）、生物 40（蜜蜂 10＋女仆 15＋Naturalist 15）。方向分别为农业、农业、魔法、探索、农业；遗物按探索收集进度计，跨农业、魔法、探索方向联动。
- 来源：`docs/全量台账.md` 指向的逐物品底表在本工作区未复制；只读使用主仓库 `/Users/tirn/Documents/minecraft/tools/reports/costaudit/full.json` 与 `registry/snapshot.json`，288 项均在台账与注册表快照中，且无「不可得」标记。没有重新生成台账或启动注册表导出。当前运行时注册结果留正式场景验证。
- 运行新写的 `python3 tools/scripts/gen_museum.py` 一次，生成 288 个带命名空间、`period: once` 的经验条目，每项 `floor(3800/288)=13`，总计 **3744**，余数 56 不补。逐键比对确认 `liandong_level.json` 仅增加 `awards`，旧 awards 和其他键均保留；纯函数核对再次生成内容一致，未再次写文件。
- 凭证为 `liandong:museum_<类>_<从1开始的序号>`，只读写等级系统现有 `ld_level_awards`。分类物品数组顺序是永久凭证身份，发布后不得重排/插入/删项，扩充须尾部追加并重新评估经验预算；物品组件变体不另算种类。
- 登记前先核 `LDLevel.stage >= 3`（当前第 3 阶阈值 Lv60），只扫主背包 0–35 格，调用 `LDLevel.award`，返回成功新增列表；没有扣物、每 tick 事件或旧账本写入。主菜单入口在 `(6,3)`，保留原末影箱入口；低阶可看缺项、显示还差多少级，登记按钮无点击处理器，逻辑层也拦截。
- 五类入口显示已登记/总数与缺项数；未登记页直接展示物品和原生可翻译名称，每页 21 项，可翻页、返回；物品名组件下发给客户端，不在服务端写死英文。登记扫描菜单已恢复的主背包，不依赖主手。
- 本地自检（静）通过：三份 JS 的 `node --check`、Python AST 语法、`git diff --check`、清单去重/每类范围/卷轴排除/台账与注册表快照交叉核对、经验预算及旧配置保留。Node 隔离模拟执行真实 `29_museum.js`，低阶在读取背包和调用 award 前返回；高阶在第 10/35 格登记两种、跨槽重复去重、数量不变、盔甲/副手排除、重复零经验、缺项正确、凭证去重均通过。此模拟属于静级补充，不冒充原生服务端证据。
- `tools/scenarios/g8a.js` 已写，**未运行**：使用公用 `LDTest.player`，检查真实注册表、低阶直接调用及按钮保护、主手拿菜单时真实点击登记两种与经验、41 槽数量/组件保留、重复零新增、缺项分页、原生 NBT 落盘后重建同身份玩家仍保留凭证、旧账本不变。存读场景不等于真实网络断线重连，后者未验证。
- 按本任务约束未运行 `datacheck.py` 和 `scenario.py g8a`，由调度器在主机统一执行；正式「对」级、客户端汉字/排版、趣味性、上线登记遥测均未验证，交发布卡继续。

## 验收记录

- 执行者静级自检通过；正式验收待调度器及 1.0.14 发布卡。★项未宣称全过。
