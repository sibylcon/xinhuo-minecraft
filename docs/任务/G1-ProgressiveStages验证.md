# G1 ProgressiveStages 技术验证

状态：✅ 已验收（有条件混合；a2 转 G5 前置） ｜ 风险：中（只动测试服，产出决定 G4/G5 的锁怎么做）｜ 档位：独立验收（定方向闸门）｜ 推荐：Codex 执行，Claude/DeepSeek 验收 ｜ 依赖：G0 ✅ ｜ 可并行：否（占测试服）

> 卡号说明：本卡属角色等级主线（05 §20）。同目录 `G1-淬炼核心.md` 是 0.5 铁与血的历史卡，与本卡无关。

## 目标
验证结论：角色等级主线的阶段锁能否用 ProgressiveStages 3.1.1 做，还是部分或全部改走“阶段凭证”。玩家这张卡上感觉不到变化，它决定 G4/G5 不白做。结论只按“判定”表得出，不做别的判断。

## 写卡时已查清（10-31 Claude，读 Modrinth API 与作者仓库 master 文档；jar 未下载、未运行）

| 项 | 结论 | 来源 |
|---|---|---|
| 版本 | 3.1.1 release，2026-10-21，1.21.1 NeoForge，无必需依赖，2,581,241 字节，客户端服务端都必需 | Modrinth API |
| 地址 | `https://cdn.modrinth.com/data/rY4mdP4Q/versions/pdUKI7Vh/progressivestages-3.1.1.jar` | 同上 |
| sha512 | `0c695685cd3357232a41c35e235b30f4eb568885a60d0316a6a1b36c0856f336245648af11f6a95895f11654e352a3c695ceae37ecf2e58af8b05db0be63ead6` | 同上 |
| sha1 | `202159e52518f6e15d3694af0e4952e8dc99027e` | 同上 |
| 许可 | Modrinth、CurseForge、仓库 README、`gradle.properties` 都写 All Rights Reserved；仓库根目录无 LICENSE；CurseForge 页面没有第三方分发说明 | 四处一致 |
| 归属 | 全局 `general.team_mode` 默认 `ftb_teams`，同队共享；单阶段 `team_stage = false` 才是个人；`scope = "server"` 全服共享 | 文档 §2.2、§4.29 |
| KubeJS | `player.stages.add/has/remove`，及全局 `ProgressiveStages.grant/has/revoke`；授予返回是否真的变化 | 文档 §11 |
| 机器 | 文档说 `locked_items` 挡“工作台、动力合成器、自动合成”；但又说管道、capability、机器自动化不推断玩家，不拦 | 文档 §4.6、§17.9，二者要实测 |
| 流体 | 管道内流体传输拦不住，官方做法是锁源头机器的方块或界面 | 文档 §4.5 |
| JEI | `emi.show_locked_recipes` 默认 `false`，锁定物品从 JEI 消失；`true` 才显示“有这东西但做不了”。05 §6 要求锁可见，所以必须设 `true` | 文档 §8 |
| 老玩家物品 | `block_item_inventory` 默认 `true`，会把锁定物自动丢出背包；`inventory_scan_frequency` 默认 0（不扫）。两者的实际组合要测，不许东西被丢 | 文档 §6.3 |
| JEI 缺口 | `locked_ids` 指向模组配方类型时 JEI 不隐藏，只有 `locked_items` 完整 | 文档 §4.6 |

文档是 master，可能比 3.1.1 新。起服后以 `config/progressivestages/` 生成的 `diamond_age.toml` 和主配置为准；字段不符时改用生成文件的写法并记入记录。

## 需读
- `docs/改造/05-角色等级主线总规划.md` 第 6 节、§4.4 第 4–5 条。
- `tools/scenarios/_lib.js` 文件头注释；`tools/scripts/scenario.py` 文件头注释。
- 文档定位：<https://github.com/EnVisione/ProgressiveStages/blob/master/DOCUMENTATION.md> 的 §4.6、§4.8、§6.3、§8、§11。

