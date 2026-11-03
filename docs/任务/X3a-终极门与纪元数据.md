# X3a 终极门与第一纪元数据
状态：✅ 11-03 随 1.0.14 上线，K17 合并验收通过（11-03 Claude 校正旧状态行） ｜ 档位：合并验收（发布由 1.0.14 发布卡把关）｜ 调度器数据 ｜ 依赖：X2 ☑、PX3 ☑ ｜ 进 1.0.14 批，与 X2 同版

## 目标（玩家 30 分钟内能感到什么）
集齐四线材料能合出一颗终极门珍珠，开门连打三个灾变首领；打赢掉一件换打法的纪元遗物。对标 `docs/SkyBlock对标.md` 的首领支柱。

## 借鉴（好玩三问）
① Hypixel Dungeons 的终局首领与《命运》单件异域，均有大量玩家长期在玩。改：三首领连战不堆血，遗物一次只生效一件。② 「把四条线的货凑齐开门，打下来换一件新打法。」③ 不读说明：打不过就是打不过，配方在 JEI 里。

## 取舍（11-02 Claude 定）
- 解决总设计第 13 节与 05 第 11.2 节的冲突：**是两件东西**。纪元遗物（本卡）由当期门掉落，约 8 周换期，是循环。纪元薪火（G10）由五件源器合成，是阶 6 永久毕业物；合成后菜单顶格由它接管，不随纪元换。
- 奖励归属只用门自身机制：一颗珍珠掉一件，放在地上，几人分就开几次门。不写在场/伤害判定脚本，人多打不快靠灾变伤害桶（总设计第 14 节第 8 条的取舍）。
- 只有一期，「往期复刻」「高压档」等第二纪元换期卡再做；本卡只把换期需要的数据位留好。
- 物品属性走 Curios 数据组件，不写 tick 脚本。

## 需读
`docs/改造/X3预研.md` 第 1、3 节；`pack/kubejs/data/liandong/gateways/boss_ignis.json`；`pack/kubejs/data/liandong/recipe/gateways/boss_ignis.json`；`pack/kubejs/startup_scripts/00_components.js` 前 10 行。

## 步骤
1. `pack/kubejs/startup_scripts/00_components.js` 的物品注册加 `event.create('epoch_relic_1').displayName('初纪遗物·烬心').texture('minecraft:item/nether_star').maxStackSize(1)`，物品 ID 为 `kubejs:epoch_relic_1`。
2. 新建 `pack/kubejs/data/liandong/gateways/epoch_1.json`：格式抄 `boss_ignis.json`，`waves` 三波依次 `cataclysm:ancient_remnant`、`cataclysm:maledictus`、`cataclysm:ignis`，每波 `max_wave_time:6000`、`setup_time:200`；`rules.lives:3`，其余 rules 与 failures 照抄；`rewards` 为 `gateways:stack` 的 `kubejs:epoch_relic_1` ×1（带下一步的组件）、`apotheosis:gem_dust` ×16、`gateways:experience` 4000/100。
3. 遗物组件（未运行）：`curios:attribute_modifiers`，`slot:"epoch_relic"`，四条：`minecraft:generic.max_health` -0.2、`minecraft:generic.attack_damage` +0.2、`irons_spellbooks:spell_power` +0.2（这三条 `add_multiplied_total`），`minecraft:generic.movement_speed` +0.1（`add_multiplied_base`）。门 `stack` 里组件写法按 jar 自查；失败一次即按 Curios jar 的 `CurioAttributeModifiers` 编码改。
4. Curios 单槽（未运行，size 字段以 jar 为准）：`pack/kubejs/data/curios/curios/slots/epoch_relic.json`、`pack/kubejs/data/liandong/curios/entities/player.json`、`pack/kubejs/data/curios/tags/item/epoch_relic.json`，内容见预研第 3 节，物品填 `kubejs:epoch_relic_1`。
5. 新建 `pack/kubejs/data/liandong/recipe/gateways/epoch_1.json`：抄 `boss_ignis.json` 配方，pattern `["TMT","FCF"," M "]`，T=`create:precision_mechanism`（科技）、M=`irons_spellbooks:arcane_ingot`（魔法）、F=`farmersdelight:steak_and_potatoes`（烹饪）、C=`cataclysm:ignitium_ingot`（战斗），产物门珍珠组件 `liandong:epoch_1`。合计 7 件，不到四位数约束。
6. 新建 `pack/kubejs/config/liandong_epoch.json`：`{"schema":1,"说明":"换期只改本文件和对应门、配方","epoch":1,"name":"初纪","gate":"liandong:epoch_1","relic":"kubejs:epoch_relic_1","key":[{"id":"create:precision_mechanism","count":2,"line":"科技"},{"id":"irons_spellbooks:arcane_ingot","count":2,"line":"魔法"},{"id":"farmersdelight:steak_and_potatoes","count":2,"line":"烹饪"},{"id":"cataclysm:ignitium_ingot","count":1,"line":"战斗"}]}`。
7. 新增语言键（物品说明一句：「改打法：更脆，也更狠。一次只生效一件。」）放现有 liandong 语言文件。跑 `python3 tools/scripts/datacheck.py` 看 0 问题。

