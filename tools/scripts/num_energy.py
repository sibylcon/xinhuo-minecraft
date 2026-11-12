#!/usr/bin/env python3
"""K26c：静态能源账；不把动态上限或未核实单位冒充持续发电。"""
import collections
import json
import math
import re
import zipfile
from pathlib import Path
import progression as pg

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/numbers/energy.json'


def config(rel):
    """只取实际赋值；pack 覆写优先于测试服默认。保留键出处。"""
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


def kinetic_sources(stage, addition):
    """已对证当前 jar：水车总 SU=配置容量×自身转速；齿轮不增加 SU。"""
    create = config('create-server.toml')
    rows = []
    transmission = ['create:shaft', 'create:cogwheel', 'create:large_cogwheel',
                    'createaddition:alternator']
    for item, rpm in [('create:water_wheel', 8), ('create:large_water_wheel', 4)]:
        key = item.split(':')[1]
        capacity = create[key]['值'] * rpm
        # 保留一整台转子的 256RPM 输入预算，不能把 SU 数直接当 FE。
        wheels = math.ceil(addition['max_stress']['值'] / capacity)
        rows.append({'物品': item, '阶段': stage(item), '自身RPM': rpm,
                     '总SU': capacity, '满速转子所需台数': wheels,
                     '完整供电链阶段': max(stage(x) for x in [item] + transmission),
                     '供电链': [item] + transmission,
                     '转子FE/t': int(addition['fe_at_max_rpm']['值'] * addition['generator_efficiency']['值']),
                     '条件': '水流有效，水车并联；齿轮逐级升至256RPM，不增加总SU；不含额外加工负载',
                     '出处': [create[key]],
                     '代码出处': 'create-1.21.1-6.0.10.jar WaterWheelBlockEntity.getGeneratedSpeed/getSize、LargeWaterWheelBlockEntity.getSize、KineticNetwork.getActualCapacityOf/getStressMultiplierForSpeed',
                     '证据': '静态推算，摆法未测'})
    item = 'create:windmill_bearing'
    rpm = 16
    capacity = create['windmill_bearing']['值'] * rpm
    chain = [item, 'create:white_sail'] + transmission
    rows.append({'物品': item, '阶段': stage(item), '自身RPM': rpm, '总SU': capacity,
                 '满速转子所需台数': math.ceil(addition['max_stress']['值'] / capacity),
                 '完整供电链阶段': max(stage(x) for x in chain), '供电链': chain,
                 '转子FE/t': int(addition['fe_at_max_rpm']['值'] * addition['generator_efficiency']['值']),
                 '帆数': rpm * create['windmillSailsPerRPM']['值'],
                 '条件': '帆结构成功装配，转速取帆数/每RPM帆数的整数值并限1至16；升速到256RPM，不增加SU；摆法未测',
                 '出处': [create[k] for k in ['windmill_bearing', 'windmillSailsPerRPM', 'minimumWindmillSails']],
                 '代码出处': 'create-1.21.1-6.0.10.jar WindmillBearingBlockEntity.getGeneratedSpeed；KineticNetwork.getActualCapacityOf'})
    return rows


