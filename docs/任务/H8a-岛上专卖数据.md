# H8a 岛上专卖数据（六座方向岛各 6 件只在城里卖的货）

- 状态：☑ 自检通过（11-08 Codex；Claude 预审改一件；静态，随发布卡合并验收） ｜ 档位：**合并验收**（进包不动线上，随下一张发布卡统一复核） ｜ 推荐：**数据** ｜ 依赖：— ｜ 要起测试服：否
- 写入范围：`pack/kubejs/config/liandong_economy.json`（只加顶层 `island`，其余一字不改）、`tools/scripts/datacheck.py`（只在 `economy()` 末尾 `self.economy_summary = ...` 之前追加岛上专卖检查，并在 summary 里加一项 `'岛上专卖'`）、本卡、STATUS 自己那行、`docs/踩坑.md` 追加。
- 规划：`docs/改造/10-主城二期.md` 第 7 节（一岛一方向）。脚本和 NPC 由 H8b 做，本卡只放数据和校验。

## 目标
玩家 30 分钟内能感到：主城空着的六座岛各有一个师傅，卖的是**菜单商店里买不到、野外起步又难凑**的东西，想要就得去那座岛。
- 玩家口吻：「渔港的渔夫卖幸运鱼饵，菜单里没有，我坐摆渡过去买两份。」
- 借鉴：Hypixel SkyBlock 主城各区的商人（农场区卖种子和锄头、矿区卖镐子和火把、法师区卖魔法材料，每个区的商人只卖本区的东西）——这就是 SkyBlock 玩家在主城里跑来跑去的主要理由。我们改的地方：不卖原版基础材料（菜单商店已有），只卖各方向模组的起步件。
- SkyBlock 对标：第 2 节第 3 条（产物用途：种子/零件是自用的长期消耗）、第 4 条（每座岛至少两个模组）。

## 现状（写卡者 11-08 已查清，不用再查）
1. `liandong_economy.json` 现有顶层键：`version, daily_copper, daily_orders, orders, goods, skill_names, system`；`system.buy` 是菜单商店卖的 22 样（玻璃、原木、种子 `minecraft:wheat_seeds`、树苗、骨粉、面包、箭、桶、拴绳、命名牌、鞍、经验瓶、回城卷轴、背包、拾取升级、水袋、地图、末影珍珠……），`system.sell` 是收购表（含 `ars_nouveau:source_gem`、`apotheosis:gem_dust`、`mekanism:ingot_osmium`、`farmersdelight:rice`、`minecraft:honeycomb` 等）。
2. 价格量级参照（`system.buy`）：种子 4 铜、树苗 6、骨粉 8、桶 15、拴绳 10、命名牌 40、鞍 60、背包 80、末影珍珠 60。
3. 阶段锁：`pack/kubejs/config/liandong_level_migration_rules.json` 的 `items[].stage` + `ids`（11-08 更正：数组名是 `items` 不是 `rules`）（通配符写法，用 Python `fnmatch` 判断）。例：`mekanism:configurator`、`mekanism:jetpack*` 命中 stage 2 → 不能卖。
4. 下面候选已在全量台账里确认存在（`python3 tools/scripts/auditq.py <ID>` 可复查）；还没逐件判阶段锁和定价，这是本卡要做的。
5. H8b 的菜单页用 `Item.of(id).getHoverName()` 显示名字（服务端语言表只有英文，踩坑 198），所以**不用写中文名字段**。

