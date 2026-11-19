#!/usr/bin/env python3
"""QA-M1: read-only local-process/OS sampling, no server or scheduler control."""
import argparse
import json
import math
import os
from pathlib import Path
import selectors
import signal
import subprocess
import time


def text(path):
    try:
        return Path(path).read_text().strip()
    except (OSError, UnicodeError):
        return None


def named_kb(path, names):
    raw = text(path)
    values = {}
    if raw is not None:
        for line in raw.splitlines():
            key, _, val = line.partition(':')
            if key in names:
                try:
                    values[key + '_KiB'] = int(val.split()[0])
                except (ValueError, IndexError):
                    pass
    return values


HOST_CPU_FIELDS = ('user', 'nice', 'system', 'idle', 'iowait',
                   'irq', 'softirq', 'steal', 'guest', 'guest_nice')


def unknown_cpu(reason=None):
    return {'status': 'unknown', 'reason': reason} if reason else {'status': 'unknown'}


def cpu_clock_ticks():
    try:
        return int(os.sysconf('SC_CLK_TCK'))
    except (AttributeError, OSError, TypeError, ValueError):
        return None


def proc_stat_suffix(raw):
    if not raw or ') ' not in raw:
        return None
    return raw.rsplit(') ', 1)[1].split()


def process_cpu(fields, expected_starttime):
    if fields is None or len(fields) < 20:
        return unknown_cpu('/proc进程stat字段不足')
    try:
        starttime = int(fields[19])
        utime = int(fields[11])
        stime = int(fields[12])
    except (TypeError, ValueError):
        return unknown_cpu('/proc进程CPU或启动字段不是整数')
    if str(starttime) != expected_starttime or utime < 0 or stime < 0:
        return unknown_cpu('进程启动标识改变或CPU计数无效')
    return {'status': 'observed', 'starttime_ticks': starttime, 'utime_ticks': utime, 'stime_ticks': stime}


def visible_cpu(path='/proc/stat'):
    raw = text(path)
    if raw is None:
        return unknown_cpu('/proc/stat不可读')
    tokens = raw.splitlines()[0].split() if raw.splitlines() else []
    if not tokens or tokens[0] != 'cpu' or len(tokens) < 5:
        return unknown_cpu('/proc/stat缺少可验证的cpu聚合行')
    try:
        values = [int(value) for value in tokens[1:]]
    except ValueError:
        return unknown_cpu('/proc/stat的cpu聚合字段不是整数')
    if any(value < 0 for value in values):
        return unknown_cpu('/proc/stat的cpu聚合计数无效')
    return {'status': 'observed', 'ticks': dict(zip(HOST_CPU_FIELDS, values))}


def read_comm(path):
    try:
        return path.read_text().rstrip('\n')
    except (OSError, UnicodeError):
        return None


def find_server_thread(proc):
    task_dir = proc / 'task'
    try:
        tids = sorted(int(path.name) for path in task_dir.iterdir() if path.name.isdigit())
    except OSError:
        return None, '任务目录不可读'
    exact = []
    for tid in tids:
        comm = read_comm(task_dir / str(tid) / 'comm')
        if comm is None:
            return None, '存在不可读任务comm，无法确认唯一性'
        elif comm == 'Server thread':
            exact.append(tid)
    if len(exact) != 1:
        return None, 'Server thread精确comm匹配数不为1'
    return exact[0], None


def thread_identity(task):
    seen = []
    for _ in range(2):
        comm = read_comm(task / 'comm')
        fields = proc_stat_suffix(text(task / 'stat'))
        if comm is None or fields is None or len(fields) < 20:
            return None
        try:
            starttime = int(fields[19])
        except ValueError:
            return None
        if starttime < 0:
            return None
        seen.append((comm, starttime))
    return seen[0] if seen[0] == seen[1] else None


