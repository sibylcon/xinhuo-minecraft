#!/usr/bin/env python3
"""K26d：从实际物品连接产出与出口；静态基线和未验证上界分列。"""
import collections
import json
import math
import re
import sys
import zipfile
from pathlib import Path

import progression as pg

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/numbers/output.json'
CFG = ROOT / 'pack/kubejs/config'
FULLP = ROOT / 'tools/reports/costaudit/full.json'
KNOWN = Path(__file__).with_name('num_output_known.json')
HOUR = 72000  # 20 TPS 下一小时


def jload(p):
    return json.loads(Path(p).read_text(encoding='utf-8'))


def config(rel):
    """只取实际赋值；pack 覆写优先于测试服默认。"""
    p = ROOT / 'pack/config' / rel
    if not p.exists():
        p = ROOT / 'test-server/config' / rel
    section, result = '', {}
    for line in p.read_text().splitlines():
        line = line.strip()
        if line.startswith('['):
            section = line.strip('[]')
        m = re.fullmatch(r'([\w]+)\s*=\s*(-?[\d.]+(?:[Ee][+-]?\d+)?)', line)
        if m:
            result[m[1]] = {'值': float(m[2]), '出处': str(p.relative_to(ROOT)) + ':' + section + '/' + m[1]}
    return result


def jar_jsons(jar_name, pattern):
    """jar 内数据；pack/kubejs/data 同路径覆写优先。"""
    jar = ROOT / 'test-server/mods' / jar_name
    rows = []
    with zipfile.ZipFile(jar) as z:
        for name in sorted(z.namelist()):
            if not re.match(pattern, name):
                continue
            override = ROOT / 'pack/kubejs/data' / name.removeprefix('data/')
            data = json.loads(override.read_text() if override.exists() else z.read(name))
            src = str(override.relative_to(ROOT)) if override.exists() else f'{jar.name}!{name}'
            rows.append((name, data, src))
    return rows


def excavators():
    """矿脉钻机：进度每 tick +rotationSpeed/mediumSpeed，到配方 ticks 出一批（每台）。"""
    create = config('create-server.toml')
    rpm = create['maxRotationSpeed']['值']
    medium = create['mediumSpeed']['值']
    rows = []
    for name, data, src in jar_jsons('createoreexcavation-1.21-1.6.8.jar',
                                     r'data/createoreexcavation/recipe/(drilling|extractor)/.+\.json$'):
        ticks = data.get('ticks')
        if not ticks:
            continue
        outs = data.get('output')
        outs = [outs] if isinstance(outs, dict) else (outs or [])
        step = math.floor(rpm / medium)
        cycle = math.ceil(ticks / max(step, 1))
        per = HOUR / cycle
        for o in outs:
            if not isinstance(o, dict) or 'id' not in o:
                continue
            cnt = o.get('count', 1)
            ch = o.get('chance', 1)
            rows.append({'源': '矿脉钻机', '配方': name.split('/')[-1][:-5], '物品': o['id'],
                         '每小时上界': math.ceil(per) * cnt,
                         '每小时条件期望': round(per * cnt * ch, 6),
                         '推导': f'周期=ceil({ticks}/floor({rpm:g}/{medium:g}))={cycle}T；上界=ceil({HOUR}/{cycle})×{cnt}；期望={HOUR}/{cycle}×{cnt}×{ch}',
                         '前提': '一台钻机、配置最大转速、矿脉存在、足量流体；上界忽略启停且含周期边界一批',
                         '阶段源': 'createoreexcavation:drilling_machine',
                         '出处': [src, create['maxRotationSpeed'], create['mediumSpeed']],
                         '代码出处': 'createoreexcavation-1.21-1.6.8.jar ExcavatingBlockEntity.tick（progress += getRotationSpeed()/IRotate.SpeedLevel.MEDIUM.getSpeedValue()）；IRotate.SpeedLevel.getSpeedValue 读 create-server.toml kinetics.stats.mediumSpeed'})
    return rows



