# H8b 岛上师傅（六座方向岛各站一个师傅，右键开本岛专卖）

- 状态：⬜ ｜ 档位：**合并验收**（进包不动线上，随下一张发布卡统一复核＋起服） ｜ 推荐：**主程** ｜ 依赖：H8a ☑ ｜ 要起测试服：是（`scenario.py h8b`）
- 写入范围：`pack/kubejs/config/liandong_hub.json`（只在 `npcs` 末尾加 6 项、`_说明` 末尾补一句）、`pack/kubejs/server_scripts/20_economy.js`（只加 `islebuy` 分支和它的返回语）、`pack/kubejs/server_scripts/22_guild_ui.js`（只加 TITLES 6 项、PAGES 6 项、新函数 `isle`）、`tools/scenarios/h8b.js`（新建）、`tools/scenarios/h2.js`（只改 NPC 数量断言一行）、本卡、STATUS 自己那行、`docs/踩坑.md` 追加。
- 规划：`docs/改造/10-主城二期.md` 第 7 节。数据由 H8a 放好（`liandong_economy.json` 的 `island`）。

## 目标
玩家 30 分钟内能感到：主城那几座原来空着的岛上，各站着一个头顶写着「渔夫」「农夫」……的村民，右键是一页只有这里才买得到的东西，旁边一格能直接看这个方向的收藏进度。
- 玩家口吻：「矿崖上那个矿工卖锌矿和紫水晶，菜单商店没有，先买一份回去开工。」
- 借鉴：Hypixel SkyBlock 主城各区的区域商人（农场商人、矿区商人、法师），每区一个，只卖本区的东西；我们只在主城里能买，菜单开不了这一页。
- SkyBlock 对标：Hub 一栏（主城是办事中心，`docs/SkyBlock对标.md`）；第 2 节第 2 条（师傅页有一格直达收藏进度）。

## 现状（写卡者 11-08 已查清，不用再查）
1. NPC 机制：`liandong_hub.json` 的 `npcs` 每项 `{name, page, x, y, z, yaw}`；`50_hub.js` 的 `ensureNpcs` 在区块已加载时用 `summon villager` 生成一次（`ld_hub_npc_<name>` 标记），右键 → `npcInteract` → `LDGui.open(p, page)`。远岛的 NPC 要等有人走近、区块加载才生成，不用另写补位。
2. `datacheck.py` 的 `hub_script()` 要求 NPC 的 `page` 出现在 `22_guild_ui.js` 的 `TITLES` 里——所以 6 个新页名必须进 TITLES，不用改 datacheck。
3. 菜单：`22_guild_ui.js` 第 36 行 `TITLES`、第 1161 行 `PAGES`；`put(gui, x, y, stack, name, lines, onLeft, onRight, onShift)`；`nav(gui, st, p, page, x, y, icon, name, lines)`；`act(gui, st, p, fn)`（执行、记最近结果、刷新、底栏提示）；`statusItem(gui, p)` 在 (4,5) 画最近结果；`coins(p)` 身上铜数；`itemName(id)` 取物品名组件（不能用字符串名，踩坑 198）；收藏页 `col_fishing/col_farming/col_husbandry/col_mining/col_engineering` 和典藏页 `museum_spell` 都已在 PAGES 里。`go()` 每次换页会打 `[ldtel] menu <玩家> <页名>`，遥测自动有，不另加。
4. 交易：`20_economy.js` 的 `transact(server, p, kind, key)` 第 171 行 `sysbuy` 分支：`g=cfg.system.buy[key];if(!g)throw Error('未知商品');money(a,-g.cost);add(a,g.item,g.count);`；第 218 行附近 `if(kind==='sysbuy')return '购买成功。';`——新分支**必须**也走这句返回，否则会掉到最后一行读 `o.skill`（`o` 为空）报错。`/guild` 命令只注册 `sell`、`buy`，玩家没法用命令直接调新分支。
5. 落点：每岛到达点周围 5×5 同高可站（`tools/reports/hub2/islands.json`）；师傅站到达点**南边 2 格**（z+2）、面朝北看到达点（yaw 180）。H5 的摆渡人站东边 2 格，不冲突；H7 灵萤离到达点 ≥12 格，离师傅 ≥10 格。
6. `h2.js` 第 38 行断言 `LDHub.cfg.npcs.length === 6`，加 NPC 后会失败，改成 `>= 6`。

