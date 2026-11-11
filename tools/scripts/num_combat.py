#!/usr/bin/env python3
"""K26e：战力、生存静态边界体检。不会把基础属性估算当实战验收。"""
import json
import math
import re
import sys
from pathlib import Path
import progression as p
ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/numbers/combat.json'
KNOWN = Path(__file__).with_name('num_combat_known.json')

def load(path):
    return json.loads(path.read_text())

def enchantment_caps():
    text = (ROOT / 'pack/config/apotheosis/enchantments.cfg').read_text()
    blocks = re.findall(r'^"([^"\n]+)"\s*\{(.*?)^}', text, re.M | re.S)
    if not blocks:
        raise ValueError('附魔封顶配置未解析出条目')
    return {ident: int(re.search(r'I:"Forced Level Cap"=(-?\d+)', body)[1])
            for ident, body in blocks}


def effective_enchantments(levels, caps):
    return {ident: min(level, caps[ident]) if caps.get(ident, -1) >= 0 else level
            for ident, level in levels.items()}


def protection_multiplier(points):
    # Apothic Attributes 2.11.0 ALCombatRules；保护点数不截到20。
    return 1 - min(.025 * points, .85)


def reduced(hit, armor, tough):
    # 原版 CombatRules 的护甲公式；不包括模组穿甲、伤害类型及事件。
    return hit * (1 - min(20, max(armor / 5, armor - hit / (2 + tough / 4))) / 25)

def parse_toml(text):
    """本层只读带引号键、JSON兼容标量/数组；未知语法直接失败。"""
    result, section, pending = {}, None, ''
    for raw in text.splitlines():
        line = raw.strip()
        if not line or line.startswith('#'): continue
        if line.startswith('[') and not pending:
            section = line[1:-1].strip('"')
            result.setdefault(section, {})
            continue
        pending += line
        if '=' not in pending: raise ValueError(pending)
        key, value = pending.split('=', 1)
        try: parsed = json.loads(value)
        except json.JSONDecodeError:
            if value.strip().startswith('['): continue
            raise
        result[section][json.loads(key.strip()) if key.strip().startswith(chr(34)) else key.strip()] = parsed
        pending = ''
    if pending: raise ValueError(pending)
    return result

def config(name):
    base = parse_toml((ROOT / 'test-server/config/coldsweat' / name).read_text())
    override = ROOT / 'pack/config/coldsweat' / name
    if override.exists():
        for section, values in parse_toml(override.read_text()).items():
            base.setdefault(section, {}).update(values)
    return base

