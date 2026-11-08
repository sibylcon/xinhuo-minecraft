#!/usr/bin/env python3
"""K26 对象字段抽取。只读源，未覆盖的机制与单位明确留缺口。"""
import collections
import json
import re
import zipfile
from pathlib import Path


try:
    import tomllib
except ImportError:
    from pip._vendor import tomli as tomllib

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/costaudit/numbers.json'
LAYERS = {'A': '阶段', 'B': '能源', 'C': '产能', 'D': '战力', 'E': '生存', 'F': '经济'}



def leaves(obj, pointer=''):
    """JSON Pointer 同时适用于 TOML 解析后的树；布尔值不当数字。"""
    if isinstance(obj, dict):
        for key, value in obj.items():
            yield from leaves(value, pointer + '/' + str(key).replace('~', '~0').replace('/', '~1'))
    elif isinstance(obj, list):
        for i, value in enumerate(obj):
            yield from leaves(value, pointer + '/' + str(i))
    elif type(obj) in (int, float):
        yield pointer, obj


def bee_output_defaults():
    """从实际随包内嵌库核实省略产物字段的解码默认值。"""
    import subprocess
    import tempfile
    jar = next((ROOT / 'test-server/mods').glob('productivebees-*.jar'))
    resource = 'META-INF/jarjar/productivelib-1.21.1-0.2.0.jar'
    cls = 'cy.jdkdigital.productivelib.common.recipe.TagOutputRecipe$ChancedOutput'
    javap = str(sorted((ROOT / 'tools').glob('temurin-*/**/bin/javap'))[0])
    with zipfile.ZipFile(jar) as z, tempfile.NamedTemporaryFile(suffix='.jar') as temp:
        temp.write(z.read(resource))
        temp.flush()
        output = subprocess.run([javap, '-c', '-p', '-classpath', temp.name, cls],
                                check=True, capture_output=True, text=True).stdout
    defaults, method, instructions = {}, '', []
    for line in output.splitlines():
        if line.startswith('  ') and not line.startswith('    ') and '(' in line and line.endswith(';'):
            method, instructions = line.strip(), []
        if not re.match(r'\s+\d+:', line):
            continue
        instructions.append(line.strip())
        if 'MapCodec.orElse:' in line and len(instructions) >= 5:
            key = re.search(r'// String (min|max|chance)$', instructions[-5])
            one = re.search(r'\b[if]const_1\b', instructions[-3])
            if key and one:
                defaults[key[1]] = (1, {'文件': str(jar.relative_to(ROOT)), '内嵌库': resource,
                    '资源': cls.replace('.', '/') + '.class', '方法': method,
                    '字节码偏移': int(line.strip().split(':')[0]), '指令': instructions[-5:]})
    if set(defaults) != {'min', 'max', 'chance'}:
        raise RuntimeError('蜜蜂产物解码默认值变化，需重新核实')
    return defaults


def production_recipes(dump, add):
    """仅处理运行时存在的矿物加工与矿脉开采配方，不扫任意 JSON 数字。"""
    defaults = bee_output_defaults()
    active = {r['id'] for r in dump['recipes']}
    resources = {}

    def collect(name, raw, source):
        parts = name.split('/')
        if len(parts) < 4 or parts[0] != 'data' or parts[2] != 'recipe' or not name.endswith('.json'):
            return
        recipe_id = parts[1] + ':' + '/'.join(parts[3:])[:-5]
        if recipe_id not in active:
            return
        data = json.loads(raw)
        kind = data.get('type', '')
        if (kind.startswith('mekanism:') and '/processing/' in name or
                kind in ('createoreexcavation:drilling', 'createoreexcavation:extracting',
                         'productivebees:advanced_beehive', 'productivebees:centrifuge')):
            resources[recipe_id] = (data, source)

    for pattern in ('Mekanism-*.jar', 'createoreexcavation-*.jar', 'productivebees-*.jar'):
        for jar in sorted((ROOT / 'test-server/mods').glob(pattern)):
            with zipfile.ZipFile(jar) as archive:
                for name in archive.namelist():
                    if '/recipe/' in name and name.endswith('.json'):
                        collect(name, archive.read(name), {'文件': str(jar.relative_to(ROOT)), '资源': name})
    for path in sorted((ROOT / 'pack/kubejs/data').glob('*/recipe/**/*.json')):
        collect('data/' + str(path.relative_to(ROOT / 'pack/kubejs/data')), path.read_text(),
                {'文件': str(path.relative_to(ROOT))})
    for recipe_id, (data, source) in sorted(resources.items()):
        context = {k: v for k, v in data.items() if k not in ('type', 'neoforge:conditions')}

        def emit(layer, field, value, unit, pointer):
            add(layer, recipe_id, field, value, unit,
                dict(source, 指针=pointer, 配方类型=data['type'], 配方上下文=context,
                     注释='运行时配方 ID 已核；基础投入产出非每秒速率，升级与化学品逐 tick 消耗另算'))

        if data['type'].startswith('productivebees:'):
            output_key = 'outputs' if data['type'] == 'productivebees:centrifuge' else 'results'
            for i, row in enumerate(data.get(output_key, [])):
                target = str(row.get('item', row.get('fluid', '未声明产物')))
                for key, label, unit in [('chance', '产物抽取概率', '概率'),
                                          ('count', '基础产物件数', '件/配方操作'),
                                          ('min', '基础产物数量下界', '件/配方操作'),
                                          ('max', '基础产物数量上界', '件/配方操作')]:
                    if type(row.get(key)) in (int, float):
                        emit('C', label + ' → ' + target, row[key], unit, f'/{output_key}/{i}/{key}')
                for key, label, unit in [('min', '基础产物数量下界', '件/配方操作'),
                                          ('max', '基础产物数量上界', '件/配方操作'),
                                          ('chance', '产物抽取概率', '概率')]:
                    if key not in row:
                        value, default_source = defaults[key]
                        add('C', recipe_id, label + '（解码默认） → ' + target, value, unit,
                            dict(default_source, 配方出处=source, 产物指针=f'/{output_key}/{i}',
                                 配方上下文=context, 注释='字段省略时解码回退；非每秒产量，升级/基因另算'))
            # 默认值来自随包内嵌库，不伪造配方里不存在的字段指针。
            continue
        # 每一端的对象身份一并保留，避免把三块碎块错当三倍最终锭产量。
        for key in ('input', 'item_input', 'chemical_input', 'fluid_input', 'output',
                    'item_output', 'chemical_output', 'main_output', 'secondary_output'):
            row = data.get(key)
            if not isinstance(row, dict):
                continue
            for quantity, unit in (('count', '件/配方基础操作'), ('amount', '原始流体或化学品量（单位未核实）')):
                if type(row.get(quantity)) in (int, float):
                    label = '基础投入' if 'input' in key else '基础产出'
                    emit('C', label + '：' + key + ' → ' + str(row.get('id', row.get('item', row.get('tag', row.get('chemical', row))))),
                         row[quantity], unit, '/' + key + '/' + quantity)
        for key, label, unit in [('duration', '配方基础处理时长', 'tick'),
                                 ('ticks', '开采配方基础工作量（非实际耗时）', '配方 ticks'),
                                 ('stress', '开采配方基础应力参数', '单位未核实')]:
            if type(data.get(key)) in (int, float):
                emit('B' if key == 'stress' else 'C', label, data[key], unit, '/' + key)
        if isinstance(data.get('output'), list):
            for i, row in enumerate(data['output']):
                for key, label, unit in [('count', '单次开采产出件数', '件/次'), ('chance', '单次开采产出概率', '概率')]:
                    if key in row:
                        emit('C', label + ' → ' + row['id'], row[key], unit, f'/output/{i}/{key}')
                # 省略的 count/chance 不伪造出处指针；对象仍可由上下文识别。



def pack_temperature_rules(add):
    """只读交付源；测试服残留的已删除规则不重新当成现行设计。"""
    fields = {
        'world/biome_temp': [('min_temp', '群系温度下界', None), ('max_temp', '群系温度上界', None)],
        'entity/climate': [('min_temp_offset', '实体耐寒阈值偏移', '单位未核实'),
                           ('max_temp_offset', '实体耐热阈值偏移', '单位未核实'),
                           ('rate', '实体气候变化率', '单位未核实')],
        'block/block_temp': [('temperature', '方块温度贡献', None), ('range', '方块作用范围', '格'),
                              ('max_effect', '方块贡献上限', None)],
        'item/food': [('temperature', '食物体温效果', '体温点（非环境温度）'),
                      ('duration', '食物体温持续时长', 'tick'), ('stack_limit', '食物效果叠加上限', '层')],
    }
    base = ROOT / 'pack/config/coldsweat/data'
    for category, specs in fields.items():
        for path in sorted((base / category).glob('**/*.json')):
            data = json.loads(path.read_text())
            object_id = 'cold_sweat:规则/' + str(path.relative_to(base))[:-5]
            source = {'文件': str(path.relative_to(ROOT)), '规则上下文': data,
                      '注释': '交付源规则，条件保留；未宣称运行时全部已生效'}
            for key, label, unit in specs:
                if type(data.get(key)) in (int, float):
                    add('E', object_id, label, data[key], unit or data.get('units', '单位未核实'),
                        dict(source, 指针='/' + key))
            for trait, modifiers in data.get('temp_modifiers', {}).items():
                for i, row in enumerate(modifiers):
                    for key, label, unit in [('expire_time', '环境温度修饰持续时长', 'tick'),
                                              ('tick_rate', '环境温度修饰更新间隔', 'tick')]:
                        if type(row.get(key)) in (int, float):
                            add('E', object_id, label + '：' + trait, row[key], unit,
                                dict(source, 指针=f'/temp_modifiers/{trait}/{i}/{key}'))
                    temperature = row.get('nbt', {}).get('temperature')
                    if type(temperature) in (int, float):
                        add('E', object_id, '环境温度修饰量：' + trait, temperature, '单位未核实',
                            dict(source, 指针=f'/temp_modifiers/{trait}/{i}/nbt/temperature'))


