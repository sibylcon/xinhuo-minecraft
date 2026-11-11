#!/usr/bin/env python3
"""全量台账（只读）：全部模组、全部真实物品逐个归类，未归类就报错退出。

真实物品与配方来自 tools/scenarios/x4dump.js 的服务端导出（tools/reports/costaudit/x4dump.json）；
静态快照从 models 推物品，会把贴图变体算进去，不能当全集。先跑 `python3 tools/scripts/scenario.py x4dump`，再把 test-server/kubejs/exported/x4dump.json 移到上面路径。
查单个物品用 tools/scripts/auditq.py；加删模组、改配方或标签后要重导，否则脚本打印警告。
结论写 tools/reports/costaudit/full.json，并生成 docs/全量台账.md。人工判定写在 fullaudit_rules.py，这里不夹判定。
"""
import collections
import datetime
import gzip
import json
import re
import sys
import zipfile
from pathlib import Path

import fullaudit_rules as RULES
import reachability as R
import registry_static

ROOT = Path(__file__).resolve().parents[2]
DUMP = ROOT / 'tools/reports/costaudit/x4dump.json'
OUT = ROOT / 'tools/reports/costaudit/full.json'
DOC = ROOT / 'docs/全量台账.md'
IDB = re.compile(rb'[a-z0-9_.-]+:[a-z0-9_./-]+')
MODS = ROOT / 'test-server/mods'
VANILLA = ROOT / 'tools/client-test/versions/1.21.1/1.21.1.jar'


def jars():
    for path in sorted(MODS.glob('*.jar')) + [VANILLA]:
        yield path, zipfile.ZipFile(path)


def nested(zf):
    import io
    for name in zf.namelist():
        if name.startswith('META-INF/jarjar/') and name.endswith('.jar'):
            yield zipfile.ZipFile(io.BytesIO(zf.read(name)))


def mod_ids():
    found = {}
    for path, zf in jars():
        for z in [zf] + list(nested(zf)):
            if 'META-INF/neoforge.mods.toml' in z.namelist():
                text = z.read('META-INF/neoforge.mods.toml').decode('utf8', 'ignore')
                for block in re.split(r'^\s*\[\[', text, flags=re.M):
                    mod = re.search(r'^\s*modId\s*=\s*"([^"]+)"', block, re.M)
                    if mod and block.startswith('mods]]'):
                        found.setdefault(mod.group(1), path.name)
    return found


def mentions():
    """全部 jar 与 pack/kubejs/data 的数据文件里出现过的 ID → 出现在哪类数据；结构 nbt 解压后直接搜字符串。"""
    seen = collections.defaultdict(set)

    def feed(name, raw):
        parts = name.split('/')
        if len(parts) < 3 or parts[0] != 'data':
            return
        kind = parts[2]
        if kind in ('recipe', 'recipes', 'advancement', 'advancements', 'tags', 'patchouli_books', 'guideme'):
            return
        if name.endswith('.nbt'):
            try:
                raw = gzip.decompress(raw)
            except OSError:
                pass
            kind = 'structure'
        elif not name.endswith('.json'):
            return
        if kind.startswith('loot_table'):
            kind = 'loot_block' if len(parts) > 3 and parts[3] == 'blocks' else 'loot'
        for hit in set(IDB.findall(raw)):
            seen[hit.decode()].add(kind)
    for _, zf in jars():
        for z in [zf] + list(nested(zf)):
            for name in z.namelist():
                feed(name, z.read(name) if name.startswith('data/') else b'')
    base = ROOT / 'pack/kubejs/data'
    for path in base.rglob('*'):
        if path.is_file():
            feed('data/' + str(path.relative_to(base)), path.read_bytes())
    return seen


def role_of(row):
    k, tags = set(row['k']), row['t']
    if 'SpawnEggItem' in k:
        return '刷怪蛋'
    if 'ArmorItem' in k:
        return '护甲'
    if k & {'SwordItem', 'DiggerItem', 'TieredItem', 'BowItem', 'CrossbowItem', 'TridentItem', 'ProjectileWeaponItem', 'ShieldItem'} or row.get('tool'):
        return '武器工具'
    if 'BucketItem' in k:
        return '桶'
    if 'SmithingTemplateItem' in k:
        return '锻造模板'
    if row.get('disc'):
        return '唱片'
    if any(t.startswith('curios:') for t in tags):
        return '饰品'
    if 'BlockItem' in k:
        return '方块'
    if 'f' in row or 'PotionItem' in k:
        return '食物药水'
    if row.get('dmg'):
        return '耐久器具'
    return RULES.role_guess(row['id'])


