# G7b 结构五档与箱子分档
状态：✅ 11-03 随 1.0.14 上线，K17 合并验收通过（11-03 Claude 校正旧状态行） ｜ 档位：合并验收 ｜ 调度器数据 ｜ 依赖：无 ｜ 进 1.0.14 批

## 目标（玩家 30 分钟内能感到什么）
路边小屋开出基础料，闯大牢能开出明显更好的东西；越危险的地方回报越高。

## 借鉴（好玩三问）
① Terraria／SkyBlock 按区域分奖励档。改动：不锁结构，只分奖励。② 「那座大塔的箱子值得打。」③ 不读说明：开箱就感到差距。

## 需读
`docs/改造/05-角色等级主线总规划.md` 9.1；`pack/kubejs/data/liandong/loot_modifiers/layer_1_scrap.json`；`pack/kubejs/data/neoforge/loot_modifiers/global_loot_modifiers.json`。

11-02 Claude 已核：`test-server/mods/*.jar` 里 `data/*/worldgen/structure/*.json` 共 294 个，`nova_structures` 96、`dungeons_arise` 40、`born_in_chaos_v1` 31、`terralith` 28、`twilightforest` 21、`cataclysm` 15、`bettermineshafts` 13。未覆盖原版结构时要补 `minecraft:` 全部结构（原版 jar `tools/client-test/versions/1.21.1/1.21.1.jar`）。下列 JSON 未运行。STATUS、任务板不碰。

## 步骤
1. 写 `tools/scripts/structure_tiers.py`：从上述 jar 列全部结构 ID，读 `docs/改造/结构分档表.tsv`（ID、档、理由），缺条或多条即报错退出。
2. 写 `docs/改造/结构分档表.tsv`，每个结构一行。规则按 05 第 9.1 节；05 未提到的按名称危险度判，`nova_structures`、`born_in_chaos_v1` 小型归 0–1、大型归 2–3；`twilightforest` 全部 2 且不进箱子改造（第 3 步排除，保留其原生链）。
3. 脚本生成 `pack/kubejs/data/liandong/tags/worldgen/structure/tier_0..4.json`，`replace:false`，每条 `{"id":…,"required":false}`，排除暮色。
4. 新建 `loot_table/tier/tier_0..4.json` 与 `loot_modifiers/tier_0..4.json`（`neoforge:add_table`，条件为 `minecraft:location_check` + `predicate.structures:"#liandong:tier_N"` + 只对 `chests/` 路径），并注册到 `global_loot_modifiers.json`。内容：tier_0 现有 `layer_1_scrap` 所用地图碎片；tier_1 接现有层页表；tier_2 `irons_spellbooks:arcane_essence` 4–8、`apotheosis:gem_dust` 4–8（各 50%）；tier_3 `irons_spellbooks:magic_cloth` 1–2、`create:precision_mechanism` 1（各 40%）；tier_4 `minecraft:netherite_upgrade_smithing_template` 1（30%）、`mekanism:alloy_reinforced` 2–4（50%）。
5. 原 `layer_1_scrap` 与 `layer_1_pages` 的按表 ID 注入保留到确认无重复：若同箱双发，移除旧 modifier 中与 tier 重叠的表 ID，记录差异。
6. 写 `tools/scenarios/g7b.js`：保留五档奖励表、结构标签与修改器检查。11-02 Claude 按 AGENTS 第 7 节 1a 决定：移除世界内定位、放箱、解包及对应动态断言，箱子效果记「静」，交 1.0.14 发布卡冒烟，不再改夹具。

## 验收
★ 数据由调度器在主机运行 `structure_tiers.py` 核无缺漏、`datacheck.py` 核引用；★ 世界内箱子效果按 11-02 的 1a 决定记「静」，交 1.0.14 发布卡冒烟；★ 暮色未进标签、无 ID 改动。本轮未运行 `scenario.py g7b`，剩余原生标签/表/条件检查的运行效果未验证，不声称场景全过。好玩未验证。

## 边界
不改结构生成、不动暮色进度、不改 Lootr；只写列出的文件。

## 断点核实
`ls pack/kubejs/data/liandong/tags/worldgen/structure/`；`wc -l docs/改造/结构分档表.tsv`。

## 执行记录

