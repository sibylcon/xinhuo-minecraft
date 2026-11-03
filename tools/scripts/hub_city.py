#!/usr/bin/env python3
"""方案 B 主城数据包生成器；仅用标准库，存档原样复制，不启动游戏。

放置清单固定从 --src 的上一级目录读取。NBT 编解码保留标签类型，
但正式输出始终复制原始 gzip 文件，让 Minecraft 按各自 DataVersion 升级。
"""
import argparse
from collections import Counter, deque
from dataclasses import dataclass
import gzip
import io
import json
import math
import random
from pathlib import Path
import re
import shutil
import struct
import zlib

LIMIT = 32768
# 11-03 用户第五次：「只是搭建了一个平面，太割裂了，做成像自然生成的那样，融合进生存世界」。
# 改学原版村庄：不铺整城平台，按实测地形给每栋楼挑平缓处，只在占地内做地基，
# 外圈按 1:1 坡度削高填低接回原地；楼之间保留原地形和树，路顺着地势绕、贴地铺，过水搭桥。
# 主城范围＝各场地外 RANGE 格、路两侧 ROAD_RANGE 格；范围内铺隐形光源防刷怪（怪物只在方块光 0 处生成）。
PLAZA_RING, FADE, GAP, SLOPE = 5, 6, 10, 16
RANGE, ROAD_RANGE, LIGHT_STEP = 12, 6, 6
FARM_SIZE = (21, 26)
LIGHT = 'minecraft:light[level=15]'
EMIT = {'lantern': 15, 'torch': 14, 'wall_torch': 14, 'glowstone': 15, 'sea_lantern': 15,
        'shroomlight': 15, 'jack_o_lantern': 15, 'end_rod': 14, 'lava': 15, 'beacon': 15,
        'soul_lantern': 10, 'soul_torch': 10, 'soul_wall_torch': 10, 'ochre_froglight': 15,
        'verdant_froglight': 15, 'pearlescent_froglight': 15}
NO_SPAWN = ('glass', 'pane', 'leaves', 'fence', '_wall', 'bars', 'torch', 'lantern', 'button',
            'pressure_plate', 'sign', 'banner', 'rail', 'bed', 'chain', 'ladder', 'door')
FLOWERS = ('poppy', 'dandelion', 'cornflower', 'allium', 'oxeye_daisy', 'azure_bluet', 'red_tulip')
AWNINGS = ('red', 'yellow', 'blue', 'lime', 'orange', 'purple')
AIR = {'minecraft:air', 'minecraft:cave_air', 'minecraft:void_air',
       'minecraft:structure_void'}


@dataclass
class Tag:
    kind: int
    value: object


class NBT:
    """大端 NBT，支持全部 12 种载荷，包括带类型的空列表。"""
    formats = {1: 'b', 2: 'h', 3: 'i', 4: 'q', 5: 'f', 6: 'd'}

    def __init__(self, data=b''):
        self.stream = io.BytesIO(data)

    def take(self, n):
        if n < 0:
            raise ValueError('NBT 长度为负')
        data = self.stream.read(n)
        if len(data) != n:
            raise ValueError('NBT 意外结束')
        return data

    def number(self, fmt):
        return struct.unpack('>' + fmt, self.take(struct.calcsize('>' + fmt)))[0]

    def put(self, fmt, value):
        self.stream.write(struct.pack('>' + fmt, value))

    def string(self):
        # Java modified UTF-8：接受 NUL 与以代理项编码的补充字符。
        text = self.take(self.number('H')).replace(b'\xc0\x80', b'\0').decode('utf-8', 'surrogatepass')
        return text.encode('utf-16-be', 'surrogatepass').decode('utf-16-be', 'surrogatepass')

    def put_string(self, value):
        utf16 = value.encode('utf-16-be', 'surrogatepass')
        units = ''.join(chr(n[0]) for n in struct.iter_unpack('>H', utf16))
        data = units.encode('utf-8', 'surrogatepass').replace(b'\0', b'\xc0\x80')
        self.put('H', len(data))
        self.stream.write(data)

    def read(self, kind):
        if kind in self.formats:
            value = self.number(self.formats[kind])
        elif kind == 7:
            value = self.take(self.number('i'))
        elif kind == 8:
            value = self.string()
        elif kind == 9:
            subtype, count = self.number('B'), self.number('i')
            if count < 0 or (subtype == 0 and count):
                raise ValueError('NBT 列表头无效')
            value = (subtype, [self.read(subtype) for _ in range(count)])
        elif kind == 10:
            value = {}
            while True:
                subtype = self.number('B')
                if not subtype:
                    break
                name = self.string()
                value[name] = self.read(subtype)
        elif kind in (11, 12):
            count = self.number('i')
            if count < 0:
                raise ValueError('NBT 数组长度为负')
            value = [self.number('i' if kind == 11 else 'q') for _ in range(count)]
        else:
            raise ValueError(f'不支持的 NBT 标签 {kind}')
        return Tag(kind, value)

    def write(self, tag):
        kind, value = tag.kind, tag.value
        if kind in self.formats:
            self.put(self.formats[kind], value)
        elif kind == 7:
            self.put('i', len(value))
            self.stream.write(value)
        elif kind == 8:
            self.put_string(value)
        elif kind == 9:
            subtype, items = value
            self.put('B', subtype)
            self.put('i', len(items))
            for item in items:
                if item.kind != subtype:
                    raise ValueError('NBT 列表类型不一致')
                self.write(item)
        elif kind == 10:
            for name, item in value.items():
                self.put('B', item.kind)
                self.put_string(name)
                self.write(item)
            self.put('B', 0)
        elif kind in (11, 12):
            self.put('i', len(value))
            for item in value:
                self.put('i' if kind == 11 else 'q', item)
        else:
            raise ValueError(f'不支持的 NBT 标签 {kind}')


