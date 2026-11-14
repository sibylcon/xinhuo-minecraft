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
- 只打印十几行摘要；完整日志与 JSON 在 tools/reports/scenario/。
"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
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


def world_tree_sha256(world):
    digest = hashlib.sha256()
    for path in sorted((p for p in Path(world).rglob('*') if p.is_file()), key=lambda p: str(p.relative_to(world))):
        digest.update(str(path.relative_to(world)).encode() + b'\0' + hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


def process_exit_evidence(console, run_id, source_sha256):
    proc = console.proc if console is not None else None
    code = proc.poll() if proc is not None else None
    return {'version': 1, 'run_id': run_id, 'source_sha256': source_sha256,
            'pid': proc.pid if proc is not None else None, 'returncode': code,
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
    if name == 'xh12_growth':
        raise RuntimeError('P20两轮真实失败止线：本版本仅离线接线，禁止启动原生runner')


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
    args = ap.parse_args()
    require_real_entry_closed(args.name)  # 任何占用、同步、复制及Java启动之前拒绝。
    dim = args.dim.resolve() if args.dim else None
    if dim and not (dim / 'region').is_dir():
        ap.error('--dim 必须是含 region/ 的维度文件夹')
    keep_dim = args.keep_dim.resolve() if args.keep_dim else None
    if keep_dim and (ROOT / 'ops/hub') not in keep_dim.parents:
        ap.error('--keep-dim 只允许在 ops/hub/ 下')
    datapack = args.datapack.resolve() if args.datapack else None
    if datapack and (not datapack.is_dir() or not (datapack / 'pack.mcmeta').is_file()):
        ap.error('--datapack 必须是含 pack.mcmeta 的数据包目录')
    scen = ROOT / 'tools/scenarios' / f'{args.name}.js'
    if not scen.exists():
        sys.exit(f'没有场景 {scen}')
    if busy():
        sys.exit('已有测试服在跑（pgrep unix_args.txt nogui），不动它')
    src_world = SERVER / args.world
    if not src_world.is_dir():
        sys.exit(f'没有世界 {src_world}')
    source_sha256 = hashlib.sha256(scen.read_bytes()).hexdigest()
    world_before_sha256 = world_tree_sha256(src_world)
    kept_world = SERVER / args.keep_world if args.keep_world else None
    if kept_world and (kept_world.parent != SERVER or kept_world.exists()):
        sys.exit('--keep-world 必须是 test-server 下尚不存在的目录名')
    phases = ['run']
    m = re.match(r'//\s*PHASES:\s*(.+)', scen.read_text().splitlines()[0])
    if m:
        phases = [x.strip() for x in m.group(1).split(',') if x.strip()]

    OUT.mkdir(parents=True, exist_ok=True)
    stamp = datetime.datetime.now().strftime('%m%d-%H%M')
    seed_trial.OUT = OUT
    original = PROPS.read_bytes()
    results, tps, hub_tps, console, boot = {}, None, None, None, None
    run_id = uuid.uuid4().hex
    status = ScenarioStatus(run_id, required=bool(re.search(
        r'^//\s*STATUS_PROTOCOL:\s*1\s*$', scen.read_text(), re.MULTILINE)),
                            allow_pending=args.name == 'xh12_growth')
    async_failure = None
    synced, cleanup_errors = [], []
    tps_scope = {'kind': 'not_collected', 'reason': '运行尚未完成'}
    backup = Path(tempfile.mkdtemp(prefix='ld-scenario-'))

    def check_async_failure():
        update = status.read()
        if update and update['state'] == 'failed':
            raise RuntimeError('场景异步失败，结束当前控制台等待')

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
        metadata = {'id': run_id, 'scenario': args.name}
        if args.name == 'xh12_growth':
            from xh12_finalize import DEPENDENCIES
            metadata.update(version=1, sourceSha256=source_sha256, worldBeforeSha256=world_before_sha256,
                            worldName=args.world, dependencies={name: hashlib.sha256((ROOT / name).read_bytes()).hexdigest()
                                                               for name in DEPENDENCIES})
        PROBE.write_text(scen.read_text() + '\nvar LDScenarioRun = ' + json.dumps(metadata) + ';\n')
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
        console.until(r'Done \(', timeout=900)
        boot = round(time.monotonic() - t0)
        status.activate()
        for ph in phases:
            update = status.read()
            if update and update['state'] == 'failed':
                async_failure = update
                break
            if ph.startswith('wait:'):
                async_failure = wait_for_ticks(console, int(ph[5:]), status)
                if async_failure:
                    break
                continue
            console.command('ld-scenario ' + ph, timeout=300, progress_callback=check_async_failure)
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
        if status.required and not async_failure and not protocol_terminal_ready(status, results):
            async_failure = status.failed('协议场景未发布有效终态（P20须导出待外审证据）')
        failed = async_failure or any(r.get('error') or any(v is not True for v in r.get('checks', {}).values())
                                      for r in results.values())
        if not failed and status.last_state != 'awaiting_persistence':
            async_failure = wait_for_ticks(console, 20, status)
            if not async_failure:
                out = console.command('neoforge tps', timeout=60, progress_callback=check_async_failure)
                m = re.search(r'Overall: ([\d.]+) TPS', out)
                tps = float(m.group(1)) if m else None
                m = re.search(r'liandong:hub.*?([\d.]+) TPS', out)
                hub_tps = float(m.group(1)) if m else None
                tps_scope = {'kind': 'post_scenario_diagnostic', 'settle_seconds': 20,
                             'meaning': '场景结束后原生命令的瞬时诊断；负载窗口指标由场景证据提供'}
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
        stopped = console is None or console.proc.poll() is not None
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
    report = {'scenario': args.name, 'run_id': run_id, 'world': args.world,
              'world_before_sha256': world_before_sha256,
              'process_exit': process_exit_evidence(console, run_id, source_sha256), 'time': stamp, 'boot_seconds': boot,
              'kept_world': str(kept_world) if kept_world else None,
              'kept_world_sha256': world_tree_sha256(kept_world) if kept_world and kept_world.is_dir() else None,
              'datapack': str(datapack) if datapack else None,
              'dim': str(dim) if dim else None, 'kept_dim': str(keep_dim) if keep_dim else None,
              'synced_from_pack': synced, 'phases': results, 'overworld_tps': tps,
              'tps_scope': tps_scope, 'error_signatures': sigs}
    if args.name == 'xh12_growth':
        report['terminal_status'] = terminal_status
    report_path = OUT / (f'{args.name}-{stamp}-{run_id[:12]}.json' if args.name == 'xh12_growth' else f'{args.name}-{stamp}.json')
    with report_path.open('x' if args.name == 'xh12_growth' else 'w') as stream:
        stream.write(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    candidate = finalize_xh12_report(report_path) if args.name == 'xh12_growth' else None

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
    if candidate is not None:
        print('停服后外审候选：' + candidate['status'] + '；真实准入关闭，完整M1未通过')
        fail += candidate['status'] != 'local_complete'
    print(f'通过 {ok} 项，失败 {fail} 项；ERROR/异常签名 {len(sigs)} 种')
    for s, n in sorted(sigs.items(), key=lambda x: -x[1])[:8]:
        print(f'  [{n}] {s}')
    print(f'详情 tools/reports/scenario/{args.name}-{stamp}.json')
    sys.exit(1 if fail else 0)


if __name__ == '__main__':
    main()