## 步骤

**1 取 jar（开始前写检查点）**
- 新建 `tools/reports/g1/`。下载上表地址到 `tools/reports/g1/jar/`（只放这里，不进 `pack/`）。
- 跑 `shasum -a 512 tools/reports/g1/jar/progressivestages-3.1.1.jar`，必须等于上表 sha512，不等就停卡。
- `unzip -p <jar> META-INF/neoforge.mods.toml` 记录 license、依赖、Mixin 列表到 `tools/reports/g1/meta.txt`。

**2 基线（模组未装）**
- 新建 `tools/scenarios/g1base.js`，首行 `// PHASES: setup,wait:300,check`，只写一个恒真检查项。
- 跑 `python3 tools/scripts/scenario.py g1base`。记下 TPS、启动秒数；把日志里 ERROR 签名去重存 `tools/reports/g1/base-errors.txt`。

**3 装到测试服并写测试阶段（开始前写检查点）**
- 复制 jar 到 `test-server/mods/`。起一次服生成配置（`python3 tools/scripts/scenario.py g1base`）。
- 改 `test-server/config/progressivestages/progressivestages.toml`：`team_mode = "solo"`、`block_item_inventory = false`、`block_item_hotbar = false`、`block_item_pickup = false`、`block_item_mouse_pickup = false`、`inventory_scan_frequency = 0`、`show_locked_recipes = true`。
- 写 `test-server/config/progressivestages/stages/`：
  - `ld_stage_1.toml`：`hidden = true`，`team_stage = false`，`[recipes] locked_items = ["ae2:controller", "mekanism:steel_casing"]`，`[blocks] locked = ["create:mechanical_crafter"]`，`[dimensions] locked = ["id:minecraft:the_nether"]`，`[items] locked = ["minecraft:netherite_chestplate"]`。
  - `ld_team_probe.toml`：`team_stage = true`，一个无锁阶段，只用来看同队是否共享。
  - `ld_server_probe.toml`：`scope = "server"`，一个无锁阶段。
- 这几段配置**未运行**。解析失败按生成的 `diamond_age.toml` 改，并记录真实写法。
- 跑 `/progressivestages validate`（放进场景 setup 用 `server.runCommandSilent`），结果写进记录。

**4 服务端场景 `tools/scenarios/g1a.js`（玩家用 `LDTest`）**
逐项写入 `checks`。代码全部**未运行**，机器方块的摆法按各模组 jar 自查。

| 检查 | 做法 | 通过 |
|---|---|---|
| a1 授予 | 无阶段玩家 `has=false`；`player.stages.add('ld_stage_1')` 后 `true`；再加一次返回“未变化” | 全符合 |
| a2 个人 | 两名玩家同队，A 拿 `ld_stage_1`，B 查 `has`，再跑 `/stage explain scope` | B 为 false |
| a3 队伍 | `ftbteams party create` 组队后拿 `ld_team_probe` | 同队为 true |
| a4 全服 | 授予 `ld_server_probe` | 所有玩家为 true |
| a5 手工 | 直接构造 `CraftingMenu` 填 `ae2:controller` 配方 | 无阶段拿不到产物，有阶段拿得到 |
| a6 维度 | 无阶段 `execute in minecraft:the_nether run tp` 及 `changeDimension` | 被拦或被传回 |
| a7 穿戴 | 无阶段 `useItem` 锁定胸甲 | 不能穿上；背包里的不被丢出、不消失 |
| a8 放置与拾取 | 无阶段放 `create:mechanical_crafter`；再放一个不锁的方块、捡一个不锁物 | 前者被拦，后两者正常 |
| a9 老玩家物品 | 无阶段玩家背包预放 `ae2:controller`、锁定胸甲，等 200 tick | 数量不变 |
| a10 共享产线 | A 放好的 `create:mechanical_crafter`，无阶段 B 右键 | 记录真实结果，供判定表用 |
| a11 重复授予无副作用 | 登录时重复 add，阶段无 `[rewards]` | 无报错、无重复事件 |
| a12 未定义阶段 | `player.stages.add('ld_undefined')` | 记录行为：报错、无效或静默写入 |

