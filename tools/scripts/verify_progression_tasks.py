#!/usr/bin/env python3
"""连续研发首轮的独立反例。开发模型没有本文件写权限。"""

import argparse
from collections import defaultdict
from pathlib import Path
import sys
from types import SimpleNamespace
import unittest
from unittest.mock import patch

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parent))
import progression


def data(recipes=(), full=None):
    return SimpleNamespace(items={'t:ore', 't:incomplete_part', 't:unprocessed_part', 't:machine', 't:output'},
                           full=full or {}, mech_out=set(), bucket_out=set(), recipes=list(recipes))


def sources(rows=()):
    result = SimpleNamespace(src=defaultdict(list), block_drops={})
    for item, stage in rows:
        result.src[item].append((stage, '实证', '独立夹具'))
    return result


class F48(unittest.TestCase):
    def test_declared_assembly_transition_is_internal_but_real_inputs_and_machines_are_required(self):
        d = progression.Data.__new__(progression.Data)
        d.items = {'t:base', 't:incomplete_part', 't:ore', 't:output',
                   'create:deployer', 'create:mechanical_press'}
        d.tags, d.anchors, d.res = {}, {}, {'loot_table': {}}
        recipe = {'type': 'create:sequenced_assembly', 'ingredient': {'item': 't:base'},
                  'transitional_item': {'id': 't:incomplete_part'},
                  'sequence': [
                      {'type': 'create:deploying', 'ingredients': [{'item': 't:incomplete_part'}, {'item': 't:ore'}],
                       'results': [{'id': 't:incomplete_part'}]},
                      {'type': 'create:pressing', 'ingredients': [{'item': 't:incomplete_part'}],
                       'results': [{'id': 't:incomplete_part'}]}],
                  'results': [{'id': 't:output'}], 'loops': 1}
        dump = {'ingredients': ['t:base', 't:incomplete_part', 't:ore'],
                'recipes': [{'id': 't:assembly', 'ty': 'create:sequenced_assembly', 'i': [0, 1, 2], 'o': 't:output'}]}
        with patch.object(progression, 'jload', return_value={'removed': [], 'recipes': {}}), \
             patch.object(progression.registry_static, 'load_resources', return_value={'recipe': {'t:assembly': recipe}}), \
             patch.object(progression.Data, 'add_fluids', lambda self, out, *args: out):
            d.recipes = d.load_recipes(dump)
        d.full, d.bucket_out = {}, set()
        rows = [('t:base', 0), ('t:ore', 2), ('create:deployer', 4), ('create:mechanical_press', 3)]
        self.assertEqual(progression.solve(d, sources(rows))['t:output'][0], 4)
        self.assertNotIn('t:output', progression.solve(d, sources([row for row in rows if row[0] != 't:ore'])))
        self.assertNotIn('t:output', progression.solve(d, sources([row for row in rows if row[0] != 'create:deployer'])))

    def test_missing_incomplete_material_blocks_recipe(self):
        d = data([('t:r', 'create:deploying', [{'t:incomplete_part'}, {'t:ore'}], {'t:output'}, None)])
        self.assertNotIn('t:output', progression.solve(d, sources([('t:ore', 0)])))

    def test_missing_unprocessed_material_blocks_recipe(self):
        d = data([('t:r', 'create:pressing', [{'t:unprocessed_part'}], {'t:output'}, None)])
        self.assertNotIn('t:output', progression.solve(d, sources()))

    def test_available_material_preserves_stage_and_machine_gate(self):
        d = data([('t:r', 'create:deploying', [{'t:incomplete_part'}, {'t:ore'}], {'t:output'}, 't:machine')])
        best = progression.solve(d, sources([('t:ore', 0), ('t:incomplete_part', 3), ('t:machine', 5)]))
        self.assertEqual(best['t:output'][0], 5)
        self.assertIn('t:incomplete_part', best['t:output'][2][2])

    def test_alternative_material_can_satisfy_slot(self):
        d = data([('t:r', 'create:deploying', [{'t:incomplete_part', 't:ore'}], {'t:output'}, None)])
        self.assertEqual(progression.solve(d, sources([('t:ore', 2)]))['t:output'][0], 2)


class F49(unittest.TestCase):
    def milestone(self, count, stage, points=1):
        src = progression.Sources.__new__(progression.Sources)
        src.d = SimpleNamespace(level={'stages': list(range(count)), 'bosses': []}, items={'t:reward'})
        src.src = defaultdict(list)
        src.col = {'collections': [{'kind': 'mined', 'targets': ['t:ore'], 'tiers': [1]}],
                   'milestones': [{'points': points, 'items': [{'id': 't:reward'}]}]}
        src.milestones({'t:ore': (stage, '独立实证', ('src', '实证'))})
        return src.src.get('t:reward', [])

    def test_ten_stage_top_reward(self):
        self.assertEqual(self.milestone(10, 9)[0][0], 9)

    def test_eight_stage_compatibility(self):
        self.assertEqual(self.milestone(8, 7)[0][0], 7)

    def test_unreachable_points_never_become_available(self):
        rows = self.milestone(10, 9, points=2)
        self.assertTrue(not rows or all(row[0] >= progression.INF for row in rows))

    def test_source_outside_config_does_not_fall_back(self):
        rows = self.milestone(8, 9)
        self.assertTrue(not rows or all(row[0] >= progression.INF for row in rows))


class F50(unittest.TestCase):
    def test_unverified_ledger_is_not_a_stage_zero_source(self):
        d = data(full={'t:ore': {'how': '某机制产出，尚无阶段实证'}})
        self.assertNotIn('t:ore', progression.solve(d, sources()))

    def test_explicit_source_survives_ledger_note(self):
        d = data(full={'t:ore': {'how': '机制产出'}})
        self.assertEqual(progression.solve(d, sources([('t:ore', 4)]))['t:ore'][0], 4)

    def test_unknown_ledger_cannot_unlock_downstream_recipe(self):
        d = data([('t:r', 'minecraft:crafting_shaped', [{'t:ore'}], {'t:output'}, None)],
                 full={'t:ore': {'how': '旧台账中的来源说明'}})
        self.assertNotIn('t:output', progression.solve(d, sources()))


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('card', choices=['F48', 'F49', 'F50', 'all'])
    args = parser.parse_args()
    suite = unittest.TestSuite()
    for case in [F48, F49, F50] if args.card == 'all' else [globals()[args.card]]:
        suite.addTests(unittest.defaultTestLoader.loadTestsFromTestCase(case))
    result = unittest.TextTestRunner(verbosity=2).run(suite)
    raise SystemExit(0 if result.wasSuccessful() else 1)