def main():
    dump = json.load(open(DUMP))
    rows = [r for r in dump['items'] if r['id'] != 'minecraft:air']
    items = {r['id'] for r in rows}
    declared = mod_ids()
    namespaces = {i.split(':')[0] for i in items}
    unknown = sorted((set(declared) | namespaces) - set(RULES.DIRECTION))
    if unknown:
        sys.exit(f'模组未归方向：{unknown}')
    tags = collections.defaultdict(set)
    for r in rows:
        for t in r['t']:
            tags[t].add(r['id'])
    res = registry_static.load_resources(['recipe', 'loot_table'])
    base = ROOT / 'pack/kubejs/data'
    for path in base.rglob('*.json'):
        parts = path.relative_to(base).parts
        kind, sub = registry_static.data_kind('/'.join(parts[1:]))
        if kind in res:
            obj = registry_static.parse_json(path.read_bytes())
            if obj is not None:
                res[kind][parts[0] + ':' + sub[:-5]] = obj
    catalog = json.load(open(ROOT / 'pack/kubejs/config/liandong_recipes.json'))
    static = dict(res['recipe'])
    static.update(catalog['recipes'])
    parser = R.Parser(items, tags)
    ing = [set(x.split()) & items for x in dump['ingredients']]
    recipes = []
    for row in dump['recipes']:
        slots, outs = [ing[int(i)] for i in row['i'] if ing[int(i)]], {row['o']} if row['o'] in items else set()
        obj = static.get(row['id'])
        if isinstance(obj, dict):
            more_slots, more_outs = parser.recipe(obj)
            outs |= more_outs
            if not slots:
                slots = [x for x in more_slots if x]  # 空集多为流体或空标签，流体不算门槛
        recipes.append((row['id'], row['ty'], slots, outs))

    seen = mentions()
    drops, world, loot = {}, set(), collections.defaultdict(set)
    for name, table in res['loot_table'].items():
        found = set()
        R.loot_names(table, found)
        hits = set()
        for x in found:
            hits |= tags.get(x[1:], set()) if x.startswith('#') else {x} & items
        path = name.split(':', 1)[1]
        if path.startswith('blocks/'):
            drops[name.split(':')[0] + ':' + path[7:]] = hits
        else:
            for item in hits:
                loot[item].add(name)
    world_kinds = {'worldgen', 'dimension', 'dimension_type', 'structure', 'structures', 'neoforge'}
    for name, kinds in seen.items():
        if kinds & world_kinds and name in set(dump['blocks']):
            world.add(name)
    world |= {'minecraft:' + s for s in R.SURFACE}
    economy = json.load(open(ROOT / 'pack/kubejs/config/liandong_economy.json'))
    shop = {s for s in R.strings(economy) if s in items}
    collections_cfg = json.load(open(ROOT / 'pack/kubejs/config/liandong_collections.json'))
    collect = {s for s in R.strings(collections_cfg) if s in items}

    how, reached = {}, set()

    def add(item, why):
        if item in items and item not in reached:
            reached.add(item)
            how[item] = why

    for block in world:
        add(block, '世界')
        for d in drops.get(block, ()):
            add(d, '世界方块掉落')
    for item, tables in loot.items():
        add(item, '战利品/掉落')
    for item in shop:
        add(item, '商店')
    placed = {r['id']: r['b'] for r in rows if r.get('b')}
    grown = RULES.GROWN
    grow_by_mod = collections.defaultdict(set)
    for block in drops:
        if grown.search(block.split(':')[1]):
            grow_by_mod[block.split(':')[0]].add(block)

    def closure():
        changed = True
        while changed:
            changed = False
            for item in list(reached):
                for d in drops.get(placed.get(item, item), set()) | drops.get(item, set()):
                    if d not in reached:
                        add(d, '放置后掉落')
                        changed = True
                if RULES.PLANTABLE.search(item.split(':')[1]):
                    for block in grow_by_mod[item.split(':')[0]]:
                        for d in drops[block]:
                            if d not in reached:
                                add(d, '种植')
                                changed = True
            for rid, ty, slots, outs in recipes:
                if outs <= reached:
                    continue
                if all(s & reached for s in slots):
                    for o in outs - reached:
                        add(o, '配方')
                    changed = True

    # 配方闭包走不到的才查规则；通配规则只判定没有配方和他物掉落的物品，判完再闭包，直到不再新增；
    # 「不可得」记下结论但不进闭包，吃它的配方算被卡住（内部半成品除外，序列组装靠它走完）
    placer = {b: i for i, b in placed.items()}
    producible = {o for _, _, _, outs in recipes for o in outs} | {d for b, ds in drops.items() for d in ds if d not in (b, placer.get(b))}
    for block, ds in drops.items():
        for d in ds:
            if block.split(':')[0] in RULES.INTERMEDIATE_DROPS:
                add(d, RULES.INTERMEDIATE_DROPS[block.split(':')[0]])
    closure()
    while True:
        fresh = 0
        for item in sorted(items - reached - set(how)):
            why = RULES.source(item, item in producible)
            if not why and seen.get(item, set()) & {'loot_modifiers', 'gateways', 'fishing'}:
                why = '战利品/掉落·全局修改器或门关奖励'
            if why:
                if why.startswith('不可得') and '内部' not in why:
                    how[item] = why
                else:
                    add(item, why)
                fresh += 1
        if not fresh:
            break
        closure()

    used = collections.defaultdict(set)
    for rid, ty, slots, outs in recipes:
        for s in slots:
            for i in s:
                if outs != {i}:
                    used[i].add((rid, tuple(sorted(o.split(':')[0] for o in outs))))
    # 素材回路的标签直接读源，导出的注册表可能早于最新改动
    scraps = {v for f in (ROOT / 'pack/kubejs/data/liandong/tags/item').glob('*_scraps.json') for v in json.loads(f.read_text())['values']}
    import channelscan
    channel_report = channelscan.scan(ROOT)
    channel_index = channel_report['物品通道']
    ledger = []
    for row in rows:
        item = row['id']
        mod = item.split(':')[0]
        uses = used.get(item, ())
        cross = sum(1 for _, o in uses if any(RULES.DIRECTION[m] != RULES.DIRECTION[mod] and m != 'minecraft' for m in o))
        other = sorted(k for k in seen.get(item, ()) if k not in ('structure', 'worldgen', 'loot', 'loot_block'))
        role = role_of(row)
        use = ('回路·素材标签' if item in scraps else RULES.use_of(item)) if role == '材料' and not uses and item not in collect else ''
        ledger.append({'id': item, 'mod': mod, 'dir': RULES.DIRECTION[mod], 'role': role, 'how': how.get(item) or '无来源',
                       '通道归属': channel_index.get(item, []), 'uses': len(uses), 'cross': cross, 'shop': item in shop, 'collect': item in collect, 'data': other, 'use': use})
    # K26a 只读数值结论：阶段深度不是实际等级门，完整性由抽取报告说明。
    numbers_path = ROOT / 'tools/reports/costaudit/numbers.json'
    if numbers_path.exists():
        number_report = json.loads(numbers_path.read_text())
        number_index = collections.defaultdict(list)
        stages = {}
        service_levels = {}
        for layer, entries in number_report['层'].items():
            for index, entry in enumerate(entries):
                object_id = entry['对象 ID']
                if layer == 'A' and entry['字段'] == '配方深度初算':
                    stages[object_id] = entry['值']
                else:
                    if layer == 'A' and entry['字段'] == '服务使用最低等级':
                        service_levels[object_id] = entry['值']
                    number_index[object_id].append(f'/层/{layer}/{index}')
                    # 交易对象仍独立保存；物品索引也能找到其买卖批量和币价。
                    # 委托接取等级不转为物品等级锁。
                    linked_item = entry.get('出处', {}).get('物品')
                    if layer == 'F' and linked_item and linked_item != object_id:
                        number_index[linked_item].append(f'/层/{layer}/{index}')
        # K26b 阶段层：实际最早阶段＋依据来自 tools/reports/numbers/progression.json（progression.py 产出）。
        stage_path = ROOT / 'tools/reports/numbers/progression.json'
        stage_report = json.loads(stage_path.read_text()) if stage_path.exists() else {}
        stage_items = stage_report.get('阶段', {})
        stage_names_all = json.loads((ROOT / 'pack/kubejs/config/liandong_level.json').read_text()).get('stage_names', [])
        for row in ledger:
            entry = stage_items.get(row['id'], {})
            st = entry.get('阶')
            row['阶段'] = {'最早阶段': st,
                           '阶段名': stage_names_all[st] if st is not None and st < len(stage_names_all) else None,
                           '依据': entry.get('依据'),
                           '配方深度初算': stages.get(row['id']),
                           '等级锁': '未核实（推荐阶段不当硬门）',
                           '服务使用最低等级': service_levels.get(row['id']),
                           '口径': '实际最早阶段（全渠道可达，不含设计阶下限）：维度/生物/结构/商店/奖励＋全部配方推到不动点；本服无逐物品硬锁'}
            row['数值'] = {'报告': str(numbers_path.relative_to(ROOT)),
                           '指针': number_index.get(row['id'], []), '完整性': '未完成抽取'}
    else:
        for row in ledger:
            row['阶段'] = {'配方深度初算': None, '等级锁': '未核实'}
            row['数值'] = {'指针': [], '完整性': '尚无抽取报告'}
    missing_role = [r['id'] for r in ledger if not r['role']]
    if missing_role:
        print('未归类形态', len(missing_role), missing_role[:30])
    OUT.write_text(json.dumps(ledger, ensure_ascii=False))
    producers = collections.defaultdict(list)
    for rid, ty, slots, outs in recipes:
        for o in outs:
            producers[o].append((rid, ty, slots))
    roots = sorted(r['id'] for r in ledger if r['how'] == '无来源' and r['role'] not in ('刷怪蛋', '桶') and not producers[r['id']])
    chained = collections.Counter()
    for r in ledger:
        if r['how'] == '无来源':
            for rid, ty, slots in producers[r['id']]:
                for s in slots:
                    if not s & reached:
                        chained[min(s) if s else '(空配料 ' + rid + ')'] += 1
    json.dump({'roots': roots, 'chain_blockers': chained.most_common(300),
               'gated': {r['id']: [(p[0], sorted(min(s) for s in p[2] if s and not s & reached)[:4]) for p in producers[r['id']][:3]]
                         for r in ledger if r['how'] == '无来源' and producers[r['id']]},
               'no_output': collections.Counter(ty for _, ty, _, outs in recipes if not outs).most_common(60)},
              open(OUT.with_name('roots.json'), 'w'), ensure_ascii=False, indent=0)

    # 矩阵：按配方数，每条配方每对方向只算一次；原料限材料类，方块建材走标签不算联动
    matrix = collections.Counter()
    pairs = collections.Counter()
    role = {r['id']: r['role'] for r in ledger}
    for rid, ty, slots, outs in recipes:
        src = {i for s in slots if len(s) <= 40 for i in s if role.get(i) in ('材料', '食物药水', '饰品', '武器工具', '方块') and not i.startswith('minecraft:')}
        dsts = {o.split(':')[0] for o in outs} - {'minecraft'}
        ds = {RULES.DIRECTION[m] for m in dsts} & set(RULES.CORE)
        ss = {RULES.DIRECTION[i.split(':')[0]] for i in src} & set(RULES.CORE)
        for a in ss:
            for b in ds:
                if a != b:
                    matrix[(a, b)] += 1
        for s in src:
            for d in dsts - {s.split(':')[0]}:
                pairs[(s.split(':')[0], d)] += 1
    json.dump({'matrix': {f'{a}→{b}': n for (a, b), n in matrix.most_common()}, 'pairs': [[a, b, n] for (a, b), n in pairs.most_common()]},
              open(OUT.with_name('matrix.json'), 'w'), ensure_ascii=False, indent=0)
    index = collections.defaultdict(lambda: {'made': [], 'used': []})
    for rid, ty, slots, outs in recipes:
        for o in outs:
            index[o]['made'].append(rid)
        for i in {i for s in slots if len(s) <= 40 for i in s} - outs:
            index[i]['used'].append(rid)
    json.dump(index, open(OUT.with_name('uses.json'), 'w'), ensure_ascii=False)
    write_doc(ledger, matrix, pairs, len(recipes), channel_report)
    return ledger, matrix


