# T4a 玩家 tick 报错修复
状态：☑自检通过（交 D8 合并复核） ｜ 档位：合并验收（D8）｜ 推荐：Codex ｜ 依赖：T4 暴露的阻断

## 目标
玩家进服后能正常收到开场、首夜和驿站引导，黑松岭与驿站周期检查不再每 tick 报错；先恢复第一段可玩性。

## 需读
`docs/任务/T4-第一段自玩闸门.md` 执行记录；`pack/kubejs/server_scripts/40_station_intro.js`、`41_station.js`、`42_first_night.js`、`44_black_pine.js` 相关 tick 代码；`tools/scenarios/t1.js`、`t2.js` 相关测试段。

## 步骤
1. 先核实 `ServerLevel` 在当前 KubeJS 运行态支持的时间读取方法；排查四处 `getGameTime()`，不能凭映射名猜测。
2. 修改 pack 源并补服务端场景：用真实服务端玩家 tick 路径覆盖开场、首夜、驿站、黑松岭，检查各周期逻辑及该错误不再出现；不得只用假玩家直接调用业务函数冒充玩家 tick。
3. 分会话运行场景并修复；记录原生 tick、错误签名及恢复证据。完成后交 T4 继续实玩，D8 合并复核。

## 验收
- 真实玩家或能够触发真实 `PlayerEvents.tick` 的原生测试路径覆盖四处，持续跨越最大周期；无对应 `getGameTime` 错误。
- 相关业务提示和状态按预期运行；修改无新错误，测试服配置恢复，原世界与玩家数据保留。
- 客户端自玩和 T4 原有独立验收未完成时，不得放行 D8。

## 边界
仅 pack 源与测试环境；不动正式服、世界和玩家数据，不修改 jar、不加补丁模组。

## 断点核实
先查 `STATUS.md`、`tools/reports/t4/play-server-current.log` 与场景结果，不覆盖已有证据。

## 执行记录
- 10-27 23:09–23:12 Codex：隔离测试服探测 `ServerLevel` 的 Rhino 可见方法，`getLevelData().getGameTime()` 两次读取 11802 → 11925，服务器 tick 同期 1 → 124；`level.gameTime` 为 NaN，故探测报告该项预期失败。证据 `tools/reports/scenario/t4a_probe-1027-2310.json`。保留世界时间而非日夜时间，避免时间指令或昼夜循环关闭影响周期；四处源码均改用已探测方法。
- 编写 `tools/scenarios/t4a.js`：在服务端 tick 驱动原生 `ServerPlayer.tick()`，另以 `PlayerEvents.tick` 计数验证路径，并检查开场、首夜清怪、驿站记录与黑松岭周期。Java 字节码显示 `Player.tick()` 含 NeoForge 玩家 tick 前后事件；场景尚未运行，不能假定连接替身或业务断言可用。黑松岭目前只检查周期调用，开井结果仍需通过原生 tick 补测。六个脚本通过 `node --check`；测试服已停、配置还原，原世界保留。当前仅时钟探测对级，修复与完整场景未验证。
- 下会话先检查 `STATUS.md`、探测报告、测试服是否空闲和场景实现，再运行 `python3 tools/scripts/scenario.py t4a`；检查错误签名、跨周期与业务状态，必要时修复场景和源。黑松岭须让玩家经原生 tick 站在真实石屋并检查开井，不得只用计数代替结果。

- 10-27 23:17–23:22 Codex：首轮 ServerPlayer.tick() 未触发玩家事件；字节码确认真实玩家逻辑由 ServerPlayer.doTick() 调用 Player.tick()，改用后场景通过。最终 tools/reports/scenario/t4a-1027-2320.json 共 16/16：591 次原生玩家事件；开场物品与标记、首夜保护及清怪、驿站访问记录均通过；在实际石屋上方经玩家 tick 开出 33 格梯子至地面并写入持久记录。跨越最大周期，无 tick 异常或 getGameTime 报错；相对 t4a_probe-1027-2310.json 无新增错误签名。测试服已停、配置还原；隔离世界清理，原世界和玩家数据保留。
- 自检结论：对级；客户端自玩、独立评审、多人及长期体验未验证。T1/T2 此次退回原因已修复，恢复 ☑ 交 D8；T4 仍须继续自玩及独立评审，不得放行 D8。首轮失败报告 tools/reports/scenario/t4a-1027-2317.json 留存。

## 验收记录
- 10-28 16:40 Claude（K1 合并复核·静）：★项静态部分通过，记录 `tools/reports/k1/合并复核.md`。✅（K1 合并复核·静）；运行时项在 K1 会话 A 场景 `k1.js` 复核，不过退回本卡。
