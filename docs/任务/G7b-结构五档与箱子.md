# G7b 结构五档与箱子分档
状态：⬜ ｜ 档位：合并验收 ｜ 调度器数据 ｜ 依赖：无 ｜ 进 1.0.14 批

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
6. 写 `tools/scenarios/g7b.js`：用 `server.reloadableRegistries` 确认 5 个表可解析、标签条目解析不报错；在 `tier_3` 内结构的一个坐标放箱子走一次 loot 上下文（放不到就降级为只核表与条件，记「静」）。

## 验收
★ `structure_tiers.py` 无缺漏、`datacheck.py` 全过；★ `scenario.py g7b` 全过；★ 暮色未进标签、无 ID 改动。好玩未验证。

## 边界
不改结构生成、不动暮色进度、不改 Lootr；只写列出的文件。

## 断点核实
`ls pack/kubejs/data/liandong/tags/worldgen/structure/`；`wc -l docs/改造/结构分档表.tsv`。

## 执行记录

## 验收记录

### 11-02 执行记录（未完成）
- 已从模组与原版 jar 清点 327 个不同结构 ID，写入分档表；按名称判断的危险度均为暂定。暮色 21 个记录为 2 档并排除标签。其余五档依次 99、93、46、51、17 个。脚本负责检查缺漏、重复、无效档位并生成标签；按要求未运行该脚本。
- 已写 0、2、3、4 档奖励表，尚未注册修改器。0 档引用现有 `liandong:quench/layer_1_chest`：该表实际是神秘废金属，不是卡片所称地图碎片。
- 源目录 `pack/kubejs/data/liandong/` 未找到 `layer_1_pages` 修改器或 `liandong:pages/black_pine` 表；`test-server/` 有旧文件，但它不是游戏源，不能以旧产物补回。故 1 档奖励表、五个修改器和场景尚未完成，旧 `layer_1_scrap` 保持不变，重复注入未验证。箱子路径筛选条件及游戏内解析未验证。
- 静态自检：分档表 ID 无重复，五档标签和表逐项一致、暮色未进入标签；新增 JSON 可解析，脚本 Python 语法可解析。未运行 `structure_tiers.py`、`datacheck.py`、`scenario.py g7b`，未起服；游戏内效果与好玩未验证。
- 后续需先由总监确定 1 档层页的有效来源及 0 档地图碎片与现有废金属之间的差异，再完成注入、排重和场景。新增奖励表尚未接入，不会单独产生掉落。
