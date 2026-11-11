#!/usr/bin/env python3
"""叠加体检（只读，几秒）：查「多个模组叠在一起」才出现的问题，资料库按单模组整理看不到这些。

11-08 起因：发酵蜘蛛眼（台账早写着 12 个方向在用、来路窄）和末影人被 Born in Chaos 全群系权重稀释，
都是资料里有、没人拿来算，等用户撞上才修。台账要当体检用，不是做完放着。

查六类：
  ① 刷怪占比：每个群系最终刷怪表（tools/reports/costaudit/spawndump.json，scenario.py spawndump 导出）对比原版，
     原版怪被冲淡多少、原版不刷怪的地方（蘑菇岛、深暗之域、主城）现在刷不刷。
  ② 掉落供给：被冲淡的原版怪 × 它掉的抢手材料（台账跨方向 ≥5 或我们循环在要）× 有没有别的可续来源。
  ③ 循环需求：每日订单、淬炼、纪元钥匙、岛上专卖要的东西，必须有可续来源（不能只靠首领/结构箱子）。
  ④ 配方冲突：同一个摆法（含标签展开后能同时满足）出两个不同产物，玩家只能拿到其中一个。
  ⑤ 一步套利：从系统商店买原料、一步合成后卖给系统商店，能稳赚。
  ⑥ 代码刷怪底账（V8）：入侵、波次、首领召唤、刷怪笼这些不进群系表的路，读 world_ledger.json 认得；
     底账缺失或记为疑似漏洞就报，明细按模组列进报告。
每条问题要么改掉，要么写进 tools/scripts/overlay_known.json（写清理由与来源），否则 datacheck 不通过。
用法：python3 tools/scripts/overlaycheck.py [--all] ；datacheck.py 自动调用。
"""
import collections
import json
import re
import sys
import zipfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import registry_static as RS  # noqa: E402

ROOT = Path(__file__).resolve().parents[2]
COST = ROOT / 'tools/reports/costaudit'
KNOWN = ROOT / 'tools/scripts/overlay_known.json'
OUT = ROOT / 'tools/reports/overlay/overlay.json'
DOC = ROOT / 'tools/reports/overlay/overlay.md'
CFG = ROOT / 'pack/kubejs/config'
PACK_DATA = ROOT / 'pack/kubejs/data'

HOT_CROSS = 5          # 台账「跨方向」≥ 这个数算抢手材料
DILUTE = 0.5           # 原版怪占比掉到原版的这个比例以下算被冲淡
# 原版不刷敌对怪、玩家拿来当安全区的群系
SAFE_BIOMES = ['minecraft:mushroom_fields', 'minecraft:deep_dark']
# 「可续」来源：能一直刷/种/造出来的
RENEW_HOW = ('种植', '生物产出', '机制', '配方', '世界方块掉落', '商店', '交互')


def load_json(p):
    return json.loads(Path(p).read_text())


# ---------- 底表 ----------
def ledger():
    full = {e['id']: e for e in load_json(COST / 'full.json')}
    uses = load_json(COST / 'uses.json')
    dump = load_json(COST / 'x4dump.json')
    return full, uses, dump


WANT = re.compile(r'^data/[^/]+/(loot_tables?/(entities|chests)/|recipes?/).+\.json$')
_FILES = {}


def data_files(prefix='data/'):
    """原版+neoforge+全部模组 jar，再叠 pack/kubejs/data；同路径后者覆盖前者。只收实体战利品表和配方。返回 {内部路径: json}。"""
    if not _FILES:
        for _, inner, reader in RS.iter_files(only=('data/',)):
            if WANT.match(inner):
                d = RS.parse_json(reader())
                if d is not None:
                    _FILES[inner] = d
        for p in PACK_DATA.rglob('*.json'):
            inner = 'data/' + str(p.relative_to(PACK_DATA))
            if WANT.match(inner):
                try:
                    _FILES[inner] = json.loads(p.read_text())
                except ValueError:
                    pass
    return _FILES


def item_names(obj, acc):
    if isinstance(obj, dict):
        if obj.get('type') in ('minecraft:item', 'item') and isinstance(obj.get('name'), str):
            acc.add(obj['name'])
        for v in obj.values():
            item_names(v, acc)
    elif isinstance(obj, list):
        for v in obj:
            item_names(v, acc)
    return acc


