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
EXCLUDED = []


def bee_conditions(dump):
    """按安装包元数据和真实物品标签求值；未知条件保留为未知。"""
    mods = {'minecraft', 'neoforge'}
    for jar in sorted((ROOT / 'test-server/mods').glob('*.jar')):
        with zipfile.ZipFile(jar) as z:
            for name in ('META-INF/neoforge.mods.toml', 'META-INF/mods.toml'):
                if name in z.namelist():
                    mods.update(re.findall(r'^\s*modId\s*=\s*[\"\']([^\"\']+)',
                                          z.read(name).decode(), re.M))
    tags = {t for item in dump['items'] for t in item.get('t', [])}
    import registry_static as rs
    registry, raw_tags, _ = rs.scan()
    fluid_tags = raw_tags.get('fluids', {})
    for p in sorted((ROOT / 'pack/kubejs/data').glob('*/tags/fluid/**/*.json')):
        parts = p.relative_to(ROOT / 'pack/kubejs/data').parts
        key = parts[0] + ':' + '/'.join(parts[3:])[:-5]
        data = jload(p)
        old = set() if data.get('replace') else fluid_tags.get(key, set())
        fluid_tags[key] = old | {v if isinstance(v, str) else v['id'] for v in data.get('values', [])}

    def fluid_members(tag, seen=()):
        if tag in seen:
            return set()
        result = set()
        for value in fluid_tags.get(tag, ()):
            if value.startswith('#'):
                result.update(fluid_members(value[1:], (*seen, tag)))
            else:
                result.add(value)
        return result
    definitions = {}
    for jar in sorted((ROOT / 'test-server/mods').glob('*.jar')):
        for name, data, src in jar_jsons(jar.name, r'data/[^/]+/productivebees/.+\.json$'):
            parts = name.split('/')
            definitions[parts[1] + ':' + '/'.join(parts[3:])[:-5]] = (data, src)
    for p in (ROOT / 'pack/kubejs/data').glob('*/productivebees/**/*.json'):
        parts = p.relative_to(ROOT / 'pack/kubejs/data').parts
        definitions[parts[0] + ':' + '/'.join(parts[2:])[:-5]] = (jload(p), str(p.relative_to(ROOT)))
    # BeeReloadListener.prepare 同时注册完整路径和末段别名。
    for key, value in list(definitions.items()):
        ns, path = key.split(':', 1)
        if '/' in path:
            definitions[ns + ':' + path.rsplit('/', 1)[-1]] = value

    def all_of(values):
        return False if False in values else (None if None in values else True)

    def evaluate(c, seen=()):
        ty = c.get('type')
        if ty == 'neoforge:mod_loaded':
            return c['modid'] in mods
        if ty == 'neoforge:tag_empty':
            return c['tag'] not in tags
        if ty == 'productivelib:fluid_tag_empty':
            members = fluid_members(c['tag'])
            confirmed = members & registry['fluids']
            check.trace.append({'流体标签': c['tag'], '静态已注册成员': sorted(confirmed),
                                '标签成员': sorted(members),
                                '依据': 'registry_static.scan：jar含内嵌库及pack标签按replace合并；FluidTagEmptyCondition.test调用IContext.getTag().isEmpty'})
            # 静态注册表可能漏动态注册；有已知成员足以证非空，未知成员不能证空。
            return False if confirmed else (None if members else True)
        if ty == 'neoforge:not':
            value = evaluate(c['value'], seen)
            return None if value is None else not value
        if ty in ('neoforge:and', 'neoforge:or'):
            values = [evaluate(v, seen) for v in c['values']]
            if ty == 'neoforge:and':
                return all_of(values)
            return True if True in values else (None if None in values else False)
        if ty == 'productivebees:bee_exists':
            bee = c['bee']
            if bee in seen:
                return None
            if bee not in definitions:
                check.trace.append({'蜂种': bee, '定义': '全部安装jar及pack中未找到'})
                return False
            data, src = definitions[bee]
            check.trace.append({'蜂种': bee, '定义': src, '条件': data.get('conditions', [])})
            return all_of([evaluate(v, (*seen, bee)) for v in data.get('conditions', [])])
        return None

    def check(data):
        check.trace = []
        return all_of([evaluate(c) for c in data.get('neoforge:conditions', [])])
    return check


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