def server_thread_schedstat(proc, state):
    if state.get('tid') is None:
        tid, error = find_server_thread(proc)
        if error:
            return unknown_cpu('Server thread未绑定: ' + error)
        identity = thread_identity(proc / 'task' / str(tid))
        if identity is None or identity[0] != 'Server thread':
            return unknown_cpu('Server thread绑定身份不稳定')
        state.update(tid=tid, starttime_ticks=identity[1])
    task = proc / 'task' / str(state['tid'])
    before = thread_identity(task)
    if (before is None or before[0] != 'Server thread'
            or before[1] != state['starttime_ticks']):
        return unknown_cpu('已绑定Server thread身份不可读或改变')
    raw = text(task / 'schedstat')
    if raw is None:
        return unknown_cpu('Server thread的schedstat不可读')
    values = raw.split()
    try:
        numbers = [int(value) for value in values]
        if len(numbers) != 3 or any(value < 0 for value in numbers):
            raise ValueError
    except ValueError:
        return unknown_cpu('Server thread的schedstat残缺或计数无效')
    if thread_identity(task) != before:
        return unknown_cpu('schedstat读取前后Server thread身份改变')
    return {'status': 'observed', 'tid': state['tid'], 'starttime_ticks': state['starttime_ticks'],
            'time_on_cpu_ns': numbers[0], 'runqueue_wait_ns': numbers[1],
            'timeslices': numbers[2]}


CGROUP_SCOPE = '仅限测试namespace内该直接组，上级范围unknown'


def cgroup_candidate(proc, pid, root):
    raw = text(proc / 'cgroup')
    lines = raw.splitlines() if raw else []
    if len(lines) != 1 or not lines[0].startswith('0::/'):
        return None, None, 'cgroup不是单条统一v2绝对路径'
    membership = lines[0][3:]
    parts = membership.split('/')[1:]
    if (membership.startswith('//') or '\0' in membership
            or (membership != '/' and any(part in ('', '.', '..') for part in parts))):
        return None, None, 'cgroup路径不安全'
    try:
        root_path = Path(root).resolve(strict=True)
        if not (root_path / 'cgroup.controllers').is_file():
            return None, None, 'cgroup.controllers不存在'
        handle = (root_path / membership.lstrip('/')).resolve(strict=True)
        handle.relative_to(root_path)
        pids = {int(line) for line in (text(handle / 'cgroup.procs') or '').splitlines()}
    except (OSError, RuntimeError, ValueError):
        return None, None, 'cgroup句柄或成员不可验证'
    if not handle.is_dir() or pid not in pids:
        return None, None, 'cgroup.procs不含目标PID'
    return membership, str(handle), None


def cgroup_cpu_values(handle):
    cpu_max = text(Path(handle) / 'cpu.max')
    values = cpu_max.split() if cpu_max else []
    if (len(values) != 2 or not values[1].isdigit() or int(values[1]) <= 0
            or (values[0] != 'max' and not (values[0].isdigit() and int(values[0]) > 0))):
        return None, 'cpu.max不可读或值无效'
    cpu_stat = text(Path(handle) / 'cpu.stat')
    seen = set()
    for line in cpu_stat.splitlines() if cpu_stat else []:
        values = line.split()
        if len(values) != 2 or values[0] in seen or not values[1].isdigit():
            return None, 'cpu.stat残缺、非整数或键重复'
        seen.add(values[0])
    if 'usage_usec' not in seen:
        return None, 'cpu.stat缺少usage_usec'
    return {'cpu_max': cpu_max, 'cpu_stat': cpu_stat}, None


def discover_cgroup(proc, pid, root='/sys/fs/cgroup'):
    membership, handle, error = cgroup_candidate(proc, pid, root)
    if not error:
        _, error = cgroup_cpu_values(handle)
    if error:
        return {'status': 'unknown', 'scope': CGROUP_SCOPE, 'reason': error}
    return {'status': 'observed', 'membership': membership, 'actual_handle': handle, 'scope': CGROUP_SCOPE}


def sample_cgroup_cpu(proc, pid, info, root='/sys/fs/cgroup'):
    if info.get('status') != 'observed':
        return None
    membership, handle, error = cgroup_candidate(proc, pid, root)
    if error:
        return unknown_cpu(error)
    if membership != info['membership'] or handle != info['actual_handle']:
        return unknown_cpu('cgroup成员或实际句柄改变')
    values, error = cgroup_cpu_values(handle)
    return unknown_cpu(error) if error else {'status': 'observed', **values}


def sched_schedstats_control(path='/proc/sys/kernel/sched_schedstats'):
    raw = text(path)
    if raw is None:
        return {'path': str(path), 'readable': False}
    return {'path': str(path), 'readable': True, 'value': int(raw) if raw in ('0', '1') else None}


def world_bytes(root):
    total, files, errors = 0, 0, 0
    walk_errors = []
    for folder, _, names in os.walk(root, onerror=lambda exc: walk_errors.append(str(exc)), followlinks=False):
        for name in names:
            try:
                p = Path(folder, name)
                if not p.is_symlink():
                    total += p.stat().st_size
                    files += 1
            except OSError:
                errors += 1
    return {'logical_bytes': total, 'files': files, 'stat_errors': errors + len(walk_errors),
            'meaning': '文件逻辑长度；运行中尚未刷盘的世界数据不包含在内'}


