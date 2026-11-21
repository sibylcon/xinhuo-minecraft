# 23e · 文案语感重写、仪式感与 QoL 精细抛光细案

> **归属**：《薪火》精品化重塑（23 系列）模块五｜**生效依据**：11-20 用户拍板 `1A–5A`  
> **核心使命**：彻底清零全服 **448+ 处 AI 审计免责腔、程序术语与政务审批腔**，建立《薪火》温暖厚重的工匠奇幻语感，为全员“哑巴”的 10 大高光时刻配上声光粒子仪式感，并根治全部高频防烦躁 QoL 痛点。

---

## 一、《薪火》语感宪章（全部执行窗口必守红线）

### 1.1 全服零容忍“黑话禁用词表”（完工前可用正则全量扫描清零！）
以下词汇**严禁出现在任何玩家可见的 JSON 文案、Lore、Tooltip、聊天提示、ActionBar 或 Patchouli 书页中**（代码注释与后台日志除外）：
- **AI 审计免责黑话**：`待验证`、`未实测`、`仅静验`、`实际未验`、`不承诺`、`不保证`、`不构成因果`、`不证明`、`不代表归属`、`不代表已供电`、`不保证回本`、`不检测产源`、`不声称`、`不推断`、`只读快照`、`未纳管`、`非机主认证`、`仅发脉冲`、`旧托管冻结合同`、`另计`、`容差`。
- **程序内部术语与裸 ID**：`UUID`、`服务器刻`、`tick`、`消费者`、`库存写入异常`、`恢复状态未确认`、`池上限`、`有效净伤`、`收据`、`枚举状态(ONLINE/OFFLINE_VERIFIED)`、`minecraft:` / `liandong:` 裸英文 ID、`Create压实`、`Mek终极电路`、`Ars`、`Iron`、`冷汗高温`、`Cloggrum`（应译「扼塞锭」）。
- **冷冰冰政务/公文腔**：`请用本人生存角色办理`、`本人研究`、`本人试炼`、`本人要求`、`本人放室`、`停止原因：`、`核验失败`、`暂未开放`、`按下方缺口留料`、`猎场I报价`。

### 1.2 全服唯一标准命名与前缀表
| 类别 | 唯一标准表达 | 彻底废止的旧称 |
|---|---|---|
| **世界/菜单名** | **《薪火》** / **「薪火仪」** | 联动、联动菜单、账房时钟 |
| **等级与阶位** | **「薪火等级（Lv.X）」** + **「N 阶·阶名」**（永远同时带序数，如 `二阶·开拓`） | 火候、综合等级、单写“文明开拓”不带序数 |
| **货币展示格式** | 统一换算函数 `formatCoins(copper)`：`≥100` 显 `X 金 Y 铜`（如 `25 金`、`1 金 50 铜`），`<100` 显 `80 铜` | 实体币、硬币、主背包硬币、直接写 `2500 铜` |
| **维度与猎区** | `薪火主城`、`生存世界`、`资源世界`、`下界`、`暮色森林`、`幽暗花园`、`末地`；猎区统一 `一区·古原`～`七区·烬界` | 云上主城、地下花园、幽暗领域、罗马 `Ⅰ/I` 混用 |
| **强化体系** | 统一 **「淬火强化」**，道具叫 **「赤焰/苍铁/星芒/鎏金 淬火石 I–X」** | 淬炼/强化混称、攻击强化石（单调名） |
| **聊天框前缀** | 全服仅保留 **4 种统一色标前缀**，严禁再自造 `[林业]` `【账房】` 等 20 种乱斗前缀：<br>· `§6[薪火] ` — 晋升、首杀、全服大事、世界事件<br>· `§b[行旅] ` — 传送、跨维、区域切换、回尸点<br>· `§e[工坊] ` — 锻造淬火、交易买卖、共享机器<br>· `§7[低语] ` — 轻柔提示、探索发现、NPC 问候 | `[提示]`、`【账房】`、`试炼密室：`、`双人勘察：`、`狩猎图鉴：`、`炼药研究：`、`回响灯 · ` 等全部旧前缀 |

---

## 二、全量重点模块文案改写指南（含标准范例库）

