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

WIDTH, DEPTH, LIMIT = 130, 197, 32768
# 11-03 用户说「建筑之间太空旷」：城收紧到建筑外 6 格，空地用集市、行道树、花圃、池塘填。
PLAZA = (36, 32, 93, 95)      # 中央广场 x0, z0, x1, z1
ROAD_X = (61, 68)             # 南北大道
ROAD_Z = (62, 69)             # 东西大道
MARKET = (2, 73, 34, 97)      # 西集市：广场西侧、大道以南
POND = (16, 10, 28, 19)       # 西北角池塘
FARM = (112, 96, 127, 192)    # 东南农田：大道以南、斗兽场以东
# 11-03 用户说「不要外墙，跟服务器的世界融合，主城范围禁止出现怪物，模仿 SkyBlock 主城」：
# 学 SkyBlock Hub 的神——服务都在中心小镇步行可达，外围按活动分区（农田、池塘、树林、集市），
# 大道修出城外接进野外；城界不设墙，外沿 MARGIN 格按 1:1 坡度削高填低接到原地形。
MARGIN, ROAD_OUT, LIGHT_STEP = 12, 28, 6
# 怪物只在方块光为 0 处生成：主城范围（城内＋外沿坡）铺隐形光源方块，不写每 tick 脚本。
LIGHT = 'minecraft:light[level=15]'
EMIT = {'lantern': 15, 'torch': 14, 'wall_torch': 14, 'glowstone': 15, 'sea_lantern': 15,
        'shroomlight': 15, 'jack_o_lantern': 15, 'end_rod': 14, 'lava': 15, 'beacon': 15,
        'soul_lantern': 10, 'soul_torch': 10, 'soul_wall_torch': 10, 'ochre_froglight': 15,
        'verdant_froglight': 15, 'pearlescent_froglight': 15}
NO_SPAWN = ('glass', 'pane', 'leaves', 'fence', '_wall', 'bars', 'torch', 'lantern', 'button',
            'pressure_plate', 'sign', 'banner', 'rail', 'bed', 'chain', 'ladder', 'door')
TREES = ('oak', 'birch', 'fancy_oak', 'oak', 'birch')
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
    pattern = r'^\|\s*([^|]+)\|\s*`([^`]+\.nbt)`\s*\|\s*\((\d+),\s*(\d+)\)\s*\|\s*(\d+)×(\d+)\s*\|'
    for line in path.read_text().splitlines():
        match = re.match(pattern, line)
        if match:
            title, filename, x, z, width, depth = match.groups()
            if Path(filename).name != filename:
                raise ValueError('存档文件名不能含目录')
            name = Path(filename).stem.lower().replace('-', '_')
            if not re.fullmatch(r'[a-z0-9_]+', name):
                raise ValueError(f'无效结构名 {name}')
            rows.append(dict(title=title.strip(), file=filename, name=name,
                             x=int(x), z=int(z), width=int(width), depth=int(depth)))
    if len(rows) != 6 or len({r['name'] for r in rows}) != 6:
        raise ValueError('放置清单必须恰好有六个不同存档')
    return rows


def load_building(src, row):
    _, tagged = read_nbt(src / row['file'])
    data = value(tagged)
    size = data['size']
    if (size[0], size[2]) != (row['width'], row['depth']):
        raise ValueError(f"{row['file']} 占地与清单不符：{size}")
    if row['x'] + size[0] > WIDTH or row['z'] + size[2] > DEPTH:
        raise ValueError(f"{row['file']} 超出城界")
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
    return dict(row, data=data, blocks=blocks, floor=floor, y=-1-floor)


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


def relative(n):
    return '~' + (str(n) if n else '')


def coords(pos):
    return ' '.join(relative(n) for n in pos)


class City:
    def __init__(self, preview=False):
        self.commands = []
        self.max_fill = 0
        self.columns = {} if preview else None

    def paint(self, x, y, z, block):
        if self.columns is not None and 0 <= x < WIDTH and 0 <= z < DEPTH:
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
        if self.columns is not None:
            for x in range(lo[0], hi[0]+1):
                for z in range(lo[2], hi[2]+1):
                    # 预览从空城开始，清空段无需遍历空气。
                    if block in AIR and (x, z) not in self.columns:
                        continue
                    for y in range(lo[1], hi[1]+1):
                        self.paint(x, y, z, block)

    def block(self, x, y, z, block):
        self.commands.append(f'setblock {coords((x, y, z))} {block}')
        self.paint(x, y, z, block.split('[')[0])

    def lamp(self, x, z, material='minecraft:spruce_fence', height=3):
        self.fill((x, 0, z), (x, height-1, z), material)
        self.block(x, height, z, 'minecraft:lantern')