def read_nbt(path):
    nbt = NBT(gzip.decompress(Path(path).read_bytes()))
    if nbt.number('B') != 10:
        raise ValueError('结构 NBT 根标签必须是 compound')
    name = nbt.string()
    root = nbt.read(10)
    if nbt.stream.read(1):
        raise ValueError('NBT 根标签后有多余数据')
    return name, root


def write_nbt(path, name, root):
    nbt = NBT()
    nbt.put('B', root.kind)
    nbt.put_string(name)
    nbt.write(root)
    Path(path).write_bytes(gzip.compress(nbt.stream.getvalue(), mtime=0))


def value(tag):
    if tag.kind == 10:
        return {k: value(v) for k, v in tag.value.items()}
    if tag.kind == 9:
        return [value(v) for v in tag.value[1]]
    return tag.value


def placements(path):
    rows = []
    pattern = r'^\|\s*([^|]+)\|\s*`([^`]+\.nbt)`\s*\|\s*(\d+)×(\d+)\s*\|'
    for line in path.read_text().splitlines():
        match = re.match(pattern, line)
        if match:
            title, filename, width, depth = match.groups()
            if Path(filename).name != filename:
                raise ValueError('存档文件名不能含目录')
            name = Path(filename).stem.lower().replace('-', '_')
            if not re.fullmatch(r'[a-z0-9_]+', name):
                raise ValueError(f'无效结构名 {name}')
            rows.append(dict(title=title.strip(), file=filename, name=name,
                             width=int(width), depth=int(depth)))
    if len(rows) != 6 or len({r['name'] for r in rows}) != 6:
        raise ValueError('放置清单必须恰好有六个不同存档')
    return rows


def load_building(src, row):
    _, tagged = read_nbt(src / row['file'])
    data = value(tagged)
    size = data['size']
    if (size[0], size[2]) != (row['width'], row['depth']):
        raise ValueError(f"{row['file']} 占地与清单不符：{size}")
    palette = data.get('palette')
    if palette is None:
        raise ValueError(f"{row['file']} 没有单一 palette，需先明确变体")
    blocks = {}
    for item in data['blocks']:
        pos = tuple(item['pos'])
        if len(pos) != 3 or any(p < 0 or p >= s for p, s in zip(pos, size)):
            raise ValueError(f"{row['file']} 方块坐标越界：{pos}")
        blocks[pos] = palette[item['state']]['Name']
    layers = Counter(y for (x, y, z), block in blocks.items() if y < 6 and block not in AIR)
    if not layers:
        raise ValueError(f"{row['file']} 底部六层没有地面")
    # 同覆盖数取较低层；每个位置在上面的字典内只记一次。
    floor = max(layers, key=lambda y: (layers[y], -y))
    return dict(row, data=data, blocks=blocks, floor=floor)


def arena_interior(building):
    """地面层上一层中心空格的封闭连通域（地面层本身是场地地板）；若通往建筑外，不猜测边界。"""
    cx, cz = building['width'] // 2, building['depth'] // 2
    w, d, y = building['width'], building['depth'], building['floor'] + 1
    blocks = building['blocks']
    def empty(x, z):
        return blocks.get((x, y, z), 'minecraft:air') in AIR
    if not (0 <= cx < w and 0 <= cz < d) or not empty(cx, cz):
        return set()
    seen, queue = {(cx, cz)}, deque([(cx, cz)])
    while queue:
        x, z = queue.popleft()
        if x in (0, w-1) or z in (0, d-1):
            return set()
        for p in ((x-1, z), (x+1, z), (x, z-1), (x, z+1)):
            if p not in seen and empty(*p):
                seen.add(p)
                queue.append(p)
    return {(x + building['x'], z + building['z']) for x, z in seen}


def interior_lights(building):
    """按模板体素保守估算室内方块光：只让光穿过空气，见到亮度 0 的可站立点就在其头顶补一个光源。"""
    size, blocks = building['data']['size'], building['blocks']
    def air(p):
        return all(0 <= a < b for a, b in zip(p, size)) and blocks.get(p, 'minecraft:air') in AIR
    level = {}
    def spread(start, power):
        queue = deque([(start, power)])
        while queue:
            pos, lv = queue.popleft()
            if level.get(pos, 0) >= lv:
                continue
            level[pos] = lv
            if lv > 1:
                x, y, z = pos
                for q in ((x+1, y, z), (x-1, y, z), (x, y+1, z), (x, y-1, z), (x, y, z+1), (x, y, z-1)):
                    if air(q) and level.get(q, 0) < lv-1:
                        queue.append((q, lv-1))
    for (x, y, z), block in sorted(blocks.items()):
        power = EMIT.get(block.split(':')[-1])
        if power:
            level[(x, y, z)] = 0
            spread((x, y, z), power)
    # 模板不一定逐格记录空气，从每个实心方块往上找两格空气。
    spots = sorted((x, y+1, z) for (x, y, z), block in blocks.items()
                   if block not in AIR and not any(k in block for k in NO_SPAWN)
                   and air((x, y+1, z)) and air((x, y+2, z)))
    lights = []
    for x, y, z in spots:
        if level.get((x, y, z), 0) == 0:
            lights.append((x, y+1, z))
            spread((x, y+1, z), 15)
    return lights


