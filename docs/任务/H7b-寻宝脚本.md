# H7b 寻宝脚本（全城灵萤）

- 状态：⬜ ｜ 档位：**合并验收** ｜ 推荐：**主程** ｜ 依赖：H7a ☑、H5 ☑ ｜ 要起测试服：是（`scenario.py h7`）
- 写入范围：`pack/kubejs/config/liandong_hub_treasure.json`（只为站位不合格的点就近改选）、`pack/kubejs/server_scripts/51_hub_treasure.js`（新建）、`pack/kubejs/server_scripts/50_hub.js`（只在末尾导出对象加 `tel: tel`）、`pack/kubejs/server_scripts/22_guild_ui.js`（只改 H5 的 `hubWarp` 每格说明）、`tools/scripts/datacheck.py`（只改 `hub_script()`）、`tools/scenarios/h7.js`（新建）、本卡、STATUS 自己那行、`docs/踩坑.md` 追加。
- 规划：`docs/改造/10-主城二期.md` 第 2、5、6 节。数据：H7a 的 `liandong_hub_treasure.json` 与 `liandong_level.json` 里 41 个 `liandong:hub_treasure_NN`。

## 目标
玩家 30 分钟内能感到：主城里有只有我看得见的发光小点，走过去「叮」一声、经验到账、提示「找到第 N/41 只灵萤」；找满 10 只最大生命 +1（半颗心）——于是想把每座岛逛一遍。
- 玩家口吻：「广场边上有个发光的小点，走过去叮一声，全城还有 40 只，每 10 只多半颗心，那我把每座岛都逛一遍。」
- 借鉴：Hypixel SkyBlock 的 Fairy Souls（全图藏点、攒数换永久属性，SkyBlock 玩家公认的逛图动力）；原神神瞳。我们的改动：不需要右键，走到就拾取；粒子只给没找过的人看。
- SkyBlock 对标：探索与永久成长（`docs/SkyBlock对标.md` Fairy Souls 一栏）；同时给角色等级「探索」方向经验（41×10＝410）。
- 现成模组：没有「每人各自可见的收集点＋属性里程碑」的模组（规划第 2 节），所以写一个只在主城玩家身上跑的轻脚本。

## 现状（写卡者已查清）
1. `LDLevel.award(p, id)`（`27_level.js` 第 239 行）：一次性条目第二次调用返回 0，所以重复拾取天然不重复给经验；返回值是给出的经验。
2. 属性写法照 `27_level.js` 的 `apply`（第 116 行）：`RL.parse`、`Reg.ATTRIBUTE.getHolder`、`inst.addOrReplacePermanentModifier(new Modifier(id, amount, Op.ADD_VALUE))`、`inst['removeModifier(net.minecraft.resources.ResourceLocation)'](id)`；`Modifier/Op/Reg/RL` 在该文件顶部怎么 `Java.loadClass` 的就照抄。等级系统在 `PlayerEvents.respawned` 里重套属性，本卡同样要在登录和重生时重套。
3. `LDHub.tel` 目前没导出；遥测格式 `[ldtel] hub <事件> <玩家> <细节>`。
4. `LDHub.isHub(p)`、`LDHub.cfg.warps`（H5）可直接用。

## 需读
- `pack/kubejs/config/liandong_hub_treasure.json`（H7a）；`27_level.js` 第 1–20 行（类加载）、第 116–130 行、第 239–260 行。
- `50_hub.js` 末尾导出对象；`22_guild_ui.js` 的 `hubWarp`；`tools/scenarios/h5.js` 骨架。

