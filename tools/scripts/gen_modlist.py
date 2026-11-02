#!/usr/bin/env python3
"""生成 docs/模组清单.md：读取 pack/mods/*.pw.toml、verify-data 下的平台数据与 jar 解析结果，
套用模板 verify-data/modlist_template.md 中的 {{占位符}}。
用法: python3 -I gen_modlist.py <minecraft根目录>"""
import json, os, re, sys, glob

ROOT = sys.argv[1]
VD = os.path.join(ROOT, "tools", "verify-data")
PACK = os.path.join(ROOT, "pack")

SIDE_ZH = {"both": "双端", "server": "服务端", "client": "客户端"}
CF_VER = {
    "the-twilight-forest": ("4.8.3345", "2026-03-22"), "ftb-quests-forge": ("2101.1.37", "2026-10-23"),
    "ftb-library-forge": ("2101.1.37", "2026-09-29"), "ftb-teams-forge": ("2101.1.11", "2026-08-24"),
    "ftb-xmod-compat": ("21.1.13", "2026-10-20"), "ftb-chunks-forge": ("2101.1.22", "2026-09-02"),
    "ftb-essentials": ("2101.1.10", "2026-07-16"), "ftb-ultimine-forge": ("2101.1.15", "2026-06-11"),
    "ftb-ranks-forge": ("2101.1.5", "2026-09-14"), "productivebees": ("1.21.1-13.14.0", "2026-09-27"),
}
OK = "官方·1.21.1 NeoForge 最新正式版"

