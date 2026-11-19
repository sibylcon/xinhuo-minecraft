#!/usr/bin/env python3
"""薪火只读决策器：stdin事实 -> stdout建议/校验；不执行、不授权、不探测。

唯一配置为同仓库 tools/ai/roles.json 的 current_policy。输入契约与示例见
tools/reports/p17/最小协作使用.md。未知或格式错误明确阻塞，不填造事实。
"""
import json
from pathlib import Path
import re
import sys

POLICY_PATH = Path(__file__).resolve().parents[1] / 'ai' / 'roles.json'
FACTS = ('readonly', 'deterministic', 'local_logic', 'cross_system', 'runtime',
         'persistence', 'asset_transaction', 'permissions', 'policy_guard',
         'production', 'irreversible', 'data_loss', 'unknown_cause',
         'external_change', 'unknown_lock', 'scope_authorized')
EFFORTS = ('low', 'medium', 'high', 'xhigh', 'max', 'ultra')
UNKNOWN = (None, '', 'unknown', '未知')


def known(value):
    return isinstance(value, str) and value not in UNKNOWN


def sha(value):
    return isinstance(value, str) and re.fullmatch(r'[0-9a-f]{64}', value) is not None


def load_policy():
    # 不遍历配置，不回退旧链、价格、凭据或任何调度模块。
    policy = json.loads(POLICY_PATH.read_text(encoding='utf-8'))['current_policy']
    if policy['version'] != 1:
        raise ValueError('不支持的现行策略版本')
    return policy


def check_history(history, previous, policy):
    """逐故障追加账本，跨模型/会话计数；同根因不能改名多开初次实现。"""
    errors, frozen, counts = [], [], {}
    if not isinstance(history, list) or not isinstance(previous, list):
        return ['失败历史或已核前态未知'], [], {}
    if history[:len(previous)] != previous:
        errors.append('失败历史不是已核前态的追加，禁止清零/改写')
    roots, ids = {}, set()
    for event in history:
        if not isinstance(event, dict):
            errors.append('故障事件格式错误')
            continue
        eid, root = event.get('id'), event.get('root_cause')
        model = event.get('model')
        tier = policy['models'].get(model, {}).get('tier')
        if not known(eid) or eid in ids or not known(root):
            errors.append('故障ID/同根因标识未知或重复')
            continue
        ids.add(eid)
        record = roots.setdefault(root, {'started': False, 'evidence': set(),
                                        'cheap': 0, 'strong': 0, 'frozen': False})
        if tier is None or not known(event.get('session_id')):
            errors.append(f'{eid}: 实际模型/会话未知')
        if event.get('classification') not in policy['failure_classes']:
            errors.append(f'{eid}: 失败分类未知')
        evidence = event.get('evidence')
        if not isinstance(evidence, list) or not evidence or not all(known(x) for x in evidence):
            errors.append(f'{eid}: 新证据未知')
            evidence = []
        operation = event.get('operation')
        if operation == 'initial':
            if record['started']:
                errors.append(f'{root}: 同根因重复初次实现，禁止换会话重置')
            record['started'] = True
        elif operation == 'repair':
            if not record['started'] or not set(evidence) - record['evidence']:
                errors.append(f'{eid}: 没有初态或没有新证据，不得重试')
            if record['frozen']:
                errors.append(f'{root}: 冻结后仍尝试写入')
            if tier:
                record[tier] += 1
                if record[tier] > policy['repair_limits'][tier]:
                    errors.append(f'{root}: 超过{tier}修复上限')
        elif operation == 'reassess':
            if tier != 'strong' or event.get('read_only') is not True:
                errors.append(f'{eid}: 重新定性只准强模型只读')
            if not set(evidence) - record['evidence']:
                errors.append(f'{eid}: 重新定性缺新证据')
        else:
            errors.append(f'{eid}: 操作未知')
        if event.get('result') not in ('passed', 'failed', 'unknown'):
            errors.append(f'{eid}: 动作结果未知')
        if event.get('result') == 'unknown':
            record['frozen'] = True
        if operation in ('initial', 'repair') and event.get('result') != 'passed':
            if event.get('classification') in ('unknown', 'authorization', 'data_risk', 'external_change'):
                record['frozen'] = True
            if tier and record[tier] >= policy['repair_limits'][tier]:
                record['frozen'] = True
        record['evidence'].update(evidence)
        counts[root] = {'cheap_repairs': record['cheap'], 'strong_repairs': record['strong']}
    frozen = [root for root, record in roots.items() if record['frozen']]
    return errors, frozen, counts


