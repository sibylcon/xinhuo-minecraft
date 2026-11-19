"""P0故障协议与指标窗口反证，不启动Java。"""
import contextlib
import hashlib
import io
import json
import os
from pathlib import Path
import subprocess
import sys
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
    def test_preflight_rejects_archived_and_over_budget_without_touching_hosts(self):
        root = scenario.ROOT
        command = ['bash', 'tools/scripts/remote.sh', 'scenario']
        with tempfile.TemporaryDirectory() as directory:
            ssh = Path(directory) / 'ssh'
            ssh.write_text('#!/bin/sh\ntouch "$0.call"\nexit 99\n')
            ssh.chmod(0o755)
            env = {**os.environ, 'PATH': directory + ':' + os.environ['PATH'], 'LD_TEST_HOST': ''}
            cases = [
                (['xh12_growth'], 2, '归档'),
                (['f51_natural_trial'], 2, '归档'),
                (['k1'], 2, '短测预算'),
                (['qa_m1', '--world', '../world'], 2, '单个目录名'),
                (['f51_expedition_quench', '--preflight'], 2, '--objective'),
                (['f51_expedition_quench', '--preflight', '--objective', '实际扣费',
                  '--basis', '静检通过，缺实际扣料差额'], 0, 'planned_wait_seconds'),
                (['qa_m1', '--preflight'], 0, 'qa_m1_load'),
                (['probe', '--qa-monitor', '--preflight'], 2, '--qa-monitor 只用于 qa_m1'),
                (['qa_m1', '--qa-monitor', '--preflight'], 0, 'qa_m1_monitor.py'),
            ]
            for args, code, message in cases:
                with self.subTest(args=args):
                    result = subprocess.run(command + args, cwd=root, env=env, text=True,
                                            capture_output=True, timeout=10)
                    self.assertEqual(result.returncode, code, result.stderr)
                    self.assertIn(message, result.stdout + result.stderr)
            invalid_host = subprocess.run(command + ['qa_m1'], cwd=root,
                                          env={**env, 'LD_TEST_HOST': 'outside-test-host'},
                                          capture_output=True, timeout=10)
            self.assertEqual(invalid_host.returncode, 2)
            self.assertFalse(ssh.with_suffix('.call').exists())

    def test_plan_requires_real_phase_and_does_not_grant_qa_exception_to_other_names(self):
        for header in ('', ' ,setup', 'wait:1', 'setup,wait:-1', 'setup,wait:180'):
            with self.subTest(header=header), self.assertRaises(ValueError):
                scenario.scenario_plan('probe', '// PHASES:' + header)
        plan = '// PHASES: ' + ','.join(scenario.QA_M1_PHASES)
        with self.assertRaises(ValueError):
            scenario.scenario_plan('fake_qa', plan)
        with self.assertRaises(ValueError):
            scenario.scenario_plan('qa_m1', plan.replace('wait:900', 'wait:899'))
        load = scenario.scenario_plan('qa_m1', plan)
        self.assertEqual(load['phases'], ('setup', 'wait:120', 'measure_begin', 'wait:5', 'measure_probe',
                                         'wait:900', 'measure_end'))
        self.assertEqual(load['planned_wait_seconds'], 1025)
        probe = scenario.scenario_plan('qa_m1', plan, '采栈', '长负载已有超标', diagnostic=True)
        self.assertEqual(probe['kind'], 'qa_m1_diagnostic')
        self.assertEqual(probe['phases'], ('setup', 'wait:120', 'measure_begin', 'wait:45', 'diagnostic_end'))
        self.assertEqual(probe['planned_wait_seconds'], 165)
        self.assertLess(probe['planned_wait_seconds'], scenario.SHORT_SECONDS)

    def run_fixture(self, mode, protocol=True, diagnostic=False, qa_monitor=False):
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
        if qa_monitor:
            (root / 'tools/scripts').mkdir(parents=True)
            (root / 'tools/scripts/scenario.py').write_text('# fixture runner\n')
            (root / 'tools/scripts/qa_m1_monitor.py').write_text('# fixture\n')
            (root / 'jstat').touch()
        name = 'qa_m1' if diagnostic or qa_monitor else 'probe'
        body = '// PHASES: ' + (','.join(scenario.QA_M1_PHASES)
                                 if diagnostic or qa_monitor else 'run,wait:1,finish') + '\n'
        if protocol:
            body += '// STATUS_PROTOCOL: 1\n'
        (root / 'tools/scenarios' / f'{name}.js').write_text(body)
        out = root / 'reports'
        status_path = server / 'kubejs/exported/scenario-status.json'
        result_path = server / 'kubejs/exported/scenario.json'
        status_path.parent.mkdir()
        commands = []
        events = []
        clock = [0]
        class Console:
            def __init__(self, *args, **kwargs):
                self.proc = types.SimpleNamespace(pid=1234, poll=lambda: None if mode == 'stop_failure' else 0)
                events.append('java_start')
            def until(self, pattern, **kwargs):
                if pattern == r'Done \(':
                    events.append('done')
                    if mode == 'startup_failure':
                        raise RuntimeError('boot failed')
                    return ''
                if pattern == r'(?!)':
                    raise TimeoutError()
                return ''
            def command(self, command, **kwargs):
                commands.append(command)
                events.append(command)
                info = json.loads((scripts / '99_scenario.js').read_text().split('var LDScenarioRun = ')[1].split(';')[0])
                if diagnostic or qa_monitor:
                    self.assert_diagnostic_metadata(info)
                if diagnostic:
                    if command.endswith('setup'):
                        clock[0] += 22
                if protocol and not command.startswith('neoforge tps'):
                    state = 'completed' if command.endswith(('finish', 'diagnostic_end')) else 'running'
                    if command.endswith('measure_end'):
                        state = 'completed'
                    if mode in ('missing_completed', 'stop_failure'):
                        state = 'running'
                    status_path.write_text(json.dumps({'version': 1, 'run_id': info['id'],
                                                       'sequence': len(commands), 'state': state}))
                passed = not (mode == 'phase_failure' and command.endswith('setup'))
                result_path.write_text(json.dumps({'checks': {'fixture': passed}, 'error': ''}))
                return 'Overall: 20.0 TPS'

            @staticmethod
            def assert_diagnostic_metadata(info):
                expected_kind = 'qa_m1_diagnostic' if diagnostic else 'qa_m1_load'
                expected_wait = 45 if diagnostic else None
                if (info['kind'] != expected_kind
                        or (diagnostic and info['measurement_wait_seconds'] != expected_wait)):
                    raise AssertionError(info)

            def stop(self):
                events.append('java_stop')
                if mode == 'stop_failure':
                    raise RuntimeError('stop failed')
        names = {'ROOT': root, 'SERVER': server, 'PROPS': props, 'SCRIPTS': scripts,
                 'PROBE': scripts / '99_scenario.js', 'LIB': root / 'missing-lib',
                 'RESULT': result_path, 'STATUS_RESULT': status_path,
                 'FAILURE_RESULT': status_path.parent / 'scenario-failure.json', 'OUT': out}
        original_status = scenario.ScenarioStatus

        def status_factory(run_id, **kwargs):
            return original_status(run_id, status_path, **kwargs)

        def wait_without_server(console, seconds, status):
            if diagnostic or qa_monitor:
                commands.append(f'wait:{seconds}')
                clock[0] += seconds
                heartbeat = json.loads(status_path.read_text())
                heartbeat['sequence'] += 1
                status_path.write_text(json.dumps(heartbeat))

        class FakeMonitorProcess:
            def __init__(self, command, **kwargs):
                self.command = command
                self.kwargs = kwargs
                self.pid = 4321
                self.returncode = None
                events.append('monitor_start')

            def wait(self, timeout=None):
                events.append('monitor_collect')
                if (server / scenario.TMP_WORLD).is_dir():
                    events.append('monitor_saw_world')
                if mode == 'monitor_timeout':
                    raise subprocess.TimeoutExpired(self.command, timeout)
                output = Path(self.command[self.command.index('--output') + 1])
                if mode == 'monitor_missing':
                    self.returncode = 1
                    return self.returncode
                if mode == 'monitor_malformed':
                    output.write_text('{')
                    self.returncode = 0
                    return self.returncode
                heartbeat = json.loads(status_path.read_text())
                if diagnostic:
                    window = {
                        'startEpochMs': 1000,
                        'endEpochMs': 46000,
                        'durationSeconds': 45,
                        'requestedSeconds': 45,
                        'completed': False,
                    }
                    scenario_status = {**heartbeat, 'state': 'completed',
                                       'measurement_window': window}
                    samples = [{
                        'epoch_ms': i * 1000,
                        'elapsed_s': i,
                        'VmRSS_KiB': 100,
                        'tx_bytes': i * 10,
                        'rx_bytes': i * 20,
                    } for i in range(48)]
                    real_window = monitor.window_summary({
                        'samples': samples,
                        'scenario_status': scenario_status,
                        'scenario_status_errors': [],
                    }, 1)
                else:
                    scenario_status = heartbeat
                    real_window = {
                        'actual_window_covered': True,
                        'requested_window_covered': heartbeat.get('state') == 'completed',
                    }
                raw = {
                    'pid': 9999 if mode == 'monitor_wrong_pid' else 1234,
                    'scenario_status': scenario_status,
                    'scenario_status_errors': [],
                    'measurement_complete': True,
                    'errors': [],
                    'window_summary': real_window,
                }
                if mode == 'monitor_wrong_run':
                    raw['scenario_status'] = {**scenario_status, 'run_id': 'another-run'}
                output.write_text(json.dumps(raw))
                self.returncode = 0
                return self.returncode

            def poll(self):
                return self.returncode

        def start_monitor(command, **kwargs):
            if mode == 'monitor_start_failure':
                events.append('monitor_start_failure')
                raise OSError('monitor boom')
            process = FakeMonitorProcess(command, **kwargs)
            return process

        def stop_monitor_group(process, evidence):
            events.append('monitor_group_stop')

        def mock_attach(args, **kwargs):
            if [str(x) for x in args[1:5]] != ['1234', 'JFR.start', 'settings=profile', 'duration=40s']:
                raise AssertionError(args)
            commands.append('JFR.start')
            clock[0] += 2
            Path(args[5].split('=', 1)[1]).write_bytes(b'fixture-recording')
            return types.SimpleNamespace(returncode=0)

        argv = ['scenario.py', name, '--world', 'baseline']
        if diagnostic:
            expected = ('0' * 64 if mode == 'world_mismatch' else
                        scenario.world_tree_sha256(server / 'baseline'))
            argv += ['--diagnostic', '--expect-world-sha256', expected, '--objective', '分段诊断',
                     '--basis', '完整负载不通过']
        if qa_monitor:
            argv.append('--qa-monitor')
        with contextlib.ExitStack() as stack:
            for name, value in names.items():
                stack.enter_context(patch.object(scenario, name, value))
            stack.enter_context(patch.object(scenario, 'ScenarioStatus', status_factory))
            stack.enter_context(patch.object(scenario, 'busy', lambda: ''))
            stack.enter_context(patch.object(scenario, 'sync_mod_configs', lambda: []))
            stack.enter_context(patch.object(scenario, 'sync_pack', lambda: []))
            stack.enter_context(patch.object(scenario, 'wait_for_ticks', wait_without_server))
            stack.enter_context(patch.object(seed_trial, 'Console', Console))
            stack.enter_context(patch.object(seed_trial, 'OUT', out))
            if diagnostic or qa_monitor:
                stack.enter_context(patch.object(seed_trial, 'JAVA', root / 'java'))
            if diagnostic:
                (root / 'jcmd').touch()
                stack.enter_context(patch.object(scenario.subprocess, 'run', mock_attach))
                stack.enter_context(patch.object(scenario.time, 'monotonic', lambda: clock[0]))
                stack.enter_context(patch.object(scenario.time, 'time_ns', lambda: clock[0] * 1_000_000_000))
            if qa_monitor:
                stack.enter_context(patch.object(scenario.subprocess, 'Popen', start_monitor))
                stack.enter_context(patch.object(scenario, 'stop_qa_monitor_group', stop_monitor_group))
            stack.enter_context(patch('sys.argv', argv))
            stack.enter_context(contextlib.redirect_stdout(io.StringIO()))
            with self.assertRaises(SystemExit) as exit_result:
                scenario.main()
        if mode == 'world_mismatch':
            self.assertFalse(out.exists())
            return exit_result.exception.code, None, commands, server, events
        reports = []
        for path in out.glob('*.json'):
            try:
                data = json.loads(path.read_text())
            except ValueError:
                continue
            if 'process_exit' in data:
                reports.append(data)
        self.assertEqual(len(reports), 1)
        return exit_result.exception.code, reports[0], commands, server, events

    def test_diagnostic_timing_and_recording_contract(self):
        code, report, commands, server, _ = self.run_fixture('ok', diagnostic=True)
        self.assertEqual(code, 0)
        self.assertEqual(commands, ['ld-scenario setup', 'wait:120', 'ld-scenario measure_begin',
                                    'JFR.start', 'wait:45', 'ld-scenario diagnostic_end'])
        self.assertEqual(report['scenario'], 'qa_m1_diagnostic')
        self.assertEqual(report['preflight']['expected_world_sha256'], report['world_before_sha256'])
        self.assertEqual(report['preflight']['measurement_wait_seconds'], 45)
        self.assertIsNone(report['kept_world'])
        self.assertFalse((server / 'scenario-tmp').exists())
        self.assertEqual(report['jfr_capture'], {'requested_seconds': 40, 'attach_started': True,
                                                'attach_start_epoch_ms': 142000, 'attach_end_epoch_ms': 144000,
                                                'sha256': hashlib.sha256(b'fixture-recording').hexdigest()})

    def test_diagnostic_world_mismatch_stops_before_mutations(self):
        code, _, commands, server, _ = self.run_fixture('world_mismatch', diagnostic=True)
        self.assertIn('源世界 SHA256 不符', code)
        self.assertEqual(commands, [])
        self.assertFalse((server / 'scenario-tmp').exists())
        self.assertEqual((server / 'server.properties').read_text(), 'level-name=baseline\nonline-mode=true\n')

    def test_legacy_success(self):
        code, report, commands, server, _ = self.run_fixture('ok', protocol=False)
        self.assertEqual(code, 0)
        self.assertEqual(report['overworld_tps'], 20)
        self.assertIn('neoforge tps', commands)
        self.assertTrue((server / 'kubejs/server_scripts/original').exists())
        self.assertFalse((server / 'scenario-tmp').exists())

    def test_required_missing_terminal_fails_before_diagnostic(self):
        code, report, commands, _, _ = self.run_fixture('missing_completed')
        self.assertEqual(code, 1)
        self.assertIn('completed', report['phases']['异步失败']['error'])
        self.assertNotIn('neoforge tps', commands)

    def test_qa_monitor_full_run_coordinates_evidence_and_cleanup_order(self):
        code, report, commands, server, events = self.run_fixture('ok', qa_monitor=True)
        self.assertEqual(code, 0)
        self.assertEqual(commands, [
            'ld-scenario setup', 'wait:120', 'ld-scenario measure_begin', 'wait:5',
            'ld-scenario measure_probe', 'wait:900', 'ld-scenario measure_end',
            'wait:20', 'neoforge tps',
        ])
        evidence = report['qa_monitor']
        self.assertEqual(evidence['command'][0], sys.executable)
        self.assertEqual(evidence['command'][evidence['command'].index('--pid') + 1], '1234')
        self.assertEqual(evidence['command'][evidence['command'].index('--world') + 1],
                         str(server / 'scenario-tmp'))
        self.assertEqual(evidence['command'][evidence['command'].index('--scenario-status') + 1],
                         str(server / 'kubejs/exported/scenario-status.json'))
        self.assertEqual(evidence['command'][evidence['command'].index('--jstat') + 1],
                         str(server.parent / 'jstat'))
        self.assertEqual(evidence['requested_seconds'], 1215)
        self.assertEqual(evidence['source_sha256'], report['process_exit']['source_sha256'])
        self.assertEqual(report['input_sha256']['tools/scripts/scenario.py'],
                         hashlib.sha256(b'# fixture runner\n').hexdigest())
        self.assertEqual(report['input_sha256']['tools/scripts/qa_m1_monitor.py'],
                         hashlib.sha256(b'# fixture\n').hexdigest())
        self.assertEqual(evidence['run_id'], report['run_id'])
        self.assertEqual(evidence['sampled_run_id'], report['run_id'])
        self.assertTrue(evidence['same_pid'])
        self.assertTrue(evidence['same_run_id'])
        self.assertEqual(evidence['coverage_scope'], 'requested_window')
        self.assertEqual(evidence['coverage_status'], 'requested_window_covered')
        self.assertEqual(evidence['returncode'], 0)
        self.assertTrue(evidence['complete'])
        raw_bytes = Path(evidence['output']).read_bytes()
        raw = json.loads(raw_bytes)
        self.assertEqual(evidence['raw_json_sha256'], hashlib.sha256(raw_bytes).hexdigest())
        self.assertEqual(raw['pid'], 1234)
        self.assertEqual(raw['scenario_status']['run_id'], report['run_id'])
        self.assertLess(events.index('done'), events.index('monitor_start'))
        self.assertLess(events.index('monitor_start'), events.index('ld-scenario setup'))
        self.assertLess(events.index('java_stop'), events.index('monitor_collect'))
        self.assertLess(events.index('monitor_collect'), events.index('monitor_saw_world'))
        self.assertFalse((server / 'scenario-tmp').exists())

    def test_qa_monitor_diagnostic_accepts_real_actual_window_counterexample(self):
        code, report, _, server, _ = self.run_fixture('ok', diagnostic=True, qa_monitor=True)
        self.assertEqual(code, 0)
        evidence = report['qa_monitor']
        self.assertEqual(evidence['requested_seconds'], 370)
        self.assertEqual(evidence['coverage_scope'], 'actual_window')
        self.assertTrue(evidence['actual_window_covered'])
        self.assertFalse(evidence['requested_window_covered'])
        self.assertEqual(evidence['coverage_status'], 'actual_window_covered')
        self.assertTrue(evidence['complete'])
        raw = json.loads(Path(evidence['output']).read_text())
        self.assertEqual(raw['scenario_status']['state'], 'completed')
        self.assertFalse(raw['scenario_status']['measurement_window']['completed'])
        self.assertTrue(raw['window_summary']['actual_window_covered'])
        self.assertFalse(raw['window_summary']['requested_window_covered'])
        self.assertFalse((server / 'scenario-tmp').exists())

    def test_qa_monitor_early_exit_collects_after_stop_before_world_cleanup(self):
        code, report, _, server, events = self.run_fixture('phase_failure', qa_monitor=True)
        self.assertEqual(code, 1)
        self.assertFalse(report['phases']['setup']['checks']['fixture'])
        evidence = report['qa_monitor']
        self.assertEqual(evidence['coverage_status'], 'actual_window_only')
        self.assertFalse(evidence['complete'])
        self.assertIn('监控未覆盖完整请求窗口', evidence['errors'])
        self.assertLess(events.index('java_stop'), events.index('monitor_collect'))
        self.assertLess(events.index('monitor_collect'), events.index('monitor_saw_world'))
        self.assertFalse((server / 'scenario-tmp').exists())

    def test_qa_monitor_start_failure_is_separate_and_does_not_skip_cleanup(self):
        code, report, _, server, events = self.run_fixture('monitor_start_failure', qa_monitor=True)
        self.assertEqual(code, 1)
        self.assertNotIn('执行器异常', report['phases'])
        evidence = report['qa_monitor']
        self.assertFalse(evidence['started'])
        self.assertEqual(evidence['state'], 'collected')
        self.assertEqual(evidence['coverage_status'], 'missing_output')
        self.assertIsNone(evidence['returncode'])
        self.assertTrue(any('监控启动失败' in error for error in evidence['errors']))
        self.assertIn('java_stop', events)
        self.assertNotIn('monitor_collect', events)
        self.assertFalse((server / 'scenario-tmp').exists())

    def test_qa_monitor_group_kill_only_after_live_wait_timeout(self):
        code, report, _, server, events = self.run_fixture('monitor_timeout', qa_monitor=True)
        self.assertEqual(code, 1)
        self.assertIn('monitor_group_stop', events)
        self.assertTrue(any('未在时限内退出' in error
                            for error in report['qa_monitor']['errors']))
        self.assertFalse((server / 'scenario-tmp').exists())

        code, report, _, server, events = self.run_fixture('monitor_missing', qa_monitor=True)
        self.assertEqual(code, 1)
        self.assertNotIn('monitor_group_stop', events)
        self.assertEqual(report['qa_monitor']['returncode'], 1)
        self.assertFalse((server / 'scenario-tmp').exists())

    def test_qa_monitor_records_missing_parse_and_identity_mismatches(self):
        cases = {
            'monitor_missing': ('missing_output', '缺少监控输出'),
            'monitor_malformed': ('parse_failed', '监控输出解析失败'),
            'monitor_wrong_pid': ('requested_window_covered', '监控PID不同'),
            'monitor_wrong_run': ('requested_window_covered', '监控run_id不同'),
        }
        for mode, (coverage, message) in cases.items():
            with self.subTest(mode=mode):
                code, report, _, server, _ = self.run_fixture(mode, qa_monitor=True)
                self.assertEqual(code, 1)
                evidence = report['qa_monitor']
                self.assertFalse(evidence['complete'])
                self.assertEqual(evidence['coverage_status'], coverage)
                self.assertTrue(any(message in error for error in evidence['errors']), evidence['errors'])
                self.assertFalse((server / 'scenario-tmp').exists())

    def test_startup_exception_still_reports_and_restores(self):
        code, report, _, server, events = self.run_fixture('startup_failure', qa_monitor=True)
        self.assertEqual(code, 1)
        self.assertIn('boot failed', report['phases']['执行器异常']['error'])
        self.assertEqual(report['qa_monitor']['state'], 'not_started')
        self.assertFalse(report['qa_monitor']['started'])
        self.assertEqual(report['qa_monitor']['coverage_status'], 'not_started')
        self.assertIn('Done前未启动监控', report['qa_monitor']['errors'])
        self.assertNotIn('monitor_start', events)
        self.assertFalse((server / 'scenario-tmp').exists())
        self.assertEqual((server / 'server.properties').read_text(), 'level-name=baseline\nonline-mode=true\n')

    def test_live_process_keeps_world_and_recovery_copy(self):
        code, report, _, server, _ = self.run_fixture('stop_failure')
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
