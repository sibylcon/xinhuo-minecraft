#!/usr/bin/env python3
"""T5 静态注册表：不起服，从 jar 读出物品/方块/实体/数据资源 ID，写 tools/reports/registry/snapshot.json。

来源（按游戏加载顺序，后者覆盖前者）：原版客户端 jar → NeoForge universal jar → test-server/mods/*.jar
（含 META-INF/jarjar 内嵌 jar）→ pack/kubejs（startup 注册的物品、data 覆盖）。
- 物品/方块：assets/*/lang/en_us.json 的 item./block. 键、models/item/、blockstates/ 三者并集
- 实体：entity. 键 ∪ loot_table/entities/
- 数据资源：data/<ns>/<类>/ 路径；标签按 data/<ns>/tags/<类>/ 合并（replace 清空先前值）
- 取不到的少数 ID 写在 tools/reports/registry/allow.txt（每行「ID  # 原因」，ID 前可加「类别=」）

datacheck 直接 import 本文件：snapshot 只存 ID 与指纹，资源正文用 load_resources() 现读 jar。
"""
import hashlib
import io
import json
from pathlib import Path
import re
import sys
import time
import zipfile

ROOT = Path(__file__).resolve().parents[2]
SNAPSHOT = ROOT / 'tools/reports/registry/snapshot.json'
ALLOW = ROOT / 'tools/reports/registry/allow.txt'
VANILLA = ROOT / 'tools/client-test/versions/1.21.1/1.21.1.jar'
NEOFORGE_GLOB = 'test-server/libraries/net/neoforged/neoforge/*/neoforge-*-universal.jar'
MODS = ROOT / 'test-server/mods'
PACK = ROOT / 'pack'

# 多级目录的数据类型；其余取第一级目录名。
NESTED_KINDS = ('worldgen/', 'neoforge/', 'tags/')
TAG_KINDS = {'item': 'items', 'block': 'blocks', 'fluid': 'fluids', 'entity_type': 'entities',
             'worldgen/structure': 'structures', 'worldgen/biome': 'biomes'}
LANG_KEY = re.compile(r'^(item|block|entity|fluid_type|fluid|effect)\.([a-z0-9_.-]+?)\.([a-z0-9_/-]+)')
LANG_KIND = {'item': 'items', 'block': 'blocks', 'entity': 'entities', 'effect': 'effects'}
VANILLA_FLUIDS = {'minecraft:empty', 'minecraft:water', 'minecraft:flowing_water', 'minecraft:lava', 'minecraft:flowing_lava'}