def entity_drops():
    """实体 → 战利品表里出现的物品。"""
    drops = {}
    pat = re.compile(r'^data/([^/]+)/loot_tables?/entities/(.+)\.json$')
    for inner, d in data_files('data/').items():
        m = pat.match(inner)
        if m:
            drops[m.group(1) + ':' + m.group(2)] = item_names(d, set())
    return drops


# ---------- ① 刷怪占比 ----------
def vanilla_spawns():
    out = {}
    with zipfile.ZipFile(RS.VANILLA) as z:
        for n in z.namelist():
            m = re.match(r'^data/minecraft/worldgen/biome/(.+)\.json$', n)
            if m:
                d = json.loads(z.read(n))
                out['minecraft:' + m.group(1)] = {c.upper(): [[s['type'], s['weight']] for s in v]
                                                  for c, v in d.get('spawners', {}).items() if v}
    return out


def shares(rows):
    tot = sum(r[1] for r in rows) or 1
    acc = collections.Counter()
    for r in rows:
        acc[r[0]] += r[1] / tot
    return acc


def check_spawns(problems, report):
    p = COST / 'spawndump.json'
    if not p.exists():
        problems.append(('spawn', '缺 spawndump.json', '先跑 python3 tools/scripts/scenario.py spawndump 并拷到 ' + str(p.relative_to(ROOT))))
        return {}
    final = load_json(p)['biomes']
    van = vanilla_spawns()
    table, diluted = [], collections.defaultdict(list)
    for biome, cats in sorted(van.items()):
        if biome not in final:
            continue
        v = shares(cats.get('MONSTER', []))
        f = shares(final[biome].get('MONSTER', []))
        for ent, vs in v.items():
            if vs < 0.01:
                continue
            fs = f.get(ent, 0.0)
            if fs < vs * DILUTE:
                diluted[ent].append((biome, vs, fs))
        new = sorted(((e, s) for e, s in f.items() if not e.startswith('minecraft:')), key=lambda x: -x[1])
        table.append({'群系': biome, '原版怪': {e: round(s, 4) for e, s in v.items()},
                      '现在': {e: round(s, 4) for e, s in f.most_common()},
                      '模组怪合计': round(sum(s for _, s in new), 4)})
    for b in SAFE_BIOMES:
        # 按「群系|怪」逐只记，known 只放过写明理由的那只，新加的怪仍会报
        for e, s in shares(final.get(b, {}).get('MONSTER', [])).most_common():
            problems.append((f'spawn-safe:{b}|{e}', f'{b} 原版不刷敌对怪，现在刷 {e}（占 {s:.0%}）', '玩家当安全区的地方被加了怪'))
    hub = final.get('liandong:hub', {}).get('MONSTER', [])
    cfg = load_json(CFG / 'liandong_spawn_safety.json')
    if hub and 'liandong:hub' not in cfg.get('safe_dimensions', []):
        problems.append(('spawn-safe:liandong:hub', '主城群系有怪物表且没进 safe_dimensions', '主城楼里暗处会刷怪'))
    # 关键刷怪点：原版玩家专门去刷某种怪的群系
    for ent, hits in sorted(diluted.items()):
        worst = sorted(hits, key=lambda h: h[2] / h[1])
        report.setdefault('被冲淡', {})[ent] = [{'群系': b, '原版': round(vs, 4), '现在': round(fs, 4)} for b, vs, fs in worst]
    report['群系表'] = table
    return diluted