# slug: (分类, 中文名, 英文名, 作用, 核验结论)
M = {
 # ---------------- 科技线 ----------------
 "create": ("tech", "机械动力", "Create", "主轴：动力传动、自动化加工、列车与物流", OK + "；内嵌 Flywheel 1.0.6、Ponder、Registrate；声明兼容 Sodium ≥0.6.9、Lithium ≥0.14.7"),
 "createaddition": ("tech", "机械动力：工艺与附加", "Create Crafts & Additions", "电力桥接：动能⇄FE、电机、发电机、电线", "官方；1.21.1 最新为 1.7.2 beta，按规则取最新正式版 1.6.0（要求 Create [6.0.7,6.1.0)，满足）"),
 "create-enchantment-industry": ("tech", "机械动力：附魔工业", "Create: Enchantment Industry", "液态经验、自动附魔、附魔复印", "官方；最新 2.5.4b 为 beta，取正式版 2.4.2。内置神化 / Apothic Enchanting / 车万女仆兼容模块（首启已生成对应配置）→ 与神化兼容"),
 "slice-and-dice": ("tech", "机械动力：切片与切丁", "Create Slice & Dice", "自动切菜（农夫乐事砧板配方）、加热搅拌做菜", OK + "；以 Kotlin for Forge 作为语言加载器"),
 "create-central-kitchen": ("tech", "机械动力：中央厨房", "Create: Central Kitchen", "农夫乐事系厨具（厨锅、煎锅、酒桶等）的机械动力自动化", OK + "（版本号带 b，但平台标记为 release）"),
 "create-diesel-generators": ("tech", "机械动力：柴油发电机", "Create: Diesel Generators", "作物榨油 → 生物柴油 → 柴油引擎", OK + "；1 条战利品表 ERROR 属模组自身数据问题（无害）"),
 "create-connected": ("tech", "机械动力：互联", "Create: Connected", "补充机械动力零件（换向齿轮箱、链式传动等）", OK + "；16 条战利品表 ERROR 属模组自身数据问题（无害）"),
 "create-ore-excavation": ("tech", "机械动力：矿石挖掘", "Create Ore Excavation", "矿脉钻机、可无限开采的矿脉", OK),
 "create-deco": ("tech", "机械动力：装饰", "Create Deco", "工业风装饰方块", OK + "；1 条配方（placard）解析失败，属模组数据问题（无害）"),
 "copycats": ("tech", "机械动力：更多仿制方块", "Create: Copycats+", "更多可仿制材质的方块", OK + "；大量 “Discarding @Unique” WARN 属正常（Create 已自带同名方法）"),
 "mekanism": ("tech", "通用机械", "Mekanism", "中后期：矿物多倍处理、核电、MekaSuit", OK),
 "mekanism-generators": ("tech", "通用机械：发电机", "Mekanism Generators", "风力/太阳能/裂变/聚变发电", OK + "（与本体版本锁定 10.7.19）"),
 "mekanism-tools": ("tech", "通用机械：工具", "Mekanism Tools", "各材质工具与盔甲", OK + "（与本体版本锁定 10.7.19）"),
 "ae2": ("tech", "应用能源 2", "Applied Energistics 2", "信息时代：ME 网络存储、自动合成", OK),
 "immersive-aircraft": ("tech", "沉浸式飞机", "Immersive Aircraft", "飞机、旋翼机（非物理引擎，替代物理飞艇）", OK),
 # ---------------- 冒险线 ----------------
 "terralith": ("adv-world", "Terralith 地形", "Terralith", "新地形与 95+ 群系", OK + "；2.6 起 mod 版需 Lithostitched；官方声明与 Tectonic 的 mod 版完全兼容"),
 "tectonic": ("adv-world", "构造地形", "Tectonic", "大陆、山脉、河谷等地形重塑", OK + "；mod 版内置 Terralith 适配（官方支持二者同用）"),
 "yungs-better-mineshafts": ("adv-world", "YUNG 的更好的矿井", "YUNG's Better Mineshafts", "重做废弃矿井", OK),
 "yungs-better-dungeons": ("adv-world", "YUNG 的更好的地牢", "YUNG's Better Dungeons", "重做地牢", OK),
 "yungs-better-strongholds": ("adv-world", "YUNG 的更好的要塞", "YUNG's Better Strongholds", "重做要塞", OK),
 "yungs-better-ocean-monuments": ("adv-world", "YUNG 的更好的海底神殿", "YUNG's Better Ocean Monuments", "重做海底神殿", OK),
 "yungs-better-desert-temples": ("adv-world", "YUNG 的更好的沙漠神殿", "YUNG's Better Desert Temples", "重做沙漠神殿", OK),
 "yungs-better-jungle-temples": ("adv-world", "YUNG 的更好的丛林神庙", "YUNG's Better Jungle Temples", "重做丛林神庙", OK),
 "yungs-better-witch-huts": ("adv-world", "YUNG 的更好的女巫小屋", "YUNG's Better Witch Huts", "重做女巫小屋", OK),
 "yungs-better-nether-fortresses": ("adv-world", "YUNG 的更好的下界要塞", "YUNG's Better Nether Fortresses", "重做下界要塞", OK),
 "yungs-better-end-island": ("adv-world", "YUNG 的更好的末地主岛", "YUNG's Better End Island", "重做末地主岛与龙战场地", OK),
 "yungs-bridges": ("adv-world", "YUNG 的桥", "YUNG's Bridges", "河流上的桥梁结构", OK),
 "yungs-extras": ("adv-world", "YUNG 的附加结构", "YUNG's Extras", "零散小结构", OK),
 "dungeons-and-taverns": ("adv-world", "地牢与酒馆", "Dungeons and Taverns", "酒馆、地牢、营地等结构（数据包封装成 mod）", "官方（作者用 Modrinth 的数据包转 mod 功能发布）；1.21.1 最新正式版 v4.4.4（之后的版本只面向更新的 MC）"),
 "when-dungeons-arise": ("adv-world", "地牢崛起", "When Dungeons Arise", "大型地牢与地标结构", OK + "；进度里 2 条引用失效（无害 ERROR）"),
 "lootr": ("adv-world", "战利品独享", "Lootr", "结构箱子每人独立战利品", OK),
 "l_enders-cataclysm": ("adv-mobs", "灾变", "L_Ender's Cataclysm", "Boss 与 Boss 地牢（Ignis、下界合金巨兽等）", OK),
 "mowzies-mobs": ("adv-mobs", "莫氏生物", "Mowzie's Mobs", "Boss 与特色生物", OK),
 "borninchaos": ("adv-mobs", "生于混沌", "Born in Chaos", "恐怖向怪物与夜晚事件", OK + "（Modrinth slug 为 borninchaos）"),
 "mutant-monsters": ("adv-mobs", "突变怪物", "Mutant Monsters", "突变僵尸/骷髅/苦力怕/末影人", OK),
 "friends-and-foes-forge": ("adv-mobs", "友与敌", "Friends & Foes", "生物投票落选的原版风格生物", "官方：作者 faboslav 单独的 Forge/NeoForge 项目（Modrinth BOCJKD49）；最新正式版 5.0.3"),
 "the-twilight-forest": ("adv-dim", "暮色森林", "The Twilight Forest", "维度：渐进式 Boss 链与地标", "官方（TeamTwilight）只在 CurseForge 发布；最新正式版 4.8.3345。Modrinth 上的 “Unofficial” 移植不用"),
 "the-undergarden": ("adv-dim", "地下花园", "The Undergarden", "维度：地底世界，新矿物、装备、食物与强力生物", "官方（quek）；作者历来全部标 beta，1.21.1 最新 0.9.6，两平台一致。**会话 1 按「游戏好玩」决定破例加入**（用户已把技术取舍全权交给会话）：补上天境去掉后第 4 阶段的维度内容；复测干净"),
 "apotheosis": ("adv-gear", "神化", "Apotheosis", "词缀装备、宝石、世界等级（冒险模块）", OK),
 "apothic-attributes": ("adv-gear", "神化：属性", "Apothic Attributes", "神化的属性与药水效果核心", OK),
 "apothic-enchanting": ("adv-gear", "神化：附魔", "Apothic Enchanting", "附魔台大修、书架属性、高等级附魔", OK),
 "apothic-spawners": ("adv-gear", "神化：刷怪笼", "Apothic Spawners", "可改造的刷怪笼", OK),
 "artifacts": ("adv-gear", "神器", "Artifacts", "地牢里找到的饰品（走 Curios 饰品栏）", OK + "；Curios 为可选依赖，包里已有 Curios"),
 "relics-mod": ("adv-gear", "遗物", "Relics", "可升级的饰品", "官方；最新 0.12.x 为 beta，取最新正式版 0.10.7.8。其 ScreenMixin 误放在通用配置里，服务端报 1 条 RuntimeDistCleaner ERROR，mixin 自动跳过（无害）"),
 "waystones": ("adv-explore", "传送石碑", "Waystones", "可发现的传送点", OK),
 "explorers-compass": ("adv-explore", "探险家指南针", "Explorer's Compass", "定位结构", OK),
 "natures-compass": ("adv-explore", "自然指南针", "Nature's Compass", "定位群系", OK),
 "corpse": ("adv-explore", "尸体", "Corpse", "死亡后物品存进尸体，可回去取", OK),
 # ---------------- 生活线 ----------------
 "farmers-delight": ("life", "农夫乐事", "Farmer's Delight", "种田与烹饪主轴：番茄、卷心菜、洋葱、稻米、厨锅、砧板", OK),
 "cultural-delights": ("life", "农夫乐事：文化美食", "Cultural Delights", "玉米、茄子、黄瓜、牛油果与各国料理、饮品", OK + "；与 Brewin' and Chewin'、Vinery、农夫乐事有同名饮品（见第 7 节，交会话 4 统一）"),
 "oceans-delight": ("life", "农夫乐事：海洋美食", "Ocean's Delight", "海洋生物料理", OK),
 "brewin-and-chewin": ("life", "农夫乐事：酒与佳肴", "Brewin' and Chewin'", "酒桶发酵：啤酒、蜂蜜酒、奶酪、腌菜", OK + "；pizza_from_dough 配方引用不存在的 farmersdelight:dough（1 条 ERROR，无害）"),
 "lets-do-vinery": ("life", "[Let's Do] 葡萄园", "[Let's Do] Vinery", "葡萄种植与酿葡萄酒", OK + "；不依赖 Farm & Charm，内嵌 Let's Do Foundation"),
 "lets-do-herbalbrews": ("life", "[Let's Do] 草本茶饮", "[Let's Do] HerbalBrews", "茶叶种植与茶饮", OK),
 "cooking-for-blockheads": ("life", "懒人厨房", "Cooking for Blockheads", "厨房多方块：自动列出可做的菜", OK),
 "tide": ("life", "潮汐 2", "Tide 2", "钓鱼大修：鱼种、钓鱼小游戏、图鉴", OK),
 "naturalist": ("life", "博物学家", "Naturalist", "野生动物（熊、鹿、蝴蝶等）", OK),
 "butchery": ("life", "屠宰", "Butchery", "屠宰分割、皮革与肉类加工", OK),
 "productivebees": ("life", "资源蜜蜂", "Productive Bees", "资源蜂养殖、蜂箱自动化", "官方；CurseForge 上 13.14.0（2026-09-27）比 Modrinth 的 13.13.0 新，按“最新正式版”改用 CF 来源；内嵌 ProductiveLib"),
 "spice-of-life-onion": ("life", "饮食多样：洋葱版", "Spice of Life: Onion", "吃得越杂血量上限越高", "官方：CreativeMD 自己的模组（非移植）；最新正式版"),
 "serene-seasons": ("life", "静谧四季", "Serene Seasons", "四季循环：作物分季生长、季节与气温", "官方；1.21.1 只有 beta（10.1.0.9，Modrinth 比 CF 新）。**用户 2026-10-25 批准破例采用**；复测干净（仅多 refmap 例行提示）"),
 "touhou-little-maid": ("life", "车万女仆", "Touhou Little Maid", "女仆：种田、战斗、搬运（用户选择加入）", OK + "；其 Curios 数据引用未注册的 scroll 槽位（1 条无害 ERROR；spellbook 槽位已由铁魔法注册）"),
 # ---------------- 魔法线 ----------------
 "irons-spells-n-spellbooks": ("magic", "铁魔法", "Iron's Spells 'n Spellbooks", "法术书与卷轴、各学派法术、法师 Boss 与魔法装备", "官方·1.21.1 NeoForge 最新正式版 3.16.3；硬依赖 playerAnimator（beta）与 Iron's Lib。**用户 2026-10-25 选方案 B：加入铁魔法并去掉 Amendments**，二者的讲台 mixin 冲突随之消失；复测干净"),
 "ars-nouveau": ("magic", "新生魔艺", "Ars Nouveau", "法术合成、仪式、魔源自动化", OK),
 "ars-creo": ("magic", "新生魔艺：机械联动", "Ars Creo", "新生魔艺官方的机械动力联动附属", OK + "（要求 Create ≥6.0.9）"),
 # ---------------- 建筑线 ----------------
 "supplementaries": ("building", "锦致装饰", "Supplementaries", "大量实用装饰方块", OK + "；通过官方元数据关闭 Lithium 的 moving_block_shapes（作者提供的兼容声明，不是补丁）"),
 "handcrafted": ("building", "手工家具", "Handcrafted", "家具", OK),
 "macaws-bridges": ("building", "Macaw 的桥", "Macaw's Bridges", "桥梁方块", OK),
 "macaws-roofs": ("building", "Macaw 的屋顶", "Macaw's Roofs", "屋顶方块", OK),
 "macaws-doors": ("building", "Macaw 的门", "Macaw's Doors", "门", OK),
 "macaws-windows": ("building", "Macaw 的窗户", "Macaw's Windows", "窗户", OK),
 "macaws-fences-and-walls": ("building", "Macaw 的栅栏与墙", "Macaw's Fences and Walls", "栅栏与墙", OK),
 "macaws-furniture": ("building", "Macaw 的家具", "Macaw's Furniture", "家具", OK),
 "macaws-lights-and-lamps": ("building", "Macaw 的灯具", "Macaw's Lights and Lamps", "灯具", OK),
 "macaws-paths-and-pavings": ("building", "Macaw 的道路与铺装", "Macaw's Paths and Pavings", "道路方块", OK),
 "macaws-trapdoors": ("building", "Macaw 的活板门", "Macaw's Trapdoors", "活板门", OK),
 "macaws-stairs": ("building", "Macaw 的楼梯与阳台", "Macaw's Stairs and Balconies", "楼梯与阳台", OK),
 "another-furniture": ("building", "另一个家具", "Another Furniture", "家具", OK),
 # ---------------- 串联系统 ----------------
 "ftb-quests-forge": ("link", "FTB 任务", "FTB Quests", "中文任务书（会话 5 编写）", "官方（FTB）只在 CurseForge 发布；最新正式版"),
 "ftb-teams-forge": ("link", "FTB 队伍", "FTB Teams", "队伍（任务与领地共享）", "官方（FTB）只在 CurseForge 发布；最新正式版"),
 "ftb-xmod-compat": ("link", "FTB 跨模组联动", "FTB XMod Compat", "FTB 任务⇄KubeJS/JEI、FTB 领地⇄权限的官方联动", "官方（FTB）只在 CurseForge 发布；最新正式版。属 FTB 一方集成模块，不是第三方兼容补丁"),
 "skills": ("link", "Pufferfish 技能树", "Pufferfish's Skills", "技能树框架（会话 4 用数据包配置六系技能）", "官方；作者从不发布 release（852 个版本全部是 beta），1.21.1 最新 0.19.2。**用户 2026-10-25 批准破例采用**；复测干净"),
 "kubejs": ("link", "KubeJS", "KubeJS", "跨模组联动配方与脚本（会话 4）", OK + "；内嵌 Better Advanced Tooltips（平台上单独列出的那个不用装）"),
 "almostunified": ("link", "几乎统一", "Almost Unified", "统一重复物品（会话 4 配置）", OK),
 "lightmans-currency": ("link", "Lightman 的货币", "Lightman's Currency", "金币、商店、收购站、拍卖行", OK + "；首启 145 条“配置缺项用默认值”WARN 属正常"),
 # ---------------- 多人管理 ----------------
 "ftb-chunks-forge": ("mp", "FTB 区块", "FTB Chunks", "领地、强加载、小地图与大地图（唯一地图模组）", "官方（FTB）只在 CurseForge 发布；最新正式版"),
 "ftb-essentials": ("mp", "FTB 基础指令", "FTB Essentials", "家、tpa、返回、出生点", "官方（FTB）只在 CurseForge 发布；最新正式版"),
 "ftb-ultimine-forge": ("mp", "FTB 连锁挖矿", "FTB Ultimine", "连锁挖矿（唯一连锁模组）", "官方（FTB）只在 CurseForge 发布；最新正式版"),
 "ftb-ranks-forge": ("mp", "FTB 权限组", "FTB Ranks", "权限组（领地上限、家数量等）", "官方（FTB）只在 CurseForge 发布；最新正式版。权限二选一选它：FTB 全家桶原生读取其节点"),
 "grieflogger": ("mp", "破坏记录", "GriefLogger", "方块/容器操作记录与回滚", OK),
 "chunky": ("mp", "Chunky 预生成", "Chunky", "预生成地图", OK),
 "spark": ("mp", "spark", "spark", "性能分析", OK),
 # ---------------- 性能 ----------------
 "modernfix": ("perf", "现代化修复", "ModernFix", "加速启动、降内存、修 bug", OK + "；与 Lithium 有 2 处同方法覆写，已用 Lithium 配置关闭其重复项"),
 "ferrite-core": ("perf", "铁氧体磁芯", "FerriteCore", "降低内存占用", OK),
 "lithium": ("perf", "锂", "Lithium", "服务端逻辑优化（不改原版机制）", "官方 CaffeineMC 的 NeoForge 版；最新正式版。包里附 config/lithium.properties 关闭与 ModernFix 重复的 2 项"),
 "scalablelux": ("perf", "ScalableLux 光照优化", "ScalableLux", "Starlight 继任者，加速光照计算", "官方（ishland）；最新 0.3.0 为 alpha，取 1.21.1 最新正式版 0.1.0.1"),
 "servercore": ("perf", "ServerCore", "ServerCore", "实体激活范围、动态视距、刷怪与繁殖上限（默认不改原版行为）", OK + "；功能与 Lithium/ModernFix 不重叠"),
 "lmd": ("perf", "让我消失", "Let Me Despawn", "捡了物品的怪也能正常消失（物品掉落）", OK),
 "clumps": ("perf", "经验球合并", "Clumps", "合并经验球、减少实体", OK + "（作者说明 1.17+ 只需装服务端）"),
 # ---------------- 界面与客户端 ----------------
 "sodium": ("ui", "钠", "Sodium", "渲染优化", "官方 CaffeineMC 的 NeoForge 版；最新正式版。内嵌 Forgified Fabric API 组件（Sodium 自带，不是 Sinytra Connector）；Create/Flywheel 声明兼容"),
 "entityculling": ("ui", "实体剔除", "Entity Culling", "不渲染看不见的实体", OK),
 "immediatelyfast": ("ui", "ImmediatelyFast", "ImmediatelyFast", "即时渲染优化", OK),
 "dynamic-fps": ("ui", "动态帧率", "Dynamic FPS", "后台/失焦时降帧", OK),
 "i18nupdatemod": ("ui", "自动汉化更新", "I18nUpdateMod", "启动时自动下载 CFPA 简体中文汉化包", OK + "（以 ModLauncher 服务方式加载）"),
 "jei": ("ui", "JEI 物品管理器", "Just Enough Items", "物品与配方查询（唯一配方查看器）", "官方；最新 19.69 为 beta，取正式版 19.64.0.455；内嵌 MezzConfig（平台上单独列出的 beta 版不用装）"),
 "jade": ("ui", "玉", "Jade", "准星信息显示", OK),
 "appleskin": ("ui", "苹果皮", "AppleSkin", "饱食度显示", OK),
 "mouse-tweaks": ("ui", "鼠标微调", "Mouse Tweaks", "物品栏鼠标操作增强", OK),
 "sophisticated-backpacks": ("ui", "精妙背包", "Sophisticated Backpacks", "可升级背包（通用侧，服务端也装）", OK),
 # ---------------- 前置库 ----------------
 "create-dragons-plus": ("lib", "机械动力 Dragons Plus 前置", "Create: Dragons Plus", "附魔工业、中央厨房的前置", "官方（与附魔工业同一作者）；最新正式版。自带的数据图文件引发 6 条无害 WARN"),
 "guideme": ("lib", "GuideME", "GuideME", "AE2 的游戏内指南前置", "官方（AE2 作者）；最新正式版"),
 "kotlin-for-forge": ("lib", "Kotlin 语言库", "Kotlin for Forge", "切片与切丁的前置", OK),
 "lithostitched": ("lib", "Lithostitched", "Lithostitched", "Terralith 的必需前置（Tectonic 在 Modrinth 上也把它列为依赖）", "官方（Tectonic 作者）；最新正式版；内嵌 Apollib"),
 "yungs-api": ("lib", "YUNG's API", "YUNG's API", "YUNG 系列前置", OK),
 "lionfish-api": ("lib", "Lionfish API", "Lionfish API", "灾变的前置", "官方（灾变作者）；最新正式版"),
 "geckolib": ("lib", "GeckoLib", "GeckoLib", "动画库（莫氏生物、新生魔艺、铁魔法等）", OK),
 "puzzles-lib": ("lib", "Puzzles Lib", "Puzzles Lib", "突变怪物的前置", OK),
 "resourceful-lib": ("lib", "Resourceful Lib", "Resourceful Lib", "友与敌、手工家具的前置", "官方；1.21.1 最新正式版 3.0.12"),
 "placebo": ("lib", "Placebo", "Placebo", "神化系列前置", OK),
 "patchouli": ("lib", "帕秋莉手册", "Patchouli", "神化的指南书前置", OK),
 "shatterbyte-lib": ("lib", "OctoLib", "OctoLib (ShatterLib)", "遗物的前置", "官方（遗物作者）；最新正式版；自身需要 Architectury API"),
 "curios": ("lib", "饰品 API", "Curios API", "统一饰品栏（灾变、遗物、新生魔艺、铁魔法等）", "官方；1.21.1 最新正式版 9.5.1"),
 "balm": ("lib", "Balm", "Balm", "传送石碑、懒人厨房的前置", OK + "；内嵌 Kuma API"),
 "architectury-api": ("lib", "Architectury API", "Architectury API", "FTB 系列、Let's Do、GriefLogger、OctoLib 的前置", OK),
 "cloth-config": ("lib", "Cloth Config", "Cloth Config API", "潮汐的前置", "官方；1.21.1 最新正式版 15.0.140"),
 "glitchcore": ("lib", "GlitchCore", "GlitchCore", "静谧四季的前置（配置与事件库）", "官方（与静谧四季同一作者）；1.21.1 只有 beta 2.1.0.2。**随静谧四季一并获批破例**"),
 "irons-lib": ("lib", "Iron's Lib", "Iron's Lib", "铁魔法的前置", "官方（铁魔法作者）；最新正式版 2.2.0（铁魔法要求 [1.21.1-2,1.21.1-3)，满足）"),
 "playeranimator": ("lib", "playerAnimator 动画库", "playerAnimator", "铁魔法的玩家动作动画前置", "官方（KosmX）；1.21.1 只有 beta 2.0.4，两平台一致。**随铁魔法方案 B 一并获批破例**"),
 "creativecore": ("lib", "CreativeCore", "CreativeCore", "饮食多样的前置", OK),
 "moonlight": ("lib", "月光库", "Moonlight Lib", "锦致装饰的前置", OK),
 "rhino": ("lib", "Rhino", "Rhino", "KubeJS 的脚本引擎", "官方；最新 2101.2.8 为 beta，取正式版 2101.2.7-build.85（KubeJS 要求 ≥build.81，满足）"),
 "ftb-library-forge": ("lib", "FTB 库", "FTB Library", "FTB 系列前置", "官方（FTB）只在 CurseForge 发布；最新正式版"),
 "supermartijn642s-config-lib": ("lib", "SuperMartijn642 配置库", "SuperMartijn642's Config Lib", "GriefLogger 的前置（仅服务端）", "官方；1.21.1 最新正式版"),
 "almanac": ("lib", "Almanac", "Almanac", "让我消失的前置（仅服务端）", OK + "；内嵌 DungeonConfig"),
 "sophisticated-core": ("lib", "精妙核心", "Sophisticated Core", "精妙背包的前置", OK),
}

