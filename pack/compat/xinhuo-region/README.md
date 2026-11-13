# 薪火区域兼容 0.1.0

仅适配 Minecraft 1.21.1、NeoForge 21.1.264 和 Apotheosis 8.9.0。运行 `build.sh` 使用本地测试服依赖及 Java 21 编译新 jar，不修改原模组。此步骤只证明能编译，不证明注入或玩法通过。

`pack/config/xinhuo_region.json` 是区域数据的唯一来源：正整数 `version`、维度白名单 `allowed_dimensions` 和 `regions`。每个区域提供 `dimension`、唯一 `id`、包含边界的方块坐标 `min_x`、`max_x`、`min_z`、`max_z` 和神化五档枚举名 `tier`。同维度不可重叠；配置格式错误时启动失败，防止静默变档。默认只允许 `liandong:hunting`，区域空置，待猎场设计确定后接入。

首次生成且命中区域时，实体持久标签 `xinhuo_region` 写入 `dimension`、`region`、`version`、`tier`、`spawn_reason`、`origin_x`、`origin_z`。原生上下文仅替换 tier，其他字段和无玩家逻辑保留；入侵者替身及乘客继承标签。已有标签跨区和配置变化不重新判定。所有 `MobSpawnType` 均记录，脚本使用只读副本 `RegionRules.source(entity)` 获取 Java 原生标签；`RegionRules.regionAt(serverLevel, blockPos)` 返回当前位置配置的维度、region、version、tier 副本，区外返回 null；该标签记录事件声明，不能防止其他代码伪造 NATURAL 原因，也不能单凭标签证明真正自然生成。

`fixtures/p15d-test-config.json` 仅供隔离测试，场景在隔离测试服运行时临时写入等价配置并重载，完成时恢复原配置内容并重载；JsonIO 格式化可能改变字节，须由主窗口在测试后用原始文件恢复并核对哈希。若测试异常中断，也须核恢复。须单独把此 jar 放入测试服的 `test-server/mods`（场景工具不会从 pack/mods 自动安装），测试完成后恢复测试服原状。测试只能在 Sol 协调测试机后执行，必须核实测试世界是隔离副本。场景 `p15d_context` 的显式 NATURAL 创建是模拟，不能作为自然生成、精英、入侵者、地面神化产物或概率分布的证据。
