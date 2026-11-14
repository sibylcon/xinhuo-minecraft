# CE1 二三阶装备制作与材料循环
状态：☑ 静级自检，原生及异模型独立验收未验 ｜ 档位：合并 ｜ 依赖：XH14/17/21/30现有内容 ｜ 要起测试服：否
执行模型：当前运行入口未暴露具体型号，handoff_check元数据未落盘；建议强度high，实际档未知/不可设置；用量费用未知。
独立复核：本包按Dot授权完成后一次批次合并检查；原生与异模型独立验收留未验，不逐小项停工。
## 目标
玩家在本阶能把资源采集、猎场产物和加工成果变为不同用途的战具/法器/生产装备，而不只是出售或晋升交料；借鉴22的专精、材料网络与SkyBlock制造成长支柱，30分钟内能从手册选路线并找到下一件可做装备，体验未验。
## 约束
沿现行十阶资格（stage 1二阶、2三阶）；旧八阶只供机制线索。保留全部未提交与网页外部改动；不新增模组、不写战力Java/权限规则/玩家档；不启动客户端、服务端、模拟玩家或扩测试工具；不推送部署，不恢复Goal/F47。不假定对方新增材料；配方无免费回流或提前量产高阶料。
## 整文件范围
pack/kubejs/config/liandong_recipes.json、liandong_economy.json、liandong_handbook.json、pack/kubejs/server_scripts/22_guild_ui.js、STATUS.md、本卡、tools/reports/content-equipment/；Dot后续授权追加pack/kubejs/config/liandong_menu.json和pack/kubejs/assets/liandong/lang/zh_cn.json供两门展示；10_recipes.js/20_economy.js/21_economy_recipes.js及自有material/recipe tags仅确需才展开登记，禁止recipe/gateways。挑战包只读。
## 线索
AGENTS、STATUS、22/22a/22b、XH14/17卡与报告、XH22/28/29/30交接；现装JAR配方/物品、liandong_access/level/recipes/economy/handbook及UI。动手前已grep踩坑配方/加工；.agents/skills不存在。已补读tools/reports/xh21-holistic/阶段用途与获取节奏、玩家界面与手册结果及首批实现结果；沿用当前生效预算，不改战力规则。
## 验收
1. ★ 为每条路线列实际来源→加工→装备/消耗用途、本人资格和现成路线区别；从当前JAR核ID/字段与材料前置。
2. ★ 新增/替代配方只解决实际缺口，不凑数；核可到达、加工收益、逆配方与回收/购买价格，无本批新增低成本循环套利。
3. ★ 一次合并JSON/JS/diff及相关既有轻量检查，不扩工具，不以静级冒充原生或平衡。
4. 手册/导航统一接本包与挑战包可执行内容；未收到对方结果时明确接口待合并，不猜物品。
## 断点核实
起始哈希见tools/reports/content-equipment/认领.json；每次写前比对本人SHA与STATUS，外部变化先保留差异再合并；完成只释放本人锁。
## 执行记录
- 11-15 接手核main 0ace2a4与77项现有改动，XH30锁已释放；只读体检测试服/远端状态未知，本包不使用。
- 11-15 四配方、六完整装备/工具路线与两门入口已集成；15门按14格分页避免覆盖兑换行，挑战四文件SHA保持。
- 11-15 一次合并轻检29项通过；随后仅修推荐阶措辞并必要复查两文件，合计30项，详见合并轻检.json；没有真实运行或模拟玩家。
- 11-15 交接逐条列12项玩家可做之事、资格/实物去向/交易边界与涉及模组；六路线复用原生能力，原生替代和旧13门保留，经济SHA不变。
- 11-15 当前源与挑战接口最终SHA已保存，保留既有及网页外部改动，仅释放本包锁；后续世界/生活/自动化完整批次由Dot接续。
## 验收记录
☑ 静级自检，未作独立异模型/原生验收；配方解码、Rhino菜单、自然生产装备、挑战/多人及经济战力平衡未验。整体M1未完成；详细成果与证据见tools/reports/content-equipment/整包交接.md。
