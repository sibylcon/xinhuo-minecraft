#!/usr/bin/env python3
"""V1 数值总账：只读 pack/jar，输出静态期望值；偏差始终返回 1。"""
import argparse
from collections import Counter
import hashlib
import json
import math
from pathlib import Path
import sys
import zipfile

try:
    import tomllib
except ImportError:
    from pip._vendor import tomli as tomllib

ROOT = Path(__file__).resolve().parents[2]
TIERS = ('haven', 'frontier', 'ascent', 'summit', 'pinnacle')
CARD = 'docs/任务/V1-数值总账.md'


def read(path):
    return json.loads(path.read_text())


def level_value(value, level):
    if isinstance(value, (int, float)):
        return value
    kind = value['type'].removeprefix('minecraft:')
    if kind == 'linear':
        return value['base'] + (level - 1) * value['per_level_above_first']
    if kind == 'clamped':
        return min(value['max'], max(value['min'], level_value(value['value'], level)))
    raise ValueError('未知附魔数值公式：' + kind)


def armor_damage(damage, armor, toughness):
    armor = max(0, armor)
    return damage * (1 - min(20, max(armor / 5, armor - 4 * damage / (toughness + 8))) / 25)


class Model:
    def __init__(self, root=ROOT):
        self.root = root
        self.sources = {}
        self.docs = {}
        jars = []
        for jar in sorted((root / 'test-server/mods').glob('*.jar')):
            with zipfile.ZipFile(jar) as z:
                if 'data/apotheosis/tier_augments/frontier/armor.json' not in z.namelist():
                    continue
                jars.append(jar)
                self.record(jar)
                for name in z.namelist():
                    if name.endswith('.json') and name.startswith((
                        'data/apotheosis/affixes/melee/attribute/',
                        'data/apotheosis/affixes/armor/attribute/',
                        'data/apotheosis/tier_augments/')):
                        self.docs[name] = json.loads(z.read(name))
        if len(jars) != 1:
            raise ValueError(f'应有一份神化 jar，实际 {len(jars)} 份')
        for path in sorted((root / 'pack/kubejs/data/apotheosis').rglob('*.json')):
            name = 'data/apotheosis/' + str(path.relative_to(root / 'pack/kubejs/data/apotheosis'))
            if name in self.docs or '/tier_augments/' in name:
                self.docs[name] = self.input(path)
        self.mobs = self.input(root / 'tools/balance/mobs.json')
        self.stages = self.input(root / 'tools/balance/stages.json')['stages']
        self.quench = self.input(root / 'pack/kubejs/config/liandong_quench.json')
        self.weapon_enchant = self.input(root / 'pack/kubejs/data/liandong/enchantment/quench_weapon.json')
        self.armor_enchant = self.input(root / 'pack/kubejs/data/liandong/enchantment/quench_armor.json')
        self.configs = {}
        for mod in ('mowziesmobs', 'cataclysm'):
            path = root / f'pack/config/{mod}-common.toml'
            self.configs[mod] = tomllib.loads(path.read_text()) if path.exists() else {}
            self.record(path)

    def record(self, path):
        self.sources[str(path.relative_to(self.root))] = (
            hashlib.sha256(path.read_bytes()).hexdigest() if path.exists() else '不存在，使用默认值')

    def input(self, path):
        self.record(path)
        return read(path)

    def affixes(self, category, stage):
        result = {}
        for name, count in Counter(stage[category]['affixes']).items():
            doc = self.docs[f'data/apotheosis/affixes/{"melee" if category == "weapon" else "armor"}/attribute/{name}.json']
            value = doc['values']['apotheosis:' + stage['rarity']]
            result[name] = count * ((value['min'] + value['max']) / 2 if isinstance(value, dict) else value)
        return result

    def tier(self, name):
        attrs = {}
        for path, doc in self.docs.items():
            if not path.startswith(f'data/apotheosis/tier_augments/{name}/') or doc.get('target') != 'monsters':
                continue
            if doc['type'] == 'apotheosis:attribute':
                modifier = doc['modifier']
                if modifier['operation'] != 'add_value':
                    raise ValueError('未建模世界等级运算：' + path)
                key = modifier['attribute'].split(':')[1].removeprefix('generic.')
                attrs[key] = attrs.get(key, 0) + modifier['value']
            elif doc['type'] == 'apotheosis:damage_reduction':
                attrs[doc['damage_type'] + '_reduction'] = doc['amount']
            else:
                raise ValueError('未建模世界等级增强：' + path)
        return attrs

    def player(self, stage):
        w, a = stage['weapon'], stage['armor']
        if not 0 <= w['quench'] <= self.quench['max_level'] or not 0 <= a['quench'] <= self.quench['max_level']:
            raise ValueError('典型身板的淬炼等级越界')
        wa, aa = self.affixes('weapon', stage), self.affixes('armor', stage)
        add, multiply = 0, 1
        if w['quench']:
            for component in self.weapon_enchant['effects']['minecraft:damage']:
                effect = component['effect']
                if effect['type'] == 'minecraft:add':
                    add += level_value(effect['value'], w['quench'])
                elif effect['type'] == 'minecraft:multiply':
                    multiply *= level_value(effect['factor'], w['quench'])
                else:
                    raise ValueError('未建模淬炼伤害效果：' + effect['type'])
        armor_add = 0
        toughness_add = 0
        if a['quench']:
            for effect in self.armor_enchant['effects']['minecraft:attributes']:
                if effect['operation'] != 'add_value':
                    raise ValueError('未建模盔甲淬炼效果')
                if effect['attribute'] == 'minecraft:generic.armor':
                    armor_add += 4 * level_value(effect['amount'], a['quench'])
                elif effect['attribute'] == 'minecraft:generic.armor_toughness':
                    toughness_add += 4 * level_value(effect['amount'], a['quench'])
                else:
                    raise ValueError('未建模盔甲淬炼效果')
        sharp = 0.5 * w['sharpness'] + 0.5 if w['sharpness'] else 0
        damage = (w['base'] + sharp + wa.get('violent', 0) + 0.12 * stage['combat_level'] + add)
        damage *= (1 + wa.get('murderous', 0)) * multiply
        damage *= 1 + min(1, wa.get('intricate', 0)) * (0.5 + wa.get('lacerating', 0))
        return dict(physical=damage, elemental=wa.get('infernal', 0),
                    speed=w['speed'] * (1 + wa.get('graceful', 0)),
                    giant=wa.get('giant_slaying', 0), piercing=wa.get('piercing', 0),
                    armor=(a['base'] + armor_add + aa.get('ironforged', 0)) * (1 + aa.get('adamantine', 0)),
                    toughness=a['toughness'] + toughness_add + aa.get('steel_touched', 0), epf=a['epf'],
                    hp=20 + 0.3 * stage['combat_level'] + aa.get('blessed', 0))

    def mob_config(self, mob):
        mod, name = mob['id'].split(':')
        config = self.configs.get(mod, {}).get('mobs', {}).get(name, {})
        combat = config.get('combat_config', {})
        hp = mob['hp'] * combat.get('health_multiplier', 1)
        if hp > 1000:
            raise ValueError('生命超过1000，原版上限1024会截断：' + mob['id'])
        atk = mob['atk'] * combat.get('attack_multiplier', 1)
        cap_config = config.get('cap_config', {})
        cap, dps = cap_config.get('damage_cap'), cap_config.get('dps_cap')
        if hp <= 0 or atk < 0 or (cap is not None and cap <= 0) or (dps is not None and dps <= 0):
            raise ValueError('怪物生命/伤害上限必须为正：' + mob['id'])
        if (cap is None) != (dps is None):
            raise ValueError('伤害桶容量和漏速必须同时配置：' + mob['id'])
        return hp, atk, cap, dps

    def fight(self, stage, mob, tier_name=None):
        tier_name = tier_name or stage['tier']
        tier, player = self.tier(tier_name), self.player(stage)
        hp, atk, cap, dps = self.mob_config(mob)
        boss = 'stage' in mob
        physical = player['physical'] + (hp * 0.5 * player['giant'] if boss else 0)
        damage = armor_damage(physical, mob.get('armor', 0) + tier.get('armor', 0) - player['piercing'], tier.get('armor_toughness', 0))
        damage *= 1 - tier.get('physical_reduction', 0)
        damage += player['elemental'] * (1 - tier.get('magic_reduction', 0))
        hits = math.ceil(hp / damage)
        rate = player['speed'] * (0.5 if mob.get('back_only') else 1)
        seconds, dps_limited = hits / rate, False
        if dps is not None:
            raw_phys, raw_elem = physical, player['elemental']
            raw, period = raw_phys + raw_elem, 20 / rate
            armor = mob.get('armor', 0) + tier.get('armor', 0) - player['piercing']
            toughness = tier.get('armor_toughness', 0)
            bucket, left, hits, limited, t, next_hit = 0.0, hp, 0, 0, 0, 0.0
            while t < 20 * 3600:
                if t >= next_hit:
                    amount = min(raw, cap)
                    if bucket + amount > cap:
                        room = cap - bucket
                        limited += 1
                        if room > 0:
                            amount, bucket = room, cap
                        else:
                            amount = 0.1
                    else:
                        bucket += amount
                    share = amount / raw
                    left -= armor_damage(raw_phys * share, armor, toughness) * (1 - tier.get('physical_reduction', 0)) \
                            + raw_elem * share * (1 - tier.get('magic_reduction', 0))
                    hits += 1
                    next_hit += period
                    if left <= 0:
                        break
                bucket = max(0.0, bucket - dps / 20)
                t += 1
            if left > 0:
                raise ValueError('伤害桶模拟一小时仍未击杀：' + mob['id'])
            seconds, dps_limited = t / 20, limited > hits / 2
            damage = hp / hits
        def incoming(blood):
            raw = atk + (3 if blood else 0)
            taken = armor_damage(raw, player['armor'] - tier.get('armor_pierce', 0), player['toughness'])
            epf = min(20, max(0, player['epf'] - tier.get('prot_pierce', 0)))
            return taken * (1 - epf * 0.04)
        taken, blood = incoming(False), incoming(True)
        return dict(stage=stage['id'], tier=tier_name, mob=mob['id'], boss=boss,
                    hp=hp, player_hp=player['hp'], damage=damage, hits=hits,
                    seconds=seconds, dps_limited=dps_limited, incoming=taken, incoming_blood=blood,
                    survive_hits=math.ceil(player['hp'] / taken) if taken else None,
                    survive_blood_hits=math.ceil(player['hp'] / blood) if blood else None)


