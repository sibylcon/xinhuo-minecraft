# H4b 主城导入：《璃花镜3》搬进 `liandong:hub` 并在测试服升级
状态：☑ 11-03 Claude 执行自检通过（Codex 额度到 11-07，Claude 接手）｜ 原：⬜ 11-03 Claude 写卡 ｜ 档位：合并验收（进 1.0.17 批，K20 开头复核；端截图由 Claude 在 K20 审）｜ 调度器主程 ｜ 依赖：H4a

## 目标（玩家 30 分钟内能感到什么）
第一次进主城维度，看到的是作者截图里那片云海仙岛城，一格不差。本卡出两样东西：①升级到 1.21.1 的主城维度文件夹 `ops/hub/lihuajing3/dimension-1.21.1/`（K20 原样拷进线上）；②六个功能点各自的安全落脚坐标（H2 放 NPC 用）。规划见 `docs/改造/09-驿站主城规划.md` 第 2–4 节。

## 借鉴（好玩三问）
① Hypixel SkyBlock 的 Hub 是专业团队建的整张城；我们直接用用户自备的整张商业地图，不自己拼。
② 玩家口吻：「出生在云上的仙岛城，到处是樱花和楼阁，想逛一圈。」
③ 不读说明也能玩：本卡只出城，功能由 H2 加。

## 取舍（11-03 Claude 定，理由）
- **整片区块复制，不切结构**：184 万方块切结构要上百块、坐标易错；区块原样复制，旗帜图案、朝向一格不差。
- **群系全部改成 `liandong:hub`**：原图是 `plains` 会刷怪；改在导入时，不在游戏里用 `/fillbiome`（有 32768 格上限，要几百条）。
- **实体全清**（蝙蝠、羊、鸡、猪、掉落物）：动物在浮岛边会掉下去，城里也不需要。
- **在测试服用 Chunky（包里已有）把全部区块载一遍**，交出升级后的文件：线上不现场跑 1.20.1→1.21.1 数据修复，免得玩家第一次逛城时卡顿。
- 坐标保持原图坐标（城心约在 (0,0)），维度里没有别的东西，不用平移。

## 需读
- `tools/scripts/hub_city.py` 的 `NBT` 类和 `read_nbt`/`write_nbt`/`value`（复用 NBT 读写，不另写）
- `tools/scripts/hub_terrain.py` 的 `chunks()`（区块读法）
- `tools/scripts/scenario.py` 的 `main()`（照 `--datapack` 和 k1 的写法加参数和钩子）、`tools/scenarios/H1terrain.js`（多阶段场景写法）、`tools/scenarios/_lib.js` 里 `LDTest.online`
- 源存档：主仓库绝对路径 `/Users/tirn/Documents/minecraft/ops/hub/lihuajing3/save/`（worktree 里没有；不进 git）

## 步骤
1. 新建 `tools/scripts/hub_import.py`（只用标准库，NBT 从 `hub_city` 导入）。两种用法：
   - `--src 存档目录 --out 输出目录 --samples 样本json`：
     a. 读 `src/region/*.mca` 每个区块：每个 section 的 `biomes` 改成只有调色板 `["liandong:hub"]`、删掉 `data`；区块的 `structures` 改成 `{starts:{}, References:{}}`；方块实体里有 `Items` 的清空（扫描时为 0，防万一）；其余原样，`DataVersion` 保持 3465（让游戏自己升级）。
     b. 重新写成 `out/region/r.X.Z.mca`（zlib 压缩，每个区块按 4096 字节扇区顺序排，重算位置表；时间戳表照抄）。
     c. `out/poi/` 从源原样复制；**不复制 `entities/`**（等于清掉全部实体）。
     d. `--samples`：从非空气方块里按固定步长取 64 个点（覆盖不同区块和高度），写 `[{"x":..,"y":..,"z":..,"block":"minecraft:..."}]`；`minecraft:grass` 写成 `minecraft:short_grass`（1.20.3 改名）。
     e. 打印：区块数、改过群系的 section 数、非空气方块总数与种类数。
   - `--compare 源存档目录 升级后维度目录`：分别统计两边 `region/` 非空气方块总数（`grass`/`short_grass` 视为同一种），打印两数和相差比例；相差 ≥0.1% 时退出码 1。
2. `tools/scripts/scenario.py`：
   - 加 `--dim DIR`：复制临时世界后、开服前，把 `DIR` 复制到 `<临时世界>/dimensions/liandong/hub/`。
   - 加 `--keep-dim OUT`：停服后、删临时世界前，把 `<临时世界>/dimensions/liandong/hub/` 复制到 `OUT`（`OUT` 已存在就先删再复制；只允许 `OUT` 在 `ops/hub/` 下，否则报错退出）。
   - 场景名为 `H4b` 时：开服前把 `--dim` 目录同级的 `samples.json`（即 `ops/hub/lihuajing3/samples.json`）复制到 `test-server/kubejs/exported/h4b-samples.json`（照 k1 的写法）；停服后在日志里找 `Task finished for liandong:hub`（Chunky 完成）和含 `liandong:hub` 或 `DataFixer` 且带 ERROR 的行，记进结果「主城日志」：`Chunky载完主城`、`主城无升级报错` 两项。
