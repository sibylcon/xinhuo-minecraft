#!/usr/bin/env python3
"""有限续转提醒；不是权限检查器，不执行模型/任务。项目账本跨会话保留。"""
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT / 'tools' / 'scripts'))
from agent_policy import assess, check_history, load_policy

REMINDER = (
    '只接续本轮明确授权的工作；规划/审阅不转实施，用户停止优先。'
    '同一根用户指令最多纠正三次，跨会话保留预算与故障历史。'
    '无新证据不重试；便宜模型最多一次修复，强模型同根因最多两轮修复。'
    '上限冻结相关写入，强模型只读重新定性；恢复前核上次动作，禁止重放结果不明的资产事务。'
    '合法交接用可核阶段报告；不能由关键词、切会话或压缩重置边界。'
)
CONTINUE_REASON = (
    '结束检查发现明确的未完成且延后表述。仅在原授权内继续同一阶段可安全执行的工作，'
    '先核STATUS、哈希、依赖和故障历史。规划/审阅、用户停止、冻结故障或合法交接应正常结束。'
    '这是自动续转，不能当新用户指令，也不能清零计数。'
    '停止依据可用末行 <!-- xinhuo-checkpoint: tools/reports/原归属/报告.json --> 指向阶段报告。'
)


def classify(message):
    """文字只触发有限提醒，不以Claude/失败/权限等词作为放行授权。"""
    unfinished = re.search(r'未完成|未通过|未收口|待续|剩余.{0,20}(?:验收|工作|任务|缺口)|缺上界\D*[1-9]', message)
    defer = re.search(r'上下文.{0,20}(?:不足|不够|太长)|下(?:一|个一)(?:个)?会话|新开.{0,8}会话|'
                      r'(?:说|回复|输入).{0,6}[「“\"\']?继续|(?:交|留|保存).{0,6}断点|本轮.{0,8}(?:到此|先到)|暂(?:时)?停手', message)
    return bool(unfinished and defer)


def prompt_mode(prompt):
    # 只识别直接指令句；引用、否定或讲解中的词语不会形成执行模式。
    # 只识别句首直接停止指令（含常见礼貌/时间/主题前缀），不在引用或叙述中搜词。
    prefix = r'(?:(?:这个任务|当前任务|这件事|本任务|本轮|我们|你|您)[，,：:\s]*)?'
    polite = r'(?:(?:请|麻烦|现在|先|立刻|马上|暂时|给我|你|您)\s*)*'
    command = r'(?:停止|暂停|停下|停手|停住|停(?:一下)?|别(?:再)?继续|不要(?:再)?继续|不许继续|终止|中止)'
    suffix = r'(?=$|[\s，,。！!；;]|当前|本|这|该|工作|任务|实施|执行|操作|一下|一会|了|吧)'
    if re.match('^' + prefix + polite + command + suffix, prompt) or re.fullmatch(
            r'(?:本轮|这轮|当前任务|这件事)(?:先)?(?:到此为止|就到这里|不做了)[。！!\s]*', prompt):
        return 'stop'
    if re.fullmatch(r'(?:状态|只看状态|只查状态|先别做|先不做)[。！!\s]*', prompt):
        return 'readonly'
    if re.match(r'^(?:请)?(?:仅|只)(?:做)?(?:规划|计划|方案|审阅|复核|评审|分析)', prompt):
        return 'readonly'
    if re.match(r'^(?:请)?(?:审阅|复核|评审|分析|规划)(?:这|当前|本|一下|以下|《|：|:)', prompt):
        return 'readonly'
    if re.fullmatch(r'(?:继续|恢复|继续当前任务|恢复当前任务)[。！!\s]*', prompt):
        return 'resume'
    if re.match(r'^(?:请|你负责)?(?:实施|执行|修复|完成)(?:《|这|当前|本|以下|：|:)', prompt):
        return 'execute'
    return 'unknown'