def evaluate(model):
    checks, rows, upgrades = [], [], []
    def check(ident, ok, actual, target):
        checks.append(dict(id=ident, passed=bool(ok), actual=actual, target=target,
                           text=f'{ident}：{actual}；目标 {target}'))
    for stage in model.stages:
        mobs = model.mobs['trash'] + model.mobs['boss']
        next_index = TIERS.index(stage['tier']) + 1
        for mob in mobs:
            row = model.fight(stage, mob)
            row['mode'] = '本档'
            rows.append(row)
            prefix = stage['id'] + '/' + mob['id']
            applicable = not row['boss'] or mob['stage'] == stage['id']
            if row['boss'] and applicable:
                check(prefix + '/时长', 60 <= row['seconds'] <= 180, f'{row["seconds"]:.2f}秒', '60～180秒')
                fraction = row['incoming'] / row['player_hp']
                check(prefix + '/承伤', fraction <= 0.4, f'单下{fraction:.2%}生命', '≤40%')
            elif not row['boss']:
                limit = 6 if stage['id'] == 'S0' else 5
                check(prefix + '/清怪', 2 <= row['hits'] <= limit, f'{row["hits"]}下', f'2～{limit}下')
                check(prefix + '/生存', row['survive_hits'] is None or row['survive_hits'] >= 8,
                      f'{row["survive_hits"]}下致死', '≥8下')
                check(prefix + '/大血月', row['survive_blood_hits'] is None or row['survive_blood_hits'] >= 5,
                      f'{row["survive_blood_hits"]}下致死', '≥5下')
            if next_index < len(TIERS):
                nxt = model.fight(stage, mob, TIERS[next_index])
                nxt['mode'] = '下一档'
                rows.append(nxt)
                if not applicable:
                    continue
                if row['boss']:
                    ratio = nxt['seconds'] / row['seconds']
                    check(prefix + '/升世界', ratio <= 1.5, f'用时×{ratio:.2f}', '≤1.50倍')
                else:
                    delta = nxt['hits'] - row['hits']
                    check(prefix + '/升世界', delta <= 2, f'多{delta}下', '多≤2下')
    # 升级收益固定在上一阶段的世界等级比较，避免把装备升级与世界升档混在一起。
    for prev, curr in zip(model.stages, model.stages[1:]):
        gains, boss_gains = [], []
        for mob in model.mobs['trash'] + [m for m in model.mobs['boss'] if m['stage'] == prev['id']]:
            before, after = model.fight(prev, mob), model.fight(curr, mob, prev['tier'])
            gain = before['hits'] - after['hits']
            ratio = 1 - after['seconds'] / before['seconds']
            upgrades.append(dict(before=prev['id'], after=curr['id'], tier=prev['tier'], mob=mob['id'],
                                 before_hits=before['hits'], after_hits=after['hits'],
                                 before_seconds=before['seconds'], after_seconds=after['seconds'], reduction=ratio))
            if 'stage' not in mob:
                gains.append(gain)
            elif not before['dps_limited'] and not after['dps_limited']:
                boss_gains.append(ratio)
        ok = any(g >= 1 for g in gains) or any(0.3 <= g <= 0.6 for g in boss_gains)
        check(f'{prev["id"]}→{curr["id"]}/变强感', ok,
              '普通怪最多少' + str(max(gains)) + '下；旧Boss用时降幅' + ('、'.join(f'{g:.2%}' for g in boss_gains) or '无'),
              '普通怪少≥1下或旧Boss用时降30%～60%')
    return dict(rows=rows, upgrades=upgrades, checks=checks,
                passed=sum(c['passed'] for c in checks),
                failures=[c['text'] for c in checks if not c['passed']],
                sources=model.sources,
                assumptions=[
                    '全部是卡片口径的静态期望；Boss 基础属性来自 jar（hydra 攻击除外），K1待抽查实际加载。',
                    '怪物视为受当前世界等级增强；具体Boss是否受增强、免疫元素与技能命中窗口未实测。',
                    '词缀区间中值且按卡片公式叠加；未模拟随机装备可获得性、附魔结算顺序和额外模组伤害事件。',
                    '仅算满冷却近战；无伤害桶时秒数=命中次数÷攻速÷命中率，战魂命中率假设0.5，其他Boss假设1。',
                    '灾变按伤害桶逐 tick 模拟：每下≤damage_cap、桶每秒漏 dps_cap、护甲在桶之后；元素伤害与物理同桶，按比例分摊。',
                    'giant_slaying按一半最大生命估算；未模拟阶段、回血、无敌和多段攻击；灾变桶按有AI持续漏出计算。',
                    '承伤只算给定普通难度代表性单下，不含真实Boss技能/穿甲攻击/火焰持续伤害。',
                    '按卡片保守口径，大血月给所有代表性单下统一+3；骷髅箭也用此代理，非力量实际增加箭伤的断言。',
                    '四件盔甲均取表中淬炼等级；无治疗、食物、闪避、盾牌与其他技能收益。',
                    '下一档指haven→frontier→ascent→summit→pinnacle；本档S3仍按卡片summit。',
                    '同档世界前后普通怪多不到1下仅作为调甲参考，不作为硬目标；硬目标为多≤2下。',
                    '未推定静态表通过就好玩；端、对、真人和长期体验均未测。'])


