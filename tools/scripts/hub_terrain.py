#!/usr/bin/env python3
"""读世界区块文件（.mca），给主城选址与贴地建造提供逐列地形；只读，不改世界。

每列记：ground＝最高的天然地面方块 y（跳过树、草花、雪层），top＝该方块名，
water＝地面之上的水深（0 为陆地），tree＝地面之上有原木/树叶。
"""
import math
from pathlib import Path
import struct
import zlib

from hub_city import NBT, value

MIN_Y = -64
SOFT = ('leaves', '_log', '_wood', 'mushroom_block', 'vine', 'short_grass', 'tall_grass', 'fern',
        'flower', 'tulip', 'poppy', 'dandelion', 'orchid', 'allium', 'bluet', 'daisy', 'cornflower',
        'lily', 'rose', 'bush', 'sapling', 'snow', 'moss_carpet', 'dead_bush', 'sugar_cane',
        'pumpkin', 'melon', 'cocoa', 'kelp', 'seagrass', 'pink_petals', 'leaf_litter', 'firefly')
AIRS = ('minecraft:air', 'minecraft:cave_air', 'minecraft:void_air')


def soft(name):
    return name in AIRS or any(k in name for k in SOFT)


def chunks(region_dir, x0, z0, x1, z1):
    """按区块产出 (cx, cz, 根标签)；只读覆盖范围内的区块。"""
    want = {(cx, cz) for cx in range(x0 >> 4, (x1 >> 4) + 1) for cz in range(z0 >> 4, (z1 >> 4) + 1)}
    for rx, rz in sorted({(cx >> 5, cz >> 5) for cx, cz in want}):
        path = Path(region_dir) / f'r.{rx}.{rz}.mca'
        if not path.exists():
            continue
        data = path.read_bytes()
        for i in range(1024):
            cx, cz = rx * 32 + i % 32, rz * 32 + i // 32
            if (cx, cz) not in want:
                continue
            loc = struct.unpack('>I', data[i*4:i*4+4])[0]
            if not loc:
                continue
            off = (loc >> 8) * 4096
            length, kind = struct.unpack('>IB', data[off:off+5])
            if kind != 2:
                raise ValueError(f'{path.name} 区块 {cx},{cz} 不是 zlib 压缩（{kind}）')
            raw = zlib.decompress(data[off+5:off+4+length])
            reader = NBT(raw)
            reader.number('b')
            reader.string()
            yield cx, cz, value(reader.read(10))


def section_blocks(section):
    states = section.get('block_states') or {}
    palette = [p['Name'] for p in states.get('palette', [])]
    if not palette:
        return None
    if len(palette) == 1:
        return lambda i: palette[0]
    bits = max(4, math.ceil(math.log2(len(palette))))
    per, mask = 64 // bits, (1 << bits) - 1
    longs = states['data']
    def get(i):
        return palette[((longs[i // per] & 0xFFFFFFFFFFFFFFFF) >> ((i % per) * bits)) & mask]
    return get


def survey(world, x0, z0, x1, z1):
    cols = {}
    for cx, cz, root in chunks(Path(world) / 'region', x0, z0, x1, z1):
        if not str(root.get('Status', '')).endswith('full'):
            continue
        secs = {}
        for s in root.get('sections', []):
            get = section_blocks(s)
            if get:
                secs[s['Y']] = get
        for lx in range(16):
            for lz in range(16):
                x, z = cx*16 + lx, cz*16 + lz
                if not (x0 <= x <= x1 and z0 <= z <= z1):
                    continue
                water = 0
                tree = False
                for sy in sorted(secs, reverse=True):
                    get = secs[sy]
                    hit = None
                    for ly in range(15, -1, -1):
                        name = get(ly*256 + lz*16 + lx)
                        if name == 'minecraft:water' or 'kelp' in name or 'seagrass' in name:
                            water += 1
                        elif soft(name):
                            tree = tree or 'leaves' in name or '_log' in name
                        else:
                            hit = (sy*16 + ly, name)
                            break
                    if hit:
                        cols[(x, z)] = dict(ground=hit[0], top=hit[1], water=water, tree=tree)
                        break
    return cols