# mods.toml 之外的必需前置（语言加载器）
EXTRA_DEPS = {}  # 解析器已按 NeoForge 默认规则识别未写 type 的依赖，暂无需人工补充

CATS = [
 ("tech", "### 2.1 ⚙️ 科技线：机械时代 → 电气时代 → 信息时代"),
 ("adv-world", "### 2.2 ⚔️ 冒险线 · 地形与结构"),
 ("adv-mobs", "### 2.3 ⚔️ 冒险线 · Boss 与怪物"),
 ("adv-dim", "### 2.4 ⚔️ 冒险线 · 维度"),
 ("adv-gear", "### 2.5 ⚔️ 冒险线 · 装备成长"),
 ("adv-explore", "### 2.6 ⚔️ 冒险线 · 探索便利"),
 ("life", "### 2.7 🌾 生活线：种田、钓鱼、养殖、烹饪"),
 ("magic", "### 2.8 ✨ 魔法线"),
 ("building", "### 2.9 🏠 建筑线"),
 ("link", "### 2.10 🔗 串联系统"),
 ("mp", "### 2.11 👥 多人管理"),
 ("perf", "### 2.12 🚀 性能（服务端与通用）"),
 ("ui", "### 2.13 🖥️ 界面与客户端"),
]

def parse_pw(path):
    t = open(path, encoding="utf-8").read()
    g = lambda k: (re.search(r'^%s = "?([^"\n]*)"?' % k, t, re.M) or [None, None])[1]
    d = {"filename": g("filename"), "side": g("side"), "name": g("name")}
    if "[update.modrinth]" in t:
        d["src"] = "Modrinth"; d["pid"] = g("mod-id"); d["vid"] = g("version")
    else:
        d["src"] = "CurseForge"; d["pid"] = g("project-id"); d["vid"] = g("file-id")
    return d