def demands():
    import overlaycheck as ov
    eco = jload(CFG / 'liandong_economy.json')
    need = ov.loop_demand()
    rows = []
    for item, uses in sorted(need.items()):
        orders = [o for o in eco['orders'].values() if o['item'] == item]
        rows.append({'物品': item, '用途': sorted(uses),
                     '每日有上限需求': sum(o['count'] for o in orders),
                     '无上限出口': []})
    by = {r['物品']: r for r in rows}
    for key, o in eco['system']['sell'].items():
        row = by.setdefault(o['item'], {'物品': o['item'], '用途': [], '每日有上限需求': 0, '无上限出口': []})
        # JS Math.round(x) 对非负数等于 floor(x+.5)，价格为零便拒收。
        k, mult = eco['system']['market_k'], eco['system']['featured_mult']
        batches = math.floor(2 * o['pay'] * mult * k - k) + 1
        row['无上限出口'].append({'类型': '系统回收', '键': key,
            '每日最高价库存吃满件数': batches * o['count'],
            '推导': f'floor(2×{o["pay"]}×{mult}×{k}-{k})+1 批，每批 {o["count"]} 件',
            '限制': '全服市场共享销量、降价至零拒收；库存是从销量0到拒收的最高价包络，并非每日刷新，跨日销量减半',
            '出处': ['pack/kubejs/config/liandong_economy.json:system.sell.' + key,
                     'pack/kubejs/server_scripts/20_economy.js:price/syssell']})
    for r in by.values():
        for use in r['用途']:
            if use.startswith('淬炼') or use == '纪元钥匙':
                r['无上限出口'].append({'类型': use, '每日最高价库存吃满件数': None,
                    '限制': '依装备数、失败回退/磨损、铜币或开门消耗；不能把一件装备/一把钥匙叫作每日全部需求',
                    '出处': ['pack/kubejs/config/liandong_quench.json', 'pack/kubejs/config/liandong_epoch.json']})
    return sorted(by.values(), key=lambda r:r['物品'])


def source(kind, item, src, rate=None, formula=None, **extra):
    return {'源': kind, '物品': item, '每小时下界': 0, '每小时上界': None,
            '每小时条件基线': rate, '基线单位': '只/h' if kind in ('门', 'Apothic 刷怪笼') else ('方块/h' if kind == '数字矿机' else '件/h'), '推导': formula,
            '出处': src, **extra}