## 岛与键（H8b、H5 都按这个键，别改）
| 键 | 岛 | 师傅 | `col`（师傅页里「看收藏进度」跳的菜单页） | 候选池（至少挑 6 件，来自 ≥2 个模组，原版算一个） |
|---|---|---|---|---|
| fishing | 东南岛·渔港 | 渔夫 | col_fishing | `tide:lucky_bait` `tide:magnetic_bait` `tide:angling_table` `tide:fish_display`；不够用 `python3 tools/scripts/auditq.py --mod tide`、`--mod oceansdelight` 补渔具/饵/海鲜食材 |
| farming | 西南岛·农庄 | 农夫 | col_farming | `farmersdelight:cabbage_seeds` `farmersdelight:tomato_seeds` `farmersdelight:onion` `farmersdelight:rich_soil` `farmersdelight:organic_compost` `vinery:red_grape_seeds` `vinery:white_grape_seeds` `herbalbrews:tea_blossom` `herbalbrews:coffee_beans` `minecraft:cocoa_beans` `minecraft:melon_seeds` `minecraft:pumpkin_seeds` |
| husbandry | 北远岛·牧场 | 牧人 | col_husbandry | `productivebees:bee_cage` `productivebees:sturdy_bee_cage` `productivebees:honey_treat` `productivebees:advanced_oak_beehive` `naturalist:snail_shell` `minecraft:egg` `minecraft:hay_block` |
| mining | 东北远岛·矿崖 | 矿工 | col_mining | `create:raw_zinc` `mekanism:raw_osmium` `mekanism:raw_tin` `minecraft:lapis_lazuli` `minecraft:tnt` `minecraft:iron_pickaxe`；备选 `mekanism:raw_lead` `minecraft:raw_copper`（11-08 Claude：紫水晶碎片是讨伐门材料已剔除，补锡原矿；三件均已核未命中阶锁、不在菜单、全量用途无 gateway/epoch） |
| engineering | 东远岛·工坊 | 匠师 | col_engineering | `create:cogwheel` `create:shaft` `create:andesite_casing` `create:wrench` `create:goggles` `create:water_wheel`；不够用 `auditq.py --mod mekanism` 找阶 ≤1 的件 |
| arcana | 东北岛·灵亭 | 术士 | museum_spell | `ars_nouveau:novice_spell_book` `ars_nouveau:worn_notebook` `ars_nouveau:blank_parchment` `ars_nouveau:magebloom` `ars_nouveau:sourceberry_bush` `irons_spellbooks:common_ink` |

## 需读
- `pack/kubejs/config/liandong_economy.json` 的 `system` 段（看格式和价位）。
- `pack/kubejs/config/liandong_level_migration_rules.json` 全文（判阶段锁）。
- `tools/scripts/datacheck.py` 的 `economy()`（第 1298 行起，约 30 行）。

## 步骤
1. 逐件筛候选，每座岛定 **正好 6 件**，规则（逐条判，判下来的理由记进执行记录的表里）：
   - 不命中 `liandong_level_migration_rules.json` 里任何 `stage >= 2` 规则（fnmatch）。
   - 不在 `system.buy` 里（菜单能买的不进专卖）。
   - 不是首领掉落、阶段门/讨伐门材料、纪元终极物品材料：用全量索引判，`python3 -c "import json;u=json.load(open('tools/reports/costaudit/uses.json'));print([x for x in u.get('<ID>',{}).get('used',[]) if 'gateway' in x or 'epoch' in x])"` 输出非空就去掉（`auditq.py` 只显示前 8 条用途，不能用它判这条）。
   - 每座岛的 6 件至少来自 2 个模组（原版算一个）。
   - 优先「拿到马上能用」：种子能种、饵能挂、零件能装、书能开法术；纯装饰排最后。
2. 定价（铜，正整数，`count` 是一份的个数）：
   - 世界掉落的种子/作物/原矿：一份 4 个，6–12 铜。
   - 有配方的件：按配方材料在 `system.buy` 或同量级里的价格合计 ×1.5 取整；查不到材料价的按 15–40 铜。
   - 功能方块和书（钓鱼台、展示台、新手法术书、蜂箱）：40–80 铜，不超过 80。
   - 同一物品若在 `system.sell` 里：`cost × sell.count > sell.pay × featured_mult × count × 4`（与现有防套利规则同口径），否则提价或换件。