def cost_check(generators, issues):
    """按直接配料向量偏序比较，不发明跨材料兑换价格。"""
    recipes = pg.registry_static.load_resources(['recipe'])['recipe']
    vectors, provenance = {}, {}
    for rid, obj in recipes.items():
        result = obj.get('result', {})
        if not isinstance(result, dict) or result.get('id') not in {r['物品'] for r in generators}:
            continue
        if 'pattern' not in obj:
            continue
        counts = collections.Counter(''.join(obj['pattern']).replace(' ', ''))
        v = collections.Counter()
        for char, n in counts.items():
            v[json.dumps(obj['key'][char], sort_keys=True)] += n / result.get('count', 1)
        vectors[result['id']] = v
        provenance[result['id']] = rid
    pairs = []
    for a in generators:
        for b in generators:
            if a['物品'] >= b['物品']:
                continue
            va, vb = vectors.get(a['物品']), vectors.get(b['物品'])
            if not va or not vb:
                continue
            comparable = ('solar' in a['物品']) == ('solar' in b['物品']) and ('solar' in a['物品'])
            dominated = all(va[k] <= vb[k] for k in va.keys() | vb.keys())
            reverse = all(vb[k] <= va[k] for k in va.keys() | vb.keys())
            pairs.append({'甲': a['物品'], '乙': b['物品'], '同条件': comparable,
                          '甲配料不多于乙': dominated, '乙配料不多于甲': reverse})
            if comparable and ((dominated and a['FE/t'] > b['FE/t']) or (reverse and b['FE/t'] > a['FE/t'])):
                issues.append({'类': '成本倒挂', '甲': a['物品'], '乙': b['物品']})
    solar = next(r for r in generators if r['物品'] == 'mekanismgenerators:solar_generator')
    advanced = next(r for r in generators if r['物品'] == 'mekanismgenerators:advanced_solar_generator')
    upgrade = recipes['mekanismgenerators:generator/advanced_solar']
    solar_count = ''.join(upgrade['pattern']).count(next(k for k, v in upgrade['key'].items() if v.get('item') == solar['物品'])) / upgrade['result'].get('count', 1)
    if advanced['FE/t'] < solar['FE/t']:
        issues.append({'类': '升级发电反降', '物品': advanced['物品']})
    return {'太阳能升级': {'消耗基础机数': solar_count, '基础机合计峰值FE/t': solar_count * solar['FE/t'], '升级后峰值FE/t': advanced['FE/t'], '出处': 'mekanismgenerators:generator/advanced_solar'}, '直接配料向量': {k: dict(v) for k, v in vectors.items()}, '出处': provenance,
            '逐对比较': pairs, '限制': '直接配料逐项不多才判便宜；燃料/日照条件不同或材料不同不可比，不能把同阶段当同成本。高级太阳能另核四台低级机升级链。'}


def diesel_sources(stage):
    """普通、无升级、满油门；其余机型不可套用普通机消费链。"""
    jar = ROOT / 'test-server/mods/createdieselgenerators-1.21.1-1.3.15.jar'
    rows = []
    with zipfile.ZipFile(jar) as z:
        for name in sorted(z.namelist()):
            if '/fuel_type/' not in name or not name.endswith('.json'):
                continue
            # 数据包同路径覆写优先，不使用旧产物替代源。
            override = ROOT / 'pack/kubejs/data' / name.removeprefix('data/')
            data = json.loads(override.read_text() if override.exists() else z.read(name))
            normal = data['normal']
            rows.append({'燃料': data['fluid'], '物品': 'createdieselgenerators:diesel_engine',
                         '设备阶段': stage('createdieselgenerators:diesel_engine'),
                         '自身RPM': normal['speed'], '总SU': normal['strength'],
                         '满油门燃耗mB/t': normal['burn_rate'],
                         '满油门一桶持续秒': 1000 / normal['burn_rate'] / 20,
                         '条件': '普通发动机、无升级、满油门、非过载；燃料取得与加工产率未核，不并入阶段供电上限',
                         '出处': str(override.relative_to(ROOT)) if override.exists() else f'{jar.name}!{name}',
                         '代码出处': 'IEngine.getFuelType（strength/speed缓存）、DieselEngineBlockEntity.calculateAddedStressCapacity/getGeneratedSpeed/tick（每tick累积燃料债，逐mB扣）',
                         '证据': '静态推算'})
    return rows


