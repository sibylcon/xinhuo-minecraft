#!/usr/bin/env python3
"""从既有权威记录生成只读管理视图；无需服务端、端口或第三方依赖。"""
from __future__ import annotations

import argparse
from collections import Counter
import csv
import datetime as dt
import fcntl
import hashlib
import html
import json
import os
from pathlib import Path
import re
import signal
import sqlite3
import subprocess
import sys
import time
import uuid

ROOT = Path(__file__).resolve().parents[2]
CARD_RE = re.compile(r'(?<![A-Za-z0-9])([A-Z]+\d+[A-Za-z]*)(?![A-Za-z0-9])')
PHASES = {'M0': '可行性与风险补证', 'M1': '一阶到二阶完整可玩', 'M2': '中期三到六阶',
          'M3': '终局七到十阶', 'M4': '全量生活与长期循环', 'M5': '多人稳定与长期恢复'}
PHASE_ORDER = ['未开发', '开发中', '静检通过', '实测通过', '已上线', '阻塞', '待核验']
PASS_OUTCOMES = {'通过', '技术验收通过', '本地技术验收通过', '自检通过', 'pass', 'passed'}


def passed(outcome):
    return isinstance(outcome, str) and outcome in PASS_OUTCOMES


def explicit_failure(payload):
    if not isinstance(payload, dict):
        return False
    for key in ('ok', 'passed', 'success'):
        if payload.get(key) is False:
            return True
    if payload.get('returncode', 0) not in (0, None) or payload.get('退出码', 0) not in (0, None):
        return True
    if any(isinstance(payload.get(key), (int, float)) and payload[key] > 0 for key in ('失败', 'failed', 'failures')):
        return True
    if isinstance(payload.get('review'), dict) and payload['review'].get('verdict') == 'fail':
        return True
    checks = payload.get('checks')
    if isinstance(checks, dict) and any(v is not True for v in checks.values()):
        return True
    if isinstance(checks, list) and any(v is False or explicit_failure(v) for v in checks):
        return True
    scenario = scenario_outcome(payload)
    return bool(scenario and scenario['outcome'] == '失败')


def now():
    return dt.datetime.now(dt.timezone(dt.timedelta(hours=8))).isoformat(timespec='seconds')


def sha(path):
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None


def read(path):
    try:
        return path.read_text(encoding='utf-8-sig')
    except (OSError, UnicodeError):
        return ''


def json_read(path, default=None):
    try:
        return json.loads(path.read_text(encoding='utf-8-sig'))
    except (OSError, ValueError):
        return {} if default is None else default