3. 改 `liandong_economy.json`，在顶层末尾加：
   ```json
   "island": {
     "fishing":     {"npc": "渔夫", "col": "col_fishing",     "goods": {"<键>": {"item": "<ID>", "count": 4, "cost": 8}, "...": {}}},
     "farming":     {"npc": "农夫", "col": "col_farming",     "goods": {}},
     "husbandry":   {"npc": "牧人", "col": "col_husbandry",   "goods": {}},
     "mining":      {"npc": "矿工", "col": "col_mining",      "goods": {}},
     "engineering": {"npc": "匠师", "col": "col_engineering", "goods": {}},
     "arcana":      {"npc": "术士", "col": "museum_spell",    "goods": {}}
   }
   ```
   `goods` 的键用小写英文加下划线（如 `lucky_bait`），顺序即菜单顺序（先放最实用的）。上面只是格式示意，`goods` 每岛填 6 项。
4. 改 `datacheck.py` 的 `economy()`，在 `self.economy_summary = ...` 那行之前追加（未运行，照写失败就按报错自改）：
   ```python
   island = econ.get('island')
   cols = {'col_fishing', 'col_farming', 'col_husbandry', 'col_mining', 'col_engineering', 'museum_spell'}
   if not isinstance(island, dict) or set(island) != {'fishing', 'farming', 'husbandry', 'mining', 'engineering', 'arcana'}:
       self.fail(path, 'island 须正好有 fishing/farming/husbandry/mining/engineering/arcana 六座岛')
       island = {}
   buy_items = {r.get('item') for r in system.get('buy', {}).values()}
   npcs = set()
   for key, isle in island.items():
       where = str(path) + '/island.' + key
       if not isinstance(isle.get('npc'), str) or not isle['npc'] or isle['npc'] in npcs:
           self.fail(where, 'npc 须是不重复的非空名字')
       npcs.add(isle.get('npc'))
       if isle.get('col') not in cols:
           self.fail(where, 'col 不是已知的收藏/典藏页')
       goods = isle.get('goods')
       if not isinstance(goods, dict) or len(goods) != 6:
           self.fail(where, 'goods 须正好 6 件'); continue
       mods = set()
       for gk, row in goods.items():
           gw = where + '.goods.' + gk
           if not re.fullmatch(r'[a-z_0-9]+', gk):
               self.fail(gw, '键只能是小写英文、数字、下划线')
           self.ref('items', row.get('item'), gw)
           for field in ('count', 'cost'):
               if not positive(row.get(field)):
                   self.fail(gw, field + ' 必须为正整数')
           if positive(row.get('cost')) and row['cost'] > 80:
               self.fail(gw, 'cost 不超过 80')
           if row.get('item') in buy_items:
               self.fail(gw, '菜单商店已在卖，不进专卖')
           mods.add(str(row.get('item', '')).split(':')[0])
           for s in system.get('sell', {}).values():
               if s.get('item') == row.get('item') and all(positive(v) for v in (row.get('cost'), row.get('count'), s.get('pay'), s.get('count'))):
                   if s['pay'] * system.get('featured_mult', 1) * row['count'] * 4 > row['cost'] * s['count']:
                       self.fail(gw, '专卖价低于收购价的四倍，可套利')
       if len(mods) < 2:
           self.fail(where, '6 件须来自至少 2 个模组（原版算一个）')
   ```
   并在 `self.economy_summary` 字典里加 `'岛上专卖': sum(len(i.get('goods', {})) for i in island.values())`。
5. 跑 `python3 tools/scripts/datacheck.py`。

## 验收
1. ★`python3 tools/scripts/datacheck.py` → 0 错误，摘要里 `岛上专卖` 为 36。
2. ★反例：把任一件的 `item` 临时改成 `minecraft:nope` → 报引用错；把任一件改成 `minecraft:wheat_seeds` → 报「菜单商店已在卖」；都改回后再跑一次 0 错误。
3. 执行记录里有 36 件的表：岛、物品 ID、模组、`count`、`cost`、阶段锁判定（未命中/命中哪条）、为什么玩家想要（一句话）。
4. `git diff --stat` → 只有写入范围内的文件。

## 不做
- 不改 `system`、`orders`、`goods` 等现有段，不改脚本（`20_economy.js`、`22_guild_ui.js` 由 H8b 改）。
- 不卖阶 ≥2 的东西、不卖菜单商店已有的东西、不加「每日限购」。
- 不加岛的设定文字、师傅台词。

