# F5 Java 图形窗口绑定修复
状态：✖ 11-11 作废（Claude 整理任务板：方向已改为模型不自玩） ｜ 风险：低 ｜ 推荐：Codex ｜ 验收：只自检（内部工具）

## 目标
恢复模型图形自玩能力；本卡不新增玩法，不替代真实游戏端测。

## 需读
`tools/reports/e13/接续复核-1027.md` 图形失败段；`tools/scripts/java_window_launcher/`。

## 步骤
1. 普通应用与游戏入口对照诊断，重建本会话图形连接。
2. 构建同进程加载 JVM 的原生入口，用独立 Java 窗口验证绑定、截图与点击。
3. 待现有 E13 执行者释放客户端后，验证真实 Minecraft 窗口；不得抢占。

## 验收
1. 普通应用能读取窗口。
2. Java 验证窗可绑定、截图，按钮实点后文字改变。
3. Minecraft 真正窗口可绑定和截图；未完成前不得称修复成功。

## 边界
不改 pack/ops/dist、JDK、jar、既有启动器、玩家或世界；不重启共享图形服务；不绕过系统权限。

## 断点核实
10-27 13:24：普通应用读取已恢复；原生验证入口已构建并由 cua 启动，进程 1634 等待文稿授权。系统日志 `kTCCServiceSystemPolicyDocumentsFolder`、主体 `local.liandong.java-binding-probe`，采样卡在 `dlopen→open`；`probe.log` 仍为空。已向用户请求具体目录权限，未获答复前不接受系统授权。主 STATUS 属于并行 E13，未抢写。

## 执行记录
- Codex，10-27 13:20–13:24，用户明确要求修复。
- 普通「文本编辑」首次同样 -10005；本会话 cua 内核重建后成功读取完整窗口树。超时不是 Java 专属，不能把单一错误码直接解释成权限或身份问题。
- Java 仍未出现在应用列表；旧入口 shell→Python→外部 java，应用身份不匹配是待验证假设。
- 原生入口通过 OpenJDK `JLI_Launch` 在同进程启动 JVM；独立验证应用已出现在列表且运行状态为 true。
- 新应用触发 macOS 文稿访问授权，尚未启动 JVM；因此独立 Java 窗口与 Minecraft 均未验证。用户授权前不继续依赖步骤。
- 源与构建：`tools/scripts/java_window_launcher/`；证据：`tools/reports/java-window-fix/`；C/Java 编译与 Python 语法检查通过。

## 验收记录
未完成，不放行。