def build_city(buildings, preview=False):
    city = City(preview)
    W, D = WIDTH - 1, DEPTH - 1
    foot = [(b['x'], b['z'], b['x']+b['width']-1, b['z']+b['depth']-1) for b in buildings]

    def inside(box, x, z, m=0):
        return box[0]-m <= x <= box[2]+m and box[1]-m <= z <= box[3]+m

    def in_building(x, z, m=0):
        return inside(PLAZA, x, z, m) or any(inside(f, x, z, m) for f in foot)

    def free(x, z, m=0):
        on_road = ROAD_X[0]-1-m <= x <= ROAD_X[1]+1+m or ROAD_Z[0]-1-m <= z <= ROAD_Z[1]+1+m
        return (1+m <= x <= W-1-m and 1+m <= z <= D-1-m and not on_road and not in_building(x, z, m)
                and not inside(MARKET, x, z, m) and not inside(POND, x, z, m) and not inside(FARM, x, z, m))

    for x in range(0, WIDTH, 16):
        for z in range(0, DEPTH, 16):
            city.fill((x, 0, z), (min(x+15, W), 40, min(z+15, D)), 'minecraft:air')
    city.fill((0, -4, 0), (W, -2, D), 'minecraft:stone')
    # 城下浅层洞穴填实，免得地下暗处刷怪再钻上来。
    city.fill((0, -10, 0), (W, -5, D), 'minecraft:stone replace minecraft:air')
    city.fill((0, -1, 0), (W, -1, D), 'minecraft:grass_block')
    city.fill((PLAZA[0], -1, PLAZA[1]), (PLAZA[2], -1, PLAZA[3]), 'minecraft:polished_andesite')
    for x in (ROAD_X[0]-1, ROAD_X[1]+1):
        city.fill((x, -1, 0), (x, -1, D), 'minecraft:mossy_stone_bricks')
    for z in (ROAD_Z[0]-1, ROAD_Z[1]+1):
        city.fill((0, -1, z), (W, -1, z), 'minecraft:mossy_stone_bricks')
    city.fill((ROAD_X[0], -1, 0), (ROAD_X[1], -1, D), 'minecraft:stone_bricks')
    city.fill((0, -1, ROAD_Z[0]), (W, -1, ROAD_Z[1]), 'minecraft:stone_bricks')
    # 四个城口各立一对高灯柱代替城门，路面接着往城外延伸。
    for z in (0, D):
        for x in (ROAD_X[0]-1, ROAD_X[1]+1):
            city.lamp(x, z, 'minecraft:spruce_log', 5)
    for x in (0, W):
        for z in (ROAD_Z[0]-1, ROAD_Z[1]+1):
            city.lamp(x, z, 'minecraft:spruce_log', 5)
    # 路灯立在大道两侧青苔边上；建筑占地内不立，免得灯柱留在屋里或斗兽场内场。
    lamps = {(x, z) for x in (ROAD_X[0]-1, ROAD_X[1]+1) for z in range(12, D, 12)}
    lamps |= {(x, z) for z in (ROAD_Z[0]-1, ROAD_Z[1]+1) for x in range(12, W, 12)}
    lamps = {(x, z) for x, z in lamps if not in_building(x, z)}
    lamps |= {(PLAZA[0], PLAZA[1]), (PLAZA[2], PLAZA[1]), (PLAZA[0], PLAZA[3]), (PLAZA[2], PLAZA[3])}
    for x, z in sorted(lamps):
        city.lamp(x, z)
    for b in buildings:
        city.commands.append(f"place template hub:{b['name']} {coords((b['x'], b['y'], b['z']))}")
        for (x, y, z), block in b['blocks'].items():
            # structure_void 在模板中是保留目标方块，而非清空。
            if block != 'minecraft:structure_void':
                city.paint(x+b['x'], y+b['y'], z+b['z'], block)
    arena = next(b for b in buildings if b['name'] == 'arenaxwtj')
    ax, az = arena['x'] + arena['width'] // 2, arena['z'] + arena['depth'] // 2
    interior = arena_interior(arena)
    # 连通域逐行铺沙，保留圆形边界；不把矩形四角铺进看台。
    for z in sorted({p[1] for p in interior}):
        xs = sorted(x for x, zz in interior if zz == z)
        start = end = xs[0]
        for x in xs[1:] + [WIDTH+1]:
            if x == end+1:
                end = x
            else:
                city.fill((start, -1, z), (end, -1, z), 'minecraft:sand')
                start = end = x
    city.fill((ax-10, -1, az-10), (ax+9, -1, az+9), 'minecraft:smooth_stone')
    city.lights = 0
    for b in buildings:
        for x, y, z in interior_lights(b):
            city.lights += 1
            city.block(x+b['x'], y+b['y'], z+b['z'], LIGHT + ' keep')
    if interior:
        # 选封闭内场各象限的最外侧格；保证柱子落在沙地而非看台。
        for sx, sz in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            candidates = [(x, z) for x, z in interior if sx*(x-ax) > 0 and sz*(z-az) > 0
                          and not (ax-10 <= x <= ax+9 and az-10 <= z <= az+9)]
            if not candidates:
                raise ValueError('内场不足以布置四角灯柱')
            x, z = max(candidates, key=lambda p: (min(abs(p[0]-ax), abs(p[1]-az)),
                                                  abs(p[0]-ax)+abs(p[1]-az), p))
            city.lamp(x, z, 'minecraft:spruce_log', 4)

    # 西集市：两排彩色遮阳摊位，柜台上摆货。
    for i, (x, z) in enumerate((x, z) for z in (75, 87) for x in (3, 13, 23)):
        color = AWNINGS[i % len(AWNINGS)]
        for px, pz in ((x, z), (x+5, z), (x, z+4), (x+5, z+4)):
            city.fill((px, 0, pz), (px, 2, pz), 'minecraft:spruce_fence')
        for dx in range(6):
            wool = color if dx % 2 == 0 else 'white'
            city.fill((x+dx, 3, z), (x+dx, 3, z+4), f'minecraft:{wool}_wool')
        city.fill((x+1, 0, z+1), (x+4, 0, z+1), 'minecraft:barrel')
        for dx, item in ((1, 'melon'), (2, 'hay_block'), (4, 'pumpkin')):
            city.block(x+dx, 1, z+1, f'minecraft:{item}')
        city.block(x+3, 1, z+1, 'minecraft:lantern')
    city.fill((MARKET[0], -1, MARKET[1]), (MARKET[2], -1, MARKET[3]), 'minecraft:coarse_dirt')
    for z in (74, 80, 86, 92):
        city.fill((MARKET[0], -1, z), (MARKET[2], -1, z), 'minecraft:dirt_path')

    # 西北角池塘：两格深水，沙岸，岸边睡莲。
    x0, z0, x1, z1 = POND
    city.fill((x0, -1, z0), (x1, -1, z1), 'minecraft:sand')
    city.fill((x0+1, -2, z0+1), (x1-1, -1, z1-1), 'minecraft:water')
    city.block(x0+3, 0, z0+2, 'minecraft:lily_pad')
    city.block(x1-3, 0, z1-2, 'minecraft:lily_pad')

    # 东南农田：4 格耕地夹 1 格水渠，成熟作物可直接收；每 23 格留一条横向田埂。
    x0, z0, x1, z1 = FARM
    city.fill((x0, -1, z0), (x1, -1, z1), 'minecraft:farmland[moisture=7]')
    crops = ('wheat[age=7]', 'carrots[age=7]', 'potatoes[age=7]', 'beetroots[age=3]')
    for i, z in enumerate(range(z0, z1+1, 24)):
        city.fill((x0, 0, z), (x1, 0, min(z+22, z1)), 'minecraft:' + crops[i % len(crops)])
        if z+23 <= z1:
            city.fill((x0, -1, z+23), (x1, -1, z+23), 'minecraft:dirt_path')
            city.fill((x0, 0, z+23), (x1, 0, z+23), 'minecraft:air')
    for x in (x0+5, x0+10):
        city.fill((x, -1, z0), (x, -1, z1), 'minecraft:water')
        city.fill((x, 0, z0), (x, 0, z1), 'minecraft:air')
    city.block(x1, 0, z0, 'minecraft:composter')
    city.block(x1, 0, z0+1, 'minecraft:hay_block')

    # 其余空地：抖动网格上种树或铺花圃，固定种子保证每次生成一样的布局。
    rng = random.Random(1103)
    trees = []
    for x in range(4, W-2, 7):
        for z in range(4, D-2, 7):
            tx, tz = x + rng.randint(-1, 1), z + rng.randint(-1, 1)
            if not free(tx, tz, 2):
                continue
            if rng.random() < 0.35:
                for dx in (-1, 0, 1):
                    for dz in (-1, 0, 1):
                        city.block(tx+dx, 0, tz+dz, 'minecraft:' + rng.choice(FLOWERS))
            else:
                trees.append((tx, tz, rng.choice(TREES)))
    # 大道两侧行道树，和路灯错开 6 格。
    for t in range(6, max(W, D), 12):
        for x, z in ((ROAD_X[0]-4, t), (ROAD_X[1]+4, t), (t, ROAD_Z[0]-4), (t, ROAD_Z[1]+4)):
            if 1 <= x < W and 1 <= z < D and not in_building(x, z, 2) and not inside(MARKET, x, z, 1) \
                    and not inside(POND, x, z, 1) and not inside(FARM, x, z, 1):
                trees.append((x, z, 'oak'))
    for x, z, kind in sorted(set(trees)):
        city.commands.append(f'place feature minecraft:{kind} {coords((x, 0, z))}')
        if city.columns is not None:
            city.fill((x-2, 3, z-2), (x+2, 5, z+2), 'minecraft:oak_leaves')
    # 外沿坡：离城 d 格处只留 y0-1-d..y0-1+d 的原地形，高的削、低的填，接回野外。
    for x in range(-MARGIN, W+MARGIN+1):
        runs, last = [], None
        for z in range(-MARGIN, D+MARGIN+2):
            dx, dz = max(0, -x, x-W), max(0, -z, z-D)
            d = math.ceil(math.hypot(dx, dz))
            d = d if 1 <= d <= MARGIN and z <= D+MARGIN else None
            if last and last[0] == d and d is not None:
                last[2] = z
            else:
                if last and last[0] is not None:
                    runs.append(last)
                last = [d, z, z]
        for d, za, zb in runs:
            city.fill((x, d, za), (x, 60, zb), 'minecraft:air')
            city.fill((x, d-1, za), (x, d-1, zb), 'minecraft:grass_block replace minecraft:dirt')
            city.fill((x, -d-6, za), (x, -d-2, zb), 'minecraft:dirt replace minecraft:air')
            city.fill((x, -d-1, za), (x, -d-1, zb), 'minecraft:grass_block replace minecraft:air')
    # 四条大道顺着地形修成土路伸进野外，只铺在草方块上。
    over = 'positioned over motion_blocking_no_leaves'
    path = 'fill ~ ~-1 ~ ~ ~-1 ~ minecraft:dirt_path replace minecraft:grass_block'
    for t in range(1, ROAD_OUT+1):
        for x in range(ROAD_X[0]-1, ROAD_X[1]+2):
            for z in (-t, D+t):
                city.commands.append(f'execute positioned {coords((x, 0, z))} {over} run {path}')
        for z in range(ROAD_Z[0]-1, ROAD_Z[1]+2):
            for x in (-t, W+t):
                city.commands.append(f'execute positioned {coords((x, 0, z))} {over} run {path}')
    # 屋顶和地表每 LIGHT_STEP 格一个隐形光源；该格被花草占了就放高一格。
    for x in range(-MARGIN, W+MARGIN+1, LIGHT_STEP):
        for z in range(-MARGIN, D+MARGIN+1, LIGHT_STEP):
            at = f'execute positioned {coords((x, 0, z))} {over}'
            city.commands.append(f'{at} run setblock ~ ~ ~ {LIGHT} keep')
            city.commands.append(f'{at} unless block ~ ~ ~ minecraft:light run setblock ~ ~1 ~ {LIGHT} keep')
            city.lights += 1
    # 选择器 x/y/z 不接受 ~；省略位置参数则沿用相对定位后的命令源。
    reach = f'dx={W+2*MARGIN},dy=70,dz={D+2*MARGIN}'
    for entity in ('villager', 'bat', 'zombie', 'skeleton', 'creeper', 'spider', 'enderman', 'witch'):
        city.commands.append(f'execute positioned ~{-MARGIN} ~-15 ~{-MARGIN} run execute if entity '
                             f'@e[type=minecraft:{entity},{reach}] run kill @e[type=minecraft:{entity},{reach}]')
    city.trees = len(set(trees))
    return city, interior


