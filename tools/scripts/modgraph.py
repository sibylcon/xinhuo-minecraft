#!/usr/bin/env python3
"""X0 模组图谱（只读，不起服）：从 jar 和 pack 读全部配方、掉落，算模组之间的材料关系。

结论写 tools/reports/modgraph/graph.json，python3 tools/scripts/modgraph.py 打印摘要。
配方按 pack 的 removed 与覆盖处理；标签按注册表快照展开；jar 内嵌 jar 不读。
"""
import collections
import glob
import json
import re
import zipfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/modgraph/graph.json'
ID = re.compile(r'^[a-z0-9_.-]+:[a-z0-9_./-]+$')
DECOR = re.compile(r'^(mcw|createdeco|handcrafted|another_furniture|copycats|supplementaries$|botanypots)')
explicit_tags = True
SKIP_TYPE = re.compile(r'cutting|crushing|milling|sawing|smelting|blasting|smoking|campfire|splashing|haunting|'
                       r'recycling|crusher|sawmill|bottling|emptying|filling|pressing|enriching|injecting')
LINES = {
    '科技': 'create mekanism mekanismgenerators ae2 appmek immersiveengineering createaddition createdieselgenerators '
            'createoreexcavation create_connected create_enchantment_industry create_dragons_plus'.split(),
    '魔法': 'ars_nouveau ars_additions irons_spellbooks apothic_enchanting'.split(),
    '战斗': 'cataclysm mowziesmobs twilightforest undergarden born_in_chaos_v1 apotheosis relics artifacts'.split(),
    '农业': 'farmersdelight culturaldelights brewinandchewin vinery herbalbrews oceansdelight butchery tide '
            'productivebees cookingforblockheads naturalist'.split(),
}
LINE_OF = {m: k for k, v in LINES.items() for m in v}
KEYS_OUT = ('result', 'results', 'output', 'outputs', 'output_item', 'output_items', 'mainOutput', 'secondaryOutput')


def ids_in(node, tags, found):
    """收集一段配方 JSON 里出现的物品；tag 展开成成员。"""
    if isinstance(node, dict):
        for key, value in node.items():
            if key in ('item', 'id', 'ingredient') and isinstance(value, str) and ID.match(value):
                found.add(value)
            elif key == 'tag' and isinstance(value, str):
                # 标签是「任选其一」，只算同一模组的材料标签，玻璃、木棒这类通用替代不算联动
                if explicit_tags and len({m.split(':')[0] for m in tags.get(value, [])}) == 1:
                    found.update(tags.get(value, []))
            else:
                ids_in(value, tags, found)
    elif isinstance(node, list):
        for value in node:
            ids_in(value, tags, found)


def parse_recipe(obj, tags):
    outs, ins = set(), set()
    for key, value in obj.items():
        if key in KEYS_OUT:
            if isinstance(value, str) and ID.match(value):
                outs.add(value)
            else:
                ids_in(value, tags, outs)
        elif key not in ('type', 'neoforge:conditions', 'conditions', 'group', 'category', 'pattern'):
            ids_in(value, tags, ins)
    return ins, outs


def loot_items(node, found):
    if isinstance(node, dict):
        if node.get('type') in ('minecraft:item', 'item') and isinstance(node.get('name'), str):
            found.add(node['name'])
        for value in node.values():
            loot_items(value, found)
    elif isinstance(node, list):
        for value in node:
            loot_items(value, found)


def load_sources():
    jars = sorted(glob.glob(str(ROOT / 'test-server/mods/*.jar')))
    jars.append(str(ROOT / 'tools/client-test/versions/1.21.1/1.21.1.jar'))
    for jar in jars:
        with zipfile.ZipFile(jar) as z:
            for name in z.namelist():
                if name.startswith('data/') and name.endswith('.json'):
                    yield name, z.read(name)
    base = ROOT / 'pack/kubejs'
    for path in (base / 'data').rglob('*.json'):
        yield 'data/' + str(path.relative_to(base / 'data')), path.read_bytes()


