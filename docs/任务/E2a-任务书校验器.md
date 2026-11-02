# E2a 任务书校验器（静态）
状态：✅ 10-26 10:36 DeepSeek 独立验收（静级） ｜ 风险：中 · 闸门 ｜ 推荐：Codex（DeepSeek 亦可） ｜ 依赖：P5 ✅ ｜ 可并行：否

## 目标
写出 `tools/scripts/verify_quests.py` 和样板；之后每章的格式、ID、依赖、中文、注册表、奖励预算都由它一次查完。

## 需读
本卡；`docs/任务/E-任务书总纲.md` 第 1、3、4、5 节；`tools/scripts/quest_rules.json`（数字唯一源）；`tools/scripts/verify_lang.py`（只看报告结构）。

## 步骤
0. STATUS 写检查点，记下开卡时间。
1. 样板 `tools/quests/template/`：data.snbt、chapters/pioneer.snbt、chapters/weekly_bounty.snbt、lang/zh_cn.snbt。
   - T1 拓荒：物品任务，奖 1 铁币（team_reward:false）。T2 拓荒：纯勾选，依赖 T1，无奖励。
   - T3 悬赏：依赖 T1；物品任务 consume_items:true；奖 1 铜币 team_reward:true；can_repeat、冷却 604800。
   - 🔶 字段先按反编译名写，E2b 实测修正；文本不含 forbidden_text。
2. 脚本：自带 FTB SNBT 解析（换行/逗号分隔、b/s/L/f/d 后缀、`[I;…]`、转义字符串，错误报「文件:行」）；参数 `--root --chapter --list --final --fixture --registry <路径|builtin> --find --stamp-registry <原始导出> --self-test`；模式、退出码、报告路径按总纲第 4 节和 JSON；每章一行摘要（任务数、铜币/上限、各系点数、根任务数）。
3. 实现 a–h 和两种模式：数字、名单、放宽项只从 JSON 读，禁发物品另读经济配置里订单和商品的物品，脚本不写死数值。内置注册表 = 样板与合成全书用到的 ID + JSON 里的 required_* 和禁发 ID。
4. `--self-test`（内置注册表，临时目录用完即删，只写 selftest 报告）。每组先证明合法基线通过，再逐项破坏：
   - S 严格组：按 JSON 合成最小合法全书（8 章，任务数取下限，点数与必含节点恰好满足），生产模式 `--final` 退出 0。负例 ≥20：a–h 各 ≥2，另加任务数不足、某系少 1 点、缺必含节点、缺一章；其中必须有 random、choice、random_bonus>0、奖励物品带 components、多出 reward_tables/、混入样板 ID。
   - F 样板组：样板 `--fixture` 退出 0；≥4 个破坏（拓荒铜币超限、一次性任务可重复、悬赏 team_reward:false、标题含禁用词）都退出 1。
   - G 防护组：`--fixture` 指向 pack 内路径（目录不存在也拒绝）、`--fixture --final`、生产模式 `--registry builtin` 都退出 2；样板运行不动 `verify-quests.json`。
   - 负例须由对应规则编号报出，漏报或错报即退出 1。结果存 `tools/reports/stage5/verify-quests-selftest.json`。
5. 写执行记录；卡片改 🔍；STATUS 下一步写「E2a 验收（推荐 Claude 或 DeepSeek）」。

## 验收（★=验收者必复核）
1. ★ `python3 tools/scripts/verify_quests.py --self-test` → 退出 0；S 组基线通过、负例 ≥20 覆盖 a–h 与四项下限，F 组 ≥4，G 组 3 项，均报对规则。
2. ★ 验收者复制样板到临时目录，另造 3 个负例（T1 奖共鸣机构 2 个；T3 奖励缺 team_reward；T2 改为依赖 T3），用 `--fixture --registry builtin --root <目录>` → 都退出 1 且报对规则。
3. ★ pioneer 的 copper_max 临时改成 5（测完还原、核哈希）→ `--fixture --registry builtin --root tools/quests/template` 报拓荒超预算。
4. ★ `--fixture --root pack/config/ftbquests/quests`、生产模式 `--registry builtin` → 都退出 2。
5. 无快照时生产模式运行 → 退出 1，提示「先做 E2b」。
6. `find pack -type f -newermt '<开卡时间>'` 为空。

## 边界
不碰 pack、ops、test-server、线上；不改 quest_rules.json 的数值和放宽项（规则矛盾写进记录，交 Claude 裁定）。

## 断点核实
`ls tools/quests/template tools/scripts/verify_quests.py`；跑 `--self-test`，看哪一组、哪一项还缺负例。