def modeled_sources(wanted):
    import overlaycheck as ov
    files = dict(ov.data_files())
    # overlaycheck 只加载实体表/配方；农场必须另外读真实方块表。
    import registry_static as rs
    for _, path, reader in rs.iter_files(only=('data/',)):
        if re.search(r'/loot_tables?/blocks/', path):
            data = rs.parse_json(reader())
            if data is not None:
                files[path] = data
    for p in (ROOT / 'pack/kubejs/data').glob('*/loot_table*/blocks/**/*.json'):
        files['data/' + str(p.relative_to(ROOT / 'pack/kubejs/data'))] = jload(p)
    dump = jload(ROOT / 'tools/reports/costaudit/x4dump.json')
    registered = {i['id'] for i in dump['items']}
    rows = excavators()
    for r in rows:
        r['每小时条件基线'] = r['每小时条件期望']
        r['每小时下界'] = 0
    # 数字矿机只连实际矿石方块的战利品，绝不套到农作物或任意配方物品。
    g = config('Mekanism/general.toml')
    for path, data in files.items():
        if '/loot_table/blocks/' not in path and '/loot_tables/blocks/' not in path:
            continue
        block = path.split('/')[-1][:-5]
        if not (block.endswith('_ore') or block in ('ancient_debris',)):
            continue
        for it in ov.item_names(data, set()) & wanted:
            rows.append(source('数字矿机', it, [path, g['ticksPerMine']],
                HOUR / g['ticksPerMine']['值'], '72000/ticksPerMine 方块/h；物品数与时运另计',
                未验证='升级速率、时运数量及矿区储量未形成静态硬上界'))
    drops = ov.entity_drops()
    for ent, items in sorted(drops.items()):
        for it in sorted(items & wanted):
            rows.append(source('Apothic 刷怪笼', it, ['实体战利品表:' + ent,
                'ApothicSpawners-1.21.1-1.4.0.jar:SpawnerLogicExt'],
                4 * HOUR / 200, '原版默认最短延迟：4×72000/200=1440 只/h；尚未乘每怪掉落',
                生物=ent, 未验证='此数单位为只/h，非件/h；词条、击杀条件与掉落数未验证'))
    # jar 与 pack 的门合并，以 pack 为准；以前的实现漏掉了 pack 独有门。
    gates = {n:d for n,d,_ in jar_jsons('GatewaysToEternity-1.21.1-5.1.0.jar', r'data/[^/]+/gateways/.+\.json$')}
    for p in (ROOT / 'pack/kubejs/data').glob('*/gateways/**/*.json'):
        gates['data/' + str(p.relative_to(ROOT / 'pack/kubejs/data'))] = jload(p)
    for path, data in gates.items():
        mobs = collections.Counter()
        for w in data.get('waves', []):
            for e in w.get('entities', []):
                mobs[e.get('entity')] += e.get('count', 1)
        setup = sum(w.get('setup_time', 0) for w in data.get('waves', []))
        for ent, count in mobs.items():
            for it in sorted(drops.get(ent, set()) & wanted):
                rows.append(source('门', it, [path, '实体战利品表:' + ent],
                    HOUR * count / setup if setup else None,
                    f'72000×{count}/{setup} 只/h（仅准备时间、瞬杀极限）' if setup else '准备时间为零，无法给有限上界',
                    生物=ent, 未验证='只/h 非件/h；门消耗、波次延迟、击杀与掉落条件另计，时限不是生产周期'))
    bee_cfg = config('productivebees-server.toml')
    bee_recipes = {}
    for jar in ('productivebees-1.21.1-13.14.0.jar', 'productivebeesgenesis-1.0.10.jar'):
        for name, data, src in jar_jsons(jar, r'data/productivebees/recipe/bee_produce/.+\.json$'):
            bee_recipes[name] = (data, src)
    for name, (data, src) in sorted(bee_recipes.items()):
        for out in data.get('results', []):
            obj = out.get('item', {})
            it = obj.get('items') or obj.get('id') or obj.get('item')
            if not isinstance(it, str) or it not in registered:
                continue
            bee = data.get('ingredient')
            comps = obj.get('components', {})
            # 一个品种一行，组件完整保留，禁止把异种蜂蜜脾合并。
            rows.append(source('蜜蜂', it, [src, bee_cfg['timeInHive']],
                HOUR / (bee_cfg['timeInHive']['值'] + 20) * out.get('chance', 1),
                f'72000/({bee_cfg["timeInHive"]["值"]:g}+20)×{out.get("chance",1)}；AdvancedBeehiveBlockEntity.getTimeInHive 无升级额外20T，每只、忽略飞行的条件期望',
                品种=bee, 组件=comps, 生效条件=data.get('neoforge:conditions', []),
                未验证='品种存在条件、基因、升级组合、出巢与飞行；不作为硬上界'))
    # 加工源按真实配方逐产物，保留输入依赖；加工不是无中生有。
    for r in dump['recipes']:
        if r.get('o') not in wanted:
            continue
        if r['ty'].startswith(('mekanism:', 'create:')) or (r['ty'] in ('minecraft:smelting', 'minecraft:blasting') and r['o'].startswith(('mekanism:', 'create:'))):
            row = source('Mek 加工' if r['ty'].startswith('mekanism:') or r['o'].startswith('mekanism:') else 'Create 加工',
                r['o'], ['tools/reports/costaudit/x4dump.json:' + r['id']],
                None, '真实配方每批产出 ' + str(r.get('n', 1)) + '；速率依具体机器/升级/供料',
                配方=r['id'], 类型=r['ty'], 输入索引=r['i'], 未验证='未把所有机器一律套200T；需各类型代码或数据时长')
            machines = {'mekanism:enriching': 'TileEntityEnrichmentChamber',
                        'mekanism:crushing': 'TileEntityCrusher',
                        'mekanism:metallurgic_infusing': 'TileEntityMetallurgicInfuser'}
            if r['ty'] in machines:
                mult = g['maxUpgradeMultiplier']['值']
                # 各构造函数分别核得200T；getTicksD/getTicks/getOperationsPerTick
                # 同时处理周期不足1T的多次加工，不能只给周期钳到1。
                duration = 200 / mult
                ticks = max(1, int(duration))
                operations = max(1, int(1 / duration)) if duration < 1 else 1
                count = r.get('n', 1)
                row.update({'每小时条件基线': HOUR / 200 * count,
                    '每小时上界': math.ceil(HOUR / ticks) * operations * count,
                    '推导': f'无升级72000/200×{count}；满速度升级周期max(1,int(200/{mult:g}))={ticks}T；每周期{operations}批；上界ceil(72000/{ticks})×{operations}×{count}',
                    '前提': '单台基础机器，满速度升级、供能供料及输出空间充足；非工厂；只是加工能力，不保证上游原料供给',
                    '代码出处': 'Mekanism-1.21.1-10.7.19.85.jar:' + machines[r['ty']] + '.<init>；TileEntityProgressMachine.recalculateUpgrades；MekanismUtils.getTicksD/getTicks/getOperationsPerTick',
                    '升级配置': g['maxUpgradeMultiplier']})
                row.pop('未验证')
            rows.append(row)
    # 农场与女仆只连接实际作物战利品/钓鱼表，不捏造固定每小时产量。
    for path, data in files.items():
        if re.search(r'/loot_tables?/blocks/(wheat|carrots|potatoes|beetroots|rice|cabbage|tomatoes)\.json$', path):
            for it in sorted(ov.item_names(data, set()) & wanted):
                for kind in ('Create 农场', '女仆种植'):
                    rows.append(source(kind, it, [path], 未验证='面积、随机生长、收割调度/路径未给定；无单机有限通用上界'))
    with zipfile.ZipFile(ROOT / 'tools/client-test/versions/1.21.1/1.21.1.jar') as z:
        for n in z.namelist():
            if re.search(r'/loot_tables?/gameplay/fishing/fish\.json$', n):
                for it in sorted(ov.item_names(json.loads(z.read(n)), set()) & wanted):
                    rows.append(source('女仆钓鱼', it, [n], 未验证='钓鱼任务调度、鱼竿、环境及战利品概率未对证，不用矿机速率替代'))
    return rows


