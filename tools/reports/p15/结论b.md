# P15b 能力分项与缺口（已证分项经独立复核）

本报告只描述隔离探针，不代表玩家权限功能已实现或全包封口。gpt-6.1-terra/high，成本未知；包源为隔离测试当时的本地研发树，正式服未访问。

| 能力 | 证据及当前结论 | 漏洞、后续与替代代价 |
|---|---|---|
| 机器手持放置 | 【对·局部】同一服务端玩家右键 `create:mechanical_press`，对照可放；取消 `RightClickBlock` 后不放，事件1次。`p15b-use-1303.json`。 | 只是该机器的放置入口，未证明接口内访问、发射器、机械手、假玩家、换手、其他机器；实现需按入口分别测试，不能据此宣称全包封口。 |
| 盔甲手持穿戴 | 【对·局部】钻石胸甲右键对照可穿，取消 `RightClickItem` 后不穿，事件1次；同上。 | 背包拖装备、已穿装备属性与技能、死亡/重登、MekaSuit减伤和飞行未测。`LivingEquipmentChangeEvent`不可取消（P15静审），需要另行实证使用端/效果封印；不可把手持右键覆盖当全部防护。 |
| 武器近战 | 【对·局部】原生玩家持铁剑真实攻击僵尸；不取消血量20→19.74，取消 `AttackEntityEvent` 后20不变、事件1次，`p15b-attack-1312.json`。 | 远程、假玩家、被动攻击/附魔、其他伤害方式未测，不能宣称武器全面封口。 |
| 门与界面 | 【未测】GatePearl与机器界面取消效果尚无本卡实测。 | `GateEvent.Opened`不可取消是静态线索，需在开门前对真实右键和其他调用取证；不能宣称不能入界面。 |
| 铁魔法 | 【对·局部】治疗卷轴真实右键，取消 `SpellPreCastEvent` 时pre=1、cast=0、生命1、法力100、卷轴1均不变，`p15b-spell-1305.json`。无取消对照返回 CONSUME 并进入 casting，取消对照4/4，见 `p15b-spell-1314.json`。 | P15已发现低层 `castSpell` 绕过Pre；法书、法杖、其他法术、自动施法均未测，不可把此事件称为完全封口。 |
| 新生魔艺 | 【静/未测】P15静审发现 `SpellCastEvent` 与 `SpellResolveEvent.Pre` 入口；真实施法、资源和取消效果未证。 | G4已有两次构造夹具失败，不再重复同一失败路径；需要不同的真实法术构建入口后补证。 |
| 神化分档 | 【对·局部】两个原生玩家同世界、各自档位及服务器写档API已观察；生成探针两轮断言失败；第二轮两次 `EntityType.spawn` 均返回 null、监听为空，未建立生成事件（`p15b-tier-1307.json`、`p15b-tier-1309.json`），依夹具两轮停止线暂不再试。掉落与跨区均未测。 | 静审显示生成最近玩家、掉落上下文另取玩家，不能假定按区固定。候选分实例要另评地图生命周期成本。 |
| Create/AE2/Mekanism 生产归属 | 【静/未测】P15已有 `BasinOperatingBlockEntity.applyBasinRecipe`、`CraftingService.submitJob/executeCrafting`、`CachedRecipe.process/setCanHolderFunction` 字节码线索。未完成自然加工链、请求者/投入者/共有人、掉权、缓存、重载及恢复。 | 归属和持续授权均不能由签名推断；先做逐设备授权与产物提交前核验原型并实测，无身份请求不能当作安全许可。暂不指定手动最后一步，亦不能宣称无需任何新能力即可实现。 |

首轮 `p15b-use-1300.json` 因Rhino块内函数未绑定失败，修正夹具后再跑成功，未改 `_lib.js`。所有未列项目均未测；本报告不构成XH11/XH6整体放行。

## 本轮只读接口反查与代价

- Ars 的 `SpellCastEvent` 明确实现 `ICancellableEvent`，继承 LivingEvent 并携带 `spell/context`；`SpellResolveEvent.Pre` 也可取消，父事件含 shooter、spell、context、resolver。类签名只证能表达取消，不证明自然施法一定路过、取消顺序及扣蓝/副作用回滚。候选先在真实书本右键构造成功后分别量施法前后魔力与效果；G4 两次同类构造失败，不把事件替身当玩家动作。
- Create `BasinOperatingBlockEntity.applyBasinRecipe()` 将工作盆实体和当前配方交 `BasinRecipe.apply`，签名不带玩家。候选由工位/网络保存可核验的所有者与合法共有人，在受限产物提交前查有效资格；必须另外找到现有可用挂钩并实证机械手/无人、权限变更及重载，成本是设备归属与各机器适配，当前未证有无需补丁的入口。
- AE2 `CraftingService.submitJob` 带 `IActionSource`；`CraftingCpuLogic.trySubmitJob` 调 `IActionSource.player(): Optional`，不能假定每次都有玩家，运行中的 `executeCrafting` 也不直接接收玩家参数。候选保存请求者/网络授权并在每次受限产出重新检查；自动请求和共有人需要明确授权、缺身份如何处理与重载恢复，需真实网络链验证，代价是持久归属、持续失权和自动化兼容性测试。
- Mekanism `CachedRecipe.process` 在继续配方操作前调用 `canHolderFunction.getAsBoolean()`，设置器接受非空 `BooleanSupplier`。这是现有内部能力的静态线索；能否在当前模组与脚本环境接入、机器重建缓存后是否保留、多个合法共有人及恢复均未证。候选在可接入时动态核受限成品对应的工位授权，原料零件不中断；需逐类机器和缓存生命周期测试，不能把一个内部函数当通用集成API。

本轮测试源：use-1303 / spell-1305 / tier-1307 使用 `27_level.js` 940567d9…；tier-1309 / attack-1312 / spell-1314 使用 77ed14bd…；两批共同 level配置936ae684…、26脚本f2fe24c0…、22脚本b05842c1…，只证明测试时隔离源，不推断正式服。测试日志含模组异常签名，本轮未做ERROR差集，不称稳定性通过。

Sol/high已亲跑最终`p15b_spell`4/4，并独立反查近战与施法可取消类签名，证据`p15b-独立复核.json`。已证分项复核完成。验收第2项神化隔离仍未通过，其余未测继续保留，母卡保持待补证。
