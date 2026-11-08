#!/usr/bin/env python3
"""主城站位离线核对（11-08 Claude，H8b 需总监时写）。

读 ops/hub/lihuajing3/dimension-1.21.1 的区块，按 h2 的严标准判「站得住」：
脚下实心（不是水/树叶/花草/台阶类杂件）、脚位与头位都是纯空气。
  python3 tools/scripts/hub_stand.py          只核 islands.json 和 liandong_hub.json 的 npcs
  python3 tools/scripts/hub_stand.py --fix    对到达点/摆渡位/师傅位不合格的岛，就近另选一组（A、A+x2、A+z2 都合格，头顶≥4格空）写回 islands.json
"""
import io, json, math, struct, sys, zlib
from pathlib import Path
import nbtlib

ROOT = Path(__file__).resolve().parents[2]
REG = ROOT / 'ops/hub/lihuajing3/dimension-1.21.1/region'
ISL = ROOT / 'tools/reports/hub2/islands.json'
HUB = ROOT / 'pack/kubejs/config/liandong_hub.json'
NPC_ISLE = {'东南岛': '渔夫', '西南岛': '农夫', '北远岛': '牧人', '东北远岛': '矿工', '东远岛': '匠师', '东北岛': '术士'}
AIR = {'minecraft:air', 'minecraft:cave_air'}
BAD = ('water', 'lava', 'leaves', 'flower', 'grass', 'fern', 'dandelion', 'poppy', 'torch', 'sapling', 'vine', 'carpet',
       'button', 'sign', 'rail', 'lever', 'pressure_plate', 'banner', 'tulip', 'orchid', 'allium', 'bluet', 'daisy',
       'cornflower', 'lily_pad', 'bush', 'seagrass', 'kelp', 'coral', 'propagule', 'glow_lichen', 'petals', 'candle',
       'snow', 'trapdoor', 'door', 'fence', 'wall', 'pane', 'bars', 'chain', 'lantern', 'ladder', 'scaffold')
_cache = {}


def _chunk(cx, cz):
    if (cx, cz) in _cache:
        return _cache[cx, cz]
    secs = None
    f = REG / f'r.{cx >> 5}.{cz >> 5}.mca'
    if f.exists():
        with f.open('rb') as fh:
            fh.seek(4 * ((cx & 31) + (cz & 31) * 32))
            off = struct.unpack('>I', fh.read(4))[0]
            if off:
                fh.seek((off >> 8) * 4096)
                ln = struct.unpack('>I', fh.read(4))[0]
                fh.read(1)
                nbt = nbtlib.File.parse(io.BytesIO(zlib.decompress(fh.read(ln - 1))))
                secs = {}
                for s in nbt.get('sections', []):
                    bs = s.get('block_states')
                    if bs:
                        d = bs.get('data')
                        secs[int(s['Y'])] = ([str(p['Name']) for p in bs['palette']], [int(x) for x in d] if d is not None else None)
    _cache[cx, cz] = secs
    return secs


def block(x, y, z):
    s = _chunk(x >> 4, z >> 4)
    if not s:
        return 'void'
    sec = s.get(y >> 4)
    if not sec:
        return 'minecraft:air'
    pal, d = sec
    if d is None:
        return pal[0]
    bits = max(4, math.ceil(math.log2(len(pal))))
    per = 64 // bits
    i = ((y & 15) * 16 + (z & 15)) * 16 + (x & 15)
    return pal[((d[i // per] % (1 << 64)) >> ((i % per) * bits)) & ((1 << bits) - 1)]


def solid(b):
    return b != 'void' and b not in AIR and (b.endswith('grass_block') or not any(t in b for t in BAD))


def ok(x, y, z):
    return solid(block(x, y - 1, z)) and block(x, y, z) in AIR and block(x, y + 1, z) in AIR


def sky(x, y, z):
    for yy in range(y + 2, y + 20):
        if block(x, yy, z) not in AIR:
            return yy - y
    return 99


def col(p):
    return '/'.join(block(p[0], p[1] + d, p[2]).replace('minecraft:', '') for d in (-1, 0, 1))


def pick(a, need_npc):
    ax, ay, az = a
    best = None
    for dx in range(-28, 29):
        for dz in range(-28, 29):
            for dy in range(-6, 12):
                x, y, z = ax + dx, ay + dy, az + dz
                pts = [(x, y, z), (x + 2, y, z)] + ([(x, y, z + 2)] if need_npc else [])
                if all(ok(*p) for p in pts) and min(sky(*p) for p in pts) >= 4:
                    d = math.hypot(dx, dz) + abs(dy)
                    if best is None or d < best[0]:
                        best = (d, [x, y, z])
    return best


def main():
    fix = '--fix' in sys.argv
    isl = json.load(ISL.open())
    bad = 0
    for i in isl:
        a, pad = i['arrive'], i['pad']
        npc = [a[0], a[1], a[2] + 2] if i['name'][:4] in NPC_ISLE or i['name'] in NPC_ISLE else None
        pts = [a, pad] + ([npc] if npc else [])
        good = all(ok(*p) for p in pts)
        print(('✓' if good else '✗'), i['name'], 'arrive', a, col(a), 'pad', pad, col(pad), *(['npc', npc, col(npc)] if npc else []))
        if good:
            continue
        bad += 1
        if fix:
            b = pick(a, bool(npc))
            if not b:
                print('   9 格内找不到，手选'); continue
            n = b[1]
            i['arrive_old'] = a
            i['arrive'], i['pad'] = n, [n[0] + 2, n[1], n[2]]
            print('   → 改为 arrive', n, '离原点 %.1f' % b[0])
    hub = json.load(HUB.open())
    for n in hub.get('npcs', []):
        if n.get('page'):
            p = (n['x'], n['y'], n['z'])
            g = ok(*p)
            bad += 0 if g else 1
            print(('✓' if g else '✗'), 'NPC', n['name'], list(p), col(p))
    if fix:
        ISL.write_text(json.dumps(isl, ensure_ascii=False) + '\n')
        print('已写回', ISL.relative_to(ROOT))
    print('不合格', bad)


if __name__ == '__main__':
    main()