def conditional_sources():
    jar = ROOT / 'test-server/mods/createdieselgenerators-1.21.1-1.3.15.jar'
    fuels = []
    with zipfile.ZipFile(jar) as z:
        for name in sorted(z.namelist()):
            if '/fuel_type/' in name and name.endswith('.json'):
                override = ROOT / 'pack/kubejs/data' / name.removeprefix('data/')
                fuels.append({'出处': str(override.relative_to(ROOT)) if override.exists() else jar.name + '!' + name,
                              '原始燃料参数': json.loads(override.read_text() if override.exists() else z.read(name))})
    return {'柴油全机型燃料表': fuels,
            '模块机': {'总SU公式': '无升级满油门：strength × getHeight() × fuel.speed',
                       '燃耗mB/t公式': 'length × burn_rate × getFuelThrottle()',
                       '出处': jar.name + ' ModularDieselEngineBlockEntity.calculateAddedStressCapacity/tick',
                       '限制': 'height与length的结构限制、升级、燃料生产产能未核，不代入并联持续供电上限'},
            '巨型机': {'燃耗mB/t公式': 'burn_rate × getFuelThrottle()，每个发动机累计燃料债并逐mB扣',
                       '出处': jar.name + ' HugeDieselEngineBlockEntity.tick',
                       '限制': '多机轴结构与升级未核，不把fuel_type.strength直接当结构总SU'},
            '蒸汽': {'满效率每轴总SU': config('create-server.toml')['steam_engine']['值'] * 16,
                     '出处': 'create-1.21.1-6.0.10.jar PoweredShaftBlockEntity.getCombinedCapacity/calculateAddedStressCapacity/getGeneratedSpeed',
                     '公式': 'capacity × engineEfficiency / speedModifier × (16 × speedModifier)',
                     '限制': '满效率是条件输出；锅炉体积、热源、供水与共用轴效率未核，不据此替代已证免燃料方案'}}