## 断点核实
- 步骤 3：`python3 -c "import json;d=json.load(open('pack/kubejs/config/liandong_economy.json'));print({k:len(v['goods']) for k,v in d.get('island',{}).items()})"` → 六岛各 6。
- 步骤 4：`grep -n "岛上专卖" tools/scripts/datacheck.py` 有输出。

<!-- task-record-archive path="历史记录/H8a-岛上专卖数据.md" sha256="0d761627f92cc383ff5ecc4d9194ec786f801fd7bc6cff54bf2a87c7186fb6a7" -->
## 执行记录

此前的执行、失败、修订与复核过程保存在[完整历史记录](历史记录/H8a-岛上专卖数据.md)，原文及证据不删。下方保留后续结论及其未测/适用限制；卡头状态原样保留，旧记录不构成当前施工授权。
<!-- /task-record-archive -->
### 11-08 Codex · 步骤 5 与验收
- ★实际执行 `python3 tools/scripts/datacheck.py`（反例恢复后独立顺序执行）：退出 0，`通过: true`、`错误: []`、`岛上专卖: 36`；完整证据 `tools/reports/t5/datacheck.json`。系统出售仍22、收购仍25。
- ★反例实跑：`minecraft:nope` 退出1，`items 不存在：minecraft:nope`；`minecraft:wheat_seeds` 退出1，`菜单商店已在卖，不进专卖`。两次只改渔港 lucky_bait 的 item，finally 按原始字节恢复；最终该项为 `tide:lucky_bait`。起初正例与反例有运行重叠，首轮输出不作正例证据，以全部反例结束后恢复的最终运行作为通过证据。
- 验收3：以上36件表完整；筛选脚本逐件断言注册表台账、阶段规则、全量门/纪元用途、菜单重复与严格防套利公式均通过。
- 验收4：`git diff --stat` 已核，本卡改动仅 economy、datacheck、本卡及 STATUS；另有 Y6 卡与走查文件的并行改动，未触碰、未覆盖。economy 原有顶层段内容已在写入时断言一致。
- 证据等级：静；NPC交互/路线/端/人/久未测，由 H8b 和后续发布承担。本卡未起服、未碰线上、未提交。状态为☑，H8b依赖满足；README 不在写入范围，由 Claude 收卡时同步。

## 验收记录
- 11-08 12:55 Claude 预审（不代替发布卡复核）：
  - 发现 1 处问题已改：`naturalist:snail_shell` 是收藏 `monster_parts`（上交类）的目标物，`liandong_collections.json` 规定「deposit 物品不得出现在系统商店 buy 里」——岛上专卖卖它等于花铜刷收藏里程碑（Ⅳ、Ⅴ 档给永恒织物、镶孔符印）。datacheck 原只查 `system.buy`/`goods`，漏了新 `island`。改：牧人第 6 件换 `naturalist:capture_net`（捕虫网 1 个 20 铜，Naturalist 抓蝴蝶/蜗牛等的工具，拿到马上能用；无阶锁、不在菜单、无门/纪元用途、非上交物）；`datacheck.py` 收藏段把 `island` 各岛货品并入「可买清单」。反例：只改校验器时报 `monster_parts：上交物品不得出现在系统商店可买清单：naturalist:snail_shell`；换件后 `静态数据校验：通过；引用 2076 项；问题 0 项`，岛上专卖 36。
  - 执行记录表第 1 行物品 ID 误写 `minecraft:wheat_seeds`（实际 json 为 `tide:lucky_bait`），已订正表格。
  - 其余核过：阶锁只命中阶 1（水车/轴/齿轮/新手法术书，卡规定 <2 可卖，且迁移规则是「设计下限」非运行时锁）；原矿 2–2.5 铜/个，锭收购 ≤0.47 铜/个（含 1.5 倍推荐），无套利；36 件不在 orders/goods；旅程进度里的水车、新手书等是一次性进度，买来走捷径可接受。
- R1 初审 11-09 DeepSeek V4.1 Flash：过 12 条、未核 2 条（临时改源的反例、混提交里的 diff 范围），结论无错，见 `docs/复核/甲-H8a.md`。
