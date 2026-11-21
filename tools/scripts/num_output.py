#!/usr/bin/env python3
"""K26d：从实际物品连接产出与出口；静态基线和未验证上界分列。"""
import collections
import hashlib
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
ITEM_LEDGER = Path(__file__).with_name('item_ledger.json')
HOUR = 72000  # 20 TPS 下一小时
EXCLUDED = []
MODEL_EVIDENCE = {}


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



def sell_logic():
    """回收判定只依赖定价/回收代码；只取这几段做指纹，改账房其他功能不使旧裁定失效。找不到任一段即报错，避免改名后静默漏核。"""
    js = (ROOT / 'pack/kubejs/server_scripts/20_economy.js').read_text()
    parts = []
    for name in ('marketView', 'market', 'featured', 'price', 'undoMarket'):
        m = re.search(r'\n  function ' + name + r'\(.*?(?=\n  (?:function |//|var ))', js, re.S)
        if not m:
            raise SystemExit(f'num_output: 20_economy.js 找不到 function {name}，回收指纹无法计算')
        parts.append(m.group(0))
    for pat in (r"else if\(kind==='syssell'\).*?(?=\n    \} else )", r"\n      if\(kind==='syssell'\) \{.*?\n      \}"):
        m = re.search(pat, js, re.S)
        if not m:
            raise SystemExit(f'num_output: 20_economy.js 找不到 syssell 分支（{pat}），回收指纹无法计算')
        parts.append(m.group(0))
    return '\n'.join(parts).encode()


def demands(rounds):
    import overlaycheck as ov
    eco = jload(CFG / 'liandong_economy.json')
    need = ov.loop_demand()
    rows = []
    for item, uses in sorted(need.items()):
        orders = [o for o in eco['orders'].values() if o['item'] == item]
        states = {(0, 0): 0}
        for order in orders:
            nxt = dict(states)
            for (count, pay), quantity in states.items():
                if count < eco['daily_orders'] and pay + order['pay'] <= eco['daily_copper']:
                    key = (count + 1, pay + order['pay'])
                    nxt[key] = max(nxt.get(key, 0), quantity + order['count'])
            states = nxt
        rows.append({'物品': item, '用途': sorted(uses),
                     '每日有上限需求': max(states.values()),
                     '每日需求口径': '当天有此委托时、单物品在daily_orders/daily_copper内可交最大件数；每张限一次，不保证每日出现',
                     '无上限出口': []})
    by = {r['物品']: r for r in rows}
    for key, o in eco['system']['sell'].items():
        row = by.setdefault(o['item'], {'物品': o['item'], '用途': [], '每日有上限需求': 0, '无上限出口': []})
        # JS Math.round(x) 对非负数等于 floor(x+.5)，价格为零便拒收。
        k, mult = eco['system']['market_k'], eco['system']['featured_mult']
        batches = math.floor(2 * o['pay'] * mult * k - k) + 1
        row['无上限出口'].append({'类型': '系统回收', '键': key,
            '每日最高价库存吃满件数': batches * o['count'],
            '空库存至拒收的铜币宽上界': sum(math.floor(o['pay'] * mult * k / (k + sold) + .5) for sold in range(max(0, batches))),
            '推导': f'floor(2×{o["pay"]}×{mult}×{k}-{k})+1 批，每批 {o["count"]} 件',
            '限制': '全服市场共享销量、降价至零拒收；库存是从销量0到拒收的最高价包络，并非每日刷新，跨日销量减半',
            '判定基准指纹': hashlib.sha256(json.dumps({'sell': o, 'k': k, 'featured_mult': mult}, sort_keys=True).encode()
                + sell_logic()).hexdigest(),
            '出处': ['pack/kubejs/config/liandong_economy.json:system.sell.' + key,
                     'pack/kubejs/server_scripts/20_economy.js:price/syssell']})
    for r in by.values():
        for use in r['用途']:
            key = '淬炼' if use.startswith('淬炼') else use
            if key in rounds:
                r['无上限出口'].append({'类型': use, '每日最高价库存吃满件数': None,
                    '完整一轮键': key, '出处': rounds[key]['出处']})
    return sorted(by.values(), key=lambda r:r['物品'])


def entity_tag_members(tag):
    """合并实际entity_type标签，展开嵌套；同名资源pack覆盖jar。"""
    import registry_static as rs
    # iter_files可多次返回同路径；标签必须合并而非只取最后一个。
    combined = collections.defaultdict(list)
    for _, path, reader in rs.iter_files(only=('data/',)):
        if '/tags/entity_type/' not in path:
            continue
        data = rs.parse_json(reader())
        if data is None:
            continue
        if data.get('replace'):
            combined[path] = []
        combined[path].extend(data.get('values', []))
    for p in (ROOT / 'pack/kubejs/data').glob('*/tags/entity_type/**/*.json'):
        path = 'data/' + str(p.relative_to(ROOT / 'pack/kubejs/data'))
        data = jload(p)
        if data.get('replace'):
            combined[path] = []
        combined[path].extend(data.get('values', []))
    def expand(name, seen=()):
        if name in seen:
            return set()
        ns, key = name.split(':', 1)
        result = set()
        for value in combined.get(f'data/{ns}/tags/entity_type/{key}.json', []):
            value = value['id'] if isinstance(value, dict) else value
            result.update(expand(value[1:], (*seen, name)) if value.startswith('#') else {value})
        return result
    return expand(tag)


def progress_rounds():
    """吸收马尔可夫链：从0级到满级的逐级访问期望，失败回退照实际脚本。"""
    cfg = jload(CFG / 'liandong_quench.json')
    n = cfg['max_level']
    # v_j - sum_i P(i,j) v_i = [j==0]，逐级访问次数。
    a = [[float(i == j) for i in range(n)] + [float(j == 0)] for j in range(n)]
    for i, step in enumerate(cfg['steps'][:n]):
        chance = step['chance']
        if i + 1 < n:
            a[i + 1][i] -= chance
        down = i - step.get('fail_drop', 0)
        if not 0 <= down < n:
            raise ValueError('淬炼失败回退超出状态空间')
        a[down][i] -= 1 - chance
    for col in range(n):
        pivot = max(range(col, n), key=lambda j: abs(a[j][col]))
        a[col], a[pivot] = a[pivot], a[col]
        div = a[col][col]
        if abs(div) < 1e-12:
            raise ValueError('淬炼满级不可达或期望不稳定')
        a[col] = [v / div for v in a[col]]
        for j in range(n):
            if j != col:
                factor = a[j][col]
                a[j] = [v - factor * w for v, w in zip(a[j], a[col])]
    visits = [row[-1] for row in a]
    materials = collections.Counter()
    copper = 0
    for count, step in zip(visits, cfg['steps'][:n]):
        materials[step['material']] += 5 * count
        copper += 5 * count * step['fee']
    epoch = jload(CFG / 'liandong_epoch.json')
    import overlaycheck as ov
    boss_ids = entity_tag_members('c:bosses')
    blacklisted = entity_tag_members('apothic_spawners:blacklisted_from_spawners')
    drops = ov.entity_drops()
    boss_materials = {v['id'] for v in epoch['key']
        if (providers := {ent for ent, items in drops.items() if v['id'] in items})
        and providers <= (boss_ids & blacklisted)}
    return {
        '淬炼': {'目标': '1武器+4甲从0到max_level；期望值，不是必成上界',
            '组分': dict(materials), '铜币': copper, '全成功最低铜币': 5 * sum(step['fee'] for step in cfg['steps'][:n]), '单装备各级期望尝试': visits,
            '推导': 'v=e0+P转置×v；每次扣1材料和fee；五件装备乘5。磨损不改变等级和每次消耗，维修成本未计',
            '瓶颈': [{'组分': '铜币', '理由': '每次尝试交fee，当前日常货币出口受每日上限；额外无上限货币来源由K26f核验',
                '出处': ['pack/kubejs/config/liandong_economy.json:daily_copper/daily_orders',
                         'pack/kubejs/server_scripts/45_quench.js:charge']}],
            '判定': '本卡不判打穿：货币瓶颈；无上限货币来源待K26f',
            '出处': ['pack/kubejs/config/liandong_quench.json', 'pack/kubejs/server_scripts/45_quench.js:attempt/charge']},
        '纪元钥匙': {'目标': '一把钥匙', '组分': {v['id']: v['count'] for v in epoch['key']},
            '瓶颈': [{'组分': v['id'], '理由': '配置战斗组分；来源是首领掉落，刷怪笼黑名单含c:bosses；门仍须战斗，不等于自动击杀',
                '出处': ['pack/kubejs/config/liandong_epoch.json:key',
                    'tools/reports/costaudit/full.json:' + v['id'],
                    'ApothicSpawners-1.21.1-1.4.0.jar!data/apothic_spawners/tags/entity_type/blacklisted_from_spawners.json',
                    "L_Ender's Cataclysm 1.21.1-3.33.jar!data/c/tags/entity_type/bosses.json"]}
                for v in epoch['key'] if v['id'] in boss_materials],
            '判定': '本卡不判打穿：首领组分瓶颈' if boss_materials else '未验证：需比较全部自动组分',
            '出处': ['pack/kubejs/config/liandong_epoch.json:key']}}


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
                if f.get('formula') == 'minecraft:binomial_with_bonus_count':
                    amount += f['parameters']['extra']
                elif f.get('formula') not in ('minecraft:ore_drops', 'minecraft:uniform_bonus_count'):
                    raise ValueError('未支持的零时运公式: ' + str(f))
            elif ty != 'explosion_decay':
                raise ValueError('未支持的方块掉落函数: ' + ty)
        return amount

    total = 0
    for pool in data.get('pools', []):
        if maximum(pool.get('bonus_rolls', 0)) != 0 or pool.get('functions'):
            raise ValueError('尚未核方块池增产')
        total += maximum(pool.get('rolls', 1)) * sum(entry(e) for e in pool.get('entries', []))
    if any(f['function'].split(':')[-1] != 'explosion_decay' for f in data.get('functions', [])):
        raise ValueError('尚未核方块表增产')
    return total