def atomic(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
    tmp.write_text(value, encoding='utf-8')
    tmp.replace(path)


def dump(path, value):
    atomic(path, json.dumps(value, ensure_ascii=False, indent=2) + '\n')


def git(root, *args):
    result = subprocess.run(['git', '-c', 'core.fsmonitor=false', *args], cwd=root,
                            capture_output=True, text=True, errors='replace', timeout=60)
    return result.stdout.strip() if result.returncode == 0 else ''


def safe_path(root, relative):
    if not isinstance(relative, str) or not relative or Path(relative).is_absolute():
        return None
    path = root / relative
    if '..' in Path(relative).parts or not path.resolve().is_relative_to(root.resolve()):
        return None
    return path


def reference(root, relative, line=None):
    path = safe_path(root, relative)
    return {'path': relative, 'exists': bool(path and path.is_file()),
            'sha256': sha(path) if path and path.is_file() and path.stat().st_size < 8_000_000 else None,
            'line': line}


def status_of(text):
    header = next((x for x in text.splitlines()[:8] if x.startswith('状态：')), '')
    state = re.split('[｜|]', header, maxsplit=1)[0]
    for marker, name in [('✅', '已验收'), ('☑', '自检通过'), ('🔍', '待验收'),
                         ('❌', '失败退回'), ('⏸', '阻塞'), ('🔄', '开发中'), ('⬜', '未开发')]:
        if marker in state:
            return name, state.replace('状态：', '').strip()
    return '待核验', state or '缺少标准状态行'


def mentions(text):
    # 仅提取项目相对路径，不把本地凭据、任意URL或命令当成可点击证据。
    patterns = re.findall(r'`([^`\n]+)`', text)
    patterns += re.findall(r'(?<![\w/])((?:pack|tools|docs|work)/[^\s`<>，；、）)\]}]+)', text)
    result = []
    for item in patterns:
        item = item.strip('"\'。;:')
        if item.startswith(('pack/', 'tools/', 'docs/', 'work/')) and not any(c in item for c in '*?<>\n'):
            if not item.endswith('/') and ' ' not in item and item not in result:
                result.append(item)
    return result


def check_hashes(root, payload):
    expected = {}
    # 输入文件/开工哈希不是验证完成后的源，不参与“当前有效”判断。
    for key in ('源文件SHA256', '交付文件SHA256', 'after', 'source_hashes', 'final_hashes'):
        value = payload.get(key, {}) if isinstance(payload, dict) else {}
        if isinstance(value, dict):
            expected.update({p: h for p, h in value.items() if isinstance(h, str) and re.fullmatch('[a-fA-F0-9]{64}', h)})
    result = []
    for relative, expected_sha in expected.items():
        path = safe_path(root, relative)
        actual = sha(path) if path and path.is_file() else None
        result.append({'path': relative, 'expected': expected_sha, 'actual': actual,
                       'matches': actual == expected_sha})
    return result


def scenario_outcome(payload):
    """场景任何阶段报错/假断言均失败；空断言绝不计通过。"""
    phases = payload.get('phases')
    if not isinstance(phases, (list, dict)):
        return None
    assertions, failures = 0, 0
    for phase in phases.values() if isinstance(phases, dict) else phases:
        if not isinstance(phase, dict):
            continue
        if phase.get('error') or phase.get('ok') is False:
            failures += 1
        checks = phase.get('checks', {})
        if isinstance(checks, dict):
            assertions += len(checks)
            failures += sum(value is not True for value in checks.values())
        for result in phase.get('results', []):
            if isinstance(result, dict) and 'ok' in result:
                assertions += 1
                failures += result['ok'] is not True
    return {'outcome': '失败' if failures else '通过' if assertions else '无断言',
            'assertions': assertions, 'failures': failures}


def deployment_proof(root, proof, hashes):
    """部署需独立落地报告，与本次验证的完整源哈希及版本绑定。"""
    path = safe_path(root, proof.get('deployment_evidence'))
    if not path or not path.is_file() or not hashes or any(not h['matches'] for h in hashes):
        return False
    payload = json_read(path)
    if not isinstance(payload, dict) or not passed(payload.get('outcome')) or explicit_failure(payload) or payload.get('environment') != 'production':
        return False
    sources = {h['path']: h['actual'] for h in hashes}
    binding = hashlib.sha256(json.dumps(sources, sort_keys=True, separators=(',', ':')).encode()).hexdigest()
    return (bool(proof.get('version')) and payload.get('version') == proof['version']
            and payload.get('source_hashes') == sources and proof.get('deployed_source_hash') == binding
            and payload.get('deployed_source_hash') == binding)


def report_info(root, relative):
    path = safe_path(root, relative)
    if not path or not path.is_file():
        return {'path': relative, 'exists': False, 'outcome': '证据缺失', 'hashes': []}
    if path.suffix.lower() != '.json' or path.stat().st_size > 8_000_000:
        return {'path': relative, 'exists': True, 'outcome': '原始记录（未自动判定）', 'hashes': []}
    payload = json_read(path)
    if not isinstance(payload, dict):
        return {'path': relative, 'exists': True, 'outcome': '非结论格式', 'hashes': []}
    result = scenario_outcome(payload)
    explicit = payload.get('outcome', payload.get('状态', payload.get('status', '')))
    outcome = result['outcome'] if result else str(explicit) if explicit else '原始记录（未自动判定）'
    # 一个曾经通过的报告不能掩盖其中显式失败或失败复核。
    checks = payload.get('checks', [])
    if explicit_failure(payload):
        outcome = '失败'
    checks_verified = bool(result and result['outcome'] == '通过') or (
        isinstance(checks, dict) and bool(checks) and all(x is True for x in checks.values())) or (
        isinstance(checks, list) and bool(checks) and all(isinstance(x, dict) and
            (x.get('ok') is True or x.get('passed') is True) and not explicit_failure(x) for x in checks))
    hashes = check_hashes(root, payload)
    coverage = payload.get('requirement_coverage', {})
    if not isinstance(coverage, dict):
        coverage = {}
    coverage = {key: dict(value, _deployment_validated=deployment_proof(root, value, hashes))
                for key, value in coverage.items() if isinstance(value, dict)}
    return {'path': relative, 'exists': True, 'sha256': sha(path), 'outcome': outcome,
            'evidence_level': payload.get('evidence_level', payload.get('证据等级', '对（场景局部）' if result else '未标明')),
            'unverified': payload.get('unverified', payload.get('未测', [])),
            'hashes': hashes, 'scenario': result,
            'checks_verified': checks_verified,
            'requirement_coverage': coverage,
            'time': payload.get('completed_at', payload.get('时间', payload.get('time', '')))}


def runner_state(root):
    work = root / 'work/continuous'
    state = json_read(work / 'status.json')
    control = json_read(work / 'control.json')
    lock_path = work / 'runner.lock'
    held = None
    # 不创建runner锁或数据库；仅对既有锁做非阻塞探测，不靠陈旧PID猜存活。
    if lock_path.is_file():
        try:
            with lock_path.open('r') as handle:
                try:
                    fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    held = False
                    fcntl.flock(handle, fcntl.LOCK_UN)
                except BlockingIOError:
                    held = True
        except OSError:
            held = None
    if held is True:
        live = '运行中' if control.get('action') not in ('pause', 'stop') else '正在安全暂停或停止'
    elif held is False:
        live = '已停止' if control.get('action') == 'stop' else '已暂停' if control.get('action') == 'pause' else '未运行'
    else:
        live = '运行状态未知'
    result = {'live': live, 'lock_held': held, 'recorded_status': state.get('status', '无记录'),
              'recorded_at': state.get('updated_at'), 'current_task': state.get('current_task') if held else '',
              'last_task': state.get('current_task', ''), 'phase': state.get('phase', ''),
              'message': state.get('message', ''), 'usage': state.get('usage', []),
              'events': state.get('events', [])[-20:], 'tasks': state.get('tasks', []),
              'planning': json_read(work / 'planning.json'), 'control': control,
              'source': 'work/continuous/status.json', 'queue': [], 'db_error': None}
    database = work / 'state.sqlite3'
    if database.is_file():
        try:
            with sqlite3.connect(database.as_uri() + '?mode=ro', uri=True, timeout=2) as db:
                db.row_factory = sqlite3.Row
                result['queue'] = [dict(x) for x in db.execute(
                    'SELECT id,status,attempts,summary,report,updated_at FROM tasks ORDER BY updated_at DESC')]
        except sqlite3.Error as error:
            result['db_error'] = str(error)
    return result



def read_task_document(root, path):
    """展开显式历史记录，原卡路径与当前头部保持不变；坏归档必须阻止构建。"""
    root, path = Path(root), Path(path)
    text = read(path)
    directives = re.findall(r'^[ \t]*<!--\s*/?task-record-archive\b', text, re.M)
    if not directives:
        return text, []
    pattern = (r'^[ \t]*<!-- task-record-archive path="([^"\r\n]+)" '
               r'sha256="([0-9a-f]{64})" -->\r?\n'
               r'.*?^[ \t]*<!-- /task-record-archive -->[ \t]*(?=\r?$)')
    matches = list(re.finditer(pattern, text, re.M | re.S))
    if len(directives) != 2 or len(matches) != 1:
        raise ValueError('任务历史归档标记无效或重复：' + str(path))
    match = matches[0]
    relative, expected = match.group(1, 2)
    parts = Path(relative).parts
    if (Path(relative).is_absolute() or len(parts) != 2 or parts[0] != '历史记录'
            or parts[1] in ('.', '..') or Path(parts[1]).suffix != '.md'
            or '\\' in relative or any(p == '..' for p in parts)):
        raise ValueError('任务历史归档路径越界：' + str(path))
    task_dir = root / 'docs/任务'
    if path.parent.resolve() != task_dir.resolve():
        raise ValueError('任务历史归档只支持原任务目录：' + str(path))
    archive = path.parent / relative
    if (not archive.resolve().is_relative_to(task_dir.resolve())
            or not archive.resolve().is_relative_to(root.resolve())
            or any(p.is_symlink() for p in (root / 'docs', task_dir, archive.parent, archive))
            or not archive.is_file()):
        raise ValueError('任务历史归档缺失、越界或为符号链接：' + str(archive))
    if archive.stat().st_size > 2_000_000:
        raise ValueError('任务历史归档过大：' + str(archive))
    try:
        payload = archive.read_bytes()
        archived = payload.decode('utf-8')
    except (OSError, UnicodeError) as error:
        raise ValueError('任务历史归档不可读：' + str(archive)) from error
    actual = hashlib.sha256(payload).hexdigest()
    if actual != expected:
        raise ValueError('任务历史归档哈希不符：' + str(archive))
    if not archived.startswith('## 执行记录\n') or re.search(r'^[ \t]*<!--\s*/?task-record-archive\b', archived, re.M):
        raise ValueError('任务历史归档正文或嵌套标记无效：' + str(archive))
    expanded = text[:match.start()] + archived + text[match.end():]
    return expanded, [{'path': str(archive.relative_to(root)), 'sha256': actual, 'bytes': len(payload)}]


def scan_tasks(root):
    tasks = []
    for path in sorted((root / 'docs/任务').glob('*.md')):
        identifier = path.name.split('-', 1)[0]
        if path.name in ('README.md', '历史任务板.md'):
            continue
        standard_id = bool(re.fullmatch('[A-Z]+\d+[A-Za-z]*', identifier))
        text, history_archives = read_task_document(root, path)
        state, declared = status_of(text)
        refs = mentions(text)
        source_refs = [reference(root, p) for p in refs if p.startswith(('pack/', 'tools/scripts/', 'tools/scenarios/', 'tools/ai/', 'tools/project/'))]
        report_refs = [report_info(root, p) for p in refs if p.startswith('tools/reports/')]
        hashes = [h for report in report_refs for h in report.get('hashes', [])]
        failed = [r['path'] for r in report_refs if r['outcome'] == '失败']
        record_section = text.split('## 执行记录', 1)[-1] if '## 执行记录' in text else ''
        level = '未测'
        passed_reports = [r for r in report_refs if r.get('exists') and passed(r.get('outcome'))]
        levels = [report.get('evidence_level') for report in passed_reports]
        if any('对' in str(x) or '机' in str(x) or '端' in str(x) for x in levels):
            level = '实测通过（局部历史）'
        elif any('静' in str(x) for x in levels):
            level = '静检证据'
        elif any(r.get('scenario') for r in report_refs):
            level = '有实测记录，未获通过结论'
        if state in ('已验收', '自检通过') and not report_refs:
            level = '卡片声明，证据待核'
        acceptance = next((line for line in text.splitlines()[:8] if line.startswith('状态：')), '')
        tasks.append({'id': identifier, 'title': text.splitlines()[0].lstrip('# ') if text else path.stem,
                      'path': str(path.relative_to(root)), 'sha256': sha(path), 'declared_status': state,
                      'history_archives': history_archives,
                      'effective_sha256': hashlib.sha256(text.encode('utf-8')).hexdigest(),
                      'declared_text': declared, 'header': acceptance, 'evidence_status': level,
                      'implementation': source_refs, 'reports': report_refs, 'hash_checks': hashes,
                      'stale': any(not h['matches'] for h in hashes), 'historical_failures': failed,
                      'updated_at': dt.datetime.fromtimestamp(path.stat().st_mtime, dt.timezone(dt.timedelta(hours=8))).isoformat(timespec='seconds'),
                      'has_execution': bool(record_section.strip()),
                      'missing_references': [p for p in refs if not any(c in p for c in '：:') and
                                             safe_path(root, p) and not (root / p).exists()]})
    return tasks


def requirement_state(row, linked, children):
    """父需求只有既有矩阵明确结论才可能完成；卡片完成只是局部进展。"""
    source = row.get('当前状态', '')
    if children and any(not x['full_verified'] for x in children):
        full = False
    else:
        full = source in ('实测通过', '已上线', '✅已验收')
    # 正式通过必须有至少一个可查且无漂移/失败的相关报告，不能凭手改矩阵变绿。
    supporting = []
    for task in linked:
        for report in task['reports']:
            proof = report.get('requirement_coverage', {}).get(row.get('需求ID'), {})
            proof_levels = proof.get('evidence_levels', [proof.get('evidence_level')])
            expected_levels = {'人', '久'} if row.get('需求ID') in ('QA-001', 'QA-001-M5') else set()
            if (report.get('exists') and passed(report.get('outcome')) and report.get('hashes')
                    and all(h['matches'] for h in report['hashes']) and proof.get('coverage') == 'full'
                    and proof.get('outcome') == 'pass' and proof.get('environment') and proof.get('checks')
                    and report.get('checks_verified') is True and not explicit_failure(proof)
                    and not proof.get('unverified') and not proof.get('未测')
                    and any(level in ('对', '机', '端', '人', '久') for level in proof_levels)
                    and expected_levels.issubset(set(proof_levels))):
                supporting.append(proof)
    full = full and bool(supporting)
    if full:
        deployed = source == '已上线' and any(p.get('_deployment_validated') is True for p in supporting)
        return ('已上线' if deployed else '实测通过'), True
    if source in ('阻塞', '需批准'):
        return '阻塞', False
    if linked and all(t['declared_status'] == '阻塞' for t in linked):
        return '阻塞', False
    if any(t['declared_status'] in ('开发中', '已验收', '自检通过', '待验收') for t in linked):
        return '开发中', False
    return '未开发', False



def index_tasks(tasks):
    """卡号只能定位唯一任务；历史同号必须显式列出，不能最后一张覆盖前面。"""
    grouped = {}
    for task in tasks:
        grouped.setdefault(task['id'], []).append(task)
    unique = {identifier: items[0] for identifier, items in grouped.items() if len(items) == 1}
    ambiguous = {identifier: [item['path'] for item in items]
                 for identifier, items in grouped.items() if len(items) > 1}
    return unique, ambiguous


def requirements(root, tasks):
    path = root / 'docs/改造/22-需求矩阵.csv'
    with path.open(encoding='utf-8-sig', newline='') as handle:
        rows = list(csv.DictReader(handle))
    by_id, ambiguous = index_tasks(tasks)
    result = []
    for line, row in enumerate(rows, 2):
        ids = [identifier for identifier in dict.fromkeys(CARD_RE.findall(row.get('主线归属', ''))) if identifier not in PHASES]
        links = [by_id[x] for x in ids if x in by_id]
        state, full = requirement_state(row, links, [])
        row_ambiguities = {identifier: ambiguous[identifier] for identifier in ids if identifier in ambiguous}
        if row_ambiguities:
            state, full = '待核验', False
        result.append({'id': row['需求ID'], 'parent': row.get('父需求ID', ''), 'category': row['类别'],
                       'priority': row['优先级'], 'title': row['产品需求'], 'acceptance': row['玩家可理解的验收标准'],
                       'source_status': row['当前状态'], 'status': state, 'full_verified': full,
                       'milestone': row['目标里程碑'], 'assignment': row['主线归属'], 'boundary': row['证据边界'],
                       'task_ids': ids, 'unresolved_tasks': [x for x in ids if x not in by_id],
                       'ambiguous_tasks': row_ambiguities,
                       'source': {'path': str(path.relative_to(root)), 'line': line},
                       'partial_evidence': [t['id'] for t in links if t['reports']],
                       'implementation': sorted(set(r['path'] for t in links for r in t['implementation'])),
                       'reports': sorted(set(r['path'] for t in links for r in t['reports'])),
                       'version': '本地新设计；未认定已上线'})
    for item, row in zip(result, rows):
        children = [x for x in result if x['parent'] == item['id']]
        if children:
            item['status'], item['full_verified'] = requirement_state(row, [by_id[x] for x in item['task_ids'] if x in by_id], children)
        if item['ambiguous_tasks']:
            item['status'], item['full_verified'] = '待核验', False
        item['children'] = [c['id'] for c in children]
    return result


def inventory(root):
    """完整文件元数据清点；Git历史另外盘点，不读存档/凭据/大二进制内容。"""
    files, groups = [], Counter()
    skipped = {'.git', 'node_modules', '__pycache__', '.DS_Store'}
    for directory, dirs, names in os.walk(root, followlinks=False):
        dirs[:] = sorted(d for d in dirs if d not in skipped and not (Path(directory) / d).is_symlink())
        for name in sorted(names):
            path = Path(directory) / name
            rel = str(path.relative_to(root))
            if rel.startswith(('docs/项目管理/', 'work/management/', 'tools/reports/management/')):
                continue
            try:
                stat = path.lstat()
            except OSError:
                continue
            group = rel.split('/')[0]
            groups[group] += 1
            files.append({'path': rel, 'bytes': stat.st_size, 'mtime_ns': stat.st_mtime_ns, 'symlink': path.is_symlink()})
    tracked = git(root, 'ls-files', '-z').split('\0')
    source_hashes = {}
    for relative in tracked:
        path = root / relative
        if relative.startswith(('pack/', 'docs/', 'tools/')) and path.is_file() and path.stat().st_size < 2_000_000:
            if path.suffix.lower() not in ('.jar', '.zip', '.png', '.jpg', '.ogg', '.pdf', '.db', '.gz'):
                source_hashes[relative] = sha(path)
    return {'at': now(), 'files': files, 'counts': dict(groups), 'total_files': len(files),
            'tracked_files': len([x for x in tracked if x]), 'source_hashes': source_hashes,
            'scope': '全目录文件元数据；Git跟踪文本逐文件哈希；不读取凭据/玩家存档内容；依赖及Git对象目录只计排除边界',
            'excluded_directories': sorted(skipped), 'not_semantically_verified': '全文件枚举不等于逐行语义验收；实现判断仅引用可定位源与真实测试'}


def build(root=ROOT, census=False):
    root = Path(root).resolve()
    output = root / 'docs/项目管理'
    tasks = scan_tasks(root)
    reqs = requirements(root, tasks)
    parents = [r for r in reqs if not r['parent']]
    children = [r for r in reqs if r['parent']]
    design = json_read(root / 'tools/reports/management/design-audit.json')
    evidence = json_read(root / 'tools/reports/management/evidence-audit.json')
    status = read(root / 'STATUS.md')
    phases = []
    for identifier, title in PHASES.items():
        items = [r for r in reqs if r['milestone'] == identifier]
        phases.append({'id': identifier, 'title': title, 'parents': len([x for x in items if not x['parent']]),
                       'children': len([x for x in items if x['parent']]), 'full_verified': sum(x['full_verified'] for x in items),
                       'states': dict(Counter(x['status'] for x in items)), 'requirement_ids': [r['id'] for r in items],
                       'note': '目标归属，跨期需求仍需后续覆盖；主子项不重复计算完成率'})
    reports = root / 'tools/reports'
    scenario_counts = Counter()
    scenario_records = []
    for path in sorted((reports / 'scenario').glob('*.json')):
        payload = json_read(path)
        result = scenario_outcome(payload) if isinstance(payload, dict) else None
        if result:
            scenario_counts[result['outcome']] += 1
            scenario_records.append({'path': str(path.relative_to(root)), **result,
                                     'time': payload.get('time'), 'scenario': payload.get('scenario')})
    census_path = root / 'tools/reports/management/inventory.json'
    if census or not census_path.exists():
        dump(census_path, inventory(root))
        commits = git(root, 'log', '--all', '--date=iso-strict', '--format=%H\t%ad\t%s').splitlines()
        atomic(root / 'tools/reports/management/git-history.tsv', '\n'.join(commits) + '\n')
    inv = json_read(census_path)
    runner = runner_state(root)
    queue = {t['id']: t for t in runner['queue']}
    for task in tasks:
        task['queue'] = queue.get(task['id'])
        task['requirements'] = [r['id'] for r in reqs if task['id'] in r['task_ids']]
    local_version = re.search(r'^version\s*=\s*"([^"]+)"', read(root / 'pack/pack.toml'), re.M)
    release_line = next((x for x in status.splitlines() if x.startswith('| 线上')), None)
    if release_line is None:
        release_line = next((x for x in status.splitlines() if x.startswith('- 环境：') and '线上' in x), '未找到线上历史记录')
    risks = evidence.get('risks', []) + design.get('conflicts', [])
    _, ambiguous = index_tasks(tasks)
    for identifier, paths in ambiguous.items():
        risks.append({'title': '任务卡同号：' + identifier,
                      'detail': '存在多张同号历史卡，未自动选取或合并证据；请按完整路径核对。', 'paths': paths})
    if not design:
        risks.append({'title': '设计专项审计尚未生成', 'detail': '不推断设计已统一'})
    if not evidence:
        risks.append({'title': '实现专项审计尚未生成', 'detail': '局部证据不代表完整需求通过'})
    stale = [t['id'] for t in tasks if t['stale']]
    payload = {'schema': 1, 'generated_at': now(), 'root': str(root),
               'summary': {'parents': len(parents), 'children': len(children),
                           'full_verified_parents': sum(x['full_verified'] for x in parents),
                           'source_pending': sum(x['source_status'] == '待验证' for x in parents),
                           'task_count': len(tasks), 'task_states': dict(Counter(t['declared_status'] for t in tasks)),
                           'source_status_counts': dict(Counter(r['source_status'] for r in reqs)),
                           'requirements_states': dict(Counter(r['status'] for r in parents)),
                           'stale_task_evidence': len(stale)},
               'git': {'head': git(root, 'rev-parse', 'HEAD'), 'branch': git(root, 'branch', '--show-current'),
                       'commits': git(root, 'rev-list', '--all', '--count'),
                       'changes': git(root, 'status', '--short').splitlines(),
                       'recent': git(root, 'log', '-12', '--date=iso-strict', '--format=%h %ad %s').splitlines()},
               'versions': {'local_label': local_version.group(1) if local_version else '未知',
                            'production_record': release_line, 'production_verified_now': False,
                            'note': '本轮未连正式服。版本号相同不代表源内容相同；新十阶本地源与1.0.22旧包不同。'},
               'milestones': phases, 'requirements': reqs, 'tasks': tasks,
               'runner': runner, 'design': design, 'evidence': evidence, 'risks': risks,
               'scenario_history': {'counts': dict(scenario_counts), 'records': scenario_records,
                                    'note': '历史运行记录，可能同场景先失败后通过；不表示当前版本失败率或需求完成率。'},
               'inventory': {k: v for k, v in inv.items() if k not in ('files', 'source_hashes')},
               'status_source': status, 'stale_task_ids': stale,
               'e2e': json_read(root / 'tools/reports/management/state-change.json'),
               'sources': [reference(root, x) for x in ['AGENTS.md', 'STATUS.md', 'ACCEPTANCE.md', 'docs/任务/README.md',
                              'docs/改造/22-需求矩阵.csv', 'docs/改造/22b-差距与落地.md']]}
    dump(output / 'data.json', payload)
    template = read(Path(__file__).with_name('template.html'))
    embedded = json.dumps(payload, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c').replace('>', '\\u003e').replace('&', '\\u0026')
    if '<!--PROJECT_DATA-->' not in template:
        raise RuntimeError('网页模板缺少数据入口，保留上版网页')
    atomic(output / 'index.html', template.replace('<!--PROJECT_DATA-->', embedded))
    return payload


def fingerprint(root):
    paths = [root / 'STATUS.md', root / 'AGENTS.md', root / 'docs/改造/22-需求矩阵.csv',
             root / 'work/continuous/status.json', root / 'work/continuous/control.json',
             root / 'work/continuous/state.sqlite3', root / 'work/continuous/state.sqlite3-wal',
             root / '.git/HEAD', root / '.git/index', root / '.git/refs/heads/main',
             Path(__file__).with_name('template.html'), Path(__file__)]
    for base in ['docs/任务', 'docs/改造', 'pack', 'tools/scripts', 'tools/scenarios', 'tools/ai/continuous', 'tools/reports']:
        for directory, dirs, names in os.walk(root / base, followlinks=False):
            dirs[:] = [d for d in dirs if d not in ('__pycache__', 'node_modules') and not (Path(directory) / d).is_symlink()]
            if '/tools/reports/' in str(Path(directory)) and any(p in Path(directory).parts for p in ('world', 'region', 'entities', 'poi', 'playerdata')):
                dirs[:] = []
                continue
            for name in names:
                p = Path(directory) / name
                if base == 'pack' or name.endswith(('.json', '.jsonl', '.md', '.py', '.js', '.toml', '.snbt', '.csv', '.tsv', '.properties', '.cfg', '.yaml', '.yml', '.mcfunction', '.txt')):
                    if 'management' in p.parts and name not in ('design-audit.json', 'evidence-audit.json', 'state-change.json'):
                        continue
                    paths.append(p)
    values = []
    for path in sorted(set(paths)):
        try:
            st = path.stat()
            values.append(f'{path}:{st.st_mtime_ns}:{st.st_size}')
        except OSError:
            values.append(str(path) + ':missing')
    return hashlib.sha256('\n'.join(values).encode()).hexdigest()


def watch(root=ROOT, interval=5, max_cycles=None):
    root = Path(root)
    work = root / 'work/management'
    work.mkdir(parents=True, exist_ok=True)
    with (work / 'watch.lock').open('a+') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {'status': '已在更新'}
        lock.seek(0)
        lock.truncate()
        lock.write(str(os.getpid()))
        lock.flush()
        last, cycles = None, 0
        while max_cycles is None or cycles < max_cycles:
            stamp = fingerprint(root)
            error = None
            if stamp != last:
                try:
                    result = build(root)
                    last = stamp
                    dump(work / 'watch.json', {'status': '自动更新中', 'pid': os.getpid(), 'checked_at': now(),
                                               'generated_at': result['generated_at'], 'fingerprint': stamp,
                                               'interval_seconds': interval, 'last_error': None})
                except Exception as exc:
                    error = str(exc)
            if error:
                dump(work / 'watch.json', {'status': '更新失败', 'checked_at': now(), 'last_error': error})
            cycles += 1
            if max_cycles is None or cycles < max_cycles:
                time.sleep(interval)
    return {'status': '观察结束', 'cycles': cycles}


def watcher_running(root=ROOT):
    path = Path(root) / 'work/management/watch.lock'
    if not path.exists():
        return False
    with path.open() as handle:
        try:
            fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
            fcntl.flock(handle, fcntl.LOCK_UN)
            return False
        except BlockingIOError:
            return True


def start(root=ROOT):
    root = Path(root)
    if watcher_running(root):
        return {'status': '已在自动更新'}
    work = root / 'work/management'
    work.mkdir(parents=True, exist_ok=True)
    with (work / 'watch.log').open('a') as log:
        process = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), 'watch', '--root', str(root)],
                                   cwd=root, stdin=subprocess.DEVNULL, stdout=log, stderr=log,
                                   start_new_session=True, close_fds=True)
    return {'status': '自动更新已启动', 'pid': process.pid, 'page': str(root / 'docs/项目管理/index.html')}


def main():
    parser = argparse.ArgumentParser(description='薪火项目进度：不联网、不监听端口的只读网页')
    parser.add_argument('action', choices=['build', 'watch', 'start', 'status'])
    parser.add_argument('--root', type=Path, default=ROOT)
    parser.add_argument('--census', action='store_true')
    parser.add_argument('--interval', type=float, default=5)
    args = parser.parse_args()
    if args.action == 'build':
        state = build(args.root, census=args.census)
        print(json.dumps({'status': '已生成', 'at': state['generated_at'], **state['summary']}, ensure_ascii=False))
    elif args.action == 'watch':
        print(json.dumps(watch(args.root, args.interval), ensure_ascii=False))
    elif args.action == 'start':
        print(json.dumps(start(args.root), ensure_ascii=False))
    else:
        print(json.dumps({'watcher_running': watcher_running(args.root),
                          'watcher': json_read(args.root / 'work/management/watch.json'),
                          'runner': runner_state(args.root)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