def default_temperature_rules(add):
    """Cold Sweat 自带数据规则；保留启用条件，不将条件属性当常驻加成。"""
    resources = {}
    for jar in sorted((ROOT / 'test-server/mods').glob('ColdSweat-*.jar')):
        with zipfile.ZipFile(jar) as archive:
            for name in archive.namelist():
                if name.startswith('data/') and '/cold_sweat/' in name[5:] and name.endswith('.json'):
                    resources[name] = (json.loads(archive.read(name)),
                                       {'文件': str(jar.relative_to(ROOT)), '资源': name})
    for path in sorted((ROOT / 'pack/kubejs/data').glob('*/cold_sweat/**/*.json')):
        name = 'data/' + str(path.relative_to(ROOT / 'pack/kubejs/data'))
        resources[name] = (json.loads(path.read_text()), {'文件': str(path.relative_to(ROOT))})
    for name, (data, source) in sorted(resources.items()):
        parts = name.split('/')
        category = '/'.join(parts[3:5])
        if category not in ('item/insulator', 'entity/mount', 'entity/temp_effects',
                            'entity/entity_temp', 'world/temp_region'):
            continue
        object_id = parts[1] + ':规则/' + '/'.join(parts[3:])[:-5]
        def emit(label, value, unit, pointer):
            if type(value) in (int, float):
                add('E', object_id, label, value, unit,
                    dict(source, 指针=pointer, 规则上下文=data,
                         注释='数据包默认规则，含所需模组/装备/NBT等条件；未宣称条件已满足或运行时生效，不当无条件属性'))
        for attr, rows in data.get('attributes', {}).items():
            for i, row in enumerate(rows):
                key = attr.replace('~', '~0').replace('/', '~1')
                emit('条件属性修饰：' + attr + '（' + row.get('operation', '未核操作') + '）',
                     row.get('amount'), '属性修饰值（非最终属性）', f'/attributes/{key}/{i}/amount')
        for modifier, value in data.get('immune_temp_modifiers', {}).items():
            key = modifier.replace('~', '~0').replace('/', '~1')
            emit('条件温度修饰免疫：' + modifier, value, '配置比例（算法未核实）', '/immune_temp_modifiers/' + key)
        if category == 'entity/entity_temp':
            emit('实体环境温度贡献', data.get('temperature'), data.get('units', '单位未核实'), '/temperature')
            emit('实体温度作用范围', data.get('range'), '格', '/range')
        if category == 'entity/temp_effects':
            for i, row in enumerate(data.get('effects', [])):
                for bound, label in [('min', '起始体温阈值'), ('max', '终止体温阈值')]:
                    emit(row['effect'] + '：' + label, row.get('range', {}).get(bound),
                         '体温点（按配置方向保留）', f'/effects/{i}/range/{bound}')
        if category == 'world/temp_region':
            for i, region in enumerate(data.get('regions', [])):
                for side in ('top', 'bottom'):
                    edge = region.get(side, {})
                    prefix = f'/regions/{i}/{side}'
                    emit(f'高度温区{i}·{side}锚点偏移', edge.get('depth'), '格（相对' + edge.get('anchor', '未核锚点') + '）', prefix + '/depth')
                    temperature = edge.get('temperature')
                    if isinstance(temperature, dict):
                        emit(f'高度温区{i}·{side}目标温度', temperature.get('value'), edge.get('units', '单位未核实'), prefix + '/temperature/value')
                        emit(f'高度温区{i}·{side}温度强度', temperature.get('strength'), '配置比例（算法未核实）', prefix + '/temperature/strength')
                    else:
                        emit(f'高度温区{i}·{side}目标温度', temperature, edge.get('units', '单位未核实'), prefix + '/temperature')


def gateway_parameters(add):
    """波次对象的数量、时限、属性及奖励；不把奖励表 rolls 当物品产量。"""
    resources = {}
    for jar in sorted((ROOT / 'test-server/mods').glob('GatewaysToEternity-*.jar')):
        with zipfile.ZipFile(jar) as archive:
            for name in archive.namelist():
                if name.startswith('data/gateways/gateways/') and name.endswith('.json'):
                    resources[name] = (json.loads(archive.read(name)),
                                       {'文件': str(jar.relative_to(ROOT)), '资源': name})
    for path in sorted((ROOT / 'pack/kubejs/data').glob('*/gateways/**/*.json')):
        resources['data/' + str(path.relative_to(ROOT / 'pack/kubejs/data'))] = (
            json.loads(path.read_text()), {'文件': str(path.relative_to(ROOT))})
    for name, (data, source) in sorted(resources.items()):
        parts = name.split('/')
        gateway = parts[1] + ':' + '/'.join(parts[3:])[:-5]
        for i, wave in enumerate(data.get('waves', [])):
            obj = gateway + '/波次/' + str(i + 1)
            def emit(layer, field, value, unit, pointer):
                add(layer, obj, field, value, unit,
                    dict(source, 指针=f'/waves/{i}' + pointer, 波次上下文=wave))
            for key, label in [('max_wave_time', '波次完成时限'), ('setup_time', '波次准备时长')]:
                if type(wave.get(key)) in (int, float):
                    emit('C', label, wave[key], 'tick', '/' + key)
            for j, entity in enumerate(wave.get('entities', [])):
                if type(entity.get('count')) in (int, float):
                    emit('C', '波次刷怪数量 → ' + str(entity.get('entity')), entity['count'], '只', f'/entities/{j}/count')
            for j, modifier in enumerate(wave.get('modifiers', [])):
                if type(modifier.get('value')) in (int, float):
                    emit('D', '波次属性修饰：' + str(modifier.get('attribute')) + '（' + str(modifier.get('operation')) + '）',
                         modifier['value'], '属性修饰值（非最终属性）', f'/modifiers/{j}/value')
            for j, reward in enumerate(wave.get('rewards', [])):
                stacks = [('/stack', reward['stack'])] if isinstance(reward.get('stack'), dict) else []
                stacks += [(f'/stacks/{k}', row) for k, row in enumerate(reward.get('stacks', []))]
                for suffix, stack in stacks:
                    if type(stack.get('count')) in (int, float):
                        emit('C', '波次奖励数量 → ' + str(stack.get('id')), stack['count'], '件/完成波次', f'/rewards/{j}' + suffix + '/count')



def currency_loot(add):
    """货币来源绑定配置开关、源箱表、实际币种及完整池条件。"""
    config_path = 'pack/config/lightmanscurrency-common.txt'
    config = tomllib.loads((ROOT / config_path).read_text())['loot']
    for kind in ('entities', 'chests'):
        add('F', 'lightmanscurrency:掉币/' + kind, '来源掉币启用开关', config[kind]['enabled'], '布尔开关',
            {'文件': config_path, '指针': '/loot/' + kind + '/enabled'})
    # 实体掉币关闭时，不把默认实体名单写成可获得收入。
    if not config['chests']['enabled']:
        return
    resources = {}
    for jar in sorted((ROOT / 'test-server/mods').glob('lightmanscurrency-*.jar')):
        with zipfile.ZipFile(jar) as archive:
            for name in archive.namelist():
                if name.startswith('data/lightmanscurrency/loot_table/loot_addons/chest/') and name.endswith('.json'):
                    resources[name] = (json.loads(archive.read(name)),
                                       {'文件': str(jar.relative_to(ROOT)), '资源': name})
    for path in sorted((ROOT / 'pack/kubejs/data/lightmanscurrency/loot_table/loot_addons/chest').glob('*.json')):
        resources['data/' + str(path.relative_to(ROOT / 'pack/kubejs/data'))] = (
            json.loads(path.read_text()), {'文件': str(path.relative_to(ROOT))})
    for tier, tables in config['chests']['lists'].items():
        if not tables:
            continue
        name = 'data/lightmanscurrency/loot_table/loot_addons/chest/tier' + tier[1:] + '.json'
        data, source = resources[name]
        for i, pool in enumerate(data['pools']):
            for j, entry in enumerate(pool['entries']):
                if entry['type'] != 'lightmanscurrency:configured_item':
                    continue
                coin_key = 'lootItemT' + str(entry['tier'])
                coin = config[coin_key]
                if not coin:
                    continue
                context = dict(source, 来源箱表=tables, 关联物品=[coin], 掉落池=pool,
                               配置出处={'文件': config_path, '名单指针': '/loot/chests/lists/' + tier,
                                        '币种指针': '/loot/' + coin_key, '开关指针': '/loot/chests/enabled'},
                               注释='数量是每次被选中条目的原值；权重不是独立概率，池抽取次数及条件保留，不当固定每箱收入')
                def emit(field, value, unit, pointer):
                    add('F', 'lightmanscurrency:箱币/' + tier + '/' + str(j),
                        field + ' → ' + coin, value, unit, dict(context, 指针=pointer))
                for k, fn in enumerate(entry.get('functions', [])):
                    if fn.get('function') == 'minecraft:set_count':
                        count = fn['count']
                        ptr = f'/pools/{i}/entries/{j}/functions/{k}/count'
                        if type(count) in (int, float):
                            emit('选中后产币数量', count, '枚/选中', ptr)
                        elif count.get('type') == 'minecraft:uniform':
                            for bound, label in [('min', '选中后产币数量下界'), ('max', '选中后产币数量上界')]:
                                emit(label, count[bound], '枚/选中', ptr + '/' + bound)
                if 'weight' in entry:
                    emit('产币条目选择权重', entry['weight'], '相对权重（非概率）', f'/pools/{i}/entries/{j}/weight')


