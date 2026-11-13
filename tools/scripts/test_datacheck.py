#!/usr/bin/env python3
"""T5 校验器反例测试；仅构造数据，不启动游戏、不碰 pack。"""
import json
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch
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


class PackRegistryAliasTests(unittest.TestCase):
    """全新隔离pack经真实构造加载，验证自建资源与结构标签的引用。"""

    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        self.data = self.root / 'pack/kubejs/data'
        self.write('pack/kubejs/config/liandong_recipes.json', {'removed': [], 'recipes': {}})
        self.write('pack/kubejs/config/liandong_level.json', {})
        self.write('pack/kubejs/data/example/worldgen/structure/ruins/tower.json', {'type': 'minecraft:jigsaw'})
        self.write('pack/kubejs/data/example/worldgen/biome/hunting/plains.json', {'temperature': 0.8})
        self.write('pack/kubejs/data/example/tags/worldgen/structure/ruins/inner.json',
                   {'replace': False, 'values': ['example:ruins/tower']})
        self.write('pack/kubejs/data/example/tags/worldgen/structure/ruins/outer.json',
                   {'replace': False, 'values': ['#example:ruins/inner',
                                                  {'id': 'example:optional_absent', 'required': False}]})
        # 真实快照含两种资源类型；空种类仍显式存在，不借用项目机器的原版/模组注册表。
        self.snapshot = {'registries': {'items': [], 'blocks': [], 'structures': [], 'biomes': []},
                         'tags': {'structures': {}, 'biomes': {}},
                         'resources': {'worldgen/structure': [], 'worldgen/biome': []}}
        self.check = Check(self.root, self.snapshot, contents={})

    def write(self, path, data):
        dest = self.root / path
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_text(json.dumps(data), encoding='utf-8')

    def test_construct_loads_custom_structure_and_biome(self):
        self.assertIn('example:ruins/tower', self.check.resources['worldgen/structure'])
        self.assertIn('example:hunting/plains', self.check.resources['worldgen/biome'])
        self.assertIn('example:ruins/tower', self.check.reg['structures'])
        self.assertIn('example:hunting/plains', self.check.reg['biomes'])
        self.check.ref('structures', 'example:ruins/tower', '结构')
        self.check.ref('biomes', 'example:hunting/plains', '群系')
        self.assertEqual(self.check.errors, [])
        self.assertEqual(self.snapshot['registries']['structures'], [])
        self.assertEqual(self.snapshot['registries']['biomes'], [])

    def test_empty_resource_snapshot_still_discovers_both_kinds(self):
        snapshot = {'registries': {'items': [], 'blocks': [], 'structures': [], 'biomes': []},
                    'tags': {'structures': {}, 'biomes': {}}, 'resources': {}}
        check = Check(self.root, snapshot, contents={})
        check.ref('structures', 'example:ruins/tower', '结构')
        check.ref('biomes', 'example:hunting/plains', '群系')
        check.ref('structures', '#example:ruins/outer', '结构标签')
        self.assertEqual(check.errors, [])
        self.assertIn('example:ruins/tower', check.reg['structures'])
        self.assertIn('example:hunting/plains', check.reg['biomes'])
        self.assertEqual(snapshot['resources'], {})
        check.ref('structures', 'example:absent', '空快照缺结构')
        check.ref('biomes', 'example:absent', '空快照缺群系')
        self.assertEqual(len(check.errors), 2)
        self.assertTrue(all('不存在' in err['问题'] for err in check.errors))

    def test_nested_structure_tags_resolve_and_references_pass(self):
        self.assertEqual(self.check.tag_members('structures', 'example:ruins/outer'), {'example:ruins/tower'})
        self.check.ref('structures', '#example:ruins/outer', '结构标签')
        with patch('registry_static.iter_files', return_value=iter(())):
            self.check.references()
        self.assertEqual(self.check.errors, [])

    def test_project_style_same_name_structure_and_tag_resolve(self):
        self.write('pack/kubejs/data/liandong/worldgen/structure/hunting_ruin.json',
                   {'type': 'minecraft:ruined_portal'})
        self.write('pack/kubejs/data/liandong/tags/worldgen/structure/hunting_ruin.json',
                   {'replace': False, 'values': ['liandong:hunting_ruin']})
        check = Check(self.root, self.snapshot, contents={})
        self.assertEqual(check.tag_members('structures', 'liandong:hunting_ruin'), {'liandong:hunting_ruin'})
        check.ref('structures', 'liandong:hunting_ruin', '结构')
        check.ref('structures', '#liandong:hunting_ruin', '同名结构标签')
        with patch('registry_static.iter_files', return_value=iter(())):
            check.references()
        self.assertEqual(check.errors, [])

    def test_missing_and_cross_kind_ids_still_fail(self):
        self.check.ref('structures', 'example:absent', '缺结构')
        self.check.ref('biomes', 'example:absent', '缺群系')
        self.check.ref('structures', 'example:hunting/plains', '群系冒充结构')
        self.check.ref('biomes', 'example:ruins/tower', '结构冒充群系')
        self.assertEqual(len(self.check.errors), 4)
        self.assertTrue(all('不存在' in err['问题'] for err in self.check.errors))

    def test_empty_missing_and_cycle_structure_tags_still_fail(self):
        self.write('pack/kubejs/data/example/tags/worldgen/structure/empty.json', {'values': []})
        self.write('pack/kubejs/data/example/tags/worldgen/structure/cycle.json', {'values': ['#example:cycle']})
        check = Check(self.root, self.snapshot, contents={})
        for ident in ('#example:empty', '#example:missing', '#example:cycle'):
            check.ref('structures', ident, '空结构标签反例')
        self.assertEqual(len(check.errors), 3)
        self.assertTrue(all('标签不存在或没有有效成员' in err['问题'] for err in check.errors))

    def test_required_missing_structure_tag_member_is_reported(self):
        self.write('pack/kubejs/data/example/tags/worldgen/structure/broken.json',
                   {'values': ['example:not_registered']})
        check = Check(self.root, self.snapshot, contents={})
        with patch('registry_static.iter_files', return_value=iter(())):
            check.references()
        self.assertEqual(len(check.errors), 1)
        self.assertIn('structures 不存在：example:not_registered', check.errors[0]['问题'])

    def test_custom_and_overlay_biome_tags_merge_and_replace(self):
        self.snapshot['registries']['biomes'] = ['minecraft:plains']
        self.snapshot['tags']['biomes'] = {'minecraft:has_structure/ruined_portal_standard': ['minecraft:plains']}
        overlay = 'pack/kubejs/data/minecraft/tags/worldgen/biome/has_structure/ruined_portal_standard.json'
        self.write(overlay, {'replace': False, 'values': ['example:hunting/plains']})
        self.write('pack/kubejs/data/example/tags/worldgen/biome/hunting/nested.json',
                   {'values': ['#minecraft:has_structure/ruined_portal_standard',
                               {'id': 'example:optional_absent', 'required': False}]})
        check = Check(self.root, self.snapshot, contents={})
        expected = {'minecraft:plains', 'example:hunting/plains'}
        self.assertEqual(check.tag_members('biomes', 'minecraft:has_structure/ruined_portal_standard'), expected)
        self.assertEqual(check.tag_members('biomes', 'example:hunting/nested'), expected)
        check.ref('biomes', '#example:hunting/nested', '群系标签')
        with patch('registry_static.iter_files', return_value=iter(())):
            check.references()
        self.assertEqual(check.errors, [])
        self.write(overlay, {'replace': True, 'values': ['example:hunting/plains']})
        replaced = Check(self.root, self.snapshot, contents={})
        self.assertEqual(replaced.tag_members('biomes', 'minecraft:has_structure/ruined_portal_standard'),
                         {'example:hunting/plains'})
        replaced.ref('biomes', '#example:hunting/nested', '覆盖后嵌套群系标签')
        with patch('registry_static.iter_files', return_value=iter(())):
            replaced.references()
        self.assertEqual(replaced.errors, [])

    def test_required_missing_biome_tag_member_is_reported(self):
        self.write('pack/kubejs/data/example/tags/worldgen/biome/broken.json',
                   {'values': ['example:not_registered_biome', 'example:ruins/tower']})
        check = Check(self.root, self.snapshot, contents={})
        with patch('registry_static.iter_files', return_value=iter(())):
            check.references()
        self.assertEqual({err['问题'] for err in check.errors},
                         {'biomes 不存在：example:not_registered_biome',
                          'biomes 不存在：example:ruins/tower'})

    def test_empty_missing_and_cycle_biome_tags_still_fail(self):
        self.write('pack/kubejs/data/example/tags/worldgen/biome/empty.json', {'values': []})
        self.write('pack/kubejs/data/example/tags/worldgen/biome/cycle.json', {'values': ['#example:cycle']})
        check = Check(self.root, self.snapshot, contents={})
        for ident in ('#example:empty', '#example:missing', '#example:cycle'):
            check.ref('biomes', ident, '空群系标签反例')
        self.assertEqual(len(check.errors), 3)
        self.assertTrue(all('标签不存在或没有有效成员' in err['问题'] for err in check.errors))


if __name__ == '__main__':
    suite = unittest.defaultTestLoader.loadTestsFromModule(__import__(__name__))
    result = unittest.TextTestRunner(verbosity=0).run(suite)
    print('离线反例自检：%s；%d 项' % ('通过' if result.wasSuccessful() else '未通过', result.testsRun))
    raise SystemExit(0 if result.wasSuccessful() else 1)
