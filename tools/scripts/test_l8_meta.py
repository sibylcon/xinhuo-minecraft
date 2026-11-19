#!/usr/bin/env python3
"""简介补缺校验的正反例；使用独立小夹具和临时文件，不写 pack。"""
import copy
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import l8_meta as m
import verify_lang as v


def fixture():
    alpha, beta = m.PREFIX + 'alpha', m.PREFIX + 'beta'
    jade, keep, mc = (m.NAME_PREFIX + name for name in ('jade', 'keep', 'minecraft'))
    source = {
        alpha: '阿尔法 %s 工具\n安全使用 $(thing)。 https://example.org/docs',
        beta: '贝塔工作站',
    }
    target = copy.deepcopy(source)
    names = {
        m.NAME_PREFIX + 'alpha': '阿尔法模组',
        m.NAME_PREFIX + 'beta': '贝塔模组',
    }
    target.update(names)
    rows = [
        {'modid': 'alpha', 'description': 'Alpha %s tool\nUse $(thing) safely. https://example.org/docs'},
        {'modid': 'beta', 'description': 'Beta station'},
        {'modid': 'keep', 'description': 'Keep'},
        {'modid': 'jade', 'description': ''},
        {'modid': 'minecraft', 'description': ''},
    ]
    for row in rows:
        row.update({'batch': 'L8-meta', 'jar': row['modid'] + '.jar', 'path': 'lang/en_us.json'})
    return {
        'census': {'non_language': {'mod_metadata': rows}},
        'source': source,
        'target': target,
        'names': names,
        'existing': {m.PREFIX + 'keep': 'fixture.jar!lang/zh_cn.json',
                     jade: 'fixture.jar!lang/zh_cn.json',
                     keep: 'fixture.jar!lang/zh_cn.json',
                     mc: 'fixture.jar!lang/zh_cn.json'},
    }


class MetadataTests(unittest.TestCase):
    def run_check(self, change=None, **kwargs):
        data = fixture()
        if change:
            change(data)
        with tempfile.TemporaryDirectory() as directory:
            paths = {name: Path(directory)/(name + '.json') for name in ('source', 'target', 'names')}
            for name, path in paths.items():
                path.write_text(json.dumps(data[name], ensure_ascii=False))
            original_load = v.load_json

            def load(path):
                if path == v.CENSUS_PATH:
                    return data['census']
                return original_load(path)

            with patch.object(m, 'SOURCE', paths['source']), \
                 patch.object(m, 'TARGET', paths['target']), \
                 patch.object(m, 'NAME_SOURCE', paths['names']), \
                 patch.object(v, 'load_json', side_effect=load), \
                 patch.object(v, 'existing_zh_index', return_value=data['existing']), \
                 patch.object(v, 'l8_static_files', return_value={'liandong': {}}):
                return m.check(quiet=True, **kwargs)[0]

    def test_valid(self):
        self.assertEqual([], self.run_check())

    def test_missing_jade_name(self):
        self.assertTrue(self.run_check(lambda d: d['target'].pop(m.NAME_PREFIX + 'alpha')))

    def test_existing_jade_name_cannot_be_replaced(self):
        def mutate(data):
            data['names'][m.NAME_PREFIX + 'jade'] = '改写已有名称'
            data['target'][m.NAME_PREFIX + 'jade'] = '改写已有名称'
        self.assertTrue(any('玉石名称键集合不符' in e for e in self.run_check(mutate)))

    def test_missing_key(self):
        self.assertTrue(self.run_check(lambda d: d['source'].pop(m.PREFIX + 'alpha')))

    def test_existing_chinese_cannot_be_replaced(self):
        self.assertTrue(self.run_check(lambda d: d['target'].update({m.PREFIX + 'keep': '改写已有中文'})))

    def test_changed_link(self):
        def mutate(data):
            key = m.PREFIX + 'alpha'
            data['source'][key] = data['target'][key] = data['source'][key].replace(
                'https://example.org/docs', 'https://example.org/other')
        self.assertTrue(any('链接' in e for e in self.run_check(mutate)))

    def test_missing_newline(self):
        def mutate(data):
            key = m.PREFIX + 'alpha'
            data['source'][key] = data['target'][key] = data['source'][key].replace('\n', '')
        self.assertTrue(any('占位符不一致' in e for e in self.run_check(mutate)))

    def test_placeholder_mismatch(self):
        def mutate(data):
            key = m.PREFIX + 'alpha'
            data['source'][key] = data['target'][key] = data['source'][key].replace('%s', '')
        self.assertTrue(any('占位符不一致' in e for e in self.run_check(mutate)))

    def test_apply_refuses_conflicting_target(self):
        self.assertTrue(self.run_check(
            lambda d: d['target'].update({m.PREFIX + 'alpha': '已有不同译文'}), apply=True))

    def test_legacy_exact_key_allowance_keeps_guards(self):
        with tempfile.TemporaryDirectory() as directory:
            path = Path(directory)/'zh_cn.json'
            path.write_text('{"extra": "扩展", "protected": "不能覆盖"}')
            _, errors, _ = v.check_file(
                str(path), 'fixture.jar', ['P1'], 'fixture',
                keys_db={'fixture.jar': {'P1': {}, 'P4': {'extra': 'Extra', 'protected': 'Protected'}}},
                glossary={}, quiet=True, check_path=False, additional_keys={'extra', 'protected'},
                existing_zh={'protected': '原有中文来源'})
            self.assertEqual(1, len(errors))
            self.assertIn('会覆盖已有中文', errors[0])


if __name__ == '__main__':
    unittest.main()
