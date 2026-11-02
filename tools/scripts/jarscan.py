#!/usr/bin/env python3
"""全部 jar（含 jarjar）的只读搜索，给台账判定找证据。不起服。

  jarscan.py text <正则> [路径过滤] [上限]   data/assets 文本与结构 NBT 里 grep
  jarscan.py who <ID...|ids.json>            哪些数据文件点名了这些物品（含 pack/kubejs/data，排除进度和标签）
  jarscan.py nbt <ID...|ids.json>            哪些结构 NBT 里出现这些物品
  jarscan.py fields <ID...|ids.json>         哪些类用了对应的大写字段名或驼峰类名（注册、渲染、数据生成类已滤掉）

字符串引用用 coderefs.py；只扫字符串会漏字段引用，所以两个都要看。
"""
import collections
import glob
import gzip
import io
import json
import re
import sys
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
JARS = sorted(glob.glob(str(ROOT / 'test-server/mods/*.jar')))
NOISE = re.compile(r'^(Mod|LC)?(Items?|Blocks?|ItemsRegistry|BlockRegistry|ItemRegistry|ModCreative.*|CreativeTab.*|.*Tabs?|ModGroup|ClientProxy|Client.*|.*Renderer.*|.*Model.*|.*Lang.*|.*Datagen.*|.*Provider)$')


def entries(z, label, depth=0):
    for name in z.namelist():
        if name.endswith('.jar') and depth < 2:
            yield from entries(zipfile.ZipFile(io.BytesIO(z.read(name))), label, depth + 1)
        else:
            yield label, name, z


def read(z, name):
    data = z.read(name)
    if name.endswith('.nbt'):
        try:
            return gzip.decompress(data)
        except OSError:
            pass
    return data


def all_entries():
    for jar in JARS:
        yield from entries(zipfile.ZipFile(jar), Path(jar).name)


def ids(args):
    return json.load(open(args[0])) if args[0].endswith('.json') else args


def text(args):
    rx = re.compile(args[0].encode())
    path = re.compile(args[1]) if len(args) > 1 else None
    limit = int(args[2]) if len(args) > 2 else 14
    found = 0
    for label, name, z in all_entries():
        if not name.endswith(('.json', '.nbt', '.toml', '.mcmeta')) or (name.startswith('assets/') and '/lang/' in name):
            continue
        if path and not path.search(name):
            continue
        body = read(z, name)
        m = rx.search(body)
        if m:
            print(label[:26], name, body[max(0, m.start() - 60):m.end() + 80].replace(b'\n', b' ').decode('utf8', 'ignore')[:190])
            found += 1
            if found >= limit:
                break
    print('共', found)


def who(args):
    docs = [(name, read(z, name).decode('utf8', 'ignore')) for _, name, z in all_entries()
            if name.startswith('data/') and name.endswith('.json') and '/advancement' not in name and '/tags/' not in name]
    docs += [(str(p.relative_to(ROOT)), p.read_text(errors='ignore')) for p in (ROOT / 'pack/kubejs/data').rglob('*.json')]
    for item in ids(args):
        pat = f'"{item}"'
        hit = [n for n, t in docs if pat in t and not n.endswith(item.split(':')[1] + '.json')]
        print(item, len(hit), hit[:6])


def nbt(args):
    want = {i: i.encode() for i in ids(args)}
    hits = collections.defaultdict(set)
    for _, name, z in all_entries():
        if name.endswith('.nbt') and 'structure' in name:
            body = read(z, name)
            for item, key in want.items():
                if key in body:
                    hits[item].add(name.split('/')[1] + '/' + name.split('/')[-1])
    for item in want:
        print(item, len(hits[item]), sorted(hits[item])[:4])


def fields(args):
    want = ids(args)
    res = collections.defaultdict(set)
    for jar in JARS:
        z = zipfile.ZipFile(jar)
        names = z.namelist()
        spaces = {n.split('/')[1] for n in names if n.startswith(('assets/', 'data/')) and n.count('/') > 1}
        hit = [i for i in want if i.split(':')[0] in spaces]
        if not hit:
            continue
        blobs = [(n, z.read(n)) for n in names if n.endswith('.class')]
        for item in hit:
            short = item.split(':')[1]
            keys = (short.upper().encode(), ''.join(p.title() for p in short.split('_')).encode())
            for n, b in blobs:
                cls = n.rsplit('/', 1)[-1][:-6]
                if any(k in b for k in keys) and not NOISE.search(cls):
                    res[item].add(cls)
    for item in want:
        print(item, sorted(res[item])[:8])


if __name__ == '__main__':
    if len(sys.argv) < 3 or sys.argv[1] not in ('text', 'who', 'nbt', 'fields'):
        sys.exit(__doc__)
    {'text': text, 'who': who, 'nbt': nbt, 'fields': fields}[sys.argv[1]](sys.argv[2:])
