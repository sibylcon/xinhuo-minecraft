"""P0故障协议与指标窗口反证，不启动Java。"""
import contextlib
import io
import json
from pathlib import Path
import tempfile
import types
import unittest
from unittest.mock import patch

import scenario
import seed_trial
import qa_m1_monitor as monitor


class StatusTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.addCleanup(self.tmp.cleanup)
        self.path = Path(self.tmp.name) / 'status.json'
        self.clock = 100.0
        self.timer = patch.object(scenario.time, 'monotonic', lambda: self.clock)
        self.timer.start()
        self.addCleanup(self.timer.stop)
        self.status = scenario.ScenarioStatus('current', self.path, required=True)
        self.status.activate()

    def write(self, state='running', sequence=1, run_id='current'):
        self.path.write_text(json.dumps({'version': 1, 'run_id': run_id,
                                        'sequence': sequence, 'state': state,
                                        'failure': {'message': 'first'}}))

    def test_stale_run_and_missing_heartbeat(self):
        self.write(run_id='old')
        self.assertIsNone(self.status.read())
        self.clock += 60
        self.assertEqual(self.status.read()['state'], 'failed')

    def test_deleted_heartbeat_and_first_failure_sticky(self):
        self.write()
        self.assertEqual(self.status.read()['state'], 'running')
        self.path.unlink()
        self.clock += 60
        first = self.status.read()
        self.write('failed', 2)
        self.assertEqual(self.status.read(), first)

    def test_partial_json_recovers_and_persistent_damage_fails(self):
        self.path.write_text('{')
        self.assertIsNone(self.status.read())
        self.clock += 1
        self.write()
        self.assertEqual(self.status.read()['state'], 'running')
        self.path.write_text('{')
        self.assertIsNone(self.status.read())
        self.clock += 2
        self.assertEqual(self.status.read()['state'], 'failed')

    def test_sequence_and_terminal_regression(self):
        self.write(sequence=5)
        self.status.read()
        self.write(sequence=4)
        self.assertEqual(self.status.read()['state'], 'failed')
        status = scenario.ScenarioStatus('current', self.path)
        self.write('completed', 6)
        self.assertEqual(status.read()['state'], 'completed')
        self.write('running', 7)
        self.assertEqual(status.read()['state'], 'failed')

    def test_legacy_absent_protocol_remains_compatible(self):
        status = scenario.ScenarioStatus('legacy', self.path)
        self.clock += 1000
        self.assertIsNone(status.read())

    def test_wait_stops_at_failure(self):
        self.write()
        outer = self
        class Console:
            def until(self, *args, **kwargs):
                outer.clock += 1
                outer.write('failed', 2)
                raise TimeoutError()
        found = scenario.wait_for_ticks(Console(), 900, self.status)
        self.assertEqual(found['failure']['message'], 'first')
        self.assertEqual(self.clock, 101)

    def test_command_wait_callback_interrupts_before_io(self):
        console = object.__new__(seed_trial.Console)
        console.text = ''
        def failed():
            raise RuntimeError('first')
        with self.assertRaisesRegex(RuntimeError, 'first'):
            console.until('unreachable', progress_callback=failed)


