# F16 Mek 蜂箱与产量升级 ω 降肝

状态：✅ 10-31 19:57 K11合并验收（端/机未测，见K11）｜原：已随1.0.8发布；服务端模组与存档配置已核，客户端界面未测，待K11独立合并验收 ｜ 风险：中（加一个双端模组，含 mixin） ｜ 档位：合并（随 1.0.8，发布卡起服统一核） ｜ 推荐：Codex

> 来源：10-31 用户原话「铀就是拿来做废料的 产量升级ω非常肝 只能上mek强兼蜜蜂的mek蜂箱了」。下面的成本从 jar 配方算出；产能是 Claude 推算，未实测。

## 目标
玩家 30 分钟内能感到什么：一台通电机器就能养几只蜂，不用摆一片蜂箱等蜜蜂飞进飞出；放进 AE 网络后蜜脾自己离心。
对标 `docs/SkyBlock对标.md` 的「重复劳动靠自动化消掉」，并把科技（Mek/AE2）接到农业（蜜蜂）。
数字目标：第 2 节③主要产物至少 1 个去处（蜜脾离心→资源/产量升级），④至少接 2 个方向（科技 Mek/AE2＋农业 Productive Bees）。沿用现有收藏/升档入口，不新增菜单格。
借鉴：SkyBlock 小工的持续产出与升级减重复劳动，改为 Productive Bees Genesis 的真实电力机器，接现有蜂种和 AE 网络；原卡「JDT 整合包玩家已在用」没有使用数据，撤回该证据。玩家口吻：「把龙蜂装进机器，攒下一档升级材料，不用扩一片蜂场。」JEI 保留原生配方入口；纯靠界面能否上手、好玩与否未验证。

## 核对结论
1. **ω 确实肝，F13 的判断错了**。1 个 ω 要 17 个 β、68 个 α；原版完整展开为 140 末影龙碎块、34 下界之星、16 回响碎片、4 海洋之心、304 蜜脾块、170 蜂蜜块、89 升级基板，另需珍珠/烈焰棒/蜡块/物品展示框。4 槽全上 ω 是 560 碎块、136 星。Codex 已把原卡 288 蜜脾块/85 基板的漏算更正，完整叶材料见 `tools/reports/f16/check-codex.json`（包含模拟升级内的防传送升级，以及方块升级内的额外 β）。本卡覆盖后星数为 17，其他材料不变。
2. 碎块来自末影龙蜂：1 蜜脾 0.3 粉尘，9 粉尘 1 碎块，即 30 蜜脾 1 碎块。1 个 ω 要 4200 蜜脾。
3. 下界之星没有蜂能产：产星的 `centrifuge/atm/honeycomb_starry` 是 ATM 专属蜂，本包没有。34 星只能打凋灵，这部分 Mek 蜂箱解决不了，所以要改配方。
4. 铀的出路：包内自有配方不吃铀、钋、钚、反物质，铀目前只服务 Mek 自身的裂变和后期链，正如用户所说主要变成废料。**不新增消耗**，等 X3 终极物品再接。
5. 放射蜂存在（`creeper_bee`＋`iron` 配种，花为铀块/铀矿，蜜脾 20% 粗铀），F13「蜜蜂产不了铀」错误，已在 F13 更正。废料蜂的花是反物质靶丸，属终局，不作为废料主路线。

## 决定
- 加 **Productive Bees Genesis 1.0.10**（CurseForge 项目 1655067 / 文件 8998703，1.21.1 NeoForge，MIT）。最低要求全满足：NeoForge 21.1.264、Productive Bees 13.14.0、Mekanism 10.7.19。1.0.9 及更早不兼容 13.14.0，必须 ≥1.0.10。Codex 核实自动选版已取到 1.2.0，但作者明确标注未充分测试；本卡只需电力蜂箱，锁已做 PB 13.14.0 原生兼容测试的 1.0.10，避免同时引入资源编辑器与扩展产出变化。
- 不加 Mekanism Extras 等附属：基础＋四档已够，内存到顶（O7）。
- 蜂箱和离心机都保留默认配方（基础电路＋钢＋红石＋原机器），升档走 Mek 工厂升级，不另改。
- **保持 Basic 平衡预设**，不用 Paradox Infinity。
- **关闭万象创世蜜蜂**：它随机产任意资源蜂的蜜脾，会绕过蜂种配种和材料链。玩家要的是蜂箱，不是它。
- β 的下界之星 2→1：ω 从 34 星降到 17 星，其余材料不动。碎块靠机器养蜂解决，不降数量。

产能推算（未实测，假设每只蜂每轮 1 蜜脾、无升级）：默认一轮 1200 tick。基础 3 蜂位做 1 个 ω 的碎块约 23 小时，终极 20 蜂位约 3.5 小时；耗电每蜂位 50 FE/t。