rows = [l.rstrip("\n").split("\t") for l in open(os.path.join(VD, "final.tsv"), encoding="utf-8") if l.strip() and not l.startswith("#")]
order = [r[1] for r in rows]
pw = {}
for f in glob.glob(os.path.join(PACK, "mods", "*.pw.toml")):
    d = parse_pw(f)
    pw[d["pid"]] = d

ja = json.load(open(os.path.join(VD, "jar_analysis.json"), encoding="utf-8"))
# modId -> 项目 slug（只算入包的）
mod2slug = {}
for s in order:
    for m in ja.get(s, {}).get("mods", []):
        mod2slug[m["modId"]] = s
mod2slug["mr_dungeons_andtaverns"] = "dungeons-and-taverns"
# 由其他项目 jar-in-jar 提供的 modId → 归到提供它的项目
def _jij_ids(node):
    out = set()
    for j in node.get("jij", []):
        an = j.get("analysis", {})
        out |= {m["modId"] for m in an.get("mods", [])} | _jij_ids(an)
    return out
for s in order:
    for mid in _jij_ids(ja.get(s, {})):
        mod2slug.setdefault(mid, s)

def info(slug):
    src = [r for r in rows if r[1] == slug][0][0]
    if src == "mr":
        d = json.load(open(os.path.join(VD, "modrinth", slug + ".json"), encoding="utf-8"))
        pid = d["project"]["id"]
        p = pw[pid]
        v = [x for x in d["versions_1211_neoforge"] if x["id"] == p["vid"]][0]
        ver = v["version_number"] + ("（beta）" if v["version_type"] == "beta" else ("（alpha）" if v["version_type"] == "alpha" else ""))
        return dict(p, ver=ver, date=v["date_published"][:10], slug_on=d["project"]["slug"])
    else:
        d = json.load(open(os.path.join(VD, "curseforge", slug + ".json"), encoding="utf-8")) if os.path.exists(os.path.join(VD, "curseforge", slug + ".json")) else {"id": 377897, "slug": "productive-bees"}
        p = pw[str(d["id"])]
        ver, date = CF_VER[slug]
        return dict(p, ver=ver, date=date, slug_on=d.get("slug"))

