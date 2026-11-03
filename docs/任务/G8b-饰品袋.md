# G8b 饰品袋：不同的饰品越多越强
状态：✅ 11-03 随 1.0.14 上线，K17 合并验收通过（11-03 Claude 校正旧状态行） ｜ 档位：合并验收 ｜ 调度器主程 ｜ 依赖：G8a ☑ ｜ 进 1.0.14 批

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

### 11-02 执行者 Codex

- 已完成配置、登记逻辑、菜单与 `tools/scenarios/g8b.js`，未动 STATUS、任务板、线上或账本。
- 饰品清单 79 件：Artifacts 45、Relics 24、Ars Nouveau 10。工作区未带台账明细，按现有 `test-server` 链接找到主仓库 `/Users/tirn/Documents/minecraft/tools/reports/costaudit/full.json`，只读核对：全部为台账中可得的「饰品」，同时存在于既有注册表与三个模组 jar 的 Curios 标签。排除伞、食物、镜子、材料等非佩戴物；Ars 的可合成饰品提供探索以外的收集路径。原五类典藏清单和经验凭证配置保持原样。
- 五档按卡设置，累计满档生命上限 +10、攻击伤害 +1、护甲 +2。三个 `minecraft:generic.*` 属性 ID 与本地 1.21.1 原版语言键、既有 `Attributes` 注册代码核对一致，无需换名。加成使用 `liandong:bag_1` 至 `liandong:bag_5` 固定 ID 的永久修饰，未达门槛移除该档，重复应用覆盖同 ID。
- `ld_bag_seen` 使用 NBT 字符串列表，按物品 ID 去重。沿用典藏的阶段门槛和一键登记入口，扫描主背包 36 格及 Curios 功能/外观槽；不扣物，不读取原版盔甲/副手，不添加 tick。登记后以及登录、重生事件中调用 `LDMuseum.applyBag`；持有物品移走后记录与加成保留。
- Curios 9.5.1 jar 的方法描述符已核：`CuriosApi.getCuriosInventory(LivingEntity)` 返回 `Optional`，经 `getCurios().values()` 遍历，读取 `getStacks()` / `getCosmeticStacks()`。系统未安装 Java 运行时，`javap` 未能执行，改用只读 class 方法描述符解析完成核对。生产代码只尝试读取，若出现一次异常则记录警告并切到主背包扫描，菜单同步提醒先取下饰品；实际读取及降级效果均未运行验证。
- 本地 KubeJS jar 中已静态确认克隆事件会转交玩家原始 persistentData，故没有另加死亡数据搬运逻辑；真实死亡保留情况交场景验证。
- 典藏页 `(6,3)` 显示已收件数、累计真实加成、下一档缺口及奖励、登记方法；统一由原有 `(4,3)` 一键登记办理，主手仍可持菜单。仅新增饰品而没有典藏经验时，也会显示成功收录结果。
- 场景已编写但未运行：真实菜单登记五件恰好生命 +2、同种去重、物品及组件保留、阶段锁定、各门槛前后与满档、原生 NBT 存读重建后重复应用不叠加、移走饰品后保留、Curios 功能/外观槽与背包交叉去重、原生死亡重生事件自动恢复。重进验证使用原生 NBT 存读后调用与登录相同的函数，完整网络重新登录未测。

### 自检与交接

- 已通过：三个改动 JS 文件的 `node --check`、`git diff --check`；只读 JSON 对比确认原典藏配置未变；79 个 ID 无重复，且与既有台账、注册表、Curios 标签交叉核对通过；代码走查确认只读物品槽且没有每 tick 逻辑。
- 已达到：静态证据。JavaScript 在 KubeJS/Rhino 中的兼容性、Curios 实际读取、属性应用、菜单内容与重生效果均未验证；场景通过前不标自检通过。
- 按本次执行指令，未运行 `python3 tools/scripts/datacheck.py`、`python3 tools/scripts/scenario.py g8b`，由调度器在主机运行；未起测试服，未连服务器，未运行 packwiz 或提交 git。
- 下一步：调度器执行上述两条命令，失败带摘要退回。好玩未验证，图形客户端未测。

## 验收记录

待调度器验证与本批发布卡合并验收。

### 11-02 第 3 轮执行者 Codex

- 按退回说明，只修场景门槛比较：`tiers.map(t => t.count)`、`t.add` 改为 `Number(...)`，`t.attr` 改为 `String(...)` 后比较，消除 KubeJS JSON 读回类型差异导致的假失败。
- 未改配置和包内脚本；未运行场景或 `datacheck.py`，按约由调度器验证。修法当前未验证。

### 11-02 15:53 本次接续核对（Codex）

- 接手时工作区无未提交改动，`tools/scenarios/g8b.js` 的目标断言已经使用 `Number(t.count)`、`Number(t.add)` 和 `String(t.attr)`；所需修法已在当前源中，本次保留原样，未重复修改场景或触碰 pack。
- 静态自检：`node --check tools/scenarios/g8b.js`、`git diff --check` 均通过。此结果只说明语法与差异格式正常，不代表 KubeJS 场景通过。
- 用户提供的上一轮证据为场景通过 30 项、失败 1 项；本次未运行 `datacheck.py` 或 `scenario.py g8b`，类型转换能否消除唯一失败仍未验证，交调度器运行。未连接服务器、未起测试服、未提交 git，STATUS 和任务板未改。

### 11-02 16:32 第 3 轮定点核对（Codex）

- 当前工作区的目标断言已使用 `Number(t.count)`、`Number(t.add)` 和 `String(t.attr)`，与本轮指定修法一致；无需重复改动 `tools/scenarios/g8b.js`，未动 pack、STATUS 或任务板。
- 本次 `node --check tools/scenarios/g8b.js`、`git diff --check` 通过，仅达到静态语法与差异格式检查；唯一失败是否消除仍未验证。
- 已补写 `tools/reports/ai/G8b/结果.md`。按指令未运行数据检查或场景，交调度器运行 `datacheck.py` 和 `scenario.py g8b`。

### 11-02 16:34 校验退回定点修复（Codex）

- 只读核对总监指定的 `6-校验.log` 与 `6-场景.json`：仍为 30 项通过、唯一门槛断言失败；证据中五档门槛、加成、属性 ID 均与预期一致。上一轮仅转换字段类型不足以解决问题。
- 仅修改 `tools/scenarios/g8b.js` 的该断言：移除数组 `JSON.stringify(...)` 和属性拼串比较，改为检查档数并逐档比较数值及属性 ID，保留 `Number(...)` / `String(...)` 转换。仍核对全部 5 档、15 个字段及顺序，未改 pack 或其他场景逻辑。序列化格式差异是推测，具体 KubeJS 运行时原因未验证。
- 自检：`node --check tools/scenarios/g8b.js` 通过；在 Node 内提取实际断言运行 20 例，原值、包装值与数字字符串通过，逐个篡改 15 个字段及增减档数均正确判失败；禁用测试上下文的 `JSON.stringify` 后仍通过。以上仅是局部静态与 Node 逻辑证据，不代表 KubeJS 场景通过。
- 未运行 `datacheck.py` 或 `scenario.py g8b`，未起服、未连接服务器、未提交，STATUS 和任务板未改。ERROR/异常签名未作任务外处理。结果记录已更新，交调度器重跑验证。
