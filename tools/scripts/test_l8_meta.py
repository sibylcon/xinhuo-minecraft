#!/usr/bin/env python3
"""简介补缺校验的失败场景；全部使用临时文件，不写 pack。"""
import json
from pathlib import Path
import tempfile
import unittest
from unittest.mock import patch
import l8_meta as m
import verify_lang as v


class MetadataTests(unittest.TestCase):
    def run_check(self, change=None, **kwargs):
        with tempfile.TemporaryDirectory() as directory:
            source = json.loads(m.SOURCE.read_text())
            target = json.loads(m.TARGET.read_text())
            if change:
                change(source, target)
            paths = [Path(directory)/n for n in ('source.json', 'target.json')]
            for p, data in zip(paths, (source, target)):
                p.write_text(json.dumps(data))
            with patch.object(m, 'SOURCE', paths[0]), patch.object(m, 'TARGET', paths[1]):
                return m.check(quiet=True, **kwargs)[0]

    def test_valid(self):
        self.assertEqual([], self.run_check())

    def test_missing_jade_name(self):
        self.assertTrue(self.run_check(lambda s,t: t.pop(m.NAME_PREFIX+"minecraft")))

    def test_existing_jade_name_cannot_be_replaced(self):
        self.assertTrue(self.run_check(lambda s,t: t.update({m.NAME_PREFIX+"jade": "改写已有名称"})))

    def test_missing_key(self):
        self.assertTrue(self.run_check(lambda s,t: s.pop(next(iter(s)))))

    def test_existing_chinese_cannot_be_replaced(self):
        self.assertTrue(self.run_check(lambda s,t: s.update({m.PREFIX+'mekanism': '改写已有中文'})))

    def test_changed_link(self):
        def mutate(s,t):
            key=m.PREFIX+'cataclysm'
            s[key]=t[key]='https://example.org'
        self.assertTrue(any('链接' in e for e in self.run_check(mutate)))

    def test_missing_newline(self):
        def mutate(s,t):
            key=m.PREFIX+'corpse'
            s[key]=t[key]=s[key].replace('\n','')
        self.assertTrue(any('占位符不一致' in e for e in self.run_check(mutate)))

    def test_apply_refuses_conflicting_target(self):
        self.assertTrue(self.run_check(lambda s,t: t.update({next(iter(s)): '已有不同译文'}), apply=True))

    def test_legacy_exact_key_allowance_keeps_guards(self):
        with tempfile.TemporaryDirectory() as directory:
            path=Path(directory)/'zh_cn.json'
            path.write_text('{"extra": "扩展", "protected": "不能覆盖"}')
            _, errors, _=v.check_file(str(path),'fixture.jar',['P1'],'fixture',
                keys_db={'fixture.jar':{'P1':{},'P4':{'extra':'Extra','protected':'Protected'}}},
                glossary={}, quiet=True, check_path=False, additional_keys={'extra','protected'},
                existing_zh={'protected':'原有中文来源'})
            self.assertEqual(1,len(errors))
            self.assertIn('会覆盖已有中文',errors[0])


if __name__ == '__main__':
    unittest.main()
