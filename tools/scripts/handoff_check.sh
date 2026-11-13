#!/bin/bash
# 接手体检（只读）：换模型后第一条命令，输出控制在约 40 行。
# 用法：bash tools/scripts/handoff_check.sh [--remote]   # --remote 额外只读查看线上
cd "$(dirname "$0")/../.." || exit 1
REMOTE=0; [ "${1:-}" = "--remote" ] && REMOTE=1
# 只查询当前会话的模型字段，供无旧聊天的新会话识别职责。
python3 -I -c '
import os, sqlite3
from pathlib import Path
thread_id = os.environ.get("CODEX_THREAD_ID")
database = Path.home() / ".codex/state_5.sqlite"
if thread_id and database.is_file():
    try:
        with sqlite3.connect(database.as_uri() + "?mode=ro", uri=True, timeout=1) as connection:
            row = connection.execute(
                "SELECT model, reasoning_effort FROM threads WHERE id = ?", (thread_id,)
            ).fetchone()
        if row and row[0]:
            print("[本会话模型] " + row[0] + " · 推理强度 " + str(row[1] or "未知"))
        else:
            print("[本会话模型] 当前会话元数据未落盘，按运行入口核实")
    except (sqlite3.Error, OSError):
        print("[本会话模型] 元数据不可读，按运行入口核实")
else:
    print("[本会话模型] 本入口未提供Codex会话元数据，按实际入口核实")
'
PAT='(^|[ /])(java|rsync) |packwiz|(^|[ /])ssh .*mc-node|deploy\.sh|build_release|verify_release|prepare_client_test'

echo "== 接手体检 $(date '+%m-%d %H:%M')（STATUS 修改于 $(stat -f '%Sm' -t '%m-%d %H:%M' STATUS.md 2>/dev/null)）"
grep -E '^- (更新|执行者|断点|待验收|下一步)：' STATUS.md | cut -c1-200

if [ -f docs/任务/README.md ]; then
  busy=$(grep -E '^\| *\[?[A-Z][A-Za-z0-9]*\]?(\([^)]*\))? *\|.*(🔄|🔍|❌)' docs/任务/README.md | awk -F'|' '{gsub(/ /,"",$2); sub(/\].*/,"",$2); sub(/^\[/,"",$2); printf "%s ", $2}')
  echo "[任务板] 进行中/待验收/退回：${busy:-无}"
  # 写卡规范（docs/设计标准.md 第 4 节）：待办卡不写「步骤」、正文（到「断点核实」为止）硬上限 8KB（目标 4KB 不报，11-10 免得为几百字节返工）
  old=$(python3 -I - <<'PY'
import re, pathlib
d = pathlib.Path('docs/任务'); out = []
for line in (d / 'README.md').read_text().split('\n## 等发布卡复核')[0].splitlines():
    m = re.match(r'\| *\[([^\]]+)\]\(([^)]+\.md)\).*⬜', line)
    if not m or not (d / m[2]).exists(): continue
    t = (d / m[2]).read_text(); body = t.split('\n## 断点核实')[0]
    rec = re.search(r'^## 执行记录\n(.*?)(?=^## |\Z)', t, re.M | re.S)
    if rec and rec[1].strip(): continue  # 已开工的卡不中途改写，免丢接续线索
    why = (['有步骤段'] if re.search(r'^## 步骤', t, re.M) else []) + \
          ([f'正文{len(body.encode())//1024}KB'] if len(body.encode()) > 8192 else [])
    if why: out.append(f"{m[1]}({'、'.join(why)})")
print(' '.join(out))
PY
)
  [ -n "$old" ] && echo "[写卡规范] 待办卡仍是旧格式，Claude 窗口先按模板重写：$old"
fi

PS_OK=1
ps -axo pid= >/dev/null 2>&1 || PS_OK=0
if [ "$PS_OK" = 0 ]; then
  echo "[进程] 本环境禁止 ps，进程检查不可用；只按 STATUS「执行者」行判断占用"
else
  procs=$(ps -axo pid=,etime=,command= | grep -E "$PAT" | grep -vE 'grep|handoff_check|\[mux\]')
  if [ -n "$procs" ]; then
    echo "[进程] 有相关进程（可能另一个模型仍在运行）："
    printf '%s\n' "$procs" | cut -c1-150 | head -6 | sed 's/^/  /'
  else
    echo "[进程] 无 java/打包/部署/远程进程"
  fi
fi