def own_jij_mods(node):
    out = set()
    for j in node.get("jij", []):
        an = j.get("analysis", {})
        for m in an.get("mods", []):
            out.add(m["modId"])
        out |= own_jij_mods(an)
    return out

def deps(slug):
    n = ja.get(slug, {})
    own = own_jij_mods(n) | {m["modId"] for m in n.get("mods", [])}
    out = []
    for d in n.get("deps", []):
        if d["type"] != "required" or d["modId"] in ("minecraft", "neoforge") or d["modId"] in own:
            continue
        s = mod2slug.get(d["modId"])
        name = M[s][1] if s in M else d["modId"]
        if name not in out:
            out.append(name)
    out += EXTRA_DEPS.get(slug, [])
    return "、".join(out) if out else "—"

def table(cat):
    lines = ["| 中文名 | 英文名 | 版本 | 侧别 | 作用 | 必需前置 | 核验结论 |", "|---|---|---|---|---|---|---|"]
    for s in order:
        if M[s][0] != cat:
            continue
        i = info(s)
        lines.append(f"| {M[s][1]} | {M[s][2]} | {i['ver']} | {SIDE_ZH[i['side']]} | {M[s][3]} | {deps(s)} | {M[s][4]} |")
    return "\n".join(lines)

def lib_table():
    lines = ["| 中文名 | 英文名 | 版本 | 侧别 | 被谁需要 | 核验结论 |", "|---|---|---|---|---|---|"]
    for s in order:
        if M[s][0] != "lib":
            continue
        i = info(s)
        lines.append(f"| {M[s][1]} | {M[s][2]} | {i['ver']} | {SIDE_ZH[i['side']]} | {M[s][3]} | {M[s][4]} |")
    return "\n".join(lines)