def actor_errors(actor, observations, label):
    if not isinstance(actor, dict):
        return [f'{label}: 实际身份未知']
    fields = ('model', 'effort', 'session_id')
    if not all(known(actor.get(k)) for k in fields):
        return [f'{label}: 实际模型/档位/会话未知']
    if not isinstance(observations, list):
        return [f'{label}: 已核会话事实未知']
    if not any(isinstance(row, dict) and row.get('verified') is True and known(row.get('source'))
               and all(row.get(k) == actor[k] for k in fields) for row in observations):
        return [f'{label}: 身份与已核会话元数据不匹配']
    return []


def validate_report(report, request, decision, policy):
    """校验声明与调用者已核事实的一致性；不把输入声明当独立探测证据。"""
    errors = []
    wp = request['work_package']
    if not isinstance(report, dict):
        return ['阶段报告未知'], 'pending'
    for key in ('id', 'stage_id', 'instruction_id'):
        if report.get(key) != wp.get(key) or not known(report.get(key)):
            errors.append(f'报告{key}不匹配或未知')
    if report.get('failure_history') != request.get('history'):
        errors.append('报告失败历史不匹配')
    if report.get('continuation_count') != request.get('continuation_count'):
        errors.append('报告续转计数不匹配')
    if report.get('dependencies') != wp.get('dependencies'):
        errors.append('报告依赖与已核事实不匹配')
    files = wp.get('files', [])
    actual_files = {x['path']: x['current_sha256'] for x in files}
    if report.get('files') != actual_files:
        errors.append('报告源哈希不匹配')
    observations = request.get('verified_sessions', [])
    implementers = report.get('implementers')
    if not isinstance(implementers, list) or not implementers:
        errors.append('报告实现者未知')
        implementers = []
    for actor in implementers:
        errors.extend(actor_errors(actor, observations, '实现者'))
    evidence = report.get('evidence')
    if not isinstance(evidence, list):
        errors.append('报告证据未知')
        evidence = []
    index = {}
    for row in evidence:
        if not isinstance(row, dict) or not known(row.get('id')) or row['id'] in index:
            errors.append('证据ID缺失/重复')
            continue
        index[row['id']] = row
        if row.get('grade') not in policy['evidence_grades'] or row.get('status') not in ('passed', 'failed', 'unmeasured'):
            errors.append(f'{row["id"]}: 证据等级/结果未知')
        if row.get('status') != 'unmeasured':
            for key in ('artifact', 'environment', 'method', 'expected', 'actual'):
                if not known(row.get(key)):
                    errors.append(f'{row["id"]}: 缺{key}')
            if not sha(row.get('sha256')) or row.get('files') != actual_files:
                errors.append(f'{row["id"]}: 证据/源哈希未知或不匹配')
    review = report.get('review', {})
    status = review.get('status') if isinstance(review, dict) else None
    if status not in ('passed', 'pending', 'failed'):
        errors.append('复核状态未知')
        status = 'pending'
    if status == 'passed':
        required = decision['review']
        if review.get('level') != required:
            errors.append('复核级别不满足风险下限')
        reviewer = review.get('reviewer')
        if required != 'R0':
            errors.extend(actor_errors(reviewer, observations, '复核者'))
            if isinstance(reviewer, dict):
                if any(not isinstance(a, dict) or reviewer.get('model') == a.get('model') or
                       reviewer.get('session_id') == a.get('session_id') for a in implementers):
                    errors.append('复核必须异于所有对应实现模型且独立会话')
        coverage = review.get('coverage', [])
        if not isinstance(coverage, list):
            errors.append('复核覆盖格式错误')
            coverage = []
        for invariant in wp.get('invariants', []):
            for grade in invariant['required_evidence']:
                hits = [index.get(x.get('evidence_id'), {}) for x in coverage
                        if isinstance(x, dict) and x.get('invariant') == invariant['id']]
                if not any(e.get('grade') == grade and e.get('status') == 'passed' and
                           (required == 'R0' or e.get('actor') == reviewer) for e in hits):
                    errors.append(f'{invariant["id"]}: 缺{grade}级亲跑覆盖')
        # 依赖失败、冻结、未知元数据等不得靠报告中的 passed 冲掉。
        if decision['blockers']:
            errors.append('仍有阻塞，不能宣称阶段复核通过')
    # 纯工具无法认证调用者提供的观察；一致性正确也不能输出实际验收passed。
    return errors, 'pending_external_verification' if status == 'passed' else status


