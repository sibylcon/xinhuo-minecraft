# AI1 跨模组本人身份一致性
状态：🔍 11-15 本地实现/一次独立静审仅静，冻结释放 ｜ 档位：独立 ｜ 依赖：MG3及当前全部未提交成果冻结 ｜ 要起测试服：否
执行模型：主入口型号/档位元数据不可核，不冒认Sol；建议high，实际不可设置。
独立复核者：冻结后一次独立只读子会话，指定Terra/high；并行事实分支仅写automation-identity-options，不代替独审。
顾问复审：Dot本次明确有界授权，不外发顾问，不提交推送部署。
写入范围：`pack/compat/xinhuo-region/src/main/java/cn/xinhuo/compat/IronCombatAccess.java`、`pack/compat/xinhuo-region/src/main/java/cn/xinhuo/compat/ApothicCombatAccess.java`、`pack/compat/xinhuo-region/src/main/java/cn/xinhuo/compat/QuenchAccess.java`、`pack/mods/xinhuo-region-0.1.0.jar`、`pack/index.toml`、`pack/pack.toml`、本卡、`STATUS.md`本卡行、`docs/任务/README.md`本卡摘要、`tools/reports/automation-identity-integration/`。不需要修改Mixin、现身份帮助类或xh_combat_rules.js；事实分支独占tools/reports/automation-identity-options/。
## 目标
本人阶段只消费于可证当前在线同对象真人；普通Iron法强、神化属性读值和淬炼三条精确贡献/消费桥对Fake、离线及未知归属保留原生输入与处理；旧Iron保护法术及冷却/取消/升级入口保持，不宣全Iron自动化原生。真人当前预算、负面、保护与龙证保留；不以UUID推断设备主人。
## 约束
保留全部未提交成果、项目管理两文件与apothic_invaders。维持构造期属性归属绑定，消费时实时核同对象；不全局改stagePolicy/CombatRules、不改原生资格或其它权限。无服务器/客户端/机器/模拟玩家，不读写真玩家、世界、账证和采掘断点；Goal/F47/dispatch保持。仅必要编译、结构与纯表达式检查，不扩测试/遥测体系。完成本包停止。
## 线索
- current-build-integration/整套组合与实施候选.md第5节给出ServerPlayer/Fake与零阶静态差异，具体机器触达未验。
- IronPowerMixin调IronCombatAccess；紧邻IronCooldown/ArcaneUpgrade/Protection桥共用同类。CombatAttributeMixin在LivingEntity构造绑定、AttributeInstance.getValue消费ApothicCombatAccess。QuenchArmor/DamageMixin调用QuenchAccess。
- EquipmentAbilityAccess.realPlayer已核非Fake、server存在和playerList当前UUID所得对象恒等；可复用。xh_combat_rules.js只排Fake的stagePolicy及CombatRules零阶回退保持。
## 交付
最小三帮助类精确消费身份守卫（不改独立views/生存减伤预算）、当前完整兼容源重构JAR、两索引、定点原生调用事实与未证机器边界、独审/源SHA/构建来源/保护快照及完整交接。
## 验收
1. ★当前在线同对象真人走原预算与负面/保护；Fake即使同UUID、离线与旧会话对象在本包普通Iron功率/属性读值/淬炼消费返回原生；旧Iron保护路径、冷却/取消和升级及直接views/生存减伤预算逐字保留。结构/纯表达式反例亲核，不能以真人伪装或UUID解析替代同对象。
2. ★属性构造绑定保留；身份即时守卫不缓存肯定归属，不使上线后真人失去预算。外层原生资格、取消和权限保留。
3. ★Java21全当前兼容源构建，冻结JAR与重编class逐项一致，源码与资源/安装API匹配；只动精确游戏写集，两索引一致。
4. 冻结后一次独立只读风险审，必要集中修正后核最终差异；仅静级。原生自动化、Mixin加载、多人和完整M1未验，不宣传全机器路径原生。
## 断点核实
本包已冻结释放，最终六游戏文件SHA及60源码/资源清单见tools/reports/automation-identity-integration/。HEAD保持314b922，全部未提交保留。重跑核sha及精确patch即可接手，不起环境、不碰真档、不自开下一包。
## 执行记录
- 11-15：规则/验收/STATUS/MG3及接手体检完成；元数据不可核，安全范围按本次授权。三桥Fake可取零阶，离线非Fake可能读取LDLevel；完整写集已锁定，JS/CombatRules不改。
- 11-15：吸收两份原生调用事实；原设计先行守卫会略过旧Iron保护，构建前已收窄为仅普通Iron功率。保护/冷却/取消/升级及直接views不改；不为扩覆盖增加Mixin或全局策略。
- 11-15：Java21构建通过，现有Ars两个弃用警告；7身份布尔/4守卫组合、移除新增行逐字恢复三源、cardcheck及930索引通过，仅静。
- 11-15：冻结后一次独审亲跑全源重编103class+2资源与最终JAR逐项同SHA，无静态阻断；未做游戏或玩家模拟，正式异模型身份未证。
- 11-15：最终六游戏文件外pack零变化/零增删；项目管理data.json外部变化原样保留。既有MG2/MG3证书重签影响不变，本包无新指纹输入变化；保留未提交，完成本包停止。
## 验收记录
一次独立只读风险审未发现有界静态阻断；亲跑/tmp全源Java21重编103class+2资源与冻结JAR逐项一致、逆patch恢复三初始源码、1040pack保护及索引。主轻检7身份布尔/4功率组合、原逻辑逐字核/cardcheck通过。调用指定Terra/high但实际元数据不可核，正式异模型条件未证；真实自动化/原生tick/重连/多人/Mixin加载及完整M1未验。见独立复核/风险审.md。
## 顺手发现
AC1旧壳800铜无购买消费者；EM1间接经济未知保持，不借本包改经济。