pid=$(cat test-server/.server_pid 2>/dev/null)
if [ -n "$pid" ] && [ "$PS_OK" = 0 ]; then
  printf '[测试服] pid 文件存在（%s），但 ps 不可用，运行状态未知\n' "$pid"
elif [ -n "$pid" ] && ps -p "$pid" -o command= 2>/dev/null | grep -q java; then
  echo "[测试服] 运行中 pid $pid，勿并发使用"
else
  echo "[测试服] 未运行"
fi
if [ "${HANDOFF_SKIP_REMOTE_TEST:-0}" != 1 ]; then
  for host in ld-test ld-win; do
    # Host 行可列多个别名，只查询已明确配置的测试机。
    if ! awk -v host="$host" '
      $1 == "Host" { for (i = 2; i <= NF; i++) if ($i == host) found = 1 }
      END { exit !found }
    ' ~/.ssh/config 2>/dev/null; then
      continue
    fi
    # 先核 SSH 退出码，避免部分输出后断连被误判为空闲。
    if r=$(ssh -o BatchMode=yes -o ConnectTimeout=3 \
      -o ServerAliveInterval=3 -o ServerAliveCountMax=1 "$host" \
      "pgrep -f 'unix_args[.]txt nogui' >/dev/null
       probe_status=\$?
       case \$probe_status in
         0) echo 在跑 ;;
         1) echo 空闲 ;;
         *) exit \$probe_status ;;
       esac
       if [ -d minecraft/.remote/lock ]; then echo '·有锁'; fi" 2>/dev/null); then
      r=$(printf '%s' "$r" | tr '\n' ' ')
      echo "[家里测试机 $host] ${r:-状态未知（远端无输出）}；用 tools/scripts/remote.sh"
    else
      echo "[家里测试机 $host] 连不上或远端探测失败，运行与占用状态未知；用 tools/scripts/remote.sh"
    fi
  done
fi
props=$(grep -E '^(online-mode|server-ip)=' test-server/server.properties 2>/dev/null | tr '\n' ' ')
extra=$(ls test-server/kubejs/server_scripts 2>/dev/null | grep -vxF -f <(ls pack/kubejs/server_scripts 2>/dev/null))
echo "  配置：${props:-无}${extra:+ · 有 pack 之外的脚本：$(echo $extra)}"

ver=$(sed -n 's/^version *= *"\(.*\)"/\1/p' pack/pack.toml | head -1)
st=$(git status --porcelain 2>/dev/null)
wt=$(git worktree list 2>/dev/null | grep -c 'work/wt/' || true)
echo "[git] 版本 $ver · 分支 $(git branch --show-current) · 未提交 $(printf '%s' "$st" | grep -c .) · 任务工作区 $wt"

latest=$(ls dist/liandong-*.mrpack 2>/dev/null | sed -E 's#.*/liandong-([0-9.]+)(-offline)?\.mrpack#\1#' | sort -u -t. -k1,1n -k2,2n -k3,3n | tail -1)
rel=$(python3 -I -c "import json;print(json.load(open('dist/release.json'))['version'])" 2>/dev/null)
echo "[dist] 最新产物 ${latest:-无} · release.json ${rel:-无}"

list=$(find pack ops docs dist tools/scripts tools/reports ./*.md -newer STATUS.md -type f \
  -not -path 'pack/.git/*' -not -name '.DS_Store' 2>/dev/null)
n=$(printf '%s' "$list" | grep -c .)
if [ "$n" -eq 0 ]; then
  echo "[STATUS 之后的改动] 无"
else
  echo "[STATUS 之后的改动] $n 个文件，上一个模型可能没来得及更新 STATUS，先核实再继续："
  printf '%s\n' "$list" | head -10 | sed 's/^/  /'
  [ "$n" -gt 10 ] && echo "  …另有 $((n - 10)) 个"
fi

if [ "$REMOTE" = 1 ]; then
  echo "[线上]（只读）"
  ssh -o BatchMode=yes -o ConnectTimeout=8 mc-node '
    mc status 2>&1 | sed -n "1,8p"
    grep -E "^(online-mode|white-list|enforce-whitelist|motd)=" /opt/minecraft/server/server.properties | tr "\n" " "; echo
    printf "release.json 版本 "; grep -o "\"version\": *\"[^\"]*\"" /opt/minecraft/server/release.json 2>/dev/null | head -1 | sed "s/.*: *\"//; s/\"//"
  ' 2>&1 | cut -c1-150 | sed 's/^/  /'
fi
