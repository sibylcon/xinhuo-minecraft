# 丙-liandong_hints.json 文案对实

复核者：DeepSeek V4.1 Flash ｜ 日期：2026-11-10 17:22 ｜ 对象：`pack/kubejs/config/liandong_hints.json` 的 26 条首次提示（52 行），玩家在菜单「提示记录」里也能逐条重看
口径：照 `docs/任务/Y13-菜单承诺逐条对实.md`（真／空承诺／过期／指错页／未核）。重点核三样：**说的时间点真的到了吗（等级/进度触发）**、**给的做法/材料在现源里成立吗**、**指的入口在菜单里找得到吗**。
只读：未改 `pack/`、`ops/`，未起服、未翻 jar。配方与物品清单用 `tools/reports/costaudit/x4dump.json`（服务端导出，schema 2）反查；模组自带中文只引用 `tools/reports/lang/l7-census.json` 已有记录。

| # | 条目 | 原文 | 结论 | 证据 |
|---|---|---|---|---|
| 1 | hint_tinder | 灌注室放金锭，奥术基座放火把 / 加压反应室转圆石，都能炼火种 | 真 | `data/liandong/recipe/tinder/imbue_gold.json`：ars_nouveau:imbuement，输入 `c:ingots/gold`、基座火把、源 500 → kubejs:tinder；`tinder/react_cobble.json`：mekanism:reaction，64 圆石＋水＋氧 → 火种。第二行省了水和氧气，做法不错 |
| 2 | hint_hearth | 放下右键，投火种加属性 / 火候60才开炉，现在先攒火种 | 真 | `00_components.js:15-18` 注册方块；`31_hearth.js:65-70` 对方块右键开界面；`31_hearth.js:41-59` 投火种升分支，`:43-44` 不足 60 级返回「火候 60 开炉」；`liandong_hearth.json` min_level 60 |
| 3 | hint_mark_bone | 亲手杀骷髅才会掉，留好 / 凑6个加面包和铜币做门珍珠 | 真 | `data/liandong/loot_modifiers/mark_bone.json`：`minecraft:killed_by_player`＋25%＋`#minecraft:skeletons`；`recipe/gateways/bone_1_mark.json`：6 印记＋面包＋2 铜币 → 门珍珠。25% 概率没写，不算错 |
| 4 | hint_mark_rot | 亲手杀僵尸才会掉，留好 / 凑6个加烤土豆和铜币做门 | 真 | `loot_modifiers/mark_rot.json`：killed_by_player＋25%＋`#minecraft:zombies`；`recipe/gateways/rot_1_mark.json`：6 印记＋烤土豆＋2 铜币 → rot_1 门珍珠 |
| 5 | hint_mark_void | 虚空一族的怪亲手杀才掉 / 凑6个加魔源宝石和铜币做门 | 真（术语是自造的） | `loot_modifiers/mark_void.json`：killed_by_player＋50%＋`#liandong:void_family`；`tags/entity_type/void_family.json` 里是末影人/末影螨/潜影贝；`recipe/gateways/void_1_mark.json`：6＋魔源宝石＋2 铜币。「虚空一族」全包只出现在这一句，玩家要自己猜是末影系 |
| 6 | hint_gate_pearl | 对空地上的方块右键开门 / 配方在菜单→挑战→讨伐门 | 真 | 用法：`docs/资料库/专题/08-怪物首领与讨伐.md:129`「在足够开阔的地面对方块右键开门」；入口：`22_guild_ui.js:456` 挑战→`:511` 讨伐门→`:1007-1019` 每扇门按配方文件列「钥匙」材料并写「在工作台做」 |
| 7 | hint_token_bone | 初阶门打完给的奖励 / 4块骸骨令合成镶孔符石 | 真（二阶也给） | `data/liandong/gateways/bone_1.json:109` 奖励 token_bone×1；`recipe/token/bone.json` 4 块 → apotheosis:sigil_of_socketing×1。bone_2 也掉（×2），文案只说初阶不算错 |
| 8 | hint_token_rot | 初阶门打完给的奖励 / 4块腐朽令换4瓶遗物经验 | 真 | `gateways/rot_1.json:98` 奖励 token_rot×1；`recipe/token/rot.json` 4 块 → relics:relic_experience_bottle×4 |
| 9 | hint_token_void | 初阶门打完给的奖励 / 4块虚空令换4块陈旧布匹 | 真 | `gateways/void_1.json:109` 奖励 token_void×1；`recipe/token/void.json` 4 块 → apotheosis:timeworn_fabric×4 |
| 10 | hint_relic | 终极门三首领掉，一次一件 / 打开饰品栏装进纪元遗物槽 | 真 | `gateways/epoch_1.json:12/26/37` 三波＝远古遗骸/马勒迪克图斯/焰魔，`:47` 奖励 epoch_relic_1×1；`data/curios/curios/slots/epoch_relic.json` 定义槽，`data/curios/tags/item/epoch_relic.json` 收这件遗物 |
| 11 | hint_epoch_tech | 终极门科技料，要2个 / JEI 搜精密构件，看机械手序列装配 | 真 | `liandong_epoch.json` key：create:precision_mechanism×2；`x4dump.json` 有 `create:sequenced_assembly/precision_mechanism`（Create 序列装配，部署器/机械手流水线） |
| 12 | hint_epoch_magic | 终极门魔法料，要2个 / 8奥术源质加钢锭，工作台合 | 真（名字两处不一致，见需修 2） | `liandong_epoch.json`：irons_spellbooks:arcane_ingot×2；`x4dump.json` `liandong:arcane_ingot`（crafting）：8× irons_spellbooks:arcane_essence＋mekanism:ingot_steel |
| 13 | hint_epoch_cook | 终极门烹饪料，要2份 / 烤土豆牛排洋葱米饭加碗，台子合 | 真 | `liandong_epoch.json`：farmersdelight:steak_and_potatoes×2；`x4dump.json` 同名配方（crafting）：baked_potato＋cooked_beef＋bowl＋onion＋cooked_rice |
| 14 | hint_epoch_combat | 终极门战斗料，要1个 / 做炽燃余烬召焰魔，打死掉 | 真 | `liandong_epoch.json`：cataclysm:ignitium_ingot×1；`liandong_recipes.json` `liandong:mechanized_burning_ashes`：将熄余烬×2＋精密构件×2＋蜡封组件 → cataclysm:burning_ashes；掉落见 `docs/改造/Y0-走查.md:49`（jar 内 ignis 表 rolls 3 必掉，本轮未进游戏） |
| 15 | hint_lv60_museum | 菜单→图鉴→典藏，点一键登记 / 登记只看一眼，物品不消耗 | 真 | 解锁：`liandong_museum.json:3` min_stage 3，`liandong_level.json:39-48` stages[3]＝60；入口：`22_guild_ui.js:499`（图鉴页→典藏）；按钮 `:1221-1223`「一键登记」；不扣物：`29_museum.js:81-107` 只扫背包/饰品并写凭证，没有 shrink |
| 16 | hint_museum_food | 煎蛋能登记进典藏，先别急着吃 / 火候60后在菜单→图鉴→典藏登记 | 真 | `liandong_museum.json:10` food 分类第 1 项＝farmersdelight:fried_egg；60 级门槛同 #15。登记不消耗，所以「先别急着吃」成立（吃掉要再做一个） |
| 17 | hint_lv60_hearth | 火候60了，合成心火炉 / 提前攒火种，JEI搜配方 | 真 | `data/liandong/recipe/hearth.json` 有心火炉配方（磨制黑石砖＋黄铜机壳＋魔源宝石＋高炉）；`31_hearth.js:43-46` 满 60 级才能投料 |
| 18 | hint_nether | 下界焰魔掉腾炎锭 / 带足火抗、食物和回程物资 | 真（依据资料库既有记录） | `docs/资料库/专题/08-怪物首领与讨伐.md:60`：伊格尼斯在下界燃烧竞技场，掉 ignitium_ingot；掉率见 #14 出处。本轮未进游戏复核 |
| 19 | hint_twilight | 走进暮色传送门，林子很深 / 先找娜迦庭院，打赢娜迦 | 真（依据资料库既有记录） | `docs/资料库/专题/09-独立维度.md:16、39`：暮色水池门→魔法地图→娜迦庭院→娜迦；`docs/改造/06-阶段内容表.md:108` 不改原入口；触发进度 `twilightforest:root` 已核（`Y0-走查.md` 表末注） |
| 20 | hint_end | 先拆黑曜石柱上的水晶 / 深层门珍珠要末影之眼 | 真 | 前半是原版末地机制；后半 `data/liandong/recipe/gateways/deep.json:30`：key E＝minecraft:ender_eye |
| 21 | hint_lv10 | 该接水车和磨机了 / 安山合金和铁留够再做 | 真 | `liandong_level.json:29-38` 阶段 1 名「水轮」、`:39-48` 第 10 级；`x4dump.json`：水车轮＝8 木板＋1 轴，轴＝2 安山合金→8 根，合金＝安山岩＋铁粒/锌粒；磨机＝齿轮＋安山机壳。确实吃合金和铁 |
| 22 | hint_lv30 | 可以备火抗探下界了 / 资源蜂和黄铜也都开了 | **空承诺** | 30 级＝阶段 2「入火」（`liandong_level.json:29-48`），但包里没有任何等级门：`29_museum.js:15` 是唯一读 stage 的解锁（还是 60 级），`10_recipes.js` 无等级锁，`docs/改造/07-阶段入口与锁表.md:88`「不新增等级门」，`docs/改造/06-阶段内容表.md:139/144/147` 黄铜、资源蜂都写「不加等级门」。Y13 同型（`Y13-菜单承诺对实.md:58` 聚变线「开了」）判空承诺。前半句「探下界」是原版可达，成立 |
| 23 | hint_map | 空白地图右键画出周围地形 / 带红X的是探路图，跟着红X走 | 真 | 原版地图；`data/liandong/loot_table/tier/map_tier_2.json:14` decoration `minecraft:red_x`、`:22` 命名「档2探路图」；档箱出（`tier_1.json:45` 指向 map_tier_2） |
| 24 | hint_order | 每天4单委托，做完拿铜币 / 菜单→委托，看今天收什么 | 真（40 级后会变） | `liandong_economy.json:4` daily_orders＝4，orders 各单带 pay（铜）；入口 `22_guild_ui.js:475`「委托」。`liandong_economy.json:753` 起 40/80 级日单数升 6/8，一次性提示在提示记录里会显旧 |
| 25 | hint_order_wheat | 菜单→委托，看今天收什么 / 凑够委托写的数量再交货 | 真 | `liandong_economy.json:6` grain：minecraft:wheat×32、pay 20、min_level 0 |
| 26 | hint_hub | 右键最右的下界之星开菜单，传送页回野外 / 出生点旁摆渡人去各岛，六岛师傅各卖各的 | 真（「最右」不总成立） | 菜单物品 `22_guild_ui.js:1381-1385`（下界之星改名「联动菜单」，第 9 格空才放第 9 格，否则 give）；回野外 `:692-700`；摆渡人·广场 (3,100,6) 紧邻出生点 (2,100,3)（`liandong_hub.json:8、23`）；六岛师傅 `22_guild_ui.js:48-53`＋`liandong_economy.json` island 六组 |

