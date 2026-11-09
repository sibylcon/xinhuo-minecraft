# 甲-H8a 岛上专卖数据（卡初审）

复核者：DeepSeek V4.1 Flash ｜ 日期：2026-11-09 13:58 ｜ 被复核：`docs/任务/H8a-岛上专卖数据.md`（执行者 Codex，Claude 预审改一件；均非本模型）
方式：只读＋重跑能跑的命令，未起服、未翻 jar、未改源。本题 14 条。

| # | 条目（卡里的话） | 原结论 | 复核结论 | 证据 |
|---|---|---|---|---|
| 1 | `liandong_economy.json` 只加顶层 `island`，六键 fishing/farming/husbandry/mining/engineering/arcana | 已加 | 同意 | `island` 六个键齐全，顺序与卡表一致；`system.buy` 22 条、`system.sell` 25 条仍在 |
| 2 | 每岛正好 6 件、共 36 件 | 36 | 同意 | python 统计：六岛各 6 件，合计 36；`tools/reports/t5/datacheck.json:52` `"岛上专卖": 36` |
| 3 | 每岛 ≥2 个模组（原版算一个） | 已满足 | 同意 | fishing=tide+oceansdelight；farming=farmersdelight+vinery；husbandry=minecraft+naturalist+productivebees；mining=create+mekanism+minecraft；engineering=create+mekanism；arcana=ars_nouveau+irons_spellbooks |
| 4 | 36 件都不命中 `stage >= 2`（`liandong_level_migration_rules.json` 的 `items`＋fnmatch） | 0 件 | 同意 | 独立复算：只命中 4 件、全为阶 1（`create:water_wheel`/`create:shaft`/`create:cogwheel`/`ars_nouveau:novice_spell_book`），与卡表「阶段锁」列那 4 行逐条相同；其余 32 件 0 命中 |
| 5 | 不在 `system.buy`（菜单能买的不进专卖） | 无交集 | 同意 | python 比对：36 件 ∩ `system.buy` ＝ 0 |
| 6 | 不是门/纪元材料（`uses.json` 的 `used` 含 gateway/epoch 就去掉） | 0 件 | 同意 | python：36 件在 `tools/reports/costaudit/uses.json` 里带 gateway/epoch 用途的 0 件 |
| 7 | 36 件不在 `orders`/`goods` | 无交集 | 同意 | python：与 `orders` 交集 0、与 `goods` 交集 0 |
| 8 | 上交类收藏目标不得出现在可买清单（Claude 预审把 `naturalist:snail_shell` 换成 `naturalist:capture_net`） | 已换 | 同意 | `liandong_collections.json` 里 deposit 目标 25 个，与 36 件交集 0；`liandong_economy.json` 全文已无 `snail_shell`，牧人第 6 件是 `naturalist:capture_net`（1 件 20 铜） |
| 9 | 无套利：买价高于回收价 | 无 | 同意 | 36 件与 `system.sell` 交集 0（买不到又能卖回去的路径不存在）；实跑 overlaycheck ⑤ 套利 0 项 |
| 10 | `datacheck` 0 错、摘要 `岛上专卖` = 36 | 通过 | 同意 | 实跑 rc=0：「静态数据校验：通过；引用 2144 项；问题 0 项」；摘要在 `datacheck.py:1490` 由 `island` 各岛件数求和 |
| 11 | ★2 反例：`minecraft:nope` 报引用错、`minecraft:wheat_seeds` 报「菜单商店已在卖」 | 两例退出 1 | **未核** | 要临时改 `pack/` 反例再恢复，R1 只读不改源；缺的证据＝那两次实跑输出（卡里贴了错误原文与退出码） |
| 12 | 执行记录 36 件表与源一致 | 一致 | 同意 | 按表解析 36 行、36 个唯一 ID，与 `island` 的 count/cost 逐一比对：不一致 0、漏件 0；4 行阶锁列与第 4 条复算同 |
| 13 | ★4 `git diff --stat` 只有写入范围 | 已核 | **未核** | 该批改动落在 `e325595`，一次提交里混了 H7a、Y6 走查与 README 等其他卡的文件，无法只按本卡还原 diff；卡里另注「economy 原有顶层段写入时断言一致」，本窗核不到当时断言 |
| 14 | 「系统出售仍 22、收购仍 25」 | 22 / 25 | 同意 | python 计数 `system.buy` 22、`system.sell` 25 |

### 需修
无（14 条里没有结论错的；2 条「未核」都只是本窗复核方式限制，不是卡的问题）。

### 抽查（反证 2 条）
- **反证 1（阶锁自己算一遍）**：不照卡里的「未命中」，按 `liandong_level_migration_rules.json` 的 `items[].ids` 对 36 件逐个 `fnmatch`，算下来该有 4 件命中阶 1、0 件命中阶 ≥2；回头对卡表「阶段锁」列，正好这 4 行写着 `1 / <id>`，其余 32 行写「未命中」。两边一致。
- **反证 2（换件与套利两条我本来就知道答案的）**：牧人那件该是捕虫网不是蜗牛壳——查 `liandong_economy.json` 全文 `snail_shell` 不存在、`capture_net` 在（1 件 20 铜），与预审结论一致；再自己找套利路径——36 件一件都不在 `system.sell`，买回来卖不出去，与卡「无套利」一致。

### 本题自检（R1 验收 4 条）
1. ★`git status --short pack/ ops/` 复核前后**相同**：都只有 1 行 ` M pack/kubejs/config/liandong_menu.json`（本会话 Y11a 的改动，本题只读）。
2. ★每行都有证据；「未核」2 条都写了缺什么（第 11、13 条）。表行数 14 ＝ 本题条目数 14。
3. ★反证 2 条见上。
4. 索引已加行；H8a 卡「验收记录」已追加一行。
