"""中文聊天入口。状态与控制直接处理，其他问题在研发安全边界交主代理。"""
import datetime
import json
from pathlib import Path
import sys
import time
import uuid

ROOT = Path(__file__).resolve().parents[3]


def read_json(path, default):
    try:
        return json.loads(path.read_text())
    except (OSError, ValueError):
        return default


def append(root, role, text, identifier=None):
    directory = root / 'work/continuous/chat/messages'
    directory.mkdir(parents=True, exist_ok=True)
    identifier = identifier or uuid.uuid4().hex
    record = {'id': identifier, 'role': role, 'text': text,
              'time': datetime.datetime.now().astimezone().isoformat()}
    destination = directory / (str(time.time_ns()) + '-' + identifier + '.json')
    destination.write_text(json.dumps(record, ensure_ascii=False))


def submit(root, text):
    from runner import write_control, start
    text = text.strip()
    if not text or len(text) > 20000:
        raise ValueError('消息须为1到20000字')
    append(root, 'user', text)
    if text in {'暂停', '暂停研发', '先停一下', '停止'}:
        write_control(root, 'pause')
        response = '已通知研发暂停，当前动作会保存断点。'
    elif text in {'启动', '恢复', '继续', '开始研发', '继续研发'}:
        write_control(root, 'run')
        start(root)
        response = '已通知后台接续。任务通过后会自动接下一项。'
    elif text in {'状态', '进度', '现在怎么样', '现在在干什么', '做完了吗'}:
        state = read_json(root / 'work/continuous/status.json', {})
        done = [row['id'] for row in state.get('tasks', []) if row.get('status') == '已完成']
        response = f"当前{state.get('status', '尚未启动')}，{state.get('current_task', '')}{state.get('current_title', '')}，{state.get('phase', '待启动')}。已完成{'、'.join(done) or '暂无'}。"
        blockers = state.get('blockers', [])
        if blockers:
            response += '待解决项为' + '。'.join(item[:200] for item in blockers)
    else:
        directory = root / 'work/continuous/chat/inbox'
        directory.mkdir(parents=True, exist_ok=True)
        identifier = uuid.uuid4().hex
        (directory / (identifier + '.json')).write_text(json.dumps({'id': identifier, 'text': text, 'status': 'pending'}, ensure_ascii=False))
        response = '消息已保存，主代理会在当前研发动作的安全边界处理。进度、暂停和恢复可以随时在这里发送。'
    append(root, 'assistant', response)
    return response


def process_next(engine):
    directory = engine.work / 'chat/inbox'
    for path in sorted(directory.glob('*.json')) if directory.exists() else []:
        item = read_json(path, {})
        if item.get('status') != 'pending' or item.get('retry_after', 0) > time.time():
            continue
        history = sorted((engine.work / 'chat/messages').glob('*.json'))[-12:]
        context = [read_json(row, {}) for row in history]
        task = {'id': 'CHAT', '_paths': []}
        prompt = ('你是薪火项目的主代理，用户在同一个中文窗口与研发系统沟通。阅读实际STATUS和必要项目文件后回答当前问题。'
                  '只读，不改文件，不调用子代理。新需求作为后续设计输入，重大玩法/成本/正式服操作须另获明确批准。'
                  '只讲效果、结果和使用方式，未经执行的能力标未完成。\n最近聊天\n' + json.dumps(context, ensure_ascii=False) +
                  '\n当前消息\n' + item['text'])
        result = engine.call(task, 'worker', engine.work / 'chat/runs' / item['id'], prompt, 'codex')
        if result.get('ok') and result.get('text'):
            append(engine.root, 'assistant', result['text'])
            item['status'] = 'answered'
        else:
            item['retry_after'] = time.time() + 3600
            append(engine.root, 'assistant', '问题已保留，当前模型入口或预算暂时不可用。后台会按额度恢复时间接续。')
        item['result'] = {key: result.get(key) for key in ['model', 'usage', 'classification']}
        path.write_text(json.dumps(item, ensure_ascii=False))
        return True
    return False


if __name__ == '__main__':
    print(submit(ROOT, sys.stdin.read()))
