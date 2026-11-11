# O13 家里 PVE 测试机：测试服搬出 Mac
状态：✅ 自检 11-11 15:40（用户改为 Claude 直接做） ｜ 档位：只自检（内部工具） ｜ 推荐：Claude（用户 11-11 指定） ｜ 依赖：— ｜ 要起测试服：是（远端）
写入范围：用户家里 PVE 上新建的测试机（整台归本卡）；Mac 上 `~/.ssh/config` 加 `ld-test` 一段、新建 `~/.ssh/ld_test_ed25519`；新建 `tools/scripts/remote.sh`；`tools/scripts/scenario.py`、`tools/scripts/seed_trial.py`（只改 Java 路径与平台相关处）；`tools/scripts/handoff_check.sh`（加一行远端状态）；`docs/运维手册.md` 新增「家里测试机」一节；`docs/踩坑.md` 追加；本卡

## 目标
用户 11-11 原话：「在Mac上测试太卡了 我家里有个pve系统的服务器 生成对接信息 我交给codex 让他开测试服给你」。
在用户家里的 Proxmox VE 上开一台专门跑测试服的机器，以后所有窗口跑场景都用它，Mac 只负责改源和看结果：
- 任何窗口在仓库根目录敲 `tools/scripts/remote.sh scenario <卡> [原参数]`，效果和现在 `python3 tools/scripts/scenario.py <卡> [原参数]` 一样（同样的摘要、同样把报告写到本机 `tools/reports/scenario/`），只是服务端在测试机上跑，Mac 上不起 Java。
- Claude 窗口能直接 `ssh ld-test` 看日志、查进程。

## 约束
- **用户只提供 PVE 的地址和管理员登录**（用户在 Codex 对话里给，不写进任何文件、不进仓库、不进报告）；其余由 Codex 自己定、自己装。装好后 PVE 和测试机都改为 Mac 公钥登录，测试机关掉密码登录。
- **只在家里局域网内**：不在路由器上做端口转发、不对公网开任何端口、不装内网穿透。这台不是线上服务器，AGENTS 第 6 节「不开新端口」「执行窗口不碰线上 ssh」指的是线上 124.220.187.16，不管这台；`ld-test` 允许执行窗口 ssh。
- 机型与规格 Codex 定、写理由（参考：Debian 12，非特权 LXC 或 VM 皆可；本包 NeoForge 21.1.264，mods 534MB，Mac 上 `seed_trial.py` 给的是 `-Xms3G -Xmx5G`；起码 6 核、12GB 内存、64GB 盘，PVE 余量够就给更多，看实际开服秒数调）。Java 用 Temurin 21（与本机 `tools/temurin-21` 同版本线）。
- 测试机上用普通用户 `ld`，目录 `/home/ld/minecraft/`，布局与仓库相同（`pack/`、`tools/`、`test-server/`），这样 `scenario.py` 的相对路径一律不改。
- **本机 `test-server/` 仍是原件**：远端是镜像。`remote.sh` 每次跑前把本机 `pack/`、`tools/`（排除 `tools/temurin-21`、`tools/reports`）和 `test-server/`（排除 `logs/`、`crash-reports/`、`scenario-tmp/`、`.server_pid`）增量推上去；`mods/`、`libraries/`、`config/`、`kubejs/` 精确同步（带删除），世界目录只增不删。跑完把 `tools/reports/scenario/`（及该子命令的其他产物，如 `spawndump` 的输出）拉回本机原路径；`--keep-world` 留下的世界拉回本机 `test-server/` 同名目录。
- `--dim`/`--keep-dim` 指向 `ops/hub/` 下的目录时只推/拉那一个目录；**`ops/` 其余一律不推**（可能含线上凭据）。
- 测试服仍然同时只许一个窗口：`remote.sh` 起跑前在远端查 `pgrep -f 'unix_args.txt nogui'`，有就退出（和现在 `scenario.py` 的 busy 判断同口径）；中途 Ctrl-C/断网时，远端 `scenario.py` 要能照常走完还原（用 `nohup`/`setsid` 跑在远端，本机只跟日志），不再出现踩坑 11-08 H6 那种停在 scenario-tmp 的半截状态。
- `scenario.py`、`seed_trial.py` 只改到能在 Linux 上跑：Java 路径改成「环境变量 `LD_JAVA` 优先，否则按平台找 `tools/temurin-21` 下的 java」，其余逻辑和断言一行不动。Mac 本机直接跑的老用法必须照常可用（不删本地路径）。
- 不改 `datacheck.py`：它读本机 `test-server/config`，继续本机跑。