def evaluate(payload, state, checkpoint=None, policy=None):
    if not isinstance(payload, dict) or not isinstance(state, dict):
        raise ValueError('Hook输入/账本必须是对象')
    policy = load_policy() if policy is None else policy
    event = payload.get('hook_event_name')
    sid = payload.get('session_id', 'unit-test')
    sessions = state.setdefault('sessions', {})
    session = sessions.setdefault(sid, {'mode': 'unknown'})
    if event == 'SessionStart':
        return {'hookSpecificOutput': {'hookEventName': event, 'additionalContext': REMINDER}}
    if event == 'UserPromptSubmit':
        prompt = payload.get('prompt', '')
        if not isinstance(prompt, str):
            raise ValueError('prompt必须为文本')
        prompt = prompt.strip()
        if prompt == CONTINUE_REASON or payload.get('stop_hook_active') is True:
            return {}
        mode = prompt_mode(prompt)
        # 只有明确的新任务句建立新预算；保留旧记录与全局故障史。
        new_task = re.fullmatch(r'新任务[：:]\s*((?:请|你负责)?(?:实施|执行|修复|完成)[\s\S]+)', prompt)
        if new_task:
            prompt, mode = new_task[1], 'execute'
        if 'instruction_id' not in state or new_task:
            if mode == 'execute':
                instruction = hashlib.sha256(prompt.encode()).hexdigest()
                state['instruction_id'] = instruction
                state.setdefault('instructions', {}).setdefault(instruction, {'attempts': 0, 'stopped': False})
        session['mode'] = 'execute' if mode == 'resume' and 'instruction_id' in state else mode
        if 'instruction_id' in state:
            if session['mode'] == 'execute':
                if new_task:
                    session['instruction_id'] = state['instruction_id']
                else:
                    # 既有会话不可在继续/跟进时借用别的根指令预算。
                    session.setdefault('instruction_id', state['instruction_id'])
            record = state['instructions'][session.get('instruction_id', state['instruction_id'])]
            if mode == 'stop':
                record['stopped'] = True
                state['instructions'][state['instruction_id']]['stopped'] = True
            elif mode == 'resume':
                record['stopped'] = False  # 明确恢复只撤停止，不恢复预算/故障写入。
                record['automatic_hold'] = False
            elif mode == 'unknown':
                # 无法可靠理解用户控制意图时，宁可不强制任何旧会话自动接续。
                # 不把未知句当授权，也不依赖有限词表穷尽自然语言停止句。
                for item in state['instructions'].values():
                    item['automatic_hold'] = True
        return {'hookSpecificOutput': {'hookEventName': event, 'additionalContext': REMINDER +
                ' 当前根指令ID：' + session.get('instruction_id', state.get('instruction_id', '未知'))}}
    if event != 'Stop' or session['mode'] != 'execute' or 'instruction_id' not in session:
        return {}
    instruction_id = session['instruction_id']
    record = state['instructions'][instruction_id]
    if record['stopped'] or record.get('automatic_hold'):
        return {}
    if checkpoint is not None:
        problem = reconcile_checkpoint(checkpoint, state, policy, instruction_id)
        if problem:
            return {'systemMessage': '断点校验失败，自动续做停止；保留现场，不重置计数：' + problem}
        stop = checkpoint['report'].get('stop', {})
        decision = assess(checkpoint, policy)
        if stop.get('kind') == 'blocked' and decision['blockers']:
            return {'systemMessage': '已核阶段阻塞；停止相关动作，其他独立工作可继续。'}
        if stop.get('kind') == 'handoff' and decision['blockers']:
            return {'systemMessage': '交接仍有阻塞，停止相关动作；不能宣称已校验通过：' + '；'.join(decision['blockers'])}
        if stop.get('kind') == 'handoff' and all(isinstance(stop.get(k), str) and stop[k].strip()
                                               for k in ('reason', 'next_owner', 'resume_check')) and isinstance(stop.get('remaining'), list) and stop['remaining']:
            return {'systemMessage': '阶段断点输入一致；实际身份/权限仍须接手核实，待指定独立会话接手，不自动委派，不表示验收通过。'}
    _, frozen, _ = check_history(state.get('failure_history', []), state.get('failure_history', []), policy)
    if frozen:
        return {'systemMessage': '已有跨会话冻结故障：' + ','.join(frozen) + '；停止相关写入，仅可只读重新定性或继续独立工作。'}
    message = payload.get('last_assistant_message') or ''
    if not isinstance(message, str):
        raise ValueError('last_assistant_message必须为文本')
    if not classify(message):
        return {}
    attempts = record['attempts']
    if attempts >= policy['continuation_limit']:
        return {'systemMessage': '同一用户指令续转预算已耗尽，任务仍未完成；停止自动续做，不能标通过。'}
    record['attempts'] = attempts + 1
    return {'decision': 'block', 'reason': CONTINUE_REASON}


