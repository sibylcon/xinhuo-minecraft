#!/usr/bin/env python3
"""把《璃花镜3》存档的区块搬进主城维度 liandong:hub（H4b）；只用标准库，不改源存档。

用法：
  hub_import.py --src 存档目录 --out 输出目录 --samples 样本.json
      群系全改 liandong:hub、清结构引用、清容器物品、不复制 entities/（等于清掉全部实体），
      只留有方块或方块实体的区块（纯空气区块交给虚空生成器现生成），DataVersion 不动，让游戏自己升级。
  hub_import.py --compare 源存档目录 升级后维度目录
      两边 region/ 非空气方块数（grass 与 short_grass 算同一种），相差 ≥0.1% 退出码 1。
"""
import argparse
from collections import Counter
import json
import math
from pathlib import Path
import shutil
import struct
import sys
import zlib

from hub_city import AIR, NBT, Tag

BIOME = 'liandong:hub'
RENAME = {'minecraft:grass': 'minecraft:short_grass'}  # 1.20.3 改名，比对时视为同一种
SAMPLES = 64


def region_chunks(path):
    """产出 (区块序号 0..1023, 时间戳, 根标签名, 根 Tag)。"""
    data = Path(path).read_bytes()
    for i in range(1024):
        loc = struct.unpack('>I', data[i*4:i*4+4])[0]
        if not loc:
            continue
        stamp = struct.unpack('>I', data[4096+i*4:4100+i*4])[0]
        off = (loc >> 8) * 4096
        length, kind = struct.unpack('>IB', data[off:off+5])
        if kind != 2:
            raise ValueError(f'{Path(path).name} 第 {i} 个区块不是 zlib 压缩（{kind}）')
        reader = NBT(zlib.decompress(data[off+5:off+4+length]))
        if reader.number('B') != 10:
            raise ValueError(f'{Path(path).name} 第 {i} 个区块根标签不是 compound')
        name = reader.string()
        yield i, stamp, name, reader.read(10)