def growth(level, attributes):
    return [{'属性': a['attr'], '运算': a['op'], '值': (level // a['every']) * a['amount']}
            for a in attributes]


def apply_attribute(base, modifiers):
    # AttributeInstance: 加值 → 基础倍率相加 → 总倍率逐项相乘。
    value = base + sum(m['amount'] for m in modifiers if m['operation'] == 'add_value')
    value *= 1 + sum(m['amount'] for m in modifiers if m['operation'] == 'add_multiplied_base')
    for m in modifiers:
        if m['operation'] == 'add_multiplied_total': value *= 1 + m['amount']
    return value


def hearth_investment(budget, cfg):
    """单分支投入预算；禁止把各分支各自花同一份火种当可达组合。"""
    if type(budget) is not int or budget < 0:
        raise ValueError('火种预算须为非负整数')
    cap = cfg['cost_cap']
    if type(cap) is not int or cap <= 0 or cfg['half_levels'] <= 0:
        raise ValueError('心火炉费用封顶与半衰级数须为正')
    n, spent = 0, 0
    while (n + 2) ** 2 < cap and spent + (n + 2) ** 2 <= budget:
        spent += (n + 2) ** 2
        n += 1
    # 进入恒定费用段后一次算完，避免大预算导致循环无上限。
    if (n + 2) ** 2 >= cap:
        extra = (budget - spent) // cap
        n += extra
        spent += extra * cap
    return n, spent


def stage_growth(d, stage, options):
    cfg = load(ROOT / 'pack/kubejs/config/liandong_hearth.json')
    last_level = options['末阶参考等级']
    if type(last_level) is not int or last_level < d.level['stages'][-1]:
        raise ValueError('末阶参考等级低于末阶入口')
    result = []
    for s, entry in enumerate(d.level['stages']):
        upper = d.level['stages'][s + 1] - 1 if s + 1 < len(d.level['stages']) else last_level
        for mode, lv in (('普通', entry), ('满配', upper)):
            modifiers = growth(lv, d.level['attributes'])
            def value(ident, base):
                return apply_attribute(base, [{'operation': m['运算'], 'amount': m['值']}
                                               for m in modifiers if m['属性'] == ident])
            enabled = lv >= cfg['min_level'] and stage('kubejs:hearth') <= s
            if options['满配心火炉'] != '渐近上限':
                raise ValueError('未知满配心火炉口径')
            use_cap = enabled and mode == '满配'
            hearth = {'已开炉': enabled, '分支': {}, '口径': '渐近上限、节点全开' if use_cap else '投入0',
                      '实际投入合计': None if use_cap else 0}
            for key, branch in cfg['branches'].items():
                hearth['分支'][key] = {'主属性': branch['attr'], '运算': branch['op'],
                    '效果': branch['cap'] if use_cap else 0,
                    '节点': branch['nodes'] if use_cap else []}
            extra = [{'operation': b['运算'], 'amount': b['效果'], 'attribute': b['主属性']}
                     for b in hearth['分支'].values()]
            extra += [{'operation': n['op'], 'amount': n['amount'], 'attribute': n['attr']}
                      for b in hearth['分支'].values() for n in b['节点']]
            def combined(ident, base):
                return apply_attribute(base,
                    [{'operation': m['运算'], 'amount': m['值']} for m in modifiers if m['属性'] == ident]
                    + [m for m in extra if m['attribute'] == ident])
            result.append({'阶段': s, '档': mode, '参考等级': lv, '等级修饰': modifiers,
                '仅火候生命': min(1024, value('minecraft:generic.max_health', 20)),
                '仅火候攻击倍率': value('minecraft:generic.attack_damage', 1), '心火炉': hearth,
                '火候与心火炉生命': min(1024, combined('minecraft:generic.max_health', 20)),
                '火候与心火炉攻击倍率': combined('minecraft:generic.attack_damage', 1),
                '心火炉单列差值': {'攻击基础倍率增量': .2 if use_cap else 0,
                    '生命基础倍率增量': .15 if use_cap else 0, '节点生命加值': 4 if use_cap else 0},
                '出处': ['pack/kubejs/config/liandong_level.json /stages /attributes',
                         'pack/kubejs/config/liandong_hearth.json',
                         'pack/kubejs/server_scripts/31_hearth.js /cost /effect'],
                '边界': '普通以阶段入口等级作参考，心火炉投入0；满配按总监决定用上限，含全部节点；此表仅属性层。'})
    return {'两档等级参考': result,
            '心火炉理论参考': {k: {'属性': b['attr'], '运算': b['op'], '渐近上限': b['cap']}
                            for k, b in cfg['branches'].items()},
            '心火炉来源阶': stage('kubejs:hearth'), '火种来源阶': stage('kubejs:tinder'),
            '口径': '总监11-11 00:13决定：普通投入0，满配从实际开炉阶起用渐近上限及全部节点；不是有限投入实测。'}


def old_calibration(d, stage, attr, entities):
    path = ROOT / 'tools/reports/players/oldoldoldyinbi-1108/player.json'
    player = load(path)
    inventory = player['Inventory']
    caps = enchantment_caps()
    equipment = [i for i in inventory if i['Slot'] in (0, 1, 100, 101, 102, 103)]
    rows = []
    for i in equipment:
        rows.append({'槽': i['Slot'], '物品': i['id'], '来源阶': stage(i['id']),
                     '书面附魔': i.get('components', {}).get('minecraft:enchantments', {}).get('levels', {}),
                     '附魔': effective_enchantments(i.get('components', {}).get('minecraft:enchantments', {}).get('levels', {}), caps)})
    saved = {a['id']: a for a in player['attributes']}
    def value(name, gear=0):
        a = saved['minecraft:generic.' + name]
        return apply_attribute(a['base'], a.get('modifiers', []) +
                               [{'amount': gear, 'operation': 'add_value'}])
    armor = [i for i in equipment if i['Slot'] >= 100]
    armor_value = value('armor', sum(attr(i['id'], 'armor') for i in armor))
    tough = value('armor_toughness', sum(attr(i['id'], 'armor_toughness') for i in armor))
    epf = sum(effective_enchantments(i.get('components', {}).get('minecraft:enchantments', {}).get('levels', {}), caps).get('minecraft:protection', 0) for i in armor)
    crit = saved.get('apothic_attributes:crit_chance', {'base': .05})
    crit_chance = apply_attribute(crit['base'], crit.get('modifiers', []))
    crit = saved.get('apothic_attributes:crit_damage', {'base': 1.5})
    crit_damage = apply_attribute(crit['base'], crit.get('modifiers', []))
    weapon = next(i for i in equipment if i['Slot'] == 0)
    sharp = effective_enchantments(weapon['components']['minecraft:enchantments']['levels'], caps).get('minecraft:sharpness', 0)
    hit = value('attack_damage', attr(weapon['id'], 'attack_damage', 'MAINHAND')) + (.5 * sharp + .5 if sharp else 0)
    return {'出处': str(path.relative_to(ROOT)), '逐件穿戴与附魔': rows,
            '攻击属性': value('attack_damage', attr(weapon['id'], 'attack_damage', 'MAINHAND')),
            '暴击率': crit_chance, '暴击倍率': crit_damage,
            '附魔后单击': hit, '攻速': value('attack_speed', attr(weapon['id'], 'attack_speed', 'MAINHAND')),
            '护甲': armor_value, '韧性': tough, '生命': value('max_health'), '保护EPF': epf,
            '保存属性': player['attributes'],
            '说明': '按当前物品属性重算，保留历史玩家属性；非历史版本战斗还原。自动暴击未合并期望后再过桶，避免非线性封顶误算；当前秒数为无暴击分支。装备槽0剑作为攻击工具；槽1帕克斯单列；读取真实保存的技能/火候修饰，不拿当前模板覆盖历史存档。'}

def calibrated_fights(player, entities):
    try:
        import tomllib
    except ImportError:
        from pip._vendor import tomli as tomllib
    cfg = tomllib.loads((ROOT / 'pack/config/cataclysm-common.toml').read_text())
    result = []
    path = ROOT / 'pack/kubejs/data/liandong/gateways/epoch_1.json'
    gate = load(path)
    if gate.get('modifiers') or any(w.get('modifiers') or any(e.get('modifiers') for e in w['entities']) for w in gate['waves']):
        raise ValueError('终极门出现未建模波次加强，须扩展解析，禁止沿用无加强数值')
    for wave in gate['waves']:
        for spawn in wave['entities']:
            ident = spawn['entity']
            attrs = entities[ident][1]['attributes']
            hp = attrs['minecraft:generic.max_health']
            settings = cfg.get('mobs', {}).get(ident.split(':')[1], {})
            # 导出是旧快照；有已核 jar 基值时从基值套当前配置，禁止沿用旧倍率。
            base = next((m for m in load(ROOT / 'tools/balance/mobs.json')['boss'] if m['id'] == ident), None)
            combat = settings.get('combat_config', {})
            if base:
                hp = min(1024, base['hp'] * combat.get('health_multiplier', 1))
            elif combat.get('health_multiplier', 1) != 1:
                raise ValueError('缺少已核基础生命，不能推导当前倍率：' + ident)
            cap = settings.get('cap_config', {})
            armor = attrs.get('minecraft:generic.armor', 0)
            toughness = attrs.get('minecraft:generic.armor_toughness', 0)
            incoming = (base['atk'] if base else attrs.get('minecraft:generic.attack_damage'))
            if incoming is not None: incoming *= combat.get('attack_multiplier', 1)
            modes = []
            for bypass in (False, True):
                bucket, left, tick, next_hit, hits = 0., hp, 0, 0., 0
                while left > 0 and tick <= 72000:
                    if tick >= next_hit:
                        amount = min(player['附魔后单击'], cap.get('damage_cap', math.inf))
                        if not bypass and 'damage_cap' in cap:
                            if bucket + amount > cap['damage_cap']:
                                amount = max(0.1, cap['damage_cap'] - bucket)
                                bucket = cap['damage_cap']
                            else:
                                bucket += amount
                        left -= reduced(amount, armor, toughness)
                        hits += 1
                        next_hit += 20 / player['攻速']
                    if left <= 0: break
                    bucket = max(0, bucket - cap.get('dps_cap', 0) / 20)
                    tick += 1
                taken = reduced(incoming, player['护甲'], player['韧性']) * protection_multiplier(player['保护EPF']) if incoming else None
                modes.append({'模式': '同单击破桶敏感性' if bypass else 'old普通剑',
                              '秒数': tick / 20 if left <= 0 else None, '击数': hits,
                              '受基础近战': taken, '挨几下死': math.ceil(player['生命'] / taken) if taken else None})
            result.append({'实体': ident, '当前配置生命推算': hp, '伤害桶配置': cap, '结果': modes,
                           '波次原文': wave,
                           '边界': '静态满命中、无阶段无敌/回血/技能；破桶仅同单击对照，不表示11-08存档持有绞肉机。'})
    return {'门出处': str(path.relative_to(ROOT)), '三首领': result,
            '波次加强': '当前三波无 modifiers；新增加强时本校准须拒绝出数并扩展解析。'}

def endless_wave(gate, number):
    """Gateways 5.1.0：可见波号=currentWave+1；先补实体再给全体追加修饰。"""
    from copy import deepcopy
    if number < 1: raise ValueError('波号必须从1开始')
    wave = deepcopy(gate['base_wave'])
    wave['波号'] = number
    applications = []
    for spec in gate.get('modifiers', []):
        mode = spec['application_mode']
        kind = mode['type']
        if kind == 'gateways:after_every_n_waves':
            count = min(number // mode['waves'], mode.get('max', 2147483647))
        elif kind == 'gateways:only_on_wave':
            count = int(number == mode['wave'])
        else:
            raise ValueError('无尽门应用方式未建模：' + kind)
        for _ in range(count):
            wave['entities'].extend(deepcopy(spec.get('entities', [])))
            wave.setdefault('modifiers', []).extend(deepcopy(spec.get('modifiers', [])))
            wave['max_wave_time'] += spec.get('max_wave_time', 0)
            wave['setup_time'] = max(0, wave['setup_time'] + spec.get('setup_time', 0))
        applications.append({'应用方式': mode, '次数': count})
    wave['加强应用'] = applications
    return wave

def reference_matrix(d, stage, attr, entities, stages, reference):
    """属性、技能、淬炼的可复算分支；缺少随机装备组合时不冒称满配。"""
    import balance
    model = balance.Model()
    skills = load(ROOT / 'pack/kubejs/config/liandong_skills.json')
    players = []
    for row in reference['两档等级参考']:
        s, mode = row['阶段'], row['档']
        gear = stages[s]
        mods = [{'attribute': m['属性'], 'amount': m['值'], 'operation': m['运算']}
                for m in row['等级修饰']]
        sources = [{'层': '火候', '来源阶': s, '参考等级': row['参考等级'],
                    '出处': 'pack/kubejs/config/liandong_level.json /attributes'}]
        for b in row['心火炉']['分支'].values():
            mods.append({'attribute': b['主属性'], 'amount': b['效果'], 'operation': b['运算']})
            mods.extend({'attribute': n['attr'], 'amount': n['amount'], 'operation': n['op']}
                        for n in b['节点'])
        sources.append({'层': '心火炉', '来源阶': reference['心火炉来源阶'],
                        '口径': row['心火炉']['口径'], '出处': 'pack/kubejs/config/liandong_hearth.json'})
        for cat, cfg in skills['cats'].items():
            path = ROOT / f'pack/kubejs/data/liandong/puffish_skills/categories/{cat}/experience.json'
            limit = load(path)['level_limit']
            lv = limit if mode == '满配' else 0
            for key, count in [('per_level', lv), ('per_five', lv // 5)]:
                mods.extend({'attribute': m['attr'], 'amount': count * m['amount'], 'operation': m['op']}
                            for m in cfg[key])
            sources.append({'层': '技能:' + cat, '来源阶': 0, '等级': lv,
                '口径': '可重复练习的技能上限分支；不是当阶玩家等级实测' if lv else '零投入参考，未推断普通玩家分布',
                '出处': ['pack/kubejs/config/liandong_skills.json /cats/' + cat, str(path.relative_to(ROOT))]})
        def value(name, base):
            return apply_attribute(base, [m for m in mods if m['attribute'] == 'minecraft:generic.' + name])
        quench = 0
        for n, step in enumerate(model.quench['steps'], 1):
            if stage(step['material']) > s: break
            if mode == '满配': quench = n
        factor = 1
        if quench:
            for effect in model.weapon_enchant['effects']['minecraft:damage']:
                effect = effect['effect']
                if effect['type'] != 'minecraft:multiply':
                    raise ValueError('矩阵未建模淬炼运算：' + effect['type'])
                factor *= balance.level_value(effect['factor'], quench)
        armor_add = 0
        if quench:
            for effect in model.armor_enchant['effects']['minecraft:attributes']:
                if effect['attribute'] != 'minecraft:generic.armor' or effect['operation'] != 'add_value':
                    raise ValueError('矩阵未建模护甲淬炼运算')
                armor_add += len(gear['护甲']) * balance.level_value(effect['amount'], quench)
        sources.append({'层': '淬炼', '等级': quench,
            '材料逐级来源阶': [{'等级': n, '物品': step['material'], '来源阶': stage(step['material'])}
                for n, step in enumerate(model.quench['steps'], 1)],
            '出处': ['pack/kubejs/config/liandong_quench.json',
                     'pack/kubejs/data/liandong/enchantment/quench_weapon.json',
                     'pack/kubejs/data/liandong/enchantment/quench_armor.json']})
        flights = [i for i in d.items if re.search(d.anchors['flight']['ids'], i) and stage(i) <= s]
        flights += [i for i, aa in d.attrs.items() if stage(i) <= s and any(
            a['attribute'] == 'apothic_attributes:elytra_flight' and a['amount'] > 0 for a in aa)]
        players.append({'阶段': s, '档': mode, '参考等级': row['参考等级'],
            '武器': gear['武器'], '护甲装备': gear['护甲'],
            '附魔后单击': value('attack_damage', gear['武器']['单击']) * factor,
            '攻速': gear['武器']['攻速'], '生命': min(1024, value('max_health', 20)),
            '护甲': min(30, value('armor', gear['总护甲'] + armor_add)),
            '韧性': min(20, value('armor_toughness', gear['总韧性'])), '保护EPF': 0,
            '能飞': bool(flights), '飞行来源': [{'物品': i, '来源阶': stage(i)} for i in sorted(set(flights))],
            '倍率来源': sources, '属性修饰': mods,
            '边界': '两档为已建模层参考：两档装备均取可达基础最优；普通尚无容易取得证明；满配未含附魔/词缀/宝石/饰品，不能当上限。技能满级不等于玩家实际已练满。'})
    mobs = {m['id']: m for m in model.mobs['boss']}
    from functools import lru_cache
    def fight(player, ident):
        return cached_fight(player['阶段'], player['档'], ident)
    @lru_cache(maxsize=None)
    def cached_fight(s, mode, ident):
        player = next(pl for pl in players if pl['阶段'] == s and pl['档'] == mode)
        return calculate_fight(player, ident)
    def calculate_fight(player, ident, modifiers=()):
        unsupported = [m for m in modifiers if m.get("type") != "gateways:attribute"]
        if unsupported:
            return {"实体": ident, "状态": "未测：随机装备/词缀加强未建模", "未建模加强": unsupported, "全部加强": modifiers}
        if ident not in entities:
            return {'实体': ident, '状态': '未测：属性导出缺失'}
        attrs = entities[ident][1]['attributes']
        base = mobs.get(ident)
        hp, attack = attrs['minecraft:generic.max_health'], attrs.get('minecraft:generic.attack_damage')
        settings = model.configs.get(ident.split(':')[0], {}).get('mobs', {}).get(ident.split(':')[1], {})
        combat, caps = settings.get('combat_config', {}), settings.get('cap_config', {})
        if base:
            hp = min(1024, base['hp'] * combat.get('health_multiplier', 1))
            attack = base['atk'] * combat.get('attack_multiplier', 1)
        elif combat.get('health_multiplier', 1) != 1 or combat.get('attack_multiplier', 1) != 1:
            raise ValueError('配置倍率没有基础属性证据：' + ident)
        def strengthened(name, base):
            selected = [dict(operation=m['operation'], amount=m['value']) for m in modifiers
                        if m['attribute'] == 'minecraft:generic.' + name]
            # Gateways AttributeModifier.apply 对不存在的属性直接返回。
            return apply_attribute(base, selected) if base is not None else None
        hp = min(1024, strengthened('max_health', hp))
        attack = strengthened('attack_damage', attack)
        armor = min(30, strengthened('armor', attrs.get('minecraft:generic.armor', 0)))
        tough = min(20, strengthened('armor_toughness', attrs.get('minecraft:generic.armor_toughness', 0)))
        unknown_attrs = [m for m in modifiers if m['attribute'] not in {
            'minecraft:generic.' + a for a in ('max_health', 'attack_damage', 'armor', 'armor_toughness', 'movement_speed')}]
        if unknown_attrs: raise ValueError('门加强属性未建模：' + str(unknown_attrs))
        cap, leak = caps.get('damage_cap'), caps.get('dps_cap')
        if (cap is None) != (leak is None): raise ValueError('伤害桶配置不成对：' + ident)
        bucket, left, tick, next_hit, hits = 0., hp, 0, 0., 0
        while left > 0 and tick <= 72000:
            if tick >= next_hit:
                amount = player['附魔后单击']
                if cap is not None:
                    amount = min(amount, cap)
                    if bucket + amount > cap:
                        amount = max(.1, cap - bucket)
                        bucket = cap
                    else: bucket += amount
                left -= reduced(amount, armor, tough)
                hits += 1
                next_hit += 20 / player['攻速']
            if left <= 0: break
            bucket = max(0, bucket - (leak or 0) / 20)
            tick += 1
        taken = reduced(attack, player['护甲'], player['韧性']) * protection_multiplier(player['保护EPF']) if attack else None
        return {'实体': ident, '生命': hp, '秒数': tick / 20 if left <= 0 else None,
            '击数': hits, '受基础近战': taken, '挨几下死': math.ceil(player['生命'] / taken) if taken else None,
            '伤害桶': caps, '门加强': modifiers, '门加强依据': 'GatewaysToEternity 5.1.0 WaveModifier.AttributeModifier.apply：独立永久修饰，缺失属性跳过', '实体属性出处': 'tools/reports/costaudit/x4dump.json /entity_attributes',
            '基础属性复核': base, '配置出处': 'pack/config/' + ident.split(':')[0] + '-common.toml', '世界等级': 'haven属性基线，其他世界等级未合并',
            '结论': '超过一小时' if left > 0 else '两击内' if hits <= 2 else '静态参考',
            '边界': '满命中无暴击；无阶段无敌/回血/技能；技能附加暴击尚未结算，不能推导实际通关。'}
    boss_rows = [{'阶段': pl['阶段'], '档': pl['档'], '首领阶段': b['stage'], **fight(pl, b['id'])}
                 for pl in players for b in d.level['bosses']]
    gates = []
    for path in sorted((ROOT / 'pack/kubejs/data').glob('*/gateways/*.json')):
        gate = load(path)
        endless = gate.get('type') == 'gateways:endless'
        if not endless and gate.get('modifiers'):
            gates.append({'门': path.stem, '出处': str(path.relative_to(ROOT)),
                '状态': '未测：无尽波次/门级加强未建模，拒绝输出无加强秒数', '源配置': gate})
            continue
        if not endless and 'waves' not in gate: raise ValueError('未知门结构：' + str(path))
        selected_waves = [endless_wave(gate, n) for n in (1, 2, 3, 10, 20, 30, 40, 45, 50)] if endless else gate['waves']
        for pl in players:
            waves = []
            for n, wave in enumerate(selected_waves, 1):
                rows = []
                for e in wave['entities']:
                    modifiers = e.get('modifiers', []) + wave.get('modifiers', [])
                    result = calculate_fight(pl, e['entity'], modifiers) if modifiers else fight(pl, e['entity'])
                    rows.append(dict(result, 数量=e.get('count', 1), 生成参数=e))
                waves.append({'波': wave.get('波号', n), '实体': rows, '加强应用': wave.get('加强应用', []),
                    '波限时tick': wave['max_wave_time'], '准备tick': wave['setup_time']})
            gates.append({'门': path.stem, '出处': str(path.relative_to(ROOT)), '阶段': pl['阶段'], '档': pl['档'],
                          '波次': waves, '无尽门': endless, '取样口径': '第1/2/3/10/20/30/40/45/50波，非无尽门总通关时长' if endless else '全部波次', '边界': '逐实体静态输出，不把并行刷怪、波间等待与技能耗时相加伪造通关时长'})
    counter = {'阶0普通对阶5': [r for r in boss_rows if r['阶段'] == 0 and r['档'] == '普通' and r['首领阶段'] == 5],
               '阶6满配对娜迦': [r for r in boss_rows if r['阶段'] == 6 and r['档'] == '满配' and r['实体'] == 'twilightforest:naga'],
               '验收状态': '未通过：身板组合尚未齐全，仅保留当前工具实际输出，不为通过反证调整源数值'}
    return {'反证参考': counter, '身板参考': players, '全首领矩阵': boss_rows, '全门逐波矩阵': gates,
            '未建模层': ['神化附魔与附魔工业印书/超额', '词缀组合、宝石插槽与兼容性',
                '遗物饰品槽位冲突及动态效果', '铁魔法施法等级/耗魔/冷却/命中', '神化世界等级增强',
                '普通装备容易取得的证据', '暴击逐次分支'],
            '状态': '部分层参考，未完成V2；不得据此定满配无威胁清单'}

def main():
    d = p.Data()
    src = p.Sources(d)
    src.milestones(p.solve(d, src))
    full = p.solve(d, src)
    dump = load(p.DUMP)
    numbers = load(ROOT / 'tools/reports/costaudit/numbers.json')
    issues = []
    def issue(key, detail):
        issues.append({'键': key, '问题': detail})
    def stage(i):
        return full.get(i, (99,))[0]
    def attr(i, name, slot=None):
        return sum(a['amount'] for a in d.attrs.get(i, []) if a['attribute'] == 'minecraft:generic.' + name
                   and a.get('operation') == 'ADD_VALUE' and (slot is None or a.get('slot') == slot))
    weapons = []
    for i in sorted(d.items):
        if i != 'create:cardboard_sword' and any(a['attribute'] == 'minecraft:generic.attack_damage' and a.get('slot') == 'MAINHAND' for a in d.attrs.get(i, [])) and stage(i) < 99:
            hit = 1 + attr(i, 'attack_damage', 'MAINHAND')
            speed = max(.1, 4 + attr(i, 'attack_speed', 'MAINHAND'))
            weapons.append({'物品': i, '阶段': stage(i), '单击': hit, '攻速': speed, 'DPS': hit * speed,
                            '来源': p.route(full, i), '属性出处': 'x4dump.json /items；progression.Data.apply_overrides 覆写'})
    def best_weapon(s):
        return max((w for w in weapons if w['阶段'] <= s), key=lambda w: (w['DPS'], w['物品']))
    stages = {}
    for s in range(len(d.level['stage_names'])):
        armor = []
        for slot in ['HEAD', 'CHEST', 'LEGS', 'FEET']:
            candidates = [i for i in d.attrs if stage(i) <= s and attr(i, 'armor', slot) > 0]
            if not candidates:
                issue(f'护甲:{s}:{slot}', '该槽无可达护甲');continue
            i = max(candidates, key=lambda i: (attr(i, 'armor', slot) + attr(i, 'armor_toughness', slot), i))
            armor.append({'槽': slot, '物品': i, '阶段': stage(i), '护甲': attr(i, 'armor', slot),
                          '韧性': attr(i, 'armor_toughness', slot), '来源': p.route(full, i)})
        stages[s] = {'武器': best_weapon(s), '护甲': armor, '总护甲': sum(x['护甲'] for x in armor), '总韧性': sum(x['韧性'] for x in armor)}
    entities = {e['id']: (idx, e) for idx, e in enumerate(dump['entity_attributes'])}
    def entity_row(id, s, boss=False):
        if id not in entities:
            issue('实体缺失:' + id, '导出表缺少实体属性');return {'实体': id, '阶段': s}
        idx, e = entities[id]
        a = e['attributes']; get = lambda k: a.get('minecraft:generic.' + k)
        hp, attack = get('max_health'), get('attack_damage')
        w = stages[s]['武器']; ah = get('armor') or 0; t = get('armor_toughness') or 0
        damage = reduced(w['单击'], ah, t)
        seconds = hp / (damage * w['攻速']) if hp and damage else None
        calls = [r for r in numbers['层']['D'] if '直接伤害调用参数' in r['字段'] and id.split(':')[1].replace('_', '') in r.get('出处', {}).get('资源', '').lower().replace('_', '')]
        r = {'实体': id, '阶段': s, '血量': hp, '基础攻击': attack, '护甲': ah, '韧性': t,
             '出处': f'tools/reports/costaudit/x4dump.json /entity_attributes/{idx}/attributes',
             '武器': w, '满命中秒数下界': seconds, '击数下界': math.ceil(hp / damage) if hp and damage else None,
             '受单次基础近战伤害': reduced(attack, stages[s]['总护甲'], stages[s]['总韧性']) if attack else None,
             '直接伤害候选原值': calls}
        if boss:
            r['机制边界'] = '满命中仅纸面下界；免疫、阶段、伤害上限、回血与特殊攻击未计入，不能据此宣称实际秒杀或磨血。'
            if not attack:
                r['直接调用伤害上界候选'] = max((c['值'] for c in calls), default=None)
                issue('攻击:' + id, '无有效近战攻击属性；直接调用候选保留出处，不能当最大技能伤害。')
            if seconds is not None and (r['击数下界'] <= 2 or seconds > 300):
                issue('耗时:' + id, f'基础属性估算触发两击或五分钟边界：{seconds:.2f}秒；需结合机制解释。')
            low = best_weapon(max(0, s - d.anchors['rules']['power_gap']))
            low_dps = reduced(low['单击'], ah, t) * low['攻速']
            r['低阶武器'] = low
            r['低阶满命中秒数下界'] = hp / low_dps if hp else None
            r['低阶战力预算'] = d.anchors['power']['weapon_dps_ratio']
            # 两击是秒杀，碾压另按现有 power 预算＋power_gap 判候选。
            low_design = max((st for st, why in p.design(d, low['物品'], full)), default=0)
            r['低阶碾压候选'] = low_design - low['阶段'] >= d.anchors['rules']['power_gap']
            if r['低阶碾压候选']: issue('低阶碾压:' + id, '低阶武器超过现有 power 预算，见来源与阶段。')
        return r
    bosses = [entity_row(b['id'], b['stage'], True) for b in d.level['bosses']]
    enemies = []
    for s in stages:
        candidates = [id for id, (_, e) in entities.items() if e.get('category') == 'MONSTER' and id not in {b['id'] for b in d.level['bosses']} and src.entity_stage(id, {})[0] == s]
        for id in sorted(candidates, key=lambda id: entities[id][1]['attributes'].get('minecraft:generic.max_health', 0), reverse=True)[:3]:
            enemies.append(entity_row(id, s))
        if not candidates:
            previous = [r for r in enemies if r['阶段'] < s]
            if previous: enemies.append({**previous[-1], '阶段': s, '代表说明': '本阶无独立刷新代表，沿用前阶最高阶段代表'})
    foods = {i['id']: i for i in dump['items'] if i.get('f', 0) > 0}
    sol = load(ROOT / 'pack/config/solonion.json')
    entries = set(sol['foodItems']['entries'])
    foods = {i: v for i, v in foods.items() if (i in entries) == sol['foodItems']['isWhitelist']}
    food_proof = ['bread', 'apple', 'carrot', 'potato', 'baked_potato', 'beetroot', 'melon_slice', 'sweet_berries', 'cooked_beef', 'cooked_porkchop', 'cooked_chicken', 'cooked_mutton']
    food_proof = [{'物品': 'minecraft:' + i, '阶段': stage('minecraft:' + i), '路线': p.route(full, 'minecraft:' + i)} for i in food_proof]
    if any(x['阶段'] > 0 or x['物品'] not in foods for x in food_proof): issue('食物保守证明', '原版12种食物证明有不可得项')
    food_rows = []
    for s in stages:
        available = sorted(i for i in foods if stage(i) <= s)
        missing = [b['threshold'] for b in sol['benefits'] if len(available) < b['threshold']]
        food_rows.append({'阶段': s, '不同食物数上界': len(available), '食物': available, '未达门槛': missing})
        if missing: issue(f'食物:{s}', str(missing))
    issue('食物口径', '按全渠道最早阶计种类，是可得数量上界；不等于玩家已经吃过，粗来源及食物黑名单标签需人工抽查。')
    world, item = config('world.toml'), config('item.toml')
    insulation_source = 'test-server/config/coldsweat/item.toml + pack/config/coldsweat/item.toml 覆写'
    fallback_source = None
    if 'Insulating Armor' not in item.get('Insulation', {}):
        fallback = load(KNOWN)['_冷汗皮革默认']
        import hashlib
        jar = ROOT / fallback['jar']
        if jar.exists() and hashlib.sha256(jar.read_bytes()).hexdigest() == fallback['sha256']:
            item.setdefault('Insulation', {})['Insulating Armor'] = fallback['规则']
            fallback_source = fallback['出处'] + '；仅皮革可达性下界，非完整默认列表'
        else:
            issue('隔温默认未知', '缺Insulation且冷汗jar与已核默认不匹配；抗寒抗热未知，不编造数值。')
    protections = []
    for kind, rows in item.get('Insulation', {}).items():
        if kind not in ['Insulation Ingredients', 'Insulating Armor', 'Insulating Curios']: continue
        for row in rows:
            ids = d.expand([row[0]])
            reachable = sorted((stage(i), i) for i in ids if stage(i) < 99)
            protections.append({'类型': kind, '规则': row, '最早阶段': reachable[0][0] if reachable else None, '最早物品': reachable[0][1] if reachable else None,
                                '出处': fallback_source if kind == 'Insulating Armor' and fallback_source else insulation_source})
    cold = min((x for x in protections if x['最早阶段'] is not None and x['规则'][1] > 0), key=lambda x: x['最早阶段'], default=None)
    heat = min((x for x in protections if x['最早阶段'] is not None and (x['规则'][3:4] == ['adaptive'] or x['规则'][2] > 0)), key=lambda x: x['最早阶段'], default=None)
    if cold is None or heat is None:
        issue('隔温默认未知', '隔温规则无可达抗寒或抗热项；对应准备未知，不推断入口安全。')
    climate = []
    for section in ['Dimensions', 'Biomes']:
        for key, rows in world.get(section, {}).items():
            if isinstance(rows, list):
                for row in rows: climate.append({'类别': section, '键': key, '规则': row, '出处': 'test-server/config/coldsweat/world.toml（pack覆写优先）'})
    for row in climate:
        ident = row['规则'][0]
        dim = d.biome_dim(ident) if row['类别'] == 'Biomes' else ('nether' if 'nether' in ident else 'end' if 'the_end' in ident else 'twilight' if 'twilight' in ident else 'overworld')
        row['进入阶段'] = d.anchors['dimensions'].get(dim, 0)
        row['抗寒准备'] = cold
        row['抗热准备'] = heat
    overrides = []
    for path in sorted((ROOT / 'pack/config/coldsweat/data').rglob('*.json')):
        overrides.append({'出处': str(path.relative_to(ROOT)), '规则': load(path)})
    entrances = [{'入口': name, '阶段': s, '抗寒': cold, '抗热': heat, '结论': '进入前可得隔温手段；隔温非免疫，极端气候续航未测' if cold and heat else '未知：缺可达隔温规则'} for name, s in [('minecraft:the_nether', 2), ('twilightforest:twilight_forest', 1)]]
    for x in entrances:
        if cold and heat and max(x['抗寒']['最早阶段'], x['抗热']['最早阶段']) > x['阶段']: issue('体温入口:' + x['入口'], '隔温晚于入口')
    issue('体温强度', '皮革等隔温在入维度前可得，但隔温是速率/阈值机制而非永久免疫；这里只核准备路线，极端温度与战斗续航未测，不改成熟模组曲线。')
    spells = [r for r in numbers['层']['D'] if '法术' in r['字段'] or '符文' in r['字段']]
    issue('法术上界', '法术配置参数不含完整施法等级、耗魔、冷却及命中数，不能可靠排序最强可得法术；保存参数出处，不把空数据当0。近战表不证明法术无碾压，待发布复核。')
    calibration = old_calibration(d, stage, attr, entities)
    calibration['终极门推算'] = calibrated_fights(calibration, entities)
    known = load(KNOWN) if KNOWN.exists() else {}
    reference = stage_growth(d, stage, known['_V2配置'])
    matrix = reference_matrix(d, stage, attr, entities, stages, reference)
    issue('V2组合未齐', '技能/淬炼/火候/心火炉/飞行、全首领、有限门属性加强及深层门抽样已算；随机装备/词缀、附魔、宝石、遗物、法术与世界等级组合未齐，不能当完整两档身板。')
    unknown = [i for i in issues if not known.get(i['键'])]
    report = {'证据': '静；Codex 表格推算，非玩家反馈或实战', '口径': '原版护甲公式；基础主手攻击×攻速满命中；无词条/附魔组合，无受击无敌帧与攻击窗口。秒数是下界，不是通关时长。',
              '阶段求解': 'progression.solve 全渠道 + Sources.milestones，不另立阶段；与 full.json 同源', '阶段装备': stages, '首领': bosses, '代表敌对': enemies,
              '生存': {'食物保守证明': food_proof, '食物门槛': sol['benefits'], '食物': food_rows, '隔温': protections, '维度入口': entrances, '气候规则': climate, '本包覆写': overrides},
              '法术参数': spells, 'old校准': calibration, 'V2状态': '进行中：心火炉口径已接；来源组合、完整身板及反证待核，禁止按基础矩阵认定满配上限', 'V2等级与心火炉': reference, 'V2分层参考矩阵': matrix,
              '火候长期属性': {lv: {'修饰': growth(lv, d.level['attributes']), '仅火候生命': min(1024, 20 + lv // 10), '仅火候攻击倍率': 1 + lv // 25 * .01, '出处': 'pack/kubejs/config/liandong_level.json /attributes；floor(level/every)，不含装备技能心火炉'} for lv in (100, 200, 300, 500)}, '问题': [{**i, '已知理由': known.get(i['键'])} for i in issues], '未记录问题': unknown}
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f'战力生存体检：首领 {len(bosses)}/{len(d.level["bosses"])}，代表敌对 {len(enemies)}，气候规则 {len(climate)}，入口 {len(entrances)}，食物 {len(foods)}；问题 {len(issues)}，未记录 {len(unknown)}')
    for i in unknown: print(i['键'], i['问题'])
    return bool(unknown)
if __name__ == '__main__':
    sys.exit(main())
