# G8b 饰品袋：不同的饰品越多越强
状态：⬜ ｜ 档位：合并验收 ｜ 调度器主程 ｜ 依赖：G8a ☑ ｜ 进 1.0.14 批

## 目标（玩家 30 分钟内能感到什么）
捡到一件没见过的饰品，点一下登记，总血量或攻击就多一点；看到下一档还差几件。

## 借鉴（好玩三问）
① SkyBlock Accessory Bag／Magical Power，核心是收集广度给属性。改动：不做袋子物品，复用 Curios，登记后不用带在身上。② 「这件我没收集过，拿上。」③ 不读说明：菜单显示件数和下一档加成。

## 需读
`docs/改造/05-角色等级主线总规划.md` 第 14 节；`pack/kubejs/server_scripts/29_museum.js`；`24_skills.js` 现有属性加成的写法（`LDSkills.apply`）。代码未运行。STATUS、任务板不碰。

## 步骤
1. `liandong_museum.json` 加 `"bag":{"items":[...],"tiers":[{"count":5,"attr":"minecraft:generic.max_health","add":2},{"count":10,"attr":"minecraft:generic.attack_damage","add":1},{"count":20,"attr":"minecraft:generic.max_health","add":4},{"count":35,"attr":"minecraft:generic.armor","add":2},{"count":50,"attr":"minecraft:generic.max_health","add":4}]}`。`items` 取 `artifacts`、`relics` 及其他 Curios 饰品，用台账核。属性 ID 以 1.21.1 注册表为准，不存在就换同义项并记录。
2. `29_museum.js` 加饰品登记：`register` 同时扫背包和 Curios 槽（curios API 取法查 jar，失败一次改只扫背包，并记录），写 `persistentData` 的 `ld_bag_seen`（字符串 ID 表）。
3. `LDMuseum.applyBag(p)`：按件数算累计加成，用 `addOrReplacePermanentModifier` 固定 ID `liandong:bag_<序号>`。登录、重生、登记后各调一次，挂在现有 `PlayerEvents.loggedIn`、`respawned`，不写 tick。
4. 菜单 `museum` 页加一格：已收 N 件、下一档差几件给什么。
5. 场景 `tools/scenarios/g8b.js`：登记到 5 件血量 +2；重生不丢；重进不叠加；重复物品不计数。

## 验收
★ `datacheck.py`、`scenario.py g8b` 全过；★ 加成不叠加；★ 不扣物品、无每 tick 逻辑。好玩未验证。

## 边界
不改 Curios 槽位配置（留给 X3）；不碰账本。

## 断点核实
`ls tools/scenarios/g8b.js`；`grep -n ld_bag_seen pack/kubejs/server_scripts/29_museum.js`。

## 执行记录

## 验收记录