class LootUpper:
    """实际战利品表的宽上界。互斥分支相加，条件按真，不以概率折损上界。"""
    def __init__(self, files, dump):
        self.tables = {}
        for path, data in files.items():
            m = re.match(r'data/([^/]+)/loot_tables?/(.+)\.json$', path)
            if m:
                self.tables[m[1] + ':' + m[2]] = (data, path)
        self.tags = collections.defaultdict(set)
        for item in dump['items']:
            for tag in item.get('t', []):
                self.tags[tag].add(item['id'])
        self.gear_items = {item['id'] for item in dump['items'] if item.get('dmg') or item.get('tool')}
        for _, data, _ in jar_jsons('Apotheosis-1.21.1-8.9.0.jar', r'data/apotheosis/affix_loot_entries/.+\.json$'):
            if isinstance(data.get('stack'), dict):
                self.gear_items.add(data['stack']['id'])
        # 原生附魔Mutable.set/upgrade钳至255；Ars DRYGMY是有界属性，
        # 原生法术书10格（infiniteSpells=false、无bonusGlyphSlots覆写）。
        # Artifacts帽子头饰槽1+原版头盔槽1分别算，允许重复是有意放宽。
        ars = (ROOT / 'test-server/config/ars_nouveau-server.toml').read_text()
        if not re.search(r'infiniteSpells\s*=\s*false', ars):
            raise ValueError('Ars无限法术长度已启用，需重核抢夺宽上界')
        self.looting = max(255, 10) + 1024 + 2 * config('artifacts/items.toml')['lootingLevelBonus']['值']
        props = (ROOT / 'test-server/server.properties').read_text()
        self.players = int(re.search(r'^max-players=(\d+)', props, re.M)[1])
        self.cache = {}
        self.modifiers, active = {}, []
        gem_definitions = {}
        import registry_static as rs
        def consume(path, data):
            nonlocal active
            if path == 'data/neoforge/loot_modifiers/global_loot_modifiers.json':
                if data.get('replace'):
                    active = []
                active.extend(data.get('entries', []))
            m = re.match(r'data/([^/]+)/loot_modifiers/(.+)\.json$', path)
            if m and path != 'data/neoforge/loot_modifiers/global_loot_modifiers.json':
                self.modifiers[m[1] + ':' + m[2]] = (data, path)
        for _, path, reader in rs.iter_files(only=('data/',)):
            if '/loot_modifiers/' in path:
                data = rs.parse_json(reader())
                if data is not None:
                    consume(path, data)
            elif '/gems/' in path and path.endswith('.json'):
                data = rs.parse_json(reader())
                if data is not None:
                    gem_definitions[path] = data
        for path in (ROOT / 'pack/kubejs/data').rglob('*.json'):
            if '/loot_modifiers/' in str(path):
                consume('data/' + str(path.relative_to(ROOT / 'pack/kubejs/data')), jload(path))
            elif '/gems/' in str(path):
                gem_definitions['data/' + str(path.relative_to(ROOT / 'pack/kubejs/data'))] = jload(path)
        self.active = list(dict.fromkeys(active))
        missing = set(self.active) - self.modifiers.keys()
        if missing:
            raise ValueError('全局修改器声明缺资源:' + str(sorted(missing)))
        self.global_cache = {}
        self.applicable_cache = {}
        self.audit = {}
        self.entity_tags = {}
        frozen = [(d, b, path) for path, d in gem_definitions.items() for b in d.get('bonuses', [])
                  if b['type'] == 'apotheosis:frozen_drops']
        if len(frozen) != 1 or frozen[0][0].get('unique') is not True or frozen[0][1].get('gem_class') != 'apotheosis:melee_weapon':
            raise ValueError('冻结宝石数量/唯一性/装备位置改变，必须重核叠加上界')
        self.frozen_mult = math.ceil(1 + max(frozen[0][1]['values'].values()))

    def condition(self, c, table, actor='按实体表'):
        ty = c.get('condition', '').split(':')[-1]
        if ty == 'loot_table_id':
            return c['loot_table_id'] == table
        if ty in ('killed_by_player', 'killed_by_real_player') and ':entities/' not in table:
            return False  # 方块/钓鱼表没有LAST_DAMAGE_PLAYER，与THIS_ENTITY不同。
        if ty == 'entity_properties' and c.get('entity') == 'this':
            if actor is None:
                return False
            target = c.get('predicate', {}).get('type')
            entity = table.replace(':entities/', ':', 1) if actor == '按实体表' and ':entities/' in table else actor
            if isinstance(target, str) and entity != '按实体表':
                if target.startswith('#'):
                    if target[1:] not in self.entity_tags:
                        self.entity_tags[target[1:]] = entity_tag_members(target[1:])
                    return entity in self.entity_tags[target[1:]]
                return target == entity
        if ty == 'block_state_property' and ':blocks/' in table and 'block' in c:
            return c['block'] == table.replace(':blocks/', ':', 1)
        if ty == 'inverted':
            value = self.condition(c['term'], table, actor)
            return None if value is None else not value
        if ty in ('all_of', 'any_of'):
            values = [self.condition(v, table, actor) for v in c['terms']]
            if ty == 'all_of':
                return False if False in values else (None if None in values else True)
            return True if True in values else (None if None in values else False)
        return None  # 非ID条件按可能成立放宽，不能把未知反转成假。

    def global_table(self, table, item, seen=(), actor='按实体表'):
        key = (table, item, actor)
        if key in self.global_cache:
            return self.global_cache[key]
        if table in seen:
            raise ValueError('全局追加表递归环:' + table)
        amount = self.table(table, item)
        table_fields = {'neoforge:add_table': 'table', 'farmersdelight:add_loot_table': 'table',
            'irons_spellbooks:append_loot': 'key', 'irons_spellbooks:replace_loot': 'key',
            'artifacts:roll_loot_table': 'lootTable', 'sophisticatedbackpacks:inject_loot': 'loot_table'}
        independent = {'apothic_enchanting:warden_tendril', 'relics:relic_loot',
            'lightmanscurrency:coins_in_chests', 'apotheosis:gems', 'apotheosis:affix_conversion',
            'apotheosis:affix_loot', 'supplementaries:replace_rope',
            'productivelib:container_contents_modifier', 'twilightforest:giant_block_grouping',
            'twilightforest:fiery_pick_smelting'}
        scope = (table, actor)
        if scope not in self.applicable_cache:
            eligible = []
            for name in self.active:
                data, path = self.modifiers[name]
                if not any(self.condition(c, table, actor) is False for c in data.get('conditions', [])):
                    eligible.append(name)
                self.audit.setdefault(name, {'类型': data['type'], '出处': path, '口径': '按实际根表ID筛选；其余条件取可能成立'})
            self.applicable_cache[scope] = eligible
        for name in self.applicable_cache[scope]:
            data, path = self.modifiers[name]
            ty = data['type']
            if ty in table_fields:
                amount += self.table(data[table_fields[ty]], item)
                explanation = '追加/替换表按追加放宽；原生getRandomItemsRaw不重复执行全局修改器，递归只核表内子表'
            elif ty in ('farmersdelight:add_item', 'lightmanscurrency:bonus_item', 'tide:single_item', 'moonlight:add_item'):
                obj = data['item']
                target = obj if isinstance(obj, str) else obj['id']
                count = data.get('count', 1) if isinstance(obj, str) else obj.get('count', 1)
                amount += self.maximum(count) if target == item else 0
                explanation = '读取实际添加物品及数量，概率按必成'
            elif ty == 'farmersdelight:replace_item':
                if data['added_item'] == item:
                    amount += self.maximum(data.get('count', 1))
                explanation = '替换按额外增加放宽，移除不抵消上界'
            elif ty in ('productivelib:item_modifier', 'productivelib:ingredient_modifier'):
                obj = data['addition']
                target = obj.get('id', obj.get('items'))
                amount += obj.get('count', 1) if target == item else 0
                explanation = '实际addition物品/组件；replace不扣减'
            elif ty in ('cold_sweat:mob_drops', 'cold_sweat:piglin_barters'):
                amount += sum(self.maximum(a.get('count', 1)) for a in data.get('additions', []) if a['item'] == item)
                explanation = '全部addition最大数相加，移除不抵消上界'
            elif ty in ('farmersdelight:pastry_slicing', 'brewinandchewin:slicing'):
                if data['slice'] == item:
                    raise ValueError('需求进入糕点切片全局修改器，需补切片倍率:' + name)
                explanation = '切片产物不是本层需求物品'
            elif ty == 'apotheosis:code_hook':
                # 冻结宝石是唯一直接增量的modifyLoot实现；本函数最后统一乘。
                explanation = '实体冻结宝石统一乘宽倍率；方块工具无神化组件；Stoneforming/DropTransform为等量转物品，不增量'
            elif ty in ('apotheosis:gems', 'apotheosis:affix_loot') and item in ('@装备', 'apotheosis:gem'):
                if (item == '@装备') == (ty == 'apotheosis:affix_loot'):
                    ns, root = table.split(':', 1)
                    amount += sum(1 for e in data.get('entries', [])
                        if ('domain' not in e.get('pattern', {}) or e['pattern']['domain'] == ns)
                        and re.fullmatch(e.get('pattern', {}).get('path_regex', '.*'), root))
                explanation = '神化注入每个匹配entry最多1件装备/宝石；概率与稀有度限制按有利放宽，供拆解物料包络'
            elif ty == 'ars_nouveau:dungeon_loot':
                if item == 'ars_nouveau:source_gem':
                    amount += 5 * data.get('common_rolls', 3)
                elif item == '@装备':
                    amount += data.get('common_rolls', 3) + data.get('uncommon_rolls', 2) + 2 * data.get('rare_rolls', 1)
                explanation = 'DungeonLootTables源码：本层原料仅BASIC的source_gem，每次1+nextInt(5)最多5；装备包络连同每次1件的额外法术书一并放宽；ArsAdditions只加WarpScroll和替换仪式'
            elif ty in independent:
                explanation = '生成装备/宝石/货币或移除转换；不直接增加本层原料。拆解另接供料边'
            else:
                raise ValueError('未支持的全局修改器:' + ty)
            self.audit[name] = {'类型': ty, '出处': path, '口径': explanation}
        if ':entities/' in table:
            # Queen宝石unique、限近战武器；原表+ceil(2.25倍原表) <=4倍。
            amount *= self.frozen_mult
        self.global_cache[key] = amount
        return amount

    def maximum(self, value):
        if isinstance(value, (int, float)):
            return max(0, value)
        ty = value.get('type', '').split(':')[-1]
        if ty in ('uniform', '') and 'max' in value:
            return self.maximum(value['max'])
        if ty == 'constant':
            return self.maximum(value['value'])
        if ty == 'binomial':
            return self.maximum(value['n'])
        if ty == 'multiplayer_rolls':
            return self.maximum(value['default_rolls']) + self.players * self.maximum(value['per_player_rolls'])
        if ty == 'looting_rolls':
            return self.maximum(value['base_value']) + self.looting
        raise ValueError('未支持的数量提供器:' + str(value))

    def functions(self, amount, functions):
        if not amount:
            return 0
        harmless = {'furnace_smelt', 'enchant_with_levels', 'enchant_randomly',
                    'set_potion', 'set_name', 'set_ominous_bottle_amplifier',
                    'apply_fish_entity_length', 'randomize_spell', 'explosion_decay',
                    'set_contents', 'grottol_death_type', 'set_damage', 'set_components',
                    'set_attributes', 'copy_name', 'copy_components', 'copy_custom_data',
                    'copy_state', 'set_lore', 'set_enchantments', 'limit_count',
                    'set_instrument', 'set_stew_effect', 'exploration_map', 'set_fireworks',
                    'set_written_book_pages', 'randomize_ring_enhancement', 'model_variant',
                    'set_furled_map', 'copy_backpack_data', 'copy_storage_data'}
        for f in functions:
            ty = f['function'].split(':')[-1]
            if ty == 'set_count':
                # 对组合条目允许每个原有单位各拿一次set_count，宁宽不低估。
                amount *= 1 + self.maximum(f['count']) if f.get('add') else max(1, self.maximum(f['count']))
            elif ty == 'enchanted_count_increase':
                multiplier = 1 + math.ceil(self.maximum(f['count']) * self.looting)
                amount *= multiplier
            elif ty == 'multiplayer_addition':
                amount *= 1 + self.players * self.maximum(f['extra_count_per_player'])
            elif ty == 'apply_bonus':
                formula = f.get('formula', '').split(':')[-1]
                if formula == 'binomial_with_bonus_count':
                    amount *= 1 + self.looting + f['parameters']['extra']
                elif formula == 'ore_drops':
                    amount *= self.looting + 1
                elif formula == 'uniform_bonus_count':
                    amount *= 1 + self.looting * f['parameters']['bonusMultiplier']
                else:
                    raise ValueError('未支持的增产公式:' + str(f))
            elif ty not in harmless:
                raise ValueError('未支持的掉落函数:' + ty)
        return amount

    def entry(self, entry, item, seen):
        ty = entry.get('type', '').split(':')[-1]
        if 'children' in entry:
            amount = sum(self.entry(child, item, seen) for child in entry['children'])
        elif ty == 'item':
            amount = int(entry.get('name') in self.gear_items) if item == '@装备' else int(entry.get('name') == item)
        elif ty == 'loot_table':
            value = entry.get('value', entry.get('name'))
            amount = self.table(value, item, seen) if isinstance(value, str) else self.data(value, item, seen)
        elif ty == 'tag':
            values = self.tags.get(entry.get('name'), set())
            amount = len(values & self.gear_items) if item == '@装备' else int(item in values)
        elif ty == 'empty':
            amount = 0
        elif ty in ('affix', 'affix_item', 'random_affix_item', 'affix_loot', 'body_part'):
            # 自定义装备/身体部件不会直接生成原料；装备拆解另接转换边。
            amount = int(item == '@装备' and ty != 'body_part')
        else:
            raise ValueError('未支持的掉落条目:' + str(entry))
        return self.functions(amount, entry.get('functions', []))

    def data(self, data, item, seen):
        total = 0
        for pool in data.get('pools', []):
            rolls = math.ceil(self.maximum(pool.get('rolls', 1)) + 1024 * self.maximum(pool.get('bonus_rolls', 0)))
            count = sum(self.entry(e, item, seen) for e in pool.get('entries', []))
            total += rolls * self.functions(count, pool.get('functions', []))
        return self.functions(total, data.get('functions', []))

    def table(self, name, item, seen=()):
        if name == 'minecraft:empty':
            return 0
        key = (name, item)
        if key in self.cache:
            return self.cache[key]
        if name in seen:
            raise ValueError('战利品递归环:' + name)
        if name not in self.tables:
            raise ValueError('战利品子表缺失:' + str(name))
        result = self.data(self.tables[name][0], item, (*seen, name))
        self.cache[key] = result
        return result