class Site:
    """实测地形（numpy 数组，下标 [z-z0, x-x0]）及其改造后的地表高度。"""
    def __init__(self, cols, box):
        import numpy as np
        self.np = np
        self.x0, self.z0, self.x1, self.z1 = box
        shape = (self.z1-self.z0+1, self.x1-self.x0+1)
        self.ground = np.full(shape, -64, dtype=np.int32)
        self.water = np.zeros(shape, dtype=np.int32)
        self.tree = np.zeros(shape, dtype=bool)
        self.top = {}
        for (x, z), c in cols.items():
            i, j = z-self.z0, x-self.x0
            self.ground[i, j], self.water[i, j], self.tree[i, j] = c['ground'], c['water'], c['tree']
            self.top[(x, z)] = c['top']
        if (self.ground == -64).any():
            raise ValueError('候选区有未生成的列')
        self.occ = np.zeros(shape, dtype=bool)
        # 已平整的占地：后做的场地外圈坡不得再削填进来。
        self.locked = np.zeros(shape, dtype=bool)

    def h(self, x, z):
        return int(self.ground[z-self.z0, x-self.x0])

    def w(self, x, z):
        return int(self.water[z-self.z0, x-self.x0])

    def rect(self, arr, x0, z0, x1, z1):
        return arr[z0-self.z0:z1-self.z0+1, x0-self.x0:x1-self.x0+1]

    def inside(self, x0, z0, x1, z1):
        return self.x0 <= x0 and self.z0 <= z0 and x1 <= self.x1 and z1 <= self.z1


def ring(x, z, box):
    """点到矩形的欧氏距离（向上取整），矩形内为 0。"""
    dx, dz = max(0, box[0]-x, x-box[2]), max(0, box[1]-z, z-box[3])
    return math.ceil(math.hypot(dx, dz))


def best_site(site, w, d, fade, center=None, rmin=0, rmax=1e9, step=3, k=1, pull=0.4):
    """在候选区里找土方最少的平缓处：占地及外缘的高差和、水面、树都计成本，离中心远加罚。
    k>1 时返回互相隔开 40 格以上的前 k 个候选。"""
    np = site.np
    best = None
    found = []
    m = fade + 2
    for z in range(site.z0+m, site.z1-d-m, step):
        for x in range(site.x0+m, site.x1-w-m, step):
            cx, cz = x + w/2, z + d/2
            dist = math.hypot(cx-center[0], cz-center[1]) if center else 0
            if not rmin <= dist <= rmax:
                continue
            if site.rect(site.occ, x-fade, z-fade, x+w-1+fade, z+d-1+fade).any():
                continue
            g = site.rect(site.ground, x-2, z-2, x+w+1, z+d+1)
            base = int(np.median(g[::2, ::2]))
            cost = (np.abs(g - base).sum() + 200*(site.rect(site.water, x-2, z-2, x+w+1, z+d+1) > 0).sum()
                    + 0.5*site.rect(site.tree, x, z, x+w-1, z+d-1).sum() + pull*dist*(w+d))
            found.append((float(cost), x, z, base+1))
            if best is None or cost < best[0]:
                best = (float(cost), x, z, base+1)
    if best is None:
        raise ValueError(f'候选区放不下 {w}×{d} 的场地')
    if k == 1:
        return best
    picks = []
    for c in sorted(found):
        if all(math.hypot(c[1]-p[1], c[2]-p[2]) >= 40 for p in picks):
            picks.append(c)
            if len(picks) == k:
                break
    return picks


def a_star(site, start, goals, goal_box):
    """路网寻路：每步高差最多 1（可走上去），陡坡、水面（要搭桥）、树都加代价，建筑占地不可走。"""
    import heapq
    np = site.np
    blocked = site.occ
    def est(x, z):
        return ring(x, z, goal_box)
    openq = [(est(*start), 0, start)]
    came, cost = {start: None}, {start: 0}
    while openq:
        _, c, cur = heapq.heappop(openq)
        if cur in goals:
            path = []
            while cur:
                path.append(cur)
                cur = came[cur]
            return path[::-1]
        if c > cost[cur]:
            continue
        x, z = cur
        hx = site.h(x, z) + site.w(x, z)
        for dx, dz in ((1, 0), (-1, 0), (0, 1), (0, -1), (1, 1), (1, -1), (-1, 1), (-1, -1)):
            nx, nz = x+dx, z+dz
            if not (site.x0+2 <= nx <= site.x1-2 and site.z0+2 <= nz <= site.z1-2):
                continue
            nxt = (nx, nz)
            if blocked[nz-site.z0, nx-site.x0] and nxt not in goals:
                continue
            dh = abs(site.h(nx, nz) + site.w(nx, nz) - hx)
            # 高差超过 1 要挖填成坡，代价按要动的土方加重。
            step = (1.4 if dx and dz else 1) * (1 + 3*dh + 12*max(0, dh-1) + (5 if site.w(nx, nz) else 0)
                                                 + (1.5 if site.tree[nz-site.z0, nx-site.x0] else 0))
            nc = c + step
            if nc < cost.get(nxt, 1e18):
                cost[nxt], came[nxt] = nc, cur
                heapq.heappush(openq, (nc + est(nx, nz), nc, nxt))
    raise ValueError(f'从 {start} 找不到通往广场的路')


def coords(pos):
    return ' '.join(str(n) for n in pos)