## 需读
- `pack/kubejs/server_scripts/22_guild_ui.js` 第 30–140 行（TITLES、put/nav/act/statusItem）、第 587–640 行（orders/shop 页写法）、第 1161–1180 行（PAGES）。
- `pack/kubejs/server_scripts/20_economy.js` 第 152–230 行（transact）。
- `tools/scenarios/h2.js` 前 60 行（夹具写法、`fake()/dropFakes()`、PHASES 头）。

## 步骤
1. 改 `liandong_hub.json`，`npcs` 末尾加（`name` 与 H8a 的 `island.<键>.npc` 一致）：

   | name | page | x,y,z | yaw |
   |---|---|---|---|
   | 渔夫 | isle_fishing | 147,87,140 | 180 |
   | 农夫 | isle_farming | -158,94,179 | 180 |
   | 牧人 | isle_husbandry | 16,95,-184 | 180 |
   | 矿工 | isle_mining | 193,97,-40 | 180 |
   | 匠师 | isle_engineering | 198,89,42 | 180 |
   | 术士 | isle_arcana | 140,79,-123 | 180 |

   `_说明` 末尾补：「渔夫/农夫/牧人/矿工/匠师/术士是 H8b 岛上师傅（page isle_<岛键>），卖 liandong_economy.json 的 island 专卖。」
2. 改 `20_economy.js` 的 `transact`：
   - 在 `sysbuy` 分支后加（未运行）：
     ```js
     } else if(kind==='islebuy') {
       var ik=String(key).split('/'), isle=cfg.island&&cfg.island[ik[0]];
       g=isle&&isle.goods[ik[1]];if(!g)throw Error('没有这件货');
       if(typeof LDHub==='undefined'||!LDHub.isHub(p))throw Error('只有在主城的岛上才能找师傅买');
       money(a,-g.cost);add(a,g.item,g.count);
     ```
   - 把 `if(kind==='sysbuy')return '购买成功。';` 改为 `if(kind==='sysbuy'||kind==='islebuy')return '购买成功。';`。
3. 改 `22_guild_ui.js`：
   - `TITLES` 加：`isle_fishing: '渔夫 · 渔港专卖', isle_farming: '农夫 · 农庄专卖', isle_husbandry: '牧人 · 牧场专卖', isle_mining: '矿工 · 矿崖专卖', isle_engineering: '匠师 · 工坊专卖', isle_arcana: '术士 · 灵亭专卖'`。
   - `PAGES` 末尾加 `isle_fishing: (g, s, p) => isle(g, s, p, 'fishing')`，其余五个同理。
   - 新函数 `isle(gui, st, p, key)` 放在 `catalyst` 函数后面：
     - `var c = LDShop.cfg.island && LDShop.cfg.island[key]; if (!c) return;`
     - 第 i 件货放在 `x = 1 + i`、`y = 1`（6 格一行）；图标 `Item.of(g.item, g.count)`，名字 `Text.gold(Text.of('')).append(itemName(g.item))`（照 `itemsText` 的组件拼法），说明 `[gray(g.count + ' 个 · ' + g.cost + ' 铜'), gray('只在这里卖'), yellow('左键买一份 · Shift 左键买四份')]`；左键 `act(gui, st, p, () => LDShop.transact(p.server, p, 'islebuy', key + '/' + k))`，Shift 左键照 `shop` 页的 `buy(4)` 写法循环 4 次。
     - `nav(gui, st, p, c.col, 2, 3, 'minecraft:book', '看这个方向的收藏进度', [])`。
     - `put(gui, 2, 5, Item.of('lightmanscurrency:coin_copper'), gold('身上 ' + coins(p) + ' 铜'), [])`；`statusItem(gui, p)`。
     - 不放别的格。