def modeled_sources(wanted):
    import overlaycheck as ov
    files = dict(ov.data_files())
    # overlaycheck 只加载实体表/配方；农场必须另外读真实方块表。
    import registry_static as rs
    for _, path, reader in rs.iter_files(only=('data/',)):
        if re.search(r'/loot_tables?/', path):
            data = rs.parse_json(reader())
            if data is not None:
                files[path] = data
    for p in (ROOT / 'pack/kubejs/data').rglob('*.json'):
        if re.search(r'/loot_tables?/', str(p)):
            files['data/' + str(p.relative_to(ROOT / 'pack/kubejs/data'))] = jload(p)
    dump = jload(ROOT / 'tools/reports/costaudit/x4dump.json')
    registered = {i['id'] for i in dump['items']}
    check_bee = bee_conditions(dump)
    loot = LootUpper(files, dump)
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
        table_name = path.split('/')[1] + ':blocks/' + block
        for it in sorted(wanted):
            native = unenchanted_block_upper(data, it)
            extra = max(0, loot.global_table(table_name, it, actor='minecraft:player') - loot.table(table_name, it))
            amount = native + extra
            if not amount:
                continue
            # serverTick一个工作分支至多挖一方块；按每tick挖掘放宽升级周期。
            rows.append(source('数字矿机', it, [path, g['ticksPerMine']],
                HOUR / g['ticksPerMine']['值'],
                f'每tick至多挖1方块×72000×无时运表最大产量{amount}',
                每小时上界=HOUR * amount, 单块最大产量=amount,
                前提='单台矿机，空库存，矿区与能源充足；忽略换矿区耗时；精准采集/普通掉落互斥按相加放宽；矿石非凭空再生',
                代码出处='Mekanism TileEntityDigitalMiner.onUpdateServer/getDrops：单tick一次挖掘；新建充能AtomicDisassembler工具，仅可附加silk_touch 1，无fortune；方块表数量从真实配方读取',
                全局增量=extra,
                全局依据='实际active全局修改器按根表ID筛选，THIS_ENTITY=MekFakePlayer；新建AtomicDisassembler没有宝石/词缀，神化转物品钩子不适用',
                未验证='矿区是有限存量，未证明此原料本身可再生；速率是足量矿区条件下的开采上界'))
    drops, drop_upper = {}, {}
    for ent in dump['entities']:
        ns, name = ent.split(':', 1)
        table_name = ns + ':entities/' + name
        if table_name not in loot.tables:
            continue
        amounts = {item: loot.global_table(table_name, item) for item in sorted(wanted)}
        drop_upper[ent] = {item: amount for item, amount in amounts.items() if amount}
        drops[ent] = set(drop_upper[ent])
    modifiers = {name.rsplit('/', 1)[-1][:-5]: (data, src) for name, data, src in
                 jar_jsons('ApothicSpawners-1.21.1-1.4.0.jar',
                           r'data/[^/]+/recipe/spawner_modifiers/[^/]+\.json$')}
    delay_data, delay_src = modifiers['min_delay']
    count_data, count_src = modifiers['spawn_count']
    min_delay = delay_data['stat_changes'][0]['min']
    max_count = count_data['stat_changes'][0]['max']
    echo_data, echo_src = modifiers['echoing']
    echo_max = echo_data['stat_changes'][0]['max']
    festive = list(jar_jsons('Apotheosis-1.21.1-8.9.0.jar',
                            r'data/apotheosis/affixes/melee/festive\.json$'))
    pinata_max = max(v['rolls'] for v in festive[0][1]['values'].values())
    # 回响、额外抽表、pinata可能互斥，全部按能同时成立放宽。
    death_mult = (1 + echo_max + 1) * (1 + pinata_max)
    supply = {}
    def supply_node(key, kind, item, rate, formula, **extra):
        gate = re.search(r'(data/[^:]+\.json)', key) if key.startswith(('gate:', 'reward:', 'summon:')) else None
        root = 'gate:' + gate[1] if gate else key.rsplit(':', 1)[0] if key.startswith('spawner:') else key
        supply[key] = {'源': kind, '计时根': root, '供料物品': item, '每小时上界': rate, '推导': formula, **extra}

    def mob_supply(key, kind, ent, per_hour, copies):
        ns, name = ent.split(':', 1)
        table = ns + ':entities/' + name
        if table not in loot.tables:
            return
        # 额外六个装备槽按全带装备放宽；自然空库存，不含玩家事先喂物品。
        gear = 6 * loot.frozen_mult + loot.global_table(table, '@装备')
        gems = loot.global_table(table, 'apotheosis:gem')
        supply_node(key + ':gear', kind, '词缀装备（实际装备ID来自原表/神化affix_loot_entries）',
            per_hour * gear * copies,
            f'计时源每小时{per_hour:g}只×(装备槽6×冻结{loot.frozen_mult}+表内与全局装备上界{gear - 6 * loot.frozen_mult})×死亡抽表/复制宽倍率{copies}',
            生物=ent, 出处=[loot.tables[table][1], 'Minecraft LivingEntity.dropEquipment：4甲+2手；Apotheosis affix_conversion/affix_loot'],
            前提='一条计时源供料；装备全部匹配当前拆解稀有度是有意放宽，不是实际装备掉率；忽略玩家外部喂入存货')
        if gems:
            supply_node(key + ':gem', kind, 'apotheosis:gem', per_hour * gems * copies,
                f'计时源每小时{per_hour:g}只×含全局与冻结的宝石上界{gems}×宽倍率{copies}',
                生物=ent, 出处=[loot.tables[table][1], 'Apotheosis gem_entity_drops与GemLootModifier'],
                前提='原版killed_by_player可由成熟假玩家击杀满足；概率按必成、全部宝石满足所需purity放宽；非真实掉率')
    blacklisted = entity_tag_members('apothic_spawners:blacklisted_from_spawners')
    for ent, items in sorted(drops.items()):
        if ent in blacklisted:
            EXCLUDED.append({'来源': 'Apothic 刷怪笼', '生物': ent,
                '原因': '实际blacklisted_from_spawners标签禁止捕获与刷怪蛋设置；不建立自动产出源',
                '出处': 'ApothicSpawners jar:ASEvents.handleCapturing/handleUseItem及entity_type标签'})
            continue
        mob_supply('spawner:' + ent, 'Apothic 刷怪笼', ent, math.ceil(max_count * HOUR / min_delay), death_mult)
        for it in sorted(items & wanted):
            rows.append(source('Apothic 刷怪笼', it, ['实体战利品表:' + ent,
                'ApothicSpawners-1.21.1-1.4.0.jar:SpawnerLogicExt'],
                max_count * HOUR / min_delay,
                f'升级极值单次生成率：{max_count}×72000/{min_delay} 只/h；不是物品上界，尚未计echoing及每怪掉落',
                生物=ent, 升级出处=[delay_src, count_src],
                每小时上界=math.ceil(max_count * HOUR / min_delay) * drop_upper[ent][it] * death_mult,
                单怪表上界=drop_upper[ent][it], 额外抽表复制宽倍率=death_mult,
                物品上界推导=f'ceil({max_count}×72000/{min_delay})×单怪表上界{drop_upper[ent][it]}×(1+echo{echo_max}+额外抽表1)×(1+pinata{pinata_max})',
                增产出处=[echo_src, festive[0][2], 'ApothicSpawners:ASEvents.handleEchoing；ApothicEnchanting:ApothEnchEvents.extraLootRoll；Apotheosis:FestiveAffix.modifyEntityLoot'],
                代码出处='ApothSpawnerTile$SpawnerLogicExt.serverTick：spawnDelay逐tick递减，spawnCount限制生成循环',
                全局依据='单怪表上界含active全局追加表、直接增量与冻结宝石宽倍率；普通装备掉落不直接生成这里的原料，拆解另接',
                前提='静态宽上界，条件与随机数按最有利；不证明自动击杀或已获得该生物；原生抢夺255+Ars属性1024+两帽子加成，互斥效果允许相加放宽'))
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
        for failure in data.get('failures', []):
            if failure.get('type') == 'gateways:summon':
                entity = failure['entity']
                mobs[entity['entity']] += entity.get('count', 1)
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
            mob_supply('gate:' + path + ':' + str(ent), '门', ent, HOUR * count, death_mult)
            for it in sorted(drops.get(ent, set()) & wanted):
                rows.append(source('门', it, [path, '实体战利品表:' + ent],
                    HOUR * count / max(1, setup),
                    f'波次实体包络{count}只；72000×数量/max(1,准备时间{setup})只/h；物品掉落仍待核',
                    生物=ent, 门类型=data.get('type', 'gateways:normal'),
                    每小时上界=HOUR * count * drop_upper[ent][it] * death_mult,
                    单怪表上界=drop_upper[ent][it], 额外抽表复制宽倍率=death_mult,
                    物品上界推导=f'每tick完成整门/一波放宽：72000×实体包络{count}×单怪表上界{drop_upper[ent][it]}×宽增产倍率{death_mult}',
                    全局依据='同刷怪笼原料表核算；死亡事件额外次数按同一宽倍率放宽',
                    前提='推算上界；忽略准备时间、战斗和门消耗；门自带的实体数按所有有限修饰器累加，不是自动击杀保证'))
        def reward_sources(reward, multiplier):
            ty = reward.get('type', '')
            if ty == 'gateways:counted':
                yield from reward_sources(reward['reward'], multiplier * reward['count'])
            elif ty == 'gateways:stack_list':
                for stack in reward['stacks']:
                    yield from reward_sources({'type': 'gateways:stack', 'stack': stack}, multiplier)
            elif ty in ('apotheosis:affix_item', 'apotheosis:true_random_gem'):
                gem = ty == 'apotheosis:true_random_gem'
                supply_node('reward:' + path + ':' + str(len(supply)), '门直接奖励',
                    'apotheosis:gem' if gem else '词缀装备（神化实际装备目录）', HOUR * multiplier,
                    f'单门每tick至多一次奖励×数量包络{multiplier}×72000；对应奖励类每次产出1件',
                    出处=[path, 'Apotheosis AffixItemReward/TrueRandomGemReward'],
                    稀有度候选=reward.get('rarities'), 前提='忽略开门和战斗；保留实际rarities约束，不把其他稀有度装进供料')
            elif ty == 'gateways:loot_table':
                table = reward['loot_table']
                rolls = multiplier * reward.get('rolls', 1)
                for target in sorted(wanted | {'@装备', 'apotheosis:gem'}):
                    amount = loot.global_table(table, target, actor='minecraft:player')
                    if not amount:
                        continue
                    if target in ('@装备', 'apotheosis:gem'):
                        supply_node('reward:' + path + ':' + str(len(supply)), '门箱子抽表奖励',
                            '词缀装备（箱子实际装备目录）' if target == '@装备' else target,
                            HOUR * rolls * amount, f'每tick一次奖励×{rolls}次完整箱子抽表×表含全局上界{amount}×72000',
                            出处=[path, table, 'Gateways Reward.LootTableReward.generateLoot使用getRandomItems'],
                            前提='不是打开或刷新世界箱子；门的原生奖励独立抽该表，含全局追加，忽略开门/战斗')
                    else:
                        yield source('门箱子抽表奖励', target, [path, table],
                            每小时上界=HOUR * rolls * amount,
                            推导=f'每tick至多完成一次奖励×{rolls}次抽表×含全局上界{amount}×72000',
                            前提='原生LootTableReward，含全局追加；不当成世界箱子自然刷新；忽略战斗和开门消耗',
                            配方=path)
            elif ty == 'gateways:summon':
                ent = reward['entity']['entity']
                count = reward['entity'].get('count', 1) * multiplier
                mob_supply('summon:' + path + ':' + str(ent), '门召唤奖励', ent, HOUR * count, death_mult)
                for target, amount in drop_upper.get(ent, {}).items():
                    yield source('门召唤奖励', target, [path, '实体战利品表:' + ent],
                        每小时上界=HOUR * count * amount * death_mult,
                        推导=f'每tick完成奖励×召唤{count}只×单怪含全局上界{amount}×死亡复制{death_mult}×72000',
                        前提='召唤实体随后击杀；不声称战斗/繁殖真实速率；原生奖励数量包络', 生物=ent)
            elif ty == 'gateways:stack':
                stack = reward.get('stack', {})
                it = stack.get('id', stack.get('item'))
                if it in loot.gear_items or it == 'apotheosis:gem':
                    amount = stack.get('count', 1) * multiplier
                    supply_node('reward:' + path + ':' + str(len(supply)), '门直接奖励', it, HOUR * amount,
                        f'单门每tick至多完成一波/一次奖励×每次{amount}件×72000', 出处=[path],
                        前提='忽略战斗与开门消耗；只作为本门单计时源供料')
                if it in wanted:
                    amount = stack.get('count', 1) * multiplier
                    yield source('门直接奖励', it, [path], 每小时上界=HOUR * amount,
                        推导=f'每次完成奖励最多{amount}件×72000tick；按每tick完成一整门/一波放宽',
                        前提='单个门实体；GatewayEntity.tick每tick最多completeWave一次；忽略战斗、准备时间和消耗；非实际速率',
                        代码出处='GatewaysToEternity-1.21.1-5.1.0.jar:GatewayEntity.tick/EndlessGatewayEntity.completeWave',
                        配方=path, 门类型=data.get('type', 'gateways:normal'))
            elif ty == 'gateways:entity_loot':
                ent = reward.get('entity')
                ns, mob = ent.split(':', 1)
                table = ns + ':entities/' + mob
                if table in loot.tables:
                    rolls = multiplier * reward.get('rolls', 1)
                    for target in ('@装备', 'apotheosis:gem'):
                        amount = loot.global_table(table, target)
                        if amount:
                            supply_node('reward:' + path + ':' + str(len(supply)), '门奖励战利品',
                                '词缀装备（原表/神化实际装备目录）' if target == '@装备' else target,
                                HOUR * rolls * amount,
                                f'72000tick×奖励抽表{rolls}次×实际表含全局最大产出{amount}',
                                出处=[path, loot.tables[table][1]], 前提='纯抽表，不乘死亡事件复制；全部稀有度/purity匹配是放宽')
                for it in sorted(drops.get(ent, set()) & wanted):
                    yield source('门奖励战利品', it, [path, '实体战利品表:' + str(ent)],
                        生物=ent, 抽取次数=multiplier * reward.get('rolls', 1),
                        每小时上界=HOUR * multiplier * reward.get('rolls', 1) * drop_upper[ent][it],
                        推导=f'每tick完成一次奖励×{multiplier}×配置抽取{reward.get("rolls", 1)}×该实体表最大产量{drop_upper[ent][it]}×72000',
                        单怪表上界=drop_upper[ent][it],
                        全局依据='单怪表上界已含active全局修改器；冻结宝石即使缺攻击者也按触发放宽',
                        前提='额外抽表不触发LivingDropsEvent，因此不乘回响/pinata；原生抽表中的抢夺仍按宽上界放宽')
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
    for name, data in jload(CFG / 'liandong_recipes.json')['recipes'].items():
        recipe_data[name] = (data, 'pack/kubejs/config/liandong_recipes.json:recipes.' + name)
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
                        'mekanism:metallurgic_infusing': 'TileEntityMetallurgicInfuser',
                        'mekanism:nucleosynthesizing': 'TileEntityNucleosynthesizer'}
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
            if r['ty'] == 'create:sandpaper_polishing':
                count = r.get('n', 1)
                row.update(每小时上界=math.ceil(HOUR / 32) * count,
                    推导=f'单玩家连续打磨每次使用时长32T；ceil(72000/32)×每批产量{count}',
                    前提='单玩家连续打磨的加工能力上界；忽略砂纸8点耐久、补纸、输入供应与物品交互；不代表自动产能或实际速率',
                    代码出处='Create jar:com.simibubi.create.content.equipment.sandPaper.SandPaperItem：durability(8)，getUseDuration返回32，finishUsingItem执行抛光并消耗1耐久')
                row.pop('未验证')
            if r['ty'] in ('create:milling', 'create:mixing', 'create:crushing', 'create:compacting', 'create:filling', 'create:deploying', 'create:sequenced_assembly', 'create:pressing', 'create:splashing', 'create:cutting'):
                raw, recipe_path = recipe_data.get(r['id'], ({}, None))
                if not raw and r['id'].startswith('sliceanddice:cooking/'):
                    raw = {'results': [{'id': r['o'], 'count': r.get('n', 1)}]}
                    recipe_path = 'x4dump真实配方:' + r['id'] + '；sliceanddice Ingredients.createRecipe使用withSingleItemOutput'
                if not raw and r['id'].startswith('createoreexcavation:cutting/'):
                    raw = {'results': [{'id': r['o'], 'count': r.get('n', 1)}]}
                    recipe_path = 'createoreexcavation-1.21-1.6.8.jar:data/createoreexcavation/recipe/' + r['id'].split(':', 1)[1] + '.json'
                results = raw.get('results', [])
                count = sum(o.get('count', 1) for o in results
                            if o.get('id', o.get('item')) == r['o'])
                if not count:
                    rows.append(row)
                    continue
                if r['ty'] == 'create:sequenced_assembly' and raw['sequence'][-1]['type'] != 'create:deploying':
                    raise ValueError('序列装配最后步骤改变，需重核单机吞吐：' + r['id'])
                row['出处'].append(recipe_path)
                # Crushing按整输入栈rollResults；混合/磨石按单次配方。
                input_max = 1
                if r['ty'] == 'create:crushing':
                    indexes = r.get('i', [])
                    candidates = {item for idx in indexes for item in dump['ingredients'][int(idx)].split()}
                    # x4dump.st来自真实默认ItemStack.getMaxStackSize。
                    stacks = {item['id']: item['st'] for item in dump['items']}
                    if not candidates or not candidates <= stacks.keys():
                        raise ValueError('粉碎配方输入堆叠容量缺失：' + r['id'])
                    input_max = max(stacks[item] for item in candidates)
                code = {'create:filling': 'SpoutBlockEntity.whenItemHeld → FillingBySpout.fillItem：一次消耗1输入；DepotBehaviour.tick单heldItem；BeltInventory单格spacing=1至多一held栈',
                    'create:deploying': 'BeltDeployerCallbacks.whenItemHeld/activate：只处理copyWithCount(1)；DepotBehaviour.tick一次；BeltInventory单格spacing=1至多一held栈',
                    'create:sequenced_assembly': '真实配方最后步骤为deploying；单终端机械手每tick至多处理1输入，忽略之前全部工序与loops放宽',
                    'create:compacting': 'PressingBehaviour.tick/applyOnBasin → MechanicalPressBlockEntity.tryProcessInBasin → applyBasinRecipe：每tick至多一次BasinRecipe.apply',
                    'create:milling': 'MillstoneBlockEntity.tick/process：每tick至多process一次，消耗1输入',
                    'create:mixing': 'MechanicalMixerBlockEntity.tick：runningTicks==20分支至多applyBasinRecipe一次',
                    'create:crushing': 'CrushingWheelControllerBlockEntity.tick/applyRecipe：每tick至多applyRecipe一次，按输入栈count逐个rollResults',
                    'create:pressing': 'MechanicalPressBlockEntity.tick → PressingBehaviour.tryProcess：每tick至多apply一次，宽上界忽略加工时间与传送间隔',
                    'create:splashing': 'EncasedFanBlockEntity.tick → BeltProcessingBehaviour/FanProcessingType：每tick至多处理一次清洗配方，宽上界忽略加工时间与传送间隔',
                    'create:cutting': 'SawBlockEntity.tick → applyRecipe：每tick至多applyRecipe一次，消耗1输入；宽上界忽略加工时间与传送间隔'}[r['ty']]
                row.update(每小时上界=HOUR * input_max * count,
                    推导=f'单机每tick至多处理一次×每次最多{input_max}批×每批最大产出{count}×72000',
                    前提='推算宽上界，忽略加工时间与概率，供料供能输出空间充足；非可再生供给；不含外部改写堆叠组件',
                    代码出处='Create jar:' + code)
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
    base_supply = dict(supply)
    for name, data, src in jar_jsons('Apotheosis-1.21.1-8.9.0.jar',
                                    r'data/[^/]+/recipe/salvaging/.+\.json$'):
        if check_bee(data) is False:
            EXCLUDED.append({'配方': name, '出处': src, '原因': '安装模组/标签条件为假，拆解输入不存在'})
            continue
        for out in data.get('outputs', []):
            item = out.get('stack', {}).get('id')
            if item not in wanted:
                continue
            condition = data.get('input')
            if isinstance(condition, dict) and condition.get('type') in ('apotheosis:affix', 'apotheosis:gem'):
                gem = condition['type'] == 'apotheosis:gem'
                upstream = [key for key, node in base_supply.items()
                    if ((node['供料物品'] == 'apotheosis:gem') if gem else node['供料物品'].startswith('词缀装备'))
                    and (gem or not node.get('稀有度候选') or condition['rarity'] in node['稀有度候选'])]
            else:
                values = condition if isinstance(condition, list) else [condition]
                inputs = {v['item'] for v in values if isinstance(v, dict) and 'item' in v} & registered
                upstream = []
                for recipe in dump['recipes']:
                    if recipe.get('o') in inputs and recipe['ty'] == 'minecraft:crafting':
                        key = 'crafter:' + recipe['id']
                        supply_node(key, 'Create 机械合成', recipe['o'], HOUR * recipe.get('n', 1),
                            f'一组终端合成器每tick至多1次配方×每次{recipe.get("n", 1)}件×72000',
                            出处=['x4dump.json:' + recipe['id'], 'Create MechanicalCrafterBlockEntity.tick'],
                            前提='只是加工供料上界，原料另核；不声称合成-拆解循环净增产')
                        upstream.append(key)
            if not upstream:
                raise ValueError('拆解配方没有已核计时上游，不能补数:' + name)
            # 同一门的怪物、直接装备、抽表奖励共用一个计时根，必须相加；
            # 不把不同物种或不同奖励误当成彼此独立的整扇门。
            groups = collections.defaultdict(list)
            for key in upstream:
                groups[supply[key]['计时根']].append(key)
            connected = []
            for root, parts in groups.items():
                if len(parts) == 1:
                    connected.append(parts[0])
                else:
                    key = 'supply:' + name + ':' + root
                    supply[key] = {'源': '门（整体）', '计时根': root,
                        '供料物品': 'apotheosis:gem' if isinstance(condition, dict) and condition.get('type') == 'apotheosis:gem' else '词缀装备（满足本配方的稀有度候选）',
                        '每小时上界': sum(supply[part]['每小时上界'] for part in parts),
                        '推导': '同一计时门的全部适用分项上界相加；分项引用见下', '分项引用': parts,
                        '前提': '同一门的波次实体与奖励相加，互斥成功/失败分支也相加放宽；不是多扇门相加'}
                    connected.append(key)
            upstream = connected
            fastest = max(upstream, key=lambda key: supply[key]['每小时上界'])
            ratio = out['max_count'] * out['stack'].get('count', 1)
            rows.append(source('Apotheosis 自动拆解', item, [src],
                配方=name, 每次插入最大产量=out['max_count'] * out['stack'].get('count', 1),
                输入条件=condition, 计量角色='转换边', 上游连接=upstream,
                每小时上界=supply[fastest]['每小时上界'] * ratio,
                推导=f'按最快单个计时上游{fastest}供料上界×每输入最大产出{ratio}；每条上游分别计，不代表任意规模供料网络总量',
                最快上游=fastest,
                前提='无独立单台速率，按上游计；仅手工/探索供料不构成自动化源',
                代码出处='Apotheosis-1.21.1-8.9.0.jar:SalvagingTableTile$SalvagingItemHandler.insertItem；getSalvageResults后同步插入输出并返回输入count-1；SalvagingTableTile无ticker',
                未验证='供料按概率/稀有度极值放宽；机械合成供料只是加工能力，非原料净产率；实际供料和玩家产能未测'))
    # 农场与女仆只连接实际作物战利品/钓鱼表，不捏造固定每小时产量。
    for path, data in files.items():
        if re.search(r'/loot_tables?/blocks/(wheat|carrots|potatoes|beetroots|rice|cabbage|tomatoes)\.json$', path):
            for it in sorted(ov.item_names(data, set()) & wanted):
                moved = config('create-server.toml')['maxBlocksMoved']
                amount = unenchanted_block_upper(data, it)
                rows.append(source('Create 农场', it, [path, moved],
                    每小时上界=HOUR * moved['值'] * amount,
                    推导=f'单动力结构最多{moved["值"]:g}个方块，全部放宽成收割机；每actor每tick至多visitNewPosition一次；每块表最大掉落{amount}×72000',
                    前提='推算宽上界；每tick都有成熟作物、无生长和占位约束、忽略补种消耗；不含外部时间加速；不是可实现的农场速率',
                    代码出处='Create jar:AbstractContraptionEntity.tickActors；HarvesterMovementBehaviour.visitNewPosition使用空工具；配置create-server.toml:maxBlocksMoved',
                    全局依据='空工具、THIS_ENTITY=null；发现奖励要求player，不能触发；只增straw等非本物品的全局项不改变本项',
                    未验证='成熟作物持续补给仅用于放宽；非真实农场产能'))
                table_name = path.split('/')[1] + ':blocks/' + path.rsplit('/', 1)[1][:-5]
                maid_amount = loot.global_table(table_name, it, actor='touhou_little_maid:maid')
                rows.append(source('女仆种植', it, [path],
                    每小时上界=HOUR * maid_amount,
                    推导=f'单女仆只有一个MaidFarmPlantTask，每tick至多start一次，收割一格；单格含工具/全局的宽上界{maid_amount}×72000',
                    前提='最短动作间隔按1tick放宽、每次都面对成熟作物；不扣补种，不计走路/休息；工具附魔按公共宽上界放宽',
                    代码出处='TouhouLittleMaid IFarmTask.createBrainTasks；MaidFarmPlantTask.start；TaskNormalFarm.harvest；EntityMaid.dropResourcesToMaidInv',
                    全局依据='THIS_ENTITY为女仆，发现作物奖励要求minecraft:player故不生效；安装包无额外SpecialCropHandler注册扩展，原生额外处理仅下界菌和未装Kaleidoscope'))
    for it in sorted(wanted):
        amount = loot.global_table('minecraft:gameplay/fishing', it, actor='touhou_little_maid:fishing_hook')
        if amount:
            rows.append(source('女仆钓鱼', it, ['minecraft:gameplay/fishing及递归鱼/宝物/垃圾表'],
                每小时上界=HOUR * amount,
                推导=f'单女仆一次一个钓钩；每tick至多原生retrieve一次，抽表后discard；完整钓鱼表含全局最大产量{amount}×72000',
                前提='推算宽上界，忽略抛竿与等待；幸运与掉落条件取最优，不按鱼获概率折损；原生DefaultFishingType',
                代码出处='TouhouLittleMaid FishingTypeManager仅注册Aquaculture（未安装），其余走DefaultFishingType；MaidFishingHook.onNibble/retrieve/getLoot/addExtraLoot',
                全局依据='THIS_ENTITY为fishing_hook；没有LAST_DAMAGE_PLAYER；安装包无外部MaidFishedEvent监听或额外FishingType注册；pack无maidFished事件脚本'))
    gate_groups = collections.defaultdict(list)
    for index, row in enumerate(rows):
        if row['源'].startswith('门'):
            gate_groups[(row['出处'][0], row['物品'])].append(index)
            row['计量角色'] = '门分项'
    for (path, item), indexes in gate_groups.items():
        rows.append(source('门（整体）', item, [path],
            每小时上界=sum(rows[i]['每小时上界'] for i in indexes),
            推导='同一扇门相同产物的波次掉落、失败召唤、直接奖励与抽表奖励上界相加；分项索引见下',
            配方=path, 分项索引=indexes,
            前提='单个门实体；分项已各按单tick完成整轮放宽；忽略互斥分支限制，所以和是宽上界，不是实际产量'))
    for row in rows:
        row['上界单位'] = row.get('上界单位', '件/h（每个所列单台/单只源）')
        if '物品上界推导' in row:
            row['基线推导'] = row['推导']
            row['推导'] = row.pop('物品上界推导')
    MODEL_EVIDENCE.update({'有效抢夺宽上界': loot.looting,
        '抢夺口径': '原版Mutable.set/upgrade上限255，超过当前可达等级；Ars法术10格不超过255，DRYGMY属性硬上限1024；Artifacts头饰1+原版头盔1分别计。互斥极值独立相加，绝非玩家实际可达等级',
        '抢夺出处': ['Minecraft ItemEnchantments.Mutable.set/upgrade', 'Ars PerkAttributes/EnchantedCountIncreaseFunctionMixin/GuiSpellBook.getExtraGlyphSlots/AbstractCaster.getBonusGlyphSlots',
            'test-server/config/ars_nouveau-server.toml:spell_length', 'test-server/config/artifacts/items.toml:superstitious_hat',
            'ars_nouveau jar:data/ars_nouveau/curios/slots/head.json；Artifacts EquipmentHelper/CuriosSlotProvider/ArmorSlotProvider'],
        '抽表幸运宽上界': 1024, '同时在线人数上界': loot.players,
        '冻结宝石宽倍率': loot.frozen_mult,
        '冻结出处': 'Apotheosis gems/twilight/queen.json与FrozenDropsBonus.increaseLootDrops；新插入的分栈通过循环索引跳过，不递归复制',
        '全局修改器': loot.audit,
        '死亡事件查源': 'ASEvents回响；ApothEnchEvents额外抽表；FestiveAffix复制；ArsElemental只改玩家遗物，IceSpider移除食物，irons_apothic/Telepathic只搬运，ColdSweat减量；背包渠道只加背包/唱片，不直接增本表原料'})
    MODEL_EVIDENCE['拆解供料'] = supply
    return rows