def sha1(path):
    h = hashlib.sha1()
    with open(path, 'rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def sources():
    """按加载顺序返回 (名字, 路径)。"""
    neo = sorted(ROOT.glob(NEOFORGE_GLOB))
    jars = [('minecraft', VANILLA)] + [('neoforge', p) for p in neo[-1:]]
    return jars + [(p.name, p) for p in sorted(MODS.glob('*.jar'))]


def fingerprint():
    """快速指纹：文件名+大小；完整 sha1 只在重扫时算。allow.txt 改了也要重扫。"""
    fp = {name: path.stat().st_size for name, path in sources()}
    if ALLOW.exists():
        fp['allow.txt'] = ALLOW.read_text()
    return fp


def walk_zip(zf, nested=True):
    """遍历 zip 及内嵌 jar，产出 (内部路径, 读取函数)。"""
    for name in zf.namelist():
        if nested and name.startswith('META-INF/jarjar/') and name.endswith('.jar'):
            with zipfile.ZipFile(io.BytesIO(zf.read(name))) as inner:
                yield from walk_zip(inner)
        elif name.startswith(('assets/', 'data/')) and not name.endswith('/'):
            yield name, (lambda n=name, z=zf: z.read(n))


def data_kind(rest):
    """rest = '<类>/<路径>.json'，返回 (类, 路径)。"""
    if rest.startswith(NESTED_KINDS):
        parts = rest.split('/')
        if rest.startswith('tags/worldgen/'):
            return '/'.join(parts[:3]), '/'.join(parts[3:])
        return '/'.join(parts[:2]), '/'.join(parts[2:])
    kind, _, path = rest.partition('/')
    return kind, path


def iter_files(only=None):
    """按加载顺序产出 (来源, 内部路径, 读取函数)。only: 只要以这些前缀开头的路径。"""
    for name, path in sources():
        with zipfile.ZipFile(path) as zf:
            for inner, reader in walk_zip(zf):
                if only is None or inner.startswith(only):
                    yield name, inner, reader


def parse_json(raw):
    try:
        return json.loads(raw.decode('utf-8-sig'))
    except (ValueError, UnicodeDecodeError):
        return None


def kubejs_items():
    out = set()
    for p in (PACK / 'kubejs/startup_scripts').glob('*.js'):
        for m in re.finditer(r"event\.create\(['\"]([^'\"]+)['\"]", p.read_text()):
            out.add(m[1] if ':' in m[1] else 'kubejs:' + m[1])
    return out


def load_allow():
    """allow.txt → {类别: {ID}}；不写类别的行算 items。"""
    out = {}
    if not ALLOW.exists():
        return out
    for line in ALLOW.read_text().splitlines():
        line = line.split('#', 1)[0].strip()
        if not line:
            continue
        kind, _, ident = line.rpartition('=')
        out.setdefault(kind or 'items', set()).add(ident)
    return out


def scan():
    reg = {k: set() for k in ('items', 'blocks', 'entities', 'fluids', 'effects', 'attributes', 'map_decorations', 'recipe_types',
                              'loot_functions', 'loot_conditions', 'loot_modifier_types')}
    reg['fluids'] |= VANILLA_FLUIDS
    resources, tags = {}, {}
    for _, inner, reader in iter_files():
        parts = inner.split('/')
        if len(parts) < 4:
            continue
        top, ns = parts[0], parts[1]
        if top == 'assets':
            sub = '/'.join(parts[2:])
            if sub == 'lang/en_us.json':
                for key in parse_json(reader()) or {}:
                    m = LANG_KEY.match(key)
                    if m:
                        reg[LANG_KIND.get(m[1], 'fluids')].add(m[2] + ':' + m[3])
                    elif key.startswith('attribute.' + ns + '.'):
                        # 铁魔法使用attribute.<ns>.<id>，没有name层；已对AttributeRegistry核对。
                        reg['attributes'].add(ns + ':' + key[len('attribute.' + ns + '.'):])
                    elif key.startswith('attribute.name.'):
                        # 原版 attribute.name.generic.max_health；模组多为 attribute.name.<ns>.<x>
                        rest = key[15:]
                        reg['attributes'].add(ns + ':' + rest.removeprefix(ns + '.') if ns != 'minecraft' else 'minecraft:' + rest)
            elif sub.startswith('models/item/') and sub.endswith('.json'):
                reg['items'].add(ns + ':' + sub[12:-5])
            elif sub.startswith('blockstates/') and sub.endswith('.json'):
                reg['blocks'].add(ns + ':' + sub[12:-5])
            elif sub.startswith('textures/map/decorations/') and sub.endswith('.png'):
                reg['map_decorations'].add(ns + ':' + sub[25:-4])
            continue
        if not inner.endswith('.json'):
            continue
        kind, path = data_kind('/'.join(parts[2:]))
        ident = ns + ':' + path[:-5]
        if kind.startswith('tags/'):
            tkind = TAG_KINDS.get(kind[5:])
            obj = parse_json(reader())
            if not tkind or not isinstance(obj, dict):
                continue
            table = tags.setdefault(tkind, {})
            old = set() if obj.get('replace') else table.get(ident, set())
            vals = {v if isinstance(v, str) else v.get('id', '') for v in obj.get('values', [])}
            table[ident] = old | {v for v in vals if v}
            continue
        resources.setdefault(kind, set()).add(ident)
        if kind in ('recipe', 'loot_table', 'loot_modifiers'):
            obj = parse_json(reader())
            if not isinstance(obj, dict):
                continue
            if kind == 'recipe' and ':' in str(obj.get('type', '')):
                reg['recipe_types'].add(obj['type'])
            elif kind == 'loot_modifiers' and ':' in str(obj.get('type', '')):
                reg['loot_modifier_types'].add(obj['type'])
            stack = [obj]
            while stack:
                cur = stack.pop()
                if isinstance(cur, dict):
                    for key, field in (('function', 'loot_functions'), ('condition', 'loot_conditions')):
                        if isinstance(cur.get(key), str):
                            reg[field].add(cur[key])
                    stack.extend(cur.values())
                elif isinstance(cur, list):
                    stack.extend(cur)
            if kind == 'loot_table' and path.startswith('entities/'):
                reg['entities'].add(ns + ':' + path[9:-5])
    reg['items'] |= kubejs_items()
    for kind, ids in load_allow().items():
        reg.setdefault(kind, set()).update(ids)
    # 方块大多有物品形态；原版 lang 里方块物品只有 block. 键。
    reg['items'] |= reg['blocks']
    # 结构、群系是数据资源，datacheck 用注册表名访问。
    reg['structures'] = set(resources.get('worldgen/structure', ()))
    reg['biomes'] = set(resources.get('worldgen/biome', ()))
    return reg, tags, resources


def load_resources(kinds):
    """读出指定数据类型的资源正文（后加载覆盖先加载），返回 {类: {ID: 对象}}。"""
    kinds = set(kinds)
    out = {k: {} for k in kinds}
    for _, inner, reader in iter_files(('data/',)):
        parts = inner.split('/')
        if len(parts) < 4 or not inner.endswith('.json'):
            continue
        kind, path = data_kind('/'.join(parts[2:]))
        if kind in kinds:
            obj = parse_json(reader())
            if obj is not None:
                out[kind][parts[1] + ':' + path[:-5]] = obj
    return out


def mod_mismatch():
    """pack 清单里服务端要用的 jar 与 test-server/mods 不一致时返回说明。"""
    want = set()
    for p in (PACK / 'mods').glob('*.toml'):
        text = p.read_text()
        if re.search(r'^side\s*=\s*"client"', text, re.M):
            continue
        m = re.search(r'^filename\s*=\s*"([^"]+)"', text, re.M)
        if m:
            want.add(m[1])
    have = {p.name for p in MODS.glob('*.jar')}
    return {'pack有测试服缺': sorted(want - have), '测试服多出': sorted(have - want)}


def build():
    t = time.time()
    reg, tags, resources = scan()
    snap = {
        '生成': time.strftime('%m-%d %H:%M'),
        '说明': '静态扫描，不起服；本文件由 tools/scripts/registry_static.py 生成，勿手改。',
        'fingerprint': fingerprint(),
        'sha1': {name: sha1(path) for name, path in sources()},
        'mods_mismatch': mod_mismatch(),
        'registries': {k: sorted(v) for k, v in reg.items()},
        'tags': {k: {a: sorted(b) for a, b in sorted(v.items())} for k, v in tags.items()},
        'resources': {k: sorted(v) for k, v in sorted(resources.items())},
    }
    SNAPSHOT.parent.mkdir(parents=True, exist_ok=True)
    SNAPSHOT.write_text(json.dumps(snap, ensure_ascii=False, separators=(',', ':')) + '\n')
    return snap, time.time() - t


def load_snapshot(rescan=True):
    """读快照；jar 有增删改（名字或大小变了）就自动重扫。返回 (快照, 是否重扫)。"""
    if SNAPSHOT.exists():
        snap = json.loads(SNAPSHOT.read_text())
        if snap.get('fingerprint') == fingerprint():
            return snap, False
    if not rescan:
        raise FileNotFoundError('snapshot 缺失或过期')
    return build()[0], True


def main():
    snap, secs = build()
    r = snap['registries']
    res = snap['resources']
    print(f"静态注册表：{len(snap['sha1'])} 个 jar，{secs:.1f} 秒 → {SNAPSHOT.relative_to(ROOT)}")
    print(f"  物品 {len(r['items'])} · 方块 {len(r['blocks'])} · 实体 {len(r['entities'])} · 流体 {len(r['fluids'])}")
    print(f"  配方 {len(res.get('recipe', []))} · 战利品表 {len(res.get('loot_table', []))} · 进度 {len(res.get('advancement', []))}"
          f" · 结构 {len(r['structures'])} · 群系 {len(r['biomes'])}")
    mm = snap['mods_mismatch']
    if mm['pack有测试服缺'] or mm['测试服多出']:
        print('  ⚠ pack 清单与 test-server/mods 不一致：' + json.dumps(mm, ensure_ascii=False))
    return 0


if __name__ == '__main__':
    sys.exit(main())