4. 改 `tools/scenarios/h2.js`：`LDHub.cfg.npcs.length === 6` 改为 `LDHub.cfg.npcs.length >= 6`（只改这一处）。
5. 新建 `tools/scenarios/h8b.js`，头行 `// PHASES: enter,wait:8,check`，夹具与命令注册照抄 `h2.js` 的 `fake()/dropFakes()` 骨架。断言（每条一个 checks 键）：
   - enter：`LDShop.cfg.island` 六个键齐、每岛 6 件；6 个师傅站位：主城里 `(x,y-1,z)` 碰撞箱非空、`(x,y,z)`/`(x,y+1,z)` 碰撞箱为空（`state.getCollisionShape(lv, pos).isEmpty()`，未运行）。
   - enter：主城造 `fake(server,'H8A',hub)`，给它 128 铜（照 `tools/scenarios/k3.js` 第 84 行写法，第 5、6 格各 `Item.of('lightmanscurrency:coin_copper', 64)`），取 `fishing` 第一件 `k`：`LDShop.transact(server, p, 'islebuy', 'fishing/' + k)` 返回 `购买成功。`、背包里该物品数增加 `count`、铜减少 `cost`。
   - enter：主世界造 `fake(server,'H8B',ow)` 同样调用 → 抛错且信息含「只有在主城」、铜不变；主城里调 `'fishing/nope'` → 抛错含「没有这件货」。
   - enter：对 6 个站位 `execute in liandong:hub run forceload add <x> <z>`，然后 `LDHub.ensureNpcs(server)`。
   - check：主城里带 `ld_hub_npc` 标签、且标签含 `isle_` 页的村民数 = 6；随后 6 个站位 `forceload remove`；`dropFakes()`。
   - 页面只核 `LDGui.open(<LDTest.online 玩家>, 'isle_fishing')` 不抛错，不核界面长相（AGENTS 7·1a）。
6. 跑命令：
   - `python3 tools/scripts/datacheck.py` → 0 错误。
   - `python3 tools/scripts/scenario.py h8b --dim /Users/tirn/Documents/minecraft/ops/hub/lihuajing3/dimension-1.21.1` → 全过。
   - `python3 tools/scripts/scenario.py h2 --dim /Users/tirn/Documents/minecraft/ops/hub/lihuajing3/dimension-1.21.1` → 全过。

## 验收
1. ★`datacheck.py` → 0 错误；把一个师傅的 `page` 临时改成 `isle_nope` → 报「page 不在菜单 TITLES 里」，改回。
2. ★`scenario.py h8b` → 全过；6 个站位「脚下实心＋两格可过」全为真（有不真的：不改坐标，写「需总监」附坐标与方块名）；主世界买不了、主城买得到且扣钱给货。
3. ★`scenario.py h2` → 全过。
4. 场景摘要里没有 `20_economy.js`、`22_guild_ui.js`、`50_hub.js` 的新报错。
5. `git diff --stat` → 只有写入范围里的文件。

## 不做
- 不往主菜单、传送页、系统商店页加任何师傅入口（只能在岛上右键师傅开）。
- 不加收购、不加限购、不加台词和设定文字、不放方块进主城。
- 不改 H8a 的数据；不碰摆渡（H5）、浮字（H5）、房产（H6）、灵萤（H7）。

## 断点核实
- 步骤 1：`python3 -c "import json;d=json.load(open('pack/kubejs/config/liandong_hub.json'));print(sum(1 for n in d['npcs'] if str(n.get('page','')).startswith('isle_')))"` → `6`。
- 步骤 2：`grep -c "islebuy" pack/kubejs/server_scripts/20_economy.js` → `2`。
- 步骤 3：`grep -c "isle_" pack/kubejs/server_scripts/22_guild_ui.js` → ≥ 12。

## 执行记录

## 顺手发现