def main():
    general = config('Mekanism/general.toml')
    gen = config('Mekanism/generators.toml')
    usage = config('Mekanism/machine-usage.toml')
    addition = config('createaddition-common.toml')
    ae = config('ae2-common.toml')
    d = pg.Data()
    src = pg.Sources(d)
    src.milestones(pg.solve(d, src))
    best = pg.solve(d, src)
    full = {r['id']: r for r in json.loads(pg.FULL.read_text())}
    issues = []

    def stage(item):
        value = best.get(item, (pg.INF,))[0]
        saved = full.get(item, {}).get('阶段', {}).get('最早阶段')
        if value != saved:
            issues.append({'类': '阶段底座不一致', '物品': item, '现算': value, '台账': saved})
        return value

    ratio = general['feConversionRate']['值']
    generators = []
    for item, key, condition in [
        ('mekanismgenerators:solar_generator', 'solarGeneration', '日照峰值，夜间为零，不计持续供电'),
        ('mekanismgenerators:advanced_solar_generator', 'advancedSolarGeneration', '日照峰值，夜间为零，不计持续供电'),
        ('mekanismgenerators:bio_generator', 'bioGeneration', '燃料持续供给时；燃料加工产能未验证'),
        ('mekanismgenerators:wind_generator', 'generationMin', '主世界露天、机顶上4格无流体且见天空；只取配置保底，不把高度峰值当持续输出')]:
        generators.append({'物品': item, '阶段': stage(item), 'FE/t': gen[key]['值'] / ratio,
                           '条件': condition, '出处': [gen[key], general['feConversionRate']], '证据': '静态推算'})
    wind = next(r for r in generators if r['物品'].endswith(':wind_generator'))
    wind['供电链'] = [wind['物品'], 'mekanism:basic_universal_cable']
    wind['完整供电链阶段'] = max(stage(x) for x in wind['供电链'])
    wind['阶段'] = max(wind['阶段'], wind['完整供电链阶段'])
    wind['代码出处'] = 'MekanismGenerators-1.21.1-10.7.19.85.jar TileEntityWindGenerator.getMultiplier/getCurrentGeneration：见天空、无流体，按维度高度裁剪后线性插值且不低于generationMin'
    alternator = 'createaddition:alternator'
    motor = 'createaddition:electric_motor'
    rate = addition['fe_at_max_rpm']['值']
    efficiency = addition['generator_efficiency']['值']
    su = addition['max_stress']['值']
    generators.append({'物品': alternator, '阶段': stage(alternator), 'FE/t': int(rate * efficiency),
                       '条件': f'256 RPM，外部持续提供 {su:g} SU；动力生产成本另计',
                       '出处': [addition[k] for k in ['fe_at_max_rpm', 'generator_efficiency', 'max_stress']],
                       '代码出处': 'createaddition-1.6.0.jar AlternatorBlockEntity.getEnergyProductionRate/calculateStressApplied',
                       '证据': '静态推算'})
    # 枚举整转速，同时检查整形截断与最小耗电，不仅比配置效率。
    cycles = []
    for rpm in range(1, int(addition['motor_rpm_range']['值']) + 1):
        produced = int(rate * rpm / 256 * efficiency)
        consumed = int(max(rate * rpm / 256, addition['motor_min_consumption']['值']))
        if produced > consumed:
            issues.append({'类': '能量互转净增', 'RPM': rpm, '产电': produced, '耗电': consumed})
        cycles.append((produced / consumed, rpm))
    typical = [('mekanism:metallurgic_infuser', 'metallurgicInfuser'),
               ('mekanism:enrichment_chamber', 'enrichmentChamber'),
               ('mekanism:crusher', 'crusher'), ('mekanism:energized_smelter', 'energizedSmelter'),
               ('mekanism:digital_miner', 'digitalMiner')]
    loads = [{'物品': item, '阶段': stage(item), 'FE/t': usage[key]['值'] / ratio,
              '出处': [usage[key], general['feConversionRate']], '条件': '基础档、无升级、连续运行'} for item, key in typical]
    ae_items = ['ae2:energy_acceptor', 'ae2:drive', 'ae2:item_storage_cell_1k',
                'ae2:terminal', 'ae2:fluix_glass_cable']
    ae_network = {'物品': 'AE2典型存储网络', '阶段': max(stage(x) for x in ae_items),
                  'FE/t': (2 + 0.5 + 0.5 + 8 * 2 / 128) / ae['forgeEnergy']['值'] * ae['usageMultiplier']['值'],
                  '组成': ae_items, '条件': '无控制器小网络：一驱动器装一张1k盘、一终端、能源接收器、至多8节点；两通道，通道费按8节点上界；不含读写/自动合成动态耗电',
                  '出处': ['appliedenergistics2-19.2.18.jar DriveBlockEntity.updateState=2+各盘getIdleDrain',
                           'AEItems.lambda$static$39 / BasicStorageCell.getIdleDrain / BasicCellInventory.getIdleDrain：1k盘0.5AE/t',
                           'AbstractReportingPart.<init>：通道终端0.5AE/t；PathingService.onServerEndTick：无控制器节点数×通道数/128', ae['forgeEnergy'], ae['usageMultiplier']]}
    loads.append(ae_network)
    water = kinetic_sources(stage, addition)
    diesel = diesel_sources(stage)
    tables = []
    for level in range(len(d.level['stages'])):
        active = [r for r in loads if r['阶段'] <= level]
        demand = sum(r['FE/t'] for r in active)
        available = [r for r in generators if r['阶段'] <= level and 'solar' not in r['物品']]
        strongest = max(available, key=lambda r: r['FE/t'], default=None)
        bio = next((r for r in available if r['物品'].endswith(':bio_generator')), None)
        count = math.ceil(demand / bio['FE/t']) if bio and bio['FE/t'] > 0 else None
        steady = next((r for r in generators if r['物品'].endswith(':wind_generator') and r['阶段'] <= level), None)
        steady_count = math.ceil(demand / steady['FE/t']) if steady else None
        if demand and steady_count is None:
            issues.append({'类': '供电缺口', '阶段': level, '耗电': demand})
        tables.append({'阶段': level, '典型一套': [r['物品'] for r in active], '耗电FE/t': demand,
                       '可造单机条件上限': strongest, '持续供电候选': bio,
                       '免燃料水车链': [dict(r, 覆盖典型一套的转子数=math.ceil(demand / r['转子FE/t']), 覆盖典型一套的水车数=math.ceil(demand / r['转子FE/t']) * r['满速转子所需台数']) for r in water if r['完整供电链阶段'] <= level],
                       '免燃料保底方案': {'设备': steady, '台数': steady_count, '供电FE/t': steady_count * steady['FE/t']} if steady else None,
                       '候选台数': count, '候选总供电FE/t': count * bio['FE/t'] if count else 0})
    miner = next(r for r in loads if r['物品'] == 'mekanism:digital_miner')
    bio = next(r for r in generators if r['物品'].endswith(':bio_generator'))
    numbers = json.loads((ROOT / 'tools/reports/costaudit/numbers.json').read_text())
    ae_rows = [r for r in numbers['层']['B'] if '基础待机能源设置值' == r['字段'] and r['对象 ID'].startswith('ae2:')]
    ae_idle = [{'对象': r['对象 ID'], 'AE/t': r['值'], 'FE/t': r['值'] / ae['forgeEnergy']['值'] * ae['usageMultiplier']['值'],
                '出处': r['出处']} for r in ae_rows]
    with zipfile.ZipFile(ROOT / 'test-server/mods/Mekanism-1.21.1-10.7.19.85.jar') as z:
        bamboo_path = 'data/mekanism/recipe/crushing/biofuel/bamboo.json'
        bamboo = json.loads(z.read(bamboo_path))
        bio_tag = json.loads(z.read('data/c/tags/item/fuels/bio.json'))
    assert 'mekanism:bio_fuel' in bio_tag['values'], '生物燃料标签已变，须重新核对'
    fuel_ticks = 200  # 当前 jar TileEntityBioGenerator.lambda$getInitialInventory$1
    crushing_ticks = 200  # 当前 jar TileEntityCrusher 构造器
    fuel_count = bamboo['output']['count']
    gross = fuel_ticks * fuel_count * gen['bioGeneration']['值'] / ratio
    process = crushing_ticks * usage['crusher']['值'] / ratio
    bio_budget = {'输入': bamboo['input'], '燃料产出': bamboo['output'],
                  '每份燃料发电ticks': fuel_ticks, '基础粉碎加工ticks': crushing_ticks,
                  '每竹子毛发电FE': gross, '每竹子加工耗电FE': process,
                  '每竹子净发电FE': gross - process,
                  '单粉碎机最大供给发电机台数': fuel_count * fuel_ticks / crushing_ticks,
                  '出处': ['Mekanism-1.21.1-10.7.19.85.jar!' + bamboo_path,
                           'Mekanism-1.21.1-10.7.19.85.jar!data/c/tags/item/fuels/bio.json',
                           'MekanismGenerators-1.21.1-10.7.19.85.jar TileEntityBioGenerator.onUpdateServer/lambda$getInitialInventory$1',
                           'Mekanism-1.21.1-10.7.19.85.jar TileEntityCrusher.<init>',
                           usage['crusher'], gen['bioGeneration'], general['feConversionRate']],
                  '限制': '只核物料加工与燃烧账，竹子自然生长、采收面积和物流产能未验证；不是无外部投入的永动。'}
    if gross <= process:
        issues.append({'类': '生物燃料加工入不敷出', '输入': 'minecraft:bamboo'})
    costs = cost_check(generators, issues)
    known = json.loads(Path(__file__).with_name('num_energy_known.json').read_text())
    # 统一 known 接口：已有未验证边界必须仍有非空理由；不改变能源判定阈值。
    required_gaps = ('农业与燃料持续产能未验证', '动态大装置上限未验证', '成本不可比较项', '互转覆盖边界', '矿机升级与体验未验证')
    reasons = {row['类']: row.get('理由') for row in known}
    issues.extend({'类': '未记录边界', '边界': key} for key in required_gaps if not reasons.get(key))
    report = {'卡': 'K26c', '状态': '静态体检完成；动态与不可比较项见known，不能视为机器或长期体验验收', '证据': '静（非实际机器测试）',
              '覆盖': {'已查模组数': 6, '总模组数口径': 81,
                       '已查': ['mekanism', 'mekanismgenerators', 'create', 'createaddition', 'createdieselgenerators', 'fluxnetworks'],
                       '另查': ['ae2'], '未覆盖理由': '其余方向无本卡已证实的 FE 互转；不宣称全包能源闭环已穷举'},
              '典型一套理由': '矿物加工四台各一台＋阶段可造矿机一台＋小型AE2存储网络；并行满载保守预算，不以升级满配代表新玩家。',
              '上限口径': '单台已核实转换设备的条件上限；无限并联不存在有限的全服发电上限。可用性另列燃料供给条件。',
              '阶段供需表': tables, '设备': generators, '耗电': loads,
              '互转': {'链': [motor, alternator], '最坏回收率': max(cycles)[0], '遍历RPM数': len(cycles),
                       '代码出处': 'createaddition-1.6.0.jar ElectricMotorBlockEntity.getEnergyConsumptionRate/AlternatorBlockEntity.getEnergyProductionRate'},
              '成本支配比较': costs, '生物质燃料加工预算': bio_budget, 'Create自然动力': water, '柴油普通机': diesel, '其他动力条件账': conditional_sources(),
              '通量FE接口': {'倍率': 1, '单次接口整数上限': 2147483647, '出处': 'FluxNetworks-1.21.1-8.0.0.jar ForgeEnergyConnector.sendTo/receiveFrom：min(long请求,Integer.MAX_VALUE)，直接返回FE接口实际整数结果', '缓冲守恒': 'ServerFluxNetwork.onEndServerTick将removeFromBuffer的实际返回long原值交addToBuffer；FluxPlugHandler扣同量，FluxPointHandler消费者实际接收多少扣多少；模拟调用不扣账。无倍率。', '代码出处': 'FluxNetworks-1.21.1-8.0.0.jar ServerFluxNetwork.onEndServerTick、FluxPlugHandler.removeFromBuffer/receive、FluxPointHandler.onCycleEnd/sendToConsumers', '限制': '静态正常非负请求链；不代表断电恢复、异常第三方FE接口或长期运行实测'},
              'AE2待机': {'典型网络': ae_network, '配置': ae, '代码常量': ae_idle, '限制': '典型网络是有节点上界的小网络保守预算；更大网络依盘数、节点和通道数计算，非全包最大功耗'},
              '矿机': {'阶段': miner['阶段'], '基础FE/t': miner['FE/t'],
                       '仅矿机生物质机台数': math.ceil(miner['FE/t'] / bio['FE/t']),
                       '精准采集基础FE/t': miner['FE/t'] * general['silkMultiplier']['值'],
                       '范围公式': 'ceil(升级后J/t × 精准倍率 × (1+max((半径-10)/(配置最大半径-10),0)) × (1+max((maxY-minY-60)/(世界高度-1-60),0))) / FE换算率',
                       '出处': 'Mekanism-1.21.1-10.7.19.85.jar MinerEnergyContainer.updateMinerEnergyPerTick；general.toml',
                       '省事口径': '风机直接FE接通用线缆，不用另建燃料加工、农业或齿轮升速链；按新增机制最少选，不声称材料成本或占地最少。台数保守取配置保底，主世界合格露天高度实际可更少。',
                       '免燃料基础方案': next(r['免燃料保底方案'] for r in tables if r['阶段'] == miner['阶段']),
                       '定档': '不改基础耗电：同阶段风机按保底可并联供电，无农业产能前置；风机放置条件须满足。精准/大范围属扩容负载，未把三台生物质候选冒充全范围持续方案。'},
              '已知缺口': known, '未记录问题': issues}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f'能源静态账：覆盖6/81，另查AE2；阶段表{len(tables)}行；互转转速{len(cycles)}档；未记录问题{len(issues)}；已知缺口{len(known)}')
    wind = next(r for r in generators if r['物品'].endswith(':wind_generator'))
    print(f'矿机：阶段{miner["阶段"]}，基础{miner["FE/t"]:g} FE/t；单供电需{math.ceil(miner["FE/t"] / wind["FE/t"])}台露天风机（保底静算）')
    print('持续供需采用免燃料风机保底；动态装置和成本偏序限制逐条见known。')
    return 1 if issues else 0


if __name__ == '__main__':
    raise SystemExit(main())