## 验收
★ datacheck 0 问题；★ 配方产物 gateway 指向存在的门；★ 三波实体与预研 ID 一致；配置与配方四料一致。世界内门战斗未测，交发布卡冒烟。

## 边界
不改 `cataclysm-common.toml`、不动野外首领、不碰账本和菜单（X3b）、不做往期复刻与高压档。

## 断点核实
`git log --grep='X3a'` 与文件是否存在。

## 执行记录
### 第 2 轮（11-02，Command Code）
- 上一轮（deepseek）已写出全部 8 个文件并提交 fe2e53e，但会话在写 `tools/reports/ai/X3a/结果.md` 前到达轮次上限（退出码 8）。本轮逐文件核对内容均符合卡面，未再改动源文件。
- 「未运行」项 jar 自查（javap，JDK 在 tools/temurin-21）：
  - Curios 9.5.1 `CurioAttributeModifiers` 编码：顶层 `modifiers`（列表）+ `show_in_tooltip`（可选，默认 true）；Entry 字段 `type`+`slot`，修饰符本体走原版编码，字段为 `id`/`amount`/`operation`——与 `epoch_1.json` 奖励组件写法一致（对照证据：twilightforest `data/twilightforest/twilight/travellers_modifiers/swift_swim.json` 实际同构写法）。
  - `irons_spellbooks:spell_power` 属性存在（jar `AttributeRegistry.class` 字符串 `&attribute.irons_spellbooks.spell_power`）。
  - CuriosSlotManager 字节码确认 slots JSON 读取 `size` 字段，`size:1` 有效。
  - Gateways `Reward$StackReward` 直接持有原版 `ItemStack`，原版编码支持 `components` 字段，奖励带组件写法有效。
- 全部 7 个 JSON 经 python json 解析合法；`00_components.js` 注册行风格与现有条目一致；lang 仅追加一行未覆盖既有键。
- `datacheck.py` 由调度器在主机统一跑（本环境不跑）；世界内门三连战、遗物装备效果未测（交发布卡冒烟）。
- 验收：★ 静态自检通过（待 datacheck 佐证）；配方产物指向 `liandong:epoch_1` 且该门文件存在；三波实体与预研 ID 一致；配置与配方四料一致（科技 2/魔法 2/烹饪 2/战斗 1，合计 7 件）。

### 第 3 轮（11-02，Command Code，复核退回修复）
- 复核两项玩家可见问题均已修复：
  1. `zh_cn.json` 补 `"liandong.epoch_1": "初纪·终极门"`。用 javap 证实（GatewaysToEternity 5.1.0 `GatePearlItem.getName`）：珍珠名 = `Component.translatable("gateways.gate_pearl", 门ID.replace(':','.'))`，实参是可翻译组件，故键名确为 `liandong.epoch_1`。
  2. `epoch_1.json` 遗物奖励 stack 的 `components` 内加 `minecraft:lore`，值为 `{"translate":"item.kubejs.epoch_relic_1.desc","italic":false}`，说明文字有显示入口（1.21.1 原版 lore 组件编码为文本组件列表）。
- 两文件 python json 解析合法；`datacheck.py` 仍由调度器在主机跑；世界内门三连战、遗物装备效果未测（交发布卡冒烟）。

### 第 4 轮（11-02，Command Code，复核退回修复）
- 复核发现缺少 `"curios.identifier.epoch_relic": "纪元遗物"`，本轮仅在 `pack/kubejs/assets/liandong/lang/zh_cn.json` 补入该键，用于 Curios 界面的槽位名。
- zh_cn.json python json 解析合法；仅改此一个文件。`datacheck.py` 由调度器在主机跑；世界内门三连战、遗物装备效果未测（交发布卡冒烟）。

### 第 5 轮（11-02，Codex，修复校验退回）
- 根因：调度器上一轮校验失败，`00_resource_overrides.js` 的 `namespaceOf` 不接受 `curios.*` 前缀；直接将 Curios 翻译键放入 `liandong/lang/zh_cn.json` 会在资源生成阶段报错。
- 将 `curios.identifier.epoch_relic` 从整合通用语言表移至 `lang_override/zh_cn.json` 的 `curios` 命名空间。生成脚本会把该覆盖表按命名空间直接合并，产出 `curios:lang/zh_cn.json`，无需扩展任务外生成逻辑。
- 自检：只读核对资源生成脚本的命名空间合并路径；受影响 JSON 语法及生成脚本离线输出未运行，`datacheck.py` 按要求交调度器执行。世界内门战斗、遗物装备效果未测，交发布卡冒烟。
- 仅语言资源位置修正，其余任务源文件承接上一轮内容；调度器失败回执指出的键已不再经通用表解析。

### 第 6 轮（11-02，Codex，复核退回修复）
- 在 `pack/kubejs/assets/liandong/lang_override/zh_cn.json` 的 `curios` 命名空间补入 `"curios.modifiers.epoch_relic": "佩戴纪元遗物时："`，用于 Curios 遗物属性提示标题；`curios.identifier.epoch_relic` 仍用于界面槽位名。
- 复核方实际读取 Curios 9.5.1 jar，核实 `ClientEventHandler.onAttributeTooltip` 使用 `curios.modifiers.<slot>`，`CurioSlot` 使用 `curios.identifier.<slot>`。复核方只读内存运行 datacheck，0 错误；本执行轮未重跑校验器。