3. 新建 `tools/scenarios/H4b.js`，第一行 `// PHASES: load,wait:15,chunky,wait:480,check`：
   - `load`：`server.getLevel('liandong:hub')` 不为空；它的维度类型 `fixedTime` 为 6000；不在下雨。
   - `chunky`：依次跑 `chunky world liandong:hub`、`chunky shape square`、`chunky center 0 -8`、`chunky radius 264`、`chunky start`（`server.runCommandSilent`）；把 `LDTest.online` 的玩家传到 `liandong:hub` 的 (0, 200, 175)（给自然刷怪一个机会）。
   - `check`：
     - 读 `kubejs/exported/h4b-samples.json`，逐点比 `level.getBlock(x,y,z).id`，≥62/64 一致记通过，不一致的点写进 notes。
     - 取前 8 个样本点的群系，全是 `liandong:hub`。
     - 主城维度里除玩家外的实体数 = 0（等了 8 分钟仍没有任何生物刷出）。
     - 六个功能点找落脚点：对 (0,175) 南岛大殿、(0,0) 中央塔岛、(0,-72) 北面主殿、(-96,-22) 西岛、(94,18) 东岛、(-56,-150) 西北圆台，在水平 8 格内、从 y=200 往下找第一个「脚下是实心方块且上面两格是空气」的位置，取离中心最近的。六个都找到才通过，坐标写进 notes（H2 要用）。
4. 跑 `python3 tools/scripts/hub_import.py --src /Users/tirn/Documents/minecraft/ops/hub/lihuajing3/save --out /Users/tirn/Documents/minecraft/ops/hub/lihuajing3/import --samples /Users/tirn/Documents/minecraft/ops/hub/lihuajing3/samples.json` 自查打印结果合理（区块 4861、非空气约 184 万）。起服场景由调度器跑，你不跑。

## 验收（自检逐条写进记录；★为复核重点）
1. ★`hub_import.py` 导入后再用 `hub_terrain.chunks()` 读 `import/region`，所有 section 群系只有 `liandong:hub`，非空气方块数和源一致。
2. ★场景 H4b 全部检查通过：样本 ≥62/64、群系、0 实体、六个落脚点、Chunky 载完、无升级报错；场景摘要里无本卡新 ERROR。
3. ★`hub_import.py --compare` 源存档 vs `ops/hub/lihuajing3/dimension-1.21.1` 相差 <0.1%。
4. 六个落脚坐标抄进本卡记录。
5. 主城维度 TPS 看场景摘要，不低于 19.5。

## 边界
- 只写：`tools/scripts/hub_import.py`、`tools/scripts/scenario.py`、`tools/scenarios/H4b.js`、本卡；生成物只进 `ops/hub/lihuajing3/`（不进 git、不进 pack/、不进分发包）。
- 不改源存档 `ops/hub/lihuajing3/save/`，不碰线上，不改 `pack/`（维度数据是 H4a 的）。
- 拼不出的东西（地图本身的悬空、穿模）不修，记进记录交 K20 看截图。

## 断点核实
- `ls ops/hub/lihuajing3/import/region | wc -l` 有 12 个 = 步骤 1 已跑；`grep -n -- '--keep-dim' tools/scripts/scenario.py` = 步骤 2；`ls ops/hub/lihuajing3/dimension-1.21.1/region` 有文件且修改时间晚于 import = 场景已跑完。

## 记录
### 执行（11-03 Claude）
- 新增 `tools/scripts/hub_import.py`（导入/比对），`tools/scripts/scenario.py` 加 `--dim`/`--keep-dim` 与主城日志三项检查，`tools/scenarios/H4b.js`。
- 偏离卡片：导入时丢掉纯空气区块（源 4861 个区块留 765 个，region 4 个文件而非 12 个），让 Chunky 只升级真有东西的区块，空区块由虚空生成器现生成；断点核实里「12 个」以此为准改看 4 个。
- 落脚点：游戏内按高度图找会落在屋顶（玻璃板、栅栏、灯笼），西北圆台找不到；改为从升级后区块离线算——每处半径 12 内取「脚下实心、头顶两格空」面积最大的那层地面（排除玻璃板/栅栏/灯笼/睡莲等），结果存 `ops/hub/lihuajing3/footings.json`，场景只核这六点。
- Rhino 坑：`server.getLevel`、`teleportTo` 有重载歧义，改遍历 `getAllLevels` 比 `String(l.dimension)`、显式签名调用（已记踩坑）。

### 自检（证据：`tools/reports/scenario/H4b-1103-1812.json`）
1. ✅ 回读 import：群系只有 `liandong:hub`，非空气方块数与源相同（1844684）。
2. ✅ 场景 11/11 通过：维度加载、固定 6000、不下雨、夹具进主城、样本 64/64、群系 8/8、非玩家实体 0（8 分钟）、Chunky 载完、无升级报错、六落脚点、主城 TPS 20.0；30 种 ERROR 签名均为基线旧签名（mixin 缺类等），无本卡新增。
3. ✅ `--compare` 源 1844684 vs 升级后 1845811，相差 0.061%（差异为正常 tick：被盖草方块变泥土、水/冰/藤蔓流动生长）。
4. ✅ 六个落脚坐标（脚站的方块坐标，脚下方块）：
   - 南岛大殿 `-2 75 173`（土径）
   - 中央塔岛 `2 100 -1`（土径）
   - 北面主殿 `0 126 -73`（橡木地板，主殿底层）
   - 西岛 `-96 92 -22`（橡木地板）
   - 东岛 `92 117 17`（云杉台阶，岛面）
   - 西北圆台 `-58 115 -152`（深色橡木台阶，圆台面）
5. ✅ 主城 TPS 20.0。
- 证据等级：对（原生服务端加载升级）；端未测（截图在 K20 审）。