class City:
    def __init__(self, preview=False):
        self.commands = []
        self.max_fill = 0
        self.lights = 0
        self.columns = {} if preview else None

    def paint(self, x, y, z, block):
        if self.columns is not None:
            column = self.columns.setdefault((x, z), {})
            if block in AIR:
                column.pop(y, None)
            else:
                column[y] = block

    def fill(self, lo, hi, block):
        volume = (hi[0]-lo[0]+1) * (hi[1]-lo[1]+1) * (hi[2]-lo[2]+1)
        if volume <= 0 or any(a > b for a, b in zip(lo, hi)):
            raise ValueError('fill 坐标无效')
        if volume > LIMIT:
            axis = max(range(3), key=lambda i: hi[i] - lo[i])
            middle = (lo[axis] + hi[axis]) // 2
            left, right = list(hi), list(lo)
            left[axis], right[axis] = middle, middle+1
            self.fill(lo, tuple(left), block)
            self.fill(tuple(right), hi, block)
            return
        self.max_fill = max(self.max_fill, volume)
        self.commands.append(f'fill {coords(lo)} {coords(hi)} {block}')
        if self.columns is not None and ' replace ' not in block:
            name = block.split('[')[0]
            for x in range(lo[0], hi[0]+1):
                for z in range(lo[2], hi[2]+1):
                    for y in range(lo[1], hi[1]+1):
                        self.paint(x, y, z, name)

    def block(self, x, y, z, block):
        self.commands.append(f'setblock {coords((x, y, z))} {block}')
        self.paint(x, y, z, block.split('[')[0].split(' ')[0])

    def lamp(self, x, y, z, material='minecraft:spruce_fence', height=3):
        self.fill((x, y, z), (x, y+height-1, z), material)
        self.block(x, y+height, z, 'minecraft:lantern')


def earthwork(city, site, box, base, fade, top='minecraft:grass_block', keep=()):
    """占地削平到 base-1 当地面；外圈 fade 格按 1:1 坡度只动超出坡面的部分，原地形其余不碰。"""
    np = site.np
    x0, z0, x1, z1 = box
    g = site.rect(site.ground, x0, z0, x1, z1)
    hi = int(g.max())
    lo = int((g + 0).min())
    floor = base - 1
    # 占地内：上方连树一起清空，下方填实（含水），顶层铺草，模板再盖上去。
    city.fill((x0, floor+1, z0), (x1, max(hi, floor)+14, z1), 'minecraft:air')
    if lo < floor:
        # 整块填实：被埋的草、花、水、洞穴空气都会留下能刷怪的空腔。
        city.fill((x0, lo, z0), (x1, floor-1, z1), 'minecraft:dirt')
    # 占地下方 8 格内的天然洞穴填实，免得楼底暗处刷怪。
    for fluid in ('air', 'cave_air', 'water'):
        city.fill((x0, min(lo, floor)-8, z0), (x1, min(lo, floor)-1, z1), f'minecraft:stone replace minecraft:{fluid}')
    city.fill((x0, floor, z0), (x1, floor, z1), top)
    site.rect(site.ground, x0, z0, x1, z1)[:] = floor
    site.rect(site.water, x0, z0, x1, z1)[:] = 0
    site.rect(site.tree, x0, z0, x1, z1)[:] = False
    # 外圈：逐列算坡面，同一 x 上相邻且操作相同的列合并成一条 fill。
    for x in range(x0-fade, x1+fade+1):
        runs = []
        for z in range(z0-fade, z1+fade+1):
            d = ring(x, z, box)
            if d == 0 or d > fade or not site.inside(x, z, x, z) or (x, z) in keep \
                    or site.locked[z-site.z0, x-site.x0]:
                continue
            orig, wat = site.h(x, z), site.w(x, z)
            target = min(max(orig, floor-d), floor+d)
            if target == orig and not (wat and target >= orig):
                continue
            op = (orig, target, wat, bool(site.tree[z-site.z0, x-site.x0]))
            if runs and runs[-1][0] == op and runs[-1][2] == z-1:
                runs[-1][2] = z
            else:
                runs.append([op, z, z])
            site.ground[z-site.z0, x-site.x0] = target
            site.water[z-site.z0, x-site.x0] = 0 if target > orig else wat
            if target < orig:
                site.tree[z-site.z0, x-site.x0] = False
        for (orig, target, wat, tree), za, zb in runs:
            if target < orig:
                city.fill((x, target+1, za), (x, orig + (14 if tree else 2), zb), 'minecraft:air')
                city.fill((x, target, za), (x, target, zb), 'minecraft:grass_block')
            else:
                if target-1 > orig:
                    city.fill((x, orig+1, za), (x, target-1, zb), 'minecraft:dirt')
                city.fill((x, target, za), (x, target, zb), 'minecraft:grass_block')
                city.fill((x, target+1, za), (x, target+2, zb), 'minecraft:air')
    site.rect(site.locked, x0-1, z0-1, x1+1, z1+1)[:] = True