# ---------- ② 掉落供给 ----------
def check_drops(problems, report, diluted, full, uses, drops, loop_items):
    rec_ty = {}
    for r in ledger_cache['dump']['recipes']:
        rec_ty[r['id']] = r['ty']
    droppers = collections.defaultdict(set)
    for ent, items in drops.items():
        for it in items:
            droppers[it].add(ent)
    rows = []
    for ent, hits in diluted.items():
        # 只看在它的主场被冲淡（原版占比最高的那几个群系）
        main = max(hits, key=lambda h: h[1])
        for it in sorted(drops.get(ent, ())):
            e = full.get(it)
            if not e:
                continue
            hot = e.get('cross', 0) >= HOT_CROSS or it in loop_items
            if not hot:
                continue
            others = sorted(d for d in droppers[it] if d != ent and d not in diluted)
            made = [m for m in uses.get(it, {}).get('made', []) if not m.startswith(it.split(':')[0] + ':' + it.split(':')[1] + '_from_block')]
            machine = sorted({rec_ty.get(m, '?') for m in made if rec_ty.get(m, '').split(':')[0] != 'minecraft'})
            rows.append({'怪': ent, '材料': it, '跨方向': e.get('cross', 0), '循环在要': it in loop_items,
                         '主场': main[0], '原版占比': round(main[1], 4), '现在': round(main[2], 4),
                         '没被冲淡的其他掉落怪': others[:6], '机器/蜜蜂产出': machine[:6]})
            if not others and not machine:
                problems.append((f'drop:{ent}:{it}', f'{it}（跨 {e.get("cross", 0)} 方向）几乎只靠 {ent}，'
                                 f'它在{main[0]}从 {main[1]:.1%} 掉到 {main[2]:.1%}', '没有机器/蜜蜂/其他怪补'))
    report['掉落供给'] = sorted(rows, key=lambda r: (-r['跨方向'], r['材料']))


# ---------- ③ 循环需求 ----------
def loop_demand():
    """我们自己的循环反复要的东西 → 用在哪。"""
    need = collections.defaultdict(set)
    eco = load_json(CFG / 'liandong_economy.json')
    for k, o in eco.get('orders', {}).items():
        need[o['item']].add('每日订单 ' + k)
    q = load_json(CFG / 'liandong_quench.json')
    for i, s in enumerate(q.get('steps', [])):
        if s.get('material'):
            need[s['material']].add(f'淬炼 +{i + 1}')
    ep = load_json(CFG / 'liandong_epoch.json')
    for k in ep.get('key', []):
        need[k['id']].add('纪元钥匙')
    return need


def renewable(full, dump, drops):
    """可续物品集合（不动点）：能种/养/挖/机制产出的底料，自然刷新的怪的掉落，再由配方往上推。
    另给「靠探索」集合：结构箱子能开到的（世界无限，探索本身就是循环）。"""
    spawning = set()
    sp = COST / 'spawndump.json'
    if sp.exists():
        for cats in load_json(sp)['biomes'].values():
            for rows in cats.values():
                spawning.update(r[0] for r in rows)
    R = {i for i, e in full.items()
         if e.get('shop') or not e.get('how', '').startswith(('战利品', '不可得', '配方', '代码战利品'))}
    # Apotheosis：词缀装备与宝石由所有怪按代码掉落（模组机制），分解台把它们拆成材料
    for inner, d in data_files().items():
        if d.get('type') == 'apotheosis:salvaging' and isinstance(d.get('input'), dict) \
                and d['input'].get('type') in ('apotheosis:affix', 'apotheosis:gem'):
            R.update(o['stack']['id'] for o in d.get('outputs', []))
    for ent, items in drops.items():
        if ent in spawning:
            R |= items
    explore = set()
    for inner, d in data_files().items():
        if re.match(r'^data/[^/]+/loot_tables?/chests/', inner):
            item_names(d, explore)
    ing = [set(x.split(' ')) if x else set() for x in dump['ingredients']]
    recs = [(r['o'], [ing[int(i)] for i in r['i']]) for r in dump['recipes'] if r.get('o') and r['i']]
    # 机器配方的原料没进底表（序列组装、冶金灌注等 i 为空）：按「机器能出就可续」算，只做下限判断
    R.update(r['o'] for r in dump['recipes'] if r.get('o') and not r['i'] and r['ty'] != 'minecraft:crafting')
    changed = True
    while changed:
        changed = False
        for o, ins in recs:
            if o not in R and all(x & R for x in ins):
                R.add(o)
                changed = True
    return R, explore, spawning


def check_loops(problems, report, full, need, drops, dump):
    R, explore, _ = renewable(full, dump, drops)
    rows = []
    for it, where in sorted(need.items()):
        e = full.get(it)
        if not e:
            problems.append((f'loop:{it}', f'{it} 不在台账', '、'.join(sorted(where))))
            continue
        tier = '可续' if it in R else ('靠探索' if it in explore else '不可续')
        rows.append({'物品': it, '用在': sorted(where), '台账来源': e.get('how', ''), '供给': tier})
        if tier == '不可续':
            problems.append((f'loop:{it}', f'{it} 被循环反复要（{"、".join(sorted(where))}），只能从首领/一次性来源拿', '没有可续来源'))
    report['循环需求'] = rows
    report['可续物品数'] = len(R)