def assess(request, policy=None):
    """所有动态事实均显式输入。无运行模型、shell、联网或写文件路径。"""
    policy = load_policy() if policy is None else policy
    if not isinstance(request, dict) or request.get('schema_version') != 1:
        return {'status': 'blocked', 'blockers': ['输入schema_version必须为1'], 'unknown': ['输入契约']}
    blockers, reasons, unknown = [], [], []
    wp = request.get('work_package', {})
    if not isinstance(wp, dict):
        return {'status': 'blocked', 'blockers': ['工作包格式错误'], 'unknown': ['工作包']}
    for key in ('id', 'stage_id', 'instruction_id'):
        if not known(wp.get(key)):
            blockers.append(f'工作包{key}未知')
            unknown.append(key)
    facts = wp.get('facts', {})
    if not isinstance(facts, dict):
        facts = {}
    for key in FACTS:
        if type(facts.get(key)) is not bool:
            blockers.append(f'事实{key}未知（须显式true/false）')
            unknown.append(key)
    active = [(floor, name) for name, floor in policy['risk'].items() if facts.get(name) is True
              and not (name == 'deterministic' and facts.get('readonly') is True)]
    risk = max([floor for floor, _ in active] + [0])
    if facts.get('readonly') is True and any(facts.get(k) is True for k in ('local_logic', 'production', 'irreversible', 'data_loss')):
        blockers.append('只读与写入/高危事实矛盾')
    if facts.get('deterministic') is False and not facts.get('readonly'):
        risk = max(risk, 2)
        reasons.append('非确定性实现至少L2')
    for floor, name in active:
        if floor == risk:
            reasons.append(f'{name}风险下限L{floor}')
    for key in ('external_change', 'unknown_lock', 'data_loss'):
        if facts.get(key) is True:
            blockers.append(f'{key}: 保存现场并停止相关写入')
    if facts.get('scope_authorized') is not True:
        blockers.append('本轮范围授权未核实；决策器不授予权限')
    if facts.get('unknown_cause') is True:
        blockers.append('根因未知，只准强模型只读重新定性')
    if facts.get('asset_transaction') is True and wp.get('last_action_complete') not in (True, 'not_applicable'):
        blockers.append('上次资产动作结果未知，恢复前核实，禁止重放')
    dependencies = wp.get('dependencies')
    if not isinstance(dependencies, list):
        blockers.append('依赖未知')
        dependencies = []
    depids = set()
    for dep in dependencies:
        if not isinstance(dep, dict) or not known(dep.get('id')) or dep.get('id') in depids:
            blockers.append('依赖ID未知/重复')
            continue
        depids.add(dep['id'])
        if dep.get('status') != 'passed' or not isinstance(dep.get('evidence'), list) or not dep['evidence'] or not all(known(e) for e in dep['evidence']):
            blockers.append(f'依赖{dep["id"]}未通过或缺证据')
    files = wp.get('files')
    if not isinstance(files, list) or not files:
        blockers.append('独占文件及哈希未知')
        files = []
    paths = set()
    for row in files:
        if not isinstance(row, dict) or not known(row.get('path')) or row.get('path') in paths:
            blockers.append('文件路径未知/重复')
            continue
        paths.add(row['path'])
        if not sha(row.get('claimed_sha256')) or not sha(row.get('current_sha256')):
            blockers.append(f'{row["path"]}: 文件哈希未知')
        elif row['claimed_sha256'] != row['current_sha256']:
            blockers.append(f'{row["path"]}: 外部变化，先保存差异并合并')
    invariants = wp.get('invariants')
    if not isinstance(invariants, list) or not invariants:
        blockers.append('阶段关键不变量未知')
        invariants = []
    invariant_ids = set()
    for row in invariants:
        if not isinstance(row, dict) or not known(row.get('id')) or row.get('id') in invariant_ids:
            blockers.append('不变量ID未知/重复')
            continue
        invariant_ids.add(row['id'])
        grades = row.get('required_evidence')
        if type(row.get('star')) is not bool or not isinstance(grades, list) or not grades or any(g not in policy['evidence_grades'] for g in grades):
            blockers.append(f'{row["id"]}: ★/证据要求未知')
    if risk >= 3 and not any(isinstance(x, dict) and x.get('star') is True for x in invariants):
        blockers.append('高风险阶段缺★关键不变量')
    history_errors, frozen, counts = check_history(request.get('history'), request.get('previous_history'), policy)
    blockers.extend(history_errors)
    for event in request.get('history', []) if isinstance(request.get('history'), list) else []:
        if isinstance(event, dict):
            blockers.extend(actor_errors(event, request.get('verified_sessions', []), '故障事件'))
    if frozen:
        blockers.append('故障写入冻结：' + ','.join(frozen) + '；强模型只读重新定性')
    action = request.get('next_action')
    if not isinstance(action, dict) or action.get('operation') not in ('initial', 'repair', 'inspect', 'reassess'):
        blockers.append('下一动作未知')
    elif action['operation'] == 'repair':
        events = [e for e in request.get('history', []) if isinstance(e, dict) and e.get('root_cause') == action.get('root_cause')]
        used = {ref for e in events for ref in e.get('evidence', [])}
        new_evidence = action.get('new_evidence')
        if not events or not isinstance(new_evidence, list) or not new_evidence or not all(known(e) for e in new_evidence) or not set(new_evidence) - used:
            blockers.append('下一修复无同根因前态或无新证据，不得重试')
    elif action['operation'] == 'initial' and request.get('history'):
        if any(isinstance(e, dict) and e.get('root_cause') == action.get('root_cause') for e in request['history']):
            blockers.append('下一动作重复初次实现，禁止清零')
    continuation = request.get('continuation_count')
    if type(continuation) is not int or continuation < 0:
        blockers.append('续转计数未知')
    if request.get('stopped') is not False:
        blockers.append('用户已停止或停止状态未知')
    candidates = []
    capabilities = request.get('capabilities', [])
    if not isinstance(capabilities, list):
        capabilities = []
    for cap in capabilities:
        if not isinstance(cap, dict):
            continue
        model = cap.get('model')
        spec = policy['models'].get(model)
        if not spec or cap.get('verified') is not True or cap.get('available') is not True or not known(cap.get('source')):
            continue
        if spec['tier'] == 'cheap' and (risk > policy['cheap_max_risk'] or facts.get('deterministic') is not True):
            continue
        if cap.get('main_directory') is not True or cap.get('file_mutex') is not True:
            continue
        efforts = cap.get('efforts')
        if not isinstance(efforts, list):
            continue
        allowed = [e for e in efforts if e in EFFORTS and EFFORTS.index(e) >= EFFORTS.index(spec['min_effort'])]
        if allowed:
            candidates.append({'model': model, 'effort': min(allowed, key=EFFORTS.index), 'tier': spec['tier']})
    candidates.sort(key=lambda x: (x['tier'] != 'cheap', list(policy['models']).index(x['model'])))
    if not candidates:
        blockers.append('无已核、满足能力/档位/主目录互斥的模型入口')
        unknown.append('合格模型入口')
    result = {'risk': 'unknown' if any(key in unknown for key in FACTS) else f'L{risk}',
              'known_risk_floor': f'L{risk}', 'review': policy['reviews'][f'L{risk}'],
              'reasons': reasons, 'blockers': blockers, 'unknown': unknown,
              'candidates': candidates, 'recommended': candidates[0] if candidates and not blockers else None,
              'frozen_roots': frozen, 'failure_counts': counts,
              'continuation_limit': policy['continuation_limit'],
              'continuation_exhausted': type(continuation) is int and continuation >= policy['continuation_limit'],
              'authority': '仅建议；不启动模型，不授权执行', 'report_errors': [], 'review_status': 'pending',
              'identity_verification': 'unknown: caller-supplied observations only',
              'acceptance': 'not_established_by_tool'}
    if 'report' in request:
        # 基础结构有错时不继续索引不可信字段。
        if any('未知' in e or '格式' in e or '重复' in e for e in blockers):
            result['report_errors'] = ['基础输入未通过，报告不可验']
        else:
            result['report_errors'], result['review_status'] = validate_report(request['report'], request, result, policy)
    result['status'] = 'blocked' if blockers or result['report_errors'] else 'recommendation'
    return result


def main():
    try:
        request = json.load(sys.stdin)
        result = assess(request)
    except (ValueError, KeyError, TypeError, OSError) as error:
        result = {'status': 'blocked', 'blockers': ['输入/现行策略不可用：' + str(error)], 'unknown': ['未核输入']}
    print(json.dumps(result, ensure_ascii=False, indent=2))
    return 2 if result['status'] == 'blocked' else 0


if __name__ == '__main__':
    sys.exit(main())