**5 机器能否绕过 `tools/scenarios/g1b.js`（检查点；最容易卡，同项 2 轮夹具不过就记“未测”并写原因）**
全部在无玩家在场或无阶段玩家触发下，产物都是被锁的 `ae2:controller` 或 `mekanism:steel_casing`，世界里只放到触发为止，靠 tick 自然跑。记录“拦住/绕过/未测”。

| 项 | 面 | 做法 |
|---|---|---|
| b1 | 原版 `minecraft:crafter` | 填配方，给红石脉冲 |
| b2 | Create 动力合成器 | 配齐 `ae2:controller` 配方，用创造马达 |
| b3 | Create 机械手（FakePlayer） | 手持配方原料对工作台类方块操作或部署配方 |
| b4 | Mekanism 机器 | 用 `datacheck`/jar 查一个机器配方的产物，加进 `ld_stage_1` 的 `locked_items`，用创造能量立方供电 |
| b5 | AE2 分子装配室 | 编码样板后插入，自带能量 |
| b6 | 背包内便携合成 | 包内便携工作台若存在，用它合 `ae2:controller`；不存在写“无” |

**6 重启与重载**
- `python3 tools/scripts/scenario.py g1a --keep-world g1-keep`，再写 `tools/scenarios/g1c.js`，`--world g1-keep` 跑：阶段仍在、再 `/reload` 和 `/progressivestages reload` 后仍在。
- 确认 `stage_floor` 模式：KubeJS persistent 存值，登录时 `add` 对应阶段；阶段已有时无事件；`remove` 后下次登录补回。
- 用完删 `test-server/g1-keep`（只删本卡建的这一份）。

**7 性能与既有产线**
- 装着模组再跑一次 `g1base`，TPS 与基线差 ≤0.1，启动时长增幅 ≤15%；新 ERROR 签名与基线做差集写 `tools/reports/g1/new-errors.txt`。
- `python3 tools/scripts/scenario.py t9`、`t6`（现有回归，确认脚本和产线不被影响）。若这两个已不适配现包，换 `tools/scenarios/` 里最新且基线能过的两个，先在未装模组时跑通做对照。

**8 客户端（只试 1 次，失败记“端未测”，交 G5）**
- 用现有客户端工具进测试服，看 JEI 里 `ae2:controller` 是否显示且带锁定提示，截图到 `tools/reports/g1/`。

**9 清理**
- 删 `test-server/mods/progressivestages-3.1.1.jar`、`test-server/config/progressivestages/`；确认 `server.properties` 已还原。保留场景文件和报告。

**10 写结论**
写 `tools/reports/g1/conclusion.json`，并在本卡记录填判定结果。回写规划：在 05 第 6 节“工具选型”后加一段“G1 结论”，只写结论和证据路径。

## 判定

| 情况 | 结论 | 对后续的影响 |
|---|---|---|
| a1、a2、a5、a6、a7、a9 全过；b 项全部拦住 | 采用 | G5 全用 PS |
| 同上，但 b 有绕过 | 混合：PS 管维度、穿戴、手工、JEI 可见；被绕过的产物走阶段凭证 | 在 conclusion 里列出“必须用凭证的入口”清单 |
| a2 不过（做不到个人归属） | 弃用，走 05 §6 退路 | G4 按退路写 |
| a9 不过且改配置也不行（老玩家物品被丢） | 弃用 | 同上 |
| a6 或 a5 不过 | 弃用该面，其余按混合判 | 同混合 |
| 新 ERROR 差集有崩溃级，或 TPS 差 >0.1 | 弃用；若可通过关闭对应集成解决，记录配置后重判 | — |

许可独立于技术结论，见下。