### 11-02 退回复修与 1a 降级落实
- 依据：Claude 已决定场景 4 轮均卡在脚本运行环境，按 AGENTS 第 7 节 1a 降级。本轮已删除真实结构定位、放箱、解包、同坐标档位/旧注入避让/追加数量检查及相应夹具清理；不再让该段夹具失败阻塞本卡。世界内箱子效果记「静」，实际开箱追加、最高档命中与旧注入不重复交 **1.0.14 发布卡冒烟**，当前均未验证。
- `structure_tiers.py` 的 `is_chest` 新增两类排除：路径首段为 `inject` 的注入表，以及 `apotheosis:chests/spawner_*` 的 RogueSpawner 方块掉落表。继续保留嵌套 `chests` 路径、`irons_spellbooks:chests/citadel/spawner_reward` 与 `irons_spellbooks:chests/ice_spider_den/spawner_reward` 这类真箱子表。
- 五份 `tier_0..4` 修改器白名单均从 537 项修正为 **496 项**：只删除 2 个 Apotheosis 刷怪笼表、30 个 Artifacts 注入表和 9 个 Sophisticated Backpacks 注入表；顺序、其他条件、奖励表引用不变。旧记录中「已排除实体/方块表」的结论不完整，本轮补上上述排除。tier 标签、分档 TSV、奖励表内容、旧修改器及全局注册均未改。
- 场景保留标签/奖励表/修改器检查，增加 `apotheosis:chests/spawner_brutal` 与 `artifacts:inject/chests/abandoned_mineshaft` 两个拒绝反例；剩余辅助函数仍为首次使用前赋值的 `var xxx = function(...) {...};`。
- 实际静态自检通过：`node --check tools/scenarios/g7b.js`、Python AST 语法解析、`git diff --check`；对照 HEAD 核实五份修改器仅删除指定的 41 项，496 项白名单各自无重复且五档一致，暮色未混入，正常箱子与两条铁魔法 `spawner_reward` 保留；确认动态箱子夹具及其断言已移除。证据仅「静」。
- 本轮按用户指令未运行 `structure_tiers.py`、`datacheck.py`、`scenario.py g7b`，未重跑生成器、未连服务器、未起服、未提交，未改 STATUS 和任务板。数据由调度器在主机运行前两项把关，修改后的正式脚本结果尚未取得；不能把语法自检或上一轮复核结果当作本轮场景通过。Lootr 图形体验、长期收益和好玩仍未验证。

## 验收记录

以下为历轮记录，涉及待主机运行或动态箱子验证的旧安排，以本卡上方「退回复修与 1a 降级落实」为准。

### 11-02 执行记录（未完成）
- 已从模组与原版 jar 清点 327 个不同结构 ID，写入分档表；按名称判断的危险度均为暂定。暮色 21 个记录为 2 档并排除标签。其余五档依次 99、93、46、51、17 个。脚本负责检查缺漏、重复、无效档位并生成标签；按要求未运行该脚本。
- 已写 0、2、3、4 档奖励表，尚未注册修改器。0 档引用现有 `liandong:quench/layer_1_chest`：该表实际是神秘废金属，不是卡片所称地图碎片。
- 源目录 `pack/kubejs/data/liandong/` 未找到 `layer_1_pages` 修改器或 `liandong:pages/black_pine` 表；`test-server/` 有旧文件，但它不是游戏源，不能以旧产物补回。故 1 档奖励表、五个修改器和场景尚未完成，旧 `layer_1_scrap` 保持不变，重复注入未验证。箱子路径筛选条件及游戏内解析未验证。
- 静态自检：分档表 ID 无重复，五档标签和表逐项一致、暮色未进入标签；新增 JSON 可解析，脚本 Python 语法可解析。未运行 `structure_tiers.py`、`datacheck.py`、`scenario.py g7b`，未起服；游戏内效果与好玩未验证。
- 后续需先由总监确定 1 档层页的有效来源及 0 档地图碎片与现有废金属之间的差异，再完成注入、排重和场景。新增奖励表尚未接入，不会单独产生掉落。