def code_parameters(add):
    """只读反汇编：仅取白名单字段的直接常量，表达式不猜值。"""
    import shutil
    import subprocess
    candidates = sorted((ROOT / 'tools').glob('temurin-*/**/bin/javap'))
    javap = str(candidates[0]) if candidates else shutil.which('javap')
    if not javap:
        raise RuntimeError('代码参数抽取需要 javap，不能静默漏项')

    def constant(line):
        m = re.search(r':\s+[ifdl]const_(m1|\d)\b', line)
        if m:
            return -1 if m[1] == 'm1' else int(m[1])
        m = re.search(r':\s+(?:bipush|sipush)\s+(-?\d+)', line)
        if m:
            return int(m[1])
        m = re.search(r'// (?:int|float|double|long) (-?[\d.Ee+\-]+)[fdl]?\s*$', line)
        return float(m[1]) if m else None

    spell_fields = {
        'baseManaCost': ('B', '法术基础魔力消耗参数', '魔力'),
        'manaCostPerLevel': ('B', '法术每等级魔力增量参数', '魔力/级'),
        'baseSpellPower': ('D', '法术基础强度参数（非伤害）', '法术强度'),
        'spellPowerPerLevel': ('D', '法术每等级强度增量参数', '法术强度/级'),
        'castTime': ('D', '法术基础施法时间参数', 'tick'),
    }
    ae_calls = {'setIdlePowerUsage': ('基础待机能源设置值', 'AE/t'),
                'setInternalMaxPower': ('内部储能上限设置值', 'AE')}
    for pattern, ns in [('irons_spellbooks-*.jar', 'irons_spellbooks'),
                        ('appliedenergistics2-*.jar', 'ae2')]:
        jar = next((ROOT / 'test-server/mods').glob(pattern))
        with zipfile.ZipFile(jar) as z:
            classes = [n[:-6].replace('/', '.') for n in z.namelist() if n.endswith('.class') and '$' not in n and
                       (n.startswith('io/redspace/ironsspellbooks/spells/') and n.endswith('Spell.class') if ns == 'irons_spellbooks' else
                        n.startswith(('appeng/blockentity/', 'appeng/parts/')))]
        output = subprocess.run([javap, '-c', '-p', '-classpath', str(jar), *classes],
                                check=True, capture_output=True, text=True).stdout
        current, method, prev, instructions = '', '', '', []
        for line in output.splitlines():
            m = re.match(r'public (?:(?:abstract|final) )?class ([\w.$]+)', line)
            if m:
                current = m[1]
            if line.startswith('  ') and not line.startswith('    ') and '(' in line and line.endswith(';'):
                method, prev, instructions = line.strip(), '', []
            if not re.match(r'\s+\d+:', line):
                continue
            instructions.append(line.strip())
            value = constant(prev)
            source = {'文件': str(jar.relative_to(ROOT)), '资源': current.replace('.', '/') + '.class',
                      '方法': method, '字节码偏移': int(line.strip().split(':')[0]),
                      '指令': instructions[-3:], '注释': '代码默认设置参数；配置/等级/升级/运行状态可能改变最终值'}
            if ns == 'irons_spellbooks' and method.startswith('public ' + current + '('):
                field = re.search(r'// Field (\w+):[IFD]', line)
                if field and field[1] in spell_fields and value is not None:
                    layer, label, unit = spell_fields[field[1]]
                    # 从构造器 ResourceLocation 的明确字符串识别法术，不从类名猜 ID。
                    strings = [re.search(r'// String (\S+)', x)[1] for x in instructions
                               if re.search(r'// String (\S+)', x)]
                    if len(strings) >= 2 and strings[0] == ns:
                        add(layer, ns + ':' + strings[1], label, value, unit, source)
                call = re.search(r'DefaultConfig\.(setMaxLevel|setCooldownSeconds):', line)
                if call and value is not None:
                    strings = [re.search(r'// String (\S+)', x)[1] for x in instructions if re.search(r'// String (\S+)', x)]
                    if len(strings) >= 2 and strings[0] == ns:
                        add('D', ns + ':' + strings[1], '法术默认最高等级' if call[1] == 'setMaxLevel' else '法术默认冷却秒数',
                            value, '级' if call[1] == 'setMaxLevel' else '秒', source)
            elif ns == 'ae2' and value is not None:
                for call, (label, unit) in ae_calls.items():
                    if re.search(r'[./ ]' + call + r':', line):
                        add('B', 'ae2:代码对象/' + current, label, value, unit, source)
            prev = line


def source_generation(add):
    """魔源产生的公式参数；不把条件事件奖励写成每 tick 发电。"""
    import subprocess
    javap = str(sorted((ROOT / 'tools').glob('temurin-*/**/bin/javap'))[0])
    jar = next((ROOT / 'test-server/mods').glob('ars_nouveau-*.jar'))
    specs = {
        'AgronomicSourcelinkTile': [('cropGrow', 0, 20, '普通作物生长事件魔源', '魔源/事件'),
                                   ('treeGrow', 0, 50, '普通树木生长事件魔源', '魔源/事件')],
        'VitalicSourcelinkTile': [('babySpawnEvent', 0, 600, '繁殖事件魔源', '魔源/事件'),
                                 ('livingDeath', 43, 200, '合格死亡事件魔源（排除召唤物及黑名单）', '魔源/事件'),
                                 ('tick', 149, 10, '毒伤处理分支魔源', '魔源/分支触发')],
        'MycelialSourcelinkTile': [('getSourceValue', 19, 11, '食物饱食度魔源系数', '魔源/饱食点'),
                                  ('getSourceValue', 29, 30, '食物饱和度魔源系数（另乘2后截整）', '公式系数'),
                                  ('getSourceValue', 119, 1.5, '魔法食物分支额外倍率（加回原值）', '公式系数')],
        'VolcanicSourcelinkTile': [('getSourceValue', 20, 12, '熔炼燃料时长转魔源整除因子', '燃烧tick/魔源'),
                                  ('getSourceValue', 77, 2000, '火焰精华魔源', '魔源/件')],
        'AlchemicalSourcelinkTile': [('tick', 74, 75, '药水基础魔源', '魔源/次'),
                                    ('tick', 128, 50, '效果时长转魔源整除因子', '效果tick/魔源'),
                                    ('tick', 139, 250, '药水效果amplifier系数（零起算）', '魔源/amplifier'),
                                    ('tick', 188, 2.1, '多种效果奖励指数底数', '公式系数'),
                                    ('tick', 231, 100, '每次处理移除药水量', '药水罐原始量（单位未核实）')],
    }
    prefix = 'com.hollingsworth.arsnouveau.common.block.tile.'
    for cls, fields in specs.items():
        output = subprocess.check_output([javap, '-c', '-p', '-classpath', str(jar), prefix + cls], text=True)
        methods, name = {}, ''
        for line in output.splitlines():
            if line.startswith('  ') and not line.startswith('    ') and '(' in line and line.endswith(';'):
                name = line.split('(')[0].split()[-1]
            m = re.match(r'\s+(\d+):\s+(.*)', line)
            if m:
                methods[name, int(m[1])] = m[2]
        for method, offset, expected, label, unit in fields:
            instruction = methods[method, offset]
            m = re.search(r'(?:bipush|sipush)\s+(-?\d+)|// (?:double|float) (-?[\d.]+)[df]', instruction)
            value = float(next(x for x in m.groups() if x is not None)) if m else None
            if value != expected:
                raise ValueError(f'{cls}.{method}@{offset} 来源发生变化：{instruction}')
            add('B', 'ars_nouveau:代码对象/' + cls, label, value, unit,
                {'文件': str(jar.relative_to(ROOT)), '资源': (prefix + cls).replace('.', '/') + '.class',
                 '方法': method, '字节码偏移': offset, '指令': instruction,
                 '注释': '条件、事件范围、容器余量与处理周期另计；不是常驻每tick产量'})


def combat_calls(add):
    """抽取明确伤害调用的直接常量；保留代码对象，不猜注册 ID。"""
    import subprocess
    javap = str(sorted((ROOT / 'tools').glob('temurin-*/**/bin/javap'))[0])
    specs = [('twilightforest-*.jar', 'twilightforest', ('twilightforest/entity/',)),
             ('irons_spellbooks-*.jar', 'irons_spellbooks', ('io/redspace/ironsspellbooks/entity/',)),
             ('L_End*Cataclysm*.jar', 'cataclysm', ('com/github/L_Ender/cataclysm/entity/',)),
             ('The_Undergarden-*.jar', 'undergarden', ('quek/undergarden/entity/',)),
             ('tide-*.jar', 'tide', ('com/li64/tide/registries/entities/',)),
             ('mowziesmobs-*.jar', 'mowziesmobs', ('com/bobmowzie/mowziesmobs/server/entity/',)),
             ('ars_nouveau-*.jar', 'ars_nouveau', ('com/hollingsworth/arsnouveau/common/entity/',)),
             ('*/*srg.jar', 'minecraft', ('net/minecraft/world/entity/projectile/', 'net/minecraft/world/entity/boss/enderdragon/', 'net/minecraft/world/entity/monster/Ghast', 'net/minecraft/world/entity/monster/Shulker'))]
    def number(line):
        m = re.search(r':\s+[ifdl]const_(m1|\d)\b', line)
        if m:
            return -1 if m[1] == 'm1' else int(m[1])
        m = re.search(r':\s+(?:bipush|sipush)\s+(-?\d+)', line)
        if m:
            return int(m[1])
        m = re.search(r'// (?:int|float|double|long) (-?[\d.Ee+\-]+)[fdl]?\s*$', line)
        return float(m[1]) if m else None
    for pattern, ns, prefixes in specs:
        base = ROOT / ('test-server/libraries/net/minecraft/server' if ns == 'minecraft' else 'test-server/mods')
        jars = list(base.glob(pattern))
        if not jars:
            raise RuntimeError('战斗来源 jar 未找到：' + pattern)
        jar = jars[0]
        with zipfile.ZipFile(jar) as z:
            classes = [n[:-6].replace('/', '.') for n in z.namelist()
                       if n.startswith(prefixes) and n.endswith('.class')]
        output = subprocess.check_output([javap, '-c', '-p', '-classpath', str(jar), *classes], text=True)
        current, method, instructions = '', '', []
        for line in output.splitlines():
            m = re.match(r'(?:public )?(?:(?:abstract|final) )?class ([\w.$]+)', line)
            if m:
                current = m[1]
            if line.startswith('  ') and not line.startswith('    ') and '(' in line and line.endswith(';'):
                method, instructions = line.strip(), []
            if not re.match(r'\s+\d+:', line):
                continue
            prev = instructions[-1] if instructions else ''
            instructions.append(line.strip())
            # hurt(DamageSource,float) 与点燃秒数只认紧邻调用的常量。
            damage = re.search(r'\.hurt:\(Lnet/minecraft/world/damagesource/DamageSource;F\)Z', line)
            ignite = re.search(r'\.igniteForSeconds:\(F\)V', line)
            base_damage = re.search(r'(?:\.|Method )setBaseDamage:\(D\)V', line)
            damage_field = re.search(r'putfield.*Field (?:[\w/]+\.)?baseDamage:D', line)
            value = number(prev)
            if value is None or not (damage or ignite or base_damage or damage_field):
                continue
            offset = int(line.strip().split(':')[0])
            add('D', ns + ':代码对象/' + current,
                ('直接伤害调用参数' if damage else '点燃持续时间' if ignite else '弹射物基础伤害系数') + '（' + method.split('(')[0].split()[-1] + '@' + str(offset) + '）',
                value, '生命值点' if damage else '秒' if ignite else '基础伤害系数（须结合弹速结算）',
                {'文件': str(jar.relative_to(ROOT)), '资源': current.replace('.', '/') + '.class',
                 '方法': method, '字节码偏移': offset, '指令': instructions[-5:],
                 '注释': '只在所在分支命中时调用；不是DPS；难度、护甲、效果及事件可能改变结算伤害'})


