# XH5 前期技能与双魔法成长
状态：✅ 11-13 17:25 顾问补修独立复核及Sol终核；候选节奏待实录 ｜ 档位：独立 ｜ 推荐：主程 ｜ 依赖：XH4功能与预算独立复核 ｜ 要起测试服：是
写入范围：`pack/kubejs/config/liandong_skills.json`、`pack/kubejs/data/liandong/puffish_skills/`、`pack/kubejs/server_scripts/24_skills.js`、`pack/kubejs/server_scripts/25_skill_feedback.js`、`pack/kubejs/server_scripts/27_level.js`（技能来源接入）、`pack/kubejs/server_scripts/28_arcane.js`、`pack/kubejs/config/liandong_level.json`、`pack/kubejs/config/liandong_economy.json`（旧arcane订单分类）、`pack/kubejs/server_scripts/20_economy.js`（活动技能白名单）、`pack/kubejs/config/liandong_menu.json`（技能提示）、`tools/scripts/datacheck.py`、`tools/scripts/xh4_budget.py`（输出本卡预算，保留XH4历史报告）、`pack/kubejs/server_scripts/22_guild_ui.js`（技能页）、`pack/kubejs/assets/liandong/lang/zh_cn.json`、`tools/scenarios/xh5.js`、`tools/scenarios/xh5_review.js`（Terra独立场景）、`tools/scenarios/xh5_persist.js`（跨Java重启）、`tools/scenarios/g4.js`、`tools/reports/xh5/`；本卡；STATUS 自己那行；`docs/踩坑.md` 追加
执行模型：gpt-6.1-sol ｜ 建议推理强度：high
独立复核者：gpt-6.1-terra/high
顾问复审：11-13用户转交[main@06ff0f5](https://github.com/sibylcon/xinhuo-minecraft/tree/06ff0f57bb1d8bbd2e862558ec3a337959dcc049)真实回复，本次仅源码、差异及证据一致性复审，未重跑游戏场景。采纳Sol/high先执行本卡、再接XH8，Terra/high独立复核；补齐施法脚本、等级配置、经济配置及静检范围，理由为两系ID、方向、上限、曲线、预算与旧订单必须同步，迁移须守恒且防重复领奖。两处菜单小修纳入本卡。

## 目标
一阶玩家从采集、工程或魔法入门都能获得有用的技能成长，二阶得到新的能力选择。先完成现有技能和双魔法的前期闭环。借鉴 SkyBlock 技能支柱及对标第 2 节的可见进度、双方向联动；不以技能名称数量当完成证据。玩家口吻「造水轮涨工程，施法涨对应的魔法技能」。上线观察各路线首个升级与技能页点击。

## 约束
- 11-13新增成长节奏要求由XH4 Sol/high调整、Terra/high独立复核。本卡可沿已复核接口联调，数值定稿须回填XH4四路线证据，联核技能/收藏/订单叠加与Lv10晋升前可用内容。拆分奥术后须重跑xh4_budget.py并核旧七系与新八系经验迁移总额，逐级奖励表随技能上限校验。首60分钟约Lv1→Lv2为Sol待测候选，用户只要求升级慢一些；真实路线耗时仍待测。
- 完整目标为 22 第 2.2 节的 17 项技能。本卡沿用现有七系，奥术拆为魔艺和法术；先落实这些方向在一、二阶的经验、收益、里程碑与相关收藏。其余技能归 M4，手册仅展示已有可玩的入口。
- 上限按总设计各技能表设置，后段曲线与奖励依阶位生效；不得沿用「七系都在 20 级后仅给钱」的旧统一规则。只补本段可用内容，后段能力待所属里程碑验收。
- 旧奥术经验采用可解释的版本化分配规则，无法区分来源的存量默认等分，两边之和保持原总额；旧属性残留清理，不双重领奖。
- 工程研究由有效首次生产或项目证明，反复拆装不计。施法用真实事件，自动化贡献单列。不得新增持续扫描机器的逐 tick 循环。
- 两系真实施法分别记账与冷却，技能方向映射、各系上限、曲线和综合经验预算同步校验；旧arcane订单按产物归入最终技能ID，保留订单键与已交次数。
- 菜单移除玩家可见文案里的XH7编号，满级时准确提示奖励已解锁，保留真实研究要求。
- g4按XH4新价将七系首级21经验/魔法3改为八系24/魔法6，arcane分类改为两系归属及菜单；原取消、机器代施法、迁移守恒与去重断言保留。旧arcane分类保留只读迁移槽，锁定且无有效来源，不计活跃技能。旧综合技能贡献保留，拆分产生的价差单列防止凭空奖励。

- 首段候选采用一阶技能收益至10级、二阶至20级；本段属性合计封顶保持原20级预算，后段收益/综合奖励用明确未实现空值留给M2–M4。原技能经验继续累计到设计上限。数值与路线一起复核。

## 线索
- 本次读 `24_skills.js`，分类含 engineering、arcane，info/nextText/订单折经验写死上限；数据入口是现有 Pufferfish 目录。
- `g4.js` 分别覆盖铁魔法与 Ars 经验，现都写入 arcane，可用作拆分回归。

## 交付
- 前期技能收益、双魔法拆分、显示与迁移报告。
- 一、二阶成长与收藏关联表写在 `tools/reports/xh5/结论.json`。停止线为现有方向的首段可用与迁移过验收。

## 验收
1. ★`tools/scripts/remote.sh scenario xh5` → 玩家真实生产、采集和两系施法分别加对经验，升级奖励有用且不越阶。
2. ★同场景 → 带旧奥术经验与加成的玩家重登两次，总经验守恒、无残留双加成、无重复领奖；`xh5_persist --keep-world`写入后以该隔离世界再次起服，原生玩家存档保留经验、属性和奖励高水位。
3. 回归 g4、f28；`python3 tools/scripts/datacheck.py` → 防放拆、假玩家规则保持，分类引用可解析。

## 断点核实
认领见`tools/reports/xh5/接续认领.json`，最终范围及哈希见`交接.json`，结论见`结论.json`。XH4相关前置源已核，Terra冻结59源均吻合。原交接哈希记录16:20版本；本轮反馈源、场景与当前规划哈希以`顾问补修交接.json`为准，先核最新补修结论再接XH8。候选四路线/后段收益保留待测；初次锁冲突断点仅供历史。

## 执行记录

- 11-13 Sol/high核对顾问06ff0f5并采纳，开工后发现外部XH4节奏锁重叠，停止本卡写入并释放；尚未成套的数据草稿已保存、逐文件核哈希撤回，仅保留顾问/范围修订及断点，未跑XH5场景，成本未知。证据`tools/reports/xh5/断点.json`。

- 11-13 16:20 Sol/high完成双系、版本化守恒迁移、收益/上限、订单与菜单，预算同步；修菜单加载顺序及封顶后综合刷新，完整静检2156引用/0问题，g4唯一50/0、f28唯一23/0，见`tools/reports/xh5/结论.json`。
- 11-13 16:20 原生同UUID玩家跨两次Java起停留存隔离世界，写档1/0、读档4/0，688/689双系、3350采矿、110铜币及奖励高水位/属性保持。首轮管理API类过滤失败已移除额外依赖；详细报告和失败保留。机/端/人/久及路线耗时未测，费用未知。

## 顺手发现

## 验收记录

- 11-13 16:20 Terra/high独立xh5终态20/20、xh5_review终态9/9，真实采矿反例证封顶后及时刷新、旧满级/存量/中断守恒；59源哈希全部吻合，见`tools/reports/xh5/独立复核.json`，费用未知。
- 11-13 16:20 Sol/high核独立报告及当前源哈希，结合跨Java读档4/4，判本地技术验收✅；一阶10/二阶20为候选收益上限，后段收益和四路线节奏另待XH4/XH12实录及后续内容定稿。日志ERROR差集未测，不据此验收稳定性。

## 11-13 顾问缺陷补修

顾问所审SHA为`f82e212a6689b776cca989dad65f65e2fa4a004a`，当前HEAD一致。用户转交新版意见替代旧执行单及派工要求，Sol依据当前源码自行确定本次补修与分工。原06ff0f5顾问意见及16:20验收记录按历史保存。本次执行Sol/high，独立复核Terra/high，依赖现有XH4/XH5功能接口，不改数值或存档结构。

完整补修范围以`tools/reports/xh5/顾问补修认领.json`逐文件清单为准。Sol仅改25_skill_feedback.js、顾问采纳/规划记录及结论；Terra仅写`tools/scenarios/xh5_refresh_review.js`与`tools/reports/xh5/技能刷新复核.json`，测试期间独占选中机器。另有`tools/reports/scenario/xh5_refresh_review-*.json`为工具自然产物。冻结源后方可同步与起服，共享夹具、执行器保持当前版本。

★验收补充为同窗经验增加但实际等级不变时，有效等级升降均及时刷新属性，升阶只补高水位差额；经验与实际等级一起变化时结算一次；同档扫描及降阶恢复无重复发币，满包待发沿原接口。Terra至少亲跑一次真实破坏动作触发路径，记录准备与被测动作边界、原生tick、铜币/属性/奖励水位和源哈希。执行命令`tools/scripts/remote.sh scenario xh5_refresh_review`与`python3 tools/scripts/datacheck.py`。历史迁移/跨Java证据沿用，仅变更后的反馈逻辑由新增回归覆盖。

- 11-13 17:25 Sol/high补修同窗经验/有效等级变化的结算互斥，八系共用入口一并修正；原JS对象桩复现升/降两类漏刷新，修后6/6；datacheck退出0，引用2156/数据问题0、通道0、未记录0。证据`顾问补修结论.json`，费用未知。
- 11-13 17:25 Terra/high独立原生场景8/8、20TPS，真实破石+1而实际15级不变，有效10→15、属性0.2→0.3、铜币110→240，结算一次；降阶/恢复/同档/升级同窗均过。首跑2/8为夹具版本和持镐覆盖余额，修夹具后通过，报告保留，见`技能刷新复核.json`。
- 11-13 17:25 Sol/high核生产源、最终场景及亲跑报告哈希一致，补修本地技术终核✅，释放本轮锁。满包/迁移/跨Java本轮未重跑，真实晋升、机端人久/长负载未测；历史证据沿用其原范围，最终哈希见`顾问补修交接.json`，下一批XH8。