# ---------- ④ 配方冲突 ----------
def check_conflicts(problems, report, dump):
    alive = {r['id']: r for r in dump['recipes'] if r['ty'] == 'minecraft:crafting'}
    tags = collections.defaultdict(set)
    for it in dump['items']:
        for t in it.get('t', []):
            tags[t].add(it['id'])
    real_items = {it['id'] for it in dump['items']}

    def ing_set(ing):
        if isinstance(ing, list):
            s = set()
            for x in ing:
                s |= ing_set(x)
            return s
        if isinstance(ing, dict):
            if 'item' in ing:
                return {ing['item']} if ing['item'] in real_items else set()
            if 'tag' in ing:
                return set(tags.get(ing['tag'], ()))
            if 'items' in ing:  # neoforge:compound 等
                return ing_set(ing['items'])
            if 'children' in ing:
                return ing_set(ing['children'])
        if isinstance(ing, str):
            return set(tags.get(ing[1:], ())) if ing.startswith('#') else ({ing} if ing in real_items else set())
        return set()

    def out_id(d):
        r = d.get('result')
        if isinstance(r, dict):
            return r.get('id') or r.get('item')
        return r if isinstance(r, str) else None

    grids = {}
    pat = re.compile(r'^data/([^/]+)/recipes?/(.+)\.json$')
    for inner, d in data_files('data/').items():
        m = pat.match(inner)
        if not m or not isinstance(d, dict):
            continue
        rid = m.group(1) + ':' + m.group(2)
        if rid not in alive or d.get('type') not in ('minecraft:crafting_shaped', 'minecraft:crafting_shapeless'):
            continue
        o = out_id(d)
        if not o:
            continue
        try:
            if d['type'] == 'minecraft:crafting_shaped':
                rows = d['pattern']
                key = {k: frozenset(ing_set(v)) for k, v in d['key'].items()}
                grid = tuple(tuple(key.get(c) if c != ' ' else None for c in row) for row in rows)
                if any(c is not None and not c for row in grid for c in row):
                    continue  # 有空标签，配方本身不可用
                grids[rid] = ('S', grid, o)
            else:
                ings = [frozenset(ing_set(x)) for x in d['ingredients']]
                if any(not s for s in ings):
                    continue
                grids[rid] = ('L', tuple(ings), o)
        except (KeyError, TypeError):
            continue

    # 包里 liandong_recipes.json 的删改（10_recipes.js 按它 remove / custom）
    cat = load_json(ROOT / 'pack/kubejs/config/liandong_recipes.json')
    for rid in cat.get('removed', []):
        grids.pop(rid, None)
    for rid, d in cat.get('recipes', {}).items():
        t = d.get('type')
        o = out_id(d)
        if t == 'minecraft:crafting_shaped' and o:
            key = {k: frozenset(ing_set(v)) for k, v in d['key'].items()}
            grids[rid] = ('S', tuple(tuple(key.get(c) if c != ' ' else None for c in row) for row in d['pattern']), o)
        elif t == 'minecraft:crafting_shapeless' and o:
            grids[rid] = ('L', tuple(frozenset(ing_set(x)) for x in d['ingredients']), o)

    def mirror(g):
        return tuple(tuple(reversed(r)) for r in g)

    def shaped_hit(a, b):
        if len(a) != len(b) or any(len(x) != len(y) for x, y in zip(a, b)):
            return False
        for ra, rb in zip(a, b):
            for x, y in zip(ra, rb):
                if (x is None) != (y is None):
                    return False
                if x is not None and not (x & y):
                    return False
        return True

    def shapeless_hit(a, b):
        if len(a) != len(b):
            return False
        # 贪心不严谨，规模小，用回溯匹配
        used = [False] * len(b)

        def go(i):
            if i == len(a):
                return True
            for j in range(len(b)):
                if not used[j] and a[i] & b[j]:
                    used[j] = True
                    if go(i + 1):
                        return True
                    used[j] = False
            return False
        return go(0)

    # 倒排：按第一个非空格子的物品分桶，只比可能撞上的配方
    def first_cell(kind, g):
        if kind == 'S':
            for row in g:
                for c in row:
                    if c is not None:
                        return c
        return frozenset().union(*g)

    def variants(rid):
        kind, g, o = grids[rid]
        if kind == 'S':
            yield kind, g, o
            m = mirror(g)
            if m != g:
                yield kind, m, o
        else:
            yield kind, g, o

    index = collections.defaultdict(set)
    for rid, (kind, g, o) in grids.items():
        for k2, g2, _ in variants(rid):
            for it in first_cell(k2, g2):
                index[(k2, it)].add(rid)
    pairs = {}
    for ra in sorted(grids):
        ka, ga, oa = grids[ra]
        cand = set()
        for it in first_cell(ka, ga):
            cand |= index.get((ka, it), set())
        for rb in cand:
            if rb <= ra:
                continue
            kb, _, ob = grids[rb]
            if oa == ob or (ra, rb) in pairs:
                continue
            for _, gb, _ in variants(rb):
                if (shaped_hit(ga, gb) if ka == 'S' else shapeless_hit(ga, gb)):
                    pairs[(ra, rb)] = (oa, ob)
                    break
    # 按「产物对的模组」归组，同一对模组的木材变体只报一条
    groups = collections.defaultdict(list)
    for (ra, rb), (oa, ob) in sorted(pairs.items()):
        groups[tuple(sorted((oa.split(':')[0] + ':' + re.sub(r'(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|crimson|warped|'
                                                         r'twilight_oak|canopy|dark|time|transformation|mining|sorting|vangrove)_', '', oa.split(':')[1]),
                                ob.split(':')[0] + ':' + re.sub(r'(oak|spruce|birch|jungle|acacia|dark_oak|mangrove|cherry|bamboo|crimson|warped|'
                                                         r'twilight_oak|canopy|dark|time|transformation|mining|sorting|vangrove)_', '', ob.split(':')[1]))))].append([ra, oa, rb, ob])
    rows = [{'产物对': list(k), '配方对数': len(v), '例': v[0]} for k, v in sorted(groups.items())]
    for r in rows:
        ra, oa, rb, ob = r['例']
        more = f'（同类 {r["配方对数"]} 对）' if r['配方对数'] > 1 else ''
        problems.append(('recipe:' + '|'.join(r['产物对']), f'{ra}→{oa} 与 {rb}→{ob} 摆法相同{more}', '工作台只出其中一个'))
    report['配方冲突'] = rows


