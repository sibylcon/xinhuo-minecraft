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


def old_calibration(d, stage, attr, entities):
    path = ROOT / 'tools/reports/players/oldoldoldyinbi-1108/player.json'
    player = load(path)
    inventory = player['Inventory']
    equipment = [i for i in inventory if i['Slot'] in (0, 1, 100, 101, 102, 103)]
    rows = []
    for i in equipment:
        rows.append({'槽': i['Slot'], '物品': i['id'], '来源阶': stage(i['id']),
                     '附魔': i.get('components', {}).get('minecraft:enchantments', {}).get('levels', {})})
    saved = {a['id']: a for a in player['attributes']}
    def value(name, gear=0):
        a = saved['minecraft:generic.' + name]
        return apply_attribute(a['base'], a.get('modifiers', []) +
                               [{'amount': gear, 'operation': 'add_value'}])
    armor = [i for i in equipment if i['Slot'] >= 100]
    armor_value = value('armor', sum(attr(i['id'], 'armor') for i in armor))
    tough = value('armor_toughness', sum(attr(i['id'], 'armor_toughness') for i in armor))
    epf = min(20, sum(i.get('components', {}).get('minecraft:enchantments', {}).get('levels', {}).get('minecraft:protection', 0) for i in armor))
    crit = saved.get('apothic_attributes:crit_chance', {'base': .05})
    crit_chance = apply_attribute(crit['base'], crit.get('modifiers', []))
    crit = saved.get('apothic_attributes:crit_damage', {'base': 1.5})
    crit_damage = apply_attribute(crit['base'], crit.get('modifiers', []))
    weapon = next(i for i in equipment if i['Slot'] == 0)
    sharp = weapon['components']['minecraft:enchantments']['levels'].get('minecraft:sharpness', 0)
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
                taken = reduced(incoming, player['护甲'], player['韧性']) * (1 - .04 * player['保护EPF']) if incoming else None
                modes.append({'模式': '同单击破桶敏感性' if bypass else 'old普通剑',
                              '秒数': tick / 20 if left <= 0 else None, '击数': hits,
                              '受基础近战': taken, '挨几下死': math.ceil(player['生命'] / taken) if taken else None})
            result.append({'实体': ident, '当前配置生命推算': hp, '伤害桶配置': cap, '结果': modes,
                           '波次原文': wave,
                           '边界': '静态满命中、无阶段无敌/回血/技能；破桶仅同单击对照，不表示11-08存档持有绞肉机。'})
    return {'门出处': str(path.relative_to(ROOT)), '三首领': result,
            '波次加强': '当前三波无 modifiers；新增加强时本校准须拒绝出数并扩展解析。'}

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
    protections = []
    for kind, rows in item.get('Insulation', {}).items():
        if kind not in ['Insulation Ingredients', 'Insulating Armor', 'Insulating Curios']: continue
        for row in rows:
            ids = d.expand([row[0]])
            reachable = sorted((stage(i), i) for i in ids if stage(i) < 99)
            protections.append({'类型': kind, '规则': row, '最早阶段': reachable[0][0] if reachable else None, '最早物品': reachable[0][1] if reachable else None,
                                '出处': 'test-server/config/coldsweat/item.toml + pack/config/coldsweat/item.toml 覆写'})
    cold = min((x for x in protections if x['最早阶段'] is not None and x['规则'][1] > 0), key=lambda x: x['最早阶段'])
    heat = min((x for x in protections if x['最早阶段'] is not None and (x['规则'][3:4] == ['adaptive'] or x['规则'][2] > 0)), key=lambda x: x['最早阶段'])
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
    entrances = [{'入口': name, '阶段': s, '抗寒': cold, '抗热': heat, '结论': '进入前可得隔温手段；隔温非免疫，极端气候续航未测'} for name, s in [('minecraft:the_nether', 2), ('twilightforest:twilight_forest', 1)]]
    for x in entrances:
        if max(x['抗寒']['最早阶段'], x['抗热']['最早阶段']) > x['阶段']: issue('体温入口:' + x['入口'], '隔温晚于入口')
    issue('体温强度', '皮革等隔温在入维度前可得，但隔温是速率/阈值机制而非永久免疫；这里只核准备路线，极端温度与战斗续航未测，不改成熟模组曲线。')
    spells = [r for r in numbers['层']['D'] if '法术' in r['字段'] or '符文' in r['字段']]
    issue('法术上界', '法术配置参数不含完整施法等级、耗魔、冷却及命中数，不能可靠排序最强可得法术；保存参数出处，不把空数据当0。近战表不证明法术无碾压，待发布复核。')
    calibration = old_calibration(d, stage, attr, entities)
    calibration['终极门推算'] = calibrated_fights(calibration, entities)
    issue('V2满配口径待定', 'liandong_level.json max_level=null；最高阶段从300级开始且不封顶。100/200/300/500仅敏感性点，不是毕业上限；理论极限还须计原版属性钳位与心火炉渐近值。V2未完成，不以体检通过代替卡片验收。')
    known = load(KNOWN) if KNOWN.exists() else {}
    unknown = [i for i in issues if not known.get(i['键'])]
    report = {'证据': '静；Codex 表格推算，非玩家反馈或实战', '口径': '原版护甲公式；基础主手攻击×攻速满命中；无词条/附魔组合，无受击无敌帧与攻击窗口。秒数是下界，不是通关时长。',
              '阶段求解': 'progression.solve 全渠道 + Sources.milestones，不另立阶段；与 full.json 同源', '阶段装备': stages, '首领': bosses, '代表敌对': enemies,
              '生存': {'食物保守证明': food_proof, '食物门槛': sol['benefits'], '食物': food_rows, '隔温': protections, '维度入口': entrances, '气候规则': climate, '本包覆写': overrides},
              '法术参数': spells, 'old校准': calibration, 'V2状态': '进行中；仅长期属性与old校准已实现，两档完整身板/全首领门矩阵/反证未完成',
              '火候长期属性': {lv: {'修饰': growth(lv, d.level['attributes']), '仅火候生命': min(1024, 20 + lv // 10), '仅火候攻击倍率': 1 + lv // 25 * .01, '出处': 'pack/kubejs/config/liandong_level.json /attributes；floor(level/every)，不含装备技能心火炉'} for lv in (100, 200, 300, 500)}, '问题': [{**i, '已知理由': known.get(i['键'])} for i in issues], '未记录问题': unknown}
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f'战力生存体检：首领 {len(bosses)}/{len(d.level["bosses"])}，代表敌对 {len(enemies)}，气候规则 {len(climate)}，入口 {len(entrances)}，食物 {len(foods)}；问题 {len(issues)}，未记录 {len(unknown)}')
    for i in unknown: print(i['键'], i['问题'])
    return bool(unknown)
if __name__ == '__main__':
    sys.exit(main())