## 许可结论（已由写卡确认，执行者只抄）
ARR 下，作者没有明确允许就不能再分发 jar。本项目的 1.0.8 分发有两处都属于再分发：完整包 `.mrpack` 内置 jar、8080 增量托管 jar。改成“从 Modrinth 地址拉取”只避开托管动作，不等于获得许可，但可以做到本项目不再分发这个文件。

- **默认做法**：若采用，这一个 jar 不进完整包、不进 8080；服务端用官方地址下载、校验散列；客户端的同步器从 Modrinth CDN 直连。改 `build_release.py` 与同步器的工作交 G5 卡，G5 须先查证腾讯云和玩家端直连 CDN 可用。
- **可选升级**：作者授权后才能走内置。Discord 或 GitHub issue 发消息须用户本人同意才发。G1 不发消息，只在 conclusion 里写一段可直接发的中文草稿加英文草稿。
- 技术过了而许可未解决，不阻塞 G4（G4 不进 jar 也能做内核）；阻塞第一批发布。
- 本卡只讨论这一个模组，其余模组的 ARR 情况不在范围。

## 验收
1. ★ jar 散列与上表一致，未进 `pack/`、`dist/`。
2. ★ a1–a12 每项有结果，失败项有原始摘要，不空着。
3. ★ b1–b6 每项写拦住、绕过或未测（附原因）；未测不算拦住。
4. ★ 判定表结论与检查结果对得上；混合时凭证入口清单列到具体物品 ID。
5. ★ 性能、ERROR 差集有基线对照，回归场景有未装模组时的对照。
6. 测试服已还原：无 jar、无 `config/progressivestages/`、`server.properties` 与卡前一致。
7. 05 第 6 节已回写，记录标了哪些仍“未运行”或“端未测”。

## 边界
- 不进 `pack/`、不改线上、不发布、不开端口、不联系作者。
- 不改 `pack/kubejs`；临时脚本只在 `tools/scenarios/`。
- 不动 `test-server/world`、`world-run2` 及其他已有世界，只用 `scenario.py` 复制出的临时世界。
- 不写 G4/G5 实现。
- 不用 `/stage` 编辑器，不用触发器做等级锁：等级只由 KubeJS 授予。

## 断点核实
- 步骤 1：`tools/reports/g1/jar/` 有 jar 且散列对。
- 步骤 2：`tools/reports/g1/base-errors.txt` 存在。
- 步骤 3：`test-server/mods/` 有 jar，`test-server/config/progressivestages/stages/` 有三个 `ld_*.toml`。
- 步骤 4–7：`tools/reports/scenario/` 下对应卡名的最新 JSON。
- 步骤 9：`ls test-server/mods | grep -i progressive` 无输出。
- 中断在 3–8 之间，先确认测试服未运行，再决定续做或清理。

<!-- task-record-archive path="历史记录/G1-ProgressiveStages验证.md" sha256="103d691eb0a06134375ab8bbdc4beea696eca1a87d635dabd22b3e76d2b93d0a" -->
## 执行记录

此前的执行、失败、修订与复核过程保存在[完整历史记录](历史记录/G1-ProgressiveStages验证.md)，原文及证据不删。下方保留后续结论及其未测/适用限制；卡头状态原样保留，旧记录不构成当前施工授权。
<!-- /task-record-archive -->
## 验收记录

- 11-01 00:20 Codex：接手核实测试服当前停服，步骤3的 jar/config 仍在。b3/b5/b6 场景文件均不存在；不把缺少脚本视为测试结论。b3 此前已有静态检查：测试服 Create jar 未发现 `ae2:controller` 或 `mekanism:steel_casing` 产物的 `create:deploying` 配方，见本卡 11-01 00:04 记录；这只排除了直接部署配方，FakePlayer 对工作台操作仍未测。b5 的 `appliedenergistics2-19.2.18.jar` 含 `assets/ae2/models/block/molecular_assembler.json`，确认目标机器存在，供电/网络场景仍未测。b6 的 `sophisticatedbackpacks-1.21.1-3.26.14.2222.jar` 中文语言文件列有 `item.sophisticatedbackpacks.crafting_upgrade`（英文名 Crafting Upgrade，说明为背包升级页内的工作台），所以不能记“无”；背包 GUI 合成实际绕锁尚未测。以上均为静态 jar 证据，不替代步骤5机器结果。本轮未启测试服、未改 pack；步骤5继续待办。