# ---------- ⑤ 一步套利 ----------
def buy_costs(eco):
    """系统商店 + 六岛专卖的主城买入价（铜/个），同一物品取最便宜的来源。"""
    costs, src = {}, {}
    for o in eco['system']['buy'].values():
        p = o['cost'] / o['count']
        if p < costs.get(o['item'], 1e9):
            costs[o['item']], src[o['item']] = p, '系统商店'
    for isle, c in eco.get('island', {}).items():
        for o in c.get('goods', {}).values():
            p = o['cost'] / o['count']
            if p < costs.get(o['item'], 1e9):
                costs[o['item']], src[o['item']] = p, '岛店 ' + isle
    return costs, src


def order_pays(eco):
    """委托每件铜收入；同一物品多单取最高。委托经验不在本检查里算。"""
    pay = {}
    for o in eco.get('orders', {}).values():
        p = o['pay'] / o['count']
        if p > pay.get(o['item'], -1):
            pay[o['item']] = p
    return pay


def check_arbitrage(problems, report, dump):
    eco = load_json(CFG / 'liandong_economy.json')
    buy, buy_src = buy_costs(eco)
    sell = {o['item']: o['pay'] / o['count'] for o in eco['system']['sell'].values()}
    order = order_pays(eco)
    ing = dump['ingredients']
    rows = []

    def material_cost(r):
        cost = 0.0
        for idx in r['i']:
            opts = [buy[x] for x in ing[int(idx)].split(' ') if x in buy]
            if not opts:
                return None
            cost += min(opts)
        return cost

    for r in dump['recipes']:
        o = r.get('o')
        if not r['i'] or (o not in sell and o not in order):
            continue
        cost = material_cost(r)
        if cost is None:
            continue
        n = r.get('n', 1)
        if o in sell and cost < sell[o] * n:
            rows.append({'配方': r['id'], '产物': o, '成本': round(cost, 3), '卖价': round(sell[o] * n, 3)})
            problems.append(('arb:' + r['id'], f'买原料 {cost:.2f} 铜合成 {o} 卖 {sell[o] * n:.2f} 铜', '系统商店/岛店能刷钱'))
        if o in order and cost < order[o] * n:
            problems.append(('arb:order:' + r['id'], f'买原料 {cost:.2f} 铜合成 {o} 交委托得 {order[o] * n:.2f} 铜', '买来交委托能赚'))
    for it in set(buy) & set(sell):
        if sell[it] >= buy[it]:
            problems.append(('arb:direct:' + it, f'{it} 买 {buy[it]:.2f}（{buy_src[it]}）卖 {sell[it]:.2f}', '直接倒卖'))
    for it in set(buy) & set(order):
        if order[it] > buy[it]:
            problems.append(('arb:order-direct:' + it, f'{it} 买 {buy[it]:.2f}（{buy_src[it]}）交委托 {order[it]:.2f}', '买来直接交委托'))
    report['套利'] = rows


