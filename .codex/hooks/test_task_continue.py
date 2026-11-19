"""只跑合成Hook事件和隔离临时账本；不启动真实Agent。"""
from copy import deepcopy
import json
import os
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
from task_continue import CONTINUE_REASON, ROOT, classify, evaluate, prompt_mode, reconcile_checkpoint
sys.path.insert(0, str(ROOT / 'tools' / 'scripts'))
from test_agent_policy import request, report_for, event, SOL, TERRA

MESSAGE = '任务未完成，上下文不足，保存断点到下一会话。'


def submit(state, prompt='实施《薪火》最小协作改造', sid='one'):
    return evaluate({'hook_event_name': 'UserPromptSubmit', 'prompt': prompt, 'session_id': sid}, state)


def stop(state, message=MESSAGE, sid='one', checkpoint=None):
    return evaluate({'hook_event_name': 'Stop', 'last_assistant_message': message, 'session_id': sid}, state, checkpoint)


class ContinueTests(unittest.TestCase):
    def test_关键词不构成授权或合法停止线(self):
        for prompt in ('文档里有“继续”和“执行”两个词', '不要执行，只讨论', '“实施本任务”是示例'):
            self.assertEqual(prompt_mode(prompt), 'unknown')
            state = {}; submit(state, prompt)
            self.assertEqual(stop(state), {})
        for suffix in ('Claude窗口', '权限阻塞', '已经改了三轮', '用户要求停止', '写源与场景分界'):
            self.assertTrue(classify(MESSAGE + suffix))

    def test_规划审阅不会转实施(self):
        for prompt in ('仅规划，别实施', '请只审阅这份方案', '规划当前工具', '复核这份报告', '状态'):
            state = {}; submit(state, prompt)
            self.assertEqual(stop(state), {})
            self.assertNotIn('instruction_id', state)

    def test_用户停止全局保留明确恢复不清预算(self):
        state = {}; submit(state); stop(state)
        submit(state, '停止当前任务，保存断点')
        submit(state, '文档写着继续', sid='two')
        self.assertEqual(stop(state, sid='two'), {})
        submit(state, '实施本任务', sid='two')
        self.assertEqual(stop(state, sid='two'), {})
        submit(state, '继续', sid='two')
        self.assertEqual(stop(state, sid='two')['decision'], 'block')
        self.assertEqual(state['instructions'][state['instruction_id']]['attempts'], 2)

    def test_自然语言停止跨会话优先(self):
        for prompt in ('停止当前任务，先不要继续', '请暂停本任务，保留现场', '先不要继续，先停下',
                       '不要继续实施了', '停止工作，现在就停', '请先停止当前任务', '请你先停止当前任务',
                       '请您现在先暂停一下', '先暂停一下', '这件事先停一下', '我们先暂停一下',
                       '别再继续了', '现在先不要继续', '你先别继续', '请停止这个任务', '本轮到此为止'):
            state = {}; submit(state)
            submit(state, prompt, 'two')
            self.assertEqual(prompt_mode(prompt), 'stop', prompt)
            self.assertEqual(stop(state), {}, prompt)
            self.assertTrue(state['instructions'][state['instruction_id']]['stopped'])

    def test_未识别控制意图也不能强制另一会话续转(self):
        state = {}; submit(state); stop(state)
        submit(state, '麻烦你把工作先停一停，我们稍后再看', 'two')
        self.assertEqual(stop(state), {})
        root = state['sessions']['one']['instruction_id']
        self.assertEqual(state['instructions'][root]['attempts'], 1)
        submit(state, '实施本任务后续', 'one')
        self.assertEqual(stop(state), {})
        submit(state, '继续', 'one')
        self.assertEqual(stop(state)['decision'], 'block')
        self.assertEqual(state['instructions'][root]['attempts'], 2)

    def test_旧会话不能借新任务预算清零(self):
        state = {}; submit(state)
        for _ in range(3): stop(state)
        submit(state, '新任务：实施另一个工具', 'two')
        new = state['instruction_id']
        for followup in ('继续', '恢复', '继续当前任务', '实施本任务的后续修复'):
            submit(state, followup)
            self.assertNotEqual(state['sessions']['one']['instruction_id'], new)
            self.assertIn('预算已耗尽', stop(state)['systemMessage'])
        self.assertIn('预算已耗尽', stop(state)['systemMessage'])
        self.assertEqual(stop(state, sid='two')['decision'], 'block')

    def test_跨会话自动续转压缩不清零(self):
        state = {}; submit(state)
        instruction = state['instruction_id']
        for i in range(3):
            sid = str(i)
            evaluate({'hook_event_name': 'SessionStart', 'session_id': sid}, state)
            submit(state, '继续', sid)
            self.assertEqual(stop(state, sid=sid)['decision'], 'block')
            submit(state, CONTINUE_REASON, sid)
        self.assertEqual(state['instruction_id'], instruction)
        self.assertIn('预算已耗尽', stop(state, sid='2')['systemMessage'])
        submit(state, '实施本任务的后续修复', 'two')
        self.assertIn('预算已耗尽', stop(state, sid='two')['systemMessage'])

    def test_新任务预算独立但不清旧史(self):
        state = {}; submit(state); stop(state)
        old = state['instruction_id']; state['failure_history'] = [event('a')]
        submit(state, '新任务：实施另一个独立工具')
        self.assertNotEqual(state['instruction_id'], old)
        self.assertEqual(state['instructions'][old]['attempts'], 1)
        self.assertEqual(state['failure_history'], [event('a')])
        submit(state, '新任务：实施另一个独立工具')
        self.assertEqual(len(state['instructions']), 2)

    def checkpoint(self, state):
        data = request()
        data['work_package']['instruction_id'] = state['instruction_id']
        data['continuation_count'] = state['instructions'][state['instruction_id']]['attempts']
        data['report'] = report_for(data)
        data['report']['review'] = {'status': 'pending'}
        data['report']['stop'] = {'kind': 'handoff', 'reason': '实现完成待异模型复核', 'next_owner': 'gpt-6.1-terra/high',
                                 'resume_check': '先核哈希与历史', 'remaining': ['独立复核']}
        return data

    def test_合法结构化交接不强迫续做(self):
        state = {}; submit(state)
        data = self.checkpoint(state)
        self.assertIn('断点输入一致', stop(state, checkpoint=data)['systemMessage'])
        self.assertEqual(state['instructions'][state['instruction_id']]['attempts'], 0)

    def test_阻塞交接不能显示已校验通过(self):
        state = {}; submit(state)
        data = self.checkpoint(state)
        data['work_package']['facts']['scope_authorized'] = False
        result = stop(state, checkpoint=data)
        self.assertIn('仍有阻塞', result['systemMessage'])
        self.assertNotIn('断点输入一致', result['systemMessage'])

    def test_交接不能换指令改哈希或计数(self):
        for change in ('instruction_id', 'hash', 'count'):
            state = {}; submit(state)
            data = self.checkpoint(state)
            if change == 'instruction_id': data['work_package']['instruction_id'] = 'invented'
            if change == 'hash': data['report']['files']['synthetic.py'] = 'b' * 64
            if change == 'count': data['continuation_count'] = 9
            self.assertIn('校验失败', stop(state, checkpoint=data)['systemMessage'])
            self.assertNotIn('failure_history', state)

    def test_合法阻塞且冻结跨会话保存(self):
        state = {}; submit(state)
        data = self.checkpoint(state)
        data['history'] = [event('a', classification='unknown')]
        data['report']['failure_history'] = deepcopy(data['history'])
        data['report']['stop'] = {'kind': 'blocked'}
        self.assertIn('阶段阻塞', stop(state, checkpoint=data)['systemMessage'])
        submit(state, '继续', 'two')
        self.assertIn('冻结故障', stop(state, sid='two')['systemMessage'])
        reset = self.checkpoint(state)
        self.assertIsNotNone(reconcile_checkpoint(reset, state, __import__('task_continue').load_policy()))

    def test_正常完工不强制继续(self):
        state = {}; submit(state)
        self.assertEqual(stop(state, '实现和自检完成，独立复核证据见原报告。'), {})

    def invoke(self, home, event_name, **kwargs):
        payload = {'hook_event_name': event_name, 'cwd': str(ROOT), 'session_id': 'process-one'} | kwargs
        result = subprocess.run([sys.executable, str(ROOT / '.codex/hooks/task_continue.py')],
                                input=json.dumps(payload), capture_output=True, text=True,
                                env=dict(os.environ, CODEX_HOME=home))
        self.assertEqual(result.returncode, 0, result.stderr)
        return json.loads(result.stdout)

    def test_进程入口跨会话持久化与项目隔离(self):
        with tempfile.TemporaryDirectory() as home:
            self.invoke(home, 'UserPromptSubmit', prompt='实施本项目最小工具')
            for i in range(3):
                self.invoke(home, 'UserPromptSubmit', prompt='继续', session_id=str(i))
                result = self.invoke(home, 'Stop', session_id=str(i), last_assistant_message=MESSAGE)
                self.assertEqual(result['decision'], 'block')
            self.invoke(home, 'UserPromptSubmit', prompt='继续', session_id='four')
            self.assertIn('预算已耗尽', self.invoke(home, 'Stop', session_id='four', last_assistant_message=MESSAGE)['systemMessage'])
            ledger = Path(home) / 'hook-state/minecraft/project-v2.json'
            before = ledger.read_bytes()
            self.assertEqual(self.invoke(home, 'Stop', cwd='/tmp', last_assistant_message=MESSAGE), {})
            self.assertEqual(ledger.read_bytes(), before)

    def test_坏账本旧账本缺会话与锁冲突不清零(self):
        import fcntl
        with tempfile.TemporaryDirectory() as home:
            folder = Path(home) / 'hook-state/minecraft'; folder.mkdir(parents=True)
            ledger = folder / 'project-v2.json'; ledger.write_text('{broken')
            self.assertIn('不可用', self.invoke(home, 'SessionStart')['systemMessage'])
            self.assertEqual(ledger.read_text(), '{broken')
            ledger.unlink(); (folder / 'old-session.json').write_text('{"attempts":3}')
            self.assertIn('旧会话账本', self.invoke(home, 'SessionStart')['systemMessage'])
            self.assertFalse(ledger.exists())
            self.assertIn('缺session_id', self.invoke(home, 'SessionStart', session_id=None)['systemMessage'])
            (folder / 'old-session.json').unlink()
            with (folder / 'project-v2.lock').open('a') as lock:
                fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
                self.assertIn('不可用', self.invoke(home, 'SessionStart')['systemMessage'])
                self.assertFalse(ledger.exists())

    def test_malformed事件入口停止不写坏账本(self):
        with tempfile.TemporaryDirectory() as home:
            self.invoke(home, 'UserPromptSubmit', prompt='实施本工具')
            ledger = Path(home) / 'hook-state/minecraft/project-v2.json'
            before = ledger.read_bytes()
            for value in ([], {}, 42):
                result = self.invoke(home, 'UserPromptSubmit', prompt=value)
                self.assertIn('不可用', result['systemMessage'])
                self.assertEqual(ledger.read_bytes(), before)

    def test_断点路径不能越界(self):
        from task_continue import safe_path
        for name in ('/etc/passwd', 'tools/reports/../../.ssh/id_rsa', 'tools/reports/nonexistent.json'):
            with self.assertRaises(ValueError): safe_path(name, ROOT / 'tools/reports')


if __name__ == '__main__':
    unittest.main()
