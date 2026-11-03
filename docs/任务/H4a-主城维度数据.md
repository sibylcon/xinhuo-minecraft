# H4a 主城维度数据：`liandong:hub` 虚空维度
状态：☑ 11-03 Claude代复核 ｜ 原：⬜ 11-03 Claude 写卡 ｜ 档位：合并验收（进 1.0.17 批，K20 开头复核）｜ 调度器数据 ｜ 依赖：无

## 目标（玩家 30 分钟内能感到什么）
本卡本身玩家看不到：只建一个空的虚空维度，给 H4b 把《璃花镜3》仙岛城搬进去。做完后这个维度永远正午、不下雨、不刷任何生物、没有地形。规划见 `docs/改造/09-驿站主城规划.md` 第 3 节。

## 取舍（11-03 Claude 定）
- 只用原版数据包格式（放在 `pack/kubejs/data/`），不加虚空维度模组：客户端不用装东西，少一份升级面。
- 自建群系 `liandong:hub` 而不用 `minecraft:the_void`：要自己的天空/雾颜色，且确保不在任何模组的群系标签里（模组按 `#minecraft:is_overworld` 等标签加刷怪和矿，自建群系不在标签里就不会进来）。
- 固定正午：城白天最好看，也杜绝天黑刷怪；床保持可用（只是不能睡觉跳夜）。

## 需读
- `pack/config/ftbessentials.snbt` 第 276–290 行（`/rtp` 维度黑名单）
- `tools/scripts/datacheck.py` 的 `Check.run()`（1151 行起）和 `menu()`（看 `self.fail` 写法）

## 步骤
1. 新建 `pack/kubejs/data/liandong/dimension_type/hub.json`，内容原样：
   ```json
   {"ultrawarm": false, "natural": true, "coordinate_scale": 1.0, "has_skylight": true, "has_ceiling": false,
    "ambient_light": 0.0, "fixed_time": 6000, "monster_spawn_light_level": 0, "monster_spawn_block_light_limit": 0,
    "piglin_safe": false, "bed_works": true, "respawn_anchor_works": false, "has_raids": false,
    "logical_height": 384, "min_y": -64, "height": 384,
    "infiniburn": "#minecraft:infiniburn_overworld", "effects": "minecraft:overworld"}
   ```
2. 新建 `pack/kubejs/data/liandong/worldgen/biome/hub.json`：
   ```json
   {"has_precipitation": false, "temperature": 0.8, "downfall": 0.4,
    "effects": {"sky_color": 10404848, "fog_color": 14083831, "water_color": 4159204, "water_fog_color": 329011},
    "spawners": {}, "spawn_costs": {}, "carvers": {}, "features": []}
   ```
   （天 `#9EC3F0`、雾 `#D6E6F7`，取自作者截图的淡蓝；水色用原版值。）
3. 新建 `pack/kubejs/data/liandong/dimension/hub.json`：
   ```json
   {"type": "liandong:hub",
    "generator": {"type": "minecraft:flat",
      "settings": {"biome": "liandong:hub", "layers": [], "lakes": false, "features": false, "structure_overrides": []}}}
   ```
4. `pack/config/ftbessentials.snbt` 第 282 行 `/rtp` 黑名单改成 `dimension_blacklist: ["minecraft:the_end", "liandong:hub"]`（在主城 rtp 会落进虚空）。
5. `tools/scripts/datacheck.py`：在 `Check` 里加方法 `hub_dimension(self)`，并加进 `run()` 的检查元组（放在 `self.menu` 前）。检查：
   - 三个文件都存在且能 `read()`；
   - `dimension/hub.json` 的 `type` 指向的 `dimension_type` 文件存在，`generator.settings.biome` 指向的 `worldgen/biome` 文件存在；
   - 群系 `spawners` 每个分类都为空、`features` 为空、`has_precipitation` 为 false；
   - 维度类型 `fixed_time` 为整数、`min_y + height` ≥ 320（城最高到 y 196，留余量）；
   - `pack/config/ftbessentials.snbt` 文本里 rtp 的 `dimension_blacklist` 那一行含 `liandong:hub`。
   任一不满足用 `self.fail('主城维度', 原因)`。
6. 跑 `python3 tools/scripts/datacheck.py`，看到「通过」、问题 0 项。

## 验收（自检逐条写进记录）
1. ★三个 json 与步骤 1–3 一致（`python3 -m json.tool` 能解析）。
2. ★`datacheck.py` 通过，且故意把群系 `spawners` 填一项再跑能报「主城维度」错误（自查后改回）。
3. rtp 黑名单含 `liandong:hub`。
4. 维度能不能真加载、地图能不能放进去，由 H4b 场景验证，本卡不起服。

## 边界
- 只写：`pack/kubejs/data/liandong/dimension/`、`dimension_type/`、`worldgen/biome/`、`pack/config/ftbessentials.snbt`、`tools/scripts/datacheck.py`、本卡。
- 不碰 `ops/`、不起测试服、不改其他配置。

## 断点核实
- `ls pack/kubejs/data/liandong/{dimension,dimension_type,worldgen/biome}/hub.json` 三个都在 = 步骤 1–3 已做；`grep -n 'liandong:hub' pack/config/ftbessentials.snbt` = 步骤 4；`grep -n hub_dimension tools/scripts/datacheck.py` = 步骤 5。

## 记录

### 执行（11-03 17:19，z-ai/glm-5.3-flash，分支 ai/H4a-1）
按卡写好三个 json、rtp 黑名单、`hub_dimension()`；把 snbt 键匹配收紧为行首正则（注释里也有 `dimension_blacklist` 子串）。详见 `tools/reports/ai/H4a/第1轮/结果.md`。

### 复核与收下（11-03 17:55，Claude 代复核）
Codex 全账号额度到 11-07，复核链（terra→sol→luna）全停，由 Claude 代复核：
1. ✅ 三个 json 与卡步骤 1–3 一致（逐字段比对）。
2. ✅ 主线应用补丁后 `datacheck.py`：通过、问题 0 项；内存负例（群系 spawners 填一只僵尸）报「主城群系不得刷任何生物」，正例 0 项。
3. ✅ snbt 只有一行 `dimension_blacklist: ["minecraft:the_end", "liandong:hub"]`。
4. 维度实际加载交 H4b 场景。
补丁用 `git diff main...ai/H4a-1 | git apply` 取回主线（主线这几处在分叉后未改）。档位合并验收：☑，K20 开头统一复核。
