#!/usr/bin/env python3
"""薪火连续研发：以现有任务卡为依据的单写入者执行与恢复循环。"""
from __future__ import annotations

import argparse
import datetime as dt
import fcntl
import hashlib
import json
import os
from pathlib import Path
import plistlib
import re
import signal
import sqlite3
import subprocess
import sys
import tarfile
import time
import uuid

ROOT = Path(__file__).resolve().parents[3]
STATUS_NAMES = {
    'pending': '待办', 'running': '开发中', 'checking': '测试中',
    'reviewing': '独立复核中', 'done': '已完成', 'blocked': '阻塞',
    'interrupted': '待恢复', 'approval': '待批准',
}


def now():
    return dt.datetime.now().astimezone().isoformat(timespec='seconds')


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest() if path.is_file() else None


def atomic_json(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
    with temporary.open('w', encoding='utf-8') as handle:
        json.dump(value, handle, ensure_ascii=False, indent=2)
        handle.write('\n')
        handle.flush()
        os.fsync(handle.fileno())
    temporary.replace(path)


def atomic_text(path, value, expected=None):
    if expected is not None and digest(path) != expected:
        raise RuntimeError(f'文件已被其他窗口修改，保留现场：{path}')
    path.parent.mkdir(parents=True, exist_ok=True)
    temporary = path.with_name(path.name + '.' + uuid.uuid4().hex + '.tmp')
    with temporary.open('w', encoding='utf-8') as handle:
        handle.write(value)
        handle.flush()
        os.fsync(handle.fileno())
    if expected is not None and digest(path) != expected:
        temporary.unlink()
        raise RuntimeError(f'写入前文件变化，保留现场：{path}')
    temporary.replace(path)


def spec_hash(task):
    value = {key: item for key, item in task.items() if not key.startswith('_')}
    return hashlib.sha256(json.dumps(value, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


def card_state(text):
    line = next((line for line in text.splitlines()[:5] if line.startswith('状态：')), '')
    line = re.split(r'[｜|]', line, maxsplit=1)[0]
    if '✅' in line:
        return 'done'
    if '☑' in line:
        return 'self_checked'
    if '🔄' in line:
        return 'running'
    if '⏸' in line:
        return 'blocked'
    return 'pending'


def read_status(root):
    """状态快照不是存活证明；以非阻塞文件锁核实当前后台。"""
    root = Path(root)
    work = root / 'work/continuous'
    path = work / 'status.json'
    try:
        payload = json.loads(path.read_text()) if path.exists() else {'status': '尚未启动'}
    except (OSError, ValueError):
        payload = {'status': '状态文件不可读'}
    held = False
    lock_path = work / 'runner.lock'
    if lock_path.exists():
        try:
            with lock_path.open('r') as handle:
                try:
                    fcntl.flock(handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
                    fcntl.flock(handle, fcntl.LOCK_UN)
                except BlockingIOError:
                    held = True
        except OSError:
            payload['runtime_warning'] = '无法核实运行锁，运行状态未知'
    payload['runner_lock_held'] = held
    payload['snapshot_stale'] = not held
    if not held and payload.get('status') not in ('已停止', '尚未启动', '状态文件不可读'):
        payload['snapshot_status'] = payload.get('status')
        payload['status'] = '后台未运行，显示最后快照'
    return payload


def owned_paths(root, declared):
    result = []
    forbidden = {'.git', 'ops', 'dist', 'test-server'}
    for entry in declared:
        if not isinstance(entry, str):
            raise ValueError('写入范围必须逐项列出路径')
        relative = Path(entry)
        if relative.is_absolute() or '..' in relative.parts or not relative.parts or relative.parts[0] in forbidden:
            raise ValueError(f'写入范围越界：{entry}')
        candidates = sorted(root.glob(entry)) if any(char in entry for char in '*?[') else [root / entry]
        for path in candidates:
            resolved = path.resolve()
            if not resolved.is_relative_to(root.resolve()):
                raise ValueError(f'写入范围含外部链接：{entry}')
            if path.is_dir():
                result.extend(str(child.relative_to(root)) for child in path.rglob('*') if child.is_file())
            else:
                result.append(str(path.relative_to(root)))
    return sorted(set(result))


def overlap(left, right):
    return any(a == b or a.startswith(b.rstrip('/') + '/') or b.startswith(a.rstrip('/') + '/')
               for a in left for b in right)


def review_result(text):
    text = text.strip()
    match = re.fullmatch(r'```(?:json)?\s*(.*?)\s*```', text, re.S)
    if match:
        text = match.group(1)
    try:
        result = json.loads(text)
    except (TypeError, ValueError):
        return None
    if not isinstance(result, dict) or result.get('verdict') not in ('pass', 'fail'):
        return None
    if not isinstance(result.get('checks_run'), list) or not isinstance(result.get('summary'), str):
        return None
    return result


class Engine:
    def __init__(self, root, caller=None, checker=None, sleeper=time.sleep):
        self.root = Path(root).resolve()
        self.work = self.root / 'work/continuous'
        self.work.mkdir(parents=True, exist_ok=True)
        self.db = sqlite3.connect(self.work / 'state.sqlite3', timeout=10)
        self.db.row_factory = sqlite3.Row
        self.db.executescript('''
            PRAGMA journal_mode=WAL;
            PRAGMA synchronous=FULL;
            CREATE TABLE IF NOT EXISTS tasks (
                id TEXT PRIMARY KEY, spec_hash TEXT, status TEXT, attempts INTEGER DEFAULT 0,
                fingerprint TEXT, summary TEXT DEFAULT '', report TEXT DEFAULT '',
                run_dir TEXT DEFAULT '', updated_at TEXT, pid INTEGER, snapshot TEXT DEFAULT '', retry_after REAL
            );
            CREATE TABLE IF NOT EXISTS calls (
                id INTEGER PRIMARY KEY, at TEXT, task TEXT, role TEXT, model TEXT DEFAULT '待返回',
                status TEXT DEFAULT 'reserved', usage TEXT DEFAULT '{}', reserved_tokens INTEGER DEFAULT 0
            );
            CREATE TABLE IF NOT EXISTS events (id INTEGER PRIMARY KEY, at TEXT, message TEXT);
        ''')
        columns = {row['name'] for row in self.db.execute('PRAGMA table_info(tasks)')}
        if 'retry_after' not in columns:
            self.db.execute('ALTER TABLE tasks ADD COLUMN retry_after REAL')
            self.db.commit()
        call_columns = {row['name'] for row in self.db.execute('PRAGMA table_info(calls)')}
        if 'reserved_tokens' not in call_columns:
            self.db.execute('ALTER TABLE calls ADD COLUMN reserved_tokens INTEGER DEFAULT 0')
            self.db.commit()
        if caller is None or checker is None:
            import models
            caller = caller or models.call_model
            checker = checker or models.run_check
        self.caller = caller
        self.checker = checker
        self.sleep = sleeper
        self.config = {}
        self.tasks = {}
        self.discovered = []
        self.inputs = {}
        self.current = None
        self.phase = '准备'
        self.model = ''
        self.message = ''
        self.next_task = ''
        self.run_id = dt.datetime.now().strftime('%Y%m%d-%H%M%S-') + uuid.uuid4().hex[:8]
        self.lock_handle = None
        self.last_progress_publish = 0

    def close(self):
        self.db.close()
        if self.lock_handle:
            self.lock_handle.close()

    def lock(self):
        self.lock_handle = (self.work / 'runner.lock').open('a+')
        try:
            fcntl.flock(self.lock_handle, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            self.lock_handle.close()
            self.lock_handle = None
            return False
        self.lock_handle.seek(0)
        self.lock_handle.truncate()
        self.lock_handle.write(str(os.getpid()))
        self.lock_handle.flush()
        return True

    def event(self, message):
        self.message = message
        self.db.execute('INSERT INTO events(at,message) VALUES(?,?)', (now(), message))
        self.db.commit()

    def control(self):
        path = self.work / 'control.json'
        try:
            action = json.loads(path.read_text()).get('action', 'run')
        except (OSError, ValueError):
            action = 'run'
        return action if action in ('run', 'pause', 'stop') else 'pause'

    def progress(self, value):
        if self.control() in ('pause', 'stop'):
            raise InterruptedError('用户暂停或停止，保存当前进度')
        if isinstance(value, dict):
            self.model = value.get('model', self.model)
            self.message = value.get('message', self.message)
        if time.monotonic() - self.last_progress_publish >= 1 or value.get('event') == 'model.started':
            self.publish()
            self.last_progress_publish = time.monotonic()

    def refresh(self):
        path = self.root / 'tools/ai/continuous/config.json'
        self.config = json.loads(path.read_text()) if path.exists() else {}
        sources = ['AGENTS.md', 'STATUS.md', 'docs/任务/README.md', 'docs/改造/22-需求矩阵.csv']
        self.inputs = {name: digest(self.root / name) for name in sources}
        self.tasks = {}
        self.discovered = []
        for path in sorted((self.root / 'docs/任务').glob('*.md')):
            if path.name in ('README.md', '历史任务板.md'):
                continue
            text = path.read_text(encoding='utf-8')
            identifier = path.name.split('-', 1)[0]
            found = None
            for match in re.finditer(r'```json\s*\n(.*?)\n```', text, re.S):
                try:
                    payload = json.loads(match.group(1))
                except ValueError:
                    continue
                if isinstance(payload, dict) and isinstance(payload.get('continuous'), dict):
                    found = payload['continuous']
                    break
            if found is None:
                state = card_state(text)
                first = '\n'.join(text.splitlines()[:5])
                dependency_text = first.split('依赖：', 1)[-1].split('｜')[0] if '依赖：' in first else ''
                self.discovered.append({'id': identifier, 'title': text.splitlines()[0].lstrip('# '),
                                        'status': state, 'depends': re.findall(r'\b[A-Z][A-Z0-9]*[a-z]?\b', dependency_text),
                                        'independent_acceptance': bool(re.search(r'档位：\s*独立', first)),
                                        'card': str(path.relative_to(self.root))})
                continue
            task = dict(found)
            task.setdefault('id', identifier)
            task.setdefault('title', text.splitlines()[0].lstrip('# '))
            task.setdefault('depends', [])
            task.setdefault('priority', 0)
            task.setdefault('risk', 'approval')
            task.setdefault('needs_server', False)
            task.setdefault('evidence_level', '静')
            task['_card'] = str(path.relative_to(self.root))
            task['_text'] = text
            task['_card_hash'] = digest(path)
            try:
                if task['id'] != identifier or not re.fullmatch(r'[A-Z][A-Za-z0-9]*', task['id']):
                    raise ValueError('卡号与文件名不一致')
                if not isinstance(task.get('checks'), list) or not task['checks']:
                    raise ValueError('缺少可执行测试')
                if not isinstance(task.get('review_checks'), list) or not task['review_checks']:
                    raise ValueError('缺少独立复核测试')
                for argv in task['checks'] + task['review_checks']:
                    if not isinstance(argv, list) or not argv or not all(isinstance(arg, str) for arg in argv):
                        raise ValueError('测试命令须为参数数组')
                task['_paths'] = owned_paths(self.root, task.get('write', []))
                if not task['_paths']:
                    raise ValueError('缺少明确文件写入范围')
            except (TypeError, ValueError) as error:
                task['_invalid'] = str(error)
                task['_paths'] = []
            self.tasks[task['id']] = task
            row = self.row(task['id'])
            signature = spec_hash(task)
            if row is None:
                self.db.execute('INSERT INTO tasks(id,spec_hash,status,updated_at) VALUES(?,?,?,?)',
                                (task['id'], signature, 'pending', now()))
            elif row['status'] == 'done' and card_state(text) != 'done':
                self.db.execute('UPDATE tasks SET status=?,attempts=0,fingerprint=NULL,summary=?,updated_at=? WHERE id=?',
                                ('pending', '卡片完成状态已撤回，重新核实', now(), task['id']))
            elif row['spec_hash'] != signature:
                self.db.execute('UPDATE tasks SET spec_hash=?,status=?,attempts=0,fingerprint=NULL,summary=?,updated_at=? WHERE id=?',
                                (signature, 'pending', '任务要求已更新，重新核实', now(), task['id']))
        self.db.commit()
        atomic_json(self.work / 'discovered.json', {'updated_at': now(), 'cards': self.discovered, 'inputs': self.inputs})

    def row(self, identifier):
        return self.db.execute('SELECT * FROM tasks WHERE id=?', (identifier,)).fetchone()

    def completed(self):
        rows = list(self.db.execute("SELECT * FROM tasks WHERE status='done'"))
        done = {row['id'] for row in rows}
        reports = {}
        for row in rows:
            if row['report'] and (self.root / row['report']).is_file():
                try:
                    report = json.loads((self.root / row['report']).read_text())
                    if not isinstance(report.get('after'), dict) or not report['after'] or report.get('review', {}).get('verdict') != 'pass':
                        raise ValueError('完成报告缺少哈希与独立通过结论')
                    reports[row['id']] = report
                except (OSError, ValueError, TypeError, AttributeError):
                    done.discard(row['id'])
            else:
                done.discard(row['id'])
        current_cards = {card['id']: card for card in self.discovered}
        stale_done = {identifier for identifier in done
                      if identifier in current_cards and current_cards[identifier]['status'] != 'done'}
        done.difference_update(stale_done)
        for identifier, report in reports.items():
            changed = {name for name, sha in report['after'].items() if digest(self.root / name) != sha}
            if not changed:
                continue
            required = self.tasks.get(identifier, {}).get('checks', [])
            covered = any(all(later.get('after', {}).get(name) == digest(self.root / name) for name in changed)
                          and all(any(check.get('argv') == command and check.get('ok') for check in later.get('checks', []))
                                  for command in required)
                          and later.get('review', {}).get('verdict') == 'pass'
                          for later in reports.values())
            if not covered:
                done.discard(identifier)
        # 独立验收前置不能只凭卡头绿勾解锁；需导入绑定当前源的独立证据。
        done.update(card['id'] for card in self.discovered
                    if card['status'] == 'done' and not card.get('independent_acceptance'))
        return done

    def adopt_manual(self, report_path):
        """显式导入人工独立复核，不重复开发，也不冒充自动研发生命周期。"""
        path = (self.root / report_path).resolve()
        if not path.is_relative_to((self.root / 'tools/reports/continuous').resolve()):
            raise ValueError('人工验收导入报告必须在continuous证据目录')
        report = json.loads(path.read_text())
        if report.get('schema') != 'manual-adoption-v1' or report.get('outcome') != '人工独立验收导入':
            raise ValueError('不是人工独立验收导入凭据')
        identifier = report.get('id')
        task = self.tasks.get(identifier)
        discovered = next((item for item in self.discovered if item['id'] == identifier), None)
        card_name = task.get('_card') if task else (discovered or {}).get('card')
        if not card_name or card_state((self.root / card_name).read_text()) != 'done':
            raise ValueError('原卡尚未完结，不能导入人工通过状态')
        after = report.get('after')
        if not isinstance(after, dict) or not after or (task and not set(task['_paths']).issubset(after)):
            raise ValueError('缺少完整写入范围的当前源哈希')
        paths = owned_paths(self.root, list(after))
        if set(paths) != set(after) or any(not re.fullmatch(r'[0-9a-f]{64}', str(sha)) or digest(self.root / name) != sha
                                          for name, sha in after.items()):
            raise ValueError('人工验收源码已变化或哈希无效，保留现场重新核实')
        reviewer = report.get('reviewer_identity')
        if not reviewer or reviewer == report.get('worker_identity') or report.get('review', {}).get('verdict') != 'pass':
            raise ValueError('缺少不同执行者的独立复核身份与通过结论')
        checks = report.get('checks', [])
        required = task.get('checks', []) if task else report.get('required_checks', [])
        review_checks = task.get('review_checks', []) if task else report.get('required_review_checks', [])
        passed = [check.get('argv') for check in checks
                  if check.get('ok') is True and check.get('returncode') == 0 and check.get('output')]
        actual = report.get('review_commands', [])
        if not required or not review_checks or any(argv not in passed for argv in required) or not any(
                ' '.join(argv) in actual for argv in review_checks):
            raise ValueError('缺少本次亲跑全部锁定检查与独立关键命令证据')
        evidence = report.get('source_evidence', [])
        if not evidence:
            raise ValueError('缺少原始人工独立验收出处')
        for item in evidence:
            source = (self.root / item.get('path', '')).resolve()
            permitted = source.is_relative_to(self.root / 'docs') or source.is_relative_to(self.root / 'tools/reports')
            if not permitted or source == path or not source.is_file() or not re.fullmatch(r'[0-9a-f]{64}', str(item.get('sha256'))) or digest(source) != item['sha256']:
                raise ValueError('原始验收证据缺失或已变化')
        if task:
            if self.claimed(task) or self.live_call(self.row(identifier)):
                raise ValueError('任务仍被其他窗口认领或旧调用存活，暂缓导入')
        old = self.row(identifier)
        relative = str(path.relative_to(self.root))
        signature = spec_hash(task) if task else digest(self.root / card_name)
        if old and old['status'] == 'done' and old['report'] == relative:
            return {'id': identifier, 'status': '已核验，保持原状态', 'report': relative}
        self.db.execute('INSERT INTO tasks(id,spec_hash,status,summary,report,updated_at) VALUES(?,?,?,?,?,?) '
                        'ON CONFLICT(id) DO UPDATE SET spec_hash=excluded.spec_hash,status=excluded.status,'
                        'summary=excluded.summary,report=excluded.report,updated_at=excluded.updated_at,pid=NULL',
                        (identifier, signature, 'done', '人工独立验收已导入；自动连续生命周期另验', relative, now()))
        self.db.commit()
        self.event(identifier + ' 已核验人工独立证据、锁定检查与当前源哈希，归档后继续选卡')
        return {'id': identifier, 'status': '人工独立验收已导入', 'report': relative}

    def file_hashes(self, task):
        hashes = {}
        for name in task['_paths']:
            path = self.root / name
            if not path.resolve().is_relative_to(self.root):
                hashes[name] = '外部链接，拒绝读取'
            else:
                hashes[name] = digest(path)
        return hashes

    def fingerprint(self, task):
        payload = {'spec': spec_hash(task), 'files': self.file_hashes(task),
                   'dependencies': {identifier: identifier in self.completed() for identifier in task['depends']}}
        return hashlib.sha256(json.dumps(payload, sort_keys=True).encode()).hexdigest()

    def claimed(self, task):
        path = self.root / 'STATUS.md'
        if not path.exists():
            return ''
        owner = self.config.get('owner_claim', 'F47')
        section = path.read_text().split('- 执行者', 1)[-1].split('- 断点', 1)[0]
        for line in section.splitlines():
            match = re.match(r'\s*-\s+([A-Z][A-Za-z0-9]*)\s+', line)
            if not match or match.group(1) == owner:
                continue
            if match.group(1) == task['id']:
                if f'{task["id"]} 自动研发 ' in line:
                    continue
                return '本卡已由其他窗口认领'
            paths = re.findall(r'(?:pack|tools|docs)/[^\s、，；;`]+', line)
            manifests = re.findall(r'work/[^\s、，；;`]+\.json', line)
            if ('完整文件范围' in line or '完整范围' in line) and not manifests:
                return f'无法核实{match.group(1)}的完整认领范围'
            for name in manifests:
                try:
                    manifest = (self.root / name).resolve()
                    if not manifest.is_relative_to((self.root / 'work').resolve()):
                        raise ValueError('清单越界')
                    data = json.loads(manifest.read_text())
                    if not isinstance(data, dict) or not data:
                        raise ValueError('清单为空或格式错误')
                    for entry in data:
                        candidate = Path(entry)
                        if candidate.is_absolute() or '..' in candidate.parts or not candidate.parts:
                            raise ValueError('清单路径无效')
                    paths.extend(data.keys())
                except (OSError, ValueError, TypeError):
                    return f'无法核实{match.group(1)}的认领清单'
            if overlap(task['_paths'], paths):
                return f'与{match.group(1)}当前认领范围重叠'
        return ''

    def live_call(self, row):
        if not row['run_dir']:
            return ''
        directory = Path(row['run_dir'])
        if not directory.resolve().is_relative_to(self.work.resolve()):
            return '历史调用目录越界，保留现场等待核实'
        for path in directory.rglob('process.json'):
            try:
                metadata = json.loads(path.read_text())
                pid = int(metadata['pid'])
                if pid <= 1:
                    continue
                probe = subprocess.run(['/bin/ps', '-p', str(pid), '-o', 'lstart='],
                                       capture_output=True, text=True, timeout=5)
                if probe.returncode != 0 or not probe.stdout.strip():
                    continue
                started = metadata.get('process_started')
                if started and probe.stdout.strip() != started:
                    continue  # PID已复用，不触碰该进程。
                if not started:
                    return '历史调用PID仍存在但缺少身份信息，暂缓重复执行'
                command = subprocess.run(['/bin/ps', '-p', str(pid), '-o', 'command='],
                                         capture_output=True, text=True, timeout=5).stdout.strip()
                same_command = hashlib.sha256(command.encode()).hexdigest() == metadata.get('command_hash')
                elapsed = time.time() - float(metadata.get('started', time.time()))
                if elapsed > int(self.config.get('model_timeout_seconds', 1200)) and same_command:
                    if os.getpgid(pid) == pid:
                        os.killpg(pid, signal.SIGTERM)
                        return '已核实并终止超过时限的本任务遗留调用，等待进程退出'
                return '已核实本任务遗留模型或测试仍在运行，等待原调用退出后接续'
            except (OSError, ValueError, KeyError, subprocess.TimeoutExpired):
                continue
        return ''

    def choose(self):
        done = self.completed()
        unfinished = [self.tasks[row['id']] for row in self.db.execute("SELECT * FROM tasks WHERE status IN ('blocked','interrupted')")
                      if row['id'] in self.tasks and row['snapshot']]
        for task in sorted(self.tasks.values(), key=lambda item: (-int(item['priority']), item['id'])):
            row = self.row(task['id'])
            # 人工完成不等于调度证据已归档，但也不能再次自动领取。
            if card_state(task['_text']) == 'done':
                continue
            resuming_owned_partial = bool(row['snapshot']) and set(task['depends']).issubset(done)
            if row['status'] == 'done' or (not set(task['depends']).issubset(done) and not resuming_owned_partial):
                continue
            live = self.live_call(row)
            if live:
                self.message = task['id'] + ' ' + live
                continue
            if task.get('_invalid'):
                self.block(task, task['_invalid'])
                continue
            if task['risk'] == 'approval':
                self.set_state(task['id'], 'approval', '涉及待批准操作')
                continue
            if task['risk'] not in self.config.get('allowed_risks', ['low', 'development']):
                self.set_state(task['id'], 'approval', '当前授权范围暂未启用此类任务')
                continue
            claimed = self.claimed(task)
            if claimed:
                self.message = claimed
                continue
            if any(other['id'] != task['id'] and overlap(task['_paths'], other['_paths']) for other in unfinished):
                self.message = f"{task['id']}与尚未收口任务的文件范围重叠"
                continue
            if row['status'] == 'blocked' and row['fingerprint'] == self.fingerprint(task):
                if row['retry_after'] is None or row['retry_after'] > time.time():
                    continue
            if row['status'] == 'blocked':
                self.db.execute('UPDATE tasks SET attempts=0 WHERE id=?', (task['id'],))
                self.db.commit()
            self.next_task = task['id']
            return task
        self.next_task = ''
        return None

    def set_state(self, identifier, status, summary=None, **fields):
        values = {'status': status, 'updated_at': now(), **fields}
        if summary is not None:
            values['summary'] = summary
        columns = ','.join(f'{key}=?' for key in values)
        self.db.execute(f'UPDATE tasks SET {columns} WHERE id=?', (*values.values(), identifier))
        self.db.commit()

    def checkpoint(self, task, phase):
        self.current = task['id']
        self.phase = phase
        self.publish()
        self.update_status(task, phase)

    def update_status(self, task, phase, release=False):
        path = self.root / 'STATUS.md'
        if not path.exists():
            return
        old_hash = digest(path)
        text = path.read_text()
        marker = f'  - {task["id"]} 自动研发 '
        lines = [line for line in text.splitlines() if not line.startswith(marker)]
        if not release:
            for index, line in enumerate(lines):
                if line.startswith('- 执行者'):
                    scope = '、'.join(task['_paths'])
                    lines.insert(index + 1, f'{marker}{dt.datetime.now():%m-%d %H:%M} {scope}')
                    break
        for index, line in enumerate(lines):
            if line.startswith('- 断点：') and ('自动研发' in line or f'{task["id"]}' in line):
                lines[index] = f'- 断点：自动研发{task["id"]} {phase}；状态work/continuous/status.json，报告tools/reports/continuous/。'
                break
        atomic_text(path, '\n'.join(lines) + '\n', old_hash)

    def snapshot(self, task, stage, destination=None):
        destination = Path(destination) if destination else self.work / 'snapshots' / (task['id'] + '-' + self.run_id)
        destination.mkdir(parents=True, exist_ok=True)
        hashes = self.file_hashes(task)
        if '外部链接，拒绝读取' in hashes.values():
            raise RuntimeError('写入范围出现外部链接，保留现场')
        archive_path = destination / (stage + '.tar.gz')
        with tarfile.open(archive_path, 'w:gz') as archive:
            for name, sha in hashes.items():
                if sha is not None:
                    archive.add(self.root / name, arcname=name, recursive=False)
        with tarfile.open(archive_path) as archive:
            members = {member.name for member in archive.getmembers()}
            if members != {name for name, sha in hashes.items() if sha is not None}:
                raise RuntimeError('快照文件集合不符')
            for member in archive.getmembers():
                if hashlib.sha256(archive.extractfile(member).read()).hexdigest() != hashes[member.name]:
                    raise RuntimeError('快照哈希核验失败：' + member.name)
        atomic_json(destination / (stage + '.json'), hashes)
        return destination, hashes

    def budget_reason(self):
        today = dt.datetime.now().astimezone().date().isoformat()
        rows = self.db.execute('SELECT * FROM calls WHERE substr(at,1,10)=?', (today,)).fetchall()
        if len(rows) >= int(self.config.get('max_calls_per_day', 40)):
            return '今日模型调用次数上限已到'
        limit = self.config.get('max_tokens_per_day')
        if limit is not None:
            spent = 0
            for row in rows:
                usage = json.loads(row['usage']) or {}
                input_count = usage.get('input_tokens', usage.get('inputTokens'))
                output_count = usage.get('output_tokens', usage.get('outputTokens'))
                known = input_count is not None and output_count is not None
                spent += int(input_count) + int(output_count) if known else row['reserved_tokens']
            reservation = int(self.config.get('max_tokens_per_call', 100000))
            if spent + reservation > int(limit):
                return '今日模型用量预留上限已到，未知用量按整次预留计入'
        uncached_limit = self.config.get('max_uncached_tokens_per_day')
        if uncached_limit is not None:
            spent = 0
            for row in rows:
                usage = json.loads(row['usage']) or {}
                if usage:
                    spent += max(0, usage.get('input_tokens', 0) - usage.get('cached_tokens', 0)) + usage.get('output_tokens', 0)
                else:
                    spent += int(self.config.get('max_uncached_tokens_per_call', 100000))
            if spent + int(self.config.get('max_uncached_tokens_per_call', 100000)) > int(uncached_limit):
                return '今日非缓存输入与输出预算预留上限已到'
        return ''

    def budget_available(self):
        return not self.budget_reason()

    def call(self, task, role, run_dir, prompt, provider=None):
        reason = self.budget_reason()
        if reason:
            return {'ok': False, 'classification': 'budget', 'error': reason + '，保存进度等待下一预算窗口'}
        reservation = int(self.config.get('max_tokens_per_call', 100000))
        cursor = self.db.execute('INSERT INTO calls(at,task,role,reserved_tokens) VALUES(?,?,?,?)',
                                 (now(), task['id'], role, reservation))
        self.db.commit()
        job = dict(task)
        job['_prompt'] = prompt
        if provider:
            job['_provider'] = provider
        try:
            result = self.caller(self.root, job, role, task['_paths'] if role == 'worker' else [],
                                 run_dir, self.config, self.progress)
        except BaseException as error:
            self.db.execute('UPDATE calls SET status=? WHERE id=?', ('interrupted', cursor.lastrowid))
            self.db.commit()
            raise error
        self.db.execute('UPDATE calls SET status=?,model=?,usage=? WHERE id=?',
                        ('returned', result.get('model', '未知'), json.dumps(result.get('usage') or {}), cursor.lastrowid))
        self.db.commit()
        return result

    def model_step(self, task, role, run_dir, prompt):
        import routing
        key = 'worker_order' if role == 'worker' else 'review_order'
        providers = self.config.get(key, ['goat', 'codex'] if role == 'worker' else ['codex'])
        route = routing.select(task, role, self.config)
        if route['provider'] in providers:
            providers = [route['provider']] + [name for name in providers if name != route['provider']]
        self.event(task['id'] + ' 模型分配 ' + providers[0] + '，' + route['reason'])
        result = {'ok': False, 'classification': 'tool', 'error': '没有已授权模型入口'}
        for index, provider in enumerate(providers):
            result = self.call(task, role, run_dir / str(index + 1), prompt, provider)
            if result.get('ok') or result.get('classification') != 'quota':
                return result
            self.event(f'{task["id"]} {provider}暂不可用，检查下一已授权入口')
        return result

    def retry_time(self, classification, details=''):
        if classification == 'budget':
            tomorrow = dt.datetime.now().astimezone().date() + dt.timedelta(days=1)
            return dt.datetime.combine(tomorrow, dt.time(), tzinfo=dt.datetime.now().astimezone().tzinfo).timestamp()
        if classification == 'quota':
            reset = re.search(r'try again at (\d{1,2}):(\d{2})\s*(AM|PM)', details, re.I)
            if reset:
                hour = int(reset[1]) % 12 + (12 if reset[3].upper() == 'PM' else 0)
                moment = dt.datetime.now().astimezone().replace(hour=hour, minute=int(reset[2]), second=10, microsecond=0)
                if moment.timestamp() > time.time():
                    return moment.timestamp()
            return time.time() + int(self.config.get('quota_cooldown_seconds', 3600))
        return None

    def checks(self, task, commands, run_dir):
        results = []
        run_dir.mkdir(parents=True, exist_ok=True)
        for index, argv in enumerate(commands):
            self.progress({'message': '正在运行 ' + ' '.join(argv)})
            check_writes = ['tools/reports'] if (self.root / 'tools/reports').is_dir() else []
            result = self.checker(self.root, argv, check_writes, run_dir / str(index + 1),
                                  timeout=int(self.config.get('check_timeout_seconds', 300)))
            results.append({'argv': argv, **result})
            if not result.get('ok'):
                break
        return results

    def block(self, task, reason, retry_after=None):
        self.set_state(task['id'], 'blocked', reason, fingerprint=self.fingerprint(task), pid=None, retry_after=retry_after)
        self.event(task['id'] + ' 阻塞，保留现场并检查其他独立任务：' + reason)
        self.update_status(task, '阻塞，其他独立任务继续', release=True)
        self.publish()

    def record_card(self, task, summary, report, review):
        path = self.root / task['_card']
        expected = digest(path)
        text = path.read_text()
        line = next((line for line in text.splitlines()[:5] if line.startswith('状态：')), None)
        if line is None:
            raise RuntimeError('任务卡缺少状态行，保留现场')
        text = text.replace(line, re.sub(r'^状态：[^｜]+', '状态：✅ 自动研发技术验收 ', line), 1)
        marker = f'自动研发[{self.run_id}]'
        execution = f'- {dt.datetime.now():%m-%d %H:%M} {marker}，{summary}；证据`{report}`；证据等级{task["evidence_level"]}。\n'
        review_line = f'- {dt.datetime.now():%m-%d %H:%M} 独立复核，{review["summary"]}；关键测试已亲手重跑，记录`{report}`。\n'
        for heading, addition in [('## 执行记录', execution), ('## 验收记录', review_line)]:
            if heading in text:
                text = text.replace(heading, heading + '\n' + addition, 1)
            else:
                text += '\n' + heading + '\n' + addition
        atomic_text(path, text, expected)

    def process(self, task):
        self.current = task['id']
        self.next_task = ''
        run_dir = self.work / 'runs' / self.run_id / task['id']
        run_dir.mkdir(parents=True, exist_ok=True)
        previous = self.row(task['id'])
        destination = Path(previous['snapshot']) if previous['snapshot'] else None
        if destination and (destination / 'before.json').exists():
            before = json.loads((destination / 'before.json').read_text())
        else:
            destination, before = self.snapshot(task, 'before')
        self.set_state(task['id'], 'running', '已保存开工快照', run_dir=str(run_dir), pid=os.getpid(), snapshot=str(destination))
        feedback = previous['summary'] if previous['status'] == 'interrupted' else ''
        check_results = []
        worker = {}
        reviewer = {}
        review = None
        reusable_worker = None
        saved_interrupted = destination / 'interrupted.json'
        stable_interrupted = (previous['status'] == 'interrupted' and saved_interrupted.exists()
                              and json.loads(saved_interrupted.read_text()) == self.file_hashes(task))
        if stable_interrupted or (previous['status'] == 'blocked' and previous['fingerprint'] == self.fingerprint(task)):
            old_run = Path(previous['run_dir']) if previous['run_dir'] else None
            candidates = sorted(old_run.glob('attempt-*/worker-result.json')) if old_run else []
            for candidate in reversed(candidates):
                saved = json.loads(candidate.read_text())
                if saved.get('ok') or 'Pi结束状态 aborted' in saved.get('error', ''):
                    reusable_worker = saved
                    break
        try:
            maximum = int(self.config.get('max_attempts', 3))
            while self.row(task['id'])['attempts'] < maximum:
                if self.control() != 'run':
                    raise InterruptedError('用户暂停或停止')
                attempts = self.row(task['id'])['attempts'] + 1
                self.db.execute('UPDATE tasks SET attempts=? WHERE id=?', (attempts, task['id']))
                self.db.commit()
                attempt_dir = run_dir / f'attempt-{attempts}'
                self.checkpoint(task, '开发')
                current_hashes = self.file_hashes(task)
                if digest(self.root / task['_card']) != task['_card_hash']:
                    self.block(task, '任务卡执行期间被其他窗口修改，保留差异后再接续')
                    return False
                prompt = ('你是薪火项目执行模型。全程中文，按任务真实修改源并亲手测试。只能写明确列出的文件，'
                          '不改任务卡、STATUS、验收脚本、现有测试断言或正式环境。禁止git写操作、开工作区、发布、充值。'
                          '自行修复技术问题，未测据实写明。\n任务卡\n' + task['_text'] +
                          '\n本轮完整写入范围\n' + json.dumps(task['_paths'], ensure_ascii=False) +
                          '\n执行前哈希\n' + json.dumps(current_hashes) + '\n前轮反馈\n' + feedback)
                if reusable_worker:
                    worker = reusable_worker
                    reusable_worker = None
                    self.event(task['id'] + ' 复用已保存的实现结果，重跑检查后继续独立复核')
                else:
                    worker = self.model_step(task, 'worker', attempt_dir / 'worker', prompt)
                atomic_json(attempt_dir / 'worker-result.json', worker)
                cutoff = 'Pi结束状态 aborted' in worker.get('error', '')
                if not worker.get('ok') and cutoff and before != self.file_hashes(task):
                    cutoff_checks = self.checks(task, task['checks'], attempt_dir / 'cutoff-checks')
                    if cutoff_checks and all(item.get('ok') for item in cutoff_checks):
                        worker['ok'] = True
                        worker['controller_verified_after_cutoff'] = True
                        worker['text'] = '模型调用达到有限轮数，已保存实际源码修改。调度器亲手重跑本卡全部锁定检查通过，交独立会话复核。'
                        atomic_json(attempt_dir / 'worker-result.json', worker)
                if not worker.get('ok'):
                    feedback = worker.get('error', '执行模型未完成')
                    if worker.get('classification') in ('budget', 'quota'):
                        self.block(task, feedback, self.retry_time(worker.get('classification'), feedback))
                        return False
                    continue
                self.set_state(task['id'], 'checking')
                self.checkpoint(task, '测试')
                check_results = self.checks(task, task['checks'], attempt_dir / 'checks')
                if not check_results or not all(item.get('ok') for item in check_results):
                    task['_repair_round'] = task.get('_repair_round', 0) + 1
                    feedback = '测试失败，请检查原因并修复，保持断言强度：\n' + json.dumps(check_results, ensure_ascii=False)[-16000:]
                    continue
                after_checks = self.file_hashes(task)
                if before == after_checks and task.get('requires_change', True):
                    feedback = '源码与开工快照相同，尚无任务要求的真实修改。检查任务后完成实际修复。'
                    continue
                self.set_state(task['id'], 'reviewing')
                self.checkpoint(task, '独立复核')
                review_prompt = ('你是独立复核者，使用独立会话检查真实源码及快照差异。只能读取项目和运行测试，'
                                 '不能修改任何项目文件。必须亲手重跑至少一个关键检查，并自拟已知答案的反例。'
                                 '本轮判定源码实现与技术测试。复核通过后才由调度器归档、记卡和接下一卡，这些后置动作由F47最终验收。'
                                 '本环境Git命令不可用，用Python的tarfile与difflib只读比对快照。临时文件使用TMPDIR。'
                                 '仅当全部验收满足才通过。最终回复严格JSON，形如'
                                 '{"verdict":"pass或fail","summary":"中文结论","checks_run":["实际执行的关键命令"]}。'
                                 '\n任务卡\n' + task['_text'] + '\n开工快照\n' + str(destination) +
                                 '\n关键复核命令\n' + json.dumps(task['review_checks'], ensure_ascii=False) +
                                 '\n开发结果\n' + worker.get('text', '')[-12000:] +
                                 '\n本轮测试\n' + json.dumps(check_results, ensure_ascii=False)[-12000:])
                reviewer = self.model_step(task, 'reviewer', attempt_dir / 'reviewer', review_prompt)
                atomic_json(attempt_dir / 'reviewer-result.json', reviewer)
                review = review_result(reviewer.get('text', '')) if reviewer.get('ok') else None
                expected_commands = [' '.join(argv) for argv in task['review_checks']]
                reported = [str(command) for command in (review or {}).get('checks_run', [])]
                actual = [str(command) for command in reviewer.get('commands', [])]
                matched = [command for command in expected_commands if any(command in item for item in reported)
                           and any(command in item for item in actual)]
                same_session = worker.get('session_id') and worker.get('session_id') == reviewer.get('session_id')
                if not review or review['verdict'] != 'pass' or not matched or same_session:
                    if review and review['verdict'] == 'fail':
                        task['_repair_round'] = task.get('_repair_round', 0) + 1
                    feedback = '独立复核未通过或缺少亲手执行的关键命令证据：\n' + reviewer.get('text', reviewer.get('error', ''))[-12000:]
                    if reviewer.get('classification') in ('budget', 'quota'):
                        self.block(task, reviewer.get('error', feedback), self.retry_time(reviewer.get('classification'), reviewer.get('error', feedback)))
                        return False
                    continue
                final_hashes = self.file_hashes(task)
                if final_hashes != after_checks:
                    self.block(task, '测试与独立复核期间源码发生变化，需保留差异重新回归')
                    return False
                if digest(self.root / task['_card']) != task['_card_hash']:
                    self.block(task, '独立复核期间任务要求发生变化，保留现场重新核实')
                    return False
                self.checkpoint(task, '保存已验收成果')
                _, after = self.snapshot(task, 'after', destination)
                if after != final_hashes:
                    self.block(task, '快照期间源码变化，保留现场重新核实')
                    return False
                report_name = f'tools/reports/continuous/{task["id"]}.json'
                report = {'id': task['id'], 'title': task['title'], 'completed_at': now(), 'run_id': self.run_id,
                          'outcome': '技术验收通过', 'spec_hash': spec_hash(task), 'evidence_level': task['evidence_level'], 'inputs': self.inputs,
                          'before': before, 'after': after, 'snapshot': str(destination.relative_to(self.root)),
                          'worker_model': worker.get('model'), 'worker_session': worker.get('session_id'),
                          'worker_cutoff_verified': worker.get('controller_verified_after_cutoff', False),
                          'reviewer_model': reviewer.get('model'), 'reviewer_session': reviewer.get('session_id'),
                          'checks': check_results, 'review': review, 'review_commands': actual,
                          'unverified': task.get('unverified', ['本卡为内部工具静态验证，游戏、端、人、久未测'])}
                atomic_json(self.root / report_name, report)
                self.record_card(task, '源码修复、关键反例与独立复核通过，安全快照核验一致', report_name, review)
                self.set_state(task['id'], 'done', review['summary'], report=report_name, pid=None)
                self.event(task['id'] + ' 已完成，已保存测试、独立复核和可恢复快照，自动读取下一张卡')
                self.update_status(task, '完成，重新读取下一张卡', release=True)
                self.publish()
                return True
            self.block(task, '达到有限修复上限；' + feedback[-3000:])
            return False
        except (InterruptedError, KeyboardInterrupt) as error:
            self.snapshot(task, 'interrupted', destination)
            self.db.execute('UPDATE tasks SET attempts=max(0,attempts-1) WHERE id=?', (task['id'],))
            self.db.commit()
            self.set_state(task['id'], 'interrupted', str(error), pid=None)
            self.event(task['id'] + ' 已保存中断现场，恢复后核实源码和测试结果')
            self.update_status(task, '中断待恢复', release=True)
            self.publish()
            return False
        except Exception as error:
            self.block(task, f'执行异常，保留现场：{type(error).__name__} {error}')
            return False
        finally:
            self.current = None
            self.model = ''

    def recover(self):
        for row in self.db.execute("SELECT * FROM tasks WHERE status IN ('running','checking','reviewing')").fetchall():
            identifier = row['id']
            task = self.tasks.get(identifier)
            if task is None:
                continue
            live = self.live_call(row)
            if live:
                self.block(task, live, time.time() + 30)
                continue
            report_path = self.root / (row['report'] or f'tools/reports/continuous/{identifier}.json')
            try:
                report = json.loads(report_path.read_text())
                verified = report.get('outcome') == '技术验收通过' and report.get('run_id')
                verified = verified and report.get('spec_hash') == spec_hash(task)
                verified = verified and all(digest(self.root / name) == sha for name, sha in report['after'].items())
                verified = verified and report['review']['verdict'] == 'pass'
            except (OSError, ValueError, KeyError, TypeError):
                verified = False
            if verified:
                self.record_card(task, '恢复时核验已完成报告与源码哈希一致', str(report_path.relative_to(self.root)), report['review'])
                self.set_state(identifier, 'done', '已核验中断前完成成果', report=str(report_path.relative_to(self.root)), pid=None)
            else:
                self.set_state(identifier, 'interrupted', '上次进程中断，源码与快照保留，重新核实后继续', pid=None)
            self.update_status(task, '恢复检查完成', release=True)
            self.event(identifier + ' 恢复核实完成')
        # 预留调用也计入当天预算，进程中断后不重复使用该份额度。
        self.db.execute("UPDATE calls SET status='interrupted' WHERE status='reserved'")
        self.db.commit()

    def publish(self, status=None):
        tasks = []
        blockers = []
        for row in self.db.execute('SELECT * FROM tasks ORDER BY id'):
            task = self.tasks.get(row['id'], {})
            item = {'id': row['id'], 'title': task.get('title', row['id']),
                    'status': STATUS_NAMES.get(row['status'], row['status']), 'summary': row['summary'],
                    'evidence_level': task.get('evidence_level', ''), 'report': row['report']}
            tasks.append(item)
            if row['status'] in ('blocked', 'approval'):
                blockers.append(row['id'] + ' ' + row['summary'])
        usage = {}
        for row in self.db.execute('SELECT * FROM calls'):
            model = row['model']
            item = usage.setdefault(model, {'model': model, 'calls': 0, 'input_tokens': 0, 'output_tokens': 0,
                                            'cached_tokens': 0, 'cost_usd': None, 'unknown_usage_calls': 0})
            item['calls'] += 1
            raw = json.loads(row['usage']) or {}
            if not raw:
                item['unknown_usage_calls'] += 1
            for key, aliases in [('input_tokens', ['input_tokens', 'inputTokens']),
                                 ('output_tokens', ['output_tokens', 'outputTokens']),
                                 ('cached_tokens', ['cached_tokens', 'cached_input_tokens', 'cacheReadTokens'])]:
                item[key] += next((int(raw[name] or 0) for name in aliases if name in raw), 0)
            if raw.get('cost_usd') is not None:
                item['cost_usd'] = (item['cost_usd'] or 0) + raw['cost_usd']
        events = [row['at'] + ' ' + row['message'] for row in self.db.execute('SELECT * FROM events ORDER BY id DESC LIMIT 30')][::-1]
        action = self.control()
        state = status or ('已暂停' if action == 'pause' else '已停止' if action == 'stop' else '运行中')
        payload = {'status': state, 'current_task': self.current or '',
                   'current_title': self.tasks.get(self.current, {}).get('title', ''), 'phase': self.phase,
                   'model': self.model, 'message': self.message, 'updated_at': now(), 'pid': os.getpid(),
                   'tasks': tasks, 'usage': list(usage.values()), 'events': events, 'next_task': self.next_task,
                   'blockers': blockers, 'inputs': self.inputs, 'discovered_count': len(self.discovered)}
        atomic_json(self.work / 'status.json', payload)
        return payload

    def run(self, max_tasks=None):
        if not self.lock():
            return 0
        try:
            self.refresh()
            self.recover()
            processed = 0
            while self.control() != 'stop':
                self.refresh()
                from chat import process_next
                process_next(self)
                if self.control() == 'pause':
                    self.phase = '暂停'
                    self.publish('已暂停')
                    self.sleep(min(5, self.config.get('idle_seconds', 30)))
                    continue
                task = self.choose()
                if task is None:
                    from planning import import_next
                    if import_next(self):
                        self.refresh()
                        continue
                    unimported = sum(card['status'] != 'done' for card in self.discovered)
                    self.phase = '检查队列'
                    self.message = f'当前没有可执行卡；发现{unimported}张待核实卡，其依赖、授权或执行元数据尚待补齐'
                    self.publish('等待可用任务')
                    if max_tasks is not None:
                        break
                    self.sleep(self.config.get('idle_seconds', 30))
                    continue
                self.event('重新读取任务与依赖，选择 ' + task['id'])
                self.process(task)
                processed += 1
                if max_tasks is not None and processed >= max_tasks:
                    self.refresh()
                    following = self.choose()
                    self.next_task = following['id'] if following else ''
                    self.event('测试边界已到；已重新读取下一任务 ' + self.next_task)
                    break
            self.phase = '停止' if self.control() == 'stop' else self.phase
            self.publish('已停止' if self.control() == 'stop' else None)
            return 0
        finally:
            if self.lock_handle:
                self.lock_handle.close()
                self.lock_handle = None


def write_control(root, action):
    atomic_json(root / 'work/continuous/control.json', {'action': action, 'updated_at': now()})


def start(root):
    work = root / 'work/continuous'
    work.mkdir(parents=True, exist_ok=True)
    lock_path = work / 'runner.lock'
    with lock_path.open('a+') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {'status': '运行中', 'message': '后台研发已在运行'}
    with (work / 'service.log').open('ab') as output:
        process = subprocess.Popen([sys.executable, str(Path(__file__).resolve()), 'run'], cwd=root,
                                   stdin=subprocess.DEVNULL, stdout=output, stderr=output,
                                   start_new_session=True, close_fds=True,
                                   env={**os.environ, 'XINHUO_ROOT': str(root), 'PYTHONDONTWRITEBYTECODE': '1'})
    return {'status': '启动中', 'pid': process.pid}


def install_login(root):
    label = 'local.xinhuo.continuous'
    destination = Path.home() / 'Library/LaunchAgents' / (label + '.plist')
    destination.parent.mkdir(parents=True, exist_ok=True)
    work = root / 'work/continuous'
    work.mkdir(parents=True, exist_ok=True)
    value = {'Label': label, 'ProgramArguments': [sys.executable, str(Path(__file__).resolve()), 'run'],
             'WorkingDirectory': str(root), 'RunAtLoad': True, 'KeepAlive': {'SuccessfulExit': False},
             'EnvironmentVariables': {'XINHUO_ROOT': str(root), 'PYTHONDONTWRITEBYTECODE': '1'},
             'StandardOutPath': str(work / 'login.log'), 'StandardErrorPath': str(work / 'login-error.log')}
    destination.write_bytes(plistlib.dumps(value))
    return {'status': '已写入登录启动项', 'path': str(destination), 'message': '需加载启动项后生效；整机重启接续尚待实测'}


def main(argv=None):
    parser = argparse.ArgumentParser(description='薪火自动研发')
    parser.add_argument('action', choices=['run', 'start', 'pause', 'resume', 'stop', 'status', 'adopt', 'install-login'])
    parser.add_argument('--report', help='导入绑定当前源与独立复核的人工验收报告')
    parser.add_argument('--max-tasks', type=int, help=argparse.SUPPRESS)
    args = parser.parse_args(argv)
    root = Path(os.environ.get('XINHUO_ROOT', ROOT)).resolve()
    if args.action == 'status':
        payload = read_status(root)
    elif args.action == 'adopt':
        if not args.report:
            parser.error('adopt需要--report明确指定人工独立验收凭据')
        engine = Engine(root)
        try:
            if not engine.lock():
                raise RuntimeError('后台正在运行，不能并发导入人工验收')
            engine.refresh()
            payload = engine.adopt_manual(args.report)
            engine.publish('已停止' if engine.control() == 'stop' else '已核实人工验收，待启动')
        finally:
            engine.close()
    elif args.action in ('pause', 'stop'):
        write_control(root, args.action)
        payload = {'status': '正在暂停' if args.action == 'pause' else '正在停止', 'message': '当前模型会在安全检查点保存进度'}
    elif args.action in ('start', 'resume'):
        write_control(root, 'run')
        payload = start(root)
    elif args.action == 'install-login':
        payload = install_login(root)
    else:
        engine = Engine(root)
        def interrupt(signum, frame):
            raise KeyboardInterrupt('进程收到停止信号，保存进度')
        signal.signal(signal.SIGTERM, interrupt)
        signal.signal(signal.SIGINT, interrupt)
        try:
            return engine.run(args.max_tasks)
        except KeyboardInterrupt:
            engine.publish('已中断，待恢复')
            return 0
        finally:
            engine.close()
    print(json.dumps(payload, ensure_ascii=False, indent=2))
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
