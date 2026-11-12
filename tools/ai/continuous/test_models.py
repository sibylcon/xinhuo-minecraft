"""模型入口的隔离与失败路径回归。全部使用合成数据和本地进程。"""

import importlib.util
import json
import os
from pathlib import Path
import signal
import subprocess
import tempfile
import time
import unittest
from unittest import mock


HERE = Path(__file__).resolve().parent
PROJECT = HERE.parents[2]
SPEC = importlib.util.spec_from_file_location('continuous_models', HERE / 'models.py')
models = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(models)


@unittest.skipUnless(Path('/usr/bin/sandbox-exec').exists(), '需要macOS系统隔离入口')
class SandboxTests(unittest.TestCase):
    def setUp(self):
        parent = PROJECT / 'work/continuous/tests'
        parent.mkdir(parents=True, exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(prefix='models-', dir=parent)
        self.root = Path(self.temporary.name).resolve()
        self.run = self.root / 'work/continuous/run'
        self.run.mkdir(parents=True)
        (self.root / 'allowed').mkdir()
        (self.root / 'ops').mkdir()
        (self.root / 'ops/synthetic.txt').write_text('synthetic secret')
        (self.root / 'protected.txt').write_text('original')

    def tearDown(self):
        self.temporary.cleanup()

    def execute(self, code, paths=None, provider=None):
        profile = self.run / 'permissions.sb'
        profile.write_text(models.sandbox_profile(self.root, paths or [], self.run, provider))
        return subprocess.run(
            ['/usr/bin/sandbox-exec', '-f', str(profile), '/usr/bin/python3', '-I', '-c', code],
            cwd=self.root, capture_output=True, text=True, timeout=10,
        )

    def test_legal_file_write(self):
        result = self.execute('from pathlib import Path; Path("allowed/good.txt").write_text("ok")',
                              ['allowed/good.txt'])
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual((self.root / 'allowed/good.txt').read_text(), 'ok')

    def test_legal_directory_write(self):
        result = self.execute('from pathlib import Path; Path("allowed/new.txt").write_text("ok")', ['allowed'])
        self.assertEqual(result.returncode, 0, result.stderr)

    def test_project_write_escape_is_blocked(self):
        result = self.execute('from pathlib import Path; Path("protected.txt").write_text("bad")', ['allowed'])
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.root / 'protected.txt').read_text(), 'original')

    def test_child_process_inherits_limits(self):
        result = self.execute('import subprocess; subprocess.run(["/usr/bin/python3", "-I", "-c", '
                              '"open(\'protected.txt\',\'w\').write(\'bad\')"], check=True)', ['allowed'])
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.root / 'protected.txt').read_text(), 'original')

    def test_ops_read_is_blocked(self):
        result = self.execute('print(open("ops/synthetic.txt").read())', ['allowed'])
        self.assertNotEqual(result.returncode, 0)
        self.assertNotIn('synthetic secret', result.stdout)

    def test_existing_symlink_cannot_escape(self):
        (self.root / 'allowed/link').symlink_to(self.root / 'ops', target_is_directory=True)
        result = self.execute('open("allowed/link/new.txt", "w").write("bad")', ['allowed/link/new.txt'])
        self.assertNotEqual(result.returncode, 0)
        self.assertFalse((self.root / 'ops/new.txt').exists())

    def test_new_symlink_cannot_escape(self):
        code = ('import os; os.symlink("../protected.txt", "allowed/link"); '
                'open("allowed/link", "w").write("bad")')
        result = self.execute(code, ['allowed'])
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.root / 'protected.txt').read_text(), 'original')

    def test_hardlink_cannot_escape(self):
        code = ('import os; os.link("protected.txt", "allowed/link"); '
                'open("allowed/link", "w").write("bad")')
        result = self.execute(code, ['allowed'])
        self.assertNotEqual(result.returncode, 0)
        self.assertEqual((self.root / 'protected.txt').read_text(), 'original')

    def test_ssh_execution_is_blocked(self):
        result = self.execute('import subprocess; subprocess.run(["/usr/bin/ssh", "-V"], check=True)')
        self.assertNotEqual(result.returncode, 0)
        self.assertIn('Operation not permitted', result.stderr)

    def test_git_execution_paths_are_blocked(self):
        for executable in ['/usr/bin/git', '/Library/Developer/CommandLineTools/usr/bin/git']:
            if Path(executable).exists():
                with self.subTest(executable=executable):
                    result = self.execute(f'import subprocess; subprocess.run([{executable!r}, "--version"], check=True)')
                    self.assertNotEqual(result.returncode, 0)
                    self.assertNotIn('git version', result.stdout)
        result = self.execute('import subprocess; subprocess.run(["/usr/bin/xcrun", "git", "--version"], check=True)')
        self.assertNotEqual(result.returncode, 0)

    def test_new_tcp_port_is_blocked(self):
        result = self.execute('import socket; s=socket.socket(); s.bind(("127.0.0.1", 0))')
        self.assertNotEqual(result.returncode, 0)

    def test_new_unix_listener_is_blocked(self):
        result = self.execute('import socket; s=socket.socket(socket.AF_UNIX); s.bind("work/continuous/run/test.sock"); s.listen()')
        self.assertNotEqual(result.returncode, 0)

    def test_validation_rejects_escape_patterns(self):
        for path in ['../outside', '/tmp/outside', 'ops/new', '.git/config', 'dist/new', 'test-server/new', 'allowed/*']:
            with self.subTest(path=path):
                with self.assertRaises(ValueError):
                    models.validate_paths(self.root, [path])

    def test_symlink_to_outside_is_rejected(self):
        (self.root / 'allowed/outside').symlink_to(self.root.parent, target_is_directory=True)
        with self.assertRaises(ValueError):
            models.validate_paths(self.root, ['allowed/outside/new'])

    def test_external_run_directory_is_rejected(self):
        with self.assertRaises(ValueError):
            models.sandbox_profile(self.root, [], self.root / 'allowed/run')

    def test_real_codex_home_read_is_blocked_for_both_providers(self):
        fake_home = self.root / 'fake-home'
        (fake_home / '.codex').mkdir(parents=True)
        (fake_home / '.codex/auth.json').write_text('synthetic token')
        for provider in ['codex', 'goat']:
            with self.subTest(provider=provider), mock.patch.object(models.Path, 'home', return_value=fake_home):
                result = self.execute(f'print(open({str(fake_home / ".codex/auth.json")!r}).read())', provider=provider)
                self.assertNotEqual(result.returncode, 0)
                self.assertNotIn('synthetic token', result.stdout)

    def test_sensitive_environment_is_removed(self):
        credentials = {'OPENAI_API_KEY': 'synthetic', 'CODEX_API_KEY': 'synthetic', 'SSH_AUTH_SOCK': 'synthetic'}
        with mock.patch.dict(os.environ, credentials):
            result = models._environment(self.run)
        for key in credentials:
            self.assertNotIn(key, result)

    def test_run_check_uses_isolation(self):
        result = models.run_check(self.root,
                                 ['/usr/bin/python3', '-I', '-c', 'open("protected.txt", "w").write("bad")'],
                                 ['allowed'], self.run)
        self.assertFalse(result['ok'])
        self.assertEqual((self.root / 'protected.txt').read_text(), 'original')


