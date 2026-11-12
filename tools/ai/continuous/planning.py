"""从现有在途卡补齐执行元数据，保持原卡目标与写入范围。"""

import fnmatch
import hashlib
import json
from pathlib import Path
import re
import shlex
import uuid


CARD_ID = r'[A-Z][A-Za-z0-9]*'


def section(text, heading):
    match = re.search(r'^## ' + re.escape(heading) + r'\s*\n(.*?)(?=^## |\Z)', text, re.M | re.S)
    return match.group(1) if match else ''


def dependencies(text):
    header = next((line for line in text.splitlines()[:5] if line.startswith('状态：')), '')
    value = header.split('依赖：', 1)[-1].split('｜')[0] if '依赖：' in header else ''
    result = set(re.findall(r'(?<![A-Za-z0-9])' + CARD_ID + r'(?![A-Za-z0-9])', value))
    for prefix, first, last in re.findall(r'([A-Z]+)(\d+)\s*[–—－-]\s*\1(\d+)', value):
        result.update(prefix + str(number) for number in range(int(first), int(last) + 1))
    return sorted(result)


def active_ids(root):
    status = (root / 'STATUS.md').read_text()
    current = status.split('- 可接的卡', 1)[-1].split('- 后续', 1)[0] if '- 可接的卡' in status else ''
    board = (root / 'docs/任务/README.md').read_text().split('## 旧卡', 1)[0]
    identifiers = re.findall(r'(?<![A-Za-z0-9])' + CARD_ID + r'(?![A-Za-z0-9])', current)
    identifiers += re.findall(r'^\|\s*\[(' + CARD_ID + r')\]\(', board, re.M)
    # M0-M5 是里程碑，不是任务卡；不能被 STATUS/施工包文字误收进自动队列。
    return list(dict.fromkeys(identifier for identifier in identifiers if identifier not in {f'M{n}' for n in range(6)}))


def parse_command(command):
    if any(symbol in command for symbol in (';', '|', '&', '$', '`', '\n', '<', '>')):
        raise ValueError('测试命令包含占位符或shell语法')
    argv = shlex.split(command)
    if argv and argv[0] in ('python3', '/usr/bin/python3'):
        argv[0] = '/usr/bin/python3'
        script = next((arg for arg in argv[1:] if not arg.startswith('-')), '')
        if any(arg in ('-c', '-m') for arg in argv) or not re.fullmatch(r'tools/scripts/[A-Za-z0-9_]+\.py', script):
            raise ValueError('测试仅接受项目内明确Python脚本')
        if Path(script).name.startswith(('deploy', 'restore', 'reset')):
            raise ValueError('测试命令涉及受保护操作')
        if script == 'tools/scripts/scenario.py':
            argv = ['tools/scripts/remote.sh', 'scenario'] + argv[argv.index(script) + 1:]
    elif argv[:2] == ['tools/scripts/remote.sh', 'scenario']:
        if len(argv) < 3 or not re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]*', argv[2]):
            raise ValueError('场景名未明确')
    else:
        raise ValueError('测试入口尚未支持')
    return argv


def original_scope(root, text):
    line = next((line for line in text.splitlines()[:6] if line.startswith('写入范围：')), '')
    declared = [item for item in re.findall(r'`([^`]+)`', line)
                if item not in ('STATUS.md', 'docs/踩坑.md')]
    if not declared:
        raise ValueError('原卡缺少明确写入范围')
    for item in declared:
        path = Path(item)
        if path.is_absolute() or '..' in path.parts or path.parts[0] not in ('pack', 'tools', 'docs'):
            raise ValueError('原卡包含受保护写入范围')
        if not (root / item).resolve().is_relative_to(root.resolve()):
            raise ValueError('原卡范围含外部链接')
    ambiguous = '对应' in line or '语言文件' in line or any(item.endswith('/') or '*' in item for item in declared)
    return declared, ambiguous


def production_card(text):
    title = text.splitlines()[0]
    if re.search(r'发布|上线|正式服|重置|充值|推送', title):
        return True
    acceptance = section(text, '验收')
    return bool(re.search(r'(?:ssh\s|mc update|git push|正式服.{0,5}(?:重启|修改|转换|更新)|线上.{0,5}(?:重启|修改|转换|更新))', acceptance))


