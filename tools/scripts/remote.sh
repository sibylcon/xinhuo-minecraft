#!/usr/bin/env bash
# O13 家里测试机 ld-test（PVE 容器 110）：测试服在家里跑，Mac 只改源、看结果。
#   tools/scripts/remote.sh scenario <卡> [scenario.py 原参数]   推源→远端跑→报告拉回本机
#   tools/scripts/remote.sh attach     重新跟上正在跑的场景（之前 Ctrl-C 只断开跟随，远端照跑）
#   tools/scripts/remote.sh status     远端在不在跑、上次结果、内存磁盘
#   tools/scripts/remote.sh sync       只推不跑
#   tools/scripts/remote.sh shell      等于 ssh ld-test
# 两台测试机 ld-test（PVE 容器）、ld-win（Windows WSL）：scenario/sync 自动用第一台空闲的，都忙就退出；LD_TEST_HOST 可强制指定。
# 本机 test-server/ 是原件，远端是镜像（每次带删除同步）；ops/ 只推 --dim/--datapack 点名的那一个目录。
# 远端用 setsid+nohup 跑 scenario.py：Mac 断网、合盖、Ctrl-C 都不影响它走完还原。
set -euo pipefail
HOSTS=(ld-test ld-win)   # 两台测试机，谁空闲用谁（ld-test 优先）；LD_TEST_HOST=主机名 可强制指定
HOST=${LD_TEST_HOST:-}
RDIR=minecraft
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
cd "$ROOT"
ssh_() { ssh -o ConnectTimeout=8 "$HOST" "$@"; }
host_state() {  # 输出 idle / busy / down
  local r
  r=$(ssh -o ConnectTimeout=5 -o BatchMode=yes "$1" "cd minecraft 2>/dev/null || { echo idle; exit 0; }
    if pgrep -f 'unix_args[.]txt nogui' >/dev/null || [ -d .remote/lock ]; then echo busy; else echo idle; fi" 2>/dev/null) || r=down
  echo "${r:-down}"
}
pick_idle() {  # 没指定主机时挑第一台空闲的
  [ -n "$HOST" ] && return 0
  local h st line=''
  for h in "${HOSTS[@]}"; do
    st=$(host_state "$h"); line="$line $h=$st"
    if [ "$st" = idle ]; then HOST=$h; echo "测试机：${HOST}（空闲）" >&2; return 0; fi
  done
  echo "两台测试机都不能用：$line" >&2; exit 3
}
pick_running() {  # attach：找有锁的那台
  [ -n "$HOST" ] && return 0
  local h
  for h in "${HOSTS[@]}"; do
    if ssh -o ConnectTimeout=5 -o BatchMode=yes "$h" "test -d minecraft/.remote/lock" 2>/dev/null; then HOST=$h; return 0; fi
  done
  HOST=${HOSTS[0]}
}
RS=(rsync -a --no-specials --no-devices -e "ssh -o ConnectTimeout=8")

lock_or_die() {
  # 测试服同时只许一个窗口：原子建锁目录；锁里 pid 已死视为残锁，清掉再建。
  ssh_ "mkdir -p $RDIR/.remote && cd $RDIR
    if pgrep -f 'unix_args[.]txt nogui' >/dev/null; then echo '远端测试服正在跑，不动它'; exit 3; fi
    if ! mkdir .remote/lock 2>/dev/null; then
      p=\$(cat .remote/lock/pid 2>/dev/null || true)
      if [ -n \"\$p\" ] && kill -0 \"\$p\" 2>/dev/null; then echo \"远端已有场景在跑（pid \${p}）\"; exit 3; fi
      if [ -z \"\$p\" ] && [ -n \"\$(find .remote/lock -maxdepth 0 -mmin -30)\" ]; then echo '别的窗口正在同步（锁 30 分钟内）'; exit 3; fi
      rm -rf .remote/lock; mkdir .remote/lock
    fi"
}
unlock() { ssh_ "rm -rf $RDIR/.remote/lock" || true; }

push() {
  ssh_ "mkdir -p $RDIR/tools $RDIR/tools/reports/scenario"
  "${RS[@]}" --delete --exclude '__pycache__/' pack/ "$HOST:$RDIR/pack/"
  for d in scripts scenarios balance; do
    "${RS[@]}" --delete --exclude '__pycache__/' "tools/$d/" "$HOST:$RDIR/tools/$d/"
  done
  "${RS[@]}" --delete --exclude '/logs/' --exclude '/crash-reports/' --exclude '/scenario-tmp/' \
    --exclude '/.server_pid' --exclude '/console.fifo' test-server/ "$HOST:$RDIR/test-server/"
}

relpath() {  # 参数里的本机路径一律转成仓库内相对路径，远端布局相同
  python3 -c 'import os,sys; p=os.path.realpath(sys.argv[1]); r=os.path.realpath(sys.argv[2]); print(os.path.relpath(p, r))' "$1" "$ROOT"
}

follow() {  # 跟远端输出直到结束；Ctrl-C 只断开跟随
  local pid
  pid=$(ssh_ "cat $RDIR/.remote/run.pid 2>/dev/null" || true)
  [ -n "$pid" ] || { echo '远端没有记录的场景'; return 0; }
  trap 'echo; echo "已断开跟随，远端照跑；之后 tools/scripts/remote.sh attach 跟上并拉回报告"; exit 130' INT
  ssh_ "tail -n +1 -F --pid=$pid $RDIR/.remote/run.out 2>/dev/null" || true
  trap - INT
  pull
  local rc
  rc=$(ssh_ "cat $RDIR/.remote/run.rc 2>/dev/null" || echo '?')
  echo "（远端 ${HOST} 运行，退出码 ${rc}；报告已拉回本机 tools/reports/）"
  [ "$rc" = 0 ]
}

pull() {
  # allow.txt 是本地维护的静检输入，远端旧快照不能覆盖它。
  "${RS[@]}" --exclude '/registry/allow.txt' "$HOST:$RDIR/tools/reports/" tools/reports/
  # 场景用 JsonIO 写的产物（如 spawndump.json）在测试服 kubejs/exported/，和本机直跑一样落回本机测试服
  "${RS[@]}" "$HOST:$RDIR/test-server/kubejs/exported/" test-server/kubejs/exported/ 2>/dev/null || true
  local w d
  w=$(ssh_ "cat $RDIR/.remote/keep_world 2>/dev/null" || true)
  if [ -n "$w" ] && ssh_ "test -d $RDIR/test-server/$w" && [ ! -e "test-server/$w" ]; then
    "${RS[@]}" "$HOST:$RDIR/test-server/$w/" "test-server/$w/"
  fi
  d=$(ssh_ "cat $RDIR/.remote/keep_dim 2>/dev/null" || true)
  if [ -n "$d" ] && ssh_ "test -d $RDIR/$d"; then
    mkdir -p "$d" && "${RS[@]}" --delete "$HOST:$RDIR/$d/" "$d/"
  fi
}

cmd=${1:-status}; shift || true
case "$cmd" in
  shell) exec ssh "${HOST:-${HOSTS[0]}}" "$@" ;;
  sync) pick_idle; lock_or_die; trap unlock EXIT; push; echo "已同步到 $HOST" ;;
  status)
    for HOST in ${LD_TEST_HOST:-${HOSTS[@]}}; do echo "== $HOST =="; ssh_ "cd $RDIR 2>/dev/null || { echo '远端还没同步过'; exit 0; }
      if pgrep -f 'unix_args[.]txt nogui' >/dev/null; then echo '测试服：在跑'; else echo '测试服：空闲'; fi
      [ -d .remote/lock ] && echo \"锁：有（pid \$(cat .remote/lock/pid 2>/dev/null || echo 同步中)）\"
      [ -f .remote/run.cmd ] && echo \"上次：\$(cat .remote/run.cmd)，退出码 \$(cat .remote/run.rc 2>/dev/null || echo 未结束)\"
      free -h | sed -n 2p; df -h ~ | tail -1" || echo '连不上'; done ;;
  attach) pick_running; follow ;;
  scenario)
    [ $# -ge 1 ] || { echo '用法：remote.sh scenario <卡> [参数]'; exit 2; }
    case "$HOST" in
      ''|ld-test|ld-win) ;;
      *) echo '场景只允许 ld-test 或 ld-win' >&2; exit 2 ;;
    esac
    args=() keep_world='' keep_dim='' extra=()
    preflight_only=false
    while [ $# -gt 0 ]; do
      case "$1" in
        --dim|--datapack) p=$(relpath "$2"); extra+=("$p"); args+=("$1" "$p"); shift 2 ;;
        --keep-dim) keep_dim=$(relpath "$2"); args+=("$1" "$keep_dim"); shift 2 ;;
        --keep-world) keep_world=$2; args+=("$1" "$2"); shift 2 ;;
        --preflight) preflight_only=true; shift ;;
        *) args+=("$1"); shift ;;
      esac
    done
    python3 tools/scripts/scenario.py "${args[@]}" --preflight
    if "$preflight_only"; then exit 0; fi
    pick_idle
    lock_or_die
    trap unlock EXIT
    push
    for p in "${extra[@]+"${extra[@]}"}"; do
      ssh_ "mkdir -p $RDIR/$(dirname "$p")"
      "${RS[@]}" --delete "$p/" "$HOST:$RDIR/$p/"
    done
    # 参数在远端用位置参数传给内层 bash，避免把中英文判据重复插进单引号脚本。
    q=$(printf ' %q' "${args[@]}")
    ssh_ "cd $RDIR && printf '%s' $(printf %q "$keep_world") > .remote/keep_world && printf '%s' $(printf %q "$keep_dim") > .remote/keep_dim
      { printf '%s ' scenario.py$q; printf '\n'; } > .remote/run.cmd
      rm -f .remote/run.rc .remote/run.pid
      setsid nohup bash -c 'echo \$\$ > .remote/lock/pid; echo \$\$ > .remote/run.pid
        python3 -u tools/scripts/scenario.py \"\$@\"; echo \$? > .remote/run.rc; rm -rf .remote/lock' scenario$q \
        > .remote/run.out 2>&1 < /dev/null &
      for i in 1 2 3 4 5 6 7 8 9 10; do [ -s .remote/run.pid ] && [ -f .remote/lock/pid ] && break; sleep 0.3; done"
    trap - EXIT   # 锁归远端进程，结束时它自己删
    follow ;;
  *) echo "未知子命令 ${cmd}（scenario/attach/status/sync/shell）"; exit 2 ;;
esac
