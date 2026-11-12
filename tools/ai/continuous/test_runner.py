#!/usr/bin/env python3
"""连续研发核心的隔离回归，模型与文件操作均使用临时项目。"""
import importlib.util
import json
from pathlib import Path
import tempfile
import subprocess
import sys
import time
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))

SPEC = importlib.util.spec_from_file_location('continuous_runner', Path(__file__).with_name('runner.py'))
runner = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(runner)


class RunnerTests(unittest.TestCase):
    def test_completed_dependency_does_not_complete_current_card(self):
        self.assertEqual(runner.card_state('状态：⬜ ｜ 依赖：P15 ✅静'), 'pending')

    def test_same_card_claimed_by_other_window_is_not_selected(self):
        self.task()
        (self.root / 'STATUS.md').write_text('- 执行者：\n  - F48 其他模型 11-12 21:00 tools/source.py\n- 断点：无\n')
        self.assertIsNone(self.engine().choose())

    def test_rejected_card_invalidates_completed_dependency(self):
        self.task()
        engine = self.engine()
        engine.run(max_tasks=1)
        path = self.root / 'docs/任务/F48-测试.md'
        path.write_text(path.read_text().replace('状态：✅', '状态：❌'))
        engine.refresh()
        self.assertNotIn('F48', engine.completed())

    def test_tool_error_does_not_switch_to_more_expensive_provider(self):
        self.task()
        self.config['worker_order'] = ['goat', 'codex']
        self.write_config()
        self.failure = lambda task, role: {'ok': False, 'classification': 'tool', 'error': '工具权限错误'}
        engine = self.engine()
        engine.run(max_tasks=1)
        self.assertTrue(all(provider == 'goat' for _, _, provider in self.calls))

    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / 'docs/任务').mkdir(parents=True)
        (self.root / 'tools/ai/continuous').mkdir(parents=True)
        (self.root / 'tools/source.py').write_text('old\n')
        (self.root / 'AGENTS.md').write_text('测试规则\n')
        (self.root / 'STATUS.md').write_text('- 执行者（测试）：\n- 断点：自动研发准备\n')
        (self.root / 'docs/任务/README.md').write_text('测试任务板\n')
        self.config = {'max_attempts': 3, 'max_calls_per_day': 40, 'idle_seconds': 0,
                       'worker_order': ['goat'], 'review_order': ['codex'], 'owner_claim': 'F47'}
        self.write_config()
        self.calls = []
        self.engines = []
        self.failure = None
        self.review_evidence = True
        self.review_mutation = False
        self.check_failure = False

    def tearDown(self):
        for engine in self.engines:
            engine.close()
        self.temp.cleanup()

    def write_config(self):
        (self.root / 'tools/ai/continuous/config.json').write_text(json.dumps(self.config))

    def task(self, identifier='F48', **overrides):
        task = {'id': identifier, 'title': '工具修复' + identifier, 'priority': 10, 'depends': [],
                'write': ['tools/source.py'], 'checks': [['python3', '-B', 'check.py']],
                'review_checks': [['python3', '-B', 'review.py']], 'risk': 'low', 'evidence_level': '静'}
        task.update(overrides)
        text = '# ' + identifier + ' 测试卡\n状态：⬜ ｜ 档位：只自检 ｜ 依赖：无\n'
        text += '```json\n' + json.dumps({'continuous': task}, ensure_ascii=False) + '\n```\n'
        text += '## 执行记录\n\n## 验收记录\n'
        (self.root / f'docs/任务/{identifier}-测试.md').write_text(text)
        return task

    def caller(self, root, task, role, writable, run_dir, config, progress):
        self.calls.append((task['id'], role, task.get('_provider')))
        progress({'model': role, 'message': '真实执行模拟'})
        if self.failure:
            result = self.failure(task, role)
            if result is not None:
                return result
        if role == 'worker':
            for name in writable:
                (root / name).write_text((root / name).read_text() + task['id'] + '\n')
            return {'ok': True, 'text': '真实修改并测试', 'model': 'DeepSeek', 'session_id': 'worker-session',
                    'usage': {'input_tokens': 3, 'output_tokens': 4}}
        if self.review_mutation:
            (root / 'tools/source.py').write_text('外部变化\n')
        command = ' '.join(task['review_checks'][0])
        result = {'verdict': 'pass', 'summary': '独立反例通过', 'checks_run': [command]}
        return {'ok': True, 'text': json.dumps(result), 'model': 'Codex', 'session_id': 'review-session',
                'commands': [command] if self.review_evidence else [], 'usage': {'input_tokens': 5, 'output_tokens': 6}}

    def checker(self, root, argv, writable, run_dir, timeout=300):
        return {'ok': not self.check_failure, 'output': '检查通过' if not self.check_failure else '已知反例失败',
                'returncode': 0 if not self.check_failure else 1}

    def engine(self):
        engine = runner.Engine(self.root, self.caller, self.checker, lambda seconds: None)
        self.engines.append(engine)
        engine.refresh()
        return engine

    def test_select_highest_ready_and_real_dependency_state(self):
        self.task('F48', priority=5)
        self.task('F49', priority=100, depends=['XH1'])
        (self.root / 'docs/任务/XH1-前置.md').write_text('# XH1\n状态：⬜\n历史记录✅\n')
        engine = self.engine()
        self.assertEqual(engine.choose()['id'], 'F48')
        (self.root / 'docs/任务/XH1-前置.md').write_text('# XH1\n状态：✅ 自检\n')
        engine.refresh()
        self.assertEqual(engine.choose()['id'], 'F49')

    def test_two_cards_complete_and_next_card_read(self):
        self.task('F48', priority=30)
        self.task('F49', priority=20, depends=['F48'])
        self.task('F50', priority=10, depends=['F49'])
        engine = self.engine()
        engine.run(max_tasks=2)
        self.assertEqual(engine.row('F48')['status'], 'done')
        self.assertEqual(engine.row('F49')['status'], 'done')
        self.assertEqual(engine.row('F50')['status'], 'pending')
        status = json.loads((engine.work / 'status.json').read_text())
        self.assertEqual(status['next_task'], 'F50')
        self.assertEqual([role for _, role, _ in self.calls], ['worker', 'reviewer', 'worker', 'reviewer'])
        engine.refresh()
        self.assertEqual(engine.choose()['id'], 'F50')
        report = json.loads((self.root / 'tools/reports/continuous/F48.json').read_text())
        self.assertNotEqual(report['before'], report['after'])
        self.assertNotEqual(report['worker_session'], report['reviewer_session'])

    def test_completed_card_never_reexecuted(self):
        self.task()
        engine = self.engine()
        engine.run(max_tasks=1)
        count = len(self.calls)
        engine.run(max_tasks=1)
        self.assertEqual(len(self.calls), count)

    def test_card_manually_completed_after_discovery_is_not_selected(self):
        self.task()
        engine = self.engine()
        path = self.root / 'docs/任务/F48-测试.md'
        path.write_text(path.read_text().replace('状态：⬜', '状态：✅'))
        engine.refresh()
        self.assertIsNone(engine.choose())
        self.assertNotIn('F48', engine.completed())
        self.assertEqual(self.calls, [])

    def manual_report(self, identifier='F48', **changes):
        task = self.engine().tasks[identifier]
        card = self.root / task['_card']
        card.write_text(card.read_text().replace('状态：⬜', '状态：✅'))
        source = self.root / 'tools/reports/original-independent.json'
        source.parent.mkdir(parents=True, exist_ok=True)
        source.write_text('{"独立复核":"通过，原始证据"}')
        report = {'schema': 'manual-adoption-v1', 'id': identifier, 'outcome': '人工独立验收导入',
                  'after': {name: runner.digest(self.root / name) for name in task['_paths']},
                  'reviewer_identity': '独立复核会话', 'worker_identity': '原执行会话',
                  'review': {'verdict': 'pass', 'summary': '独立亲跑锁定反例'},
                  'checks': [{'argv': argv, 'ok': True, 'returncode': 0, 'output': '亲跑通过'} for argv in task['checks']],
                  'review_commands': [' '.join(argv) for argv in task['review_checks']],
                  'source_evidence': [{'path': str(source.relative_to(self.root)), 'sha256': runner.digest(source)}]}
        report.update(changes)
        path = self.root / f'tools/reports/continuous/manual-adoption-{identifier}.json'
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(json.dumps(report))
        return str(path.relative_to(self.root))

    def test_manual_adoption_releases_stale_snapshot_and_selects_next_card(self):
        self.task('F48')
        self.task('F49', depends=['F48'])
        engine = self.engine()
        task = engine.tasks['F48']
        folder, _ = engine.snapshot(task, 'before')
        engine.set_state('F48', 'interrupted', snapshot=str(folder))
        report = self.manual_report()
        engine.refresh()
        self.assertIsNone(engine.choose())
        engine.adopt_manual(report)
        self.assertIn('F48', engine.completed())
        self.assertEqual(engine.choose()['id'], 'F49')
        self.assertEqual(self.calls, [])
        self.assertEqual(engine.row('F48')['snapshot'], str(folder))

    def test_manual_green_tick_on_first_discovery_does_not_unlock_dependency(self):
        self.task('F48')
        path = self.root / 'docs/任务/F48-测试.md'
        path.write_text(path.read_text().replace('状态：⬜', '状态：✅'))
        self.task('F49', depends=['F48'])
        engine = self.engine()
        self.assertNotIn('F48', engine.completed())
        self.assertIsNone(engine.choose())

    def test_manual_adoption_rejects_hash_drift_or_missing_commands(self):
        self.task()
        report = self.manual_report()
        engine = self.engine()
        (self.root / 'tools/source.py').write_text('外部新变化')
        with self.assertRaisesRegex(ValueError, '源码已变化'):
            engine.adopt_manual(report)
        report = self.manual_report(review_commands=[])
        engine.refresh()
        with self.assertRaisesRegex(ValueError, '亲跑'):
            engine.adopt_manual(report)
        self.assertNotIn('F48', engine.completed())

    def test_manual_adoption_rejects_changed_original_evidence_and_same_reviewer(self):
        self.task()
        report = self.manual_report()
        engine = self.engine()
        (self.root / 'tools/reports/original-independent.json').write_text('证据外部变化')
        with self.assertRaisesRegex(ValueError, '原始验收证据'):
            engine.adopt_manual(report)
        report = self.manual_report(reviewer_identity='原执行会话')
        engine.refresh()
        with self.assertRaisesRegex(ValueError, '独立复核身份'):
            engine.adopt_manual(report)

    def test_independent_discovery_requires_bound_manual_evidence(self):
        self.task('F49', depends=['XH1'])
        (self.root / 'docs/任务/XH1-前置.md').write_text('# XH1\n状态：✅ ｜ 档位：独立\n')
        engine = self.engine()
        self.assertNotIn('XH1', engine.completed())
        self.assertIsNone(engine.choose())

    def test_independent_manual_import_unlocks_only_while_hash_and_card_match(self):
        self.task()
        report_path = self.manual_report()
        original = self.root / 'docs/任务/F48-测试.md'
        original.write_text('# F48\n状态：✅ ｜ 档位：独立\n')
        report_file = self.root / report_path
        report = json.loads(report_file.read_text())
        report['required_checks'] = [report['checks'][0]['argv']]
        report['required_review_checks'] = [['python3', '-B', 'review.py']]
        report_file.write_text(json.dumps(report))
        self.task('F49', depends=['F48'])
        engine = self.engine()
        engine.adopt_manual(report_path)
        self.assertIn('F48', engine.completed())
        self.assertEqual(engine.choose()['id'], 'F49')
        (self.root / 'tools/source.py').write_text('源码更新，原通过不再适用')
        self.assertNotIn('F48', engine.completed())
        self.assertIsNone(engine.choose())
        original.write_text('# F48\n状态：❌ ｜ 档位：独立\n')
        engine.refresh()
        self.assertNotIn('F48', engine.completed())

    def test_status_snapshot_without_lock_is_not_running(self):
        engine = self.engine()
        engine.publish('运行中')
        status = runner.read_status(self.root)
        self.assertFalse(status['runner_lock_held'])
        self.assertTrue(status['snapshot_stale'])
        self.assertEqual(status['status'], '后台未运行，显示最后快照')
        self.assertTrue(engine.lock())
        self.assertTrue(runner.read_status(self.root)['runner_lock_held'])

    def test_reviewer_self_report_alone_is_rejected(self):
        self.task()
        self.review_evidence = False
        engine = self.engine()
        engine.run(max_tasks=1)
        self.assertEqual(engine.row('F48')['status'], 'blocked')
        self.assertEqual(engine.row('F48')['attempts'], 3)
        self.assertFalse((self.root / 'tools/reports/continuous/F48.json').exists())

    def test_reviewer_source_mutation_preserved_and_not_accepted(self):
        self.task()
        self.review_mutation = True
        engine = self.engine()
        engine.run(max_tasks=1)
        self.assertEqual(engine.row('F48')['status'], 'blocked')
        self.assertIn('源码发生变化', engine.row('F48')['summary'])
        self.assertEqual((self.root / 'tools/source.py').read_text(), '外部变化\n')

    def test_failure_limited_and_independent_task_continues(self):
        self.task('F48', priority=30)
        self.task('F49', priority=20, write=['tools/other.py'])
        (self.root / 'tools/other.py').write_text('other\n')
        self.failure = lambda task, role: ({'ok': False, 'classification': 'task', 'error': '固定失败'}
                                           if task['id'] == 'F48' else None)
        engine = self.engine()
        engine.run(max_tasks=2)
        self.assertEqual(engine.row('F48')['status'], 'blocked')
        self.assertEqual(engine.row('F48')['attempts'], 3)
        self.assertEqual(engine.row('F49')['status'], 'done')
        self.assertIsNone(engine.choose())

    def test_partial_failure_blocks_overlapping_task(self):
        self.task('F48', priority=30)
        self.task('F49', priority=20)
        engine = self.engine()
        first = engine.choose()
        folder, _ = engine.snapshot(first, 'before')
        engine.set_state('F48', 'blocked', '已有部分修改', snapshot=str(folder), fingerprint=engine.fingerprint(first))
        self.assertIsNone(engine.choose())

    def test_budget_persists_across_resume(self):
        self.task()
        self.config['max_calls_per_day'] = 1
        self.write_config()
        engine = self.engine()
        engine.run(max_tasks=1)
        self.assertEqual(engine.row('F48')['status'], 'blocked')
        self.assertEqual(len(self.calls), 1)
        self.assertIsNotNone(engine.row('F48')['retry_after'])
        second = self.engine()
        second.run(max_tasks=1)
        self.assertEqual(len(self.calls), 1)
        self.assertFalse(second.budget_available())

    def test_quota_switches_only_configured_provider(self):
        self.task()
        self.config['worker_order'] = ['goat', 'codex']
        self.write_config()
        self.failure = lambda task, role: ({'ok': False, 'classification': 'quota', 'error': '额度耗尽'}
                                           if role == 'worker' and task.get('_provider') == 'goat' else None)
        engine = self.engine()
        engine.run(max_tasks=1)
        self.assertEqual(engine.row('F48')['status'], 'done')
        self.assertEqual([provider for _, role, provider in self.calls if role == 'worker'], ['goat', 'codex'])

    def test_pause_mid_model_preserves_and_resume_uses_same_snapshot(self):
        self.task()
        def pause(task, role):
            runner.write_control(self.root, 'pause')
            raise InterruptedError('用户暂停')
        self.failure = pause
        engine = self.engine()
        engine.process(engine.choose())
        self.assertEqual(engine.row('F48')['status'], 'interrupted')
        snapshot = engine.row('F48')['snapshot']
        self.failure = None
        runner.write_control(self.root, 'run')
        engine.run(max_tasks=1)
        self.assertEqual(engine.row('F48')['status'], 'done')
        self.assertEqual(engine.row('F48')['snapshot'], snapshot)

    def test_recover_interrupted_does_not_drop_partial(self):
        self.task()
        engine = self.engine()
        task = engine.choose()
        snapshot, _ = engine.snapshot(task, 'before')
        engine.set_state('F48', 'running', snapshot=str(snapshot), pid=999999)
        (self.root / 'tools/source.py').write_text('保留现场\n')
        engine.recover()
        self.assertEqual(engine.row('F48')['status'], 'interrupted')
        self.assertEqual((self.root / 'tools/source.py').read_text(), '保留现场\n')

    def test_checks_failure_never_calls_reviewer(self):
        self.task()
        self.check_failure = True
        engine = self.engine()
        engine.run(max_tasks=1)
        self.assertEqual(engine.row('F48')['status'], 'blocked')
        self.assertEqual([role for _, role, _ in self.calls], ['worker'] * 3)

    def test_lock_prevents_second_writer(self):
        one = self.engine()
        two = self.engine()
        self.assertTrue(one.lock())
        self.assertFalse(two.lock())

    def test_outside_path_rejected(self):
        for path in ['../outside', '/tmp/outside', 'ops/deploy.sh', '.git/config', 'test-server/world']:
            with self.assertRaises(ValueError):
                runner.owned_paths(self.root, [path])
        (self.root / 'tools/escape').symlink_to('/tmp')
        with self.assertRaises(ValueError):
            runner.owned_paths(self.root, ['tools/escape/anything'])

    def test_task_card_external_change_is_preserved(self):
        self.task()
        engine = self.engine()
        task = engine.choose()
        path = self.root / task['_card']
        path.write_text(path.read_text() + '\n其他窗口追加\n')
        engine.process(task)
        self.assertEqual(engine.row('F48')['status'], 'blocked')
        self.assertIn('其他窗口追加', path.read_text())
        self.assertEqual(self.calls, [])

    def test_claim_scope_overlap(self):
        self.task()
        (self.root / 'STATUS.md').write_text('- 执行者：\n  - XH1 Codex 11-12 21:00 tools/source.py\n- 断点：\n')
        engine = self.engine()
        self.assertIsNone(engine.choose())

    def test_claim_scope_in_manifest_blocks_overlap(self):
        self.task()
        (self.root / 'work/xh1').mkdir(parents=True)
        (self.root / 'work/xh1/hashes.json').write_text(json.dumps({'tools/source.py': 'abc'}))
        (self.root / 'STATUS.md').write_text('- 执行者：\n  - XH1 Codex 完整文件范围见work/xh1/hashes.json。\n- 断点：\n')
        self.assertIsNone(self.engine().choose())

    def test_unreadable_claim_manifest_fails_closed(self):
        self.task()
        (self.root / 'STATUS.md').write_text('- 执行者：\n  - XH1 Codex 完整文件范围见work/xh1/hashes.json。\n- 断点：\n')
        self.assertIsNone(self.engine().choose())

    def test_nonoverlapping_claim_manifest_allows_task(self):
        self.task()
        (self.root / 'work/xh1').mkdir(parents=True)
        (self.root / 'work/xh1/hashes.json').write_text(json.dumps({'tools/other.py': 'abc'}))
        (self.root / 'STATUS.md').write_text('- 执行者：\n  - XH1 Codex 完整文件范围见work/xh1/hashes.json。\n- 断点：\n')
        self.assertEqual(self.engine().choose()['id'], 'F48')

    def test_atomic_text_refuses_changed_file(self):
        path = self.root / 'tools/source.py'
        before = runner.digest(path)
        path.write_text('别的窗口\n')
        with self.assertRaises(RuntimeError):
            runner.atomic_text(path, '覆盖\n', before)
        self.assertEqual(path.read_text(), '别的窗口\n')

    def test_external_source_link_never_read_or_accepted(self):
        self.task()
        engine = self.engine()
        task = engine.choose()
        source = self.root / 'tools/source.py'
        source.unlink()
        source.symlink_to('/etc/hosts')
        self.assertEqual(engine.file_hashes(task)['tools/source.py'], '外部链接，拒绝读取')
        with self.assertRaises(RuntimeError):
            engine.snapshot(task, 'before')
        engine.block(task, '外部链接')
        self.assertEqual(engine.row('F48')['status'], 'blocked')

    def test_daily_tokens_reserve_unknown_interrupted_usage(self):
        self.task()
        self.config.update(max_tokens_per_day=200, max_tokens_per_call=100)
        self.write_config()
        engine = self.engine()
        engine.db.execute("INSERT INTO calls(at,task,role,status,reserved_tokens) VALUES(?,?,?,?,?)",
                          (runner.now(), 'F48', 'worker', 'interrupted', 150))
        engine.db.commit()
        self.assertFalse(engine.budget_available())
        self.assertIn('未知用量', engine.budget_reason())
        engine.db.execute("UPDATE calls SET usage=?", (json.dumps({'input_tokens': 5, 'output_tokens': 5}),))
        engine.db.commit()
        self.assertTrue(engine.budget_available())

    def test_live_original_call_prevents_duplicate_execution(self):
        self.task()
        engine = self.engine()
        folder = engine.work / 'runs/test/F48/attempt-1/worker/1'
        folder.mkdir(parents=True)
        process = subprocess.Popen([sys.executable, '-c', 'import time; time.sleep(10)'], start_new_session=True)
        try:
            started = subprocess.run(['/bin/ps', '-p', str(process.pid), '-o', 'lstart='],
                                     capture_output=True, text=True).stdout.strip()
            command = subprocess.run(['/bin/ps', '-p', str(process.pid), '-o', 'command='],
                                     capture_output=True, text=True).stdout.strip()
            metadata = {'pid': process.pid, 'started': time.time(), 'process_started': started,
                        'command_hash': runner.hashlib.sha256(command.encode()).hexdigest()}
            (folder / 'process.json').write_text(json.dumps(metadata))
            engine.set_state('F48', 'running', run_dir=str(engine.work / 'runs/test/F48'))
            engine.recover()
            self.assertEqual(engine.row('F48')['status'], 'blocked')
            self.assertIsNone(engine.choose())
            self.assertEqual(self.calls, [])
            metadata['process_started'] = '不属于本调用的旧PID'
            (folder / 'process.json').write_text(json.dumps(metadata))
            self.assertEqual(engine.live_call(engine.row('F48')), '')
        finally:
            process.terminate()
            process.wait(timeout=5)

    def test_unknown_usage_is_visible_and_counts_call(self):
        self.task()
        engine = self.engine()
        engine.db.execute("INSERT INTO calls(at,task,role,model,status) VALUES(?,?,?,?,?)",
                          (runner.now(), 'F48', 'worker', '未知模型', 'interrupted'))
        engine.db.commit()
        payload = engine.publish()
        self.assertEqual(payload['usage'][0]['calls'], 1)
        self.assertEqual(payload['usage'][0]['unknown_usage_calls'], 1)
        self.assertIsNone(payload['usage'][0]['cost_usd'])


if __name__ == '__main__':
    unittest.main()