## 步骤（10-31 Codex 已执行写源；起服/发布项未运行）
1. K10 ★1–4 已于 10-31 01:37 验收通过，可直接改 pack。
2. 在 `pack/` 执行 `../tools/packwiz/pw curseforge add --addon-id 1655067 --file-id 8998703`；询问 Mekanism 依赖时答 `n`（本包已满足，不更新它）。新元数据为 `mods/productive-bees-genesis.pw.toml`、`side = "both"`。jar 已验 SHA1/SHA256 并放进 `test-server/mods/` 供静检与发布卡复用，未起服。
3. 新建 `pack/kubejs/data/productivelib/recipe/upgrades/productivity_2.json`：照抄 jar 内同名配方（在 productivebees jar 的 `META-INF/jarjar/productivelib-1.21.1-0.2.0.jar`），pattern 改为 `["UHU","SB ","UHU"]`，其余不变。
4. `tools/packwiz/pw refresh`，`python3 tools/scripts/datacheck.py` 看问题 0。
5. 已按 v1.0.10 源码确知开关，提前写 `pack/defaultconfigs/productivebeesgenesis-gameplay-server.toml` 顶层 `myriadCreationsEnabled = false`、`balanceProfile = "BASIC"`；其余沿模组默认。不放 `pack/config`：这是 `Type.SERVER` 存档级配置，NeoForge 对缺文件的存档从 `defaultconfigs` 复制。**发布卡待做（未运行）**：启动前同步该默认文件；启动后核实际临时世界 `serverconfig/` 同名文件两个值，确认万象蜂转化/繁殖/钓鱼/蜂巢生成配方不可用、蜂箱及离心机已注册、新增 ERROR 签名 0；端测中文显示另记，不能以键齐全替代。
6. 收藏、指南、菜单不改；用模组自带指南书。
7. 本卡服务端 138→139（137 是 1.0.7 线上基线，尚未计 F14）；含 F15 后源共 147 个元数据（双端117/服务端22/客户端8），客户端125、服务端139。随 F14 一起按新客户端包发布，发布卡重算 `build_release.py` 的旧121/137断言，本卡不提前改版构建。

## 验收
- ★静：datacheck 问题 0；索引含新模组；β 配方 1 星。
- ★起服：新增 ERROR 0，`mek_apiary` 与 `mek_centrifuge` 在注册表，万象蜂不可得。
- 端/人/久未测。上线后看遥测有没有人造蜂箱，没人用就下版本改或砍。

## 边界
不改玩家数据、不动线上；加模组不涉及存档迁移。回滚：删模组前需先扫线上世界里的 `productivebeesgenesis` 方块（蜂箱内有玩家的蜂），不能直接删。

## 断点核实
`pack/mods/productive-bees-genesis.pw.toml` 应为双端 1.0.10、文件8998703；β 配方 pattern 为 `["UHU","SB ","UHU"]`；`pack/defaultconfigs/productivebeesgenesis-gameplay-server.toml` 顶层为 false/BASIC。`tools/reports/f16/check-codex.json` 14/14，`datacheck.json` 715引用/0问题；未起服、未改线上。

## 执行与验收记录
- 10-31 Claude 写卡（只读核对 jar 与 GitHub 说明，未改 pack）。
- 10-31 02:04 Codex 写源与逐项自检：双端1.0.10入包；β仅少一个星槽；关闭万象蜂并固定BASIC，存档默认文件已入索引。jar SHA1 `2b23f30f39ccf0c3d263bfdf8d5ebc12b7a7444d`、SHA256与作者发布一致；无新增外部硬依赖；1113/1113英文键有中文对应。核静态蜂箱/离心机物品和方块ID、原生配方、全部540项索引SHA一致；14/14通过，datacheck715引用/0问题。证据 `tools/reports/f16/{check-codex,datacheck}.json`。
- Codex 静态走查：JEI查机器→原生中文workflow准备供电/蜂种/花→装蜂笼与接离心机→原生AE2章节开A输出与I拉取→原有升级链。未加额外自有锁与菜单；详见报告逐步记录。产能仍为推算，实际等待/无说明能否上手/好玩未验证；另一个模型复核随发布卡。
- 流程修正：从固定版本源码与本包FML字节码直接查得配置键和默认文件复制路径，撤销原卡「先起服才找开关」的探索步，省一次单卡启动。未启动测试服、未动线上；起服运行时配置/禁蜂/ERROR、客户端界面与长期遥测均留1.0.8发布卡。1.2.0未采用理由见上；尚未构建任何分发产物。
- 官方依据：[1.0.10发布与兼容说明](https://github.com/Ayoshiko/productive-bees-genesis/releases/tag/v1.0.10)、[1.2.0测试状态说明](https://github.com/Ayoshiko/productive-bees-genesis/releases/tag/v1.2.0)、[CurseForge正式文件8998703](https://www.curseforge.com/minecraft/mc-mods/productive-bees-genesis/files/8998703)。
