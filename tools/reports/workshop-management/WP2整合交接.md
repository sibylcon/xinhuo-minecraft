# WM1 / WP2 串行整合交接

基准 main `314b922affe64f52d08ca322c35fd5d9fd4f8f1e` 与既有全部未提交成果；本入口模型、推理档、用量和费用不可核。WP2冻结清单76项SHA逐项匹配，同包独立技术静审结论见 `tools/reports/workshop-proof-workload/独立静审/复核结论.md`；不重做既有资格或资产审阅。本阶段串行整合完成并释放共享文件。

工坊生产诊断接 `PROOF_NOT_RECHECKED`：只读诊断不读取离线凭证，显示实际加工时现核及不能据此判断停工；不宣称失权、暂停、已恢复或READY，不套用失权恢复文字。按钮仍走既有 `selectedAction` 现场重新核验；未新增授权或按钮。WP2核心源码、jar与两服务端脚本本窗口只读，手册未改。

必要轻检：Node语法通过；实际页面函数的4组静态输入反例覆盖未复核、真实拒绝、READY和矛盾字段，确认诊断不调用提交操作；本批定点diff空白检查通过。最终921项索引和父hash均匹配。均为静态证据，不证明游戏实际运行。

最终SHA-256：

- `pack/kubejs/server_scripts/22_guild_ui.js` `d88b4b29a07276fe61531a3a2bddb534ab3d847b4b0e04a0e99e4698bdb145cc`
- `pack/kubejs/config/liandong_handbook.json` `a2bbcb111d7dcea4cd06148e3b7d62c62d33767ad5a3abb28fd449465fe0d4be`
- `pack/kubejs/server_scripts/xh_workshop.js` `aeee704bd35c20bedfeba353e65f7c43de8d8242b38a2a1320711d65a560f450`
- `pack/kubejs/server_scripts/xh_machine_access.js` `8e65f680a578a717beef90347bd3fc6ed0e98e09c336b74de6f01cbbb61d3426`
- `pack/mods/xinhuo-region-0.1.0.jar` `00b38f9355cbc04308538fabc15255040376f3f0dec4d7c6b05fda30fbb6ea09`
- `pack/index.toml` `95fc5ee4bf31dfe22511296e030bc7525b23d9b7feea16d39cf542417d040a34`
- `pack/pack.toml` `610b526f16027b3c4a38aaa475969e0f8dbac910f50a2a8dc9192d6edca9191c`

缓存复用仅减少驻留内容重复解码、SHA与分配；每机仍至多两次真实文件读取，文件I/O不为O(1)。真实生产、凭证撤销、Rhino、多人、重启、体验与负载均未验，不能宣称性能上线合格。未启动游戏、服务端、反应堆或模拟玩家，未动真实档、证书、采掘断点，未提交推送部署或恢复F47/Goal。两管理网页在本阶段外部发生变化，未写入或覆盖；未跟踪的apothic_invaders未接入索引、未作本包产出。
