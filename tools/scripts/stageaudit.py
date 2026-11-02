#!/usr/bin/env python3
"""G2只读设计汇总：复用真实台账，不生成注册表，不写游戏源。

阶段是设计建议，不是当前硬锁或严格可达性证明；来源与计划分列。
"""
import ast
import fnmatch
import hashlib
import json
import zipfile
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/g2'


def read(rel):
    return json.loads((ROOT / rel).read_text())


def constants():
    tree = ast.parse((ROOT / 'tools/scripts/g3_budget.py').read_text())
    wanted = {'MOD_STAGE', 'MOD_DIR', 'ITEM_STAGE'}
    result = {}
    for node in tree.body:
        if isinstance(node, ast.Assign):
            for target in node.targets:
                if isinstance(target, ast.Name) and target.id in wanted:
                    result[target.id] = ast.literal_eval(node.value)
    assert result.keys() == wanted, 'G3常量缺失'
    return result


def main():
    paths = ['tools/reports/costaudit/' + p + '.json' for p in
             ('full', 'uses', 'roots', 'x4dump')]
    paths += ['tools/reports/modgraph/graph.json', 'tools/scripts/g3_budget.py',
              'pack/kubejs/config/liandong_level_migration_rules.json',
              'pack/kubejs/config/liandong_economy.json']
    ledger, uses, roots, dump = [read(p) for p in paths[:4]]
    graph = read(paths[4])
    c = constants()
    items = {r['id']: r for r in ledger}
    assert len(items) == len(ledger), '台账ID重复'
    assert set(items) == {r['id'] for r in dump['items']} - {'minecraft:air'}, '台账与真实导出不一致'
    cfgpath = 'tools/reports/g2/阶段归宿规则.json'
    rules = read(cfgpath) if (ROOT / cfgpath).exists() else {'items': {}}
    if (ROOT / cfgpath).exists():
        paths.append(cfgpath)
    for key, rule in rules['items'].items():
        assert key in items and rule.get('依据'), f'覆盖无ID或依据：{key}'
        assert rule['stage'] is None or type(rule['stage']) is int and 0 <= rule['stage'] <= 7
    for key, rule in rules.get('uses', {}).items():
        assert key in items and rule.get('用途') and rule.get('依据'), f'用途覆盖无ID或依据：{key}'
        if rule.get('静态核实') is True:
            source = rule['手册来源']
            if source['jar'] not in paths:
                paths.append(source['jar'])
            with zipfile.ZipFile(ROOT / source['jar']) as jar:
                lang = json.loads(jar.read(source['文件']))
            assert lang.get(source['键']), f'手册用途证据缺失：{key}'

    # 真实导出的ingredient是完整标签替代集；不使用贴图推测的注册表全集。
    ingredients = [set(x.split()) & items.keys() for x in dump['ingredients']]
    recipes = []
    for recipe in dump['recipes']:
        if recipe['o'] not in items:
            continue
        slots = [ingredients[int(i)] for i in recipe['i']]
        machine = recipe['ty'].split(':')[0]
        floor = c['MOD_STAGE'].get(machine)
        recipes.append((recipe['id'], slots, recipe['o'], floor))

    economy = read('pack/kubejs/config/liandong_economy.json')
    purchasable = {v['item'] for group in (economy['goods'], economy['system']['buy'])
                   for v in group.values() if 'item' in v}
    sell_only = {v['item'] for v in economy['system']['sell'].values() if 'item' in v} - purchasable

    stage, why, fixed = {}, {}, set()
    source_seed = {}
    for key, row in items.items():
        how = row['how']
        if how.startswith('不可得') or row['role'] == '刷怪蛋':
            continue
        # 非配方来源以模组首见阶估算；缺失的命名空间不能静默当0。
        if not how.startswith('配方') and how != '无来源' and not (how == '商店' and key in sell_only):
            source_seed[key] = c['MOD_STAGE'].get(row['mod'])
            if source_seed[key] is not None:
                stage[key] = source_seed[key]
                why[key] = f'非配方来源推算：{how}；05§5.2模组首见阶，未逐结构核实'
        if key in c['ITEM_STAGE']:
            value, reason = c['ITEM_STAGE'][key]
            stage[key], why[key] = value, 'G3设计覆盖：' + reason
            fixed.add(key)
        if key in rules['items']:
            rule = rules['items'][key]
            stage.pop(key, None)
            if rule['stage'] is not None:
                stage[key] = rule['stage']
            why[key] = rule['依据']
            fixed.add(key)

    # 单调下降至不动点；无已知来源的循环不会得到初值。
    rounds = 0
    while True:
        changed = False
        rounds += 1
        for rid, slots, output, machine in recipes:
            if output in fixed or machine is None or not slots:
                continue
            if items[output]['how'].startswith('不可得') or items[output]['role'] == '刷怪蛋':
                continue
            required = []
            for slot in slots:
                known = [stage[i] for i in slot if i in stage]
                if not known:
                    break
                required.append(min(known))
            else:
                value = max(machine, *required)
                if value < stage.get(output, 99):
                    stage[output] = value
                    why[output] = f'配方推算：{rid}；机器族阶{machine}；材料任选最低/必需最高'
                    changed = True
        if not changed:
            break
        assert rounds <= len(items) * 8, '阶段计算未收敛'

    rows, gaps = [], []
    mods = defaultdict(lambda: {'阶段计数': Counter(), '未确定': 0, '物品数': 0})
    for key, row in sorted(items.items()):
        destinations = []
        excluded = row['how'].startswith('不可得') or row['role'] == '刷怪蛋'
        if excluded:
            destinations.append('不纳入生存缺口：' + row['how'])
        else:
            if row['role'] == '方块':
                destinations.append('建造/方块本体用途（分类，不等于全不锁）')
            elif row['role'] in ('护甲', '武器工具', '饰品', '耐久器具', '桶', '唱片', '食物药水', '锻造模板'):
                destinations.append('自用：' + row['role'])
            if uses.get(key, {}).get('used'):
                destinations.append('现有配方原料')
            if row['collect']:
                destinations.append('现有收藏')
            if row['shop']:
                destinations.append('现有商店关联（买卖未区分）')
            if row['use']:
                destinations.append('台账用途：' + row['use'])
        if not excluded and key in rules.get('uses', {}):
            rule = rules['uses'][key]
            if rule.get('静态核实') is True:
                destinations.append('本版说明逐项用途（未验证可得性或运行）：' + rule['用途'] + '；依据：' + rule['依据'])
            else:
                destinations.append('用途线索（同类推断，待逐项核实）：' + rule['用途'] + '；依据：' + rule['依据'])
        if not destinations or all(x.startswith('用途线索（同类推断') for x in destinations):
            gaps.append(key)
        value = None if excluded else stage.get(key)
        rows.append({'id': key, '模组': row['mod'], '方向': row['dir'], '形态': row['role'],
                     '来源': ('台账标商店；配置仅见出售，其他来源需核'
                            if row['how'] == '商店' and key in sell_only else row['how']), '建议阶': value,
                     '阶段依据': why.get(key, '不纳入生存阶段' if excluded else '未确定：需补来源/命名空间/配方语义'),
                     '已有去向': destinations, '生存排除': excluded,
                     '来源推算阶': source_seed.get(key), '硬锁': False})
        mod = mods[row['mod']]
        mod['物品数'] += 1
        if value is not None:
            mod['阶段计数'][str(value)] += 1
        elif not excluded:
            mod['未确定'] += 1
    output = {r['id']: r for r in rows}
    boss = []
    for key in graph['boss_drop_no_use']:
        row = output.get(key)
        boss.append({'id': key, '现台账': row, '结论':
                     '已有分类或台账用途线索，具体用途待逐项复核；不强加配方' if row and row['已有去向'] else '待逐项定去向'})
    unknown_mods = sorted(set(mods) - c['MOD_STAGE'].keys())
    summary = {'状态': '静态阶段归宿分析；首批不新增硬门，未知保留', '物品数': len(rows),
               '配方数': len(recipes), '收敛轮数': rounds,
               '建议阶段计数': dict(sorted(Counter(str(r['建议阶']) for r in rows if r['建议阶'] is not None).items())),
               '未确定阶段': [r['id'] for r in rows if r['建议阶'] is None and not r['生存排除']],
               '排除数': sum(r['生存排除'] for r in rows), '无归宿': gaps,
               '未知首见阶命名空间': unknown_mods, '旧图谱首领无配方用途项': boss,
               'Q07': [output.get('create:' + name) for name in ('chromatic_compound', 'refined_radiance', 'shadow_steel')],
               '模组': dict(sorted(mods.items())),
               '输入SHA256': {p: hashlib.sha256((ROOT / p).read_bytes()).hexdigest() for p in paths},
               '限制': ['只读既有快照；之后源变更未重导，本报告不是线上或当前配方全集证明',
                        'G3单物品覆盖属于设计阶段，不是实际最早获取时间',
                        '台账商店关联混合买卖；仅出售项不作为获取来源初值，其他来源仍需核',
                        '空原料/流体/动态NBT/配种/仪式/结构档位未完整计算；机器族首见阶不是具体机器入口',
                        '方块分类含机器；建造自用分类不能作为机器免锁依据',
                        '用途数和模组阶段数只是静态连接，不证明玩家实际会用或好玩',
                        '首批拟议硬门为空，与G4旧映射差集0；后续锁未定，ready:false保持']}
    OUT.mkdir(parents=True, exist_ok=True)
    for name, obj in [('物品阶段归宿.json', rows), ('阶段归宿汇总.json', summary)]:
        (OUT / name).write_text(json.dumps(obj, ensure_ascii=False, indent=2) + '\n')
    lines = ['# G2 阶段归宿静态分析', '', '> Codex静态推算；首批取舍见07，未知保留，不是可达验收或上线许可。', '',
             f'真实台账 {len(rows)} 项；配方 {len(recipes)} 条；收敛 {rounds} 轮。',
             f'有建议阶段 {len(stage)}；未确定 {len(summary["未确定阶段"])}；生存排除 {summary["排除数"]}；无归宿 {len(gaps)}。',
             '', '未知首见阶命名空间：' + '、'.join(unknown_mods), '',
             '## 模组阶段覆盖', '', '| 命名空间 | 物品 | 建议阶段及件数 | 未确定 |', '|---|---:|---|---:|']
    for mod, data in sorted(mods.items()):
        counts = '、'.join(f'{k}阶:{v}' for k, v in sorted(data['阶段计数'].items())) or '—'
        lines.append(f'| {mod} | {data["物品数"]} | {counts} | {data["未确定"]} |')
    lines += ['', '## 限制与下一步', ''] + ['- ' + x for x in summary['限制']]
    lines += ['', '984项阶段未定、32项用途候选保留；33项首领逐ID结论及Q07见首领逐项证据，首批取舍与迁移差集见07。',
              '逐物品及输入指纹见同目录JSON；本报告未起服，未做端、人、久，好玩未验证。']
    (OUT / '阶段归宿摘要.md').write_text('\n'.join(lines) + '\n')
    print(json.dumps({k: summary[k] for k in ('状态', '物品数', '配方数', '收敛轮数', '建议阶段计数', '排除数', '未知首见阶命名空间')}, ensure_ascii=False))
    print(f'未确定阶段 {len(summary["未确定阶段"])}；无归宿 {len(gaps)}；输出 tools/reports/g2/')


if __name__ == '__main__':
    main()