class ModelLifecycleTests(unittest.TestCase):
    def setUp(self):
        parent = PROJECT / 'work/continuous/tests'
        parent.mkdir(parents=True, exist_ok=True)
        self.temporary = tempfile.TemporaryDirectory(prefix='lifecycle-', dir=parent)
        self.root = Path(self.temporary.name).resolve()
        self.run = self.root / 'work/continuous/run'
        self.run.mkdir(parents=True)
        self.fake_home = self.root / 'fake-home'
        (self.fake_home / '.codex').mkdir(parents=True)
        (self.fake_home / '.codex/auth.json').write_text('{"synthetic":true}')
        self.config = {
            'worker_order': ['goat', 'codex'], 'review_order': ['codex'],
            'providers': {
                'codex': {'model': 'gpt-6.1-terra', 'command': ['/usr/bin/true']},
                'goat': {'model': models.GOAT_MODEL, 'command': ['/usr/bin/true']},
            },
        }

    def tearDown(self):
        self.temporary.cleanup()

    def test_authentication_copy_removed_on_pause(self):
        with mock.patch.object(models.Path, 'home', return_value=self.fake_home), \
                mock.patch.object(models, '_run', side_effect=InterruptedError('暂停')):
            with self.assertRaises(InterruptedError):
                models.call_model(self.root, {'_prompt': 'synthetic review'}, 'review', [],
                                  self.run, self.config, lambda event: None)
        self.assertFalse((self.run / 'codex-home/auth.json').exists())
        self.assertTrue((self.fake_home / '.codex/auth.json').exists())

    def test_authentication_copy_removed_on_callback_failure(self):
        def fail(event):
            raise RuntimeError('synthetic callback failure')
        with mock.patch.object(models.Path, 'home', return_value=self.fake_home):
            with self.assertRaises(RuntimeError):
                models.call_model(self.root, {'_prompt': 'synthetic review'}, 'review', [],
                                  self.run, self.config, fail)
        self.assertFalse((self.run / 'codex-home/auth.json').exists())

    def test_authentication_copy_removed_on_validation_failure(self):
        with mock.patch.object(models.Path, 'home', return_value=self.fake_home):
            with self.assertRaises(ValueError):
                models.call_model(self.root, {'_prompt': 'synthetic review'}, 'review', ['ops/new'],
                                  self.run, self.config, lambda event: None)
        self.assertFalse((self.run / 'codex-home/auth.json').exists())

    def test_authentication_cleanup_cannot_follow_replaced_directory(self):
        def replace_auth_home(*args, **kwargs):
            copied_home = self.run / 'codex-home'
            copied_home.rename(self.run / 'renamed-home')
            copied_home.symlink_to(self.fake_home / '.codex', target_is_directory=True)
            return {'ok': True}
        with mock.patch.object(models.Path, 'home', return_value=self.fake_home), \
                mock.patch.object(models, '_run', side_effect=replace_auth_home):
            models.call_model(self.root, {'_prompt': 'synthetic review'}, 'review', [],
                              self.run, self.config, lambda event: None)
        self.assertTrue((self.fake_home / '.codex/auth.json').exists(),
                        '认证目录被替换为符号链接后，清理越界删除了原账号文件')

    def test_unauthorized_model_is_rejected(self):
        self.config['providers']['goat']['model'] = 'synthetic-expensive-model'
        with self.assertRaises(ValueError):
            models.call_model(self.root, {'_prompt': 'synthetic'}, 'worker', [],
                              self.run, self.config, lambda event: None)

    def test_worker_provider_cannot_be_used_as_reviewer(self):
        result = models.call_model(self.root, {'_prompt': 'synthetic', '_provider': 'goat'},
                                   'review', [], self.run, self.config, lambda event: None)
        self.assertFalse(result['ok'])

    def run_local(self, code, timeout=5, progress=None, limits=None):
        return models._run(['/usr/bin/python3', '-I', '-c', code], self.root, self.run,
                           models._environment(self.run), timeout, progress or (lambda event: None), limits or {})

    def test_timeout_terminates_process(self):
        start = time.monotonic()
        result = self.run_local('import time; time.sleep(60)', timeout=0.1)
        self.assertFalse(result['ok'])
        self.assertLess(time.monotonic() - start, 7)
        pid = json.loads((self.run / 'process.json').read_text())['pid']
        with self.assertRaises(ProcessLookupError):
            os.kill(pid, 0)

    def test_pause_terminates_process(self):
        def pause(event):
            raise InterruptedError('synthetic pause')
        with self.assertRaises(InterruptedError):
            self.run_local('import time; time.sleep(60)', progress=pause)
        pid = json.loads((self.run / 'process.json').read_text())['pid']
        with self.assertRaises(ProcessLookupError):
            os.kill(pid, 0)

    def test_model_exit_cleans_background_child(self):
        code = ('import subprocess; child=subprocess.Popen(["/usr/bin/python3","-I","-c",'
                '"import time;time.sleep(60)"], stdin=subprocess.DEVNULL,stdout=subprocess.DEVNULL,'
                'stderr=subprocess.DEVNULL); print(child.pid,flush=True)')
        self.run_local(code)
        child = int((self.run / 'stdout.jsonl').read_text().strip())
        group = json.loads((self.run / 'process.json').read_text())['pid']
        try:
            time.sleep(0.1)
            state = subprocess.run(['/bin/ps', '-p', str(child), '-o', 'stat='],
                                   capture_output=True, text=True, timeout=5).stdout.strip()
            self.assertTrue(not state or state.startswith('Z'), '模型调用结束后仍有存活的后台子进程')
        finally:
            try:
                os.killpg(group, signal.SIGKILL)
            except ProcessLookupError:
                pass

    def test_excess_output_is_terminated(self):
        result = self.run_local('print("x" * 10000)', limits={'max_output_bytes': 100})
        self.assertFalse(result['ok'])
        self.assertIn('输出', result['error'])

    def test_visible_token_limit_is_terminated(self):
        code = ('import json,time; print(json.dumps({"type":"turn.completed",'
                '"usage":{"input_tokens":1000,"output_tokens":10}}),flush=True); time.sleep(60)')
        result = self.run_local(code, limits={'max_tokens_per_call': 100})
        self.assertFalse(result['ok'])
        self.assertEqual(result['usage']['input_tokens'], 1000)
        self.assertIn('用量', result['error'])

    def test_final_result_without_newline_is_parsed(self):
        code = 'import sys,json; sys.stdout.write(json.dumps({"type":"result","finalText":"synthetic final"}))'
        result = self.run_local(code)
        self.assertTrue(result['ok'])
        self.assertEqual(result['text'], 'synthetic final')

    def test_quota_failure_is_classified(self):
        result = self.run_local('import sys; print("429 quota exhausted", flush=True); sys.exit(1)')
        self.assertFalse(result['ok'])
        self.assertEqual(result['classification'], 'quota')


if __name__ == '__main__':
    unittest.main(verbosity=2)
