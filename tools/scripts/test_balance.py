#!/usr/bin/env python3
"""V1 计算边界、数据覆盖、配置边界与偏差守卫自检；不起服。"""
import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch

import balance
import datacheck


class BalanceTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.model = balance.Model()
        cls.report = balance.evaluate(cls.model)

    def test_armor_boundaries(self):
        self.assertEqual(balance.armor_damage(10, -10, 0), 10)
        self.assertAlmostEqual(balance.armor_damage(10, 20, 0), 4)
        self.assertAlmostEqual(balance.armor_damage(10, 100, 0), 2)

    def test_formula_levels(self):
        effect = self.model.weapon_enchant['effects']['minecraft:damage'][0]['effect']
        self.assertEqual(effect['type'], 'minecraft:multiply')
        self.assertAlmostEqual(balance.level_value(effect['factor'], 1), 1.03)
        self.assertAlmostEqual(balance.level_value(effect['factor'], 10), 1.30)
        original = balance.read(balance.ROOT / 'tools/reports/balance/baseline.json')
        path = 'pack/kubejs/data/liandong/enchantment/quench_armor.json'
        self.assertEqual(self.model.sources[path], original['sources'][path])

    def test_all_stage_mob_pairs(self):
        expected = {(s['id'], m['id']) for s in self.model.stages
                    for m in self.model.mobs['trash'] + self.model.mobs['boss']}
        actual = {(r['stage'], r['mob']) for r in self.report['rows'] if r['mode'] == '本档'}
        self.assertEqual(expected, actual)
        self.assertEqual(len(self.report['rows']), 99)
        self.assertEqual(len(self.report['checks']), 83)

    def test_boss_targets_and_caps(self):
        model = copy.deepcopy(self.model)
        for mob in model.mobs['boss']:
            mod, name = mob['id'].split(':')
            if mod not in model.configs:
                continue
            stage = next(s for s in model.stages if s['id'] == mob['stage'])
            row = model.fight(stage, mob)
            self.assertTrue(60 <= row['seconds'] <= 180, mob['id'])
            self.assertLessEqual(row['incoming'] / row['player_hp'], 0.4)
            hp, _, cap, dps = model.mob_config(mob)
            self.assertLessEqual(hp, 1000)
            if cap is not None:
                self.assertLessEqual(row['damage'], cap)
                self.assertGreater(dps, 0)
                self.assertEqual(cap, dict(ignis=20, netherite_monstrosity=25,
                                          ender_guardian=22, leviathan=20)[name])

    def test_health_over_1000_rejected(self):
        model = copy.deepcopy(self.model)
        mob = next(m for m in model.mobs['boss'] if m['id'] == 'cataclysm:ignis')
        model.configs['cataclysm']['mobs']['ignis']['combat_config']['health_multiplier'] = 1001 / mob['hp']
        with self.assertRaisesRegex(ValueError, '生命超过1000'):
            model.mob_config(mob)

    def test_damage_bucket_eight_seconds(self):
        model = copy.deepcopy(self.model)
        mob = dict(id='cataclysm:ignis', hp=100, atk=0, armor=0, stage='S3')
        model.configs['cataclysm']['mobs']['ignis'] = dict(
            cap_config=dict(damage_cap=20, dps_cap=10))
        player = dict(physical=1000, elemental=0, speed=1, giant=0, piercing=0,
                      armor=0, toughness=0, epf=0, hp=20)
        with patch.object(model, 'player', return_value=player), patch.object(model, 'tier', return_value={}):
            row = model.fight(dict(id='S3', tier='summit'), mob)
        self.assertEqual(row['seconds'], 8.0)
        self.assertEqual(row['hits'], 9)
        self.assertTrue(row['dps_limited'])

    def test_toml_only_allowed_changes(self):
        def changes(a, b, prefix=''):
            self.assertEqual(set(a), set(b))
            result = []
            for k in a:
                key = prefix + '.' + k if prefix else k
                if isinstance(a[k], dict):
                    result.extend(changes(a[k], b[k], key))
                elif a[k] != b[k]:
                    result.append(key)
            return result
        for mod in ('mowziesmobs', 'cataclysm'):
            src = balance.tomllib.loads((balance.ROOT / f'test-server/config/{mod}-common.toml').read_text())
            actual = changes(src, self.model.configs[mod])
            allowed = {'mobs.' + m['id'].split(':')[1] + '.' + suffix
                       for m in self.model.mobs['boss'] if m['id'].startswith(mod + ':')
                       for suffix in ('combat_config.health_multiplier', 'combat_config.attack_multiplier',
                                      'cap_config.dps_cap')}
            self.assertLessEqual(set(actual), allowed)

    def test_tier_overrides_only_armor_values(self):
        values = []
        for tier in balance.TIERS[1:]:
            rel = f'data/apotheosis/tier_augments/{tier}/armor.json'
            original = None
            with balance.zipfile.ZipFile(next((balance.ROOT / 'test-server/mods').glob('Apotheosis-*.jar'))) as jar:
                original = json.loads(jar.read(rel))
            actual = copy.deepcopy(self.model.docs[rel])
            values.append(actual['modifier']['value'])
            original['modifier']['value'] = actual['modifier']['value']
            self.assertEqual(actual, original)
        self.assertTrue(all(a < b for a, b in zip(values, values[1:])))
        paths = list((balance.ROOT / 'pack/kubejs/data/apotheosis/tier_augments').rglob('*.json'))
        self.assertEqual(len(paths), 4)
        self.assertTrue(all(p.name == 'armor.json' for p in paths))

    def test_known_deviations_exact(self):
        self.assertEqual(set(self.report['failures']), balance.known_deviations(balance.ROOT))

    def test_guard_rejects_changed_damage(self):
        model = copy.deepcopy(self.model)
        clamped = model.weapon_enchant['effects']['minecraft:damage'][0]['effect']['factor']
        clamped['value']['base'] = 1.99
        clamped['max'] = 1.99
        stage = next(stage for stage in model.stages if stage['weapon']['quench'])
        self.assertGreater(model.player(stage)['physical'], self.model.player(stage)['physical'])
        with tempfile.TemporaryDirectory(prefix='v1-') as directory:
            root = Path(directory)
            card = root / balance.CARD
            card.parent.mkdir(parents=True)
            card.write_text((balance.ROOT / balance.CARD).read_text())
            check = datacheck.Check.__new__(datacheck.Check)
            check.root, check.errors = root, []
            with patch.object(datacheck.balance_model, 'Model', return_value=model):
                check.balance()
            self.assertTrue(check.errors)
            self.assertTrue(any('未记录偏差' in e['问题'] for e in check.errors))
            self.assertGreater(check.balance_summary['过期记录'], 0)


if __name__ == '__main__':
    unittest.main(verbosity=2)