def window_summary(result, interval):
    """仅使用实际负载窗口内的样本，缺失时保留空值。"""
    status = result.get('scenario_status') or {}
    window = status.get('measurement_window')
    if not isinstance(window, dict):
        window = {}
    summary = {'scope': '场景实际负载窗口', 'run_id': status.get('run_id'),
               'measurement_window': window, 'available': False,
               'actual_window_covered': False, 'requested_window_covered': False,
               'peak_rss_KiB': None, 'peak_tx_Bps_host_aggregate': None,
               'gc_scope': 'jstat原始行属于整个进程采样期，未归入负载窗口'}
    start, end = window.get('startEpochMs'), window.get('endEpochMs')
    def finite(value):
        return isinstance(value, (int, float)) and not isinstance(value, bool) and math.isfinite(value)
    if not finite(start) or not finite(end) or end <= start:
        summary['reason'] = '缺少有效实际负载起止时间'
        return summary
    rows = result['samples']
    inside = [row for row in rows if start <= row['epoch_ms'] <= end]
    rss = [row['VmRSS_KiB'] for row in inside if 'VmRSS_KiB' in row]
    rates = [(b['tx_bytes']-a['tx_bytes']) / (b['elapsed_s']-a['elapsed_s'])
             for a, b in zip(inside, inside[1:])
             if a['tx_bytes'] is not None and b['tx_bytes'] is not None
             and b['tx_bytes'] >= a['tx_bytes'] and b['elapsed_s'] > a['elapsed_s']]
    before = [row for row in rows if row['epoch_ms'] <= start]
    after = [row for row in rows if row['epoch_ms'] >= end]
    bracket = ([before[-1]] if before else []) + inside + ([after[0]] if after else [])
    # 同一边界样本可同时属于inside，去重后核采样间隔。
    bracket = list({row['elapsed_s']: row for row in bracket}.values())
    bracket.sort(key=lambda row: row['elapsed_s'])
    gaps = [b['elapsed_s']-a['elapsed_s'] for a, b in zip(bracket, bracket[1:])]
    clock_errors = [abs((row['epoch_ms']-rows[0]['epoch_ms'])/1000 -
                        (row['elapsed_s']-rows[0]['elapsed_s'])) for row in rows] if rows else []
    clock_ok = bool(clock_errors) and max(clock_errors) <= 2
    fields_ok = bool(bracket) and all('VmRSS_KiB' in row and row['tx_bytes'] is not None
                                     and row['rx_bytes'] is not None for row in bracket)
    counters_ok = all(b['tx_bytes'] >= a['tx_bytes'] for a, b in zip(bracket, bracket[1:])
                      if a['tx_bytes'] is not None and b['tx_bytes'] is not None)
    covered = bool(before and after and inside and gaps and max(gaps) <= max(2, 2.5*interval)
                   and clock_ok and fields_ok and counters_ok and not result.get('scenario_status_errors'))
    duration, requested = window.get('durationSeconds'), window.get('requestedSeconds')
    full = (finite(duration) and finite(requested) and requested > 0 and duration >= requested
            and abs((end-start)/1000-duration) <= 0.01
            and window.get('completed') is True and status.get('state') == 'completed')
    summary.update(available=True, samples=len(inside), actual_window_covered=covered,
                   requested_window_covered=covered and full,
                   peak_rss_KiB=max(rss, default=None),
                   peak_tx_Bps_host_aggregate=max(rates, default=None),
                   max_sample_gap_seconds=max(gaps, default=None),
                   clock_mapping_consistent=clock_ok,
                   coverage_rule='边界外样本包围，间隔至多max(2秒,2.5倍采样间隔)，墙钟偏移至多2秒，字段齐全')
    return summary