结论汇总：真 25（其中 #18、#19 依据资料库既有记录，本轮未进游戏）、空承诺 1、过期 0、指错页 0、未核 0。

## 需修

1. **hint_lv30 第二行「资源蜂和黄铜也都开了」是空承诺。** 30 级没有任何东西被打开（本服无逐物品等级锁，见上表 #22 证据），玩家到 30 级会去找「新开了什么」而找不到。改成不带「开了」的说法（如「资源蜂和黄铜也该摸了」），或等真做了阶段门再写。同型先例：`docs/改造/Y13-菜单承诺对实.md:58、92` 的 `fusion`。
2. **同一个物品两个中文名。** 提示写「奥术源质」（`liandong_hints.json:76`），模组自带中文也是「奥术源质」（`tools/reports/lang/l7-census.json` 里 irons_spellbooks 自带 zh_cn 引导文本：「奥术源质可以与皮革盔甲合成…」）；但每日委托和收藏写「奥术精华」（`liandong_economy.json:133`、`liandong_collections.json:864`）。玩家在委托/收藏看到的名字可能和物品名对不上。要端测确认物品名后统一——若物品名真是「奥术精华」，就反过来改提示。这条不在提示文件范围内，是核对 #12 时对照出来的。

## 建议（不单独立卡）