def regression_commands(text):
    acceptance = section(text, '验收').replace('`', '')
    groups = re.findall(r'回归\s*([a-z][a-z0-9_]*(?:\s*[、,，]\s*[a-z][a-z0-9_]*)*)', acceptance)
    return [['tools/scripts/remote.sh', 'scenario', name]
            for group in groups for name in re.split(r'\s*[、,，]\s*', group)]


def deterministic_spec(root, identifier, text, priority):
    declared, ambiguous = original_scope(root, text)
    checks, starred = [], []
    for line in section(text, '验收').splitlines():
        for command in re.findall(r'`([^`]+)`', line):
            if command.startswith(('python3 ', '/usr/bin/python3 ', 'tools/scripts/remote.sh ')):
                argv = parse_command(command)
                if argv not in checks:
                    checks.append(argv)
                if '★' in line and argv not in starred:
                    starred.append(argv)
    for argv in regression_commands(text):
        if argv not in checks:
            checks.append(argv)
    if not checks:
        raise ValueError('验收未给出明确可执行命令')
    if ambiguous:
        raise ValueError('原卡含目录、通配符或对应语言文件，需要只读规划展开')
    return {'id': identifier, 'title': text.splitlines()[0].lstrip('# '), 'priority': priority,
            'depends': dependencies(text), 'write': declared, 'checks': checks,
            'review_checks': starred or checks[:1], 'risk': 'development',
            'needs_server': '要起测试服：是' in text.split('## 目标', 1)[0],
            'evidence_level': '对' if any(argv[:2] == ['tools/scripts/remote.sh', 'scenario'] for argv in checks) else '静',
            'acceptance_notes': section(text, '验收').strip()}


def validate_spec(root, identifier, text, payload, priority):
    spec = payload.get('continuous', payload) if isinstance(payload, dict) else {}
    if spec.get('id') != identifier or sorted(spec.get('depends', [])) != dependencies(text):
        raise ValueError('规划改变卡号或依赖')
    declared, _ = original_scope(root, text)
    writes = spec.get('write', [])
    if not writes or not isinstance(writes, list):
        raise ValueError('规划没有展开写入范围')
    for name in writes:
        if not isinstance(name, str):
            raise ValueError('写入路径格式错误')
        path = Path(name)
        if path.is_absolute() or '..' in path.parts or any(char in name for char in '*?['):
            raise ValueError('规划范围未明确或越界')
        permitted = any(name == item or (item.endswith('/') and name.startswith(item)) or
                        ('*' in item and fnmatch.fnmatchcase(name, item)) for item in declared)
        language = '对应' in text.split('## 目标', 1)[0] and '语言文件' in text.split('## 目标', 1)[0]
        permitted = permitted or (language and name.startswith('pack/') and path.name == 'zh_cn.json' and (root / name).is_file())
        if not permitted or not (root / name).resolve().is_relative_to(root.resolve()) or (root / name).is_symlink():
            raise ValueError('规划扩大原卡写入范围 ' + name)
    for key in ('checks', 'review_checks'):
        if not isinstance(spec.get(key), list) or not spec[key]:
            raise ValueError('规划缺少测试或独立复核')
        spec[key] = [parse_command(shlex.join(argv)) for argv in spec[key]]
    if not all(command in spec['checks'] for command in spec['review_checks']):
        raise ValueError('独立复核命令必须来自本卡验收命令')
    # 原卡已有明确命令必须完整保留，规划只能补齐占位和场景，不得删减。
    for command in re.findall(r'`([^`]+)`', section(text, '验收')):
        if command.startswith(('python3 ', '/usr/bin/python3 ', 'tools/scripts/remote.sh ')) and '<' not in command:
            if parse_command(command) not in spec['checks']:
                raise ValueError('规划遗漏原卡明确验收命令')
    if not all(argv in spec['checks'] for argv in regression_commands(text)):
        raise ValueError('规划遗漏原卡点名回归场景')
    result = {key: spec[key] for key in ('id', 'title', 'depends', 'write', 'checks', 'review_checks')}
    result.update(priority=priority, risk='development',
                  needs_server='要起测试服：是' in text.split('## 目标', 1)[0],
                  evidence_level='对' if any(argv[:2] == ['tools/scripts/remote.sh', 'scenario'] for argv in spec['checks']) else '静',
                  acceptance_notes=section(text, '验收').strip())
    return result


