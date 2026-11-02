#!/usr/bin/env bash
# O6a 首周数据采集 · 只读拉取
#   用法：bash tools/scripts/week1_pull.sh [快照名]
#   产物：tools/reports/stage6/week1/<快照名>/raw/…（线上镜像）
#         …/filelist.txt、sha256-remote-before.txt、sha256-remote-after.txt、SHA256SUMS.txt、meta.txt
# 边界：只在线上执行 find/ls/sha256sum/tar -c/mc status；不写、不改、不删任何线上文件。
#       tar 的文件清单由本地经 stdin 传入（-T -），线上不落临时文件。
set -euo pipefail
cd "$(dirname "$0")/../.." || exit 1

REMOTE="${REMOTE:-mc-node}"
RROOT="${RROOT:-/opt/minecraft/server}"
STAMP="${1:-$(date +%Y%m%d-%H%M)}"
DIR="tools/reports/stage6/week1/$STAMP"
RAW="$DIR/raw"
SSH_OPTS="${SSH_OPTS:--o BatchMode=yes -o ConnectTimeout=10 -o ControlPath=none}"

# 需要的数据源（相对 /opt/minecraft/server）
LIST_CMD='{ find world/stats world/playerdata world/ftbquests world/advancements logs -type f 2>/dev/null
  ls world/data/liandong_economy.*.json world/data/puffish_skills.dat world/level.dat world/level.dat_old \
     usercache.json usernamecache.json ops.json whitelist.json server.properties release.json 2>/dev/null
} | LC_ALL=C sort -u'

remote() { ssh $SSH_OPTS "$REMOTE" "$@"; }
die() { echo "✗ $*" >&2; exit 1; }

mkdir -p "$RAW"
echo "== O6a 只读拉取：$REMOTE:$RROOT → $RAW"

remote "cd $RROOT && $LIST_CMD" > "$DIR/filelist.txt"
[ -s "$DIR/filelist.txt" ] || die "线上没有可拉取的文件，检查 REMOTE/RROOT"
echo "   文件清单 $(wc -l < "$DIR/filelist.txt" | tr -d ' ') 项"

# 拉取前后各算一次线上 SHA256：两者一致即证明本次拉取没有改动线上（★3）
remote "cd $RROOT && xargs -d '\n' sha256sum" < "$DIR/filelist.txt" > "$DIR/sha256-remote-before.txt"
remote "cd $RROOT && tar --ignore-failed-read -czf - -T -" < "$DIR/filelist.txt" | tar -xzf - -C "$RAW"
remote "cd $RROOT && xargs -d '\n' sha256sum" < "$DIR/filelist.txt" > "$DIR/sha256-remote-after.txt"
cp "$DIR/sha256-remote-after.txt" "$DIR/SHA256SUMS.txt"

if diff -q "$DIR/sha256-remote-before.txt" "$DIR/sha256-remote-after.txt" > /dev/null; then
  echo "   线上文件拉取前后 SHA 一致（未改动线上）"
else
  echo "   ⚠ 拉取期间线上文件有变化（多半是服务端正在写入）："
  diff "$DIR/sha256-remote-before.txt" "$DIR/sha256-remote-after.txt" | head -20
fi

# 校验落地内容；对正在写入的文件重取一次（日志、账本、玩家存档会实时变）
verify() { ( cd "$RAW" && sha256sum -c "../SHA256SUMS.txt" 2>/dev/null ) || true; }
bad=$(verify | grep -v ': OK$' | sed 's/: FAILED.*//' | sed 's/^sha256sum: //' || true)
if [ -n "$bad" ]; then
  echo "   ↻ 重取 $(echo "$bad" | wc -l | tr -d ' ') 个写入中的文件"
  printf '%s\n' "$bad" | remote "cd $RROOT && tar --ignore-failed-read -czf - -T -" | tar -xzf - -C "$RAW"
  remote "cd $RROOT && xargs -d '\n' sha256sum" < "$DIR/filelist.txt" > "$DIR/sha256-remote-after.txt"
  cp "$DIR/sha256-remote-after.txt" "$DIR/SHA256SUMS.txt"
  bad2=$( ( cd "$RAW" && sha256sum -c "../SHA256SUMS.txt" 2>/dev/null ) | grep -v ': OK$' || true )
  [ -z "$bad2" ] && echo "   重取后校验通过" || { echo "   ⚠ 仍有文件未固定（服务端持续写入）："; echo "$bad2" | head -5; }
else
  echo "   落地校验全部通过（$(wc -l < "$DIR/SHA256SUMS.txt" | tr -d ' ') 项）"
fi

{
  echo "快照：$STAMP"
  echo "时间：$(date '+%Y-%m-%d %H:%M:%S %Z')"
  echo "远端：$REMOTE:$RROOT"
  echo "文件数：$(wc -l < "$DIR/filelist.txt" | tr -d ' ')"
  echo "体积：$(du -sh "$RAW" | cut -f1)"
  echo "--- 线上状态（只读）"
  remote 'mc status 2>/dev/null | head -12 || true'
  echo "--- release.json"
  head -c 400 "$RAW/release.json" 2>/dev/null || true
  echo
  echo "--- 日志留存"
  echo "gz 份数：$(ls "$RAW"/logs/*.gz 2>/dev/null | wc -l | tr -d ' ')"
  echo "最早：$(ls "$RAW"/logs/*.gz 2>/dev/null | head -1 | xargs -r basename)"
  echo "最新：$(ls "$RAW"/logs/*.gz 2>/dev/null | sort -V | tail -1 | xargs -r basename)"
} > "$DIR/meta.txt" 2>&1

echo "✓ 完成：$DIR"
