#!/usr/bin/env python3
"""管理视图反例：失败、缺证、哈希漂移与旧版部署不得变成新版通过。"""
import contextlib
import fcntl
import hashlib
import importlib.util
import json
import re
from pathlib import Path
import tempfile
import time
import unittest

spec = importlib.util.spec_from_file_location('management', Path(__file__).with_name('manage.py'))
m = importlib.util.module_from_spec(spec)
spec.loader.exec_module(m)


class EvidenceTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)

    def tearDown(self):
        self.tmp.cleanup()

    def put(self, path, text):
        p = self.root / path
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text)
        return p

    def row(self, status='待验证'):
        return {'需求ID': 'TIER-001', '当前状态': status}

    def test_empty_phase_is_not_a_pass(self):
        self.assertEqual(m.scenario_outcome({'phases': {}})['outcome'], '无断言')

    def test_any_earlier_failure_wins_over_later_pass(self):
        r = m.scenario_outcome({'phases': {'run': {'checks': {'早期失败': False}},
                                         'check': {'checks': {'末尾通过': True}}}})
        self.assertEqual(r['outcome'], '失败')

    def test_phase_error_with_all_green_checks_is_failure(self):
        self.assertEqual(m.scenario_outcome({'phases': {'a': {'checks': {'通过': True}, 'error': '异常'}}})['outcome'], '失败')

    def test_truthy_string_is_not_a_boolean_pass(self):
        self.assertEqual(m.scenario_outcome({'phases': {'a': {'checks': {'假通过': 'true'}}}})['outcome'], '失败')

    def test_original_scenario_dict_format_is_supported(self):
        r = m.scenario_outcome({'phases': {'a': {'checks': {'真动作': True}, 'error': ''}}})
        self.assertEqual((r['outcome'], r['assertions']), ('通过', 1))

    def test_missing_evidence_is_not_success(self):
        self.assertEqual(m.report_info(self.root, 'tools/reports/missing.json')['outcome'], '证据缺失')

    def test_final_hash_drift_is_visible(self):
        p = self.put('pack/test.js', '新内容')
        r = {'源文件SHA256': {'pack/test.js': hashlib.sha256(b'old').hexdigest()}}
        self.assertFalse(m.check_hashes(self.root, r)[0]['matches'])

    def test_before_or_inputs_hash_is_not_current_verification(self):
        self.put('pack/test.js', '新内容')
        r = {'before': {'pack/test.js': '0' * 64}, 'inputs': {'pack/test.js': '0' * 64}}
        self.assertEqual(m.check_hashes(self.root, r), [])

    def test_report_claim_does_not_override_failed_check(self):
        self.put('tools/reports/test.json', json.dumps({'outcome': '技术验收通过', 'checks': [{'ok': False}]}))
        self.assertEqual(m.report_info(self.root, 'tools/reports/test.json')['outcome'], '失败')

    def test_failed_independent_review_is_failure(self):
        self.put('tools/reports/test.json', json.dumps({'outcome': '技术验收通过', 'review': {'verdict': 'fail'}}))
        self.assertEqual(m.report_info(self.root, 'tools/reports/test.json')['outcome'], '失败')

    def test_completed_task_does_not_complete_parent(self):
        state, full = m.requirement_state(self.row(), [{'declared_status': '已验收', 'reports': []}], [])
        self.assertEqual((state, full), ('开发中', False))

    def test_manual_green_matrix_requires_exact_requirement_coverage(self):
        report = {'exists': True, 'outcome': '技术验收通过', 'hashes': [{'matches': True}]}
        t = {'declared_status': '已验收', 'reports': [report]}
        self.assertFalse(m.requirement_state(self.row('实测通过'), [t], [])[1])

    def test_explicit_full_proof_can_be_verified(self):
        proof = {'coverage': 'full', 'outcome': 'pass', 'environment': 'isolated', 'checks': ['真实动作'], 'evidence_level': '对'}
        report = {'exists': True, 'outcome': '技术验收通过', 'hashes': [{'matches': True}], 'checks_verified': True, 'requirement_coverage': {'TIER-001': proof}}
        t = {'declared_status': '已验收', 'reports': [report]}
        self.assertEqual(m.requirement_state(self.row('实测通过'), [t], []), ('实测通过', True))
        self.assertNotEqual(m.requirement_state(self.row('已上线'), [t], [])[0], '已上线')
        self.assertFalse(m.requirement_state(self.row('实测通过'), [t], [{'full_verified': False}])[1])

    def test_negative_pass_word_cannot_green_requirement(self):
        proof = {'coverage': 'full', 'outcome': 'pass', 'environment': 'isolated', 'checks': ['test'], 'evidence_level': '对'}
        for outcome in ['未通过', '不通过', '尚未通过', '技术验收未通过']:
            report = {'exists': True, 'outcome': outcome, 'hashes': [{'matches': True}], 'requirement_coverage': {'TIER-001': proof}}
            self.assertFalse(m.requirement_state(self.row('实测通过'), [{'declared_status': '已验收', 'reports': [report]}], [])[1])

    def test_fake_deployment_reference_is_rejected(self):
        self.put('pack/test.js', 'source')
        hashes = [{'path': 'pack/test.js', 'actual': 'f'*64, 'matches': True}]
        self.assertFalse(m.deployment_proof(self.root, {'deployment_evidence': 'tools/reports/missing.json', 'deployed_source_hash': 'fake'}, hashes))

    def test_boolean_and_passed_false_checks_are_failures(self):
        for checks in [{'错误': False}, [{'passed': False}], [{'ok': True, 'returncode': 2}]]:
            self.put('tools/reports/test.json', json.dumps({'outcome': '通过', 'checks': checks}))
            self.assertEqual(m.report_info(self.root, 'tools/reports/test.json')['outcome'], '失败')

    def test_failed_deployment_even_with_matching_hashes_is_rejected(self):
        p = self.put('pack/test.js', 'source')
        sources = {'pack/test.js': m.sha(p)}
        binding = hashlib.sha256(json.dumps(sources, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
        self.put('tools/reports/deploy.json', json.dumps({'outcome': '通过', 'environment': 'production', 'version': '1',
            'source_hashes': sources, 'deployed_source_hash': binding, 'checks': [{'ok': False}]}))
        proof = {'deployment_evidence': 'tools/reports/deploy.json', 'version': '1', 'deployed_source_hash': binding}
        self.assertFalse(m.deployment_proof(self.root, proof, [{'path': 'pack/test.js', 'actual': m.sha(p), 'matches': True}]))

    def test_static_pass_and_failed_runtime_cannot_combine(self):
        self.put('tools/reports/runtime.json', json.dumps({'phases': {'run': {'checks': {'断言': False}}}}))
        self.put('tools/reports/static.json', json.dumps({'outcome': '通过', 'evidence_level': '静'}))
        self.put('docs/任务/F99-反例.md', '# F99\n状态：✅\n## 执行记录\n`tools/reports/runtime.json`\n`tools/reports/static.json`')
        self.assertEqual(m.scan_tasks(self.root)[0]['evidence_status'], '静检证据')

    def test_old_version_release_without_evidence_cannot_green_new_design(self):
        self.assertEqual(m.requirement_state(self.row('已上线'), [], []), ('未开发', False))

    def test_missing_implementation_does_not_count_as_exists(self):
        self.assertFalse(m.reference(self.root, 'pack/absent.js')['exists'])

    def test_outside_symlink_cannot_be_read(self):
        (self.root / 'outside').symlink_to('/etc')
        self.assertIsNone(m.safe_path(self.root, 'outside/passwd'))
        self.assertIsNone(m.safe_path(self.root, '../secret'))
        self.assertIsNone(m.safe_path(self.root, '/etc/passwd'))

    def test_stale_pid_is_not_running(self):
        self.put('work/continuous/runner.lock', '999999')
        self.put('work/continuous/status.json', json.dumps({'status': '运行中', 'current_task': 'F49'}))
        r = m.runner_state(self.root)
        self.assertEqual(r['live'], '未运行')
        self.assertEqual(r['current_task'], '')

    def test_real_file_lock_is_running(self):
        p = self.put('work/continuous/runner.lock', '123')
        with p.open() as handle:
            fcntl.flock(handle, fcntl.LOCK_EX)
            self.assertEqual(m.runner_state(self.root)['live'], '运行中')

    def test_card_state_only_reads_status_not_history(self):
        self.assertEqual(m.status_of('# X\n状态：⬜ ｜ 依赖：XH1 ✅\n\n## 历史\n✅')[0], '未开发')

    def test_real_file_change_changes_watch_fingerprint(self):
        p = self.put('docs/任务/F99-反例.md', '状态：🔄')
        before = m.fingerprint(self.root)
        p.write_text('状态：✅ 自检通过')
        self.assertNotEqual(before, m.fingerprint(self.root))


    def archived_card(self, history='## 执行记录\n历史失败与未测保留\n', preview=None, suffix=''):
        archive = self.put('docs/任务/历史记录/F99-反例.md', history)
        preview = preview or '## 执行记录\n历史详见[完整记录](历史记录/F99-反例.md)。\n'
        block = ('<!-- task-record-archive path="历史记录/F99-反例.md" sha256="' + m.sha(archive) + '" -->\n'
                 + preview + '<!-- /task-record-archive -->')
        card = self.put('docs/任务/F99-反例.md', '# F99\n状态：✅\n\n' + block + suffix)
        return card, archive

    def test_archive_expansion_exact_and_preview_not_evidence(self):
        history = '## 执行记录\n`tools/reports/original.json`\n失败不删除。\n'
        card, archive = self.archived_card(history, '## 执行记录\n假预览 `tools/reports/fake.json`\n')
        text, refs = m.read_task_document(self.root, card)
        self.assertEqual(text, '# F99\n状态：✅\n\n' + history)
        self.assertEqual(m.mentions(text), ['tools/reports/original.json'])
        self.assertEqual(refs[0]['sha256'], m.sha(archive))
        self.assertEqual(refs[0]['path'], 'docs/任务/历史记录/F99-反例.md')

    def test_archive_scan_keeps_status_evidence_hashes_and_execution(self):
        source = self.put('pack/test.js', '源')
        self.put('tools/reports/original.json', json.dumps({'outcome': '通过', 'evidence_level': '静',
                 'source_hashes': {'pack/test.js': m.sha(source)}}))
        prefix = '# F99\n状态：✅\n\n'
        history = '## 执行记录\n`pack/test.js`\n`tools/reports/original.json`\n'
        self.put('docs/任务/F99-反例.md', prefix + history)
        before = m.scan_tasks(self.root)[0]
        card, _ = self.archived_card(history)
        after = m.scan_tasks(self.root)[0]
        for key in ('id', 'title', 'path', 'declared_status', 'declared_text', 'header',
                    'evidence_status', 'implementation', 'reports', 'hash_checks',
                    'stale', 'historical_failures', 'has_execution', 'missing_references'):
            self.assertEqual(before[key], after[key], key)
        self.assertEqual(after['sha256'], m.sha(card))
        self.assertEqual(after['effective_sha256'], hashlib.sha256((prefix + history).encode()).hexdigest())
        self.assertEqual(len(m.scan_tasks(self.root)), 1)

    def test_archive_keeps_new_records_after_block(self):
        suffix = '\n## 后续验收记录\n未测客户端\n'
        card, _ = self.archived_card(suffix=suffix)
        self.assertTrue(m.read_task_document(self.root, card)[0].endswith(suffix))

    def test_archive_missing_and_hash_mismatch_fail_scan(self):
        card, archive = self.archived_card()
        archive.write_text('## 执行记录\n被改动\n')
        with self.assertRaisesRegex(ValueError, '哈希不符'):
            m.scan_tasks(self.root)
        archive.unlink()
        with self.assertRaisesRegex(ValueError, '缺失'):
            m.scan_tasks(self.root)

    def test_archive_rejects_paths_outside_designated_folder(self):
        card, _ = self.archived_card()
        base = card.read_text()
        for path in ('../secret.md', '/tmp/secret.md', '历史记录/../secret.md',
                     '其他/secret.md', '历史记录/sub/secret.md', '历史记录/secret.txt',
                     '历史记录\\\\secret.md'):
            card.write_text(base.replace('历史记录/F99-反例.md', path))
            with self.subTest(path=path), self.assertRaises(ValueError):
                m.read_task_document(self.root, card)

    def test_archive_rejects_file_and_folder_symlinks(self):
        card, archive = self.archived_card()
        copy = self.put('copy.md', archive.read_text())
        archive.unlink()
        archive.symlink_to(copy)
        with self.assertRaisesRegex(ValueError, '符号链接'):
            m.read_task_document(self.root, card)
        archive.unlink()
        archive.parent.rmdir()
        other = self.root / 'other'
        other.mkdir()
        (other / archive.name).write_text(copy.read_text())
        archive.parent.symlink_to(other, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, '符号链接'):
            m.read_task_document(self.root, card)

    def test_archive_rejects_nested_duplicate_and_malformed_markers(self):
        nested = '## 执行记录\n<!-- task-record-archive path="历史记录/x.md" sha256="' + '0'*64 + '" -->\n'
        card, _ = self.archived_card(nested)
        with self.assertRaisesRegex(ValueError, '嵌套'):
            m.read_task_document(self.root, card)
        card, _ = self.archived_card()
        base = card.read_text()
        for text in (base + '\n' + base, base.replace('<!-- /task-record-archive -->', ''),
                     base.replace('sha256="', 'hash="'),
                     base.replace('<!-- ', '<!--\n')):
            card.write_text(text)
            with self.assertRaisesRegex(ValueError, '标记'):
                m.read_task_document(self.root, card)

    def test_archive_rejects_invalid_body_and_encoding(self):
        card, archive = self.archived_card('不是执行记录\n')
        with self.assertRaisesRegex(ValueError, '正文'):
            m.read_task_document(self.root, card)
        archive.write_bytes(bytes([255]))
        text = card.read_text()
        text = text.replace(re.search(r'sha256="([a-f0-9]+)"', text).group(1), m.sha(archive))
        card.write_text(text)
        with self.assertRaisesRegex(ValueError, '不可读'):
            m.read_task_document(self.root, card)


    def indent_archive_markers(self, card, indent):
        card.write_text(re.sub(r'(?m)^(<!-- /?task-record-archive\b)',
                               lambda match: indent + match.group(1), card.read_text()))

    def test_indented_archive_markers_missing_file_fail(self):
        for indent in (' ', '   ', '\t', ' \t'):
            with self.subTest(indent=repr(indent)):
                card, archive = self.archived_card()
                self.indent_archive_markers(card, indent)
                archive.unlink()
                with self.assertRaisesRegex(ValueError, '缺失'):
                    m.scan_tasks(self.root)

    def test_indented_archive_markers_wrong_sha_fail(self):
        for indent in (' ', '   ', '\t', ' \t'):
            with self.subTest(indent=repr(indent)):
                card, archive = self.archived_card()
                self.indent_archive_markers(card, indent)
                valid = card.read_text()
                card.write_text(valid.replace(m.sha(archive), '0' * 64))
                with self.assertRaisesRegex(ValueError, '哈希不符'):
                    m.scan_tasks(self.root)
                # Correct indented blocks must expand, not be ignored.
                card.write_text(valid)
                text, refs = m.read_task_document(self.root, card)
                self.assertEqual(text, '# F99\n状态：✅\n\n' + archive.read_text())
                self.assertEqual(len(refs), 1)

    def test_indented_nested_archive_markers_fail(self):
        for indent in (' ', '   ', '\t', ' \t'):
            nested = (indent + '<!-- task-record-archive path="历史记录/x.md" sha256="'
                      + '0' * 64 + '" -->\n' + indent + '<!-- /task-record-archive -->\n')
            with self.subTest(indent=repr(indent), location='archive'):
                card, _ = self.archived_card('## 执行记录\n' + nested)
                self.indent_archive_markers(card, indent)
                with self.assertRaisesRegex(ValueError, '嵌套'):
                    m.read_task_document(self.root, card)
            with self.subTest(indent=repr(indent), location='preview'):
                card, _ = self.archived_card(preview='## 执行记录\n' + nested)
                self.indent_archive_markers(card, indent)
                with self.assertRaisesRegex(ValueError, '标记'):
                    m.read_task_document(self.root, card)


    def test_archive_change_changes_watch_fingerprint(self):
        _, archive = self.archived_card()
        before = m.fingerprint(self.root)
        archive.write_text('## 执行记录\n新历史\n')
        self.assertNotEqual(before, m.fingerprint(self.root))



    def requirement_csv(self, assignment='F99', state='待验证'):
        return self.put('docs/改造/22-需求矩阵.csv',
                        '需求ID,父需求ID,类别,优先级,产品需求,玩家可理解的验收标准,当前状态,目标里程碑,主线归属,证据边界\n'
                        + 'REQ-001,,测试,P1,测试需求,真实验收,' + state + ',M1,' + assignment + ',保留边界\n')

    def test_duplicate_task_ids_are_explicit_not_last_wins(self):
        self.requirement_csv('F99', '实测通过')
        tasks = [{'id': 'F99', 'path': 'docs/任务/F99-旧.md', 'declared_status': '已验收',
                  'reports': [], 'implementation': []},
                 {'id': 'F99', 'path': 'docs/任务/F99-新.md', 'declared_status': '未开发',
                  'reports': [], 'implementation': []}]
        row = m.requirements(self.root, tasks)[0]
        self.assertEqual(row['status'], '待核验')
        self.assertFalse(row['full_verified'])
        self.assertEqual(row['ambiguous_tasks'], {'F99': [x['path'] for x in tasks]})
        self.assertEqual(row['unresolved_tasks'], ['F99'])
        self.assertEqual(row['reports'], [])
        reverse = m.requirements(self.root, list(reversed(tasks)))[0]
        self.assertEqual(row['status'], reverse['status'])
        self.assertFalse(reverse['full_verified'])

    def test_unique_task_ids_keep_existing_requirement_result(self):
        self.requirement_csv()
        task = {'id': 'F99', 'path': 'docs/任务/F99-唯一.md', 'declared_status': '已验收',
                'reports': [], 'implementation': []}
        row = m.requirements(self.root, [task])[0]
        self.assertEqual(row['status'], '开发中')
        self.assertFalse(row['full_verified'])
        self.assertEqual(row['ambiguous_tasks'], {})
        self.assertEqual(row['unresolved_tasks'], [])
        self.assertEqual(m.index_tasks([task])[0], {'F99': task})

    def test_ambiguous_completed_tasks_are_not_green(self):
        self.requirement_csv('F99', '实测通过')
        tasks = [{'id': 'F99', 'path': 'docs/任务/F99-a.md', 'declared_status': '已验收',
                  'reports': [], 'implementation': []},
                 {'id': 'F99', 'path': 'docs/任务/F99-b.md', 'declared_status': '已验收',
                  'reports': [], 'implementation': []}]
        row = m.requirements(self.root, tasks)[0]
        self.assertEqual((row['status'], row['full_verified']), ('待核验', False))

    def test_archive_rejects_symlinked_docs_ancestor(self):
        card, _ = self.archived_card()
        docs = self.root / 'docs'
        other = self.root / 'docs-copy'
        docs.rename(other)
        docs.symlink_to(other, target_is_directory=True)
        with self.assertRaisesRegex(ValueError, '符号链接'):
            m.read_task_document(self.root, card)



    def test_template_marks_f47_as_disabled_history(self):
        template = Path(m.__file__).with_name('template.html').read_text()
        self.assertIn('F47及旧dispatch已停用', template)
        self.assertIn('continuous只保留历史记录', template)
        self.assertNotIn('研发继续使用F47', template)
        self.assertIn('历史队列记录（非当前待办）', template)
        self.assertIn('存在同号历史卡，未自动选取', template)



class RepositoryChecks(unittest.TestCase):
    def test_canonical_requirement_parent_child_integrity(self):
        rows = m.requirements(m.ROOT, m.scan_tasks(m.ROOT))
        self.assertEqual(len(rows), 104)
        self.assertEqual(len({r['id'] for r in rows}), 104)
        self.assertEqual(sum(not r['parent'] for r in rows), 71)
        parents = {r['id'] for r in rows if not r['parent']}
        self.assertTrue(all(r['parent'] in parents for r in rows if r['parent']))
        self.assertTrue(all(not set(r['task_ids']).intersection(m.PHASES) for r in rows))

    def test_newline_and_script_injection_are_escaped_in_embedded_data(self):
        s = json.dumps({'text': '</script><script>bad()</script>\n中文'}, ensure_ascii=False).replace('<', '\\u003c')
        self.assertNotIn('</script>', s)
        self.assertEqual(json.loads(s)['text'].splitlines()[1], '中文')


if __name__ == '__main__':
    unittest.main(verbosity=2)