def stale():
    """基线之后动过的模组和配方源，改了就要重导。"""
    base = DUMP.stat().st_mtime
    kube = ROOT / 'pack/kubejs'
    # 目录时间戳管删除：删模组或删数据文件不会留下更新的文件。
    src = [MODS, ROOT / 'pack/mods', *MODS.glob('*.jar'), *(kube / 'data').rglob('*'), *(kube / 'server_scripts').rglob('*.js'), kube / 'config/liandong_recipes.json']
    return sorted(str(p.relative_to(ROOT)) for p in src if p.stat().st_mtime > base)


def write_doc(ledger, matrix, pairs, n_recipes, channel_report=None):
    if channel_report is None:
        import channelscan
        channel_report = channelscan.scan(ROOT)
    c = collections.Counter
    late = stale()
    if late:
        print('警告：注册表基线早于这些改动，需重导', len(late), late[:5])
    head = lambda how: how.split('(')[0].split(' ')[0]
    stamp = datetime.datetime.fromtimestamp(DUMP.stat().st_mtime).strftime('%m-%d %H:%M')
    lines = ['# 全量台账', '',
             '> `tools/scripts/fullaudit.py` 生成，不手改；判定写在 `fullaudit_rules.py`。逐物品结论在 `tools/reports/costaudit/full.json`。来源：服务端导出的真实注册表＋jar 数据＋模组文档，Claude/Codex 判定。', '',
             f'物品 {len(ledger)}（{len({r["mod"] for r in ledger})} 个命名空间），配方 {n_recipes}，未判定 {sum(r["how"] == "无来源" for r in ledger)}。注册表基线 {stamp}{"，之后有改动未重导" if late else ""}。', '',
             *RULES.DOC_HEAD,
             '口径：这是可达性台账，不是产能模型。流体视为可得、概率产出按能出算、配种难度不计；要算量看各卡的成本表。方块、食物、装备本身就是用途，只有「材料」形态才判用途。', '',
             '## 来源', '', '| 来源 | 物品数 |', '|---|---:|']
    lines += [f'| {k} | {n} |' for k, n in c(head(r['how']) for r in ledger).most_common()]
    lines += ['', '## 模组', '', '入＝本模组配方吃别模组材料的配方对数，出＝本模组材料被别模组吃的对数（含标签展开，只比较相对多少）。', '',
              '| 模组 | 方向 | 物品 | 不可得 | 入 | 出 |', '|---|---|---:|---:|---:|---:|']
    ind, out = c(), c()
    for (a, b), n in pairs.items():
        if RULES.DIRECTION.get(a) != '库' and RULES.DIRECTION.get(b) != '库':
            out[a] += n
            ind[b] += n
    byd = collections.defaultdict(list)
    for r in ledger:
        byd[r['mod']].append(r)
    for mod, rows in sorted(byd.items(), key=lambda x: (RULES.DIRECTION[x[0]], -len(x[1]))):
        lines.append(f'| {mod} | {RULES.DIRECTION[mod]} | {len(rows)} | {sum(r["how"].startswith("不可得") for r in rows)} | {ind[mod]} | {out[mod]} |')
    lines += ['', '## 四线方向矩阵', '', '按配方数，每条配方每对方向算一次。', '', '| 方向 | 配方 |', '|---|---:|']
    lines += [f'| {a}→{b} | {n} |' for (a, b), n in matrix.most_common()]
    dead = [r for r in ledger if r['role'] == '材料' and r['uses'] == 0 and not r['collect'] and not r['how'].startswith('不可得')]
    lines += ['', '## 没有配方用途的材料', '', f'共 {len(dead)} 项，全部逐项归类。', '', '| 用途 | 项数 |', '|---|---:|']
    lines += [f'| {k or "未归类"} | {n} |' for k, n in c(r['use'] for r in dead).most_common()]
    lines += ['', '半成品：' + '、'.join(f'`{r["id"]}`' for r in dead if r['use'].startswith('半成品')), '']
    lines += ['## 不可得', '', '| 判定 | 项数 |', '|---|---:|']
    lines += [f'| {k} | {n} |' for k, n in c(r['how'] for r in ledger if r['how'].startswith('不可得')).most_common()]
    lines += ['', '未实装清单：' + '、'.join(f'`{r["id"]}`' for r in ledger if r['how'].startswith('不可得·未实装')), '']
    report_path = ROOT / 'tools/reports/costaudit/numbers.json'
    lines += ['', '## 阶段（K26b 推算）', '',
              '逐物品「实际最早阶段＋依据」只存 full.json；按全渠道可达推算（不拿设计阶当下限），'
              '本服**没有逐物品硬锁**。体检脚本：`python3 tools/scripts/progression.py`（跳阶、钻空子报告）。', '',
              '| 阶段 | 名字 | 件数 |', '|---|---|---:|']
    stage_counts = collections.Counter(r['阶段'].get('阶段名') for r in ledger if r['阶段'].get('最早阶段') is not None)
    level_cfg = json.loads((ROOT / 'pack/kubejs/config/liandong_level.json').read_text())
    stage_names = level_cfg.get('stage_names', [])
    for name in stage_names:
        lines.append(f'| {stage_names.index(name)} | {name} | {stage_counts.get(name, 0)} |')
    unknown_stage = sum(1 for r in ledger if r['阶段'].get('最早阶段') is None)
    lines += ['', f'无法推算（不可得/内部物品）：{unknown_stage} 件；跳阶清单与钻空子报告见 `tools/reports/numbers/progression.json`。', '']
    lines += ['', '## 数值（K26a 抽取中）', '',
              '逐物品数值索引只存 full.json；配方深度为推算，不代表最早阶段。', '',
              '| 层 | 条数 | 已抽命名空间 | 主要缺口 |', '|---|---:|---:|---|']
    if report_path.exists():
        report = json.loads(report_path.read_text())
        for layer, entries in report['层'].items():
            covered = sum(r.get('状态') == '已抽' for r in report['命名空间'].get(layer, {}).values())
            lines.append(f"| {layer} | {len(entries)} | {covered} | {report.get('缺口', {}).get(layer, '未核实')} |")
    lines += ['', '## 通道归属', '',
              '逐物品通道见 full.json 的「通道归属」列，仅关联完整物品 ID 直接引用及注册表属性。空列表示当前静态引用未关联，不能据此判断没有战力效果。', '',
              '| 通道 | 来源条数 |', '|---|---:|']
    lines += [f'| {name} | {count} |' for name, count in sorted(channel_report['通道条数'].items())]
    combat_path = ROOT / 'tools/scripts/combat_ledger.json'
    if combat_path.exists():
        combat = json.loads(combat_path.read_text())
        c_total = sum('C' in r['域'] for r in channel_report['行'])
        lines += ['', f"C 域候选 {c_total} 条，已入账 {len(combat['行'])} 条。其中存量待核 {sum(r['结论'] == '存量待核' for r in combat['行'])} 条。来源新增由 channelscan 报错，内容变化与过期底账提示复核。", '', '### C 域疑似漏洞', '']
        suspects = [r for r in combat['行'] if r['结论'] == '疑似漏洞']
        lines += [f"- {r['模组']} · {r['通道']} · `{r['来源']}`。{r['理由']}" for r in suspects]
    lines += RULES.DOC_TAIL
    DOC.write_text('\n'.join(lines))


if __name__ == '__main__':
    ledger, matrix = main()
    c = collections.Counter
    print('物品', len(ledger), '无来源', sum(r['how'] == '无来源' for r in ledger))
    print('来源', c(r['how'].split(' ')[0] for r in ledger).most_common())
    print('形态', c(r['role'] for r in ledger).most_common())
    print('矩阵', matrix.most_common())
    dead = [r for r in ledger if r['role'] == '材料' and r['uses'] == 0 and not r['collect']]
    print('材料无配方用途', len(dead))