# ---------- ⑥ 代码刷怪底账（V8） ----------
WORLD_LEDGER = ROOT / 'tools/scripts/world_ledger.json'


def check_spawn_ledger(problems, report):
    """读 V8 底账里的代码刷怪：入侵、波次、首领召唤、刷怪笼这些不进群系表的路也认得。
    群系刷怪表仍在 ① 按 spawndump 判，这里不重复；只把「表外凭空多出的怪」和底账缺失摆到台面。"""
    if not WORLD_LEDGER.exists():
        problems.append(('spawn-ledger', '缺 world_ledger.json', '代码刷怪无处核；先跑 tools/reports/v8/build_world_ledger.py'))
        return
    rows = [r for r in load_json(WORLD_LEDGER)['行'] if r.get('通道') == '刷怪']
    mods = collections.defaultdict(lambda: collections.Counter())
    for r in rows:
        mods[r['模组']][r['结论']] += 1
    report['代码刷怪'] = {m: dict(c) for m, c in sorted(mods.items())}
    report['代码刷怪说明'] = '按模组统计 V8 底账 刷怪 通道；群系表外的怪（召唤/波次/刷怪笼）看这里，明细见 world_ledger.json。'
    for r in rows:
        if r.get('结论') == '疑似漏洞':
            problems.append((f"spawn-ledger:{r['模组']}|{r['来源']}",
                             f"底账记为疑似漏洞：{r['模组']} {r['来源']}", r.get('理由', '')[:80]))


ledger_cache = {}


def run():
    full, uses, dump = ledger()
    ledger_cache['dump'] = dump
    known = load_json(KNOWN) if KNOWN.exists() else {}
    problems, report = [], {}
    drops = entity_drops()
    need = loop_demand()
    diluted = check_spawns(problems, report)
    check_drops(problems, report, diluted, full, uses, drops, set(need))
    check_loops(problems, report, full, need, drops, dump)
    check_conflicts(problems, report, dump)
    check_arbitrage(problems, report, dump)
    check_spawn_ledger(problems, report)
    new = [p for p in problems if p[0] not in known]
    stale = [k for k in known if k not in {p[0] for p in problems}]
    report['问题'] = [{'键': k, '问题': a, '影响': b, '已记录': k in known, '理由': known.get(k, '')} for k, a, b in problems]
    report['过期记录'] = stale
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=1))
    return problems, new, stale, report


def main():
    problems, new, stale, report = run()
    print(f'叠加体检：问题 {len(problems)} 项，未记录 {len(new)} 项，过期记录 {len(stale)} 项 → {OUT.relative_to(ROOT)}')
    show = problems if '--all' in sys.argv else new
    for k, a, b in show[:60]:
        print(f'  ✗ [{k.split(":")[0]}] {a}；{b}')
    for k in stale:
        print('  · 过期记录（问题已不在，删掉）：' + k)
    return 1 if new or stale else 0


if __name__ == '__main__':
    sys.exit(main())
