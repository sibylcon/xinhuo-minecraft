#!/usr/bin/env python3
"""全服物品残留流式扫描（只读）。

用途：删/改一个物品 ID 后，找出世界里还有哪些区块的数据里出现这个 ID
（玩家数据之外，未开启的结构箱子、掉落在地上的实体、写入的书页等）。
做法：在服务器上用 nice 19 的 python 逐个 region 解压区块字节串匹配，
不落盘、不拉整个世界；只回传命中的 region 文件名，第二阶段再按需精确解析。
默认低优先、可随时中断；不写线上。

用法：
  python3 tools/scripts/world_item_search.py liandong:old_rivet
  python3 tools/scripts/world_item_search.py --json tools/reports/f21/全服残留扫描.json liandong:old_rivet
"""
import argparse
import json
import subprocess
from datetime import datetime
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
REMOTE_ROOT = '/opt/minecraft/server'
REMOTE_SCRIPT = r'''
import glob, gzip, json, os, sys, zlib
needles = [x.encode() for x in sys.argv[1:]]
dirs = []
for pattern in ('world/region', 'world/DIM-1/region', 'world/DIM1/region', 'world/dimensions/*/*/region'):
    dirs.extend(glob.glob(pattern))
result = {'dirs': dirs, 'chunks': 0, 'hits': [], 'errors': []}
for d in dirs:
    for path in sorted(glob.glob(os.path.join(d, '*.mca'))):
        try:
            data = open(path, 'rb').read()
        except Exception as exc:
            result['errors'].append([path, str(exc)])
            continue
        for i in range(1024):
            off = int.from_bytes(data[i * 4:i * 4 + 3], 'big') * 4096
            if not off or off + 5 > len(data):
                continue
            size = int.from_bytes(data[off:off + 4], 'big')
            comp = data[off + 4]
            if comp & 128:
                x, z = i % 32, i // 32
                extra = os.path.join(d, 'c.%d.%d.mcc' % (x, z))
                if not os.path.exists(extra):
                    continue
                raw = open(extra, 'rb').read()
                comp &= 127
            else:
                raw = data[off + 5:off + 5 + size - 1]
            try:
                if comp == 2:
                    raw = zlib.decompress(raw)
                elif comp == 1:
                    raw = gzip.decompress(raw)
                elif comp != 3:
                    result['errors'].append([path, 'compression %d' % comp])
                    continue
            except Exception as exc:
                result['errors'].append([path, str(exc)])
                continue
            result['chunks'] += 1
            found = [n.decode() for n in needles if n in raw]
            if found:
                result['hits'].append({'region': path, 'index': i, 'chunk': [i % 32, i // 32], 'ids': found})
print(json.dumps(result))
'''


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('ids', nargs='+')
    ap.add_argument('--json', type=Path, help='把结论写进该文件（相对仓库根）')
    args = ap.parse_args()
    command = 'cd ' + REMOTE_ROOT + ' && nice -n 19 python3 - ' + ' '.join("'" + x.replace("'", "") + "'" for x in args.ids)
    out = subprocess.run(['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', 'mc-node', command],
                         input=REMOTE_SCRIPT.encode(), capture_output=True)
    if out.returncode:
        raise SystemExit('扫描失败：' + out.stderr.decode()[-800:])
    data = json.loads(out.stdout.decode())
    report = {'证据等级': '静（线上文件只读，没落盘）', '时间': datetime.now().astimezone().isoformat(),
              '线上改动': False, '物品': args.ids, '区块目录': data['dirs'],
              '已解压区块': data['chunks'], '命中': data['hits'], '问题': data['errors'][:20]}
    if args.json:
        target = ROOT / args.json
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print('扫描 %d 个目录、%d 个区块；命中 %d 处（%d 个问题）' % (len(data['dirs']), data['chunks'], len(data['hits']), len(data['errors'])))
    for hit in data['hits'][:20]:
        print('  %s 区块%s %s' % (hit['region'], hit['chunk'], hit['ids']))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
