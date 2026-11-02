#!/usr/bin/env python3
"""X4：在全部 jar（含 jarjar）的 class 常量池里找物品被哪些代码引用，给 fullaudit 的来源判定当证据。
只看常量池里的完整字符串（NAME、name、ns:name、camelCase），不做子串匹配；引用只说明代码碰过它，产出与否由 fullaudit_rules 判定。
用法：python3 coderefs.py <物品ID列表.json>，产物 tools/reports/costaudit/coderefs.json。"""
import glob, io, json, os, re, struct, sys, zipfile

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
OUT = os.path.join(ROOT, 'tools/reports/costaudit/coderefs.json')
# 注册表、创造栏、数据生成、渲染类碰到物品不算证据
SKIP = re.compile(r'(Items?|Blocks?|Regist\w*|Tabs?|CreativeTab\w*|Init\w*|Provider|Lang\w*|Datagen\w*|Renderer\w*|Models?|Layer\w*|Screen\w*|Compat\w*|Plugin\w*|Documentation\w*|Manual\w*|Sounds?\w*|Names?|Ids?|Keys?|Tags?|Text)(\$\w*)?\.class$|/client/|/datagen/|/data/|/compat/|/integration/|/mixin/|gametest|TestPlots?', re.I)


def utf8s(b):
    if b[:4] != b'\xca\xfe\xba\xbe':
        return ()
    n = struct.unpack('>H', b[8:10])[0]
    p, i, out = 10, 1, []
    size = {7: 3, 8: 3, 16: 3, 19: 3, 20: 3, 3: 5, 4: 5, 9: 5, 10: 5, 11: 5, 12: 5, 17: 5, 18: 5, 5: 9, 6: 9, 15: 4}
    while i < n:
        t = b[p]
        if t == 1:
            l = struct.unpack('>H', b[p + 1:p + 3])[0]
            out.append(b[p + 3:p + 3 + l])
            p += 3 + l
        else:
            p += size[t]
            if t in (5, 6):
                i += 1
        i += 1
    return out


def walk(z, name, want, res, depth=0):
    for n in z.namelist():
        if n.endswith('.jar') and depth < 3:
            walk(zipfile.ZipFile(io.BytesIO(z.read(n))), n, want, res, depth + 1)
        elif n.endswith('.class') and not SKIP.search(n):
            cls = n.rsplit('/', 1)[-1][:-6]
            for s in utf8s(z.read(n)):
                for item in want.get(s, ()):
                    ns, nm = item.split(':')
                    own = cls.lower().replace('$', '')
                    if own.startswith(nm.replace('_', '')):  # 物品自己的类
                        continue
                    res.setdefault(item, set()).add(cls)


def main():
    items = json.load(open(sys.argv[1]))
    want = {}
    for it in items:
        ns, nm = it.split('/')[-1].split(':') if ':' in it.split('/')[-1] else it.split(':')
        ns = it.split(':')[0]
        cam = re.sub(r'_(\w)', lambda m: m.group(1).upper(), nm)
        for k in {nm.upper(), it, nm + '_item' and nm.upper() + '_ITEM', cam} | ({nm} if '_' in nm else set()):
            want.setdefault(k.encode(), set()).add(it)
    res = {}
    for j in glob.glob(os.path.join(ROOT, 'test-server/mods/*.jar')):
        walk(zipfile.ZipFile(j), j, want, res)
    json.dump({k: sorted(v) for k, v in res.items()}, open(OUT, 'w'), ensure_ascii=False, indent=0)
    print(len(items), '物品，有代码引用', len(res))


main()