def appendix():
    lines = ["| 英文名 | 来源 | 项目 ID | 版本 ID / 文件 ID | 文件名 | 发布日期 | 侧别 |", "|---|---|---|---|---|---|---|"]
    for s in order:
        i = info(s)
        lines.append(f"| {M[s][2]} | {i['src']} | {i['pid']} | {i['vid']} | `{i['filename']}` | {i['date']} | {i['side']} |")
    return "\n".join(lines)

missing = [s for s in order if s not in M]
assert not missing, missing
tpl = open(os.path.join(VD, "modlist_template.md"), encoding="utf-8").read()
for cat, title in CATS:
    tpl = tpl.replace("{{TABLE_%s}}" % cat, title + "\n\n" + table(cat))
tpl = tpl.replace("{{TABLE_lib}}", lib_table()).replace("{{APPENDIX}}", appendix())
cnt = {k: sum(1 for r in rows if r[2] == k) for k in ("both", "server", "client")}
tpl = tpl.replace("{{SERVER_TOTAL}}", str(cnt["both"] + cnt["server"])).replace("{{CLIENT_TOTAL}}", str(cnt["both"] + cnt["client"]))
tpl = tpl.replace("{{COUNT}}", str(len(rows))).replace("{{BOTH}}", str(cnt["both"])).replace("{{SERVER}}", str(cnt["server"])).replace("{{CLIENT}}", str(cnt["client"]))
open(os.path.join(ROOT, "docs", "模组清单.md"), "w", encoding="utf-8").write(tpl)
print("written", len(rows), "mods", cnt)
