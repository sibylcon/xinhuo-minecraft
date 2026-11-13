# P18 · GitHub推送认证修复

- 状态：✅ 自检通过 11-13
- 执行模型：gpt-6.1-sol；实际推理强度medium。
- 验收档位：只自检；本机认证配置修复，Sol自检。
- 独立复核：只自检适用，未安排另一模型。
- 依赖：用户本轮明确要求修复GitHub密钥及推送失败。
- 写入范围：`~/.ssh/config`、本卡、`tools/reports/p18/`、STATUS自己的领卡行及断点、任务板P18摘要。

## 目标与约束

恢复origin的GitHub SSH认证及main正常推送。保留已有密钥、全部工作区和暂存区成果，不创建无关提交。推送已有提交到既有仓库，不涉及游戏发布。

## 线索

`origin=git@github.com:sibylcon/xinhuo-minecraft.git`；`~/.ssh/id_ed25519_github`存在但SSH有效配置无引用，agent为空。默认连接报`Permission denied (publickey)`；显式指定现有密钥认证成功为sibylcon。

## 交付与验收

★ 默认SSH认证成功；★ origin/main推送命令成功；核本地HEAD与远端main一致。配置落盘后独立新连接复验。

## 断点核实

只读运行`ssh -G github.com`核IdentityFile及IdentitiesOnly，`ssh -o BatchMode=yes -o ControlPath=none -T git@github.com`核账号，`git ls-remote origin refs/heads/main`核远端。领卡哈希见`tools/reports/p18/领卡.json`。

## 执行记录

- 11-13 12:35 已复现默认密钥认证失败，现有专用密钥显式连接成功；开始补齐GitHub主机配置。
- 已备份`~/.ssh/config.bak-github-20261113-1235`并增加github.com专用IdentityFile与IdentitiesOnly配置；默认新连接认证sibylcon成功。
- 首次实际推送发现远端领先1笔c0ff854，fetch核实暂存区与远端树完全一致，随后ff-only同步成功，保留工作区差异。
- 再次实际`git push origin main`退出0并返回`Everything up-to-date`，本地与远端SHA均为c0ff85475b925ad1d18bf9ff58ee94f0e014e7ae。
- 现有项目管理data.json/index.html未提交改动继续保留；本卡记录留本地。本轮未创建新提交。证据等级为本机真实SSH/Git操作，重启后连接未测。
- 实际模型gpt-6.1-sol/medium；成本未知。下一步可正常提交并推送授权工作，连接无需依赖ssh-agent临时装载密钥。