def code_ledger_sources(wanted):
    """V5 底账里的代码获取路：正常精确行带每小时上界才当自动产出源；
    其余带物品的精确行只作报告里的「代码获取路」说明，不冒充自动产能。"""
    try:
        data = json.loads(ITEM_LEDGER.read_text())
    except (OSError, ValueError):
        return [], {}
    rows, items = [], {}
    for row in data.get('行', []):
        if str(row.get('来源', '')).endswith('*'):
            continue
        for it in row.get('物品', []):
            iid = it.get('id') if isinstance(it, dict) else it
            if not iid:
                continue
            items.setdefault(iid, []).append(row)
            bound = row.get('每小时上界')
            if iid in wanted and row.get('结论') == '正常' and isinstance(bound, (int, float)):
                rows.append(source('代码路', iid, ['tools/scripts/item_ledger.json'], None,
                                   '代码获取路：' + str(row.get('理由', ''))[:80],
                                   每小时上界=bound, 阶段=row.get('阶段')))
    return rows, items


def main():
    EXCLUDED.clear()
    MODEL_EVIDENCE.clear()
    full = {r['id']: r for r in jload(FULLP)}
    rounds = progress_rounds()
    demand = demands(rounds)
    wanted = {r['物品'] for r in demand}
    sources = modeled_sources(wanted)
    code_rows, code_items = code_ledger_sources(wanted)
    sources += code_rows
    by = collections.defaultdict(list)
    for s in sources:
        by[s['物品']].append(s)
    dump = jload(ROOT / 'tools/reports/costaudit/x4dump.json')
    recipes_by_output = collections.defaultdict(list)
    for recipe in dump['recipes']:
        recipes_by_output[recipe.get('o')].append({k: recipe[k] for k in ('id', 'ty', 'i', 'n') if k in recipe})
    issues, table = [], []
    supply = MODEL_EVIDENCE['拆解供料']
    def effective(s):
        if s.get('计量角色') != '转换边':
            return s
        root = supply[s['最快上游']]
        return dict(s, 源=root['源'] + '供料→自动拆解',
            推导=root['推导'] + '；每输入最大产出' + str(s['每次插入最大产量']),
            配方=s['配方'] + '←' + s['最快上游'])
    candidates = collections.defaultdict(list)
    for d in demand:
        item = d['物品']
        srcs = by[item]
        row = dict(d, 源=srcs, 阶段=full.get(item, {}).get('阶段'),
                   另有来源=full.get(item, {}).get('how'), 来源依据=full.get(item, {}).get('阶段', {}).get('依据'),
                   代码获取路=[{'阶段': r.get('阶段'), '结论': r.get('结论'), '通道': r.get('通道'),
                               '说明': r.get('理由', '')[:100]} for r in code_items.get(item, [])])
        row['判定'] = '未验证'  # 无硬速率界限时，不能把候选写成确定漏洞或无源。
        if not srcs:
            row['未连接说明'] = {
                '结论': '本层未建自动产出速率模型，不等于物品无来源或不能自动化',
                '真实对象配方': recipes_by_output[item],
                '出处': 'tools/reports/costaudit/x4dump.json:recipes；tools/reports/costaudit/full.json:' + item,
                '待核': '有配方需继续连接可自动执行的机器及输入供给；仅战利品需核掉落条件与实体获取途径'}
        comparable = [effective(s) for s in srcs if s.get('计量角色') != '门分项'
            and not (s['源'] == '蜜蜂' and s.get('条件求值') is not True)]
        bounded = [s for s in comparable if s.get('每小时上界') is not None]
        best = max((s['每小时上界'] for s in bounded), default=0)
        roots = {str(s.get('配方') or s.get('品种') or s.get('生物') or s['源']) + ':' + s['源'] for s in comparable}
        row['纯等待核对'] = {'实际来源数': len(roots), '最快单源每日宽上界': best * 24,
            '阈值': d['每日有上限需求'] / 10,
            '判定': '未触发单源宽上界低于需求1/10；不证明真实体验没有等待'}
        if d['每日有上限需求'] and len(roots) == 1 and bounded and best * 24 < d['每日有上限需求'] / 10:
            row['纯等待核对']['判定'] = '纯等待候选，仍须核台账其他来源'
            issues.append({'键': '纯等待:' + item, '物品': item,
                '最快单源每日上界': best * 24, '需求': d['每日有上限需求'],
                '另有来源': row['另有来源'], '来源依据': row['来源依据']})
        for e in d['无上限出口']:
            cap = e['每日最高价库存吃满件数']
            if cap is None:
                if not rounds[e['完整一轮键']].get('瓶颈'):
                    issues.append({'键': '出口基准缺失:' + e['类型'] + ':' + item,
                        '性质': '出口没有已核瓶颈，须按完整一轮计算全部自动组分供给时间', '出处': e['出处']})
                continue
            for s in comparable:
                rate = s.get('每小时上界')
                if cap and rate and rate * 24 >= cap:
                    identity = s.get('配方') or s.get('品种') or s.get('生物') or s['源']
                    candidates[e['键']].append({'来源标识': str(identity), '计时源或供料链': s['源'],
                        '乐观上界日产量': rate * 24, '推导': s['推导']})
            if candidates[e['键']]:
                row['判定'] = '有限回收触顶候选；上界不等于实际速率'
            else:
                row['判定'] = '未触发有限出口阈值；实际产能未测'
        table.append(row)
    for key, rows in sorted(candidates.items()):
        if not rows:
            continue
        outlet = next(e for d in demand for e in d['无上限出口'] if e.get('键') == key)
        issues.append({'键': '出口候选:' + key, '出口': outlet,
            '性质': '同一有限共享降价回收出口的全部来源合组，保留每个候选及计时上游；非确定漏洞', '候选来源': rows})
    known = jload(KNOWN) if KNOWN.exists() else []
    keys = {k['键'] for k in known}
    signatures = {k['键']: k.get('判定基准指纹') for k in known}
    cash_budget = sum(e.get('空库存至拒收的铜币宽上界', 0) for d in demand for e in d['无上限出口'])
    global_gap = cash_budget >= rounds['淬炼']['铜币']
    global_sig = hashlib.sha256(json.dumps(
        {'包络': cash_budget, '阈值': rounds['淬炼']['铜币'],
         '出口': sorted(e.get('键') for d in demand for e in d['无上限出口'] if e.get('键'))},
        ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    if global_gap:
        issues.append({'键': '全局回收预算',
            '性质': '全部有限回收出口同时空仓取最高价的铜币包络超过整套淬炼期望手续费；全服共享销量、逐批降价和跨日减半使该包络不能同时持续，但设计预算阈值已被突破',
            '判定基准指纹': global_sig, '包络': cash_budget,
            '阈值': rounds['淬炼']['铜币'], '缺口': cash_budget - rounds['淬炼']['铜币'],
            '出处': ['tools/reports/numbers/output.json:回收预算核对/完整进度轮',
                     'pack/kubejs/config/liandong_economy.json:system.sell',
                     'pack/kubejs/server_scripts/20_economy.js:price/syssell']})
    global_recorded = signatures.get('全局回收预算') == global_sig
    def recorded(issue):
        if issue['键'] not in keys:
            return False
        if issue['键'] == '全局回收预算':
            return global_recorded
        if '出口' in issue:
            return (signatures[issue['键']] == issue['出口'].get('判定基准指纹')
                and issue['出口']['空库存至拒收的铜币宽上界'] < rounds['淬炼']['全成功最低铜币']
                and (not global_gap or global_recorded))
        return True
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
    opened = [i for i in issues if not recorded(i)]
    gaps = [s for s in sources if s['每小时上界'] is None]
    unresolved = [s for s in sources if s.get('校验缺口')]
    for kind in sorted({s['源'] for s in unresolved}):
        issues.append({'键': '链校验:' + kind, '性质': '物品硬上界中的叠加渠道尚未核实，不能以已填数替代闭合',
                       '缺口': sorted({s['校验缺口'] for s in unresolved if s['源'] == kind})})
    opened = [i for i in issues if not recorded(i)]
    invalid = [s for s in sources if s['每小时上界'] is not None and
        (not isinstance(s['每小时上界'], (int, float)) or not math.isfinite(s['每小时上界']) or s['每小时上界'] < 0)]
    if invalid:
        issues.append({'键': '产量非法', '性质': '硬上界必须为非负有限数，known不能豁免', '条数': len(invalid)})
    opened = [i for i in issues if not recorded(i)]
    incomplete = len(gaps) + sum(not d['源'] for d in table) + len(unknown_bees) + len(unresolved) + len(invalid)
    namespaces = {r['mod'] for r in full.values() if r.get('mod')}
    covered = sorted({s['物品'].split(':')[0] for s in sources if s['物品'] in wanted})
    unmodeled = {ns: ('需求物品存在但未连接本层产出源' if any(i.startswith(ns + ':') for i in wanted) else '本层需求无此命名空间物品') for ns in sorted(namespaces - set(covered))}
    cash_upper = sum(e.get('空库存至拒收的铜币宽上界', 0) for d in demand for e in d['无上限出口'])
    report = {'卡': 'K26d', '证据': '静；线索产出均接到具体物品及条件宽上界，转换边按计时上游计。原生tick、实际产能与玩家行为未测，条件成立不等于生产方案已实装',
        '口径': {'需求': '复用 overlaycheck.loop_demand；系统回收补入；岛上专卖花铜币不收物品，非物品出口',
                 '下界': '停机/缺料为0；条件基线是给定假设期望，不充当硬上界',
                 '打穿': '计时源及转换边最强单个计时根逐物品比较；门的多种实体/奖励相加。有限共享回收触顶列候选，完整进度轮按瓶颈组分判；不将宽上界当实际速率',
                 '纯等待': '只有排除其他来源、有效上界低于需求1/10才成立；缺数明确未验证'},
        '回收预算核对': {'全部回收空库存一次清空铜币宽上界': cash_upper,
            '整套淬炼期望手续费': rounds['淬炼']['铜币'],
            '单出口最大一次清空铜币': max(e.get('空库存至拒收的铜币宽上界', 0) for d in demand for e in d['无上限出口']),
            '口径': '全部出口同时取最高热销价是有意放宽；全服共享、每批降价至零拒收、跨日仅销量减半，不是每人每日恢复满价；机器不能绕过终端预算，其他无上限铜币渠道归K26f'},
        '公共推导依据': MODEL_EVIDENCE, '完整进度轮': rounds, '需求': demand, '产出源': sources, '排除配方': EXCLUDED, '对照': table, '问题': issues, '未记录问题': opened, '未完成连接数': incomplete, '缺上界行数': len(gaps), '未闭合校验行数': len(unresolved),
        '代码获取路': {'底账': 'tools/scripts/item_ledger.json',
            '精确行带物品数': len(code_items), '自动产出源': len(code_rows),
            '说明': 'V5 底账的代码获取路：带每小时上界的正常精确行才进产出源；一次性/条件获取只在对照片与本节列出，不冒充自动产能。',
            '未建模': '代码路默认无自动速率模型；要建速率时在底账精确行补 每小时上界 字段。'},
        '机制覆盖': {kind: {'来源行数': len([s for s in sources if s['源'] == kind]),
            '具体产物数': len({s['物品'] for s in sources if s['源'] == kind}),
            '缺数': sum(s['每小时上界'] is None for s in sources if s['源'] == kind)} for kind in sorted({s['源'] for s in sources})},
        '覆盖': {'总命名空间': len(namespaces), '已连接需求物品命名空间': covered, '未覆盖理由': unmodeled}}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f'产能表：需求 {len(demand)}，产出源 {len(sources)}，覆盖 {len(covered)}/{len(namespaces)}；问题 {len(issues)}，未记录 {len(opened)}')
    for i in opened:
        print(json.dumps({k:v for k,v in i.items() if k != '候选来源'}, ensure_ascii=False))
    print(f'未完成连接 {incomplete}（其中缺上界 {len(gaps)} 行）；known不豁免未完成项')
    return bool(opened or incomplete)


if __name__ == '__main__':
    raise SystemExit(main())