def build_city(buildings, site, preview=False):
    np = site.np
    city = City(preview)
    by = {b['name']: b for b in buildings}
    shop = by['server_spawn_with_shops']
    arena = by['arenaxwtj']
    others = sorted((b for b in buildings if b not in (shop, arena)), key=lambda b: -b['width']*b['depth'])

    def mark(b, pad):
        site.rect(site.occ, b['x']-pad, b['z']-pad, b['x']+b['width']-1+pad, b['z']+b['depth']-1+pad)[:] = True

    def box(b, pad=0):
        return (b['x']-pad, b['z']-pad, b['x']+b['width']-1+pad, b['z']+b['depth']-1+pad)

    # 1. 选址：广场商铺先挑，试几个候选，再贪心摆其余各楼，取总土方最小的方案。
    center = ((site.x0+site.x1)/2, (site.z0+site.z1)/2)
    sw, sd = shop['width'] + 2*PLAZA_RING, shop['depth'] + 2*PLAZA_RING
    tries = []
    occ0 = site.occ.copy()
    for c, x, z, base in best_site(site, sw, sd, FADE, center, k=6, pull=0.05):
        site.occ[:] = occ0
        plan = {'shop': (x+PLAZA_RING, z+PLAZA_RING, base)}
        total = c
        shop.update(x=x+PLAZA_RING, z=z+PLAZA_RING)
        mark(shop, PLAZA_RING+FADE+GAP)
        hub = (x + sw/2, z + sd/2)
        ok = True
        for b in [arena] + others:
            rmin = (max(b['width'], b['depth']) + max(sw, sd)) / 2 + GAP
            try:
                c, bx, bz, bb = best_site(site, b['width'], b['depth'], FADE, hub, rmin, rmin + 60)
            except ValueError:
                ok = False
                break
            plan[b['name']] = (bx, bz, bb)
            total += c
            b.update(x=bx, z=bz)
            mark(b, FADE+GAP)
        if ok:
            tries.append((total, plan))
    if not tries:
        raise ValueError('候选区放不下六栋楼')
    total, plan = min(tries, key=lambda t: t[0])
    site.occ[:] = occ0
    for b in buildings:
        b['x'], b['z'], b['base'] = plan['shop' if b is shop else b['name']]
        b['y'] = b['base'] - 1 - b['floor']
        b['ground0'] = site.rect(site.ground, *box(b)).copy()
    hub = (shop['x'] + shop['width']//2, shop['z'] + shop['depth']//2)

    # 2. 农田：离广场 40–110 格的平缓处。
    for b in buildings:
        mark(b, FADE+4)
    fw, fd = FARM_SIZE
    _, fx, fz, fbase = best_site(site, fw, fd, 4, hub, 40, 110)
    farm = (fx, fz, fx+fw-1, fz+fd-1)
    site.rect(site.occ, *farm)[:] = True

    # 3. 土方：广场（商铺外 PLAZA_RING 格石板地）、各楼、农田。
    # 坡最长 SLOPE 格，削填都按 1:1 收到原地形为止，不留坑壁或陡坎。
    earthwork(city, site, box(shop, PLAZA_RING), shop['base'], SLOPE)
    for b in [arena] + others:
        earthwork(city, site, box(b), b['base'], SLOPE)
    earthwork(city, site, farm, fbase, SLOPE, 'minecraft:farmland[moisture=7]')
    for name, b in [('商铺', shop)] + [(b['title'], b) for b in [arena] + others]:
        print(f"{name}: 站立 {b['base']}，原地形 {int(b['ground0'].min())}..{int(b['ground0'].max())}")
    px0, pz0, px1, pz1 = box(shop, PLAZA_RING)
    floor = shop['base'] - 1
    city.fill((px0, floor, pz0), (px1, floor, pz1), 'minecraft:stone_bricks')
    rng = random.Random(1103)
    for _ in range((px1-px0+1)*(pz1-pz0+1)//9):
        x, z = rng.randint(px0, px1), rng.randint(pz0, pz1)
        city.block(x, floor, z, 'minecraft:' + rng.choice(('mossy_stone_bricks', 'cracked_stone_bricks',
                                                           'cobblestone', 'polished_andesite')))
    for x, z in ((px0, pz0), (px1, pz0), (px0, pz1), (px1, pz1)):
        city.lamp(x, floor+1, z, 'minecraft:spruce_log', 4)

    # 4. 放建筑；斗兽场内场铺沙、中央平滑石、四角灯柱。
    for b in buildings:
        city.commands.append(f"place template hub:{b['name']} {coords((b['x'], b['y'], b['z']))}")
        for (x, y, z), block in b['blocks'].items():
            if block != 'minecraft:structure_void':
                city.paint(x+b['x'], y+b['y'], z+b['z'], block)
    interior = arena_interior(arena)
    ax, az, ay = arena['x'] + arena['width'] // 2, arena['z'] + arena['depth'] // 2, arena['base'] - 1
    for z in sorted({p[1] for p in interior}):
        xs = sorted(x for x, zz in interior if zz == z)
        start = end = xs[0]
        for x in xs[1:] + [xs[-1]+2]:
            if x == end+1:
                end = x
            else:
                city.fill((start, ay, z), (end, ay, z), 'minecraft:sand')
                start = end = x
    city.fill((ax-10, ay, az-10), (ax+9, ay, az+9), 'minecraft:smooth_stone')
    if interior:
        for sx, sz in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            candidates = [(x, z) for x, z in interior if sx*(x-ax) > 0 and sz*(z-az) > 0
                          and not (ax-10 <= x <= ax+9 and az-10 <= z <= az+9)]
            if not candidates:
                raise ValueError('内场不足以布置四角灯柱')
            x, z = max(candidates, key=lambda p: (min(abs(p[0]-ax), abs(p[1]-az)),
                                                  abs(p[0]-ax)+abs(p[1]-az), p))
            city.lamp(x, ay+1, z, 'minecraft:spruce_log', 4)
    for b in buildings:
        for x, y, z in interior_lights(b):
            city.lights += 1
            city.block(x+b['x'], y+b['y'], z+b['z'], LIGHT + ' keep')

    # 5. 农田：4 格耕地夹 1 格水渠，成熟作物；地面已是耕地。
    x0, z0, x1, z1 = farm
    fy = fbase - 1
    crops = ('wheat[age=7]', 'carrots[age=7]', 'potatoes[age=7]', 'beetroots[age=3]')
    for i, x in enumerate(range(x0, x1+1, 5)):
        city.fill((x, fy+1, z0), (min(x+3, x1), fy+1, z1), 'minecraft:' + crops[i % len(crops)])
        if x+4 <= x1:
            city.fill((x+4, fy, z0), (x+4, fy, z1), 'minecraft:water')
    city.block(x0-1, fy+1, z0-1, 'minecraft:composter')
    city.block(x1+1, fy+1, z0-1, 'minecraft:hay_block')
    farm_crop = (x0, fy+1, z0+2)

    # 6. 路：每栋楼和农田朝广场一侧的门前出发，寻路到广场，3 格宽贴地铺土路，水上搭云杉木桥。
    site.occ[:] = False
    for b in buildings:
        mark(b, 1)
    site.rect(site.occ, *farm)[:] = True
    site.rect(site.occ, px0, pz0, px1, pz1)[:] = True
    goal_box = (px0, pz0, px1, pz1)
    goals = {(x, z) for x in range(px0, px1+1) for z in range(pz0, pz1+1)
             if x in (px0, px1) or z in (pz0, pz1)}

    def door(bx):
        x0, z0, x1, z1 = bx
        sides = [((x0+x1)//2, z0-2), ((x0+x1)//2, z1+2), (x0-2, (z0+z1)//2), (x1+2, (z0+z1)//2)]
        return min(sides, key=lambda p: math.hypot(p[0]-hub[0], p[1]-hub[1]))

    road, roads = {}, {}
    for name, bx in [(b['title'], box(b)) for b in buildings if b is not shop] + [('农田', farm)]:
        path = a_star(site, door(bx), goals, goal_box)
        roads[name] = path
        # 路面纵坡：每格高差不超过 1，前后来回夹逼到稳定；起终点接门前与广场原高。
        prof = [site.h(x, z) + site.w(x, z) for x, z in path]
        for _ in range(len(prof)):
            changed = False
            for order in (range(1, len(prof)), range(len(prof)-2, -1, -1)):
                for i in order:
                    j = i-1 if order.step == 1 else i+1
                    v = min(max(prof[i], prof[j]-1), prof[j]+1)
                    if v != prof[i]:
                        prof[i], changed = v, True
            if not changed:
                break
        for (x, z), t in zip(path, prof):
            for dx in (-1, 0, 1):
                for dz in (-1, 0, 1):
                    p = (x+dx, z+dz)
                    if (site.occ[p[1]-site.z0, p[0]-site.x0] and p not in goals) or p in road:
                        continue
                    road[p] = t
    plaza = {(x, z) for x in range(px0, px1+1) for z in range(pz0, pz1+1)}
    for p in plaza:
        road.pop(p, None)
    for (x, z), t in sorted(road.items()):
        g, wat = site.h(x, z), site.w(x, z)
        tree = site.tree[z-site.z0, x-site.x0]
        if wat and t >= g + wat:
            city.block(x, t, z, 'minecraft:spruce_planks')
            city.fill((x, t+1, z), (x, t+2, z), 'minecraft:air')
            site.ground[z-site.z0, x-site.x0], site.water[z-site.z0, x-site.x0] = t, 0
            continue
        # 先清上方再垫底，最后铺土路：土路上方压着实心方块会变回泥土。
        city.fill((x, t+1, z), (x, max(t, g) + (12 if tree else 3), z), 'minecraft:air')
        if t > g + 1:
            city.fill((x, g+1, z), (x, t-1, z), 'minecraft:dirt')
        city.block(x, t, z, 'minecraft:dirt_path')
        site.ground[z-site.z0, x-site.x0], site.water[z-site.z0, x-site.x0] = t, 0
        site.tree[z-site.z0, x-site.x0] = False
    # 路灯：沿路每 14 格立在路边。
    for path in roads.values():
        for i in range(10, len(path)-4, 14):
            x, z = path[i]
            (nx, nz) = path[min(i+1, len(path)-1)]
            sx, sz = (nz-z, -(nx-x))
            lx, lz = x + 2*(1 if sx > 0 else -1 if sx < 0 else 0), z + 2*(1 if sz > 0 else -1 if sz < 0 else 0)
            if (lx, lz) in road or site.occ[lz-site.z0, lx-site.x0] or site.w(lx, lz):
                continue
            city.lamp(lx, site.h(lx, lz)+1, lz)

    # 7. 集市：去集市大楼的路两侧摆彩色遮阳摊位，每个摊位按自己脚下地势小平整。
    market = next(b for b in buildings if b['name'] == 'tall_medieval_house')
    stalls = 0
    path = roads[market['title']]
    for i in range(6, len(path)-6, 9):
        if stalls >= 6:
            break
        x, z = path[i]
        nx, nz = path[i+1]
        sx, sz = nz-z, -(nx-x)
        side = 1 if stalls % 2 == 0 else -1
        cx, cz = x + side*5*(1 if sx > 0 else -1 if sx < 0 else 0), z + side*5*(1 if sz > 0 else -1 if sz < 0 else 0)
        sb = (cx-2, cz-2, cx+3, cz+2)
        if not site.inside(sb[0]-3, sb[1]-3, sb[2]+3, sb[3]+3):
            continue
        if site.rect(site.occ, *sb).any() or any((a, b) in road for a in range(sb[0], sb[2]+1)
                                                  for b in range(sb[1], sb[3]+1)):
            continue
        g = site.rect(site.ground, *sb)
        if int(g.max()) - int(g.min()) > 2 or site.rect(site.water, *sb).any():
            continue
        base = int(np.median(g)) + 1
        earthwork(city, site, sb, base, 2, keep=road)
        site.rect(site.occ, *sb)[:] = True
        color, y = AWNINGS[stalls % len(AWNINGS)], base
        xa, za = sb[0], sb[1]
        for qx, qz in ((xa, za), (xa+5, za), (xa, za+4), (xa+5, za+4)):
            city.fill((qx, y, qz), (qx, y+2, qz), 'minecraft:spruce_fence')
        for dx in range(6):
            wool = color if dx % 2 == 0 else 'white'
            city.fill((xa+dx, y+3, za), (xa+dx, y+3, za+4), f'minecraft:{wool}_wool')
        city.fill((xa+1, y, za+2), (xa+4, y, za+2), 'minecraft:barrel')
        for dx, item in ((1, 'melon'), (2, 'hay_block'), (4, 'pumpkin')):
            city.block(xa+dx, y+1, za+2, f'minecraft:{item}')
        city.block(xa+3, y+1, za+2, 'minecraft:lantern')
        city.fill((xa+1, y-1, za+1), (xa+4, y-1, za+3), 'minecraft:coarse_dirt')
        stalls += 1
    city.stalls = stalls

    # 8. 主城范围：场地外 RANGE 格、路外 ROAD_RANGE 格。
    zone = np.zeros_like(site.occ)
    zz, xx = np.mgrid[site.z0:site.z1+1, site.x0:site.x1+1]
    for bx in [box(shop, PLAZA_RING)] + [box(b) for b in buildings if b is not shop] + [farm]:
        dx = np.maximum(0, np.maximum(bx[0]-xx, xx-bx[2]))
        dz = np.maximum(0, np.maximum(bx[1]-zz, zz-bx[3]))
        zone |= np.ceil(np.hypot(dx, dz)) <= RANGE
    rmask = np.zeros_like(zone)
    for x, z in road:
        rmask[z-site.z0, x-site.x0] = True
    from_road = rmask.copy()
    for _ in range(ROAD_RANGE):
        grown = from_road.copy()
        grown[1:] |= from_road[:-1]; grown[:-1] |= from_road[1:]
        grown[:, 1:] |= from_road[:, :-1]; grown[:, :-1] |= from_road[:, 1:]
        from_road = grown
    zone |= from_road
    zone[:2] = zone[-2:] = False
    zone[:, :2] = zone[:, -2:] = False

    # 9. 主城范围内每 LIGHT_STEP 格一个隐形光源，贴最高的不透光面（屋顶、地面、水面）；路边撒花。
    over = 'positioned over motion_blocking_no_leaves'
    for z in range(site.z0, site.z1+1, LIGHT_STEP):
        for x in range(site.x0, site.x1+1, LIGHT_STEP):
            if not zone[z-site.z0, x-site.x0]:
                continue
            at = f'execute positioned {x} 0 {z} {over}'
            city.commands.append(f'{at} run setblock ~ ~ ~ {LIGHT} keep')
            city.commands.append(f'{at} unless block ~ ~ ~ minecraft:light run setblock ~ ~1 ~ {LIGHT} keep')
            city.lights += 1
    for x, z in sorted(road):
        for dx, dz in ((2, 0), (-2, 0), (0, 2), (0, -2)):
            p = (x+dx, z+dz)
            if p not in road and rng.random() < 0.04 and site.inside(*p, *p):
                city.commands.append(f'execute positioned {p[0]} 0 {p[1]} {over} if block ~ ~-1 ~ '
                                     f'minecraft:grass_block run setblock ~ ~ ~ minecraft:{rng.choice(FLOWERS)} keep')
    zi, zx = np.nonzero(zone)
    bbox = (int(zx.min())+site.x0, int(zi.min())+site.z0, int(zx.max())+site.x0, int(zi.max())+site.z0)
    reach = f'dx={bbox[2]-bbox[0]},dy=384,dz={bbox[3]-bbox[1]}'
    for entity in ('villager', 'bat', 'zombie', 'skeleton', 'creeper', 'spider', 'enderman', 'witch'):
        city.commands.append(f'execute positioned {bbox[0]} -64 {bbox[1]} run execute if entity '
                             f'@e[type=minecraft:{entity},{reach}] run kill @e[type=minecraft:{entity},{reach}]')
    rows = []
    for i in range(zone.shape[0]):
        xs = np.nonzero(zone[i])[0]
        if not len(xs):
            continue
        start = prev = int(xs[0])
        for v in list(map(int, xs[1:])) + [None]:
            if v != prev + 1:
                rows.append([i+site.z0, start+site.x0, prev+site.x0])
                if v is not None:
                    start = v
            if v is not None:
                prev = v
    layout = {
        '广场中心': [hub[0], shop['base']-1, hub[1]],
        '建筑': [{'名': b['title'], '文件': b['file'], 'x': b['x'], 'z': b['z'], '宽': b['width'], '深': b['depth'],
                 '站立y': b['base'], '原地形中位': int(np.median(b['ground0']))} for b in buildings],
        '斗兽场中心': [ax, ay, az],
        '农田作物': list(farm_crop),
        '路': {k: [list(p) for p in v[::6]] for k, v in roads.items()},
        '主城范围': rows,
        '范围外框': list(bbox),
    }
    return city, interior, layout


def color(block):
    if 'water' in block:
        return (60, 125, 185)
    if 'lantern' in block or 'torch' in block or 'gold' in block:
        return (244, 191, 74)
    if 'leaves' in block or 'grass' in block or 'moss' in block:
        return (94, 137, 72)
    if 'path' in block or 'farmland' in block or 'dirt' in block:
        return (150, 120, 75)
    if 'sand' in block:
        return (219, 205, 155)
    if 'smooth_stone' in block:
        return (175, 182, 183)
    if any(p in block for p in ('planks', 'log', 'wood', 'fence', 'barrel', 'chest')):
        return (115, 83, 56)
    if 'glass' in block:
        return (149, 195, 196)
    if 'deepslate' in block or 'black' in block:
        return (65, 68, 73)
    if 'brick' in block or 'stone' in block or 'andesite' in block:
        return (137, 140, 141)
    if 'wheat' in block or 'carrot' in block or 'potato' in block or 'beet' in block:
        return (190, 170, 60)
    return (162, 145, 131)


def write_png(path, site, columns, terrain):
    """俯视：改动过的列画最高方块，其余画原地形（水蓝、树深绿），亮度按高度。"""
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind+data))
    lo, hi = int(site.ground.min()), int(site.ground.max())
    pixels = bytearray()
    for z in range(site.z0, site.z1+1):
        pixels.append(0)
        for x in range(site.x0, site.x1+1):
            column = columns.get((x, z))
            t = terrain[(x, z)]
            y = t['ground']
            if column and max(column) >= y:
                y = max(column)
                rgb = color(column[y])
            elif t['water']:
                rgb = (60, 110, 200)
            elif t['tree']:
                rgb = (45, 105, 45)
            else:
                rgb = color(t['top'])
            shade = 0.6 + 0.7 * (y - lo) / max(1, hi - lo)
            pixels.extend(min(255, round(c*shade)) for c in rgb)
    w, h = site.x1-site.x0+1, site.z1-site.z0+1
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0))
                     + chunk(b'IDAT', zlib.compress(bytes(pixels))) + chunk(b'IEND', b''))