- 11-01 00:24 Codex：b5 首轮 `g1b5-1101-0023.json` 在 setup 被 KubeJS 类过滤拒绝加载 `java.lang.reflect.Array`，机器尚未触发；这是夹具失败，不是拦截结果。准备改用脚本数组再试一次。
- 11-01 00:25 Codex：b5 第二轮 `g1b5-1101-0024.json` 成功构造两种编码样板并放入装配室，但两台 `isPowered=false`，箱子对照和控制器均无产物；供电夹具无效。按两轮规则 b5 标未测，不能算拦住或绕过，不再续试。`g1b5.js` 为失败场景。测试服已停，`server.properties` 散列一致，测试 jar/config 保留。b3 没有目标物品的现成部署配方，工作台 FakePlayer 行为仍未测；b6 背包升级 GUI 未测。

- 11-01 00:27 Codex：步骤 6 按卡运行 `g1a --keep-world g1-keep`，`g1a-1101-0026.json` 2/2，测试服已停、`server.properties` 散列一致；仅建立了本卡临时世界。现有 `g1a` 用随机 UUID 的 `LDTest.player`，报告未记身份，也未验证该假玩家已保存，不能把它当跨重启证据。后续应先以固定身份和可证明的保存路径重建场景，再验证个人阶段及重载；`g1-keep` 仅为本卡临时副本，完成后按卡清理。b3/b6 尚未运行，步骤 6、8–10 未完成。

- 11-01 00:31 Codex：步骤6固定身份补证：`g1save-1101-0028.json` 将 UUID `f13a0a2c-3ce9-4b7a-891f-6c88922fa101` 的玩家 NBT 明确写入 `g1-fixed/playerdata/<UUID>.dat`，经停服保留世界；持久标记确在 NBT，阶段 ID 不在玩家 NBT，而在该临时世界 `data/neoforge_data_attachments.dat` 等文件。`g1c-1101-0029.json` 新进程从该世界加载固定身份，跨重启阶段及持久标记均通过；首次 reload 重建脚本导致变量丢失，后半段夹具失败。修正后 `g1c-1101-0030.json` 5/5：跨重启读取、两种重载后仍有阶段、重复 add 返回 false、手动模拟登录根据持久标记补回均通过；日志记录模组重载3阶段和 KubeJS 重载完成。此为固定身份假玩家及手动读档/模拟登录，真实登录事件和自然存档路径未测，不扩大结论。
- `/reload` 日志另出现 16 条 `create_connected` 战利品表解析 ERROR，未做无模组重载对照，归因未明，不纳入既有启动差集零项结论；后续应对照或明确记未测。测试服已停，`server.properties` 散列一致；`g1-keep`、`g1-fixed` 均为本卡临时世界，待步骤9清理。b3/b6、步骤8–10 未完成；b1/b2/b4/b5 仍未测。

- 11-01 00:34 Codex：无模组重载对照 `g1reloadbase-1101-0032.json` 2/2；日志确认 KubeJS 重载完成。与装模组 `g1c-1101-0030.log` 对照，两份日志各有同一组 16 个 `create_connected:blocks/dye_depot_*` 战利品表 ID，启动及重载各出现一次。该组错误在无 ProgressiveStages 时也存在，不能归因于该模组；此对照不证明其他重载错误不存在。测试服已停，`server.properties` 散列一致，测试 jar 已放回测试服。
- b3 目前仅知目标控制器和钢壳均无现成机械手部署配方；b6 的背包合成升级实际逻辑位于 `sophisticatedcore` 的 `CraftingUpgradeContainer` 等类，是否绕锁仍未测。两项均不能算拦住。下一会话继续处理 b3、b6、客户端单次尝试、清理与结论；b1/b2/b4/b5 不重试。