def reconcile_checkpoint(checkpoint, state, policy, instruction_id=None):
    """只追加历史；报告不能重置Hook账本，也不等同真实会话验收。"""
    if not isinstance(checkpoint, dict):
        return '报告格式错误'
    instruction_id = instruction_id or state['instruction_id']
    record = state['instructions'][instruction_id]
    if checkpoint.get('work_package', {}).get('instruction_id') != instruction_id:
        return '根用户指令不匹配'
    if checkpoint.get('continuation_count') != record['attempts']:
        return '续转计数不匹配'
    previous = state.get('failure_history', [])
    if checkpoint.get('previous_history') != previous:
        return '已核故障前态不匹配'
    result = assess(checkpoint, policy)
    if result.get('report_errors') or any('历史' in s or '同根因' in s or '新证据' in s or '冻结后' in s or '超过' in s for s in result['blockers']):
        return '；'.join(result.get('report_errors', []) + result['blockers'])
    if 'report' not in checkpoint:
        return '缺阶段报告'
    state['failure_history'] = checkpoint['history']
    return None


def safe_path(relative, base):
    if not isinstance(relative, str) or Path(relative).is_absolute() or '..' in Path(relative).parts:
        raise ValueError('断点路径越界')
    path = (ROOT / relative).resolve()
    if not path.is_relative_to(base.resolve()) or not path.is_file():
        raise ValueError('断点路径不存在或越界')
    return path


def read_checkpoint(message):
    match = re.search(r'<!-- xinhuo-checkpoint: (tools/reports/[^\n<>]+\.json) -->\s*$', message)
    if not match:
        return None
    path = safe_path(match[1], ROOT / 'tools' / 'reports')
    if path.stat().st_size > 1024 * 1024:
        raise ValueError('断点报告过大')
    data = json.loads(path.read_text(encoding='utf-8'))
    for row in data['work_package']['files']:
        source = safe_path(row['path'], ROOT)
        if hashlib.sha256(source.read_bytes()).hexdigest() != row['current_sha256']:
            raise ValueError('断点源文件已变化：' + row['path'])
    for row in data.get('report', {}).get('evidence', []):
        if row.get('status') == 'unmeasured':
            continue
        artifact = safe_path(row['artifact'], ROOT / 'tools' / 'reports')
        if hashlib.sha256(artifact.read_bytes()).hexdigest() != row['sha256']:
            raise ValueError('断点证据哈希不匹配')
    return data


def main():
    try:
        payload = json.load(sys.stdin)
        cwd = Path(payload.get('cwd') or '.').resolve()
        if cwd != ROOT and ROOT not in cwd.parents:
            print('{}')
            return
        if not payload.get('session_id'):
            raise ValueError('缺session_id，不能建立可靠接续')
        cache = Path(os.environ.get('CODEX_HOME', str(Path.home() / '.codex'))) / 'hook-state' / 'minecraft'
        cache.mkdir(parents=True, exist_ok=True, mode=0o700)
        # 单一项目账本+互斥原子写；不用会话ID作为预算存储键。
        path = cache / 'project-v2.json'
        with (cache / 'project-v2.lock').open('a') as lock:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
            if not path.exists() and list(cache.glob('*.json')):
                raise ValueError('发现旧会话账本，先人工核并历史，禁止自动清零')
            state = json.loads(path.read_text()) if path.exists() else {'schema_version': 2}
            if state.get('schema_version') != 2:
                raise ValueError('账本版本未知')
            checkpoint = read_checkpoint(payload.get('last_assistant_message') or '') if payload.get('hook_event_name') == 'Stop' else None
            result = evaluate(payload, state, checkpoint)
            temporary = path.with_suffix(f'.{os.getpid()}.tmp')
            temporary.write_text(json.dumps(state, ensure_ascii=False), encoding='utf-8')
            temporary.replace(path)
        print(json.dumps(result, ensure_ascii=False))
    except (OSError, ValueError, KeyError, TypeError, AttributeError, IndexError) as error:
        print(json.dumps({'systemMessage': '结束检查不可用，自动续做停止；保存现场，未完成不算通过：' + str(error)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