- **hint_order 的「每天4单」**：40/80 级后实际 6/8 单（`liandong_economy.json:753-762` quota_tiers）。提示是一次性的，早期正确；若在意提示记录里显旧，可改成「每天几单看委托页」。
- **hint_hub 的「最右」**：`giveMenu` 只在快捷栏第 9 格空时放最右，满格时走 `p.give` 落进任意格。实际几乎总是最右，可不改。
- **hint_mark_void 的「虚空一族」**：全包只有这一句这么叫（标签里是末影人/末影螨/潜影贝），新玩家不一定懂。可在括号里点明「末影人一类」。
- **Y0 走查表的 hint 段已过期**：`docs/改造/Y0-走查.md:55-80` 抄的还是旧文案（如 gate_pearl 第二行、lv60_museum 两行、order 第二行都改过），且表里 25 条、现配置 26 条（`hint_hub` 是后加的）。那是乙类的对象，本题只记一句，免得后面复核拿旧表当准。

## 抽查（反证 3 条）

1. **hint_epoch_magic 的配方**（最容易被写错材料数的一条）：不信文案，直接解 `x4dump.json` 的 `liandong:arcane_ingot`——type `minecraft:crafting`，配料 9 格＝8×`irons_spellbooks:arcane_essence`＋1×`mekanism:ingot_steel`，与「8奥术源质加钢锭，工作台合」逐项对上；同法核了 #13 的 5 样配料。也顺手发现「奥术源质/奥术精华」两个名字（需修 2）。
2. **hint_lv30 的「开了」**（本题最可疑的一条）：反向查「30 级到底开什么」——`27_level.js:80-82` 的 `stage()` 只算出阶段号；全脚本只有 `29_museum.js:15` 拿 stage 当解锁；`10_recipes.js`、`27_level.js` 没有等级配方锁；`docs/改造/07-阶段入口与锁表.md:88` 明确「不新增等级门」；`liandong_level.json` 的 rewards 从 10 级起每 10 级发东西（30 级只发 4 瓶遗物经验），不是开功能。结论：没有「开」这件事 → 空承诺。
3. **hint_lv60_museum「点一键登记」**（最容易指错按钮的一条）：按标题找 GUI——`22_guild_ui.js:1221` 确有 `gold('一键登记')` 按钮，`:1223` 才挂点击；`29_museum.js:81-107` 全程只读 id 写凭证，没有 `shrink`，与「物品不消耗」一致。

## 本题自检（R1 验收 4 条）

1. ★`git status --short pack/ ops/` 前后相同：` M pack/index.toml`、` M pack/kubejs/config/liandong_economy.json`、` M pack/kubejs/config/liandong_level.json`、` M pack/kubejs/config/liandong_menu.json`、` M pack/kubejs/server_scripts/20_economy.js`、` M pack/kubejs/server_scripts/22_guild_ui.js`、` M pack/pack.toml`（都是别的窗口未提交的改动，本题只读）。
2. ★表行数＝26，与配置条数一致：`python3 -c "import json;print(len(json.load(open('pack/kubejs/config/liandong_hints.json'))['hints']))"` → `26`。
3. ★反证 3 条见上。
4. 索引已加行；本题不是甲类，不涉及被复核卡，不加卡记录。