def known_deviations(root):
    text = (root / CARD).read_text()
    if '## 已知偏差\n' not in text:
        return set()
    section = text.split('## 已知偏差\n', 1)[1].split('\n## ', 1)[0]
    return {line[2:] for line in section.splitlines() if line.startswith('- ') and '；目标 ' in line}


def sweep(model, ident):
    mob = next((m for m in model.mobs['boss'] if m['id'] == ident), None)
    defaults = dict(ignis=14, netherite_monstrosity=20, ender_guardian=13, leviathan=15)
    mod, _, name = ident.partition(':')
    if mob is None or mod != 'cataclysm' or name not in defaults:
        raise ValueError('扫描只支持四只灾变 Boss：' + ident)
    stage = next(s for s in model.stages if s['id'] == mob['stage'])
    index = TIERS.index(stage['tier']) + 1
    next_tier = TIERS[index] if index < len(TIERS) else None
    config = model.configs[mod]['mobs'][name]
    print('怪物 血量倍率 每秒桶漏速 本档秒数 下一档秒数 升世界比值 本档受桶限制')
    for tenth in range(math.floor(10000 / mob['hp']), 9, -1):
        config['combat_config']['health_multiplier'] = tenth / 10
        for dps in range(max(3, defaults[name] - 6), defaults[name] + 7):
            config['cap_config']['dps_cap'] = dps
            row = model.fight(stage, mob)
            nxt = model.fight(stage, mob, next_tier) if next_tier else None
            tail = f'{nxt["seconds"]:.2f} {nxt["seconds"] / row["seconds"]:.3f}' if nxt else '无下一档 无下一档'
            print(f'{ident} {tenth / 10:.1f} {dps} {row["seconds"]:.2f} {tail} {row["dps_limited"]}')


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--root', type=Path, default=ROOT)
    ap.add_argument('--sweep', metavar='BOSS_ID', help='只扫描血量倍率与每秒桶漏速，不写文件')
    args = ap.parse_args()
    try:
        model = Model(args.root)
        if args.sweep:
            sweep(model, args.sweep)
            return 0
        report = evaluate(model)
    except (OSError, ValueError, KeyError, TypeError, zipfile.BadZipFile) as exc:
        print('数值总账无法完成：' + str(exc))
        return 2
    out = args.root / 'tools/reports/balance/report.json'
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print('阶段 世界等级 模式 怪物 击杀下数 连续输出秒数 正常/大血月致死下数')
    for r in report['rows']:
        print(f'{r["stage"]} {r["tier"]:8} {r["mode"]} {r["mob"]:38} {r["hits"]:3} {r["seconds"]:7.2f} {r["survive_hits"]}/{r["survive_blood_hits"]}')
    print(f'数值总账：{report["passed"]}项达标 / {len(report["failures"])}项偏差（静态推算）')
    for failure in report['failures']:
        print('  ✗ ' + failure)
    print('证据：' + str(out.relative_to(args.root)))
    return 1 if report['failures'] else 0


if __name__ == '__main__':
    sys.exit(main())