def unenchanted_block_upper(data, item):
    """无时运工具的方块表上界；未知增产函数直接拒算，不默认为1。"""
    def maximum(value):
        if isinstance(value, (int, float)):
            return value
        ty = value.get('type', '').split(':')[-1]
        if ty == 'uniform':
            return maximum(value['max'])
        if ty == 'constant':
            return value['value']
        raise ValueError('未支持的数量提供器: ' + str(value))

    def entry(e):
        if 'children' in e:
            # alternatives/sequence/group统一相加放宽，忽略互斥条件。
            amount = sum(entry(c) for c in e['children'])
        elif e.get('type', '').split(':')[-1] == 'item':
            amount = 1 if e.get('name') == item else 0
        elif e.get('type', '').split(':')[-1] == 'empty':
            amount = 0
        else:
            raise ValueError('未支持的方块掉落条目: ' + str(e.get('type')))
        if not amount:
            return 0
        for f in e.get('functions', []):
            ty = f['function'].split(':')[-1]
            if ty == 'set_count':
                amount = amount + maximum(f['count']) if f.get('add') else maximum(f['count'])
            elif ty == 'apply_bonus':
                # 数字矿机getDrops只加精准采集，不带fortune；这两公式在0级不增产。
                if f.get('formula') not in ('minecraft:ore_drops', 'minecraft:uniform_bonus_count'):
                    raise ValueError('未支持的零时运公式: ' + str(f))
            elif ty != 'explosion_decay':
                raise ValueError('未支持的方块掉落函数: ' + ty)
        return amount

    total = 0
    for pool in data.get('pools', []):
        if maximum(pool.get('bonus_rolls', 0)) != 0 or pool.get('functions'):
            raise ValueError('尚未核方块池增产')
        total += maximum(pool.get('rolls', 1)) * sum(entry(e) for e in pool.get('entries', []))
    if data.get('functions'):
        raise ValueError('尚未核方块表增产')
    return total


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
    check_bee = bee_conditions(dump)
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
            amount = unenchanted_block_upper(data, it)
            # serverTick一个工作分支至多挖一方块；按每tick挖掘放宽升级周期。
            rows.append(source('数字矿机', it, [path, g['ticksPerMine']],
                HOUR / g['ticksPerMine']['值'],
                f'每tick至多挖1方块×72000×无时运表最大产量{amount}',
                每小时上界=HOUR * amount, 单块最大产量=amount,
                前提='单台矿机，空库存，矿区与能源充足；忽略换矿区耗时；精准采集/普通掉落互斥按相加放宽；矿石非凭空再生',
                代码出处='Mekanism TileEntityDigitalMiner.onUpdateServer/getDrops：单tick一次挖掘；新建充能AtomicDisassembler工具，仅可附加silk_touch 1，无fortune；方块表数量从真实配方读取',
                未验证='仅原生矿机及方块表上界；全局掉落修改器影响待核'))
    drops = ov.entity_drops()
    modifiers = {name.rsplit('/', 1)[-1][:-5]: (data, src) for name, data, src in
                 jar_jsons('ApothicSpawners-1.21.1-1.4.0.jar',
                           r'data/[^/]+/recipe/spawner_modifiers/[^/]+\.json$')}
    delay_data, delay_src = modifiers['min_delay']
    count_data, count_src = modifiers['spawn_count']
    min_delay = delay_data['stat_changes'][0]['min']
    max_count = count_data['stat_changes'][0]['max']
    for ent, items in sorted(drops.items()):
        for it in sorted(items & wanted):
            rows.append(source('Apothic 刷怪笼', it, ['实体战利品表:' + ent,
                'ApothicSpawners-1.21.1-1.4.0.jar:SpawnerLogicExt'],
                max_count * HOUR / min_delay,
                f'升级极值单次生成率：{max_count}×72000/{min_delay} 只/h；不是物品上界，尚未计echoing及每怪掉落',
                生物=ent, 升级出处=[delay_src, count_src],
                代码出处='ApothSpawnerTile$SpawnerLogicExt.serverTick：spawnDelay逐tick递减，spawnCount限制生成循环',
                未验证='此数单位为只/h，非件/h；echoing、击杀条件与掉落数未验证'))
    # jar 与 pack 的门合并，以 pack 为准；以前的实现漏掉了 pack 独有门。
    gates = {n:d for n,d,_ in jar_jsons('GatewaysToEternity-1.21.1-5.1.0.jar', r'data/[^/]+/gateways/.+\.json$')}
    for p in (ROOT / 'pack/kubejs/data').glob('*/gateways/**/*.json'):
        gates['data/' + str(p.relative_to(ROOT / 'pack/kubejs/data'))] = jload(p)
    for path, data in gates.items():
        endless = data.get('type') == 'gateways:endless'
        waves = [data['base_wave']] if endless else data.get('waves', [])
        mobs = collections.Counter()
        rewards = []
        for w in waves:
            for e in w.get('entities', []):
                mobs[e.get('entity')] += e.get('count', 1)
            rewards.extend((r, 1) for r in w.get('rewards', []))
        rewards.extend((r, 1) for r in data.get('rewards', []))
        # 无限门按所有累积修饰器的上限取包络，不漏基础波次，也不将限时当周期。
        for modifier in data.get('modifiers', []):
            mode = modifier.get('application_mode', {})
            maximum = mode.get('max', 1)
            for e in modifier.get('entities', []):
                mobs[e.get('entity')] += maximum * e.get('count', 1)
            rewards.extend((r, maximum) for r in modifier.get('rewards', []))
        setup = sum(w.get('setup_time', 0) for w in waves)
        for ent, count in mobs.items():
            for it in sorted(drops.get(ent, set()) & wanted):
                rows.append(source('门', it, [path, '实体战利品表:' + ent],
                    HOUR * count / max(1, setup),
                    f'波次实体包络{count}只；72000×数量/max(1,准备时间{setup})只/h；物品掉落仍待核',
                    生物=ent, 门类型=data.get('type', 'gateways:normal'),
                    未验证='只/h非件/h；无限门准备时间可能被修饰器缩短，此数仅条件基线'))
        def reward_sources(reward, multiplier):
            ty = reward.get('type', '')
            if ty == 'gateways:counted':
                yield from reward_sources(reward['reward'], multiplier * reward['count'])
            elif ty == 'gateways:stack':
                stack = reward.get('stack', {})
                it = stack.get('id', stack.get('item'))
                if it in wanted:
                    amount = stack.get('count', 1) * multiplier
                    yield source('门直接奖励', it, [path], 每小时上界=HOUR * amount,
                        推导=f'每次完成奖励最多{amount}件×72000tick；按每tick完成一整门/一波放宽',
                        前提='单个门实体；GatewayEntity.tick每tick最多completeWave一次；忽略战斗、准备时间和消耗；非实际速率',
                        代码出处='GatewaysToEternity-1.21.1-5.1.0.jar:GatewayEntity.tick/EndlessGatewayEntity.completeWave',
                        配方=path, 门类型=data.get('type', 'gateways:normal'))
            elif ty == 'gateways:entity_loot':
                ent = reward.get('entity')
                for it in sorted(drops.get(ent, set()) & wanted):
                    yield source('门奖励战利品', it, [path, '实体战利品表:' + str(ent)],
                        生物=ent, 抽取次数=multiplier * reward.get('rolls', 1),
                        未验证='奖励是额外抽表，不是实际击杀；需逐表掉落上界，不能套击杀附魔倍率')
        for reward, multiplier in rewards:
            rows.extend(reward_sources(reward, multiplier))
    bee_cfg = config('productivebees-server.toml')
    bee_recipes = {}
    for jar in ('productivebees-1.21.1-13.14.0.jar', 'productivebeesgenesis-1.0.10.jar'):
        for name, data, src in jar_jsons(jar, r'data/productivebees/recipe/bee_produce/.+\.json$'):
            bee_recipes[name] = (data, src)
    for name, (data, src) in sorted(bee_recipes.items()):
        active = check_bee(data)
        if active is False:
            EXCLUDED.append({'配方': name, '出处': src, '原因': '安装模组/真实标签/蜂种条件为假',
                             '条件': data.get('neoforge:conditions', []), '蜂种定义': check_bee.trace})
            continue
        for out in data.get('results', []):
            obj = out.get('item', {})
            it = obj.get('items') or obj.get('id') or obj.get('item')
            if not isinstance(it, str) or it not in registered:
                continue
            bee = data.get('ingredient')
            comps = obj.get('components', {})
            # 一个品种一行，组件完整保留，禁止把异种蜂蜜脾合并。
            # 独立取最快驻留和最大产出，允许两者不能同时装配，保证是宽上界。
            # 非生产离巢分支 base=timeInHive/2；特殊采集蜂 base=100。
            slots = 4
            base = 100 if bee in ('productivebees:hoarder_bee', 'productivebees:collector_bee') else bee_cfg['timeInHive']['值'] / 2
            cycle = max(20, int(base * max(0, 1 - slots * bee_cfg['timeBonus']['值']) + 20))
            multiplier = 1 + slots * max(bee_cfg[k]['值'] for k in
                ('productivityMultiplier', 'productivityMultiplier2', 'productivityMultiplier3', 'productivityMultiplier4'))
            trials = math.ceil(multiplier)
            batch = out.get('max', out.get('min', 1))
            # Omega/方块升级的蜜脾块可拆4份；非蜜脾也乘4是有意放宽。
            # 一小时起点已有快完成批次，ceil周期覆盖边界。
            bound = math.ceil(HOUR / cycle) * trials * batch * 4
            rows.append(source('蜜蜂', it, [src, bee_cfg['timeInHive'], bee_cfg['timeBonus']],
                HOUR / (bee_cfg['timeInHive']['值'] + 20) * out.get('chance', 1),
                f'推算宽上界：ceil(72000/{cycle})×ceil({multiplier:g})×{batch}×4={bound}；最快驻留与最大生产倍率独立取极值，忽略飞行、失败概率；乘4包含蜜脾块拆解',
                品种=bee, 组件=comps, 生效条件=data.get('neoforge:conditions', []), 条件求值=active,
                蜂种定义=check_bee.trace,
                每小时上界=bound,
                上界单位='蜜脾等价件/h/只（含方块拆解；非蜜脾乘4仅放宽）',
                前提='一只对应品种蜂；四升级槽每槽1件；仅本蜂箱原生生产，不含外部时间加速；条件求值只证明配方加载，不证明玩家已获得蜂',
                升级配置={k: bee_cfg[k] for k in ('productivityMultiplier', 'productivityMultiplier2', 'productivityMultiplier3', 'productivityMultiplier4')},
                代码出处='productivebees-1.21.1-13.14.0.jar:AdvancedBeehiveBlockEntity.<init>/getTimeInHive/beeReleasePostAction；AdvancedBeehiveBlockEntityAbstract.getTimeInHive；BeeHelper.getBeeProduce/lambda$getBeeProduce$0；内嵌productivelib UpgradeHandler.getSlotLimit/IUpgradeableBlockEntity.getUpgradeCount；recipe/comb_block/*',
                条件依据='BeeExistsCondition.test → BeeReloadListener.getCondition → conditions；modId来自安装jar元数据，tag_empty来自x4dump真实物品标签',
                未验证='后续处理链尚未连接；未知条件不作可用来源；数值为乐观上界，不是实际速率'))

    # 蜜脾按组件连离心产物。只给单蜂供给的宽上界，假定下游即时处理；
    # 不把离心机吞吐量冒充资源生产率，也不把不同蜂种组件混合。
    bee_sources = [r for r in rows if r['源'] == '蜜蜂' and r['条件求值'] is True]
    tags = collections.defaultdict(set)
    for item in dump['items']:
        for tag in item.get('t', []):
            tags[tag].add(item['id'])
    # 从真实配方发现单料压制；只接确定的同一种物品，不猜标签替代物。
    packing = []
    for recipe in dump['recipes']:
        inputs = recipe.get('i', [])
        if recipe.get('o') not in wanted or recipe['ty'] != 'minecraft:crafting' or len(inputs) < 2:
            continue
        ingredients = [dump['ingredients'][int(i)] for i in inputs]
        if len(set(ingredients)) == 1 and len(ingredients[0].split()) == 1:
            packing.append((recipe, ingredients[0], len(inputs)))
    chain_wanted = wanted | {item for _, item, _ in packing}
    centrifuges = {}
    for jar in ('productivebees-1.21.1-13.14.0.jar', 'productivebeesgenesis-1.0.10.jar'):
        for name, data, src in jar_jsons(jar, r'data/[^/]+/recipe/centrifuge/.+\.json$'):
            centrifuges[name] = (data, src)
    for name, (data, src) in sorted(centrifuges.items()):
        if check_bee(data) is not True:
            continue
        ingredient = data.get('ingredient', {})
        if ingredient.get('type') != 'productivebees:component':
            continue
        matching = [b for b in bee_sources if b['物品'] == ingredient.get('items') and
                    b.get('组件') == ingredient.get('components')]
        # 多个output同指一物品时按和算上界，不能各算一行低估总量。
        amounts = collections.Counter()
        for output in data.get('outputs', []):
            obj = output.get('item', {})
            targets = tags.get(obj['tag'], set()) if 'tag' in obj else {obj.get('item') or obj.get('id')}
            for target in targets & chain_wanted:
                amounts[target] += output.get('max', output.get('min', 1))
        for bee in matching:
            for item, amount in sorted(amounts.items()):
                bound = bee['每小时上界'] * amount
                rows.append(source('蜜蜂离心链', item, [*bee['出处'], src],
                    品种=bee['品种'], 配方=name, 每小时上界=bound,
                    推导=f'单蜂蜜脾等价上界{bee["每小时上界"]}×每脾配方最大产出{amount}={bound}；概率按必成放宽',
                    前提='同品种单蜂、空库存起算；下游离心即时无限处理是有意放宽，不声称实际吞吐；不含额外外购蜜脾',
                    上游推导=bee['推导'], 组件=bee['组件'], 条件求值=True,
                    代码出处='CentrifugeBlockEntity.completeRecipeProcessing及lambda$completeRecipeProcessing$2：消耗批量输入；nextInt(min,max)乘同一批量，stability只改变成功概率',
                    未验证='蜂种获取与实际运行速率未验证；这里只验证组件及物料倍率'))

    centrifuge_sources = [r for r in rows if r['源'] == '蜜蜂离心链']
    for recipe, ingredient, count in packing:
        for upstream in centrifuge_sources:
            if upstream['物品'] != ingredient:
                continue
            batch = recipe.get('n', 1)
            bound = math.floor(upstream['每小时上界'] / count) * batch
            rows.append(source('蜜蜂压制链', recipe['o'],
                [*upstream['出处'], 'tools/reports/costaudit/x4dump.json:' + recipe['id']],
                品种=upstream['品种'], 配方=recipe['id'], 每小时上界=bound,
                推导=f'单蜂离心供给{upstream["每小时上界"]}件/h；floor(供给/{count})×{batch}={bound}',
                上游推导=upstream['推导'], 输入物品=ingredient,
                前提='空库存单蜂供给；配方可用Create机械合成，下游即时处理仅用于放宽物料上界；非实际加工速率',
                未验证='蜂种获取与机械合成实际吞吐未验证；只闭合真实配方物料连接'))

    recipe_data = {}
    for path, data in files.items():
        match = re.match(r'data/([^/]+)/recipes?/(.+)\.json$', path)
        if match:
            recipe_data[match[1] + ':' + match[2]] = (data, path)
    # 加工源按真实配方逐产物，保留输入依赖；加工不是无中生有。
    for r in dump['recipes']:
        if r.get('o') not in wanted:
            continue
        if r['ty'].startswith(('mekanism:', 'create:')) or (r['ty'] in ('minecraft:smelting', 'minecraft:blasting') and r['o'].startswith(('mekanism:', 'create:'))):
            row = source('Mek 加工' if r['ty'].startswith('mekanism:') or r['ty'] == 'minecraft:smelting' else ('高炉' if r['ty'] == 'minecraft:blasting' else 'Create 加工'),
                r['o'], ['tools/reports/costaudit/x4dump.json:' + r['id']],
                None, '真实配方每批产出 ' + str(r.get('n', 1)) + '；速率依具体机器/升级/供料',
                配方=r['id'], 类型=r['ty'], 输入索引=r['i'], 未验证='未把所有机器一律套200T；需各类型代码或数据时长')
            machines = {'mekanism:enriching': 'TileEntityEnrichmentChamber',
                        'mekanism:crushing': 'TileEntityCrusher',
                        'mekanism:metallurgic_infusing': 'TileEntityMetallurgicInfuser'}
            if r['ty'] == 'minecraft:smelting':
                machines[r['ty']] = 'TileEntityEnergizedSmelter'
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
            if r['ty'] == 'minecraft:blasting':
                # 原版高炉可经漏斗自动供料；不将其冒充Mek电炉配方。
                row.update(每小时上界=HOUR * r.get('n', 1),
                    推导=f"单高炉serverTick至多完成一次burn；72000×每批产量{r.get('n', 1)}",
                    前提='单个原版高炉；忽略燃料与烹饪时间的乐观上界；输入可续另核；不是Mek电炉速率',
                    代码出处='Minecraft 1.21.1 AbstractFurnaceBlockEntity.serverTick：cookingProgress达到cookingTotalTime后调用burn一次并清零')
                row.pop('未验证')
            if r['ty'] == 'create:milling':
                raw, recipe_path = recipe_data.get(r['id'], ({}, None))
                results = raw.get('results', [])
                count = sum(o.get('count', 1) for o in results
                            if o.get('id', o.get('item')) == r['o'])
                if not count:
                    rows.append(row)
                    continue
                row['出处'].append(recipe_path)
                row.update(每小时上界=HOUR * count,
                    推导=f'单磨石tick至多process一次，每次消耗1原料；72000×配方最大产出{count}',
                    前提='推算宽上界，忽略加工时间与概率，供料供能输出空间充足；非可再生供给',
                    代码出处='Create jar:MillstoneBlockEntity.tick/process；tick调用process后return，process消耗1个输入并rollResults一次')
                row.pop('未验证')
            rows.append(row)
    connected = {row['物品'] for row in rows}
    for r in dump['recipes']:
        if r.get('o') not in wanted - connected or r['ty'] != 'minecraft:crafting':
            continue
        rows.append(source('Create 机械合成', r['o'], ['tools/reports/costaudit/x4dump.json:' + r['id']],
            配方=r['id'], 输入索引=r['i'], 每小时上界=HOUR * r.get('n', 1),
            推导=f"终端合成器每tick至多tryToApplyRecipe一次；72000×配方每批产量{r.get('n', 1)}",
            前提='一组匹配此配方的机械合成器；持续供料供能；忽略组装传递时间的宽上界；不代表上游可再生',
            代码出处='Create jar:MechanicalCrafterBlockEntity.tick ASSEMBLING分支调用RecipeGridHandler.tryToApplyRecipe一次后切换阶段'))
    # 拆解台是插入调用时同步出货，没有每tick加工周期；不能伪造单台固定速率。
    for name, data, src in jar_jsons('Apotheosis-1.21.1-8.9.0.jar',
                                    r'data/[^/]+/recipe/salvaging/.+\.json$'):
        for out in data.get('outputs', []):
            item = out.get('stack', {}).get('id')
            if item not in wanted:
                continue
            rows.append(source('Apotheosis 自动拆解', item, [src],
                配方=name, 每次插入最大产量=out['max_count'] * out['stack'].get('count', 1),
                输入条件=data.get('input'), 计量角色='转换边', 上游连接=[],
                前提='无独立单台速率，按上游计；仅手工/探索供料不构成自动化源',
                代码出处='Apotheosis-1.21.1-8.9.0.jar:SalvagingTableTile$SalvagingItemHandler.insertItem；getSalvageResults后同步插入输出并返回输入count-1；SalvagingTableTile无ticker',
                未验证='待将具体输入及其组件连接到有内置速率的上游；未连接前不报告自动化产量'))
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
    EXCLUDED.clear()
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
            if cap is None:
                issues.append({'键': '出口基准缺失:' + e['类型'] + ':' + item,
                    '物品': item, '出口': e['类型'],
                    '性质': '无限重复消耗没有有限吃满容量；当前需求只有用途集合，没有目标装备数/循环次数与时间窗，无法进行一台一天吃满判定',
                    '出处': e['出处']})
            for s in srcs:
                if s.get('计量角色') == '转换边':
                    continue
                if s.get('条件求值') is None and s['源'] == '蜜蜂':
                    continue
                rate = s.get('每小时上界')
                if cap and rate and rate * 24 >= cap:
                    identity = s.get('配方') or s.get('品种') or s.get('生物') or s['源']
                    issues.append({'键': '出口候选:' + e['键'] + ':' + str(identity),
                                   '物品': item, '源': s['源'], '乐观上界日产量': rate * 24,
                                   '出口库存': cap, '性质': '乐观上界候选，非确定打穿；加工能力需另核输入供给', '推导': s['推导']})
        table.append(row)
    known = jload(KNOWN) if KNOWN.exists() else []
    keys = {k['键'] for k in known}
    # 缺数也是问题，不能以无源/正常静默漏掉。
    for kind in sorted({s['源'] for s in sources}):
        if any(s['每小时上界'] is None for s in sources if s['源'] == kind):
            issues.append({'键': '边界:' + kind, '性质': '静态产能硬上界未验证'})
    unknown_bees = [s for s in sources if s['源'] == '蜜蜂' and s['条件求值'] is None]
    for bee in sorted({s['品种'] for s in unknown_bees}):
        issues.append({'键': '蜂种条件:' + str(bee), '性质': '条件尚未求值，不能当作已验证来源'})
    for d in table:
        if not d['源']:
            issues.append({'键': '未建模:' + d['物品'], '性质': '需求未连接具体自动源', '另有来源': d['另有来源'], '依据': d['来源依据']})
    opened = [i for i in issues if i['键'] not in keys]
    gaps = [s for s in sources if s['每小时上界'] is None]
    incomplete = len(gaps) + sum(not d['源'] for d in table) + len(unknown_bees)
    namespaces = {r['mod'] for r in full.values() if r.get('mod')}
    covered = sorted({s['物品'].split(':')[0] for s in sources if s['物品'] in wanted})
    unmodeled = {ns: ('需求物品存在但未连接本层产出源' if any(i.startswith(ns + ':') for i in wanted) else '本层需求无此命名空间物品') for ns in sorted(namespaces - set(covered))}
    report = {'卡': 'K26d', '证据': '静；矿脉、部分Mek及蜜蜂与离心物料链有条件上界，剩余缺口见缺上界行数；蜂种条件按安装包和真实标签求值',
        '口径': {'需求': '复用 overlaycheck.loop_demand；系统回收补入；岛上专卖花铜币不收物品，非物品出口',
                 '下界': '停机/缺料为0；条件基线是给定假设期望，不充当硬上界',
                 '打穿': '全部已知上界逐物品比较；一天乐观产量吃满出口仅列候选，需核条件与原料，不视为确定打穿；市场共享降价另列',
                 '纯等待': '只有排除其他来源、有效上界低于需求1/10才成立；缺数明确未验证'},
        '需求': demand, '产出源': sources, '排除配方': EXCLUDED, '对照': table, '问题': issues, '未记录问题': opened, '未完成连接数': incomplete, '缺上界行数': len(gaps),
        '覆盖': {'总命名空间': len(namespaces), '已连接需求物品命名空间': covered, '未覆盖理由': unmodeled}}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f'产能表：需求 {len(demand)}，产出源 {len(sources)}，覆盖 {len(covered)}/{len(namespaces)}；问题 {len(issues)}，未记录 {len(opened)}')
    for i in opened:
        print(json.dumps(i, ensure_ascii=False))
    print(f'未完成连接 {incomplete}（其中缺上界 {len(gaps)} 行）；known不豁免未完成项')
    return bool(opened or incomplete)


if __name__ == '__main__':
    raise SystemExit(main())
