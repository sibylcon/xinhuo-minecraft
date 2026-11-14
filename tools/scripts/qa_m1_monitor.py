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


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--pid', required=True, type=int, help='已运行的隔离Java进程 PID')
    ap.add_argument('--world', required=True, type=Path, help='现有隔离 scenario-tmp 世界目录')
    ap.add_argument('--output', required=True, type=Path, help='采样JSON输出路径')
    ap.add_argument('--seconds', type=int, default=1100)
    ap.add_argument('--interval', type=float, default=1.0)
    ap.add_argument('--iface', default='eth0')
    ap.add_argument('--jstat', default='/opt/jdk21/bin/jstat')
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
    if not initial_stat or ') ' not in initial_stat or len(initial_stat.rsplit(') ', 1)[1].split()) < 20:
        ap.error('无法读取进程启动标识')
    process_start_ticks = initial_stat.rsplit(') ', 1)[1].split()[19]
    # Command line may contain credentials; only capture JVM heap flags, not raw arguments.
    try:
        argv = (proc / 'cmdline').read_bytes().split(b'\0')
        heap_flags = [x.decode(errors='replace') for x in argv if x.startswith((b'-Xms', b'-Xmx'))]
    except OSError:
        heap_flags = []
    result = {'version': 1, 'pid': args.pid, 'iface': args.iface,
              'start_epoch_ms': int(time.time() * 1000), 'heap_flags': heap_flags, 'proc_start_ticks': process_start_ticks,
              'scope': '主机网卡聚合，含SSH和其他业务；内存连接不表示真实客户端带宽',
              'samples': [], 'world_samples': [], 'jstat_lines': [], 'errors': [],
              'proc_exit_seen': False, 'interrupted': False}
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
            fields = current_stat.rsplit(') ', 1)[1].split()
            if len(fields) < 20 or fields[19] != process_start_ticks:
                result['errors'].append('PID启动标识改变，拒绝将新进程混入样本')
                break
            if now >= next_tick:
                def counter(name):
                    s = text(iface / name)
                    try:
                        return int(s) if s is not None else None
                    except ValueError:
                        return None
                row = {'elapsed_s': round(now-start, 3), 'epoch_ms': int(time.time()*1000),
                       'tx_bytes': counter('tx_bytes'), 'rx_bytes': counter('rx_bytes')}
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
        result['elapsed_s'] = round(time.monotonic()-start, 3)
        if args.world.is_dir():
            row = {'elapsed_s': result['elapsed_s'], 'epoch_ms': result['end_epoch_ms']}
            row.update(world_bytes(args.world)); result['world_samples'].append(row)
        rows = result['samples']
        tx_rates = [(b['tx_bytes']-a['tx_bytes']) / ((b['epoch_ms']-a['epoch_ms'])/1000)
                    for a,b in zip(rows, rows[1:]) if a['tx_bytes'] is not None and b['tx_bytes'] is not None
                    and b['tx_bytes'] >= a['tx_bytes'] and b['epoch_ms'] > a['epoch_ms']]
        result['summary'] = {'peak_rss_KiB': max((x.get('VmRSS_KiB', 0) for x in rows), default=None),
                             'peak_tx_Bps_host_aggregate': max(tx_rates, default=None),
                             'network_counter_reset_or_missing': any(b['tx_bytes'] is None or a['tx_bytes'] is None or
                                  b['tx_bytes'] < a['tx_bytes'] for a,b in zip(rows, rows[1:]))}
        result['measurement_complete'] = bool(result['samples'] and len(result['jstat_lines']) >= 2 and
            not result['errors'] and not result['interrupted'] and result['world_samples'] and
            all(x['stat_errors'] == 0 for x in result['world_samples']) and
            not result['summary']['network_counter_reset_or_missing'] and
            all('VmRSS_KiB' in x and x['tx_bytes'] is not None and x['rx_bytes'] is not None for x in result['samples']))
        result['meaning'] = '流完整性仅表示采样字段可用；必须按场景开始结束时间单独核实900秒覆盖，进程正常退出可结束采样。'
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2)+'\n')
    return 0 if result['measurement_complete'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