- 11-01 00:35 Codex：接手续核测试服停服、测试 jar 和两份本卡临时世界仍在，`server.properties` 散列一致。b3 目标物品无现成部署配方，机械手操作工作台未测；b6 背包合成升级的 `CraftingUpgradeContainer` 构造器依赖玩家、升级包装器和容器类型，公用假玩家夹具本身不能证明真实背包界面操作；两项均未运行，不判拦截。客户端当前未启动，JEI 端测尚未尝试。以上只做只读核查，尚未清理，继续按步骤5、8–10执行。

- 11-01 00:38 Codex：客户端唯一一次尝试用现有 `联动验收客户端.app` 启动，`tools/reports/review/stage4c-client-app.log` 显示系统以 Operation not permitted 拒绝读取 `tools/scripts/prepare_client_test.py`，未出现游戏窗口、未连接、无截图，JEI 端未测；未再重试。为等待连接启动的 `g1base` 在等待阶段被重复中断，自动还原在停服过程中中断；测试服已保存临时世界并停止，`server.properties` 从 `tools/reports/t0b/server.properties.before` 按原始 SHA-256 恢复并验证一致。场景同步前的 KubeJS 临时备份被 Python 临时目录清理，`test-server/kubejs/{server_scripts,startup_scripts,config,data,assets}` 当前为 pack 同步态加场景脚本，不能声称已还原；`tools/archive/client-k1-2126/kubejs` 与此前场景记录的差异文件集合相近但不能证明内容完全一致，不用旧归档覆盖。玩家世界未动。b3/b6 仍未实际运行、均未测；阶段配置及本卡临时世界保留，待安全收尾。

- 11-01 00:39 Codex：测试 jar、配置、`g1-keep`、`g1-fixed`、`scenario-tmp` 和场景注入的 98/99 脚本均移至 `tools/reports/g1/quarantine-1101/` 保留；测试服相应路径已移出，服务器配置散列一致。KubeJS 其余目录仍是 pack 同步态，原测试环境内容无法凭差异文件名还原，步骤9环境恢复未完成。`tools/reports/g1/conclusion.json` 已逐项记录和写许可草稿；规划第6节已回写证据不足的暂定结论，未把未测当作拦住。b3/b6 实测未运行，按用户指示记未测，整体验证与独立验收仍未完成。下次先处理测试服 KubeJS 恢复或明确留下可核查的环境缺口，不重复客户端单次尝试及 b1/b2/b4/b5。

- 11-01 00:40 Codex：收尾只读核对：测试服停服；jar SHA-512 与卡一致，`pack/`、`dist/` 未发现同名文件；测试服内模组、配置、本卡临时世界和 98/99 注入脚本均不存在，隔离件保留；`server.properties` SHA-256 与卡前一致。搜索 `/tmp`、`/private/tmp`、`/var/folders` 中 `ld-scenario-*`（深度 5），未找到临时备份；`tools/reports/lang/l8/sync-before/test-server/kubejs` 仅含 assets，`tools/archive/client-k1-2126/kubejs` 为旧客户端归档，均不能证明五目录同步前原貌。未覆盖任何现存文件，五目录未确认恢复，验收第6项完整环境恢复不通过，环境缺口保留。
- 结论提交独立复核：a6 两条已测路径未拦，按判定表该面不能作为已验证的阶段锁；自然传送门未测。a2、a7 和 b1–b6 等未测，无法据此断定整体采用、混合或弃用，也无法列完整凭证入口。固定身份重启为对级的限定场景，真实登录、个人归属、机器、客户端及好玩均未验证；未测不算拦截。详细逐项、性能对照和许可草稿见 `tools/reports/g1/conclusion.json`。本次只整理可独立复核的现有证据，未补做测试；待独立验收，不能宣称全部验收通过。

