#!/usr/bin/env python3
"""索引防复发检查：临时文档验证过期、断链、超限和限量读取，不接触游戏。"""
from contextlib import redirect_stdout
import importlib.util
import io
from pathlib import Path
import tempfile
import unittest

SPEC = importlib.util.spec_from_file_location('docs_index', Path(__file__).with_name('docs_index.py'))
INDEX = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(INDEX)


class DocsIndexTest(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory(prefix='xh-doc-index-')
        self.addCleanup(directory.cleanup)
        old_root = INDEX.ROOT
        self.addCleanup(setattr, INDEX, 'ROOT', old_root)
        INDEX.ROOT = self.root = Path(directory.name).resolve()
        for name in list(INDEX.LIMITS) + ['ACCEPTANCE.md', 'docs/设计标准.md']:
            self.write(name, '# 测试入口\n')
        self.write('CLAUDE.md', '@AGENTS.md\n')
        self.write('docs/运维手册.md', '# 手册\n\n## 21. 测试机\nline1\nline2\n'
                   '### 21.1 第二台\nchild\n## 22. 下一节\nnot-in-section\n')
        self.run_quiet(INDEX.build)

    def write(self, name, text):
        path = self.root / name
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(text, encoding='utf-8')

    def run_quiet(self, function, *args, **kwargs):
        output = io.StringIO()
        with redirect_stdout(output):
            result = function(*args, **kwargs)
        return result, output.getvalue()

    def test_fresh_index_passes_and_does_not_rewrite_on_check(self):
        path = self.root / INDEX.CATALOG
        before = path.stat().st_mtime_ns
        self.assertEqual(self.run_quiet(INDEX.check)[0], 0)
        self.assertEqual(path.stat().st_mtime_ns, before)

    def test_edit_add_and_delete_are_detected(self):
        self.write('STATUS.md', '# 已变化\n')
        self.assertIn('索引过期', self.run_quiet(INDEX.check)[1])
        self.run_quiet(INDEX.build)
        self.write('docs/新增.md', '# 新增\n')
        self.assertEqual(self.run_quiet(INDEX.check)[0], 1)
        self.run_quiet(INDEX.build)
        (self.root / 'docs/新增.md').unlink()
        self.assertEqual(self.run_quiet(INDEX.check)[0], 1)

    def test_byte_limit_cannot_be_hidden_by_rebuilding_index(self):
        self.write('STATUS.md', '中' * 900)
        self.run_quiet(INDEX.build)
        code, output = self.run_quiet(INDEX.check)
        self.assertEqual(code, 1)
        self.assertIn('STATUS.md 超限：2700 > 2500', output)

    def test_bad_local_link_is_reported(self):
        self.write('README.md', '# 入口\n[丢失](docs/不存在.md)\n')
        self.run_quiet(INDEX.build)
        self.assertIn('断链', self.run_quiet(INDEX.check)[1])

    def test_chapter_link_and_fenced_example(self):
        self.write('README.md', '# 入口\n[测试](docs/运维手册.md#21-测试机)\n'
                   '```md\n[示例](missing.md)\n```\n')
        self.run_quiet(INDEX.build)
        self.assertEqual(self.run_quiet(INDEX.check)[0], 0)
        self.write('README.md', '# 入口\n[错误节](docs/运维手册.md#不存在)\n')
        self.run_quiet(INDEX.build)
        self.assertIn('章节不存在', self.run_quiet(INDEX.check)[1])

    def test_extra_auto_import_is_rejected(self):
        self.write('CLAUDE.md', '@AGENTS.md\n@docs/历史/大文件.md\n')
        self.run_quiet(INDEX.build)
        self.assertIn('只能自动导入', self.run_quiet(INDEX.check)[1])

    def test_numbered_section_selects_parent_and_includes_child(self):
        _, output = self.run_quiet(INDEX.read, 'docs/运维手册.md', section='21')
        self.assertIn('child', output)
        self.assertNotIn('not-in-section', output)
        _, short = self.run_quiet(INDEX.read, 'docs/运维手册.md', section='21', lines=2)
        self.assertIn('续读 --start 5', short)
        self.assertNotIn('child', short)

    def test_fenced_headers_are_not_indexed(self):
        self.assertEqual([h['title'] for h in INDEX.headings('# 真标题\n```md\n# 示例\n```\n')], ['真标题'])

    def test_read_cannot_escape_document_scope(self):
        self.write('pack/private.txt', '不应读到')
        with self.assertRaisesRegex(ValueError, '只允许读取'):
            INDEX.read('pack/private.txt')

    def test_search_warns_when_new_file_would_be_missed(self):
        self.write('docs/新任务.md', '# 尚未编入目录的标题\n')
        _, output = self.run_quiet(INDEX.find, '新任务')
        self.assertIn('搜索可能遗漏新文件', output)

    def test_task_board_growth_is_detected(self):
        self.write('docs/任务/README.md', '# 当前板\n' + '| [F1](F1.md) | 🔄 |\n' * 9)
        self.run_quiet(INDEX.build)
        self.assertIn('上限8', self.run_quiet(INDEX.check)[1])


if __name__ == '__main__':
    unittest.main(verbosity=2)
