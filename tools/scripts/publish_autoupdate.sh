#!/bin/bash
# 把 dist/autoupdate/<版本>/ 发到服务器 /srv/liandong-pack/<版本>/，原子切换 current 软链。
# 用法：tools/scripts/publish_autoupdate.sh 1.0.5        （先跑 build_autoupdate.py）
# 只上传核对不过的文件；线上服务端已有的同款 jar 直接在服务器上复制，省 400 MB 上传。
# 注意：Mac 自带 rsync 是 openrsync，--files-from 会按空白拆文件名；补传用 tar+NUL 清单。
set -euo pipefail
V=${1:?用法: publish_autoupdate.sh <版本>}
HOST=${MC_HOST:-mc-node}
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
SRC="$ROOT/dist/autoupdate/$V"
MAN="$ROOT/dist/autoupdate/$V.sha256"
DEST="/srv/liandong-pack/$V"
[[ -d $SRC && -f $MAN ]] || { echo "缺少 $SRC 或 $V.sha256，先跑 tools/scripts/build_autoupdate.py" >&2; exit 1; }

TMP=$(mktemp -d "${TMPDIR:-/tmp}/pack-pub.XXXXXX")
trap 'rm -rf "$TMP"' EXIT
BAD="$TMP/bad"

verify() { # 服务端逐文件核 sha256，失败清单以 NUL 分隔写到 $BAD
  ssh "$HOST" "python3 - '$DEST' '$DEST.sha256'" >"$BAD" <<'PY'
import hashlib, os, sys
base, man = sys.argv[1], sys.argv[2]
bad = []
with open(man) as f:
    for line in f:
        line = line.rstrip('\n')
        if not line:
            continue
        want, rel = line.split('  ', 1)
        try:
            h = hashlib.sha256(open(os.path.join(base, rel), 'rb').read()).hexdigest()
        except OSError:
            h = None
        if h != want:
            bad.append(rel)
sys.stdout.buffer.write(b'\0'.join(x.encode() for x in bad))
PY
}

echo "== 1/4 同步包描述与内容文件（files/ 单独处理）"
rsync -a --delete --exclude '/files/' "$SRC/" "$HOST:$DEST/"

echo "== 2/4 上传校验清单；服务端先复用线上同款 jar"
rsync -a "$MAN" "$HOST:$DEST.sha256"
ssh "$HOST" "set -e
  cd '$DEST'
  mkdir -p files
  while IFS= read -r line; do
    p=\${line#*  }
    case \$p in
      files/*) n=\${p#files/}; [ -f \"/opt/minecraft/server/mods/\$n\" ] && cp -p \"/opt/minecraft/server/mods/\$n\" \"files/\$n\" || true ;;
    esac
  done < '$DEST.sha256'"

echo "== 3/4 核对全部文件，只补传缺失/不符的"
verify
if [[ -s $BAD ]]; then
  n=$(( $(tr -cd '\000' <"$BAD" | wc -c) + 1 ))
  echo "  补传 $n 个文件"
  # COPYFILE_DISABLE/--no-xattrs：别让 macOS 把 xattr 存成 ._ 文件传到托管目录。
  COPYFILE_DISABLE=1 tar -C "$SRC" -cf - --no-xattrs --no-mac-metadata --null -T "$BAD" |
    ssh "$HOST" "tar -C '$DEST' -xf -"
fi
verify
if [[ -s $BAD ]]; then
  echo "仍有文件未通过校验：" >&2
  tr '\0' '\n' <"$BAD" | head -20 >&2
  exit 1
fi

echo "== 4/4 复核、设权限、切 current、本机探活"
LOCAL_N=$(find "$SRC" -type f | wc -l | tr -d ' ')
ssh "$HOST" "set -e
  cd '$DEST'
  chmod -R u+rwX,go+rX,go-w .
  ln -sfn '$V' /srv/liandong-pack/.current.tmp
  mv -Tf /srv/liandong-pack/.current.tmp /srv/liandong-pack/current
  n=\$(find . -type f | wc -l)
  echo \"  托管文件 \$n 个（本地 $LOCAL_N 个）\"
  [ \"\$n\" = '$LOCAL_N' ] || { echo \"  托管文件数 \$n 与本地 $LOCAL_N 不一致\" >&2; exit 1; }
  curl -fsSI http://127.0.0.1:8080/pack.toml | head -1"
echo "完成：/srv/liandong-pack/current -> $V"
