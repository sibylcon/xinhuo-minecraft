# XH6 猎场首两区
状态：🔄 11-14 Terra实施正式首两区 ｜ 档位：合并 ｜ 推荐：主程 ｜ 依赖：XH1/XH3、XH8已证服务、XH11已证使用端、P15d已证原生核心 ｜ 要起测试服：是
写入范围：`pack/kubejs/data/liandong/dimension/` 与 `dimension_type/`（新增猎场）、`pack/kubejs/data/liandong/worldgen/`（猎场设置）、`pack/kubejs/config/liandong_hunting.json`（新）、`pack/kubejs/server_scripts/xh_hunting.js`（新）、`pack/kubejs/config/liandong_menu.json`、`pack/kubejs/server_scripts/22_guild_ui.js`（猎场入口）、`pack/kubejs/data/`（猎场相关刷怪与掉落覆盖）、对应中文语言文件、`tools/scenarios/xh6.js`、`tools/reports/xh6/`、`tools/reports/costaudit/`；本卡；STATUS 自己那行；`docs/踩坑.md` 追加
执行模型：gpt-6.1-terra ｜ 建议推理强度：xhigh
独立复核者：gpt-6.1-sol/xhigh
顾问复审：11-13用户转交[main@06ff0f5](https://github.com/sibylcon/xinhuo-minecraft/tree/06ff0f57bb1d8bbd2e862558ec3a337959dcc049)真实回复，本次仅源码、差异及证据一致性复审，未重跑游戏场景。采纳仅使用P15b对应已证能力，神化真实生成、属性、掉落及跨区须补证，理由为探针自算档位不能证明区域隔离。

## 目标
新玩家能去猎场 I 真打怪、拿本阶装备与收入，二阶进入机制不同的猎场 II。借鉴 SkyBlock 分区冒险和可重复战斗，落实对标第 2 节进度、联动和重复可刷。玩家口吻「第一片猎场打熟了，升二阶后去第二片找新装备」。上线观察首次入场、死亡、撤离与回访。

## 约束
- 一维度十区为总架构，本卡只开放前两区；区域数据留扩展接口。每区单人可打，有安全落点和撤离通路，区间留缓冲，怪物、投射物、计奖均按来源区核。
- 区内难度固定，高阶陪玩不能改变低区生成与掉落。采用 P15b 已证的神化适配方案，未证的隔离入口先补证据；最高难度首领空间归后续卡。
- 自然生成至少一种正式结构并记录种子、定位与生成依据。两名玩家真实开启同一Lootr容器，各获独立合法奖励，重开不重复发奖。命令放置只作准备。
- 关闭旧材料来源前，先交新来源生存获取证据，XH10据此逐项切换。
- 怪物仅用 XH3 已核名单。血月只在猎场，主题与掉落服从区阶位，可主动撤离；资源和生存世界不触发。
- 入场权限、费用与领取奖励各核一次；费用读取 XH8 的服务配置，尚未完成时允许本地测试准备，整段验收必须走真实支付。原料与装备使用限制读 XH11。
- 分开记录亲手击杀、自动击杀和购买来源；精英核心不得被刷怪笼与无人设备替代。预生成与容量由M1发布卡核QA-001-M1。

- P15b两轮生成探针均未形成可用生成事件，区内神化生成、掉落与跨区隔离尚未证实。先补候选实证后实施对应区规则，玩家各自档位可写只证明写档能力。原架构继续保留，重大替代另交顾问，本卡验收标准沿原要求。

## 线索
- P15 结论第 3 节确认神化按最近玩家生成、按战利品上下文计掉落的风险，P15b只证明候选入口，正式I–II区的多人隔离、强度和奖励由本卡负责。
- 本次读 22 第 4、13 节，J01 要求首段必须进入猎场；22c Q2 已裁定一维度分区。

## 交付
- 猎场 I–II、装备与掉落、血月区内规则、安全进出和结算证据。
- 停止线为两个区域完整可玩，后八区按 M2/M3 接续；不预造空区域和空奖励。

## 验收
1. ★`tools/scripts/remote.sh scenario xh6` → 一阶玩家真实进入、攻击、拾取，得到本阶奖励后安全回家；隔离夹具预设一阶/二阶分别核二区拒绝/放行，二阶可真实战斗。XH7接真实晋升联动，XH12走完整旅程。
2. ★同场景双玩家异阶同场 → 生成、掉落不随陪玩者变档，跨界引怪或攻击不多发奖励；血月不影响生存与资源世界。
3. ★真实结构生成与Lootr双人开箱 → 各人独立奖励，回访不重复发奖，记录正式区迁移材料的生存获取证据供XH10切换。
4. `tools/scripts/remote.sh scenario spawndump` → 产物归档 costaudit；`python3 tools/scripts/datacheck.py` → 刷怪与掉落阶段无新增未解释问题。

## 断点核实
核对本卡交付文件、执行记录和场景结论；已写源而无结果时先核现状再继续，沿用已有改动。

## 执行记录

## 顺手发现

## 验收记录

## 11-14持续目标激活

Sol裁定按P15d现已独立实跑的生成、精英延迟、地面原生宝石和替身继承接口开始正式首两区实现。原生概率、冷却、自然生成及正式区集成仍据实取证；它们与完整M1状态继续保留。技术源由熟悉接口的Terra/xhigh实施，Sol/xhigh独立亲跑，阶段内连续修正与集成。

本批写入范围由以下边界展开完整文件清单并留哈希后开工：pack/config/xinhuo_region.json；pack/kubejs/config/liandong_hunting.json；pack/kubejs/config/liandong_services.json（只绑定既有两路目的地与启用状态，价格/折扣保持既有源）；pack/kubejs/server_scripts/xh_hunting.js；pack/kubejs/server_scripts/xh_trial.js（接真实探索与最终凭证）；pack/kubejs/server_scripts/xh_research.js（只更新已有末段试炼提示）；pack/kubejs/data/liandong/dimension/hunting.json、dimension_type/hunting.json、worldgen/下猎场专用新文件；pack/kubejs/data/minecraft/tags/worldgen/biome/has_structure/下猎场新增引用；pack/kubejs/data/liandong/loot_table/hunting/；pack/kubejs/data/minecraft/loot_table/chests/下本次选定结构的精确表；pack/kubejs/data/enhancedcelestials/内猎场专用维度设置；tools/scenarios/xh6.js、xh6_review.js（Sol）；tools/reports/xh6/、tools/reports/costaudit/本批生成产物。真实需写的资源名先列入本卡报告，已有整文件若被他人认领须协调。22_guild_ui、经济事务、Java源码和jar由Sol保管，本批复用现有旅行页自动列出服务，暂时只读。

实现沿一维度十区接口、只开I/II，区ID固定hunting_1/hunting_2，原生tier按22b第14的1–2阶映射均为HAVEN，引用唯一配置边界。I用XH3近战候选、II用其远程候选，区间缓冲、安全落点与合法撤离可见。资格、跨区伤害/战利品按实际来源核；新来源尚未实证时既有家园供料继续服务。服务只按XH8已报价路线收费，基础回家与已有传送便利沿现行行为。正式结构自然生成与双人Lootr合法独立奖励保留原验收，资料依据用实际jar；必要数据优先复用现成世界生成与模组机制。

探索从真实生存玩家进入I并实际离开安全落点、走到战斗探索区域建立本人证据。用服务器已接受的移动/行走统计和实际位置核验，传送坐标本身只完成入场。XHTrial完成仍要求既有三次自然僵尸有效贡献及此独立探索凭证，购买/拾取不代替。判据技术落地写清楚，资格持久化、重登与一次性晋升集成沿XH7，不用预设条件充当自然闭环。按维度/区域限量采样，新增tick逻辑说明数据途径的具体缺口及频率，性能留QA-001。

测试机由当前队列协调，先准备源与数据，完整语法/JSON/注册表核查后再合批起服；空服动作、实际自然生成、准备资源的功能场景、无供料的自然旅程各按真实边界记。旧失败无新证据不复跑。费用未知，需扩Java接口或其它共享文件时给精确缺口交Sol合并，用户无需技术选择。

- 技术资源路径补齐为pack/kubejs/data/liandong/enhancedcelestials/lunar/dimension_settings/hunting.json与pack/kubejs/data/liandong/tags/worldgen/structure/hunting_ruin.json。为减少纯路径纠错往返，本批可在liandong命名空间新建文件名hunting*或xh_hunting*的猎场专用数据资源，先登记完整路径/哈希到认领报告，已有文件与其它命名空间仍按原范围互斥。
- Sol已按配置原约束将首晋规则ID升至xh1:promotion_2_v2，数字条件保持；该完整共享文件由Sol保管，证据见tools/reports/xh7/规则升级.json。新真实探索与付费凭证按新规则签发，旧本地支付夹具记录仅作技术历史。

- 神化原生维度类型规则精确补入pack/kubejs/data/apotheosis/data_maps/dimension_type/invader_spawn_rules.json，replace:false且本批仅添加liandong:hunting键，复用原数据映射合并机制；原维度键继续沿原资源。实际原生精英候选可在liandong猎场专用资源下登记后实现。

- 11-14 Sol复核权威22b第14、22a五档映射和22c Q2，纠正本批先前I=HAVEN/II=FRONTIER的工程指令。正式首两区均HAVEN，近战/远程机制区别保持；既有FRONTIER测试作为准备的跨档适配能力证据保留，正式二区按正确档位重测。此修正沿用现行设计，不提升玩家成长速度。

- Sol接手地表移动两次夹具止线，使用tools/scenarios/xh6_review.js独立处理原生teleport确认及完整场景亲跑，原两份失败报告保留。Terra/xhigh追加独立自然刷怪专项，范围tools/scenarios/xh6_natural.js、tools/reports/xh6/自然刷怪*.json。原生夜晚/难度与二区资格可作准备，但不得命令生成实体或调整出生概率；监听NATURAL与实际实体/来源，短窗无怪据实未证。该项由Sol独立核实，仍非无供料自然旅程。

- 11-14 Sol/xhigh独立xh6_review二轮48/48，含地表100tick步行、生产首开绑定、双人Lootr不重领、188GLM/28遗物43配置核验、两区付费/攻击/越界和原家返回。首轮发现ResourceKey.equals生产异常由Terra修复再过；详tools/reports/xh6/独立结论.json。自然刷怪/真实旅程与完整日志差集仍待，服务保持关闭。

- 自然观察两轮夹具止线后，Sol接手tools/scenarios/xh6_natural_review.js：原生重登把GameTestHelper$2（isCreative恒true）换成普通ServerPlayer，逐人记录生存/区位/连接，保留原NATURAL→Join→世界实体断言。此前二号开箱/二区样本同属匿名子类，需在xh6_review给第二人重登并补显式非创造断言后复验，旧48项保留能力边界。

- Sol普通双人复验0701在旧通用出生反证停：二区骷髅事件确已允许，但同tick空间索引未见。保留原失败，依既有实体索引可见性线索将原生spawn准备与查询分阶段，冻结已出生对象AI防观察间移动，仍按原范围/UUID和原取消断言，补返回对象/位置/移除原因分量后唯一针对性复跑；普通双人Lootr仍待本轮。

- 11-14 08:12 Sol在本地配置启用两路服务，保持50/75基础费用、0/1阶资格、两区HAVEN与原152模组。普通双人生存Lootr针对性复验和自然旅程继续，旧出生夹具失败保留；本地可玩入口开放不作为整卡验收完成。

- Sol/xhigh亲跑普通双人生存回归45/45（0828报告、9e2包），真实服务已启用、双人首开/取空不重领、付费往返与来源限制均过，原出生断言经真实tick与对象引用纠正亦全过。详tools/reports/xh6/独立结论.json新增本轮；旧48/自然怪9沿用，准备物资不计自然闭环，单次20TPS不计QA。