## 步骤
1. `50_hub.js`：导出对象加 `tel: tel`（只这一处）。
2. 新建 `51_hub_treasure.js`，`var LDHubTreasure = (() => { ... })();`：
   - 读配置；玩家数据 `p.persistentData` 的 `ld_hub_treasure`（compound，键＝点 id 字符串，值 true）。
   - `found(p)` → 已找到数；`foundOn(p, island)` → 该岛已找到/总数。
   - `apply(p)`：已达里程碑数 × `health_per` 作为 `minecraft:generic.max_health` 的 ADD_VALUE 修饰，id `liandong:hub_treasure`；为 0 则移除。血量高于上限时压回上限。
   - `tick(server, withParticles)`：遍历在线玩家，只处理 `LDHub.isHub(p)` 的人；对每个没找过的点算玩家脚下到 `(x+0.5, y, z+0.5)` 的距离：≤ `radius` → `pickup(p, pt)`；否则 `withParticles` 且 ≤ `show` → `server.runCommandSilent('execute in liandong:hub run particle minecraft:end_rod ' + (x+0.5) + ' ' + (y+0.8) + ' ' + (z+0.5) + ' 0.15 0.3 0.15 0.01 4 force ' + 玩家名)`（`force <玩家>` 只让这个人看到，未运行）。
   - `pickup(p, pt)`：写入数据；`xp = LDLevel.award(p, prefix + 两位编号)`；`p.playNotifySound('minecraft:entity.experience_orb.pickup', 'players', 1, 1.4)`（拿不到这个方法就改 `playsound … player <名字>` 命令）；状态栏 `找到一只灵萤 · N/41（+xp 角色经验）`；N 正好是里程碑 → 改为 `找满 N 只灵萤：最大生命 +半颗心`，并 `apply(p)`；N＝41 → `全城 41 只灵萤都找到了`；`LDHub.tel('treasure', 名字, id + ' ' + N)`。
   - 导出 `cfg, found, foundOn, apply, tick, pickup`。
   - 注册：`ServerEvents.loaded` 里 `scheduleRepeatingInTicks(10, …)`，奇数次 `tick(server, false)`、偶数次 `tick(server, true)`（拾取 0.5 秒判一次防跑过头，粒子 1 秒一次）；`PlayerEvents.loggedIn`、`PlayerEvents.respawned` 调 `apply`。每处包 try/catch，报错 `console.warn('[灵萤] ...')`。
3. `22_guild_ui.js` 的 `hubWarp`：每岛说明在「岛上：…」下加一行 `gray('灵萤 ' + a + '/' + b)`（`LDHubTreasure.foundOn`）；该岛 b 为 0 不加；全找到用 `green`。
4. `datacheck.py` 的 `hub_script()`：读 `liandong_hub_treasure.json`：41 点、id 1–41 不重复、坐标整数在主城范围且不重复、`island` 都是 warps 的 id、`radius`/`show` 为正数、`milestones` 递增且 ≤ 点数；每点 `award_prefix + 两位编号` 在 `liandong_level.json` 的 awards 里且 `source == 'exploration'`。
5. 新建 `tools/scenarios/h7.js`（头行 `// PHASES: enter,wait:8,check`）。断言：
   - 41 个点脚下实心、身体两格可过（不过的就近改选，改点位文件并记录）。
   - 夹具 A（主城）传到点 1 → `LDHubTreasure.tick(server, true)` → `found(A) === 1`、`ld_level_awards` 有 `liandong:hub_treasure_01`、`LDHub.telLog` 有 `treasure A… 1 1`；再 tick 一次仍是 1。
   - 把 A 的数据预置 9 个已找（2–10 号）→ 传到 11 号点 tick → `found === 11`，最大生命比原来多 1；`apply` 再调一次不叠加。
   - 夹具 B 在主世界、站在与点 1 相同的 x/y/z → tick 后 `found(B) === 0`。
   - check：清掉夹具数据，dropFakes。
6. 跑：`python3 tools/scripts/datacheck.py`（0 错误）；`scenario.py h7 --dim …/dimension-1.21.1`；`scenario.py h5 …`、`scenario.py h2 …` 回归。

## 验收
1. ★datacheck 0 错误；把一个点的 island 改成 `nope` → 报错，改回。
2. ★`scenario.py h7` 全过；41 点站位全部为真。
3. ★`h5`、`h2` 回归全过；场景摘要无 `51_hub_treasure.js` 报错。
4. `git diff --stat` 只在写入范围内。

## 不做
- 不放实体或方块（粒子＋距离判定即可），不做谜语提示、不做排行榜、不在菜单加寻宝页（摆渡页显示每岛进度就够）。
- 不改点位与经验数值；生命奖励只走本卡这一个修饰 id。
- 不在主城以外跑任何逻辑。

## 断点核实
- 1：`grep -n "tel: tel" pack/kubejs/server_scripts/50_hub.js`。
- 2–3：`ls pack/kubejs/server_scripts/51_hub_treasure.js`；`grep -n foundOn pack/kubejs/server_scripts/22_guild_ui.js`。
- 4–6：`grep -n treasure tools/scripts/datacheck.py`；`ls tools/scenarios/h7.js`；看执行记录。

## 执行记录

## 顺手发现

## 验收记录