def progression_parameters(add):
    """服务门槛与角色成长的配置原值；不将服务权限冒充物品锁。"""
    def read(name):
        path = 'pack/kubejs/config/liandong_' + name + '.json'
        return json.loads((ROOT / path).read_text()), path
    def emit(layer, obj, field, value, unit, path, pointer, context):
        add(layer, obj, field, value, unit, {'文件': path, '指针': pointer, '条件': context})
    level, lp = read('level')
    museum, mp = read('museum')
    emit('A', 'liandong:典藏登记服务', '使用最低阶段（非物品锁）', museum['min_stage'], '阶段索引（零起算）', mp, '/min_stage',
         {'消费端': 'pack/kubejs/server_scripts/29_museum.js:unlocked', '阈值表': lp + '#/stages'})
    for i, row in enumerate(level['conveniences']['homes']):
        for key, label, unit in [('level', '家数量权限解锁等级', '角色等级'), ('max', '可设置家数量上限', '个')]:
            emit('A', 'liandong:家权限/' + row['rank'], label, row[key], unit, lp,
                 f'/conveniences/homes/{i}/{key}', row)
    # 属性修饰是角色条件收益；保留运算类型和阈值，不当装备常驻基础值。
    for i, row in enumerate(level['attributes']):
        for key, label, unit in [('every', '属性加成每档所需角色等级', '角色等级/档'), ('amount', '每档属性加成', '属性修饰值')]:
            emit('D', 'liandong:等级属性/' + row['attr'], label, row[key], unit, lp, f'/attributes/{i}/{key}', row)
    skills, sp = read('skills')
    for cat, data in skills['cats'].items():
        for i, row in enumerate(data.get('per_level', [])):
            emit('D', 'liandong:技能/' + cat, '每级属性加成：' + row['attr'], row['amount'],
                 '属性修饰值/技能等级', sp, f'/cats/{cat}/per_level/{i}/amount', row)
    for cat, data in skills['cats'].items():
        for i, row in enumerate(data.get('per_five', [])):
            emit('D', 'liandong:技能/' + cat, '每五级属性加成：' + row['attr'], row['amount'], '属性修饰值/五级',
                 sp, f'/cats/{cat}/per_five/{i}/amount', row)
        if 'bounty' in data:
            emit('C', 'liandong:技能/' + cat, '丰收触发概率每技能等级系数', data['bounty']['chance'],
                 '概率/技能等级', sp, f'/cats/{cat}/bounty/chance', data['bounty'])
    emit('F', 'liandong:技能升级奖励', '升级铜币奖励系数（每次升级另乘新等级）', skills['coins_per_level'],
         '铜币/新等级', sp, '/coins_per_level', {'消费端': 'pack/kubejs/server_scripts/24_skills.js:copper'})
    for i, row in enumerate(museum['bag']['tiers']):
        for key, label, unit in [('count', '饰品袋属性奖励所需不同登记饰品数', '种'), ('add', '饰品袋条件属性加成：' + row['attr'], '属性修饰值')]:
            emit('D', 'liandong:饰品袋奖励', label, row[key], unit, mp, f'/bag/tiers/{i}/{key}', row)
    hearth, hp = read('hearth')
    for cat, row in hearth['branches'].items():
        emit('D', 'liandong:心火/' + cat, '分支主属性成长上限：' + row['attr'], row['cap'], '属性修饰值', hp,
             f'/branches/{cat}/cap', row)
        for i, node in enumerate(row['nodes']):
            for key, label, unit in [('level', '心火节点所需分支等级', '心火分支等级'), ('amount', '节点条件属性加成：' + node['attr'], '属性修饰值')]:
                emit('D', 'liandong:心火/' + cat, label, node[key], unit, hp, f'/branches/{cat}/nodes/{i}/{key}', node)


def artifact_parameters(add):
    """按物品抽取饰品条件参数，合并覆盖并保留开关。"""
    labels = {
        'absorptionChance': '吸血触发概率', 'absorptionRatio': '近战伤害转治疗比例',
        'attackDamageBonus': '近战攻击伤害增量', 'attackKnockbackBonus': '攻击击退增量',
        'attackSpeedBonus': '攻击速度修饰', 'blockBreakSpeedBonus': '挖掘速度修饰',
        'bonusInvincibilityTicks': '受伤后额外无敌时间', 'cooldown': '触发后冷却',
        'drinkingSpeedBonus': '饮用速度修饰', 'dropRate': '指定实体击杀掉落概率',
        'eatingSpeedBonus': '进食速度修饰', 'entityExperienceBonus': '击杀经验修饰',
        'fallDamageMultiplier': '摔落伤害修饰', 'fireDuration': '攻击点燃持续时间',
        'fireResistanceDuration': '火焰伤害触发抗火持续时间', 'flightDuration': '飞行持续时间',
        'fortuneLevelBonus': '时运附魔等级增量', 'hasteDurationPerFoodPoint': '每点饱食触发急迫时长',
        'hasteLevel': '急迫效果等级参数', 'healthBonus': '生命上限增量',
        'healthRestored': '触发时恢复生命', 'hungerCost': '传送消耗饱食度',
        'hungerReplenishingDuration': '每点饱食恢复间隔', 'jumpStrengthBonus': '跳跃强度增量',
        'knockbackResistance': '击退抗性增量', 'lootingLevelBonus': '抢夺附魔等级增量',
        'luckOfTheSeaLevelBonus': '海之眷顾等级增量', 'lureLevelBonus': '饵钓等级增量',
        'magnetismLevel': '磁吸效果等级参数', 'maxDamage': '触发伤害上限',
        'maxEffectDuration': '负面效果持续时间上限', 'maxHealingPerHit': '每次命中治疗上限',
        'minDamage': '触发伤害下限', 'mountSpeedBonus': '坐骑速度修饰',
        'movementSpeedOnSnowBonus': '雪地移动速度修饰', 'oxygenBonus': '水下呼吸时间修饰',
        'rechargeDuration': '飞行充能时间', 'reputationBonus': '交易声望增量',
        'safeFallDistanceBonus': '安全下落距离增量', 'scaleModifier': '体型修饰',
        'slipperinessReduction': '冰面滑度减少量', 'speedDuration': '受伤触发速度效果时长',
        'speedLevel': '速度效果等级参数', 'sprintJumpHorizontalVelocity': '疾跑二段跳水平速度增量',
        'sprintJumpVerticalVelocity': '疾跑二段跳垂直速度增量', 'sprintingSpeedBonus': '疾跑速度修饰',
        'sprintingStepHeightBonus': '疾跑跨步高度增量', 'strength': '夜视效果强度参数',
        'strikeChance': '受击点燃攻击者概率', 'swimSpeedBonus': '游泳速度修饰',
        'teleportationChance': '死亡时传送触发概率', 'waterBreathingDuration': '水下呼吸效果时长',
        'witherChance': '凋零效果触发概率', 'witherDuration': '凋零效果时长', 'witherLevel': '凋零效果等级参数'}
    merged, sources = {}, {}
    for folder in ('test-server/config', 'pack/defaultconfigs', 'pack/config'):
        path = ROOT / folder / 'artifacts/items.toml'
        if not path.exists():
            continue
        data = tomllib.loads(path.read_text())
        comments, pending, section = {}, [], ''
        for line in path.read_text().splitlines():
            line = line.strip()
            if line.startswith('['):
                section, pending = line.strip('[]'), []
            elif line.startswith('#'):
                if not line.startswith(('#Range:', '#Allowed')):
                    pending.append(line.lstrip('# '))
            elif '=' in line:
                key = line.split('=')[0].strip()
                comments[section, key], pending = ' '.join(pending), []
        for obj, row in data.items():
            merged.setdefault(obj, {}).update(row)
            for key in row:
                sources[obj, key] = {'文件': str(path.relative_to(ROOT)), '指针': '/' + obj + '/' + key,
                                     '注释': comments.get((obj, key), '')}
    for obj, row in merged.items():
        for key, value in row.items():
            if key not in labels or type(value) not in (int, float):
                continue
            source = dict(sources[obj, key], 条件=row,
                          说明='佩戴、命中、受伤、死亡或其他指定事件满足时生效；保留 enabled 等开关；非裸装基础值')
            comment = source['注释']
            unit = ('概率' if 'probability' in comment else '秒' if 'seconds' in comment else
                    'tick' if 'ticks' in comment else '生命值点' if 'health points' in comment or key in ('maxHealingPerHit', 'maxDamage', 'minDamage') else
                    '格' if 'in blocks' in comment else '配置参数（单位未核实）')
            layer = 'E' if key in ('absorptionChance', 'absorptionRatio', 'maxHealingPerHit', 'healthRestored',
                                  'hungerReplenishingDuration', 'hungerCost', 'maxEffectDuration', 'waterBreathingDuration',
                                  'fireResistanceDuration', 'oxygenBonus', 'eatingSpeedBonus', 'drinkingSpeedBonus') else 'D'
            if key in ('dropRate', 'fortuneLevelBonus', 'lootingLevelBonus', 'luckOfTheSeaLevelBonus', 'lureLevelBonus'):
                layer = 'C'
            add(layer, 'artifacts:' + obj, labels[key], value, unit, source)


def food_recovery_parameters(add):
    """原版食物恢复分支参数；不冒充整合包实际结算。"""
    import subprocess
    jar = next((ROOT / 'test-server/libraries/net/minecraft/server').glob('*/*srg.jar'))
    javap = str(sorted((ROOT / 'tools').glob('temurin-*/**/bin/javap'))[0])
    cls = 'net.minecraft.world.food.FoodData'
    output = subprocess.check_output([javap, '-c', '-p', '-classpath', str(jar), cls], text=True)
    method, code = '', {}
    for line in output.splitlines():
        if line.startswith('  ') and not line.startswith('    ') and '(' in line and line.endswith(';'):
            method = line.split('(')[0].split()[-1]
        m = re.match(r'\s+(\d+):\s+(.*)', line)
        if m and method == 'tick':
            code[int(m[1])] = m[2]
    fields = [(20, 4, '耗竭转饱和或饱食消耗阈值', '耗竭点'),
              (122, 20, '高饱和快速恢复所需饱食度', '饱食点'),
              (141, 10, '高饱和快速恢复间隔', 'tick'),
              (150, 6, '快速恢复每次参与计算的饱和上限', '饱和点'),
              (160, 6, '快速恢复饱和转生命除数', '饱和点/生命值点'),
              (188, 18, '普通自然恢复最低饱食度', '饱食点'),
              (214, 80, '普通自然恢复间隔', 'tick'),
              (220, 1, '普通自然恢复每次生命', '生命值点'),
              (225, 6, '普通自然恢复每次耗竭', '耗竭点'),
              (259, 80, '饥饿伤害间隔', 'tick'),
              (305, 1, '饥饿每次基础伤害', '生命值点')]
    for offset, expected, label, unit in fields:
        instruction = code[offset]
        m = re.search(r'(?:bipush|sipush)\s+(-?\d+)|// float (-?[\d.]+)f|[if]const_(\d)', instruction)
        value = float(next(v for v in m.groups() if v is not None)) if m else None
        if value != expected:
            raise ValueError(f'FoodData.tick@{offset} 来源变化：{instruction}')
        add('E', 'minecraft:食物恢复', label, value, unit,
            {'文件': str(jar.relative_to(ROOT)), '资源': cls.replace('.', '/') + '.class',
             '方法': 'tick', '字节码偏移': offset, '指令': instruction,
             '注释': '原版分支基础参数；恢复受 naturalRegeneration、受伤状态及饱和条件控制；饥饿伤害受难度和剩余生命限制；模组事件最终效果未测'})


