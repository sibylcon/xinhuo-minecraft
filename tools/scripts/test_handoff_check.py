#!/usr/bin/env python3
"""F46 定向回归。临时目录运行真实体检脚本，只替换 SSH 配置路径和连接程序。"""
import json
import os
from pathlib import Path
import shlex
import subprocess
import sys
import tempfile
import unittest


SCRIPT = Path(__file__).with_name('handoff_check.sh')


class HandoffTest(unittest.TestCase):
    def setUp(self):
        self.directory = tempfile.TemporaryDirectory(prefix='ld-handoff-')
        self.addCleanup(self.directory.cleanup)
        self.root = Path(self.directory.name)
        for name in ('tools/scripts', 'docs/任务', 'pack', 'ops', 'dist',
                     'tools/reports', 'test-server/kubejs/server_scripts',
                     'pack/kubejs/server_scripts', 'bin'):
            (self.root / name).mkdir(parents=True, exist_ok=True)
        (self.root / 'STATUS.md').write_text('- 断点：测试夹具\n')
        (self.root / 'docs/任务/README.md').write_text('# 测试任务板\n')
        (self.root / 'pack/pack.toml').write_text('version = "1.0.22"\n')
        self.config = self.root / 'ssh_config'
        self.config.write_text('Host ld-test\nHost ld-win\n')
        # 配置读入被定向到夹具，不修改用户的 SSH 配置或环境目录。
        source = SCRIPT.read_text().replace('~/.ssh/config', shlex.quote(str(self.config)))
        self.script = self.root / 'tools/scripts/handoff_check.sh'
        self.script.write_text(source)
        self.states = self.root / 'ssh_states.json'
        self.calls = self.root / 'ssh_calls.txt'
        ssh = self.root / 'bin/ssh'
        ssh.write_text(
            '#!' + sys.executable + '\n'
            'import json, os, pathlib, subprocess, sys\n'
            'host = sys.argv[-2]\n'
            'with open(os.environ["F46_CALLS"], "a") as out:\n'
            '    out.write(host + "\\n")\n'
            'if os.environ.get("F46_EXEC_REMOTE") == "1":\n'
            '    sys.exit(subprocess.call(["bash", "-c", sys.argv[-1]]))\n'
            'state = json.loads(pathlib.Path(os.environ["F46_STATES"]).read_text())[host]\n'
            'print(state["output"])\n'
            'sys.exit(state.get("code", 0))\n'
        )
        ssh.chmod(0o755)

    def run_check(self, states, skip=False, execute_remote=False, probe_hosts=True):
        self.states.write_text(json.dumps(states))
        environment = os.environ.copy()
        environment.update({
            'PATH': str(self.root / 'bin') + os.pathsep + environment['PATH'],
            'F46_STATES': str(self.states),
            'F46_CALLS': str(self.calls),
            'HANDOFF_SKIP_REMOTE_TEST': '1' if skip else '0',
            'F46_EXEC_REMOTE': '1' if execute_remote else '0',
        })
        command = ['bash', str(self.script)] + (['--test-hosts'] if probe_hosts else [])
        result = subprocess.run(
            command, cwd=self.root, env=environment,
            text=True, capture_output=True, timeout=15,
        )
        self.assertEqual(result.returncode, 0, result.stdout + result.stderr)
        return [line for line in result.stdout.splitlines() if '[家里测试机 ' in line]

    def test_both_idle(self):
        lines = self.run_check({host: {'output': '空闲'} for host in ('ld-test', 'ld-win')})
        self.assertEqual(len(lines), 2)
        self.assertIn('ld-test] 空闲', lines[0])
        self.assertIn('ld-win] 空闲', lines[1])

    def test_running_and_locked(self):
        lines = self.run_check({
            'ld-test': {'output': '在跑\n·有锁'},
            'ld-win': {'output': '空闲\n·有锁'},
        })
        self.assertEqual(len(lines), 2)
        self.assertIn('在跑 ·有锁', lines[0])
        self.assertIn('空闲 ·有锁', lines[1])

    def test_failed_connection_is_unknown(self):
        lines = self.run_check({host: {'output': '', 'code': 255} for host in ('ld-test', 'ld-win')})
        self.assertEqual(len(lines), 2)
        self.assertTrue(all('连不上' in line and '未知' in line for line in lines))

    def test_partial_output_before_failure_is_unknown(self):
        lines = self.run_check({host: {'output': '空闲', 'code': 255} for host in ('ld-test', 'ld-win')})
        self.assertEqual(len(lines), 2)
        self.assertTrue(all('未知' in line and '] 空闲' not in line for line in lines))

    def test_multiple_aliases_on_host_line(self):
        self.config.write_text('Host another ld-test ld-win\n')
        lines = self.run_check({host: {'output': '空闲'} for host in ('ld-test', 'ld-win')})
        self.assertEqual(len(lines), 2)

    def test_unconfigured_hosts_are_skipped(self):
        self.config.write_text('Host other-host\n')
        self.assertEqual(self.run_check({}), [])
        self.assertFalse(self.calls.exists())

    def test_skip_remote_preserves_existing_switch(self):
        self.assertEqual(self.run_check({}, skip=True), [])
        self.assertFalse(self.calls.exists())

    def test_default_is_local_only(self):
        self.assertEqual(self.run_check({}, probe_hosts=False), [])
        self.assertFalse(self.calls.exists())

    def run_remote_probe(self, code):
        pgrep = self.root / 'bin/pgrep'
        pgrep.write_text('#!/bin/sh\nexit ' + str(code) + '\n')
        pgrep.chmod(0o755)
        return self.run_check({}, execute_remote=True)

    def test_remote_probe_running(self):
        lines = self.run_remote_probe(0)
        self.assertEqual(len(lines), 2)
        self.assertTrue(all('] 在跑' in line for line in lines))

    def test_remote_probe_idle(self):
        lines = self.run_remote_probe(1)
        self.assertEqual(len(lines), 2)
        self.assertTrue(all('] 空闲' in line for line in lines))

    def test_remote_probe_lock(self):
        (self.root / 'minecraft/.remote/lock').mkdir(parents=True)
        lines = self.run_remote_probe(1)
        self.assertEqual(len(lines), 2)
        self.assertTrue(all('空闲 ·有锁' in line for line in lines))

    def test_remote_probe_failure_is_unknown(self):
        for code in (2, 127):
            with self.subTest(pgrep_returncode=code):
                lines = self.run_remote_probe(code)
                self.assertEqual(len(lines), 2)
                self.assertTrue(all('未知' in line and '] 空闲' not in line for line in lines))


if __name__ == '__main__':
    unittest.main(verbosity=2)
