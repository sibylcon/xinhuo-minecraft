#!/usr/bin/env python3
"""项目结束检查：纠正明确的提前交断点；不启动模型、不修改任务或游戏源。"""
import hashlib
import json
import os
from pathlib import Path
import re
import sys

ROOT = Path(__file__).resolve().parents[2]
REMINDER = (
    '本项目以整卡收口为目标。检查点保存后继续，不等待用户再说继续。'
    '尚需查源、剩余工作多、完成了部分子项，都不是结束理由。'
    '上下文压力先保存可复核进度并使用当前会话的自动压缩接续；'
    '不要自行用“上下文不足”交断点。真实停止条件仍按AGENTS.md执行，'
    '尤其遵守用户停止、权限与外部条件、失败次数、写源与场景分界及Claude职责。'
    '进度或状态追问先简短回应，再继续原任务；用户明确改任务或停止时服从。'
)
CONTINUE_REASON = (
    '结束检查发现：任务未完成，却准备因阶段进度或上下文压力交断点。'
    '这是同一任务的自动接续，不是新任务；不要扩范围，不要开始另一张卡。'
    '请核对本卡剩余验收，选当前可执行的一项立即继续，保存检查点后仍继续。'
    '如确实触发AGENTS.md停止线，写清事实、证据和剩余项后正常交接。'
    '禁止改验收、伪造完成或为绕过检查更换措辞。'
)


def classify(message):
    """保守识别明确的未完成＋延后，不把谈论规则本身当作执行。"""
    unfinished = re.search(
        r'未完成|未通过|未收口|待续|整卡.{0,10}(?:未|不)|剩余.{0,20}(?:验收|工作|任务|缺口)|'
        r'缺上界\D*[1-9]|未记录\D*[1-9]', message)
    defer = re.search(
        r'上下文.{0,20}(?:不足|不够|太长)|下(?:一|个一)(?:个)?会话|新开.{0,8}会话|'
        r'(?:说|回复|输入).{0,6}[「“\"\']?继续|(?:交|留|保存).{0,6}断点|'
        r'本轮.{0,8}(?:到此|先到)|暂(?:时)?停手', message)
    if not (unfinished and defer):
        return False
    # 可核实停止线的说明不由关键字拦截器取代；不阻止职责交接。
    allowed = re.search(
        r'Claude\s*窗口|用户(?:要求|明确|让).{0,5}(?:停止|暂停)|'
        r'(?:权限|外部条件).{0,15}阻塞|(?:同一项|夹具).{0,20}[23２３三两二].{0,5}轮.{0,8}(?:不过|失败)|'
        r'(?:到达|已到).{0,12}写源.{0,12}场景.{0,12}分界', message)
    return not allowed


def evaluate(payload, state):
    event = payload.get('hook_event_name')
    if event == 'SessionStart':
        return {'hookSpecificOutput': {'hookEventName': event, 'additionalContext': REMINDER}}
    if event == 'UserPromptSubmit':
        prompt = payload.get('prompt', '').strip()
        if prompt == CONTINUE_REASON:
            return {}
        state['read_only'] = bool(re.fullmatch(r'(?:状态|只看状态|只查状态|先别做|先不做)[。！!\s]*', prompt))
        state['stopped'] = bool(re.fullmatch(r'(?:停止|暂停|停下|先停(?:一下)?|别继续(?:了)?)[。！!\s]*', prompt))
        state['turn'] = payload.get('turn_id')
        state['attempts'] = 0
        return {'hookSpecificOutput': {'hookEventName': event, 'additionalContext': REMINDER}}
    if event != 'Stop' or state.get('read_only') or state.get('stopped'):
        return {}
    message = payload.get('last_assistant_message') or ''
    if not classify(message):
        return {}
    attempts = state.get('attempts', 0)
    # 防止不可控续转：明确告知未纠正，绝不把上限当任务成功。
    if attempts >= 3:
        return {'systemMessage': '结束检查已连续纠正三次，模型仍在提前交断点。自动续做已止损，本任务仍未完成；请检查实际阻塞，不能标成通过。'}
    state['attempts'] = attempts + 1
    return {'decision': 'block', 'reason': CONTINUE_REASON}


def main():
    payload = json.load(sys.stdin)
    cwd = Path(payload.get('cwd') or '.').resolve()
    if cwd != ROOT and ROOT not in cwd.parents:
        print('{}')
        return
    sid = payload.get('session_id')
    if not sid:
        print(json.dumps({'systemMessage': '结束检查缺session_id，本次未运行自动续做。'}, ensure_ascii=False))
        return
    key = hashlib.sha256(str(sid).encode()).hexdigest()
    cache = Path(os.environ.get('CODEX_HOME', str(Path.home() / '.codex'))) / 'hook-state' / 'minecraft'
    cache.mkdir(parents=True, exist_ok=True, mode=0o700)
    path = cache / (key + '.json')
    try:
        state = json.loads(path.read_text()) if path.exists() else {}
    except (OSError, ValueError):
        state = {}
    result = evaluate(payload, state)
    temporary = path.with_suffix(f'.{os.getpid()}.tmp')
    temporary.write_text(json.dumps(state, ensure_ascii=False))
    temporary.replace(path)
    print(json.dumps(result, ensure_ascii=False))


if __name__ == '__main__':
    main()