def _save(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
    temporary.write_text(json.dumps(value, ensure_ascii=False, indent=2) + '\n')
    temporary.replace(path)


def import_next(engine):
    """无就绪卡时调用。成功补齐一张原卡返回True，随后runner.refresh重新选卡。"""
    root = engine.root
    state_path = engine.work / 'planning.json'
    try:
        state = json.loads(state_path.read_text())
    except (OSError, ValueError):
        state = {}
    discovered = {card['id']: card for card in engine.discovered}
    done = engine.completed()
    for index, identifier in enumerate(active_ids(root)):
        card = discovered.get(identifier)
        if not card or card['status'] != 'pending' or identifier in done:
            continue
        path = root / card['card']
        claim = {'id': identifier, '_paths': [card['card']]}
        if engine.claimed(claim):
            continue
        text = path.read_text()
        header = next((line for line in text.splitlines()[:5] if line.startswith('状态：')), '')
        if '⬜' not in header or re.search(r'"continuous"\s*:', text):
            continue
        if not set(dependencies(text)).issubset(done) or production_card(text):
            continue
        signature = hashlib.sha256((text + json.dumps(sorted(done)) + str(engine.config.get('planning_model', ''))).encode()).hexdigest()
        if state.get(identifier, {}).get('fingerprint') == signature:
            continue
        state[identifier] = {'fingerprint': signature, 'status': '正在核实'}
        _save(state_path, state)  # 中断后同一份输入不会重复消耗规划额度。
        priority = max(1, 500 - index)
        try:
            try:
                spec = deterministic_spec(root, identifier, text, priority)
            except ValueError as gap:
                if not engine.config.get('enable_planning_model', True):
                    raise ValueError(str(gap))
                job = {'id': identifier, '_paths': [], '_text': text, '_card': card['card']}
                prompt = ('只读核实本任务原有目标、全部验收和写入范围，补齐自动执行元数据。禁止改文件、调用其他模型。'
                          '最终严格输出JSON，格式为{"continuous":{"id":"卡号","title":"原标题","depends":[],"write":["展开后的原范围文件"],'
                          '"checks":[["明确命令","参数"]],"review_checks":[["至少一项关键实际测试"]]}}。'
                          '只能在原卡范围内展开通配符和目录，保留全部明确测试命令，不能把静检代替真实动作。'
                          '无法确定则输出{"blocked":"具体缺口"}。\n原卡\n' + text + '\n缺口\n' + str(gap))
                result = engine.call(job, 'reviewer', engine.work / 'planning' / (identifier + '-' + signature[:12]), prompt)
                if not result.get('ok'):
                    raise ValueError(result.get('error', '规划调用未完成'))
                raw = result.get('text', '').strip()
                if raw.startswith('```json') and raw.endswith('```'):
                    raw = raw[7:-3].strip()
                payload = json.loads(raw)
                if payload.get('blocked'):
                    raise ValueError(str(payload['blocked']))
                spec = validate_spec(root, identifier, text, payload, priority)
            if engine.claimed(claim):
                raise ValueError('原卡已由其他窗口认领，保留外部变化')
            if path.is_symlink() or path.read_text() != text:
                raise ValueError('原卡已由其他窗口修改，保留外部变化')
            addition = '\n## 自动执行\n```json\n' + json.dumps({'continuous': spec}, ensure_ascii=False, indent=2) + '\n```\n'
            updated = text.replace('\n## 断点核实', addition + '\n## 断点核实', 1) if '\n## 断点核实' in text else text + addition
            temporary = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
            temporary.write_text(updated)
            if path.read_text() != text:
                temporary.unlink()
                raise ValueError('写入前原卡发生变化，保留外部变化')
            temporary.replace(path)
            state[identifier].update(status='已导入', reason='已保留原目标、范围及全部验收文字')
            _save(state_path, state)
            engine.event(identifier + ' 已核实原卡并补齐自动执行入口')
            return True
        except (ValueError, TypeError, KeyError, OSError) as error:
            state[identifier].update(status='阻塞', reason=str(error))
            _save(state_path, state)
            engine.event(identifier + ' 自动导入保留缺口，继续其他独立任务：' + str(error))
    return False