def forceload(verb, bbox):
    """forceload 每条最多 256 区块，按 x 切条。"""
    x0, z0, x1, z1 = bbox
    rows = (z1 >> 4) - (z0 >> 4) + 1
    per = max(1, 256 // rows)
    out = []
    cx = x0 >> 4
    while cx <= x1 >> 4:
        end = min(cx + per - 1, x1 >> 4)
        out.append(f'forceload {verb} {max(x0, cx*16)} {z0} {min(x1, end*16+15)} {z1}')
        cx = end + 1
    return out


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--src', required=True, type=Path)
    ap.add_argument('--out', required=True, type=Path)
    ap.add_argument('--world', required=True, type=Path, help='只读：从这个世界的区块文件实测地形')
    ap.add_argument('--area', required=True, help='候选区 x0,z0,x1,z1（方块坐标）')
    ap.add_argument('--png', type=Path)
    args = ap.parse_args()
    src, out = args.src.resolve(), args.out.resolve()
    if src == out or src in out.parents or out in src.parents:
        ap.error('--src 与 --out 必须是互不包含的目录')
    from hub_terrain import survey
    area = tuple(int(v) for v in args.area.split(','))
    terrain = survey(args.world, *area)
    site = Site(terrain, area)
    buildings = [load_building(src, row) for row in placements(src.parent / '放置清单.md')]
    city, interior, layout = build_city(buildings, site, bool(args.png))
    function_dir, structure_dir = out / 'data/hub/function', out / 'data/hub/structure'
    if function_dir.exists():
        shutil.rmtree(function_dir)
    function_dir.mkdir(parents=True, exist_ok=True)
    structure_dir.mkdir(parents=True, exist_ok=True)
    (out / 'pack.mcmeta').write_text(json.dumps({'pack': {'pack_format': 48, 'description': '驿站主城'}},
                                              ensure_ascii=False, indent=2) + '\n')
    for b in buildings:
        shutil.copyfile(src / b['file'], structure_dir / (b['name'] + '.nbt'))
        print(f"建筑 {b['title']}：西北角 ({b['x']},{b['z']})，站立 y {b['base']}，地面层 {b['floor']}")
    bx = layout['范围外框']
    load_box = (bx[0]-16, bx[1]-16, bx[2]+16, bx[3]+16)
    # 每段不超过 20000 条，由调用方逐段执行（函数链上限 65536，一次跑完会被截断）。
    parts = [city.commands[i:i+20000] for i in range(0, len(city.commands), 20000)]
    functions = {'load': forceload('add', load_box), 'unload': forceload('remove', load_box)}
    for i, part in enumerate(parts, 1):
        functions[f'build_{i}'] = part
    layout['分段'] = len(parts)
    for name, commands in functions.items():
        (function_dir / (name + '.mcfunction')).write_text('\n'.join(commands) + '\n')
        print(f'函数 hub:{name}：{len(commands)} 条命令')
    (out / 'hub_layout.json').write_text(json.dumps(layout, ensure_ascii=False) + '\n')
    print(f'fill 自查：最大 {city.max_fill} 格，上限 {LIMIT}，通过')
    print(f'隐形光源 {city.lights} 个；集市摊位 {city.stalls} 个；主城范围外框 {bx}')
    print('路长：' + '，'.join(f'{k} {len(v)*6} 格' for k, v in layout['路'].items()))
    if not interior:
        print('斗兽场内场：未找到封闭空区，仅铺中央 20×20')
    if args.png:
        write_png(args.png, site, city.columns, terrain)
        print(f'俯视图：{args.png}')


if __name__ == '__main__':
    main()