### 11-02 接续执行记录（实现完成，运行未验证）
- 已解决上一轮奖励来源断点：现行源 `pack/kubejs/config/liandong_menu.json` 的 1.0.10 更新说明明确写「去掉旧铆钉、残页草图和同行故事线」；源内不存在层页表、配置和修改器是当前版本事实，不是漏同步。旧测试产物仍含旧 NPC 和旧配方提示，不回填旧产物、不复活旧故事线。
- 与步骤 4 的差异：0 档按现行 `layer_1_scrap` 的实际引用复用 `liandong:quench/layer_1_chest`，即 50% 产出神秘废金属 1–3，不称地图碎片；1 档按 9.1 的「早期附魔」改为 40% 产出一本以 5–15 级附魔的书，直接写入 `tier_1`，不引用不存在的层页表。理由：废金属已接现行淬炼，附魔书能立即强化装备；不让已移除的故事物品成为新奖励。此项替代已实施，属于需发布卡复核的设计差异，效果及好玩未验证。
- 保留上一轮 327 行结构分档及标签、0/2/3/4 档表；暮色 21 个结构仍列 2 档且排除箱子改造。补齐五个 `neoforge:add_table` 修改器及全局注册，原有注册保留、每档只注册一次。2/3/4 档数量和概率维持任务要求。
- 箱子筛选：当前 NeoForge `LootTableIdCondition` 比较完整 `ResourceLocation`，不支持通配符；故从原版/模组 jar 与 pack 汇总 537 个路径中含完整 `chests/` 段的现存表，以 `minecraft:any_of` 精确白名单筛选，兼容 `betterdungeons:skeleton_dungeon/chests/common`。排除暮色命名空间、实体/方块表与 `tier/` 奖励子表，避免给非箱子发奖或递归。
- 重叠排重：每档加原生 `minecraft:location_check`，低档额外排除更高档位置，重叠结构仅命中最高档。旧 `layer_1_scrap` 的 8 个目标表、原引用及注册全部保留，追加「五档结构以外」条件；表 ID 不整条删除，以免丢失没有结构登记的地牢奖励。五档内由分档奖励接管，五档外保留旧废金属；`layer_1_pages` 源内不存在，未新增旧修改器。运行去重未验证。
- `structure_tiers.py` 补核箱子白名单、五个修改器条件与最高档避让、全局唯一注册、奖励池存在及旧注入避让；仍负责核对结构全集、分档缺漏/重复/额外项，并生成排除暮色的五档标签。本轮未运行该脚本。
- 已写 `tools/scenarios/g7b.js`（未运行）：通过 `server.reloadableRegistries` 取五档表、128 次抽样检查产物/数量；原生注册表解析标签并排除暮色，原生 codec 解析条件，区分箱子/实体/方块/暮色/子表。限定半径寻找 3 档结构片段内坐标，放真实箱子解包，并用同坐标真实箱子表抽样覆盖全局注入、唯一档位与旧注入避让；找不到合适坐标只降级该箱子项为「静」，解析或掉落失败不降级。临时箱子在 finally 还原，不改生产脚本。
- 本轮实际自检：Python AST 解析、`node --check tools/scenarios/g7b.js`、`git diff --check` 均通过；新增 JSON 可解析；分档 ID 无重复且与五档标签逐项相符；五份 537 项箱子白名单均无重复/暮色/非箱子路径，全局每档恰好注册一次。证据级别仅「静」。未执行 `structure_tiers.py`、`datacheck.py`、`scenario.py g7b`，未连服务器、未起服、未提交，未改 STATUS 和任务板。
- 留给调度器：按用户指定运行上述三个命令；运行证据、真实箱子注入、Lootr 图形体验、长期收益和好玩均未验证。发布卡复核上述奖励替代后再决定合并，本卡未标已验收。

### 11-02 场景报错续修（静态自检通过，待主机运行）
- 本轮输入为 Claude 主机反馈：`tools/scenarios/g7b.js` 抛 `TypeError: read is not a function`。前两轮场景因调度器缺 Java 未真正运行，不计为场景通过证据。
- 源码中第一次 `read(...)` 在 `try` 块内的 `function read` 声明之前；结合主机报错，判断为运行引擎未在此处按预期提升块内函数声明。本轮改为先执行 `var read = function(path) { ... };`，再读取全局修改器，消除对该提升行为的依赖。修复运行效果未验证。
- 仅修改场景的读取函数初始化顺序；既有结构分档、tier 标签、loot 数据、抽样次数和验收断言均未改。未修改 STATUS 和任务板，未提交、未联网、未起服、未重跑生成器。
- 实际验证：`node --check tools/scenarios/g7b.js`、`git diff --check` 均退出 0。证据仅「静」，不能据此宣称服务端场景全过。
- 按本轮用户指令，未运行 `python3 tools/scripts/structure_tiers.py`、`python3 tools/scripts/datacheck.py`、`python3 tools/scripts/scenario.py g7b`；三项由调度器在主机执行。五档表运行解析、真实箱子注入及本次修复后的完整场景结果仍为「未验证」，保留待验证状态。

### 11-02 第4轮续修（函数声明已修，待主机运行）
- 本轮输入为 Claude 主机反馈：`TypeError: key is not a function`；Claude 已定位为 Rhino 不提升 `try` 块内函数声明，与上一轮 `read` 同因。该反馈不作为场景通过证据。
- 已将 `try` 块内剩余全部 6 个函数声明 `key`、`params`、`context`、`decode`、`accepts`、`counts` 改成 `var xxx = function(...) { ... };`，均在首次调用或传作回调前初始化；`params` 先于 `context`、`context` 先于 `accepts`。上一轮的 `read` 保持显式初始化，文件中不再有具名函数声明。
- 本轮只改上述声明形式和对应结束分号，未改函数体、场景断言或抽样次数；tier 标签、loot 数据和分档脚本均未改。未修改 STATUS 和任务板，未联网、未起服、未提交、未重跑生成器。
- 实际自检：`node --check tools/scenarios/g7b.js`、`git diff --check` 均退出 0；检索全部 `function` 并复核差异，现有 7 个辅助函数均为先赋值后使用。证据仅「静」，Rhino 运行效果及完整场景全过仍为「未验证」。
- 按用户指令未运行 `structure_tiers.py`、`datacheck.py`、`scenario.py g7b`，交调度器在主机验证。尚无修复后的运行输出，未臆测新失败或删减检查项；若主机后续反馈仍为夹具问题，按本轮指令与 AGENTS 第 7 节 1a 将对应项记录为「静」并移出场景，数据侧由前两项检查兜底，不再修夹具。
