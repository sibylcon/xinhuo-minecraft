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
    known = load(KNOWN) if KNOWN.exists() else {}
    unknown = [i for i in issues if not known.get(i['键'])]
    report = {'证据': '静；Codex 表格推算，非玩家反馈或实战', '口径': '原版护甲公式；基础主手攻击×攻速满命中；无词条/附魔组合，无受击无敌帧与攻击窗口。秒数是下界，不是通关时长。',
              '阶段求解': 'progression.solve 全渠道 + Sources.milestones，不另立阶段；与 full.json 同源', '阶段装备': stages, '首领': bosses, '代表敌对': enemies,
              '生存': {'食物保守证明': food_proof, '食物门槛': sol['benefits'], '食物': food_rows, '隔温': protections, '维度入口': entrances, '气候规则': climate, '本包覆写': overrides},
              '法术参数': spells, '问题': [{**i, '已知理由': known.get(i['键'])} for i in issues], '未记录问题': unknown}
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f'战力生存体检：首领 {len(bosses)}/{len(d.level["bosses"])}，代表敌对 {len(enemies)}，气候规则 {len(climate)}，入口 {len(entrances)}，食物 {len(foods)}；问题 {len(issues)}，未记录 {len(unknown)}')
    for i in unknown: print(i['键'], i['问题'])
    return bool(unknown)
if __name__ == '__main__':
    sys.exit(main())