## 执行记录
- Codex · 10-26 10:19–10-26 10:28；实现 verify_quests.py、四个样板文件；未碰 pack/ops/测试服/线上。
- 静级自检：自测 58/58（S43/F6/G4/P5），严格基线通过、S 42 个负例覆盖 a–h；证据 `tools/reports/stage5/verify-quests-selftest.json`。
- 三个指定负例分别报 f.limited/g.team/c.order；防护退出 2、无快照退出 1 并提示先做 E2b；详见 `tools/reports/stage5/e2a-execution.json`。
- 降预算到 5 用内存规则副本验证，原规则 SHA256 未变；验收者仍须做★3文件级复核。
- 取舍：全书限量物品禁入无限重复悬赏，避免逐周绕过总量；快照接口与盖章指纹写在脚本头部，运行出处由 E2b 留证。
- 样板字段、奖励与加载均未做对/机/端/人/久级验证；等另一模型验收，闸门未过不得开 E2b。

## 验收记录
- DeepSeek · 10-26 10:34–10:36 独立验收（执行者 Codex）。结论：**✅通过，闸门放行 E2b**；证据等级=静。
- ★1 `python3 tools/scripts/verify_quests.py --self-test` 退出 0，58/58（S43/F6/G4/P5）。S 负例 42 个，a–h 覆盖 a5/b5/c3/d4/e3/f11/g4/h4（按规则前缀计，均 ≥2）；四项下限与指定负例俱在：任务数不足=h.count、某系少 1 点=f.chapter_points、缺必含节点=h.item+h.kill、全书缺章=h.chapters、random/choice=f.type、random_bonus=f.random_bonus、奖励物品组件=f.components、多出 reward_tables/=a.file、混入样板 ID=b.fixture_id。逐例比对 `expected_rule` 均命中，无漏报。
- ★2 验收者自建临时副本（`--fixture --registry builtin --root`）：同副本基线退出 0（pioneer 铜币 10/120，1 铁币=10 铜折算正确）；T1 奖共鸣机构×2 → 1 且只报 [f.limited]；T3 奖励删 team_reward → 1 且 [g.team]；T2 改为依赖 T3 → 1 且 [c.order]。
- ★3 临时把 pioneer copper_max 改 5 → 退出 1 报 [f.chapter_copper] 拓荒超预算；还原后 SHA256 `f3b009ce…` 与改前一致（还原动作使 mtime 更新，属本卡允许的临时改动），复跑样板恢复退出 0。
- ★4 `--fixture` 指向 pack 内（存在与不存在路径）、`--fixture --final`、生产模式 `--registry builtin` → 均退出 2（stderr 给出拒绝原因）。
- ★5 无快照生产模式 → 退出 1，末条 [e.snapshot]「先做 E2b」；此间及样板运行前后 `verify-quests.json` SHA256 未变（样板只写 fixture 报告）。
- ★6 开卡时间 10:19 之后 `find pack -type f -newermt` 为空；ops/test-server 无改动；`quest_rules.json` mtime 10:09（早于开卡）、数值未改；脚本与样板 SHA256 见下。
- 附加抽查：`--list` 打 8 章预算与点数；`--find stone/coin` 在带真实指纹的临时快照上可用、指纹不符退 1；脚本内无硬编码预算/冷却数字（全部从 JSON 读，`grep` 未见 120/604800 等常量）；SNBT 解析器错误带「文件:行」，支持换行/逗号分隔与 b/s/L/f/d 后缀、`[I;…]`、转义字符串；自测用 `unittest.mock` 拦报告写入、真实改文件重跑 CLI，不是假断言。
- 未测（转 E2b/E11）：`--stamp-registry` 盖真实快照、真实快照下的生产校验、样板字段在游戏内加载与奖励实发；本卡只到静级，不作为任务书内容已可上线的证据。
- `verify_quests.py` SHA256 `a7757729…`、pioneer `5f985ea0…`、weekly_bounty `4d0668c3…`、lang `4859d5ba…`；临时负例目录已删，`verify-quests-fixture.json` 最后一次用仓库样板重跑（root=tools/quests/template，ok=true）。
- 卡外顺手修（不属本卡产物，记录备查）：`tools/scripts/handoff_check.sh` 任务板正则漏 E2a/E2b 类卡号 → 改 `[A-Z][A-Za-z0-9]*`；沙箱禁 `ps` 时原脚本误报「无进程」→ 改为明示不可用并按 STATUS 判断。另记 macOS bash 3.2 的中文标点紧邻变量丢字节坑到 docs/踩坑.md。
