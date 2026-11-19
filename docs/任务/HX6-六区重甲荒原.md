# HX6 六区重甲荒原

- 目标：六阶玩家可由旅行服务进入独立六区，寻找重装敌人及补给，带材料回家加工并可免费撤离；不作为晋升凭证。
- 实际模型、推理档及用量：运行入口未暴露，无法核实；独立异模型复核未做。依赖既有猎场分区、旅行和 Lootr 逻辑；本轮不启动游戏或模拟玩家。
- 写入：`pack/config/xinhuo_region.json`、`pack/kubejs/config/liandong_hunting.json`、`liandong_services.json`、`liandong_handbook.json`、`liandong_level.json`、`pack/kubejs/server_scripts/22_guild_ui.js`、`pack/kubejs/data/liandong/loot_table/hunting/stronghold_6.json`、`pack/index.toml`、`pack/pack.toml`、本卡及 STATUS 认领。领卡原始哈希见 `tools/reports/hunting-six-loop/handoff.json`；本轮上述既有游戏源领卡哈希与其中一致。
- 原计划 XH3 六区怪物均使用原生掉落：骑士、重型骷髅和壮汉。九块暗金属碎片可原生合成一堆，高炉熔成一锭；该用途不保证装备权限或实际战力。新遗迹箱补9碎片、4铁锭、8红石，不承诺遇箱或回本；无额外通关奖。区内按既有自然条件刷怪，数量不保证。
- 静检：JSON、区域不重叠及目的地、阶位、三怪生成列表与模组掉落表、补给引用和七个新增/更改源索引通过；1040个索引条目无缺失或哈希不符，pack 上层索引哈希一致；`node --check`、`git diff --check`通过。Python默认版本无 `tomllib`，改用定点读取验证，未当作失败忽略。
- 未验：实际生成、落点、强度、原生物品加工、传送交易、开箱、跨区及多人体验；独立复核、全量数据检查和整体 M1/M2 未通过。本轮未起游戏、未模拟玩家、未部署推送。

## 六区生成修正（11-16）
- Terra/high 独立只读复核发现三种敌人的原生生成谓词都不接受猎场维度及群系，原有候选表不能令其自然生成；收益是随机原生掉落，旅行两次核阶和落点，免费回城已接入。
- `xh_hunting.js` 新增六区自然生成例外，仅目标三怪且不覆盖已有事件决定；保留各自 gamerule、原生天空亮度、群系排除及安全点，其他区域不改。Terra/high 再核 NeoForge 调用顺序、接口和条件，静态未见可证阻断；动态类加载、事件实际注册、其他监听器及实际刷新未验。
- 修正源 SHA256 `85c5592bebe86157ad20b4601f2683c10e56a585f0f9d7b7cf72a45664a80835`；两次独立复核均未启动游戏。实现入口实际型号/档位不可核，token/费用未知。

## 机器旧证兼容修正（11-16）
- HX6 曾仅改 `liandong_level.json` 的试炼展示文字，意外改变旧证桥固定配置哈希，导致旧证兼容基准不可核；证书和意向不会因此删除，但离线资格暂停。现已只恢复该字段，原配置 SHA256 `b58765a5e444ffc6e0edecc7051c408a33c7ef391b9cd942e4d053c98b04aca3`，并将六区文字修正移到 `22_guild_ui.js` 展示层。
- Terra/high 独立核对原字段差异、桥和 JAR 固定哈希及显示读取路径，确认消除本次哈希阻断；维护模式、玩家文件、实际旧证和机器生产仍未验。
