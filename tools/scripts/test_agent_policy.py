"""十类反例的纯工具回归；合成输入只证明校验边界，不算游戏证据。"""
import ast
from copy import deepcopy
import json
from pathlib import Path
import subprocess
import sys
import unittest
from agent_policy import FACTS, assess, check_history, load_policy

SOL = {'model': 'gpt-6.1-sol', 'effort': 'high', 'session_id': 'synthetic-sol'}
TERRA = {'model': 'gpt-6.1-terra', 'effort': 'high', 'session_id': 'synthetic-terra'}
LUNA = {'model': 'gpt-6-luna', 'effort': 'medium', 'session_id': 'synthetic-luna'}
H = 'a' * 64


def request():
    facts = dict.fromkeys(FACTS, False)
    facts.update(deterministic=True, scope_authorized=True)
    return {'schema_version': 1,
            'work_package': {'id': 'synthetic-package', 'stage_id': 'synthetic-stage', 'instruction_id': 'synthetic-user',
                             'facts': facts, 'dependencies': [],
                             'files': [{'path': 'synthetic.py', 'claimed_sha256': H, 'current_sha256': H}],
                             'invariants': [{'id': 'boundary', 'star': True, 'required_evidence': ['静']}],
                             'last_action_complete': 'not_applicable'},
            'capabilities': [{'model': a['model'], 'efforts': [a['effort']], 'verified': True, 'available': True,
                              'source': 'synthetic-fixture', 'main_directory': True, 'file_mutex': True}
                             for a in (SOL, TERRA, LUNA)],
            'verified_sessions': [dict(a, verified=True, source='synthetic-fixture') for a in (SOL, TERRA, LUNA)],
            'next_action': {'operation': 'initial', 'root_cause': 'synthetic-root'},
            'history': [], 'previous_history': [], 'continuation_count': 0, 'stopped': False}


def event(eid, operation='initial', actor=SOL, result='failed', evidence=None, root='bug', classification='business'):
    return dict(actor, id=eid, root_cause=root, operation=operation, result=result,
                evidence=evidence or [eid + '-evidence'], classification=classification)


def report_for(data, level='R0', reviewer=SOL):
    wp = data['work_package']
    files = {r['path']: r['current_sha256'] for r in wp['files']}
    return {k: wp[k] for k in ('id', 'stage_id', 'instruction_id')} | {
        'files': files, 'failure_history': deepcopy(data['history']), 'continuation_count': data['continuation_count'],
        'dependencies': deepcopy(wp['dependencies']), 'implementers': [deepcopy(SOL)],
        'evidence': [{'id': 'run', 'grade': '静', 'status': 'passed', 'artifact': 'tools/reports/synthetic/run.txt',
                      'sha256': H, 'files': files, 'environment': 'synthetic-only', 'method': 'synthetic-test',
                      'expected': 'reject unsafe input', 'actual': 'rejected', 'actor': deepcopy(reviewer)}],
        'review': {'level': level, 'status': 'passed', 'reviewer': deepcopy(reviewer),
                   'coverage': [{'invariant': 'boundary', 'evidence_id': 'run'}]}}