执行窗口在清理 [liandong_handbook.json](file:///Users/tirn/Documents/minecraft/pack/kubejs/config/liandong_handbook.json)、[liandong_hints.json](file:///Users/tirn/Documents/minecraft/pack/kubejs/config/liandong_hints.json)、[liandong_y14_text.json](file:///Users/tirn/Documents/minecraft/pack/kubejs/config/liandong_y14_text.json)、[liandong_bestiary.json](file:///Users/tirn/Documents/minecraft/pack/kubejs/config/liandong_bestiary.json)、[liandong_cooperative_plans.json](file:///Users/tirn/Documents/minecraft/pack/kubejs/config/liandong_cooperative_plans.json)、[10_tooltips.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/client_scripts/10_tooltips.js) 及全部 `xh_*.js`、`xinhuo-region` Java 提示时，统一套用以下语感模板：

1. **门禁与条件不足**（不说“拒绝/未满足”，改成“差哪一步 + 温暖指引”）：
   - 物品锁：`§c这件器物需达【二阶·开拓】方可驾驭 §7（先收好，薪火仪可查晋升进度）`
   - 维度锁：`§c迷雾拦住了去路——踏入【暮色森林】需先点燃【三阶·精工】`
   - 晋升缺口：`§e还差一步即可开拓：§f补齐 12 块铁锭与 40 铜钱`
2. **研究悟道与试炼结算**（有成就感、有烟火气，绝不附免责备注）：
   - 机械悟道：`§6[薪火] §e水轮飞转，你领悟了【借水为力】之艺！（薪火经验 +300）`
   - 魔法悟道：`§6[薪火] §d紫晶流光凝成魔源，你踏入了【初窥奥法】之门！（薪火经验 +300）`
   - 试炼进度：`§e古原试炼：已击退 3 / 5 只荒原游荡者`
   - 秘境凯旋：`§6[薪火] §a秘境凯旋！凶兆试炼评级 §6S（95 分）§7｜用时 7 分 01 秒 · 零倒地 · 宝库全清`
3. **世界设备与交互反馈**（把“临床实验/机器日志”改成有画面感的自然描写）：
   - 魔源畜牧站：`§7[低语] 暖润的魔源拂过牧群，小家伙恢复了精神（生命 +4）`
   - 飞艇补给坪：`§e[工坊] 燃料舱已加满 1 桶生物柴油，引擎蓄势待发！`
   - 高塔回响灯：`§b[行旅] 提灯微亮，隐约感应到东北方 12 格处有散落物：钻石剑`
   - 野外靶场射术：`§e[工坊] 箭中靶心！近程成绩 28 / 30 分（用时 4.2 秒），刷新了你的靶场最佳纪录！`
   - 野营分流台：`§e[工坊] 野营补给台已切换至【分流脉冲】模式并启动`
4. **物品 Tooltip 统一双行美学**（[10_tooltips.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/client_scripts/10_tooltips.js) 全面重构）：
   - `kubejs:tinder`（火种）：`§7从金铁与魔源中凝炼的一缕不灭微火` / `§e用途：投入心火炉，长久温养自身体魄与技艺`
   - `kubejs:sealed_component`（蜡封机械组件）：`§7浸过蜂蜡的精铁构件，防潮耐蚀` / `§e用途：制造云端飞艇引擎与高阶精密器械`
   - `kubejs:resonant_mechanism`（共鸣精密构件）：`§7融合首领残响与魔源的齿轮心脏` / `§e用途：铸造通用机械终极电路的核心材料`
   - 40 种淬火石模板：`§7蕴含【赤焰·锋锐】之力的锻打晶石` / `§e用途：在锻造台将武器淬火至 +N（失败不掉级）`

---

## 三、十大核心高光时刻“声·光·景”精确参数表

> 全部选用 Minecraft 1.21.1 原版已内置音效与粒子，**零额外客户端 Mod、极低网络带宽占用**；统一封装到新工具模块 `pack/kubejs/server_scripts/xh_fx.js`，全服脚本一键调用 `XHFx.play(player, 'promotion', ...)`！

| # | 触发事件 | 音效 ID（音量 / 音调） | 粒子类型（数量 / 扩散） | Title / ActionBar / 播报 |
|---:|---|---|---|---|
| 1 | **文明晋升（1→10 阶）** | `minecraft:ui.toast.challenge_complete` (0.9 / 1.0) + 延迟 8t `minecraft:block.bell.resonate` (0.8 / 1.1) | 脚下螺旋升起 `flame`×36 + `end_rod`×24（半径 1.4） | 金色 Title `【二阶 · 开拓】已燃` + Subtitle `新技艺与更广阔的天地为你敞开` + 全服金字贺电 |
| 2 | **工艺研究悟道** | `minecraft:block.amethyst_block.chime` (1.0 / 1.15) + `entity.player.levelup` (0.5 / 1.4) | 环身 `enchant`×30 + `happy_villager`×12 | Subtitle `✨ 研习顿悟 · <研究名>` + 聊天金字提示所得 XP |
| 3 | **猎场/维度试炼完成** | `minecraft:item.goat_horn.sound.1` (0.7 / 1.05) | 头顶绽放 `firework`×20 + `totem_of_undying`×16 | Title `试炼已证` + Subtitle `你已征服<区域名>，快去点燃新阶吧` |
| 4 | **试炼杀怪推进** | `minecraft:entity.experience_orb.pickup` (0.45 / 1.35) | 目标处 `crit`×8 | ActionBar P1：`§e<试炼名>：已击退 X / Y` |
| 5 | **锻造台淬火成功** | `minecraft:block.anvil.use` (0.7 / 1.25) + +7 以上追加 `block.amethyst_block.resonate` (0.8 / 1.2) | 锻造台顶 `lava`×14 + `flame`×18 | ActionBar P1：`§a🔨 淬火成功！<装备名> 升至 +N`（+7/+10 发全服庆贺） |
| 6 | **锻造台淬火失败** | `minecraft:block.fire.extinguish` (0.55 / 0.9) | 锻造台顶 `smoke`×16 | ActionBar P1：`§7火候稍欠，装备完好无损 §e（保底积蓄 X/Y）` |
| 7 | **心火炉投火种** | `minecraft:item.firecharge.use` (0.65 / 1.1) | 炉口上升 `soul_fire_flame`×15 + `flame`×10 | ActionBar P1：`§6薪火微旺！<分支名> 升至 Lv.N` |
| 8 | **跨维 / 猎场 / 摆渡传送** | `minecraft:block.amethyst_cluster.step` (0.6 / 1.4) + `entity.enderman.teleport` (0.35 / 1.2) | 落地环身 `portal`×24 + `end_rod`×10 | 2.5 秒精简 Title `<目的地名>` + 1 行氛围短语 |
| 9 | **Boss 首杀 / 秘境 S 评** | `minecraft:item.goat_horn.sound.0` (0.8 / 1.0) | 击杀者周身 `totem_of_undying`×32 | 全服金字战报 `§6[薪火] §e<玩家> §f首次斩落了 §c<首领名>§f，威名传遍原野！` |
| 10 | **门禁拦截 / 禁区警告** | `minecraft:block.note_block.bass` (0.6 / 0.75，节流 1.5s 防止连点噪音) | 面前 `smoke`×6（猎场未解锁区边界显示 `flame` 警示线） | ActionBar P0（锁定 2 秒不被经验条顶掉） |

---

## 四、十大“消灭烦躁” QoL 施工明细清单

1. **40 种淬火石差异化图标资产（批量脚本/像素绘）**：
   - 在 `pack/kubejs/assets/kubejs/textures/item/` 下生成 40 张清晰 16×16 像素图标（或 12 张基底按颜色+角标区分）：
     - 4 色专精：**赤焰红（攻）**、**苍铁蓝（防）**、**星芒紫（魔）**、**鎏金黄（通）**；
     - 3 档形态：**I–III 碎晶**、**IV–VI 棱晶**、**VII–X 辉核**（角标带清晰罗马数小字或亮光晕）；
   - 更新 [00_components.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/startup_scripts/00_components.js) 取消全写死 `minecraft:item/amethyst_shard`！
2. **工坊助手易用化大修（[WorkshopAssistantMenu.java](file:///Users/tirn/Documents/minecraft/pack/compat/xinhuo-region/src/main/java/cn/xinhuo/region/WorkshopAssistantMenu.java) & [WorkshopAssistantBlock.java](file:///Users/tirn/Documents/minecraft/pack/compat/xinhuo-region/src/main/java/cn/xinhuo/region/WorkshopAssistantBlock.java)）**：
   - 恢复 `quickMoveStack`（Shift+左键快捷放入/取出材料与产物），保留仅防复制的合法边界检查；
   - 取消每次右键打开向聊天栏刷 3 行操作说明（仅首次使用时温和发 1 句引导）；
   - 第 70 行升级提示改走 `Item.getDescription()` 翻译组件，彻底消灭 `minecraft:copper_ingot` 英文 ID 泄漏；
   - 搬迁改为：**潜行 + 空手/扳手右键空箱态工坊助手**直接回收成保留等级的打包方块物，随手放新位置即可（废除 6 步手敲 `/assistant_move`）。
3. **无床死亡与回尸点无缝衔接**：
   - 修改 [50_hub.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/50_hub.js#L57-L67)：死亡无床传回主城时，**不再默默抹掉死亡坐标**，而是单独记录 `ld_last_death` 并发送 1 行暖心提示：`§b[行旅] 你已平安回到主城整备；薪火仪 → 行旅星图 可免费回返遗体附近一次（坐标 X, Y, Z）`。
4. **研究与图鉴防白干机制**：
   - [xh_research.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/xh_research.js)：玩家提前一阶亲手造出下一阶研究设备时，后台静默记录“已掌握”并给 1 行温和提示，升入对应阶位时**自动完成该项研究，无需逼玩家重新造一遍**！
   - [xh_hunting_study.js](file:///Users/tirn/Documents/minecraft/pack/kubejs/server_scripts/xh_hunting_study.js)：放开弓箭、弩与法术投射物终结计入狩猎图鉴，彻底解决远程与法师白打的痛点。
5. **灌溉站重启持久化**：
   - [FieldWaterIrrigation.java](file:///Users/tirn/Documents/minecraft/pack/compat/xinhuo-region/src/main/java/cn/xinhuo/compat/FieldWaterIrrigation.java)：将灌溉水罐绑定存入区块/SavedData 持久层，消除每次重启服务器都要跑回农田重新登记的烦躁。
6. **锻造台丝滑连点淬火**：通过 `23a` 的「淬火炉台」GUI 实现，彻底替代 40 次蹲右键+背包动一格即作废的折磨体验。
7. **收藏 2 步极速上交**：提供「一键提交富余（自动锁定晋升用料）」+ 单击交 1 份 / Shift 交全部富余，彻底取代原 4 页嵌套状态机。
8. **个人偏好设置静音权**：在菜单「设置」允许玩家独立关闭侧边栏 HUD、关闭技能升级叮咚音、静音全服强化/首杀播报，满足沉浸建造党需求。
9. **聊天栏防刷屏节流**：门禁拦截、主城保护、NPC 问候均内置 `1.5s – 5s` 冷却防刷屏。
10. **世界事件轻氛围点缀**：月相升起、首次踏入新维度、首次见到新 Boss 时，仅用克制的一句话低语烘托氛围，绝不长篇大论打断游玩。

---

## 五、本模块涉及文件范围与肉眼验收标准

- **主要写入文件**：`pack/kubejs/server_scripts/xh_fx.js`（新增）、`pack/kubejs/config/liandong_hints.json`、`liandong_y14_text.json`、`liandong_bestiary.json`、`liandong_cooperative_plans.json`、`liandong_handbook.json`（降级归档或瘦身清理）、`pack/kubejs/startup_scripts/00_components.js`、`pack/kubejs/client_scripts/10_tooltips.js`、`pack/kubejs/assets/kubejs/textures/item/**`、`pack/kubejs/assets/liandong/lang/zh_cn.json`、全部 `xh_*.js` 提示文本、`pack/compat/xinhuo-region/`（工坊助手、牧场、飞艇补给坪、射术、野营分流台、灌溉持久化）。
- **肉眼验收标准**：
  1. 用关键词正则全量扫描 `pack/kubejs/config/` 与面向玩家脚本：`待验证|未实测|仅静验|不承诺|不保证|服务器刻|完整UUID|消费者|本人放室` 命中数为 **0**。
  2. 依次实操「点燃文明晋升」「水轮悟道」「击杀猎场试炼怪」「锻造台淬火成功与失败」「心火炉投火种」「主城摆渡与进猎场」，**全部 10 类节点声、光、文字反馈清晰悦耳且绝不互顶**。
  3. 背包里并排放入 8 颗不同专精不同等级的淬火石，一眼能凭颜色和形状分辨；工坊助手支持 Shift 快捷存取、不刷屏、无英文 ID，且可空手潜行一键回收搬迁。
  4. 无床死亡回城后，按提示 2 次点击即可免费回到尸体附近拿回装备。

---

## 六、《薪火》语感圣经与全品类标杆范文库（Few-Shot 锁味模板）

> **致所有下游执行模型（OpenAI / DeepSeek / GLM 等）**：以下范文为《薪火》唯一语感基准。扩写任何未给出原文的台词、Lore、提示语或《薪火录》段落时，**必须照此节奏与质感仿写**——短句、有温度、带炉火与远行的工匠奇幻画面感，绝不写说明书与免责声明。

### 6.1 语感三律（写前必核）
1. **短而有画面**：单条聊天提示尽量 ≤ 28 字；Title 2–6 字，Subtitle ≤ 16 字；宁可少说半句留白，绝不堆叠逗号和括号注释。
2. **用世界观说规则**：不说“权限未解锁”，说“火候未至”；不说“传送消耗 65 铜”，说“备妥 65 铜渡资，云舟即刻启程”；不说“已拦截”，说“迷雾拦住了去路”。
3. **只说下一步，不责怪玩家**：每条失败/缺料提示都自然顺出一条出路（去哪攒、差哪两样），让玩家看完觉得“噢，顺手去弄一下就好”。

### 6.2 全品类满分标杆范文（每类照抄其韵律）

- **① 物品双行 Lore（黄金公式：`§7` 意象短句 + `§e` 直白用途）**
  - `§7封存着潮汐低鸣的青铜罗盘` / `§e用途：右键开启薪火仪，纵览行旅与十阶技艺`
  - `§7经烈火七锻仍不褪赤芒的锋晶` / `§e用途：在锻造台为武器淬火，失败仅蓄保底、绝不碎装`
  - `§7取自霜魔心核的永冻结晶，触手刺骨` / `§e用途：缝制耐暑寒域内衬，或炼制高阶冷却淬火石`
  - `§7百味归炉后留下的烟火余韵` / `§e用途：常尝新菜可强健体魄，已解锁的增益永不因阵亡丢失`

- **② 门禁与边界拦截（礼貌、克制、指明阶位）**
  - `§c器物犹烫——驾驭此宝需先点燃【五阶·远征】§7（先妥善收起吧）`
  - `§c前方迷雾尚浓，踏入【幽暗花园】需达【四阶·启灵】`
  - `§7[低语] 猎场风高夜险，此地无法安床或立碑；营地石碑可随时免费送你回城。`
  - `§7[低语] 女仆能替你打理田亩与仓房，但登阶的试炼与首杀，仍需你亲手执剑。`

- **③ 高光庆贺与全服播报（有分量、不浮夸）**
  - `§6[薪火] §e<玩家> §f点燃了 §6【三阶·精工】§f，齿轮与星火从此有了新的回响！`
  - `§6[薪火] §e<玩家> §f一锤定音，将 §d<装备名> §f淬火至 §6+10§f，炉火映亮半城！`
  - `§6[薪火] §e<玩家> §f独闯寒原，首次斩落 §c<首领名>§f，凯歌传回薪火圣殿！`

- **④ NPC 鲜活问候（一句见人设，绝不官腔）**
  - 温和长者：`§7[低语] 季明颔首微笑：「风里带着新泥的味儿，看来你在原野上站稳脚跟了。」`
  - 豪爽铁匠：`§e[工坊] 铁山拎起铁钳一指炉口：「好胚子别藏着，拿上来，趁火旺打两锤！」`
  - 精明掌柜：`§e[工坊] 钱满仓拨了拨算盘珠：「铜钱流水才生财，今天是来置货，还是来兑大单？」`
  - 洒脱渡客：`§b[行旅] 阿川扬手解开缆绳：「风向正好，报个岛名，这就送你过去。」`

### 6.3 绝杀反面教材表（OpenAI 最易犯的 6 种“毁氛围”改写，严禁出现！）

| 毁氛围错误写法（❌ 严禁） | 薪火标准写法（✅ 必须） |
|---|---|
| `【系统提示】核验失败：当前阶段不足（需要阶段3，当前阶段1），请完成前置条件后再试。` | `§c迷雾拦住了去路——踏入【暮色森林】需先点燃【三阶·精工】` |
| `温馨提示：为了防止逃课，猎场维度已禁用 /sethome 和床（注：可通过营地石碑返回）。` | `§7[低语] 荒原之上无处安眠，不可设家或放床；营地石碑可随时免费送你回城。` |
| `恭喜你完成了研究任务「借水为力」，系统已自动发放 300 综合经验至你的账户。` | `§6[薪火] §e水轮飞转，你领悟了【借水为力】之艺！（薪火经验 +300）` |
| `余额不足！检测主背包与钱包总额共 35 铜，本次操作需消耗 80 铜，尚缺 45 铜。` | `§e钱袋还差 §645 铜§e（需 80 铜，现存 35 铜）§7— 接两单悬赏很快凑齐` |
| `（说明：本功能为异步结算，不保证立即生效，实际效果以服务端状态为准）` | **直接删除！** 游戏面向玩家永远不写技术免责词。 |
| `玩家已成功进入二区猎场（hunting_2，推荐二阶及以上）。` | Title `迷 雾 幽 林` / Subtitle `§7二区猎场 · 林深箭冷，步步留神` |
