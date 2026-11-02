#!/usr/bin/env python3
"""T5 校验器反例测试；仅构造数据，不启动游戏、不碰 pack。"""
import json
import unittest
from datacheck import Check, recipe_output


class DataCheckTests(unittest.TestCase):
    def setUp(self):
        self.c = Check.__new__(Check)
        self.c.reg = {'items': {'test:ore', 'test:ingot'}, 'blocks': {'test:ore'}}
        self.c.tags = {'items': {'test:cycle': {'#test:cycle'}, 'test:valid': {'test:ore'}}}
        self.c.resources = {'loot_table': {}, 'worldgen/configured_feature': {},
                            'worldgen/placed_feature': {}, 'neoforge/biome_modifier': {}}
        self.c.recipes = {}

    def test_tag_cycle_has_no_source(self):
        self.assertEqual(self.c.tag_members('items', 'test:cycle'), set())
        self.assertEqual(self.c.tag_members('items', 'test:valid'), {'test:ore'})

    def test_recipe_cycle_has_no_source(self):
        self.c.recipes = {
            'test:a': {'type': 'minecraft:smelting', 'ingredient': {'item': 'test:ore'}, 'result': {'id': 'test:ingot'}},
            'test:b': {'type': 'minecraft:smelting', 'ingredient': {'item': 'test:ingot'}, 'result': {'id': 'test:ore'}}}
        self.assertIsNone(self.c.source('test:ingot'))

    def test_configured_ore_requires_injection(self):
        self.c.resources['worldgen/configured_feature']['test:ore'] = {'type': 'minecraft:ore', 'config': {'size': 8, 'targets': [{'state': {'Name': 'test:ore'}}]}}
        self.c.resources['worldgen/placed_feature']['test:placed'] = {'feature': 'test:ore', 'placement': []}
        self.assertIsNone(self.c.source('test:ore'))
        self.c.resources['neoforge/biome_modifier']['test:inject'] = {'type': 'neoforge:add_features', 'features': 'test:placed'}
        self.assertIsNotNone(self.c.source('test:ore'))

    def test_zero_roll_loot_is_not_source(self):
        table = {'pools': [{'rolls': 0, 'entries': [{'type': 'minecraft:item', 'name': 'test:ingot'}]}]}
        self.c.resources['loot_table']['test:chests/box'] = table
        self.assertIsNone(self.c.source('test:ingot'))
        table['pools'][0]['rolls'] = 1
        self.assertIsNotNone(self.c.source('test:ingot'))

    def test_zero_chance_loot_is_not_source(self):
        obj = {'type': 'minecraft:item', 'name': 'test:ingot', 'conditions': [{'condition': 'minecraft:random_chance', 'chance': 0}]}
        self.assertFalse(self.c.loot_contains(obj, 'test:ingot'))

    def test_unhooked_custom_table_is_not_source(self):
        self.c.resources['loot_table']['test:reward'] = {'pools': [{'rolls': 1, 'entries': [{'type': 'minecraft:item', 'name': 'test:ingot'}]}]}
        self.assertIsNone(self.c.source('test:ingot'))

    def test_zero_output_is_not_result(self):
        self.assertEqual(recipe_output({'results': [{'id': 'test:ingot', 'chance': 0}]}), [])


if __name__ == '__main__':
    suite = unittest.defaultTestLoader.loadTestsFromTestCase(DataCheckTests)
    result = unittest.TextTestRunner(verbosity=0).run(suite)
    print('离线反例自检：%s；%d 项' % ('通过' if result.wasSuccessful() else '未通过', result.testsRun))
    raise SystemExit(0 if result.wasSuccessful() else 1)
