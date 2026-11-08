#!/usr/bin/env python3
"""结构箱子 → 生成群系：顺着 结构 json → 模板池 → 结构 nbt/处理器 找出每个结构能生成哪些战利品表。
progression.py 用它给箱子定维度（比按表名猜准）。结果按模组指纹缓存到 tools/reports/numbers/structmap.json。"""
import gzip, json, re, sys
from collections import defaultdict
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import registry_static  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
CACHE = ROOT / 'tools/reports/numbers/structmap.json'
RID = re.compile(rb'[a-z0-9_.-]+:[a-z0-9_./-]+')


def nbt_strings(raw):
    """NBT 字符串前有 2 字节长度，长度字节可能恰好是可见字符（'4' 等）粘进正则：按长度前缀校正。"""
    out = set()
    for m in RID.finditer(raw):
        s, st = m.group(), m.start()
        for off in range(0, min(3, len(s))):
            n = len(s) - off
            if st + off >= 2 and raw[st + off - 2:st + off] == n.to_bytes(2, 'big'):
                out.add(s[off:].decode())
                break
    return out


def scan():
    pools, procs, nbts, structs = {}, {}, {}, {}
    for _, inner, reader in registry_static.iter_files(('data/',)):
        parts = inner.split('/')
        if len(parts) < 4:
            continue
        ns, rest = parts[1], '/'.join(parts[2:])
        if rest.startswith(('structure/', 'structures/')) and rest.endswith('.nbt'):
            raw = reader()
            try:
                raw = gzip.decompress(raw)
            except OSError:
                pass
            key = ns + ':' + rest.split('/', 1)[1][:-4]
            nbts[key] = sorted(nbt_strings(raw))
        elif rest.endswith('.json') and rest.startswith(('worldgen/template_pool/', 'worldgen/processor_list/', 'worldgen/structure/')):
            kind, path = rest.split('/')[1], rest.split('/', 2)[2][:-5]
            raw = reader()
            obj = registry_static.parse_json(raw)
            key = ns + ':' + path
            if kind == 'structure' and isinstance(obj, dict):
                structs[key] = {'biomes': obj.get('biomes'), 'start': obj.get('start_pool'),
                                'refs': sorted({m.decode() for m in RID.findall(raw)})}
            elif kind == 'template_pool':
                pools[key] = sorted({m.decode() for m in RID.findall(raw)})
            else:
                procs[key] = sorted({m.decode() for m in RID.findall(raw)})
    return {'pools': pools, 'procs': procs, 'nbts': nbts, 'structs': structs}


def load():
    fp = registry_static.fingerprint()
    fp.pop('allow.txt', None)
    if CACHE.exists():
        c = json.loads(CACHE.read_text())
        if c.get('fp') == fp and c.get('v') == 2:
            return c['data']
    data = scan()
    CACHE.parent.mkdir(parents=True, exist_ok=True)
    CACHE.write_text(json.dumps({'fp': fp, 'v': 2, 'data': data}, ensure_ascii=False))
    return data


def loot_by_structure(loot_names):
    """{结构: (biomes 原样, {战利品表})}；loot_names＝已知战利品表 ID 集合。"""
    g = load()
    pools, procs, nbts = g['pools'], g['procs'], g['nbts']
    out = {}
    for sid, s in g['structs'].items():
        seen, stack, found = set(), list(s['refs']), set()
        while stack:
            r = stack.pop()
            if r in seen:
                continue
            seen.add(r)
            if r in loot_names:
                found.add(r)
            for table in (pools, procs, nbts):
                if r in table:
                    stack.extend(table[r])
        out[sid] = (s['biomes'], found)
    return out


if __name__ == '__main__':
    d = load()
    print({k: len(v) for k, v in d.items()})