def write_region(path, chunks):
    """chunks: {序号: (时间戳, 根标签名, 根 Tag)}；按序号顺序排扇区，重算位置表。"""
    locs, stamps, body = [0] * 1024, [0] * 1024, bytearray()
    for i in sorted(chunks):
        stamp, name, root = chunks[i]
        nbt = NBT()
        nbt.put('B', 10)
        nbt.put_string(name)
        nbt.write(root)
        blob = zlib.compress(nbt.stream.getvalue())
        record = struct.pack('>IB', len(blob) + 1, 2) + blob
        sectors = math.ceil(len(record) / 4096)
        if sectors > 255:
            raise ValueError(f'{path.name} 第 {i} 个区块超过 1MB，需要外置 .mcc，不支持')
        locs[i] = ((2 + len(body) // 4096) << 8) | sectors
        stamps[i] = stamp
        body += record + b'\0' * (sectors * 4096 - len(record))
    path.write_bytes(struct.pack('>1024I', *locs) + struct.pack('>1024I', *stamps) + bytes(body))


def palette_of(section):
    states = section.value.get('block_states')
    if not states:
        return [], []
    pal = states.value.get('palette')
    names = [p.value['Name'].value for p in pal.value[1]] if pal else []
    data = states.value.get('data')
    return names, data.value if data else []


def indices(names, longs):
    """section 内 4096 格的调色板下标（y→z→x 顺序）。"""
    if len(names) <= 1:
        return [0] * 4096
    bits = max(4, math.ceil(math.log2(len(names))))
    per, mask = 64 // bits, (1 << bits) - 1
    out = []
    for word in longs:
        word &= 0xFFFFFFFFFFFFFFFF
        for k in range(per):
            out.append((word >> (k * bits)) & mask)
    return out[:4096]


def solid_count(names, longs):
    if not names:
        return 0
    air = {k for k, n in enumerate(names) if n in AIR}
    if not air:
        return 4096
    if len(names) == 1:
        return 0
    used = Counter(indices(names, longs))
    return sum(n for k, n in used.items() if k not in air)


def count_blocks(region_dir):
    total, kinds = 0, Counter()
    for path in sorted(Path(region_dir).glob('r.*.mca')):
        for _, _, _, root in region_chunks(path):
            for sec in root.value.get('sections', Tag(9, (10, []))).value[1]:
                names, longs = palette_of(sec)
                if not names:
                    continue
                if len(names) == 1:
                    if names[0] not in AIR:
                        total += 4096
                        kinds[RENAME.get(names[0], names[0])] += 4096
                    continue
                for k, n in Counter(indices(names, longs)).items():
                    if names[k] not in AIR:
                        total += n
                        kinds[RENAME.get(names[k], names[k])] += n
    return total, kinds


def import_save(src, out, samples_path):
    src, out = Path(src), Path(out)
    if out.exists():
        shutil.rmtree(out)
    (out / 'region').mkdir(parents=True)
    hub_biome = Tag(10, {'palette': Tag(9, (8, [Tag(8, BIOME)]))})
    stats = Counter()
    kinds = Counter()
    box = [None] * 4  # 有方块区块的 cx0, cz0, cx1, cz1
    order = []  # (cx, cz, 段 Y, 非空气数)，样本按这个顺序取
    for path in sorted((src / 'region').glob('r.*.mca')):
        rx, rz = map(int, path.stem.split('.')[1:3])
        kept = {}
        for i, stamp, name, root in region_chunks(path):
            stats['源区块'] += 1
            cx, cz = rx * 32 + i % 32, rz * 32 + i // 32
            solid = 0
            for sec in root.value.get('sections', Tag(9, (10, []))).value[1]:
                if 'biomes' in sec.value:
                    sec.value['biomes'] = hub_biome
                    stats['改群系段'] += 1
                names, longs = palette_of(sec)
                n = solid_count(names, longs)
                if n:
                    solid += n
                    order.append((cx, cz, sec.value['Y'].value, n))
                    if len(names) == 1:
                        kinds[RENAME.get(names[0], names[0])] += n
                    else:
                        for k, c in Counter(indices(names, longs)).items():
                            if names[k] not in AIR:
                                kinds[RENAME.get(names[k], names[k])] += c
            entities = root.value.get('block_entities', Tag(9, (10, []))).value[1]
            for be in entities:
                items = be.value.get('Items')
                if items and items.value[1]:
                    stats['清掉的容器物品'] += len(items.value[1])
                    be.value['Items'] = Tag(9, (items.value[0], []))
            if not solid and not entities:
                stats['丢弃空区块'] += 1
                continue
            root.value['structures'] = Tag(10, {'starts': Tag(10, {}), 'References': Tag(10, {})})
            kept[i] = (stamp, name, root)
            stats['留下区块'] += 1
            stats['非空气方块'] += solid
            box = [cx if box[0] is None else min(box[0], cx), cz if box[1] is None else min(box[1], cz),
                   cx if box[2] is None else max(box[2], cx), cz if box[3] is None else max(box[3], cz)]
        if kept:
            write_region(out / 'region' / path.name, kept)
    if (src / 'poi').is_dir():
        shutil.copytree(src / 'poi', out / 'poi')

    # 样本：按固定步长从非空气方块里取，回读输出文件确认写回无误。
    total = stats['非空气方块']
    targets = [total * k // SAMPLES + total // (SAMPLES * 2) for k in range(SAMPLES)]
    picks, seen, t = {}, 0, 0
    for cx, cz, sy, n in order:
        while t < len(targets) and targets[t] < seen + n:
            picks.setdefault((cx, cz, sy), []).append(targets[t] - seen)
            t += 1
        seen += n
    samples = []
    for path in sorted((out / 'region').glob('r.*.mca')):
        rx, rz = map(int, path.stem.split('.')[1:3])
        for i, _, _, root in region_chunks(path):
            cx, cz = rx * 32 + i % 32, rz * 32 + i // 32
            for sec in root.value.get('sections', Tag(9, (10, []))).value[1]:
                want = picks.get((cx, cz, sec.value['Y'].value))
                if not want:
                    continue
                names, longs = palette_of(sec)
                idx = indices(names, longs)
                solid = [p for p in range(4096) if names[idx[p]] not in AIR]
                for w in want:
                    p = solid[w]
                    block = names[idx[p]]
                    samples.append({'x': cx * 16 + p % 16, 'y': sec.value['Y'].value * 16 + p // 256,
                                    'z': cz * 16 + p // 16 % 16, 'block': RENAME.get(block, block)})
    Path(samples_path).write_text(json.dumps(samples, ensure_ascii=False, indent=1) + '\n')

    print(f"源区块 {stats['源区块']}，留下 {stats['留下区块']}（丢弃纯空气 {stats['丢弃空区块']}）")
    print(f"改过群系的 section {stats['改群系段']}；清掉容器物品 {stats['清掉的容器物品']} 件")
    print(f"非空气方块 {total}，种类 {len(kinds)}；样本 {len(samples)} 个 → {samples_path}")
    if box[0] is not None:
        print(f'有方块的区块范围 x {box[0]*16}..{box[2]*16+15}，z {box[1]*16}..{box[3]*16+15}')
    if len(samples) != SAMPLES:
        sys.exit(f'样本数 {len(samples)} ≠ {SAMPLES}')


def compare(src, dst):
    a, _ = count_blocks(Path(src) / 'region')
    b, _ = count_blocks(Path(dst) / 'region')
    diff = abs(a - b) / a if a else 1
    print(f'源 {a}，升级后 {b}，相差 {diff:.4%}')
    sys.exit(0 if diff < 0.001 else 1)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src')
    ap.add_argument('--out')
    ap.add_argument('--samples')
    ap.add_argument('--compare', nargs=2, metavar=('SRC', 'DIM'))
    args = ap.parse_args()
    if args.compare:
        compare(*args.compare)
    elif args.src and args.out and args.samples:
        import_save(args.src, args.out, args.samples)
    else:
        ap.error('要么 --src/--out/--samples，要么 --compare')


if __name__ == '__main__':
    main()
