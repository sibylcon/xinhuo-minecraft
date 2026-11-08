# H7a 寻宝点位（灵萤数据）

- 状态：☑ 自检通过（11-08 12:52 DeepSeek V4.1 Flash；随发布合并验收） ｜ 档位：**合并验收** ｜ 推荐：**小卡** ｜ 依赖：— （可与 H5 并行） ｜ 要起测试服：否
- 写入范围：`pack/kubejs/config/liandong_hub_treasure.json`（新建）、`pack/kubejs/config/liandong_level.json`（只在 `awards` 里追加 41 项）、本卡、STATUS 自己那行、`docs/踩坑.md` 追加。
- 规划：`docs/改造/10-主城二期.md` 第 2、5 节。脚本由 H7b 写，本卡只放数据。

## 目标
给 H7「全城寻宝」备好 41 只灵萤的位置和每只的角色经验条目。玩家感受见 H7b。

## 现状（写卡者已查清，不用再查）
- 41 个点已离线选好（每岛内离到达点≥12 格、离 NPC≥10 格、不在房产 box±3、不低于到达点 25 格），坐标是脚站的格子。下表 `island` 用 H5 `warps` 的 id。
- `LDLevel.award(p, id)` 读 `liandong_level.json` 的 `awards`：`{"source","direction","xp","period"}`；`datacheck.py` 要求 id 形如 `liandong:xxx`、`direction` 在方向表里、`source` 属于 `milestones/exploration/world_tiers/museum/commissions`、非委托必须 `period: "once"`。

## 步骤
1. 新建 `pack/kubejs/config/liandong_hub_treasure.json`，内容结构如下（`points` 41 项按下表顺序，`id` 1–41）：
   ```json
   {
     "_说明": "H7 全城寻宝（灵萤）。points 坐标是脚站的格子；走到 radius 格内拾取，show 格内才显示粒子；每找满 milestones 里的数加 health_per 点最大生命。award 前缀 + 两位编号即 liandong_level.json 的经验条目。",
     "radius": 1.5,
     "show": 32,
     "milestones": [10, 20, 30, 40],
     "health_per": 1,
     "award_prefix": "liandong:hub_treasure_",
     "points": [ {"id": 1, "island": "plaza", "x": 20, "y": 104, "z": 6}, ... ]
   }
   ```
   | id | island | x,y,z | id | island | x,y,z |
   |---|---|---|---|---|---|
   | 1 | plaza | 20,104,6 | 22 | nw | -182,78,-119 |
   | 2 | plaza | -7,85,154 | 23 | far_north | 7,118,-211 |
   | 3 | plaza | 57,77,96 | 24 | far_north | 75,94,-164 |
   | 4 | plaza | -34,94,71 | 25 | far_north | 10,95,-159 |
   | 5 | east | 84,122,54 | 26 | ne | 132,83,-152 |
   | 6 | east | 60,100,-27 | 27 | ne | 170,77,-83 |
   | 7 | east | 138,93,-1 | 28 | ne | 181,77,-135 |
   | 8 | north | -27,144,-57 | 29 | sw | -141,120,173 |
   | 9 | north | 39,108,-113 | 30 | sw | -181,101,203 |
   | 10 | north | 43,135,-41 | 31 | sw | -180,104,152 |
   | 11 | west | -100,94,-9 | 32 | se | 165,89,102 |
   | 12 | west | -40,73,22 | 33 | se | 139,86,183 |
   | 13 | west | -51,75,-42 | 34 | se | 102,85,125 |
   | 14 | arena | -69,113,-202 | 35 | far_east | 185,100,54 |
   | 15 | arena | -48,113,-128 | 36 | far_east | 218,88,10 |
   | 16 | arena | -32,106,-177 | 37 | far_east | 188,88,24 |
   | 17 | south | -1,96,192 | 38 | far_ne | 200,113,-37 |
   | 18 | south | 109,57,191 | 39 | far_ne | 194,93,-80 |
   | 19 | south | 54,76,158 | 40 | far_west | -225,84,-30 |
   | 20 | nw | -153,95,-179 | 41 | far_west | -165,77,-68 |
   | 21 | nw | -97,78,-108 | | | |
2. 在 `liandong_level.json` 的 `awards` 末尾追加 41 项：`"liandong:hub_treasure_01"` … `"liandong:hub_treasure_41"`（两位编号），每项 `{"source": "exploration", "direction": "exploration", "xp": 10, "period": "once"}`。用一小段 python 生成并保持原文件缩进风格（`json.dump(..., ensure_ascii=False, indent=2)` 前先看原文件缩进，一致才用；不一致就手工追加），不改其他条目。
3. 跑 `python3 tools/scripts/datacheck.py`。

