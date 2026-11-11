#!/usr/bin/env python3
"""O10 一币周账：吃日志里的 `[ldtel] trade <玩家> <kind> <key> <铜数>` 行，
出「按周 × 来源」发币/回收/净额，和「按人」一行一人。只读日志，玩家之间转手本来就不记。

用法：python3 tools/scripts/coin_ledger.py <日志文件或目录>... [--out 目录] [--json]
  日志可以是 latest.log、归档、或 week1_pull 拉回的 raw 目录（行里有 [07Nov2026 23:57:39.805] 时间戳即可）。
口径：铜数为正＝系统发出，为负＝系统收回；0 铜（悬赏骸骨印记）只计次数。
  来源＝kind（sell/syssell/sysbuy/islebuy/bounty/skillpay/colpay/quenchfee）；周＝ISO 周（周一起）。
  同一时间戳＋同一行文字只算一次（归档和 latest 重叠时不重复）。
"""
import argparse, json, pathlib, re, sys
from collections import defaultdict
from datetime import datetime

LINE = re.compile(r'\[(\d{1,2}[A-Za-z]{3}\d{4}) (\d{2}:\d{2}:\d{2})(?:\.\d+)?\].*?\[ldtel\] trade (\S+) (\S+) (\S+) (-?\d+)')
FAUCET_KIND = None


def parse(paths):
    seen, rows = set(), []
    files = []
    for p in map(pathlib.Path, paths):
        files += [f for f in sorted(p.rglob('*')) if f.is_file()] if p.is_dir() else [p]
    for f in files:
        try:
            text = f.read_text(errors='replace')
        except OSError:
            continue
        for m in LINE.finditer(text):
            d, t, name, kind, key, amt = m.groups()
            k = (d, t, m.group(0))
            if k in seen:
                continue
            seen.add(k)
            try:
                ts = datetime.strptime(d + ' ' + t, '%d%b%Y %H:%M:%S')
            except ValueError:
                continue
            y, w, _ = ts.isocalendar()
            rows.append({'week': '%d-W%02d' % (y, w), 'name': name, 'kind': kind, 'key': key, 'amt': int(amt)})
    return rows


def summarize(rows):
    weeks = defaultdict(lambda: defaultdict(lambda: {'n': 0, 'in': 0, 'out': 0}))
    people = defaultdict(lambda: {'n': 0, 'in': 0, 'out': 0})
    for r in rows:
        for b in (weeks[r['week']][r['kind']], people[r['name']]):
            b['n'] += 1
            if r['amt'] > 0:
                b['in'] += r['amt']
            else:
                b['out'] += -r['amt']
    out = {'weeks': {}, 'people': {}}
    for w, kinds in sorted(weeks.items()):
        i = sum(v['in'] for v in kinds.values()); o = sum(v['out'] for v in kinds.values())
        out['weeks'][w] = {'issued': i, 'recovered': o, 'net': i - o,
                           'by_source': {k: dict(v, net=v['in'] - v['out']) for k, v in sorted(kinds.items(), key=lambda kv: -(kv[1]['in'] + kv[1]['out']))}}
    for n, v in sorted(people.items(), key=lambda kv: -(kv[1]['in'] + kv[1]['out'])):
        out['people'][n] = dict(v, net=v['in'] - v['out'])
    return out


def render(res):
    L = ['# 一币周账（系统发出 − 系统收回）', '']
    for w, d in res['weeks'].items():
        L += ['## %s　发 %d · 收 %d · 净 %+d' % (w, d['issued'], d['recovered'], d['net']), '', '| 来源 | 次数 | 发出 | 收回 | 净额 |', '|---|---|---|---|---|']
        L += ['| %s | %d | %d | %d | %+d |' % (k, v['n'], v['in'], v['out'], v['net']) for k, v in d['by_source'].items()]
        L.append('')
    L += ['## 按人', '', '| 玩家 | 次数 | 发出 | 收回 | 净额 |', '|---|---|---|---|---|']
    L += ['| %s | %d | %d | %d | %+d |' % (n, v['n'], v['in'], v['out'], v['net']) for n, v in res['people'].items()]
    return '\n'.join(L) + '\n'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('logs', nargs='+')
    ap.add_argument('--out')
    a = ap.parse_args()
    res = summarize(parse(a.logs))
    md = render(res)
    if a.out:
        o = pathlib.Path(a.out); o.mkdir(parents=True, exist_ok=True)
        (o / 'coin_ledger.json').write_text(json.dumps(res, ensure_ascii=False, indent=1))
        (o / 'coin_ledger.md').write_text(md)
    sys.stdout.write(md)


if __name__ == '__main__':
    main()