def maid_work_parameters(add):
    """行为检查倒计数原值；消费端按检查次数递减，不冒充每秒产量。"""
    import subprocess
    javap = str(sorted((ROOT / 'tools').glob('temurin-*/**/bin/javap'))[0])
    jar = next((ROOT / 'test-server/mods').glob('touhoulittlemaid-*.jar'))
    with zipfile.ZipFile(jar) as z:
        classes = sorted(n[:-6].replace('/', '.') for n in z.namelist()
                         if '/entity/ai/brain/task/' in n and n.endswith('.class') and '$' not in n)
    output = subprocess.run([javap, '-c', '-p', '-classpath', str(jar), *classes],
                            check=True, capture_output=True, text=True).stdout
    current, method, instructions = '', '', []
    for line in output.splitlines():
        m = re.match(r'public (?:(?:abstract|final) )?class ([\w.$]+)', line)
        if m:
            current = m[1]
        if line.startswith('  ') and not line.startswith('    ') and '(' in line and line.endswith(';'):
            method, instructions = line.strip(), []
        if not re.match(r'\s+\d+:', line):
            continue
        instructions.append(line.strip())
        if len(instructions) < 2:
            continue
        prev = instructions[-2]
        m = re.search(r':\s+(?:bipush|sipush)\s+(-?\d+)', prev)
        small = re.search(r':\s+iconst_(\d)\b', prev)
        value = int(m[1]) if m else int(small[1]) if small else None
        label = None
        if re.search(r'(?:setMaxCheckRate:\(I\)|Field maxCheckRate:I)', line):
            label = '行为检查随机倒计数基础量（另加[0,基础量)随机量）'
        elif 'setNextCheckTickCount:(I)' in line:
            label = '该分支下次行为检查倒计数设置量'
        if label and value is not None:
            add('C', 'touhou_little_maid:代码对象/' + current, label, value, '行为检查调用次数（非产出周期）',
                {'文件': str(jar.relative_to(ROOT)), '资源': current.replace('.', '/') + '.class',
                 '方法': method, '字节码偏移': int(line.strip().split(':')[0]), '指令': instructions[-3:],
                 '消费端': 'com/github/tartaricacid/touhoulittlemaid/entity/ai/brain/task/MaidCheckRateTask.class#checkExtraStartConditions',
                 '注释': '计数>0时递减并跳过，归零后重置并检查；还受脑行为调度、目标成熟、寻路、背包和工作模式条件影响'})


def relic_parameters(add):
    """Relics 构建器中的属性初始区间与升级系数，不推算动态结算。"""
    import subprocess
    javap = str(sorted((ROOT / 'tools').glob('temurin-*/**/bin/javap'))[0])
    jar = next((ROOT / 'test-server/mods').glob('relics-*.jar'))
    with zipfile.ZipFile(jar) as z:
        classes = sorted(n[:-6].replace('/', '.') for n in z.namelist()
                         if '/items/relics/' in n and n.endswith('Item.class') and '/base/' not in n)
    output = subprocess.run([javap, '-c', '-p', '-classpath', str(jar), *classes],
                            check=True, capture_output=True, text=True).stdout

    def number(line):
        m = re.search(r':\s+[ifdl]const_(m1|\d)\b', line)
        if m:
            return -1 if m[1] == 'm1' else int(m[1])
        m = re.search(r':\s+(?:bipush|sipush)\s+(-?\d+)', line)
        if m:
            return int(m[1])
        m = re.search(r'// (?:int|float|double|long) (-?[\d.Ee+\-]+)[fdl]?\s*$', line)
        return float(m[1]) if m else None

    current, method, ability, stat, instructions = '', '', '', '', []
    for line in output.splitlines():
        m = re.match(r'public (?:final )?class ([\w.$]+)', line)
        if m:
            current = m[1]
        if line.startswith('  ') and not line.startswith('    ') and '(' in line and line.endswith(';'):
            method, ability, stat, instructions = line.strip(), '', '', []
        if ' constructDefaultRelicData(' not in method or not re.match(r'\s+\d+:', line):
            continue
        instructions.append(line.strip())
        if 'AbilityData.builder:(Ljava/lang/String;)' in line or 'StatData.builder:(Ljava/lang/String;)' in line:
            key = re.search(r'// String (\S+)', instructions[-2])
            if not key:
                raise RuntimeError('Relics属性名不是直接字符串：' + current)
            if 'AbilityData.builder:' in line:
                ability, stat = key[1], ''
            else:
                stat = key[1]
        fields = []
        if 'StatData$StatDataBuilder.initialValue:(DD)' in line and stat:
            values = [number(x) for x in instructions[-3:-1]]
            if all(v is not None for v in values):
                fields = [('初始属性下界', values[0]), ('初始属性上界', values[1])]
        elif 'StatData$StatDataBuilder.upgradeModifier:' in line and stat:
            op = re.search(r'UpgradeOperation\.(\w+):', instructions[-3])
            value = number(instructions[-2])
            if op and value is not None:
                fields = [('升级系数（' + op[1] + '）', value)]
        elif 'AbilityData$AbilityDataBuilder.maxLevel:(I)' in line and ability:
            value = number(instructions[-2])
            if value is not None:
                fields = [('能力最高等级', value)]
        for field, value in fields:
            add('D', 'relics:代码对象/' + current + '/' + ability + ('/' + stat if stat else ''),
                field, value, '级' if field == '能力最高等级' else '原始属性参数（单位未核实）',
                {'文件': str(jar.relative_to(ROOT)), '资源': current.replace('.', '/') + '.class',
                 '方法': method, '字节码偏移': int(line.strip().split(':')[0]), '指令': instructions[-3:],
                 '注释': '默认能力构建参数；需装备、能力解锁及触发条件，非裸装常驻属性；不含格式化倍率或最终伤害'})


def travellers_modifiers(add):
    """条件装备改造；保留槽位和完整数据，不视作裸装常驻属性。"""
    jar = next((ROOT / 'test-server/mods').glob('twilightforest-*.jar'))
    resources = {}
    with zipfile.ZipFile(jar) as z:
        for name in z.namelist():
            if name.startswith('data/twilightforest/twilight/travellers_modifiers/') and name.endswith('.json'):
                resources[name] = (json.loads(z.read(name)), {'文件': str(jar.relative_to(ROOT)), '资源': name})
    for path in (ROOT / 'pack/kubejs/data/twilightforest/twilight/travellers_modifiers').glob('*.json'):
        resources['data/' + str(path.relative_to(ROOT / 'pack/kubejs/data'))] = (json.loads(path.read_text()), {'文件': str(path.relative_to(ROOT))})
    names = {'auto_repair_probability': '自动修复基础触发概率', 'straight_ahead_multiplier': '直行加速倍率参数',
             'agile_ranger_modifier': '敏捷游侠修饰参数', 'gradually_gliding_multiplier': '渐进滑翔倍率参数',
             'sidestep_cooldown': '侧移冷却参数', 'haste_amplifier': '急迫效果amplifier（零起算）',
             'slimy_soles_coefficient': '黏液鞋底反弹系数', 'efficient_eater': '高效进食参数',
             'perfect_dodge_probability': '完美闪避基础触发概率'}
    for name, (data, source) in resources.items():
        obj = 'twilightforest:装备改造/' + Path(name).stem
        context = dict(source, 条件=data, 注释='安装且满足装备槽位/触发条件时生效；非所有旅行者装备常驻属性')
        for i, row in enumerate(data.get('attribute_modifiers', [])):
            add('D', obj, '条件属性：' + row['type'] + '（' + row['operation'] + '）', row['amount'], '属性修饰值',
                dict(context, 指针=f'/attribute_modifiers/{i}/amount'))
        if isinstance(data.get('component'), dict):
            for key, value in data['component'].items():
                short = key.split(':')[-1]
                if short in names and type(value) in (int, float):
                    add('E' if short in ('auto_repair_probability', 'efficient_eater') else 'D', obj, names[short], value,
                        '概率' if short.endswith('probability') else 'tick' if short.endswith('cooldown') else '配置参数（最终效果另算）',
                        dict(context, 指针='/component/' + key))


def special_object_sources(dump, add):
    """把空近战属性的真实对象接到代码来源；关联不代表动态机制全覆盖。"""
    import subprocess
    javap = str(sorted((ROOT / 'tools').glob('temurin-*/**/bin/javap'))[0])
    specs = {
        'minecraft': ('*/*srg.jar', 'net.minecraft.', {
            'bow': 'world.item.BowItem', 'crossbow': 'world.item.CrossbowItem',
            'ender_dragon': 'world.entity.boss.enderdragon.EnderDragon',
            'ghast': 'world.entity.monster.Ghast', 'shulker': 'world.entity.monster.Shulker'}),
        'twilightforest': ('twilightforest-*.jar', 'twilightforest.', {
            'triple_bow': 'item.TripleBowItem', 'seeker_bow': 'item.SeekerBowItem',
            'ice_bow': 'item.IceBowItem', 'ender_bow': 'item.EnderBowItem',
            'travellers_gloves': 'item.travellers_gear.TravellersArmorItem',
            'travellers_belt': 'item.travellers_gear.TravellersArmorBeltItem',
            'carminite_ghastguard': 'entity.monster.CarminiteGhastguard',
            'carminite_ghastling': 'entity.monster.CarminiteGhastling',
            'hydra': 'entity.boss.Hydra', 'loyal_zombie': 'entity.monster.LoyalZombie',
            'ur_ghast': 'entity.boss.UrGhast'}),
        'tide': ('tide-*.jar', 'com.li64.tide.', {'starlight_bow': 'registries.items.StarlightBowItem'}),
        'mowziesmobs': ('mowziesmobs-*.jar', 'com.bobmowzie.mowziesmobs.server.', {'blowgun': 'item.ItemBlowgun'}),
        'mekanism': ('Mekanism-*.jar', 'mekanism.', {'electric_bow': 'common.item.gear.ItemElectricBow'}),
        'ars_nouveau': ('ars_nouveau-*.jar', 'com.hollingsworth.arsnouveau.common.', {
            'spell_bow': 'items.SpellBow', 'spell_crossbow': 'items.SpellCrossbow'}),
        'irons_spellbooks': ('irons_spellbooks-*.jar', 'io.redspace.ironsspellbooks.', {'autoloader_crossbow': 'item.weapons.AutoloaderCrossbow'}),
        'undergarden': ('The_Undergarden-*.jar', 'quek.undergarden.', {'sploogie': 'entity.monster.cavern.Sploogie'})}
    result = {}
    registered = {r['id'] for r in dump['items']} | {r['id'] for r in dump['entity_attributes']}
    for ns, (pattern, prefix, objects) in specs.items():
        base = ROOT / ('test-server/libraries/net/minecraft/server' if ns == 'minecraft' else 'test-server/mods')
        jar = sorted(base.glob(pattern))[0]
        for obj, suffix in objects.items():
            oid, cls = ns + ':' + obj, prefix + suffix
            if oid not in registered:
                raise RuntimeError('特殊对象不在运行时快照：' + oid)
            code = subprocess.check_output([javap, '-c', '-p', '-classpath', str(jar), cls], text=True)
            header = next(line for line in code.splitlines() if 'class ' + cls + ' ' in line)
            methods, refs = [], set()
            for line in code.splitlines():
                if line.startswith('  ') and not line.startswith('    ') and '(' in line and line.endswith(';'):
                    methods.append(line.strip())
                if '// Method ' in line or '// Field ' in line:
                    ref = line.split('// ', 1)[1]
                    if '/entity/' in ref or any(t in ref.lower() for t in ('arrow', 'projectile', 'fireball', 'damage', 'hurt', 'armor', 'shoot', 'attack')):
                        refs.add(ref)
            result[oid] = {'文件': str(jar.relative_to(ROOT)), '资源': cls.replace('.', '/') + '.class',
                '类声明': header, '声明方法': methods, '攻击或属性关联': sorted(refs),
                '说明': '代码入口已核实；关联含继承或调用，未证明动态公式完整；空默认属性不作为零伤害。'}
            # 吹箭蓄力公式是单一纯函数：x=t/5，min((x*x+2*x)/3,1)。
            if oid == 'mowziesmobs:blowgun':
                body = re.split(r'\n  (?:public|private|protected) ', code.split('public static float getPowerForTime(int);', 1)[1], maxsplit=1)[0]
                ins = {int(m[1]): m[2] for m in re.finditer(r'^\s+(\d+): (.*)$', body, re.M)}
                for offset, value, marker, field in [(2, 5, 'float 5.0f', '蓄力公式时间除数'),
                        (10, 2, 'fconst_2', '蓄力公式一次项系数'), (13, 3, 'float 3.0f', '蓄力公式归一除数'),
                        (18, 1, 'fconst_1', '蓄力公式上限')]:
                    if marker not in ins[offset]:
                        raise RuntimeError('吹箭蓄力公式发生变化')
                    add('D', oid, field, value, '游戏刻' if offset == 2 else '无量纲',
                        {'文件': str(jar.relative_to(ROOT)), '资源': cls.replace('.', '/') + '.class',
                         '方法': 'public static float getPowerForTime(int);', '字节码偏移': offset,
                         '指令': [str(offset) + ': ' + ins[offset]], '公式': 'x=使用游戏刻/5；min((x*x+2*x)/3,1)，非最终伤害'})
    return result