def main():
    full = {r['id']: r for r in jload(FULLP)}
    demand = demands()
    wanted = {r['物品'] for r in demand}
    sources = modeled_sources(wanted)
    by = collections.defaultdict(list)
    for s in sources:
        by[s['物品']].append(s)
    dump = jload(ROOT / 'tools/reports/costaudit/x4dump.json')
    recipes_by_output = collections.defaultdict(list)
    for recipe in dump['recipes']:
        recipes_by_output[recipe.get('o')].append({k: recipe[k] for k in ('id', 'ty', 'i', 'n') if k in recipe})
    issues, table = [], []
    for d in demand:
        item = d['物品']
        srcs = by[item]
        row = dict(d, 源=srcs, 阶段=full.get(item, {}).get('阶段'),
                   另有来源=full.get(item, {}).get('how'), 来源依据=full.get(item, {}).get('阶段', {}).get('依据'))
        row['判定'] = '未验证'  # 无硬速率界限时，不能把候选写成确定漏洞或无源。
        if not srcs:
            row['未连接说明'] = {
                '结论': '本层未建自动产出速率模型，不等于物品无来源或不能自动化',
                '真实对象配方': recipes_by_output[item],
                '出处': 'tools/reports/costaudit/x4dump.json:recipes；tools/reports/costaudit/full.json:' + item,
                '待核': '有配方需继续连接可自动执行的机器及输入供给；仅战利品需核掉落条件与实体获取途径'}
        for e in d['无上限出口']:
            cap = e['每日最高价库存吃满件数']
            for s in srcs:
                rate = s.get('每小时条件基线')
                if cap and rate and s['源'] == '矿脉钻机' and rate * 24 >= cap:
                    issues.append({'键': '出口候选:' + e['键'] + ':' + s['配方'],
                                   '物品': item, '源': s['源'], '条件日产量': rate * 24,
                                   '出口库存': cap, '性质': '条件期望候选，非确定打穿'})
        table.append(row)
    known = jload(KNOWN) if KNOWN.exists() else []
    keys = {k['键'] for k in known}
    # 缺数也是问题，不能以无源/正常静默漏掉。
    for kind in sorted({s['源'] for s in sources}):
        if any(s['每小时上界'] is None for s in sources if s['源'] == kind):
            issues.append({'键': '边界:' + kind, '性质': '静态产能硬上界未验证'})
    for d in table:
        if not d['源']:
            issues.append({'键': '未建模:' + d['物品'], '性质': '需求未连接具体自动源', '另有来源': d['另有来源'], '依据': d['来源依据']})
    opened = [i for i in issues if i['键'] not in keys]
    namespaces = {r['mod'] for r in full.values() if r.get('mod')}
    covered = sorted({s['物品'].split(':')[0] for s in sources if s['物品'] in wanted})
    unmodeled = {ns: ('需求物品存在但未连接本层产出源' if any(i.startswith(ns + ':') for i in wanted) else '本层需求无此命名空间物品') for ns in sorted(namespaces - set(covered))}
    report = {'卡': 'K26d', '证据': '静；全部动态硬上界未验证',
        '口径': {'需求': '复用 overlaycheck.loop_demand；系统回收补入；岛上专卖花铜币不收物品，非物品出口',
                 '下界': '停机/缺料为0；条件基线是给定假设期望，不充当硬上界',
                 '打穿': '一天条件产量吃满无委托额度限制出口只列候选；市场共享降价另列',
                 '纯等待': '只有排除其他来源、有效上界低于需求1/10才成立；缺数明确未验证'},
        '需求': demand, '产出源': sources, '对照': table, '问题': issues, '未记录问题': opened,
        '覆盖': {'总命名空间': len(namespaces), '已连接需求物品命名空间': covered, '未覆盖理由': unmodeled}}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f'产能表：需求 {len(demand)}，产出源 {len(sources)}，覆盖 {len(covered)}/{len(namespaces)}；问题 {len(issues)}，未记录 {len(opened)}')
    for i in opened:
        print(json.dumps(i, ensure_ascii=False))
    return bool(opened)


if __name__ == '__main__':
    raise SystemExit(main())
