# G8a 典藏：登记过的东西都算数
状态：⬜ ｜ 档位：合并验收 ｜ 调度器主程 ｜ 依赖：X1 ☑ ｜ 进 1.0.14 批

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

## 验收记录