class PolicyTests(unittest.TestCase):
    def setUp(self):
        self.data = request()

    def blocked(self, fragment):
        result = assess(self.data)
        self.assertEqual(result['status'], 'blocked', result)
        self.assertIn(fragment, json.dumps(result, ensure_ascii=False))
        return result

    def test_风险下限不被便宜或文档标签压低(self):
        for fact in ('runtime', 'persistence', 'asset_transaction', 'permissions', 'policy_guard', 'cross_system'):
            with self.subTest(fact=fact):
                data = request(); data['work_package']['facts'][fact] = True
                result = assess(data)
                self.assertEqual((result['risk'], result['review']), ('L3', 'R2'))
                self.assertEqual(result['recommended']['tier'], 'strong')
        self.data['work_package']['facts']['production'] = True
        self.assertEqual(assess(self.data)['risk'], 'L4')

    def test_L0只读与L2非确定性(self):
        self.data['work_package']['facts']['readonly'] = True
        self.assertEqual(assess(self.data)['risk'], 'L0')
        self.data['work_package']['facts'].update(readonly=False, deterministic=False)
        self.assertEqual(assess(self.data)['risk'], 'L2')
        self.assertEqual(assess(self.data)['recommended']['tier'], 'strong')

    def test_未知事实不填L0(self):
        del self.data['work_package']['facts']['runtime']
        result = self.blocked('runtime')
        self.assertEqual(result['risk'], 'unknown')
        self.assertIsNone(result['recommended'])

    def test_未核模型和互斥能力不得补造(self):
        for key in ('verified', 'available', 'main_directory', 'file_mutex'):
            data = request()
            for cap in data['capabilities']: cap[key] = False
            self.assertEqual(assess(data)['status'], 'blocked')
        self.data['capabilities'] = [{'model': 'gpt-6-astra', 'verified': True, 'available': True}]
        self.blocked('合格模型入口')

    def test_仅消费现行策略不回退旧链(self):
        policy = load_policy()
        self.assertNotIn('legacy_history', policy)
        self.data['capabilities'] = []
        self.assertEqual(assess(self.data, policy)['candidates'], [])
        self.data['capabilities'] = [dict(request()['capabilities'][0], efforts=['low', 'medium'])]
        self.blocked('档位')

    def test_依赖不能凭空通过(self):
        for dep in ({'id': 'upstream', 'status': 'failed', 'evidence': ['log']},
                    {'id': 'upstream', 'status': 'passed', 'evidence': []}):
            self.data['work_package']['dependencies'] = [dep]
            self.blocked('依赖upstream')

    def test_哈希外变锁与授权阻塞(self):
        self.data['work_package']['files'][0]['current_sha256'] = 'b' * 64
        self.blocked('外部变化')
        for fact in ('external_change', 'unknown_lock', 'data_loss'):
            data = request(); data['work_package']['facts'][fact] = True
            self.assertEqual(assess(data)['status'], 'blocked')
        self.data = request(); self.data['work_package']['facts']['scope_authorized'] = False
        self.blocked('授权')

    def test_无新证据不得建议重试(self):
        self.data['history'] = [event('first')]
        self.data['next_action'] = {'operation': 'repair', 'root_cause': 'bug', 'new_evidence': ['first-evidence']}
        self.blocked('无新证据')
        self.data['next_action']['new_evidence'] = ['new-counterexample']
        self.assertEqual(assess(self.data)['status'], 'recommendation')

    def test_便宜一次修复后冻结跨会话不清零(self):
        self.data['history'] = [event('a', actor=LUNA), event('b', 'repair', dict(LUNA, session_id='synthetic-luna-2'))]
        self.data['verified_sessions'].append(dict(LUNA, session_id='synthetic-luna-2', verified=True, source='synthetic-fixture'))
        result = self.blocked('冻结')
        self.assertEqual(result['failure_counts']['bug']['cheap_repairs'], 1)
        self.data['history'].append(event('c', 'repair', TERRA))
        self.blocked('冻结后')

    def test_强模型同根因两轮跨模型不重置(self):
        history = [event('a'), event('b', 'repair', TERRA), event('c', 'repair', SOL)]
        errors, frozen, counts = check_history(history, [], load_policy())
        self.assertEqual(errors, [])
        self.assertEqual(frozen, ['bug'])
        self.assertEqual(counts['bug']['strong_repairs'], 2)
        history.append(event('d', 'repair', TERRA))
        self.assertIn('超过', str(check_history(history, [], load_policy())[0]))

    def test_失败分类和新证据不被换名清零(self):
        self.data['history'] = [event('a'), event('b', actor=TERRA)]
        self.blocked('重复初次实现')
        self.data['previous_history'] = [event('old')]
        self.data['history'] = []
        self.blocked('禁止清零')
        self.data = request(); self.data['history'] = [event('a', classification='unknown')]
        self.blocked('冻结')

    def test_重新定性只准强模型只读且不解冻(self):
        first = event('a', classification='unknown')
        bad = event('b', 'reassess', LUNA); bad['read_only'] = True
        self.assertIn('强模型只读', str(check_history([first, bad], [], load_policy())[0]))
        good = event('b', 'reassess', TERRA); good['read_only'] = True
        self.assertEqual(check_history([first, good], [], load_policy())[1], ['bug'])

    def test_未知动作与结果不明资产不重放(self):
        self.data['work_package']['facts']['asset_transaction'] = True
        self.data['work_package']['last_action_complete'] = None
        self.blocked('禁止重放')
        self.data = request(); self.data['history'] = [event('a', result='unknown')]
        self.blocked('冻结')

    def test_同模型新会话不是独立复核(self):
        self.data['work_package']['facts']['policy_guard'] = True
        reviewer = dict(SOL, session_id='synthetic-other')
        self.data['verified_sessions'].append(dict(reviewer, verified=True, source='synthetic-fixture'))
        self.data['report'] = report_for(self.data, 'R2', reviewer)
        self.blocked('异于所有对应实现模型')

    def test_同会话异模型也不算独立(self):
        self.data['work_package']['facts']['policy_guard'] = True
        reviewer = dict(TERRA, session_id=SOL['session_id'])
        self.data['verified_sessions'].append(dict(reviewer, verified=True, source='synthetic-fixture'))
        self.data['report'] = report_for(self.data, 'R2', reviewer)
        self.blocked('独立会话')

    def test_合格报告覆盖阶段而非逐卡(self):
        self.data['work_package']['facts']['policy_guard'] = True
        self.data['work_package']['invariants'].append({'id': 'stop', 'star': True, 'required_evidence': ['静']})
        self.data['report'] = report_for(self.data, 'R2', TERRA)
        self.blocked('stop')
        self.data['report']['review']['coverage'].append({'invariant': 'stop', 'evidence_id': 'run'})
        self.assertEqual(assess(self.data)['status'], 'recommendation')
        self.assertEqual(assess(self.data)['review_status'], 'pending_external_verification')

    def test_合成身份即使一致也不能当实际验收(self):
        self.data['work_package']['facts']['policy_guard'] = True
        self.data['report'] = report_for(self.data, 'R2', TERRA)
        result = assess(self.data)
        self.assertEqual(result['report_errors'], [])
        self.assertEqual(result['review_status'], 'pending_external_verification')
        self.assertEqual(result['acceptance'], 'not_established_by_tool')
        self.assertIn('unknown', result['identity_verification'])

    def test_静态证据不能充当机端人久(self):
        for grade in ('对', '机', '端', '人', '久'):
            self.data = request()
            self.data['work_package']['invariants'][0]['required_evidence'] = [grade]
            self.data['report'] = report_for(self.data)
            self.blocked('亲跑覆盖')

    def test_报告不能改模型哈希失败计数依赖(self):
        for mutate, fragment in (
            (lambda r: r['implementers'][0].update(model='invented'), '身份'),
            (lambda r: r['files'].update({'synthetic.py': 'b'*64}), '哈希'),
            (lambda r: r.update(failure_history=[event('hidden')]), '失败历史'),
            (lambda r: r.update(continuation_count=99), '续转计数'),
            (lambda r: r.update(dependencies=[{'id': 'invented'}]), '依赖')):
            self.data = request(); self.data['report'] = report_for(self.data)
            mutate(self.data['report']); self.blocked(fragment)

    def test_待复核不冒充通过(self):
        self.data['report'] = report_for(self.data)
        self.data['report']['review'] = {'status': 'pending'}
        result = assess(self.data)
        self.assertEqual(result['review_status'], 'pending')
        self.data['work_package']['facts']['policy_guard'] = True
        self.data['work_package']['invariants'][0]['star'] = False
        self.blocked('缺★')

    def test_空坏输入明确阻塞(self):
        for data in (None, [], {}, {'schema_version': 1}, {'schema_version': 1, 'work_package': []}):
            self.assertEqual(assess(data)['status'], 'blocked')

    def test_工具CLI无状态且不读历史模块(self):
        path = Path(__file__).with_name('agent_policy.py')
        tree = ast.parse(path.read_text())
        imports = {n.names[0].name for n in ast.walk(tree) if isinstance(n, ast.Import)}
        imports |= {n.module for n in ast.walk(tree) if isinstance(n, ast.ImportFrom)}
        self.assertLessEqual(imports, {'json', 'pathlib', 're', 'sys'})
        calls = {n.func.attr for n in ast.walk(tree) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)}
        self.assertFalse(calls & {'write_text', 'write_bytes', 'open', 'connect', 'system', 'run', 'Popen'})
        result = subprocess.run([sys.executable, str(path)], input=json.dumps(self.data), text=True, capture_output=True)
        self.assertEqual(result.returncode, 0, result.stdout)
        self.assertEqual(json.loads(result.stdout)['risk'], 'L1')
        bad = subprocess.run([sys.executable, str(path)], input='{', text=True, capture_output=True)
        self.assertEqual(bad.returncode, 2)
        self.assertEqual(json.loads(bad.stdout)['status'], 'blocked')


if __name__ == '__main__':
    unittest.main()