def extract():
    ledger = json.loads((ROOT / 'tools/reports/costaudit/full.json').read_text())
    namespaces = sorted({r['mod'] for r in ledger})
    result = {key: [] for key in LAYERS}
    skipped = []

    def add(layer, object_id, field, value, unit, source, evidence='静态原值', linked=()):
        result[layer].append({'对象 ID': object_id, '字段': field, '值': value,
                              '单位': unit, '出处': source, '实测/推算': evidence})

    # 配置项本身是具体对象；仅收机制配置，不收配方/掉落中的任意数字。
    config_sets = {
        'Mekanism/machine-usage.toml': ('B', 'mekanism', '基础操作耗能'),
        'Mekanism/generators.toml': ('B', 'mekanismgenerators', '发电机参数'),
        'Mekanism/tiers.toml': ('B', 'mekanism', '分级储能与传输参数'),
        'Mekanism/general.toml': ('C', 'mekanism', '加工与矿机参数'),
        'create-server.toml': ('B', 'create', '动力参数'),
        'createaddition-common.toml': ('B', 'createaddition', '电力转换参数'),
        'createdieselgenerators-server.toml': ('B', 'createdieselgenerators', '柴油引擎参数'),
        'createdieselgenerators-common.toml': ('B', 'createdieselgenerators', '柴油引擎参数'),
        'fluxnetworks-server.toml': ('B', 'fluxnetworks', '网络传输与储能参数'),
        'createoreexcavation-server.toml': ('C', 'createoreexcavation', '矿脉开采参数'),
        'createoreexcavation-common.toml': ('C', 'createoreexcavation', '矿脉开采参数'),
        'ae2-common.toml': ('B', 'ae2', '网络能源参数'),
        'ars_nouveau-server.toml': ('B', 'ars_nouveau', '角色魔力参数'),
        'ars_nouveau-common.toml': ('C', 'ars_nouveau', '魔法生产与修复参数'),
        'irons_spellbooks-server.toml': ('D', 'irons_spellbooks', '法术全局参数'),
        'coldsweat/main.toml': ('E', 'cold_sweat', '体温与恢复限制'),
    }
    # 白名单限定为生产、能源和工作限制，排除世界生成、表情、备份及聊天参数。
    production_fields = {
        'productivebees-server.toml': {
            '/General/timeInHive': ('C', '携蜜回巢基础停留时间', '单位未核实'),
            '/General/centrifugeProcessingTime': ('C', '离心机基础处理时间', 'tick'),
            '/General/centrifugePoweredProcessingTime': ('C', '电动离心机基础处理时间', 'tick'),
            '/General/centrifugePowerUse': ('B', '电动离心机处理耗能', 'FE/t'),
            '/General/incubatorProcessingTime': ('C', '孵化器基础处理时间', 'tick'),
            '/General/incubatorPowerUse': ('B', '孵化器处理耗能', 'FE/t'),
            '/General/incubatorTreatUse': ('C', '孵化消耗蜜蜂零食数', '件/次'),
            '/General/breedingChamberProcessingTime': ('C', '繁殖室基础处理时间', 'tick'),
            '/General/breedingChamberPowerUse': ('B', '繁殖室配置耗能（注释误称孵化器）', 'FE/t'),
            '/General/generatorPowerGen': ('B', '蜂蜜发电机基础发电', 'FE/t'),
            '/General/generatorHoneyUse': ('C', '蜂蜜发电机每tick消耗基础量', '原始流体量/t（体积单位未核实）'),
            '/Bees/cupidBeeAnimalsPerPollination': ('C', '丘比特蜂每次授粉可繁殖动物数', '只/次授粉'),
            '/Bees/cupidBeeAnimalDensity': ('C', '丘比特蜂停止繁殖的附近动物密度阈值', '只（约10×10区域）'),
            '/Bee attributes/geneExtractChance': ('C', '瓶装蜜蜂材料提取基因概率', '概率'),
            '/Bee attributes/typeGenePurity': ('C', '种类基因平均纯度', '单位未核实'),
            '/Hive Upgrades/timeBonus': ('C', '时间升级的巢内或离心处理时间减免', '比例'),
            '/Hive Upgrades/productivityMultiplier': ('C', '单个α产量升级倍率', '倍'),
            '/Hive Upgrades/productivityMultiplier2': ('C', '单个β产量升级倍率', '倍'),
            '/Hive Upgrades/productivityMultiplier3': ('C', '单个γ产量升级倍率', '倍'),
            '/Hive Upgrades/productivityMultiplier4': ('C', '单个Ω产量升级倍率', '倍'),
            '/Hive Upgrades/breedingChance': ('C', '育儿升级每次回巢产崽概率', '概率'),
            '/Hive Upgrades/breedingMaxNearbyEntities': ('C', '育儿升级停止工作的附近蜜蜂数', '只'),
            '/Hive Upgrades/samplerChance': ('C', '采样升级每次回巢抽基因概率', '概率'),
            '/Hive Upgrades/stabilityChanceIncrease': ('C', '稳定升级对非保底产物的概率增量', '概率增量'),
        },
        'touhou_little_maid-common.toml': {
            '/maid/MaidWorkRange': ('C', '女仆工作模式最大范围', '单位未核实'),
            '/maid/FeedAnimalMaxNumber': ('C', '女仆繁殖动物附近数量上限', '只'),
            '/maid/OwnerMaxMaidNum': ('C', '每名主人女仆数量上限', '只'),
        },
    }
    # 创世蜜蜂只收机器基础、物流吞吐与升级限制；预设与开关留在出处上下文。
    for rel in ('productivebeesgenesis-machines-server.toml', 'productivebeesgenesis-capacities-server.toml'):
        config_sets[rel] = ('C', 'productivebeesgenesis', '创世蜜蜂机器配置基础参数')
    config_sets['productivebees-server.toml'] = ('C', 'productivebees', '蜜蜂生产参数')
    config_sets['touhou_little_maid-common.toml'] = ('C', 'touhou_little_maid', '女仆工作限制')

    # 符文配置按具体符文归属，不从文件名猜六层。
    for ns in ('ars_nouveau', 'ars_elemental', 'ars_additions'):
        for path in sorted((ROOT / 'test-server/config' / ns).glob('glyph_*.toml')):
            config_sets[ns + '/' + path.name] = ('D', ns, '符文参数')
    for rel, (layer, ns, label) in config_sets.items():
        paths = [ROOT / folder / rel for folder in ('test-server/config', 'pack/defaultconfigs', 'pack/config')]
        merged = {}
        for path in paths:
            if not path.exists():
                continue
            text = path.read_text()
            data = tomllib.loads(text)
            # 保留每项的注释，覆写没有注释时沿用生成默认配置的注释。
            comments, pending = {}, []
            for line in text.splitlines():
                line = line.strip()
                if line.startswith('#'):
                    if not line.startswith(('# Default:', '# Range:')):
                        pending.append(line.lstrip('# '))
                elif '=' in line:
                    key = line.split('=', 1)[0].strip().strip('"')
                    comments[key] = ' '.join(pending)
                    pending = []
                elif line.startswith('['):
                    pending = []
            for field, value in leaves(data):
                old_comment = merged.get(field, (None, None, ''))[2]
                merged[field] = (value, path, comments.get(field.rsplit('/', 1)[-1]) or old_comment)
        for field, (value, path, comment) in merged.items():
            if rel.startswith('productivebeesgenesis-') and any(x in field for x in ('Pages', 'maxTanksPerFluid')):
                continue
            if rel == 'ae2-common.toml' and field.split('/')[1] not in ('battery', 'powerRatios', 'wireless', 'spatialio'):
                continue
            if rel == 'ars_nouveau-server.toml' and not field.startswith('/mana/'):
                continue
            if rel == 'ars_nouveau-common.toml' and field in ('/general/archwoodForest', '/general/bookwyrmLimit', '/debug/maxLogEvents'):
                continue
            if rel == 'create-server.toml' and not any(x in field.lower() for x in ('stress', 'speed', 'rpm', 'sail', 'capacity')):
                continue
            if rel in production_fields and field not in production_fields[rel]:
                continue
            unit = '单位未核实'
            for pattern, candidate in [(r'FE/t', 'FE/t'), (r'Joules/t|Joules.*per tick', 'J/t'),
                                       (r'Joules', 'J'), (r'\bSU\b|Stress Units', 'SU（配置基础值）'),
                                       (r'\bFE\b', 'FE'), (r'\bticks?\b', 'tick'), (r'\bRPM\b', 'RPM')]:
                if re.search(pattern, comment, re.I):
                    unit = candidate
                    break
            source = {'文件': str(path.relative_to(ROOT)), '指针': field, '注释': comment}
            object_id = ns + ':配置项/' + rel + field
            target_layer = layer
            if '/glyph_' in rel:
                object_id = ns + ':' + Path(rel).stem
                if field == '/general/cost':
                    target_layer = 'B'
                elif field == '/general/base_heal':
                    target_layer = 'E'
            if rel.startswith('productivebeesgenesis-'):
                target_layer = 'B' if any(x in field.lower() for x in ('energy', 'power')) else 'C'
                source['注释'] += '；配置基础量，内置平衡系数、预设、进程和升级另算；不视为最终耗能或产速'
            field_label = label + '：' + field.rsplit('/', 1)[-1]
            if rel == 'productivebeesgenesis-capacities-server.toml':
                parts = field.strip('/').split('/')
                matrix = {'stack_multiplier': '输出槽物品容量倍率', 'input_stack_multiplier': '输入槽物品容量倍率',
                          'fluid_tank_multiplier': '流体罐容量倍率'}
                field_label = ('机械离心机' if parts[0] == 'mek_centrifuge' else '机械蜂箱') + '：' + matrix[parts[1]]
                field_label += '（' + parts[2] + '等级数组第' + str(int(parts[3]) + 1) + '项）'
                unit = '倍（容量另乘基础量及进程数）'
                source['等级数组'] = parts[2]
                source['等级索引'] = int(parts[3])
            if rel in production_fields:
                target_layer, field_label, unit = production_fields[rel][field]
            # 注释保留语义（例如 drygmyBaseItems 是每轮基础件数），不将配置基础值当速率。
            add(target_layer, object_id, field_label + (' — ' + comment if comment else ''), value, unit, source)

    # 经济只收消费端实际使用的字段。交易批量与币价分开保留，动态收购价不是固定收益。
    economy_path = 'pack/kubejs/config/liandong_economy.json'
    economy = json.loads((ROOT / economy_path).read_text())
    consumer = 'pack/kubejs/server_scripts/20_economy.js'
    def econ_source(pointer, row=None):
        source = {'文件': economy_path, '指针': pointer, '消费端': consumer}
        if row:
            source['物品'] = row['item']
        return source
    for key, label, unit in [('daily_copper', '每日委托入账上限', '铜币/玩家/日'),
                             ('daily_orders', '每日委托数上限', '单/玩家/日')]:
        add('F', 'liandong:委托规则', label, economy[key], unit, econ_source('/' + key))
    groups = [('/orders', economy['orders'], '委托'), ('/goods', economy['goods'], '公会购买'),
              ('/system/buy', economy['system']['buy'], '系统购买'),
              ('/system/sell', economy['system']['sell'], '系统出售')]
    groups.extend(('/island/' + key + '/goods', row['goods'], '岛屿购买') for key, row in economy['island'].items())
    for pointer, rows, label in groups:
        for key, row in rows.items():
            obj = 'liandong:交易' + pointer + '/' + key
            for field, name, unit in [('count', '每批物品数量', '件/批'), ('cost', '每批购买收费', '铜币/批'),
                                      ('pay', '每批基础收入（系统出售另受行情影响）', '铜币/批')]:
                if field in row:
                    add('F', obj, label + '：' + name, row[field], unit, econ_source(pointer + '/' + key + '/' + field, row))
            if 'min_level' in row:
                add('A', obj, '委托接取最低等级（非物品锁）', row['min_level'], '角色等级', econ_source(pointer + '/' + key + '/min_level', row))
    for key, label, unit in [('market_k', '收购衰减公式参数 k', '批（公式参数）'),
                             ('featured_mult', '精选物品收购价倍率', '倍'), ('featured_count', '每日精选收购种类数', '种')]:
        add('F', 'liandong:收购行情', label, economy['system'][key], unit, econ_source('/system/' + key))

    # 柴油燃料是数据驱动的对象；pack 同路径覆盖 jar，不能只读默认柴油强度。
    fuels = {}
    for jar in sorted((ROOT / 'test-server/mods').glob('createdieselgenerators-*.jar')):
        with zipfile.ZipFile(jar) as archive:
            for name in archive.namelist():
                if name.startswith('data/createdieselgenerators/createdieselgenerators/fuel_type/') and name.endswith('.json'):
                    fuels[name] = (json.loads(archive.read(name)), {'文件': str(jar.relative_to(ROOT)), '资源': name})
    fuel_root = ROOT / 'pack/kubejs/data/createdieselgenerators/createdieselgenerators/fuel_type'
    for path in sorted(fuel_root.glob('*.json')):
        name = 'data/createdieselgenerators/createdieselgenerators/fuel_type/' + path.name
        fuels[name] = (json.loads(path.read_text()), {'文件': str(path.relative_to(ROOT))})
    for name, (data, source) in sorted(fuels.items()):
        for engine in ('normal', 'modular', 'huge'):
            for key, label in [('speed', '燃料驱动转速'), ('strength', '燃料动力强度'), ('burn_rate', '燃料消耗基础率')]:
                if key in data.get(engine, {}):
                    add('B', 'createdieselgenerators:燃料/' + Path(name).stem + '/' + engine,
                        label, data[engine][key], '单位未核实',
                        dict(source, 指针='/' + engine + '/' + key, 流体=data.get('fluid')))
        if 'burner_multiplier' in data:
            add('B', 'createdieselgenerators:燃料/' + Path(name).stem, '烈焰燃烧室燃料倍率',
                data['burner_multiplier'], '倍', dict(source, 指针='/burner_multiplier'))

    # 世界温度表是带 ID 的对象行；按配置注释的列定义读取，避免把数组下标当字段。
    cold_world = {}
    for folder in ('test-server/config', 'pack/defaultconfigs', 'pack/config'):
        path = ROOT / folder / 'coldsweat/world.toml'
        if path.exists():
            data = tomllib.loads(path.read_text())
            for section, keys in [('Dimensions', ('Dimension Temperatures', 'Dimension Temperature Offsets')),
                                  ('Biomes', ('Biome Temperatures', 'Biome Temperature Offsets'))]:
                for key in keys:
                    if key in data.get(section, {}):
                        cold_world[(section, key)] = (data[section][key], path)
    for (section, key), (rows, path) in cold_world.items():
        labels = ['温度'] if section == 'Dimensions' else ['午夜温度', '正午温度']
        for i, row in enumerate(rows):
            # disable 行没有数值，不把关闭覆写解释成零温。
            unit_pos = 2 if section == 'Dimensions' else 3
            unit = row[unit_pos] if len(row) > unit_pos else 'mc'
            for j, label in enumerate(labels, 1):
                if len(row) > j and type(row[j]) in (int, float):
                    add('E', 'cold_sweat:温度规则/' + section + '/' + row[0],
                        label + ('偏移' if key.endswith('Offsets') else '覆写'), row[j], str(unit),
                        {'文件': str(path.relative_to(ROOT)), '指针': '/' + section + '/' + key + '/' + str(i) + '/' + str(j),
                         '注释': 'world.toml 表头列定义；mc 为模组温度单位；并非最终玩家体温'})
            if section == 'Biomes':
                for j, label in [(4, '水温'), (5, '冻结点')]:
                    if len(row) > j and type(row[j]) in (int, float):
                        add('E', 'cold_sweat:温度规则/Biomes/' + row[0], label + ('偏移' if key.endswith('Offsets') else '覆写'),
                            row[j], str(unit), {'文件': str(path.relative_to(ROOT)), '指针': '/Biomes/' + key + '/' + str(i) + '/' + str(j)})

    insulation = {}
    for folder in ('test-server/config', 'pack/defaultconfigs', 'pack/config'):
        path = ROOT / folder / 'coldsweat/item.toml'
        if path.exists():
            data = tomllib.loads(path.read_text())
            for key in ('Insulation Ingredients', 'Insulating Armor', 'Insulating Curios'):
                if key in data.get('Insulation', {}):
                    insulation[key] = (data['Insulation'][key], path)
    for key, (rows, path) in insulation.items():
        for i, row in enumerate(rows):
            adaptive = len(row) > 3 and row[3] == 'adaptive'
            labels = ('自适应隔温量', '隔温适应速度') if adaptive else ('抗寒隔温量', '抗热隔温量')
            for j, label in enumerate(labels, 1):
                add('E', row[0], key + '：' + label, row[j], '单位未核实' if adaptive and j == 2 else '隔温点',
                    {'文件': str(path.relative_to(ROOT)), '指针': '/Insulation/' + key + '/' + str(i) + '/' + str(j),
                     '条件': row[3:], '注释': 'item.toml Insulation 表头定义；材料值不等于整套最终隔温'})

    # .cfg 不是 TOML；明确取刷怪笼模块的数值键。
    cfg = ROOT / 'test-server/config/apothic_spawners.cfg'
    if cfg.exists():
        for line_no, line in enumerate(cfg.read_text().splitlines(), 1):
            m = re.match(r'\s*[IS]:"([^"]+)"=(-?[0-9.]+)\s*$', line)
            if m:
                key, value = m.groups()
                add('C', 'apothic_spawners:配置项/' + key, '刷怪笼参数：' + key,
                    float(value) if '.' in value else int(value), '单位未核实',
                    {'文件': str(cfg.relative_to(ROOT)), '行': line_no, '键': key})

    dump_path = 'tools/reports/costaudit/x4dump.json'
    dump = json.loads((ROOT / dump_path).read_text())
    for i, row in enumerate(dump['items']):
        for field, layer, label, unit in [('f', 'E', '饱食度', '饱食点'),
                                         ('sat', 'E', '饱和度', '饱和点'), ('dmg', 'D', '最大耐久', '耐久点')]:
            if field in row:
                add(layer, row['id'], label, row[field], unit,
                    {'文件': dump_path, '指针': f'/items/{i}/{field}'}, '注册表导出（对）')
        for j, attr in enumerate(row.get('attrs', [])):
            add('D', row['id'], '装备属性修饰：' + attr['attribute'] + '（' + attr['operation'] + '，' + attr['slot'] + '）',
                attr['amount'], '属性修饰值（非玩家最终属性）',
                {'文件': dump_path, '指针': f'/items/{i}/attrs/{j}/amount'}, '注册表导出（对）')
    for i, row in enumerate(dump.get('entity_attributes', [])):
        for attr, value in row.get('attributes', {}).items():
            add('D', row['id'], '生物基础属性：' + attr, value, '原生属性值（单位未核实）',
                {'文件': dump_path, '指针': f'/entity_attributes/{i}/attributes/' + attr}, '注册表导出（对）')
    code_parameters(add)
    source_generation(add)
    maid_work_parameters(add)
    relic_parameters(add)
    travellers_modifiers(add)
    combat_calls(add)
    progression_parameters(add)
    artifact_parameters(add)
    food_recovery_parameters(add)
    production_recipes(dump, add)
    pack_temperature_rules(add)
    default_temperature_rules(add)
    gateway_parameters(add)
    currency_loot(add)
    # 阶段阈值不是物品使用锁；推荐阶段不得冒充实际硬门。
    level_path = 'pack/kubejs/config/liandong_level.json'
    level = json.loads((ROOT / level_path).read_text())
    for i, value in enumerate(level['stages']):
        add('A', 'liandong:阶段/' + str(i), '阶段等级阈值', value, '角色等级',
            {'文件': level_path, '指针': f'/stages/{i}'})
    hearth_path = 'pack/kubejs/config/liandong_hearth.json'
    hearth = json.loads((ROOT / hearth_path).read_text())
    add('A', 'kubejs:hearth', '服务使用最低等级', hearth['min_level'], '角色等级',
        {'文件': hearth_path, '指针': '/min_level', '消费端': 'pack/kubejs/server_scripts/31_hearth.js'})
    quench_path = 'pack/kubejs/config/liandong_quench.json'
    quench = json.loads((ROOT / quench_path).read_text())
    for i, step in enumerate(quench['steps']):
        add('F', 'liandong:淬炼/' + str(i + 1), '每次尝试收费（预先收取）', step['fee'], '铜币/次',
            {'文件': quench_path, '指针': f'/steps/{i}/fee', '注释': quench['_说明']})
    collections_path = 'pack/kubejs/config/liandong_collections.json'
    collection_cfg = json.loads((ROOT / collections_path).read_text())
    for i, reward in enumerate(collection_cfg['tier_rewards']):
        add('F', 'liandong:收藏档奖励/' + str(i), '每种收藏该档首次领取铜币', reward['coins'], '铜币',
            {'文件': collections_path, '指针': f'/tier_rewards/{i}/coins',
             '消费端': 'pack/kubejs/server_scripts/26_collections.js'})
    # A 层仅算配方图深度；非配方来源由现有台账提供种子，未知不置零。
    seeds = {r['id'] for r in ledger if r['how'] != '无来源' and not r['how'].startswith(('配方', '不可得'))}
    depth = dict.fromkeys(seeds, 0)
    ingredients = [s.split() for s in dump['ingredients']]
    while True:
        changed = False
        for row in dump['recipes']:
            slots = [ingredients[int(i)] for i in row['i'] if ingredients[int(i)]]
            costs = [min((depth[x] for x in slot if x in depth), default=None) for slot in slots]
            if any(x is None for x in costs):
                continue
            value = 1 + max(costs, default=0)
            if row['o'] not in depth or value < depth[row['o']]:
                depth[row['o']] = value
                changed = True
        if not changed:
            break
    for row in ledger:
        value = depth.get(row['id'])
        if value is not None:
            add('A', row['id'], '配方深度初算', value, '配方步',
                {'文件': dump_path, '依据': 'recipes + ingredients；非配方种子来自 full.json/how'}, '推算')

    special_sources = special_object_sources(dump, add)
    for oid, source in special_sources.items():
        resources = {source['资源']}
        for ref in source['攻击或属性关联']:
            match = re.search(r'(?:Method|Field) ([\w/$]+)\.', ref)
            if match:
                resources.add(match[1] + '.class')
        source['已抽数值关联'] = [
            {'对象 ID': row['对象 ID'], '字段': row['字段'], '值': row['值']}
            for row in result['D'] if row['对象 ID'] == oid or row['出处'].get('资源') in resources]
        source['关联限制'] = '仅按本类及直接代码引用关联，未遍历继承链或行为目标；共享弹射物可能有不同调用条件。'
    # 与运行时对象逐项对账，空属性不解释成零伤害或零护甲。
    item_checks = {}
    for kind in ('SwordItem', 'DiggerItem', 'BowItem', 'CrossbowItem', 'ArmorItem'):
        objects = [r for r in dump['items'] if kind in r.get('k', [])]
        item_checks[kind] = {'对象数': len(objects), '无默认属性的对象': [r['id'] for r in objects if not r.get('attrs')],
                             '说明': '远程武器伤害由弹射物/蓄力/附魔结算；空属性不是零攻击。旅行装备需额外核实构造和条件改造。'}
    monsters = [r for r in dump.get('entity_attributes', []) if r.get('category') == 'MONSTER']
    object_checks = {'特殊对象代码来源': special_sources, '装备': item_checks,
        '敌对生物': {'对象数': len(monsters),
            '缺最大血量属性': [r['id'] for r in monsters if 'minecraft:generic.max_health' not in r['attributes']],
            '无近战攻击属性': [r['id'] for r in monsters if 'minecraft:generic.attack_damage' not in r['attributes']],
            '说明': '无近战属性的生物需关联特殊攻击调用；不得将缺省当零伤害。'},
        '食物': {'有饱食字段': sum('f' in r for r in dump['items']),
                 '有饱和字段': sum('sat' in r for r in dump['items']),
                 '缺饱和字段': [r['id'] for r in dump['items'] if 'f' in r and 'sat' not in r]},
        '属性导出错误': dump.get('attribute_errors', [])}
    coverage = {}
    ns_items = collections.defaultdict(list)
    ns_entities = collections.defaultdict(list)
    for row in dump['items']:
        ns_items[row['id'].split(':')[0]].append(row)
    for row in dump.get('entity_attributes', []):
        ns_entities[row['id'].split(':')[0]].append(row)
    for layer, rows in result.items():
        counts = collections.Counter(r['对象 ID'].split(':')[0] for r in rows)
        coverage[layer] = {}
        for ns in sorted(set(namespaces) | set(counts)):
            items, entities = ns_items[ns], ns_entities[ns]
            evidence = {'来源': dump_path, '物品数': len(items), '有属性物品数': sum(bool(r.get('attrs')) for r in items),
                        '食物数': sum('f' in r for r in items), '生物属性对象数': len(entities),
                        '敌对生物数': sum(r.get('category') == 'MONSTER' for r in entities)}
            missing_reason = {
                'A': f'注册物品{len(items)}个，当前配方深度与服务门来源未给出可用记录；非配方来源阶段和模组进度门仍需核实',
                'B': '注册表不提供设备耗能/发电字段，本模组尚无已核实的能源配置或代码常量来源；不据物品名判无能源对象',
                'C': '注册表不提供行为工作周期，本模组尚无已核实的生产配置/配方或代码周期来源；动态产出未排除',
                'D': f'默认有属性物品{evidence["有属性物品数"]}件、生物属性对象{len(entities)}个；当前无可导出的本层数值，事件属性和动态攻击未排除',
                'E': f'运行时食物{evidence["食物数"]}件；当前无可导出的本层数值，事件恢复/温度能力未排除',
                'F': '货币由liandong经济脚本及追加战利品统一归属；本命名空间无独立已核实币源记录，额外代码币源未排除'}[layer]
            coverage[layer][ns] = {'状态': '已抽' if counts[ns] else '拿不到', '条数': counts[ns],
                '说明': ('已有明确对象数值；只表示存在记录，特殊机制完整性仍以缺口及对象核对为准' if counts[ns] else '本卡不穷举，后续层按需'),
                '核对依据': evidence}
    return {'schema': 2, '状态': '底座收口：已知缺口保留，后续层按需补数', '层': result,
            '命名空间': coverage, '对象核对': object_checks, '未解析': skipped,
            '缺口': {'A': '已抽阶段阈值与心火炉使用等级；推荐锁表不当硬门，已补典藏最低阶段、家权限等级/数量和角色条件属性；其他模组进度条件尚待核实',
                     'B': '默认配置原值已抽，已补 AE2 能源配置、Ars 魔力与符文消耗、柴油燃料覆写；已补AE2设备直接常量的待机耗能/储能及五种魔源链公式参数；动态耗能和完整产率未覆盖，未折算FE',
                     'C': '已补 Ars 魔法生产基础参数、运行时存在的 Mek 矿物加工投入产出与矿脉开采工作量；最终加工链倍率归后续算账，已补蜜蜂配方显式概率/数量和门的波次刷怪/奖励/时限；已补蜜蜂生产周期/产量升级/电力与女仆工作范围/繁殖数量上限配置；蜜蜂配方省略min/max/chance的默认值已从内嵌库核实；基因与升级实际组合速率、已补创世蜜蜂机器配置基础参数及容量矩阵；已补女仆各任务直接设置的行为检查倒计数及随机基础量；脑行为调度与实际开采速率不等同，未测',
                     'D': '运行时默认属性已导出；武器护甲覆盖仍待逐项核对，已补 Ars 符文与 Iron 全局配置；已补Iron单法术构造器直接参数和暮色旅行装备条件改造；已补暮色/Iron/灾变/幽暗领域实体直接伤害与点燃调用常量；已补原版直接特殊攻击、三类模组弹射物调用及基础伤害系数，动态公式尚未完整；23件特殊对象代码入口及直接数值关联已核，已补Artifacts逐饰品配置（含开关和完整条件）、角色等级/技能/心火/饰品袋条件加成；已补Relics逐能力属性初始区间、升级运算/系数和等级上限；动态结算与其他饰品仍未穷尽',
                     'E': '食物饱食与饱和已导出；已补体温主配置与 Ars 治疗符文；已补世界温度覆写和隔温材料/护甲；已补交付源 JSON 温度规则与热餐的体温/环境双效果；已补 jar 默认高度温区、体温惩罚阈值、实体热源与条件饰品/套装修饰；已补Artifacts吸血/恢复/负面效果时长和原版食物恢复分支参数；模组启用条件、运行时效果和其他恢复手段仍未测',
                     'F': '已抽淬炼收费与收藏奖励；已补全部经济配置中的订单、商店及行情；实体掉币关闭已核，结构箱币种/数量/选择权重与源箱表已补；已补技能升级铜币系数与消费端公式来源；全局修改器及其他模组额外货币来源尚未穷尽'},
            '口径': '明确对象字段；配置项ID非物品ID；基础值不是实际速率；未核单位禁止折算。'}


def main():
    report = extract()
    OUT.write_text(json.dumps(report, ensure_ascii=False, separators=(',', ':')) + '\n')
    for key, label in LAYERS.items():
        print(f'{key} {label}：{len(report["层"][key])} 条')
    for layer, coverage in report['命名空间'].items():
        print(layer + ' 命名空间三态：' + '；'.join(ns + '=' + r['状态'] for ns, r in coverage.items()))
    print('缺口：' + json.dumps(report['缺口'], ensure_ascii=False))


if __name__ == '__main__':
    main()