def main():
    snap = json.load(open(ROOT / 'tools/reports/registry/snapshot.json'))
    raw_tags = snap['tags']['items']
    tags = {k: [x for x in v if isinstance(x, str) and not x.startswith('#')] for k, v in raw_tags.items()} \
        if isinstance(raw_tags, dict) else {}
    items = set(snap['registries']['items'])
    catalog = json.load(open(ROOT / 'pack/kubejs/config/liandong_recipes.json'))
    removed = set(catalog['removed'])
    bosses = json.load(open(ROOT / 'pack/kubejs/config/liandong_menu.json'))['bosses']

    recipes, loots = {}, {}
    for name, body in load_sources():
        m = re.match(r'data/([^/]+)/(recipe|recipes|loot_table)/(.+)\.json$', name)
        if not m:
            continue
        try:
            obj = json.loads(body)
        except ValueError:
            continue
        rid = m.group(1) + ':' + m.group(3)
        (loots if m.group(2) == 'loot_table' else recipes)[rid] = obj
    for rid, obj in catalog['recipes'].items():
        recipes[rid] = obj
    for rid in removed:
        recipes.pop(rid, None)

    mod = lambda i: i.split(':')[0]
    edges = collections.Counter()              # (产物模组, 原料模组) → 配方数
    used_by = collections.defaultdict(set)     # 物品 → 用它的产物模组
    made_by = collections.defaultdict(set)     # 物品 → 配方类型
    uses = collections.Counter()
    matrix = collections.defaultdict(collections.Counter)  # 线与线之间的真实配方
    for rid, obj in recipes.items():
        if not isinstance(obj, dict):
            continue
        ins, outs = parse_recipe(obj, tags)
        ins, outs = ins & items, outs & items
        rtype = str(obj.get('type', ''))
        for o in outs:
            made_by[o].add(rtype)
        for i in ins:
            uses[i] += 1
        if SKIP_TYPE.search(rtype):
            continue
        for i in ins:
            for o in outs:
                if mod(o) != mod(i):
                    used_by[i].add(mod(o))
                    edges[(mod(o), mod(i))] += 1
                    a, b = LINE_OF.get(mod(o)), LINE_OF.get(mod(i))
                    if a and b and a != b:
                        matrix[a + '要' + b][i + ' → ' + o] += 1

    drops = {}
    for boss in bosses:
        ns, path = boss.split(':')
        found = set()
        for rid in (ns + ':entities/' + path, 'liandong:boss/' + path):
            if rid in loots:
                loot_items(loots[rid], found)
        drops[boss] = sorted(found)
    droppers = collections.defaultdict(list)
    for boss, got in drops.items():
        for i in got:
            droppers[i].append(boss)

    loot_all = set()
    for obj in loots.values():
        loot_items(obj, loot_all)
    # 只有首领掉、别的路拿不到，也没有配方用它：打完没去处的东西
    dead_boss = sorted(i for i in droppers if not uses[i] and i not in made_by and mod(i) != 'minecraft')
    hubs = sorted(((len(v), k) for k, v in used_by.items() if not DECOR.match(mod(k))), reverse=True)
    mods = collections.Counter()
    for (a, b), n in edges.items():
        if not DECOR.match(a) and not DECOR.match(b) and b != 'minecraft' and a != 'minecraft':
            mods[(a, b)] = n

    OUT.parent.mkdir(parents=True, exist_ok=True)
    json.dump({'recipes': len(recipes), 'loot_tables': len(loots), 'mod_edges': [[a, b, n] for (a, b), n in mods.most_common()],
               'hubs': [[k, n, sorted(used_by[k])] for n, k in hubs[:300]], 'boss_drops': drops, 'boss_drop_no_use': dead_boss,
               'item_uses': uses.most_common(2000), 'lines': {k: sorted(v) for k, v in matrix.items()}}, open(OUT, 'w'), ensure_ascii=False, indent=0)
    print('配方', len(recipes), '掉落表', len(loots), '跨模组边', len(mods), '无去处的首领掉落', len(dead_boss))


if __name__ == '__main__':
    main()