def sample_scenario_status(path, result):
    if path is None:
        return
    try:
        status = json.loads(path.read_text())
        if (not isinstance(status, dict) or status.get('version') != 1
                or not isinstance(status.get('run_id'), str)
                or status.get('state') not in ('running', 'failed', 'completed')):
            raise ValueError('场景状态协议无效')
        prior = result.get('scenario_status')
        if prior and prior['run_id'] != status['run_id']:
            raise ValueError('场景run_id改变，拒绝混入另一轮')
        result['scenario_status'] = status
    except FileNotFoundError:
        return
    except (OSError, ValueError) as error:
        message = str(error)
        if message not in result['scenario_status_errors']:
            result['scenario_status_errors'].append(message)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--pid', required=True, type=int, help='已运行的隔离Java进程 PID')
    ap.add_argument('--world', required=True, type=Path, help='现有隔离 scenario-tmp 世界目录')
    ap.add_argument('--output', required=True, type=Path, help='采样JSON输出路径')
    ap.add_argument('--seconds', type=int, default=1100)
    ap.add_argument('--interval', type=float, default=1.0)
    ap.add_argument('--iface', default='eth0')
    ap.add_argument('--jstat', default='/opt/jdk21/bin/jstat')
    ap.add_argument('--scenario-status', type=Path, help='本轮scenario-status.json，用于实际负载窗口覆盖核验')
    args = ap.parse_args()
    if args.pid <= 0 or args.seconds <= 0 or args.interval < 0.5:
        ap.error('pid、seconds须为正，interval须至少0.5秒')
    proc = Path('/proc') / str(args.pid)
    if not proc.is_dir() or not args.world.is_dir():
        ap.error('进程或隔离世界不存在；不启动进程、不创建世界')
    iface = Path('/sys/class/net') / args.iface / 'statistics'
    if '/' in args.iface or args.iface in ('.', '..'):
        ap.error('iface必须是单个网卡名')
    initial_stat = text(proc / 'stat')
    initial_fields = proc_stat_suffix(initial_stat)
    if initial_fields is None or len(initial_fields) < 20:
        ap.error('无法读取进程启动标识')
    process_start_ticks = initial_fields[19]
    try:
        int(process_start_ticks)
    except ValueError:
        ap.error('无法读取进程启动标识')
    # Command line may contain credentials; only capture JVM heap flags, not raw arguments.
    try:
        argv = (proc / 'cmdline').read_bytes().split(b'\0')
        heap_flags = [x.decode(errors='replace') for x in argv if x.startswith((b'-Xms', b'-Xmx'))]
    except OSError:
        heap_flags = []
    clock_ticks = cpu_clock_ticks()
    server_thread = {'tid': None, 'starttime_ticks': None}
    cpu_info = {'enabled': True, 'clock_ticks_per_second': clock_ticks,
                'clock_ticks_source': "os.sysconf('SC_CLK_TCK')",
                'server_thread': server_thread,
                'cgroup': discover_cgroup(proc, args.pid),
                'sched_schedstats': sched_schedstats_control(),
                'thread_wait_meaning': 'schedstat为原始累计值；零等待或控制不可用均不能证明无争抢'}
    result = {'version': 1, 'pid': args.pid, 'iface': args.iface,
              'start_epoch_ms': int(time.time() * 1000), 'heap_flags': heap_flags, 'proc_start_ticks': process_start_ticks,
              'scope': '主机网卡聚合，含SSH和其他业务；内存连接不表示真实客户端带宽',
              'cpu_info': cpu_info,
              'samples': [], 'world_samples': [], 'jstat_lines': [], 'errors': [],
              'proc_exit_seen': False, 'interrupted': False,
              'scenario_status': None, 'scenario_status_errors': []}
    stopping = [False]
    def stop(_signum, _frame):
        stopping[0] = True
    signal.signal(signal.SIGINT, stop)
    signal.signal(signal.SIGTERM, stop)
    jstat = None
    sel = selectors.DefaultSelector()
    try:
        jstat = subprocess.Popen([args.jstat, '-gc', '-t', str(args.pid), '1000'],
                                 stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                                 text=True, bufsize=1)
        sel.register(jstat.stdout, selectors.EVENT_READ, 'out')
        sel.register(jstat.stderr, selectors.EVENT_READ, 'err')
    except OSError as exc:
        result['errors'].append('jstat启动失败: ' + str(exc))
    start = time.monotonic()
    next_tick, next_world = start, start
    try:
        while not stopping[0] and time.monotonic() - start < args.seconds:
            now = time.monotonic()
            current_stat = text(proc / 'stat')
            if not current_stat or ') ' not in current_stat:
                result['proc_exit_seen'] = True
                break
            fields = proc_stat_suffix(current_stat)
            if len(fields) < 20 or fields[19] != process_start_ticks:
                result['errors'].append('PID启动标识改变，拒绝将新进程混入样本')
                break
            if now >= next_tick:
                sample_scenario_status(args.scenario_status, result)
                def counter(name):
                    s = text(iface / name)
                    try:
                        return int(s) if s is not None else None
                    except ValueError:
                        return None
                row = {'elapsed_s': round(now-start, 3), 'epoch_ms': int(time.time()*1000),
                       'tx_bytes': counter('tx_bytes'), 'rx_bytes': counter('rx_bytes'),
                       'process_cpu': process_cpu(fields, process_start_ticks),
                       'visible_cpu': visible_cpu(),
                       'server_thread_schedstat': server_thread_schedstat(proc, server_thread)}
                if cpu_info['cgroup']['status'] == 'observed':
                    row['cgroup_cpu'] = sample_cgroup_cpu(proc, args.pid, cpu_info['cgroup'])
                row.update(named_kb(proc/'status', {'VmRSS','VmHWM','VmSwap'}))
                row.update(named_kb('/proc/meminfo', {'MemTotal','MemAvailable','SwapTotal','SwapFree'}))
                result['samples'].append(row)
                next_tick += args.interval
                if next_tick <= now:
                    next_tick = now + args.interval
            if now >= next_world:
                row = {'elapsed_s': round(now-start, 3), 'epoch_ms': int(time.time()*1000)}
                row.update(world_bytes(args.world)); result['world_samples'].append(row)
                next_world = now + 60
            for key, _ in sel.select(timeout=max(0, min(0.25, next_tick-time.monotonic()))):
                line = key.fileobj.readline()
                if not line:
                    sel.unregister(key.fileobj)
                elif key.data == 'out':
                    result['jstat_lines'].append(line.rstrip())
                else:
                    result['errors'].append('jstat: ' + line.rstrip())
    finally:
        result['interrupted'] = stopping[0]
        if jstat is not None:
            prior_exit = jstat.poll()
            if prior_exit not in (None, 0):
                result['errors'].append('jstat提前退出: ' + str(prior_exit))
            if prior_exit is None:
                jstat.terminate()
            try:
                out, err = jstat.communicate(timeout=3)
            except subprocess.TimeoutExpired:
                jstat.kill(); out, err = jstat.communicate()
            result['jstat_lines'].extend(out.splitlines())
            if err.strip(): result['errors'].append('jstat: ' + err.strip())
            result['jstat_exit'] = jstat.returncode
        sel.close()
        result['end_epoch_ms'] = int(time.time()*1000)
        sample_scenario_status(args.scenario_status, result)
        result['elapsed_s'] = round(time.monotonic()-start, 3)
        if args.world.is_dir():
            row = {'elapsed_s': result['elapsed_s'], 'epoch_ms': result['end_epoch_ms']}
            row.update(world_bytes(args.world)); result['world_samples'].append(row)
        rows = result['samples']
        tx_rates = [(b['tx_bytes']-a['tx_bytes']) / ((b['epoch_ms']-a['epoch_ms'])/1000)
                    for a,b in zip(rows, rows[1:]) if a['tx_bytes'] is not None and b['tx_bytes'] is not None
                    and b['tx_bytes'] >= a['tx_bytes'] and b['epoch_ms'] > a['epoch_ms']]
        result['summary'] = {'scope': '整个进程采样期，含启动及负载结束后的空闲',
                             'peak_rss_KiB': max((x['VmRSS_KiB'] for x in rows if 'VmRSS_KiB' in x), default=None),
                             'peak_tx_Bps_host_aggregate': max(tx_rates, default=None),
                             'network_counter_reset_or_missing': any(b['tx_bytes'] is None or a['tx_bytes'] is None or
                                  b['tx_bytes'] < a['tx_bytes'] for a,b in zip(rows, rows[1:]))}
        result['measurement_complete'] = bool(result['samples'] and len(result['jstat_lines']) >= 2 and
            not result['errors'] and not result['interrupted'] and result['world_samples'] and
            all(x['stat_errors'] == 0 for x in result['world_samples']) and
            not result['summary']['network_counter_reset_or_missing'] and
            all('VmRSS_KiB' in x and x['tx_bytes'] is not None and x['rx_bytes'] is not None for x in result['samples']))
        result['meaning'] = '流完整性仅表示采样字段可用；必须按场景开始结束时间单独核实900秒覆盖，进程正常退出可结束采样。'
        result['process_stream_complete'] = result['measurement_complete']
        result['window_summary'] = window_summary(result, args.interval)
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n')
    return 0 if result['measurement_complete'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
