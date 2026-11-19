#!/usr/bin/env python3
"""服务端场景测试：一条命令起测试服、跑 tools/scenarios/<名>.js、收结果、停服、还原。

用法：python3 tools/scripts/scenario.py t1 [--world t1-new-20261027] [--datapack DIR] [--dim DIR --keep-dim OUT]
- --dim 把一个维度文件夹放进临时世界的 dimensions/liandong/hub/；--keep-dim 停服后把它拷出到 ops/hub/ 下（H4b 交升级好的主城）。
- 世界每次从 --world 复制一份到 test-server/scenario-tmp，跑完删掉，原档不动。
- server.properties 临时改成离线、spawn-protection=0（与线上 ops 模板一致），结束必还原。
- 模组配置（pack/config、defaultconfigs）每次覆盖到测试服、不还原（测试服＝要发的包）。
- 先把 pack/kubejs 的 server_scripts / startup_scripts / config / data / assets 精确同步到测试服，结束还原，测的就是 pack 源。
- 场景脚本注册 /ld-scenario <阶段>，把结果写到 kubejs/exported/scenario.json：
  {"checks": {"名字": true/false, ...}, "notes": {...}, "error": ""}
  脚本第一行可写 `// PHASES: setup,wait:5,check` 指定阶段顺序（wait:N 为等 N 秒，让服务端跑 tick）。
- --preflight 只输出场景计划；F51/XH12 使用 --objective 和 --basis 记录关键动作与静态证据。
- 只打印十几行摘要；完整日志与 JSON 在 tools/reports/scenario/。
"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import uuid

sys.path.insert(0, str(Path(__file__).resolve().parent))
import seed_trial  # noqa: E402  复用 PTY 控制台

ROOT = Path(__file__).resolve().parents[2]
SERVER = ROOT / 'test-server'
PROPS = SERVER / 'server.properties'
TMP_WORLD = 'scenario-tmp'
SCRIPTS = SERVER / 'kubejs/server_scripts'
PROBE = SCRIPTS / '99_scenario.js'
LIB = ROOT / 'tools/scenarios/_lib.js'  # 公用夹具 LDTest，见文件头
RESULT = SERVER / 'kubejs/exported/scenario.json'
STATUS_RESULT = SERVER / 'kubejs/exported/scenario-status.json'
FAILURE_RESULT = SERVER / 'kubejs/exported/scenario-failure.json'
OUT = ROOT / 'tools/reports/scenario'
HUB_DIM = Path('dimensions/liandong/hub')
OVERRIDES = {'level-name': TMP_WORLD, 'online-mode': 'false', 'spawn-protection': '0'}
SHORT_SECONDS = 180
F51_DAMAGE_DIAG = 'f51_natural_damage_diag'
F51_EXPLORE_PROBE = 'f51_natural_explore_probe'
F51_DIAG_SCENARIOS = (F51_DAMAGE_DIAG, F51_EXPLORE_PROBE)
F51_DAMAGE_DIAG_STOP_GRACE_SECONDS = 15
F51_EVAC_RETRY = 'f51_natural_evacuation_retry'
F51_EVAC_WORLD = 'f51-natural-1118-terra-walk3'
F51_EVAC_WAIT_SECONDS = 20
QA_M1_PHASES = ('setup', 'wait:120', 'measure_begin', 'wait:5', 'measure_probe', 'wait:900', 'measure_end')
QA_M1_DIAGNOSTIC_SECONDS = 45
QA_M1_JFR_SECONDS = 40
QA_M1_DIAGNOSTIC_PHASES = ('setup', 'wait:120', 'measure_begin',
                          f'wait:{QA_M1_DIAGNOSTIC_SECONDS}', 'diagnostic_end')
QA_MONITOR_EXIT_GRACE_SECONDS = 5
QA_MONITOR_TERM_GRACE_SECONDS = 2
QA_MONITOR_LIMIT_MARGIN_SECONDS = 10
RETIRED_SCENARIOS = {
    'f51_natural_trial',
    'xh12_growth', 'xh12_p1', 'xh12_front', 'xh12_stage_b1', 'xh12_stage_b2',
    'xh12_b4_hub', 'xh12_b7_archwood', 'xh12_b8_materials', 'xh12_b9_trial',
}


def world_tree_sha256(world):
    digest = hashlib.sha256()
    for path in sorted((p for p in Path(world).rglob('*') if p.is_file()), key=lambda p: str(p.relative_to(world))):
        digest.update(str(path.relative_to(world)).encode() + b'\0' + hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def process_exit_evidence(console, run_id, source_sha256):
    proc = console.proc if console is not None else None
    code = proc.poll() if proc is not None else None
    return {'version': 1, 'run_id': run_id, 'source_sha256': source_sha256,
            'pid': getattr(proc, 'pid', None), 'returncode': code,
            'stopped': proc is not None and code is not None}


class ScenarioStatus:
    """独立运行信号与逐阶段结果各自消费，首个失败保持。"""

    def __init__(self, run_id, path=STATUS_RESULT, required=False, allow_pending=False):
        self.run_id, self.path, self.required = run_id, path, required
        self.allow_pending = allow_pending
        self.invalid_since = None
        self.failure = None
        self.last_sequence = None
        self.last_progress = None
        self.last_state = None

    def terminal_states(self):
        return ('completed', 'awaiting_persistence') if self.allow_pending else ('completed',)

    def activate(self):
        if self.required:
            self.last_progress = time.monotonic()

    def failed(self, message):
        if self.failure is None:
            self.failure = {'version': 1, 'run_id': self.run_id, 'state': 'failed',
                            'failure': {'message': message}}
        return self.failure

    def unavailable(self):
        if self.last_state not in self.terminal_states() and self.last_progress is not None:
            if time.monotonic() - self.last_progress >= 60:
                return self.failed('运行心跳60秒未推进')
        return None

    def read(self):
        if self.failure is not None:
            return self.failure
        try:
            raw = json.loads(self.path.read_text())
        except FileNotFoundError:
            return self.unavailable()
        except (OSError, ValueError) as error:
            if not self.required and self.last_sequence is None:
                return None
            now = time.monotonic()
            if self.invalid_since is None:
                self.invalid_since = now
            if now - self.invalid_since < 2:
                return self.unavailable()
            return self.failed('异步状态持续无法读取: ' + str(error))
        self.invalid_since = None
        if not isinstance(raw, dict) or raw.get('run_id') != self.run_id:
            return self.unavailable()
        if raw.get('version') != 1 or raw.get('state') not in ('running', 'failed') + self.terminal_states():
            return self.failed('本轮异步状态协议无效')
        if raw['state'] == 'failed':
            self.failure = raw
            return raw
        if self.last_state in self.terminal_states() and raw['state'] != self.last_state:
            return self.failed('本轮运行终态回退')
        sequence = raw.get('sequence')
        if not isinstance(sequence, int) or isinstance(sequence, bool) or sequence < 0:
            return self.failed('运行心跳序号无效')
        if self.last_sequence is not None and sequence < self.last_sequence:
            return self.failed('运行心跳序号回退')
        if sequence != self.last_sequence:
            self.last_sequence, self.last_progress = sequence, time.monotonic()
        self.last_state = raw['state']
        return self.unavailable() or raw


def require_real_entry_closed(name):
    if name.casefold() in RETIRED_SCENARIOS:
        raise ValueError(f'{name} 是归档的首段跑图场景。先核成长与经济，再选局部关键交互。')


def qa_monitor_seconds(plan, diagnostic=False):
    """诊断分开计算 setup 与短窗预算；正式QA仍只有一个runtime window。"""
    windows = 2 if diagnostic else 1
    return plan['runtime_limit_seconds'] * windows + QA_MONITOR_LIMIT_MARGIN_SECONDS


def signal_qa_monitor_group(process, signum, evidence):
    try:
        os.killpg(process.pid, signum)
    except ProcessLookupError:
        return False
    except OSError as error:
        evidence['errors'].append(f'监控进程组信号 {signum} 失败: {error}')
    else:
        return True
    return False


def stop_qa_monitor_group(process, evidence):
    """只向 start_new_session 创建的自身进程组发有界终止信号。"""
    if process is None or process.poll() is not None:
        return
    signal_qa_monitor_group(process, signal.SIGTERM, evidence)
    try:
        process.wait(timeout=QA_MONITOR_TERM_GRACE_SECONDS)
    except subprocess.TimeoutExpired:
        evidence['errors'].append('监控进程组未响应SIGTERM')
    except (Exception, KeyboardInterrupt) as error:
        evidence['errors'].append(f'等待监控SIGTERM异常: {type(error).__name__}: {error}')
    if process.poll() is not None:
        return
    signal_qa_monitor_group(process, signal.SIGKILL, evidence)
    try:
        process.wait(timeout=QA_MONITOR_TERM_GRACE_SECONDS)
    except subprocess.TimeoutExpired:
        evidence['errors'].append('监控进程组强杀后仍未退出')
    except (Exception, KeyboardInterrupt) as error:
        evidence['errors'].append(f'等待监控强杀异常: {type(error).__name__}: {error}')


def new_qa_monitor_evidence(run_id, source_sha256, output, status_path, seconds):
    jstat = seed_trial.JAVA.with_name('jstat')
    return {
        'enabled': True,
        'state': 'not_started',
        'started': False,
        'complete': False,
        'run_id': run_id,
        'source_sha256': source_sha256,
        'monitor_source_sha256': None,
        'raw_json_sha256': None,
        'output': str(output),
        'world': str(SERVER / TMP_WORLD),
        'scenario_status': str(status_path),
        'jstat': str(jstat),
        'requested_seconds': seconds,
        'coverage_scope': None,
        'command': None,
        'pid': None,
        'returncode': None,
        'same_pid': False,
        'sampled_run_id': None,
        'same_run_id': False,
        'measurement_complete': False,
        'actual_window_covered': False,
        'requested_window_covered': False,
        'coverage_status': 'not_collected',
        'errors': [],
    }


def start_qa_monitor(console, evidence, seconds):
    script = ROOT / 'tools/scripts/qa_m1_monitor.py'
    jstat = seed_trial.JAVA.with_name('jstat')
    world = SERVER / TMP_WORLD
    output = Path(evidence['output'])
    status_path = Path(evidence['scenario_status'])
    if not script.is_file():
        evidence['errors'].append(f'缺少监控脚本: {script}')
        evidence['state'] = 'start_failed'
        return None, evidence
    try:
        evidence['monitor_source_sha256'] = hashlib.sha256(script.read_bytes()).hexdigest()
    except OSError as error:
        evidence['errors'].append(f'监控脚本读取失败: {error}')
        evidence['state'] = 'start_failed'
        return None, evidence
    pid = getattr(getattr(console, 'proc', None), 'pid', None)
    if not isinstance(pid, int) or isinstance(pid, bool) or pid <= 0:
        evidence['errors'].append(f'Java PID无效: {pid!r}')
        evidence['state'] = 'start_failed'
        return None, evidence
    if not world.is_dir():
        evidence['errors'].append(f'缺少临时世界: {world}')
        evidence['state'] = 'start_failed'
        return None, evidence
    if not jstat.is_file():
        evidence['errors'].append(f'缺少与Java同目录的jstat: {jstat}')

    command = [
        sys.executable,
        str(script),
        '--pid', str(pid),
        '--world', str(world),
        '--output', str(output),
        '--seconds', str(seconds),
        '--jstat', str(jstat),
        '--scenario-status', str(status_path),
    ]
    evidence.update(pid=pid, command=command)
    try:
        output.unlink(missing_ok=True)
    except OSError as error:
        evidence['errors'].append(f'监控输出路径不可清空: {error}')
        evidence['state'] = 'start_failed'
        return None, evidence
    try:
        process = subprocess.Popen(
            command,
            cwd=ROOT,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            start_new_session=True,
        )
    except (OSError, ValueError) as error:
        evidence['errors'].append(f'监控启动失败: {error}')
        evidence['state'] = 'start_failed'
        return None, evidence
    evidence.update(started=True, state='running')
    return process, evidence


def collect_qa_monitor(process, evidence, expected_pid, run_id, source_sha256,
                       coverage_scope='requested_window'):
    output = Path(evidence['output'])
    evidence['coverage_scope'] = coverage_scope
    try:
        if process is None:
            if evidence['started']:
                evidence['errors'].append('监控进程句柄缺失')
        else:
            try:
                process.wait(timeout=QA_MONITOR_EXIT_GRACE_SECONDS)
            except subprocess.TimeoutExpired:
                if process.poll() is None:
                    evidence['errors'].append('Java停服后监控未在时限内退出')
                    stop_qa_monitor_group(process, evidence)
            except (Exception, KeyboardInterrupt) as error:
                evidence['errors'].append(f'等待监控退出异常: {type(error).__name__}: {error}')
                if process.poll() is None:
                    stop_qa_monitor_group(process, evidence)
            evidence['returncode'] = process.poll()
            if evidence['returncode'] not in (None, 0):
                evidence['errors'].append(f'监控退出码异常: {evidence["returncode"]}')
    finally:
        evidence['collected'] = True
        evidence['state'] = 'collected'

    evidence['source_sha256'] = source_sha256
    if not output.is_file():
        evidence['errors'].append(f'缺少监控输出: {output}')
        evidence['coverage_status'] = 'missing_output'
        evidence['complete'] = False
        return evidence
    try:
        raw_bytes = output.read_bytes()
        evidence['raw_json_sha256'] = hashlib.sha256(raw_bytes).hexdigest()
        raw = json.loads(raw_bytes)
        if not isinstance(raw, dict):
            raise ValueError('顶层不是对象')
    except (OSError, ValueError, UnicodeError) as error:
        evidence['errors'].append(f'监控输出解析失败: {error}')
        evidence['coverage_status'] = 'parse_failed'
        evidence['complete'] = False
        return evidence

    sampled_pid = raw.get('pid')
    evidence['sampled_pid'] = sampled_pid
    evidence['same_pid'] = sampled_pid == expected_pid
    if not evidence['same_pid']:
        evidence['errors'].append(f'监控PID不同: 预期 {expected_pid}，实际 {sampled_pid!r}')
    sampled_status = raw.get('scenario_status')
    sampled_run_id = sampled_status.get('run_id') if isinstance(sampled_status, dict) else None
    evidence['sampled_run_id'] = sampled_run_id
    evidence['same_run_id'] = sampled_run_id == run_id
    if not evidence['same_run_id']:
        evidence['errors'].append(f'监控run_id不同: 预期 {run_id}，实际 {sampled_run_id!r}')
    raw_errors = raw.get('errors')
    if isinstance(raw_errors, list):
        evidence['raw_errors'] = raw_errors
        evidence['errors'].extend(f'监控采样: {error}' for error in raw_errors)
    status_errors = raw.get('scenario_status_errors')
    if isinstance(status_errors, list):
        evidence['scenario_status_errors'] = status_errors
        evidence['errors'].extend(f'场景状态: {error}' for error in status_errors)
    coverage = raw.get('window_summary')
    coverage = coverage if isinstance(coverage, dict) else {}
    evidence['measurement_complete'] = raw.get('measurement_complete') is True
    evidence['actual_window_covered'] = coverage.get('actual_window_covered') is True
    evidence['requested_window_covered'] = coverage.get('requested_window_covered') is True
    required_coverage = (evidence['requested_window_covered']
                         if coverage_scope == 'requested_window'
                         else evidence['actual_window_covered'])
    if evidence['requested_window_covered']:
        evidence['coverage_status'] = 'requested_window_covered'
    elif evidence['actual_window_covered']:
        evidence['coverage_status'] = ('actual_window_covered'
                                      if coverage_scope == 'actual_window'
                                      else 'actual_window_only')
    else:
        evidence['coverage_status'] = 'missing_window'
    if not required_coverage and coverage_scope == 'requested_window':
        evidence['errors'].append('监控未覆盖完整请求窗口')
    elif not required_coverage:
        evidence['errors'].append('监控无同窗覆盖证据')
    if evidence['measurement_complete'] is not True:
        evidence['errors'].append('监控原始流不完整')
    evidence['complete'] = bool(
        evidence['returncode'] == 0
        and evidence['same_pid']
        and evidence['same_run_id']
        and evidence['measurement_complete']
        and required_coverage
        and not evidence['errors']
    )
    if evidence['complete']:
        evidence['state'] = 'complete'
    else:
        evidence['state'] = 'incomplete'
    return evidence


def scenario_plan(name, source, objective=None, basis=None, diagnostic=False):
    header = re.match(r'//[ \t]*PHASES:[ \t]*([^\r\n]*)', source)
    phases = tuple(phase.strip() for phase in header[1].split(',')) if header else ('run',)
    if not all(re.fullmatch(r'[\w-]+|wait:[0-9]{1,4}', phase, re.ASCII) for phase in phases):
        raise ValueError('PHASES 只接受阶段名和 wait:秒数，且各项不得为空')
    if not any(not phase.startswith('wait:') for phase in phases):
        raise ValueError('PHASES 至少需要一个实际检查阶段')

    if diagnostic and name != 'qa_m1':
        raise ValueError('--diagnostic 只用于 QA-M1 短窗口采样')
    if name == F51_EVAC_RETRY:
        headers = re.findall(r'^//[ \t]*PHASES:[^\r\n]*', source, re.MULTILINE)
        if (len(headers) != 1 or
                not re.match(r'//[ \t]*PHASES:[ \t]*run[ \t]*(?:\r?\n|$)', source) or
                phases != ('run',)):
            raise ValueError('F51 撤离重试只允许唯一的首行 PHASES: run')
    if name == 'qa_m1':
        if phases != QA_M1_PHASES:
            raise ValueError('QA-M1 须使用 QA 卡的固定预热、探针及 900 秒负载流程')
        if diagnostic:
            phases = QA_M1_DIAGNOSTIC_PHASES
    waiting = sum(int(phase[5:]) for phase in phases if phase.startswith('wait:'))
    if name == 'qa_m1' and not diagnostic:
        kind, limit = 'qa_m1_load', waiting + SHORT_SECONDS
    else:
        kind, limit = ('qa_m1_diagnostic' if diagnostic else 'short'), SHORT_SECONDS
        if waiting >= limit:
            raise ValueError(f'预设等待 {waiting} 秒，已占满或超过 {limit} 秒短测预算')
    if diagnostic or name.casefold().startswith(('f51_', 'xh12_')):
        if not ((objective or '').strip() and (basis or '').strip()):
            raise ValueError('F51/XH12 短测和性能诊断须用 --objective 写关键动作与判定，用 --basis 记录静态结论、既有证据及剩余缺口')
    return {'scenario': name, 'kind': kind,
            'objective': objective, 'basis': basis, 'phases': phases, 'planned_wait_seconds': waiting,
            'runtime_limit_seconds': limit, 'stop_on': ['首个失败或关键结果缺失', '执行超时']}


def f51_evac_terminal_pattern(run_id):
    return rf'F51_EVAC_TERMINAL[ \t]+{re.escape(run_id)}(?=[ \t]*(?:\r?\n|$))'


def read_f51_evac_result(path, run_id):
    try:
        result = json.loads(path.read_text())
    except (OSError, ValueError) as error:
        raise RuntimeError(f'撤离终态回执后无法读取 scenario.json: {error}') from error
    if not isinstance(result, dict):
        raise RuntimeError('撤离 scenario.json 必须是非空 JSON 对象')
    if type(result.get('version')) is not int or result['version'] != 1:
        raise RuntimeError('撤离 scenario.json version 必须为 1')
    if result.get('run_id') != run_id:
        raise RuntimeError('撤离 scenario.json run_id 与本次运行不符')
    checks = result.get('checks')
    if not isinstance(checks, dict) or not checks:
        raise RuntimeError('撤离 scenario.json checks 必须是非空对象')
    if any(not isinstance(name, str) or not name.strip() or type(value) is not bool
           for name, value in checks.items()):
        raise RuntimeError('撤离 scenario.json checks 必须使用非空名称和布尔结果')
    error = result.get('error')
    if error is not None and not isinstance(error, str):
        raise RuntimeError('撤离 scenario.json error 必须为字符串或 null')
    if any(value is not True for value in checks.values()) and not (error or '').strip():
        raise RuntimeError('撤离失败时 scenario.json error 不得为空')
    return result


def protocol_terminal_ready(status, results):
    if status.last_state == 'completed':
        return not status.allow_pending  # P20局部流程不得用旧completed跳过外审。
    if status.allow_pending and status.last_state == 'awaiting_persistence':
        finish = results.get('finish', {})
        pending = finish.get('notes', {}).get('原生待审导出', {})
        state = pending.get('state', {})
        return (pending.get('kind') == 'xh12_native_pending' and
                state.get('status') == 'awaiting_persistence' and not state.get('firstCause') and
                state.get('successCheckpoint') is None and pending.get('metadata', {}).get('id') == status.run_id)
    return False


def finalize_xh12_report(report_path):
    """仅对已退出/留存后不可变报告做阶段二外审；主入口仍硬拒绝P20真实运行。"""
    from xh12_finalize import finalize_pending, need, ROOT as audit_root
    import tempfile as audit_tempfile
    report_path = Path(report_path)
    report = json.loads(report_path.read_text())
    pending = report.get('phases', {}).get('finish', {}).get('notes', {}).get('原生待审导出')
    output = report_path.with_name(report_path.stem + '-audit.json')
    resolved = output.resolve()
    need(resolved.is_relative_to(Path(audit_tempfile.gettempdir()).resolve()) or
         resolved.parent == (audit_root / 'tools/reports/scenario').resolve(), 'output_not_independent')
    if isinstance(report.get('kept_world'), str) and report['kept_world']:
        need(not resolved.is_relative_to(Path(report['kept_world']).resolve()), 'output_inside_world')
    result = finalize_pending(pending, report_path)
    with output.open('x') as stream:
        json.dump(result, stream, ensure_ascii=False, indent=2)
        stream.write('\n')
    return result


def wait_for_ticks(console, seconds, status):
    """排空原有控制台并检查异步失败，等待单位仍为墙钟秒。"""
    deadline = time.monotonic() + seconds
    while True:
        update = status.read()
        if update and update['state'] == 'failed':
            return update
        remaining = deadline - time.monotonic()
        if remaining <= 0:
            return None
        try:
            console.until(r'(?!)', timeout=min(0.5, remaining))
        except TimeoutError:
            pass


def failure_result(status):
    result = {'checks': {'异步场景健康': False}, 'notes': {'异步状态': status},
              'error': status.get('failure', {}).get('message', '异步场景失败')}
    try:
        evidence = json.loads(FAILURE_RESULT.read_text())
        if evidence.get('run_id') == status['run_id']:
            result['notes']['场景失败证据'] = evidence
    except (OSError, ValueError, AttributeError) as error:
        result['notes']['证据读取异常'] = str(error)
    try:
        final_status = json.loads(STATUS_RESULT.read_text())
        if final_status.get('run_id') == status['run_id']:
            result['notes']['停服后异步状态'] = final_status
    except (OSError, ValueError, AttributeError) as error:
        result['notes']['末状态读取异常'] = str(error)
    return result


def busy():
    r = subprocess.run(['pgrep', '-f', 'unix_args.txt nogui'], capture_output=True, text=True)
    return r.stdout.strip()


MOD_CONFIG_DIRS = ('config', 'defaultconfigs')


def sync_mod_configs():
    """模组配置（pack/config、pack/defaultconfigs）覆盖到测试服且不还原：测试服就该和要发的包一样。
    K27 教训：只同步 kubejs 时，测试服跑了一周旧的 Mek/冷汗/罗盘/随机传送配置，场景和 x4dump 测的不是发的包。"""
    changed = []
    for sub in MOD_CONFIG_DIRS:
        for f in sorted((ROOT / 'pack' / sub).rglob('*')):
            if not f.is_file():
                continue
            dst = SERVER / sub / f.relative_to(ROOT / 'pack' / sub)
            if not dst.is_file() or dst.read_bytes() != f.read_bytes():
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, dst)
                changed.append(f'{sub}/{f.relative_to(ROOT / "pack" / sub)}')
    return changed


SYNC_DIRS = ('server_scripts', 'startup_scripts', 'config', 'data', 'assets')


def sync_pack():
    changed = []
    for sub in SYNC_DIRS:
        src, dst = ROOT / 'pack/kubejs' / sub, SERVER / 'kubejs' / sub
        before = {str(f.relative_to(dst)): f.read_bytes() for f in dst.rglob('*') if f.is_file()}
        after = {str(f.relative_to(src)): f.read_bytes() for f in src.rglob('*') if f.is_file()}
        changed.extend(f'{sub}/{name}' for name in sorted(before.keys() | after.keys())
                       if before.get(name) != after.get(name))
        shutil.rmtree(dst, ignore_errors=True)
        shutil.copytree(src, dst)
    return changed


def patch_props(text):
    lines = []
    for line in text.splitlines():
        k = line.split('=', 1)[0]
        lines.append(f'{k}={OVERRIDES[k]}' if k in OVERRIDES else line)
    return '\n'.join(lines) + '\n'


def error_signatures(log):
    sigs = {}
    log = re.sub(r'\x1b\[[0-9;]*[A-Za-z]|\[[0-9;]*m|\[K', '', log)
    for line in log.splitlines():
        if '/ERROR]' not in line and 'Exception' not in line:
            continue
        sig = re.sub(r'^.*?\[\d\d:\d\d:\d\d[^\]]*\] ', '', line)
        sig = re.sub(r'\d+', 'N', sig)[:160]
        sigs[sig] = sigs.get(sig, 0) + 1
    return sigs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('name')
    ap.add_argument('--world', default='t1-new-20261027')
    ap.add_argument('--keep-world', help='停服后留一份场景世界供文字端测；目标必须不存在')
    ap.add_argument('--datapack', type=Path, help='开服前复制到临时世界的数据包目录')
    ap.add_argument('--dim', type=Path, help='开服前复制到临时世界 dimensions/liandong/hub/ 的维度文件夹')
    ap.add_argument('--keep-dim', type=Path, help='停服后把临时世界的主城维度拷到这里（只许在 ops/hub/ 下）')
    ap.add_argument('--preflight', action='store_true', help='只读检查场景计划，不检查测试机或启动服务器')
    ap.add_argument('--objective', help='本次关键动作及要观察的结果')
    ap.add_argument('--basis', help='静态核算、已有证据与必须真机补证的缺口')
    ap.add_argument('--diagnostic', action='store_true', help='QA-M1 只跑短窗口并采 JFR，不产生候选验收结论')
    ap.add_argument('--qa-monitor', action='store_true', help='QA-M1 同窗采样Java、世界、状态与jstat，仅限qa_m1')
    ap.add_argument('--expect-world-sha256', help='QA-M1诊断、F51诊断或F51撤离重试的源世界SHA256')
    args = ap.parse_args()
    if not re.fullmatch(r'[A-Za-z0-9][A-Za-z0-9_.-]*', args.name):
        ap.error('场景名必须是 tools/scenarios 中的文件名，省略 .js')
    evac_retry = args.name == F51_EVAC_RETRY
    damage_diag = args.name in F51_DIAG_SCENARIOS
    if args.expect_world_sha256 is not None and not re.fullmatch(
            r'[0-9a-f]{64}', args.expect_world_sha256):
        ap.error('--expect-world-sha256 须为64位小写十六进制')
    if args.expect_world_sha256 is not None and not (args.diagnostic or evac_retry or damage_diag):
        ap.error('--expect-world-sha256 只用于 --diagnostic、F51 撤离重试或 F51 诊断')
    if damage_diag and args.expect_world_sha256 is None:
        ap.error('F51 诊断必须提供 --expect-world-sha256')
    if evac_retry:
        if args.expect_world_sha256 is None:
            ap.error('F51 撤离重试必须提供 --expect-world-sha256')
        if args.world != F51_EVAC_WORLD:
            ap.error(f'F51 撤离重试只允许 --world {F51_EVAC_WORLD}')
        if not args.keep_world:
            ap.error('F51 撤离重试必须提供新的 --keep-world 目录')
        for option, value in (
                ('--dim', args.dim),
                ('--datapack', args.datapack),
                ('--keep-dim', args.keep_dim),
                ('--diagnostic', args.diagnostic),
                ('--qa-monitor', args.qa_monitor)):
            if value:
                ap.error(f'F51 撤离重试拒绝 {option}')
    for world in (args.world, args.keep_world):
        if world is not None and (Path(world).name != world or world in ('', '.', '..')):
            ap.error('世界须为 test-server 下的单个目录名')
    if evac_retry and os.path.lexists(SERVER / args.keep_world):
        ap.error('F51 撤离重试的 --keep-world 必须是不存在的新目录')
    if args.qa_monitor and args.name != 'qa_m1':
        ap.error('--qa-monitor 只用于 qa_m1')
    scen = ROOT / 'tools/scenarios' / f'{args.name}.js'
    try:
        require_real_entry_closed(args.name)
        source_bytes = scen.read_bytes()
        source = source_bytes.decode('utf-8')
        plan = scenario_plan(args.name, source, args.objective, args.basis, args.diagnostic)
    except (OSError, ValueError) as error:
        ap.error(f'场景预检拒绝：{error}')
    source_sha256 = hashlib.sha256(source_bytes).hexdigest()
    plan['source_sha256'] = source_sha256
    if args.diagnostic:
        plan.update(world=args.world, expected_world_sha256=args.expect_world_sha256,
                    measurement_wait_seconds=QA_M1_DIAGNOSTIC_SECONDS, jfr_seconds=QA_M1_JFR_SECONDS,
                    setup_counted_separately=True)
    elif evac_retry or damage_diag:
        plan.update(world=args.world, expected_world_sha256=args.expect_world_sha256,
                    keep_world=args.keep_world)
    if args.qa_monitor:
        plan['qa_monitor'] = {
            'script': 'tools/scripts/qa_m1_monitor.py',
            'seconds': qa_monitor_seconds(plan, args.diagnostic),
        }
    if args.preflight:
        print(json.dumps(plan, ensure_ascii=False))
        return
    jcmd = seed_trial.JAVA.with_name('jcmd')
    if args.diagnostic and not jcmd.is_file():
        ap.error('性能诊断要求测试机的 Java 21 同目录存在 jcmd')
    dim = args.dim.resolve() if args.dim else None
    if dim and not (dim / 'region').is_dir():
        ap.error('--dim 必须是含 region/ 的维度文件夹')
    keep_dim = args.keep_dim.resolve() if args.keep_dim else None
    if keep_dim and (ROOT / 'ops/hub') not in keep_dim.parents:
        ap.error('--keep-dim 只允许在 ops/hub/ 下')
    datapack = args.datapack.resolve() if args.datapack else None
    if datapack and (not datapack.is_dir() or not (datapack / 'pack.mcmeta').is_file()):
        ap.error('--datapack 必须是含 pack.mcmeta 的数据包目录')
    if busy():
        sys.exit('已有测试服在跑（pgrep unix_args.txt nogui），不动它')
    src_world = SERVER / args.world
    if not src_world.is_dir():
        sys.exit(f'没有世界 {src_world}')
    world_before_sha256 = world_tree_sha256(src_world)
    if args.expect_world_sha256 is not None and world_before_sha256 != args.expect_world_sha256:
        sys.exit(f'源世界 SHA256 不符：实际 {world_before_sha256}，预期 {args.expect_world_sha256}')
    input_paths = ('pack/pack.toml', 'pack/index.toml', 'tools/scenarios/_lib.js',
                   'test-server/mods/xinhuo-region-0.1.0.jar')
    if args.diagnostic:
        input_paths += ('tools/scripts/scenario.py', 'pack/kubejs/server_scripts/27_level.js')
    if args.qa_monitor:
        input_paths += ('tools/scripts/scenario.py', 'tools/scripts/qa_m1_monitor.py')
    if evac_retry or damage_diag:
        input_paths += ('tools/scripts/scenario.py', 'tools/scripts/seed_trial.py',
                        f'tools/scenarios/{args.name}.js')
    input_hashes = {name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest()
                    for name in input_paths if (ROOT / name).is_file()}
    kept_world = SERVER / args.keep_world if args.keep_world else None
    if kept_world and (kept_world.parent != SERVER or kept_world.exists()):
        sys.exit('--keep-world 必须是 test-server 下尚不存在的目录名')
    OUT.mkdir(parents=True, exist_ok=True)
    stamp = datetime.datetime.now().strftime('%m%d-%H%M')
    seed_trial.OUT = OUT
    original = PROPS.read_bytes()
    results, tps, hub_tps, console, boot = {}, None, None, None, None
    qa_monitor_process, qa_monitor = None, None
    run_id = uuid.uuid4().hex
    recording = (OUT / f'qa_m1-diagnostic-{stamp}-{run_id[:12]}.jfr') if args.diagnostic else None
    qa_monitor_output = (OUT / f'qa_m1-monitor-{stamp}-{run_id[:12]}.json') if args.qa_monitor else None
    if args.qa_monitor:
        qa_monitor = new_qa_monitor_evidence(
            run_id, source_sha256, qa_monitor_output, STATUS_RESULT,
            qa_monitor_seconds(plan, args.diagnostic),
        )
        qa_monitor['coverage_scope'] = ('actual_window' if args.diagnostic
                                        else 'requested_window')
    jfr_capture = {'requested_seconds': plan['jfr_seconds'], 'attach_started': False,
                   'attach_start_epoch_ms': None, 'attach_end_epoch_ms': None} if recording else None
    status = ScenarioStatus(run_id, required=bool(re.search(
        r'^//\s*STATUS_PROTOCOL:\s*1\s*$', source, re.MULTILINE)),
                            allow_pending=False)
    evac_evidence = ({
        'command': 'ld-scenario run', 'send_attempted': False, 'sent': False,
        'wait_limit_seconds': F51_EVAC_WAIT_SECONDS, 'terminal_seen': False,
    } if evac_retry else None)
    async_failure = None
    jvm_watchdog = None
    synced, cleanup_errors = [], []
    tps_scope = {'kind': 'not_collected', 'reason': '运行尚未完成'}
    backup = Path(tempfile.mkdtemp(prefix='ld-scenario-'))

    def check_async_failure():
        update = status.read()
        if update and update['state'] == 'failed':
            raise RuntimeError('场景异步失败，结束当前控制台等待')

    def stop_over_budget():
        if console.proc.poll() is None:
            console.proc.kill()
            cleanup_errors.append(f'F51 诊断 JVM 达到 {SHORT_SECONDS} 秒上限，已强制终止')

    for sub in SYNC_DIRS:
        shutil.copytree(SERVER / 'kubejs' / sub, backup / sub)
    try:
        synced = sync_mod_configs() + sync_pack()
        shutil.rmtree(SERVER / TMP_WORLD, ignore_errors=True)
        shutil.copytree(src_world, SERVER / TMP_WORLD, ignore=shutil.ignore_patterns('session.lock'))
        if datapack:
            target = SERVER / TMP_WORLD / 'datapacks' / datapack.name
            if target.is_dir() and not target.is_symlink():
                shutil.rmtree(target)
            elif target.exists() or target.is_symlink():
                target.unlink()
            shutil.copytree(datapack, target)
        if dim:
            shutil.copytree(dim, SERVER / TMP_WORLD / HUB_DIM)
        PROPS.write_text(patch_props(original.decode()))
        # 放在末尾不影响既有 PHASES / priority 元数据，阶段命令执行前已初始化。
        metadata = {'id': run_id, 'scenario': args.name, 'kind': plan['kind']}
        if recording:
            metadata['measurement_wait_seconds'] = plan['measurement_wait_seconds']
        PROBE.write_text(source + '\nvar LDScenarioRun = ' + json.dumps(metadata) + ';\n')
        if LIB.exists():
            shutil.copy2(LIB, SCRIPTS / '98_scenario_lib.js')
        if args.name == 'k1':
            # 与数值总账用同一算法，避免场景硬编码另一套期望血量。
            from balance import Model
            model = Model()
            expected = {mob['id']: model.mob_config(mob)[0] for mob in model.mobs['boss']}
            (SERVER / 'kubejs/exported').mkdir(exist_ok=True)
            (SERVER / 'kubejs/exported/k1-expected.json').write_text(json.dumps(expected))
        if args.name == 'H4b':
            if not dim or not (dim.parent / 'samples.json').is_file():
                sys.exit('H4b 要 --dim，且其同级有 samples.json（hub_import.py 生成）')
            (SERVER / 'kubejs/exported').mkdir(exist_ok=True)
            shutil.copy2(dim.parent / 'samples.json', SERVER / 'kubejs/exported/h4b-samples.json')
        RESULT.unlink(missing_ok=True)
        STATUS_RESULT.unlink(missing_ok=True)
        FAILURE_RESULT.unlink(missing_ok=True)
        t0 = time.monotonic()
        console = seed_trial.Console(stamp, log_prefix=args.name)
        if damage_diag:
            # 阶段先到期，给正常保存留时间；看门狗覆盖停服等待。
            hard_deadline = t0 + plan['runtime_limit_seconds']
            deadline = hard_deadline - F51_DAMAGE_DIAG_STOP_GRACE_SECONDS
            jvm_watchdog = threading.Timer(max(0, hard_deadline - time.monotonic()), stop_over_budget)
            jvm_watchdog.daemon = True
            jvm_watchdog.start()
            console.until(r'Done \(', timeout=max(0, deadline - time.monotonic()))
        else:
            console.until(r'Done \(', timeout=900)
        boot = round(time.monotonic() - t0)
        status.activate()
        if not damage_diag:
            deadline = time.monotonic() + plan['runtime_limit_seconds']
        if args.qa_monitor:
            qa_monitor_process, qa_monitor = start_qa_monitor(
                console, qa_monitor, qa_monitor_seconds(plan, args.diagnostic)
            )
        for ph in plan['phases']:
            update = status.read()
            if update and update['state'] == 'failed':
                async_failure = update
                break
            remaining = deadline - time.monotonic()
            if remaining <= 0:
                raise TimeoutError('超过场景执行预算')
            if ph.startswith('wait:'):
                seconds = int(ph[5:])
                if seconds > remaining:
                    raise TimeoutError(f'阶段 {ph} 超过剩余执行预算')
                async_failure = wait_for_ticks(console, seconds, status)
                if async_failure:
                    break
                continue
            if evac_retry and ph == 'run':
                start = console.position()
                evac_evidence['send_attempted'] = True
                console.send(b'ld-scenario run\n')
                evac_evidence['sent'] = True
                receipt = console.until(
                    f51_evac_terminal_pattern(run_id),
                    timeout=min(F51_EVAC_WAIT_SECONDS, remaining),
                    progress_callback=check_async_failure,
                    start=start,
                )
                terminal = re.search(f51_evac_terminal_pattern(run_id), receipt)
                evac_evidence['terminal_seen'] = True
                evac_evidence['terminal_line'] = terminal.group(0).strip()
                results[ph] = read_f51_evac_result(RESULT, run_id)
                RESULT.unlink()
            else:
                console.command('ld-scenario ' + ph, timeout=min(300, remaining), progress_callback=check_async_failure)
                if RESULT.exists():
                    results[ph] = json.loads(RESULT.read_text())
                    RESULT.unlink()
                else:
                    results[ph] = {'checks': {}, 'error': '没有写出 scenario.json（命令未注册或脚本加载失败）'}
            update = status.read()
            if update and update['state'] == 'failed':
                async_failure = update
                break
            if results[ph].get('error') or any(v is not True for v in results[ph].get('checks', {}).values()):
                print(f'阶段 {ph} 未通过，跳过后续等待并保存证据。', flush=True)
                break
            if recording and ph == 'setup':
                # setup 有原预算护栏；短负载的 180 秒单独从 setup 完成后计。
                deadline = time.monotonic() + plan['runtime_limit_seconds']
            if recording and ph == 'measure_begin':
                jfr_capture['attach_start_epoch_ms'] = time.time_ns() // 1_000_000
                try:
                    profile = subprocess.run([jcmd, str(console.proc.pid), 'JFR.start', 'settings=profile',
                                              f"duration={plan['jfr_seconds']}s", f'filename={recording}'],
                                             timeout=10, capture_output=True, text=True)
                finally:
                    jfr_capture['attach_end_epoch_ms'] = time.time_ns() // 1_000_000
                if profile.returncode:
                    raise RuntimeError('JFR 启动失败：' + (profile.stderr or profile.stdout).strip())
                jfr_capture['attach_started'] = True
            if recording and ph == 'diagnostic_end' and (not recording.is_file() or recording.stat().st_size == 0):
                raise RuntimeError('短窗口未取得 JFR 记录')
        if status.required and not async_failure and not protocol_terminal_ready(status, results):
            msg = '协议场景未发布有效终态（P20须导出待外审证据）' if status.allow_pending else '协议场景未发布 completed 终态'
            async_failure = status.failed(msg)
        failed = async_failure or any(r.get('error') or any(v is not True for v in r.get('checks', {}).values())
                                      for r in results.values())
        if evac_retry:
            tps_scope = {'kind': 'not_collected',
                         'reason': 'F51撤离终态回执后直接停服，不追加等待或TPS'}
        elif damage_diag:
            tps_scope = {'kind': 'not_collected', 'reason': 'F51诊断只收监视、伤害/探索与下线证据'}
        elif not failed and not recording and status.last_state != 'awaiting_persistence' and deadline - time.monotonic() > 20:
            async_failure = wait_for_ticks(console, 20, status)
            remaining = deadline - time.monotonic()
            if not async_failure and remaining > 0:
                out = console.command('neoforge tps', timeout=min(60, remaining), progress_callback=check_async_failure)
                m = re.search(r'Overall: ([\d.]+) TPS', out)
                tps = float(m.group(1)) if m else None
                m = re.search(r'liandong:hub.*?([\d.]+) TPS', out)
                hub_tps = float(m.group(1)) if m else None
                tps_scope = {'kind': 'post_scenario_diagnostic', 'settle_seconds': 20,
                             'meaning': '场景结束后原生命令的瞬时诊断；负载窗口指标由场景证据提供'}
        elif not failed and status.last_state != 'awaiting_persistence':
            reason = '短诊断只收负载窗口样本' if recording else '剩余预算不足，省略场景后瞬时 TPS'
            tps_scope = {'kind': 'not_collected', 'reason': reason}
        if not failed and status.last_state == 'awaiting_persistence':
            tps_scope = {'kind': 'not_collected', 'reason': '待审证据导出后直接停服，不追加游戏tick'}
        if failed or async_failure:
            tps_scope = {'kind': 'not_collected', 'reason': '失败后直接进入停服收尾'}
    except (Exception, KeyboardInterrupt) as error:
        update = status.read()
        if update and update['state'] == 'failed':
            async_failure = update
        else:
            results['执行器异常'] = {'checks': {'执行器完整运行': False},
                                    'notes': {'type': type(error).__name__},
                                    'error': str(error) or '运行被中断'}
    finally:
        if console:
            try:
                console.stop()
            except Exception as err:  # 停服失败要让人看到，但仍须还原
                print('停服异常：', err)
                cleanup_errors.append('停服: ' + str(err))
        if jvm_watchdog:
            jvm_watchdog.cancel()
            jvm_watchdog.join()
        stopped = console is None or console.proc.poll() is not None
        if qa_monitor is not None:
            if qa_monitor['state'] == 'not_started':
                qa_monitor['errors'].append('Done前未启动监控')
                qa_monitor['coverage_status'] = 'not_started'
            else:
                try:
                    collect_qa_monitor(
                        qa_monitor_process, qa_monitor, qa_monitor.get('pid'),
                        run_id, source_sha256,
                        coverage_scope='actual_window' if args.diagnostic else 'requested_window',
                    )
                except (Exception, KeyboardInterrupt) as error:
                    qa_monitor['errors'].append(
                        f'监控收敛异常: {type(error).__name__}: {error}')
                    qa_monitor['state'] = 'collect_failed'
                    qa_monitor['complete'] = False
                    stop_qa_monitor_group(qa_monitor_process, qa_monitor)
        if stopped:
            try:
                PROPS.write_bytes(original)
                for sub in SYNC_DIRS:
                    dst = SERVER / 'kubejs' / sub
                    shutil.rmtree(dst, ignore_errors=True)
                    shutil.copytree(backup / sub, dst)
                if keep_dim and (SERVER / TMP_WORLD / HUB_DIM).is_dir():
                    shutil.rmtree(keep_dim, ignore_errors=True)
                    shutil.copytree(SERVER / TMP_WORLD / HUB_DIM, keep_dim)
                if kept_world and (SERVER / TMP_WORLD).exists():
                    shutil.copytree(SERVER / TMP_WORLD, kept_world)  # 仅在stopped分支保留锁文件字节，OS锁不会被复制。
                shutil.rmtree(SERVER / TMP_WORLD, ignore_errors=True)
            except Exception as err:
                cleanup_errors.append('还原/留档: ' + str(err))
        else:
            cleanup_errors.append('Java仍运行，测试源和临时世界保持现场')
        if not cleanup_errors:
            shutil.rmtree(backup)

    terminal_status = status.read()
    if terminal_status and terminal_status['state'] == 'failed':
        async_failure = terminal_status
    if async_failure:
        # 停服后重新取终态，包含失败后实际完成的清理结果。
        results['异步失败'] = failure_result(async_failure)
    if cleanup_errors:
        results['收尾'] = {'checks': {'收尾完成': False},
                           'notes': {'恢复副本': str(backup)}, 'error': '\n'.join(cleanup_errors)}

    log_path = OUT / f'{args.name}-{stamp}.log'
    log = log_path.read_text(errors='replace') if log_path.exists() else ''
    sigs = error_signatures(log)
    if args.name == 'H1':
        lines = re.sub(r'\x1b\[[0-9;]*[A-Za-z]', '', log).splitlines()
        hits = [line for line in lines if re.search(r'\bhub[:/]|\bH1\b', line, re.I)
                and re.search(r'unknown|failed|could not|exception|error|invalid|incorrect|incomplete', line, re.I)]
        results['主城函数日志'] = {
            'checks': {'hub函数无加载或执行报错': not hits},
            'notes': {'命中日志': hits[:10]}, 'error': ''}
    if args.name == 'H4b':
        lines = re.sub(r'\x1b\[[0-9;]*[A-Za-z]', '', log).splitlines()
        hits = [line for line in lines if ('liandong:hub' in line or 'DataFixer' in line or 'liandong/hub' in line)
                and '/ERROR]' in line]
        results['主城日志'] = {
            'checks': {'Chunky载完主城': any('Task finished for liandong:hub' in line for line in lines),
                       '主城无升级报错': not hits,
                       '主城TPS至少19.5': hub_tps is not None and hub_tps >= 19.5},
            'notes': {'主城TPS': hub_tps, **({'命中日志': hits[:10]} if hits else {})}, 'error': ''}
    if args.name == 'k1':
        lines = re.sub(r'\x1b\[[0-9;]*[A-Za-z]', '', log).splitlines()
        patterns = {
            '冷汗火盆无解析警告': lambda s: 'coldsweat' in s.lower() and 'fire_pit' in s.lower() and any(k in s for k in ('WARN', 'ERROR')),
            '技能包无加载警告': lambda s: 'puffish' in s.lower() and any(k in s.lower() for k in ('could not be loaded', 'warning', '/warn]')),
            '自有源无错误': lambda s: 'liandong' in s.lower() and 'ERROR' in s,
            '掉落修改器无错误': lambda s: 'loot_modifier' in s.lower() and 'ERROR' in s,
        }
        matched = {name: [line for line in lines if predicate(line)] for name, predicate in patterns.items()}
        results['日志与性能'] = {
            'checks': {**{name: not hits for name, hits in matched.items()},
                       '主世界TPS至少19.5': tps is not None and tps >= 19.5},
            'notes': {name: hits[:5] for name, hits in matched.items() if hits}, 'error': ''}
    report = {'scenario': 'qa_m1_diagnostic' if recording else args.name, 'run_id': run_id, 'world': args.world,
              'preflight': plan,
              'input_sha256': input_hashes,
              'jfr': recording.name if recording and recording.is_file() else None,
              'world_before_sha256': world_before_sha256,
              'process_exit': process_exit_evidence(console, run_id, source_sha256), 'time': stamp, 'boot_seconds': boot,
              'kept_world': str(kept_world) if kept_world else None,
              'kept_world_sha256': world_tree_sha256(kept_world) if kept_world and kept_world.is_dir() else None,
              'datapack': str(datapack) if datapack else None,
              'dim': str(dim) if dim else None, 'kept_dim': str(keep_dim) if keep_dim else None,
              'synced_from_pack': synced, 'phases': results, 'overworld_tps': tps,
              'tps_scope': tps_scope, 'error_signatures': sigs}
    if recording:
        jfr_capture['sha256'] = hashlib.sha256(recording.read_bytes()).hexdigest() if recording.is_file() else None
        report['jfr_capture'] = jfr_capture
    if qa_monitor is not None:
        report['qa_monitor'] = qa_monitor
    if evac_evidence is not None:
        report['f51_evacuation'] = evac_evidence
    report_path = OUT / (recording.with_suffix('.json').name if recording else f'{args.name}-{stamp}.json')
    with report_path.open('x' if recording else 'w') as stream:
        stream.write(json.dumps(report, ensure_ascii=False, indent=2) + '\n')

    ok = fail = 0
    print(f'场景 {args.name} · 世界 {args.world} · 启动 {boot}s · TPS {tps}')
    for ph, r in results.items():
        for k, v in r.get('checks', {}).items():
            ok += v is True
            fail += v is not True
            if v is not True:
                print(f'  ✗ {ph}.{k} = {v}')
        if r.get('error'):
            fail += 1
            print(f'  ✗ {ph} 异常：{r["error"][:200]}')
        for k, v in r.get('notes', {}).items():
            print(f'  · {ph}.{k}: {json.dumps(v, ensure_ascii=False)[:160]}')
    print(f'通过 {ok} 项，失败 {fail} 项；ERROR/异常签名 {len(sigs)} 种')
    for s, n in sorted(sigs.items(), key=lambda x: -x[1])[:8]:
        print(f'  [{n}] {s}')
    if qa_monitor is not None:
        if qa_monitor['complete']:
            print(f'QA同窗监控：完整；覆盖 {qa_monitor["coverage_status"]}；原始 JSON {qa_monitor_output.name}')
        else:
            fail += 1
            reason = '；'.join(qa_monitor['errors'][-3:]) or qa_monitor['coverage_status']
            print(f'QA同窗监控未完成：{reason}')
    print(f'详情 tools/reports/scenario/{report_path.name}')
    sys.exit(1 if fail else 0)


if __name__ == '__main__':
    main()