## 验收
1. ★`python3 -c "import json;d=json.load(open('pack/kubejs/config/liandong_hub_treasure.json'));p=d['points'];print(len(p),len({x['id'] for x in p}),len({(x['x'],x['y'],x['z']) for x in p}))"` → `41 41 41`。
2. ★`python3 -c "import json;a=json.load(open('pack/kubejs/config/liandong_level.json'))['awards'];k=[x for x in a if x.startswith('liandong:hub_treasure_')];print(len(k),sum(a[x]['xp'] for x in k),len(a))"` → `41 410 334`（原 293 项 + 41）。
3. ★`python3 tools/scripts/datacheck.py` → 0 错误。
4. 每个点的 island 都在 H5 的 14 个 warp id 里（H5 未完成时对照本卡表格的 id 列）：plaza east north west arena south nw far_north ne sw se far_east far_ne far_west。
5. `git diff --stat` 只有写入范围里的文件；`liandong_level.json` 的 diff 只有新增行。

## 不做
- 不改坐标、不加点、不写谜语提示或剧情文字；不改 datacheck（H7b 负责校验点位文件）。

## 断点核实
- `ls pack/kubejs/config/liandong_hub_treasure.json`；`grep -c hub_treasure_ pack/kubejs/config/liandong_level.json` → 41。

## 执行记录
- 11-08 12:41–12:52 DeepSeek V4.1 Flash（小卡档，合并验收）执行；未起测试服。
1. 新建 `pack/kubejs/config/liandong_hub_treasure.json`：`radius` 1.5、`show` 32、`milestones` [10,20,30,40]、`health_per` 1、`award_prefix` `liandong:hub_treasure_`，`points` 41 项。坐标由脚本直接从本卡表格解析后落盘（非手抄），字段名与 H7b 卡第 27–35 行读取的一致（`radius`/`show`/`milestones`/`health_per`/`award_prefix`/`points[].id,island,x,y,z`，坐标为整数）。
2. `liandong_level.json` 的 `awards` 末尾追加 `liandong:hub_treasure_01`…`_41`（两位编号），每项 `{"source":"exploration","direction":"exploration","xp":10,"period":"once"}`；用定点文本插入（锚点＝原末项 `museum_creature_40` 到 `"weekly_cap"` 之间，唯一匹配），保持原缩进，未重排、未改动其他条目。
3. `python3 tools/scripts/datacheck.py` → 「静态数据校验：通过；引用 2075 项；问题 0 项」（⑥ 数值总账 67 达标/16 已知偏差、⑦ 钱流水账照常输出）。

## 顺手发现
- 本卡数据先于 H5 落地：`liandong_hub.json` 现在还没有 `warps` 数组（14 岛 id 只在 H5 卡里定稿），所以本卡第 4 项对照的是卡内表格的 id 列。H7b 的 datacheck（`island` 必须是 warps 的 id）要在 H5 ☑ 之后才能过，STATUS 已排 H5→H7b，无冲突。
- `git diff --stat` 里 `liandong_economy.json`、`tools/scripts/datacheck.py`、H8a 卡、Y6 相关文件是本卡开工前就有的未提交改动（STATUS 记录为 Claude 12:38 的批量发酵蜘蛛眼与 Y6/H8a 收卡），不是本卡改的；本卡自己的改动只有写入范围那 3 个文件。

## 验收记录
- 11-08 12:50 自检（合并验收档，交下张发布卡统一复核）：
  1. ★`...50:54` 命令 → `41 41 41` ✅
  2. ★`...:55` 命令 → `41 410 334` ✅
  3. ★`datacheck.py` → 0 错误 ✅（证据：`tools/reports/t5/datacheck.json`）
  4. 41 个点的 `island` 去重 14 个，全部在 `plaza east north west arena south nw far_north ne sw se far_east far_ne far_west` 内，越界集合为空 ✅（`liandong_hub.json` 尚无 warps，按卡内 id 列对照）
  5. `git diff --numstat -- pack/kubejs/config/liandong_level.json` → `246 0 0`（纯新增）；本卡改动＝新文件 + STATUS 执行者行 + 本卡状态行/记录 ✅
- 未做：不起服、不跑场景（本卡只放数据）；点位的可走性/是否在实心方块上由 H7b 场景与发布卡冒烟核。
- 11-08 12:55 Claude 预审（不代替发布卡复核）：①②③ 重跑 → `41 41 41`、`41 410 334`、datacheck 0 错；另把 41 点逐项对照卡表（id/island/x/y/z）→ 0 处不一致；`liandong_level.json` diff `246 0` 纯新增。通过，保持 ☑。