class RunnerTests(unittest.TestCase):
    def run_fixture(self, mode, protocol=True):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        root = Path(tmp.name)
        server = root / 'test-server'
        scripts = server / 'kubejs/server_scripts'
        props = server / 'server.properties'
        for sub in scenario.SYNC_DIRS:
            target = server / 'kubejs' / sub
            target.mkdir(parents=True)
            (target / 'original').write_text(sub)
        (server / 'baseline').mkdir()
        (server / 'baseline/level.dat').write_text('source-world')
        props.write_text('level-name=baseline\nonline-mode=true\n')
        (root / 'tools/scenarios').mkdir(parents=True)
        body = '// PHASES: run,wait:1,finish\n'
        if protocol:
            body += '// STATUS_PROTOCOL: 1\n'
        (root / 'tools/scenarios/probe.js').write_text(body)
        out = root / 'reports'
        status_path = server / 'kubejs/exported/scenario-status.json'
        result_path = server / 'kubejs/exported/scenario.json'
        status_path.parent.mkdir()
        commands = []
        class Console:
            def __init__(self, *args, **kwargs):
                self.proc = types.SimpleNamespace(poll=lambda: None if mode == 'stop_failure' else 0)
            def until(self, pattern, **kwargs):
                if mode == 'startup_failure':
                    raise RuntimeError('boot failed')
                if pattern == r'(?!)':
                    raise TimeoutError()
                return ''
            def command(self, command, **kwargs):
                commands.append(command)
                info = json.loads((scripts / '99_scenario.js').read_text().split('var LDScenarioRun = ')[1].split(';')[0])
                if protocol:
                    state = 'completed' if command.endswith('finish') else 'running'
                    if mode in ('missing_completed', 'stop_failure'):
                        state = 'running'
                    status_path.write_text(json.dumps({'version': 1, 'run_id': info['id'],
                                                       'sequence': len(commands), 'state': state}))
                result_path.write_text(json.dumps({'checks': {'fixture': True}, 'error': ''}))
                return 'Overall: 20.0 TPS'
            def stop(self):
                if mode == 'stop_failure':
                    raise RuntimeError('stop failed')
        names = {'ROOT': root, 'SERVER': server, 'PROPS': props, 'SCRIPTS': scripts,
                 'PROBE': scripts / '99_scenario.js', 'LIB': root / 'missing-lib',
                 'RESULT': result_path, 'STATUS_RESULT': status_path,
                 'FAILURE_RESULT': status_path.parent / 'scenario-failure.json', 'OUT': out}
        original_status = scenario.ScenarioStatus
        def status_factory(run_id, **kwargs):
            return original_status(run_id, status_path, **kwargs)
        with contextlib.ExitStack() as stack:
            for name, value in names.items():
                stack.enter_context(patch.object(scenario, name, value))
            stack.enter_context(patch.object(scenario, 'ScenarioStatus', status_factory))
            stack.enter_context(patch.object(scenario, 'busy', lambda: ''))
            stack.enter_context(patch.object(scenario, 'sync_mod_configs', lambda: []))
            stack.enter_context(patch.object(scenario, 'sync_pack', lambda: []))
            stack.enter_context(patch.object(scenario, 'wait_for_ticks', lambda *args: None))
            stack.enter_context(patch.object(seed_trial, 'Console', Console))
            stack.enter_context(patch.object(seed_trial, 'OUT', out))
            stack.enter_context(patch('sys.argv', ['scenario.py', 'probe', '--world', 'baseline']))
            stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
            with self.assertRaises(SystemExit) as exit_result:
                scenario.main()
        report = json.loads(next(out.glob('*.json')).read_text())
        return exit_result.exception.code, report, commands, server

    def test_legacy_success(self):
        code, report, commands, server = self.run_fixture('ok', protocol=False)
        self.assertEqual(code, 0)
        self.assertEqual(report['overworld_tps'], 20)
        self.assertIn('neoforge tps', commands)
        self.assertTrue((server / 'kubejs/server_scripts/original').exists())
        self.assertFalse((server / 'scenario-tmp').exists())

    def test_required_missing_terminal_fails_before_diagnostic(self):
        code, report, commands, _ = self.run_fixture('missing_completed')
        self.assertEqual(code, 1)
        self.assertIn('completed', report['phases']['异步失败']['error'])
        self.assertNotIn('neoforge tps', commands)

    def test_startup_exception_still_reports_and_restores(self):
        code, report, _, server = self.run_fixture('startup_failure')
        self.assertEqual(code, 1)
        self.assertIn('boot failed', report['phases']['执行器异常']['error'])
        self.assertEqual((server / 'server.properties').read_text(), 'level-name=baseline\nonline-mode=true\n')

    def test_live_process_keeps_world_and_recovery_copy(self):
        code, report, _, server = self.run_fixture('stop_failure')
        self.assertEqual(code, 1)
        self.assertTrue((server / 'scenario-tmp/level.dat').exists())
        backup = Path(report['phases']['收尾']['notes']['恢复副本'])
        self.assertTrue((backup / 'server_scripts/original').exists())
        import shutil
        shutil.rmtree(backup)


class MonitorTests(unittest.TestCase):
    def fixture(self):
        rows = [{'epoch_ms': i*1000, 'elapsed_s': i, 'VmRSS_KiB': 100 if i < 6 else 9999,
                 'tx_bytes': i*10 if i < 6 else 100000+i, 'rx_bytes': i} for i in range(8)]
        return {'samples': rows, 'scenario_status_errors': [], 'scenario_status': {
            'run_id': 'one', 'state': 'failed', 'measurement_window': {
                'startEpochMs': 1000, 'endEpochMs': 5000, 'durationSeconds': 4,
                'requestedSeconds': 900, 'completed': False}}}

    def test_partial_window_excludes_idle_peaks(self):
        summary = monitor.window_summary(self.fixture(), 1)
        self.assertTrue(summary['actual_window_covered'])
        self.assertFalse(summary['requested_window_covered'])
        self.assertEqual(summary['peak_rss_KiB'], 100)
        self.assertEqual(summary['peak_tx_Bps_host_aggregate'], 10)

    def test_missing_window_is_unavailable(self):
        result = self.fixture()
        result['scenario_status'] = None
        summary = monitor.window_summary(result, 1)
        self.assertFalse(summary['available'])
        self.assertIsNone(summary['peak_rss_KiB'])

    def test_sampling_gap_missing_fields_and_clock_jump(self):
        for mode in ('gap', 'field', 'clock'):
            result = self.fixture()
            if mode == 'gap':
                result['samples'] = [result['samples'][0], result['samples'][5]]
            elif mode == 'field':
                del result['samples'][3]['VmRSS_KiB']
            else:
                result['samples'][3]['epoch_ms'] += 10000
            self.assertFalse(monitor.window_summary(result, 1)['actual_window_covered'], mode)

    def test_completed_full_window_and_empty_samples(self):
        result = self.fixture()
        status = result['scenario_status']
        status['state'] = 'completed'
        status['measurement_window'].update(requestedSeconds=4, completed=True)
        self.assertTrue(monitor.window_summary(result, 1)['requested_window_covered'])
        result['samples'] = []
        summary = monitor.window_summary(result, 1)
        self.assertFalse(summary['actual_window_covered'])
        self.assertIsNone(summary['peak_rss_KiB'])


if __name__ == '__main__':
    unittest.main(verbosity=2)
