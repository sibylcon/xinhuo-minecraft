#!/usr/bin/env python3
"""P20最新失败档的固定局部候选，只读NBT；不搜索路径、不写世界。"""
import hashlib
import json
from pathlib import Path
from hub_terrain import chunks, section_blocks

ROOT = Path(__file__).resolve().parents[2]
WORLD = ROOT / 'test-server/xh12-growth-resume-20261114-1437'
ROUTES = {
    '原北向下降': [[-879, 82, 189]],
    '西侧三步绕行': [[-880, 83, 190], [-880, 83, 189], [-879, 82, 189]],
    '东侧三步绕行': [[-878, 83, 190], [-878, 83, 189], [-879, 82, 189]],
    '原通道南向两步（退路/掉落方向，非采铁路线）': [[-879, 83, 191], [-879, 83, 192]],
}

def main():
    # 固定30列、24层、最多4个已有区块；未保存section保留unknown，绝不补空气。
    cells, sources = {}, {}
    for cx, cz, root in chunks(WORLD / 'region', -881, 188, -877, 193):
        if str(root.get('Status')) != 'minecraft:full':
            continue
        source = WORLD / 'region' / f'r.{cx >> 5}.{cz >> 5}.mca'
        sources[str(source.relative_to(ROOT))] = hashlib.sha256(source.read_bytes()).hexdigest()
        sections = {int(s['Y']): section_blocks(s) for s in root.get('sections', [])}
        for x in range(-881, -876):
            for z in range(188, 194):
                if (x >> 4, z >> 4) != (cx, cz):
                    continue
                for y in range(80, 104):
                    get = sections.get(y >> 4)
                    if get:
                        cells[f'{x},{y},{z}'] = get((y & 15) * 256 + (z & 15) * 16 + (x & 15))
    print(json.dumps({'性质': '只读局部NBT，非可达性或物理证明', 'world': str(WORLD.relative_to(ROOT)),
        'source_sha256': sources, 'from': [-879, 83, 190], 'routes': ROUTES,
        'cells': cells, 'unknown_policy': '缺区块/section/超出局部范围一律unknown'}, ensure_ascii=False))

if __name__ == '__main__':
    main()