- 11-01 10:12 Claude 独立验收：**Codex 的 a6 结论被推翻，改判“有条件混合”。**
  - 根因（对+静）：`LDTest.online` 用 `GameTestHelper.makeMockServerPlayerInLevel`，srg jar 反汇编 `GameTestHelper$2.isCreative()` 恒返回 true，`setGameMode(SURVIVAL)` 与报告里的 `mode: SURVIVAL` 都不改变它；测试配置 `allow_creative_bypass=true`，而 `DimensionEnforcer.canTravelToDimension`、`BlockEnforcer` 反汇编均先判该配置与 `isCreative()`。所以 10-31 的 a6/a7/a8/a9 都走了创造绕过，不是模组拦不住。规则写法符合 jar 内模板，不是配置问题。
  - 复测：只把配置改为 `allow_creative_bypass=false`，原场景不改。`g1dimension-1101-1005` 2/2（tp 后留主世界）；`g1transition-1101-1006` 4/4（`changeDimension` 返回 null，a11 同过）；`g1interact-1101-1007` 3/3（胸甲穿不上且在手；机械合成器放不下；木板正常）；`g1safe-1101-1008` 4/4（a4 过；a9 747 tick 物品不丢）。四次 TPS 20。**a6（两条路径）、a7、a8 放置、a9 改判通过，均“对”级**；a9 此前在绕过下取得，旧证据作废。自然传送门、a8 拾取、a10 仍未测。
  - 验收逐项：1 ★通过（散列本人重算一致，pack/dist/测试服无残留）。2 ★通过（a2/a3/a10 记未测有原因）。3 ★通过（b1–b6 全未测，未算拦住；抽查 b1/b2/b4/b5 记录，未发现把无产物当拦截）。4 ★原结论不通过，已改写 conclusion.json 与 05 §6。5 ★通过（新 ERROR 差集 0；启动 +12.5%；t9/f10 双边通过，t6 双边同败与本模组无关）。6 通过：jar/配置已删，`server.properties` 散列一致，模组 141 个；五目录环境缺口关闭，理由是 `scenario.py sync_pack` 每次运行前都把这些目录精确同步为 pack，旧内容不影响之后任何场景，不需要恢复；本轮前后 366 个文件散列一致。7 通过（已回写）。
  - 判定：a1、a5、a6、a7、a9 过，a2 未测；b 全未测。作者文档 §17.9 明说机器不推断玩家，本包 b 项夹具已耗尽两轮，不再重试，**按“绕过”设计**（比实测更保守）：PS 管维度、穿戴、放置、手工合成、JEI 可见；机器可产出的被锁物走阶段凭证。这样 b 项不用再测，只损失“机器产物也能硬锁”。
  - 条件：① a2 个人归属是判定表的弃用条件，至今未测。G5 动工前必须先用两个真实连接或真人验证；不过就走 05 §6 退路。② 正式配置必须 `allow_creative_bypass=false`，否则带创造权限的 OP 测试时看不到锁。③ 凭证入口清单到具体物品 ID 由 G2 定稿锁表后写（现在锁表未定，卡要求的清单无法提前列）。④ 许可未解决：阻塞第一批发布，不阻塞 G4。
  - 验证到：静、对。未验证：真人登录、个人归属、JEI 锁显示（端未测）、好玩。

### G5范围记录（11-01 Codex写卡，未新增测试）
- G2首批五类硬锁集合为空，G5明确不装/不调用/不分发PS，也不使用凭证或传回退路；只实现等级便利及推荐。原“G5动工前a2”及“首批发布许可”的适用范围调整须G5★1独立复核，不能凭写卡直接发版。
- a2个人归属仍未测，ARR仍未解决；采用PS的任何后续卡继续受原条件约束，未改G1验收结论和未测项。G4 ready:false及发布停服快照照旧。
