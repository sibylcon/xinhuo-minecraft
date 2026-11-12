"""自动导入的边界回归，全程临时目录且不调用实际模型。"""

import json
from pathlib import Path
import tempfile
import unittest

import planning


class FakeEngine:
    def __init__(self, root):
        self.root = root
        self.work = root / 'work/continuous'
        self.config = {'enable_planning_model': False}
        self.discovered = []
        self.done = set()
        self.events = []
        self.calls = 0
        self.reply = {'ok': False, 'error': '测试规划入口不可用'}
        self.mutate = None
        self.claimed_ids = set()

    def claimed(self, task):
        return '已认领' if task['id'] in self.claimed_ids else ''

    def completed(self):
        return self.done

    def event(self, text):
        self.events.append(text)

    def call(self, *args):
        self.calls += 1
        if self.mutate:
            self.mutate()
        return self.reply


class PlanningTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / 'docs/任务').mkdir(parents=True)
        (self.root / 'tools/scripts').mkdir(parents=True)
        (self.root / 'tools/source.py').write_text('原文件')
        (self.root / 'STATUS.md').write_text('- 可接的卡：\n  - F1、F2\n- 后续解锁：无\n')
        (self.root / 'docs/任务/README.md').write_text('| [F1](F1-测试.md) | 内容 |\n| [F2](F2-测试.md) | 内容 |\n')
        self.engine = FakeEngine(self.root)

    def tearDown(self):
        self.temp.cleanup()

    def card(self, identifier='F1', depends='无', state='⬜', scope='`tools/source.py`', command='python3 tools/scripts/check.py', title='内部修复'):
        text = (f'# {identifier} {title}\n状态：{state} ｜ 依赖：{depends} ｜ 要起测试服：否\n写入范围：{scope}；本卡；STATUS自己那行\n'
                f'\n## 目标\n修复内部工具\n\n## 验收\n1. ★`{command}` → 反例通过。\n\n## 断点核实\n核实报告\n')
        path = self.root / f'docs/任务/{identifier}-测试.md'
        path.write_text(text)
        self.engine.discovered.append({'id': identifier, 'status': 'done' if state == '✅' else 'pending', 'card': str(path.relative_to(self.root))})
        return path

    def test_deterministic_import_preserves_card(self):
        path = self.card()
        before = path.read_text()
        self.assertTrue(planning.import_next(self.engine))
        self.assertIn(before.split('## 断点核实')[0], path.read_text())
        self.assertIn('"continuous"', path.read_text())
        self.assertEqual(self.engine.calls, 0)

    def test_unmet_dependency_not_imported(self):
        path = self.card(depends='P1 ✅')
        self.assertFalse(planning.import_next(self.engine))
        self.assertNotIn('"continuous"', path.read_text())

    def test_completed_card_not_imported(self):
        path = self.card(state='✅')
        self.assertFalse(planning.import_next(self.engine))
        self.assertNotIn('"continuous"', path.read_text())

    def test_claimed_card_not_imported(self):
        path = self.card()
        self.engine.claimed_ids.add('F1')
        self.assertFalse(planning.import_next(self.engine))
        self.assertNotIn('"continuous"', path.read_text())

    def test_claim_during_planning_prevents_write(self):
        path = self.card(scope='`tools/source*.py`')
        self.engine.config['enable_planning_model'] = True
        self.engine.reply = {'ok': True, 'text': json.dumps({'continuous': {'id': 'F1', 'title': '内部修复', 'depends': [], 'write': ['tools/source.py'], 'checks': [['python3', 'tools/scripts/check.py']], 'review_checks': [['python3', 'tools/scripts/check.py']]}})}
        self.engine.mutate = lambda: self.engine.claimed_ids.add('F1')
        self.assertFalse(planning.import_next(self.engine))
        self.assertNotIn('"continuous"', path.read_text())

    def test_release_card_not_imported(self):
        path = self.card(title='发布版本并重启正式服')
        self.assertFalse(planning.import_next(self.engine))
        self.assertNotIn('"continuous"', path.read_text())

    def test_shell_injection_rejected(self):
        path = self.card(command='python3 tools/scripts/check.py; touch pack/坏文件')
        self.assertFalse(planning.import_next(self.engine))
        self.assertNotIn('"continuous"', path.read_text())

    def test_same_input_does_not_repeat_model_call(self):
        self.card(scope='`tools/source*.py`')
        self.engine.config['enable_planning_model'] = True
        self.assertFalse(planning.import_next(self.engine))
        self.assertFalse(planning.import_next(self.engine))
        self.assertEqual(self.engine.calls, 1)

    def test_changed_input_allows_new_attempt(self):
        path = self.card(scope='`tools/source*.py`')
        self.engine.config['enable_planning_model'] = True
        planning.import_next(self.engine)
        path.write_text(path.read_text() + '\n新增具体线索\n')
        planning.import_next(self.engine)
        self.assertEqual(self.engine.calls, 2)

    def test_external_change_preserved(self):
        path = self.card(scope='`tools/source*.py`')
        self.engine.config['enable_planning_model'] = True
        spec = {'continuous': {'id': 'F1', 'title': '内部修复', 'depends': [], 'write': ['tools/source.py'],
                              'checks': [['python3', 'tools/scripts/check.py']], 'review_checks': [['python3', 'tools/scripts/check.py']]}}
        self.engine.reply = {'ok': True, 'text': json.dumps(spec)}
        self.engine.mutate = lambda: path.write_text(path.read_text() + '\n外部窗口修改\n')
        self.assertFalse(planning.import_next(self.engine))
        self.assertIn('外部窗口修改', path.read_text())
        self.assertNotIn('"continuous"', path.read_text())

    def test_planner_cannot_expand_scope(self):
        path = self.card()
        spec = {'id': 'F1', 'title': '内部修复', 'depends': [], 'write': ['pack/未授权.json'],
                'checks': [['python3', 'tools/scripts/check.py']], 'review_checks': [['python3', 'tools/scripts/check.py']]}
        with self.assertRaises(ValueError):
            planning.validate_spec(self.root, 'F1', path.read_text(), spec, 5)

    def test_planner_cannot_omit_original_check(self):
        path = self.card()
        spec = {'id': 'F1', 'title': '内部修复', 'depends': [], 'write': ['tools/source.py'],
                'checks': [['python3', 'tools/scripts/other.py']], 'review_checks': [['python3', 'tools/scripts/other.py']]}
        with self.assertRaises(ValueError):
            planning.validate_spec(self.root, 'F1', path.read_text(), spec, 5)

    def test_dependency_range_expansion(self):
        self.assertEqual(planning.dependencies('状态：⬜ ｜ 依赖：XH4–XH6、XH13 ｜ 要起测试服：是'), ['XH13', 'XH4', 'XH5', 'XH6'])

    def test_failed_candidate_does_not_hide_independent_card(self):
        self.card('F1', scope='`tools/source*.py`')
        path = self.card('F2')
        self.assertTrue(planning.import_next(self.engine))
        self.assertIn('"continuous"', path.read_text())

    def test_named_regressions_are_preserved(self):
        path = self.card()
        text = path.read_text().replace('反例通过。', '反例通过；回归 g4、g7a、t14。')
        spec = planning.deterministic_spec(self.root, 'F1', text, 5)
        self.assertIn(['tools/scripts/remote.sh', 'scenario', 'g7a'], spec['checks'])
        self.assertEqual(len(spec['checks']), 4)

    def test_stale_discovery_does_not_duplicate_import(self):
        path = self.card()
        self.assertTrue(planning.import_next(self.engine))
        self.assertFalse(planning.import_next(self.engine))
        self.assertEqual(path.read_text().count('"continuous"'), 1)


if __name__ == '__main__':
    unittest.main(verbosity=2)