## 线索
- `tools/scripts/scenario.py` 第 29–45 行（路径、busy）、第 103 行起 main；`tools/scripts/seed_trial.py` 第 24 行 `JAVA`（Mac 专用 `Contents/Home` 路径）、第 57 行 JVM 参数。
- `test-server/run.sh`、`test-server/user_jvm_args.txt`；`tools/scripts/handoff_check.sh` 第 47–56 行（本地测试服状态）。
- `docs/踩坑.md`「本地测试服 test-server」「场景与假玩家」两节（grep `scenario`）：PTY 回退、中断还原、配置同步与 datacheck 不并行。

## 交付
- 一台能用的测试机；Mac 上 `ssh ld-test` 免密进入。
- `tools/scripts/remote.sh`：子命令至少有 `scenario <卡> [参数]`（透传给远端 `scenario.py`）、`status`（远端是否在跑、磁盘、内存、最近一次结果）、`sync`（只推不跑）、`shell`（等于 `ssh ld-test`）。
- `docs/运维手册.md`「家里测试机」一节：地址写局域网 IP 与主机别名、规格、目录、怎么重装（一段可复跑的命令）、PVE 上这台的 ID；**不写任何密码**。
- `handoff_check.sh` 多一行：`ld-test` 能否连上、远端测试服是否在跑。
- 停止线：验收三项都过就收；AGENTS 第 4 节测试命令的改写由 Claude 验收时做，本卡不改 AGENTS。

## 验收
1. `tools/scripts/remote.sh scenario lib` 全过；再跑一张已验收的场景（建议 `y16`），断言数与本机历史证据 `tools/reports/scenario/y16-1109-2232.json` 一致。贴两份报告路径和开服秒数（与本机历史 `boot_seconds` 对比）。
2. 跑场景期间 Mac 上 `pgrep -f java` 为空；跑完本机 `test-server/server.properties`、`test-server/kubejs/` 与跑前逐字节一致（贴哈希）。
3. 中断演练：场景跑到一半在 Mac 上 Ctrl-C，远端仍自动还原（level-name、online-mode、spawn-protection 三项和 kubejs 回到原样，贴远端核对输出）；随后立刻再跑 `lib` 能正常起。
4. 仓库里 grep 不到 PVE 或测试机的密码/令牌（贴 grep 命令与空输出）。

## 断点核实
- 看测试机是否已建：`ssh ld-test true`；PVE 上的机器 ID 记在本卡执行记录。
- 半截时远端状态：`ssh ld-test 'pgrep -af unix_args; grep -E "^(level-name|online-mode|spawn-protection)=" ~/minecraft/test-server/server.properties'`。

## 执行记录
### 11-11 15:40 · Claude（用户：「你直接去文稿/home-nas项目 自己开吧 这是我的NAS项目 里面有pve密钥」）
- 机器：PVE（N5105 4 核/32GB，空闲约 12GB）上建 LXC **110** `ld-test`：Debian 12 非特权，4 核 `cpuunits 50`（生产 VM 优先）、8GB＋1GB swap、48GB；DHCP 192.168.5.81，Mac 走 `ld-test.local`；容器内关 IPv6（家里会发公网 IPv6）；密码登录关、只认 `~/.ssh/ld_test_ed25519`。已记入 home-nas `NAS部署记录.md`。
- 改动：`seed_trial.py` JAVA 读 `LD_JAVA`（Mac 默认路径不变）；新建 `remote.sh`（scenario/attach/status/sync/shell，锁、setsid+nohup、报告与 exported 拉回）；`handoff_check.sh` 加远端一行；运维手册第 21 节；AGENTS 第 4、6 节改用 `remote.sh`、写明 ld-test 可 ssh。`scenario.py` 未改。
- ★1 `remote.sh scenario lib` 6/6（`lib-1111-1513.json`，启动 91s，TPS 20，签名 30 与本机同）；`y16` 9/9（`y16-1111-1516.json`），与本机 `y16-1109-2232.json` 9/9、签名 33 一致；启动 91s vs 本机空闲 26s、今天忙时 54–276s。
- ★2 跑 y16 期间每 20 秒采样 Mac 无测试服 java；本机 `server.properties`＋`kubejs/` 跑前跑后哈希都是 `c1c65ab0a990d9a6`。
- ★3 跑 lib 50 秒时对本机进程组发 SIGINT：本机退出码 130，远端继续；此时再起被拦「远端测试服正在跑」；`attach` 跟到结束 6/6，远端 level-name=world、online-mode=true、spawn-protection=16、无 scenario-tmp、锁已删；`rsync -anc` 比对本机与远端 server.properties＋kubejs 差异 0 行。
- ★4 全程只用密钥、没碰任何密码；`git grep "PRIVATE KEY|password=|passwd"` 本卡涉及文件无命中。
## 顺手发现