def color(block):
    if 'water' in block:
        return (60, 125, 185)
    if 'lantern' in block or 'torch' in block or 'gold' in block:
        return (244, 191, 74)
    if 'leaves' in block or 'grass' in block or 'moss' in block:
        return (94, 137, 72)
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
    return (162, 145, 131)


def write_png(path, columns):
    def chunk(kind, data):
        return struct.pack('>I', len(data)) + kind + data + struct.pack('>I', zlib.crc32(kind+data))
    pixels = bytearray()
    for z in range(DEPTH):
        pixels.append(0)  # PNG 行过滤器：无
        for x in range(WIDTH):
            column = columns.get((x, z), {})
            y = max(column) if column else -4
            rgb = color(column[y]) if column else (30, 35, 40)
            shade = 0.85 + min(max(y+1, 0), 40) / 200
            pixels.extend(min(255, round(c*shade)) for c in rgb)
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', WIDTH, DEPTH, 8, 2, 0, 0, 0))
                     + chunk(b'IDAT', zlib.compress(bytes(pixels))) + chunk(b'IEND', b''))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--src', required=True, type=Path)
    ap.add_argument('--out', required=True, type=Path)
    ap.add_argument('--png', type=Path)
    args = ap.parse_args()
    src, out = args.src.resolve(), args.out.resolve()
    # 避免把存档、清单或源代码当输出目录。
    if src == out or src in out.parents or out in src.parents:
        ap.error('--src 与 --out 必须是互不包含的目录')
    buildings = [load_building(src, row) for row in placements(src.parent / '放置清单.md')]
    city, interior = build_city(buildings, bool(args.png))
    W, D = WIDTH - 1, DEPTH - 1
    functions = {
        'load': [f'forceload add ~{-ROAD_OUT} ~{-ROAD_OUT} ~{W+ROAD_OUT} ~{D+ROAD_OUT}'],
        'build': city.commands,
        'unload': [f'forceload remove ~{-ROAD_OUT} ~{-ROAD_OUT} ~{W+ROAD_OUT} ~{D+ROAD_OUT}'],
    }
    function_dir, structure_dir = out / 'data/hub/function', out / 'data/hub/structure'
    function_dir.mkdir(parents=True, exist_ok=True)
    structure_dir.mkdir(parents=True, exist_ok=True)
    (out / 'pack.mcmeta').write_text(json.dumps({'pack': {'pack_format': 48, 'description': '驿站主城'}},
                                              ensure_ascii=False, indent=2) + '\n')
    for b in buildings:
        shutil.copyfile(src / b['file'], structure_dir / (b['name'] + '.nbt'))
        print(f"建筑 {b['file']}：地面层 {b['floor']}，Y 偏移 {b['y']}，数据版本 {b['data'].get('DataVersion', '未验证')}")
    for name, commands in functions.items():
        (function_dir / (name + '.mcfunction')).write_text('\n'.join(commands) + '\n')
        print(f'函数 hub:{name}：{len(commands)} 条命令')
    print(f'fill 自查：最大 {city.max_fill} 格，上限 {LIMIT}，通过')
    print(f'树 {city.trees} 棵（place feature，种不下会跳过）；隐形光源 {city.lights} 个（室内补光＋地表网格）')
    if interior:
        print(f'斗兽场内场：x {min(x for x, z in interior)}..{max(x for x, z in interior)}，'
              f'z {min(z for x, z in interior)}..{max(z for x, z in interior)}，共 {len(interior)} 格（逐行铺沙）')
    else:
        print('斗兽场内场：未验证（地面层未找到封闭空区），仅铺中央 20×20')
    if args.png:
        write_png(args.png, city.columns)
        print(f'俯视图：{args.png}（{WIDTH}×{DEPTH}；静态方块颜色示意，游戏内朝向和观感未验证）')


if __name__ == '__main__':
    main()
