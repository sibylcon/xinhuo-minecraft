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
from pathlib import Path
import re
import shutil
import struct
import zlib

WIDTH, DEPTH, LIMIT = 170, 232, 32768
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
    cx, cz = 85 - building['x'], 180 - building['z']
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
    for x in range(0, WIDTH, 16):
        for z in range(0, DEPTH, 16):
            city.fill((x, 0, z), (min(x+15, WIDTH-1), 40, min(z+15, DEPTH-1)), 'minecraft:air')
    city.fill((0, -4, 0), (169, -2, 231), 'minecraft:stone')
    city.fill((0, -1, 0), (169, -1, 231), 'minecraft:stone_bricks')
    city.fill((0, -1, 0), (169, -1, 231), 'minecraft:grass_block')
    city.fill((56, -1, 62), (113, -1, 125), 'minecraft:polished_andesite')
    for x in (80, 89):
        city.fill((x, -1, 0), (x, -1, 231), 'minecraft:mossy_stone_bricks')
    for z in (91, 100):
        city.fill((0, -1, z), (169, -1, z), 'minecraft:mossy_stone_bricks')
    city.fill((81, -1, 0), (88, -1, 231), 'minecraft:stone_bricks')
    city.fill((0, -1, 92), (169, -1, 99), 'minecraft:stone_bricks')
    for z in (0, 231):
        city.fill((0, 0, z), (169, 4, z), 'minecraft:stone_bricks')
        for x in range(0, WIDTH, 2):
            city.block(x, 5, z, 'minecraft:stone_brick_wall')
        city.fill((81, 0, z), (88, 5, z), 'minecraft:air')
        for x in (80, 89):
            city.lamp(x, z, 'minecraft:spruce_log', 7)
    for x in (0, 169):
        city.fill((x, 0, 0), (x, 4, 231), 'minecraft:stone_bricks')
        for z in range(0, DEPTH, 2):
            city.block(x, 5, z, 'minecraft:stone_brick_wall')
        city.fill((x, 0, 92), (x, 5, 99), 'minecraft:air')
        for z in (91, 100):
            city.lamp(x, z, 'minecraft:spruce_log', 7)
    lamps = {(x, z) for x in (80, 89) for z in range(12, 231, 12) if not 91 <= z <= 100}
    lamps |= {(x, z) for z in (91, 100) for x in range(12, 169, 12) if not 80 <= x <= 89}
    lamps |= {(56, 62), (113, 62), (56, 125), (113, 125)}
    for x, z in sorted(lamps):
        city.lamp(x, z)
    for b in buildings:
        city.commands.append(f"place template hub:{b['name']} {coords((b['x'], b['y'], b['z']))}")
        for (x, y, z), block in b['blocks'].items():
            # structure_void 在模板中是保留目标方块，而非清空。
            if block != 'minecraft:structure_void':
                city.paint(x+b['x'], y+b['y'], z+b['z'], block)
    arena = next(b for b in buildings if b['name'] == 'arenaxwtj')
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
    city.fill((75, -1, 170), (94, -1, 189), 'minecraft:smooth_stone')
    if interior:
        # 选封闭内场各象限的最外侧格；保证柱子落在沙地而非看台。
        for sx, sz in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
            candidates = [(x, z) for x, z in interior if sx*(x-85) > 0 and sz*(z-180) > 0
                          and not (75 <= x <= 94 and 170 <= z <= 189)]
            if not candidates:
                raise ValueError('内场不足以布置四角灯柱')
            x, z = max(candidates, key=lambda p: (min(abs(p[0]-85), abs(p[1]-180)),
                                                  abs(p[0]-85)+abs(p[1]-180), p))
            city.lamp(x, z, 'minecraft:spruce_log', 4)
    # 选择器 x/y/z 不接受 ~；省略位置参数则沿用相对定位后的命令源。
    for entity in ('villager', 'bat'):
        city.commands.append('execute positioned ~ ~-5 ~ run execute if entity '
                             f'@e[type=minecraft:{entity},dx=169,dy=50,dz=231] run kill '
                             f'@e[type=minecraft:{entity},dx=169,dy=50,dz=231]')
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
    functions = {
        'load': ['forceload add ~ ~ ~169 ~231'],
        'build': city.commands,
        'unload': ['forceload remove ~ ~ ~169 ~231'],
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
    if interior:
        print(f'斗兽场内场：x {min(x for x, z in interior)}..{max(x for x, z in interior)}，'
              f'z {min(z for x, z in interior)}..{max(z for x, z in interior)}，共 {len(interior)} 格（逐行铺沙）')
    else:
        print('斗兽场内场：未验证（地面层未找到封闭空区），仅铺中央 20×20')
    if args.png:
        write_png(args.png, city.columns)
        print(f'俯视图：{args.png}（170×232；静态方块颜色示意，游戏内朝向和观感未验证）')


if __name__ == '__main__':
    main()
