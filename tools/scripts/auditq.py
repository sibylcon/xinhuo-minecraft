#!/usr/bin/env python3
"""查全量台账（只读）：物品从哪来、拿来干什么、谁产出、谁在吃。改配方和加玩法前先查这里。

  auditq.py <物品ID或正则>   逐物品显示，正则最多列 20 个
  auditq.py --mod <模组>     该模组的形态统计，以及被别模组用得最多的材料
数据来自 fullaudit.py 的产物，配方标识只列前几条；超过 40 个候选的宽标签槽（任意木板这类）不算「被吃」。
"""
import collections
import json
import re
import sys
from pathlib import Path

REPORT = Path(__file__).resolve().parents[2] / 'tools/reports/costaudit'
LEDGER = json.loads((REPORT / 'full.json').read_text())
INDEX = json.loads((REPORT / 'uses.json').read_text())


def show(row):
    links = INDEX.get(row['id'], {'made': [], 'used': []})
    flags = [k for k, on in (('商店', row['shop']), ('收藏', row['collect'])) if on]
    print(f"{row['id']}  [{row['dir']}·{row['role']}]{' ' + '/'.join(flags) if flags else ''}")
    print(f"  来源：{row['how']}")
    print(f"  用途：{len(links['used'])} 条配方，跨方向 {row['cross']}{'，' + row['use'] if row['use'] else ''}")
    print(f"  产出：{links['made'][:5]}")
    print(f"  被吃：{links['used'][:8]}")


def by_mod(mod):
    rows = [r for r in LEDGER if r['mod'] == mod]
    print(mod, len(rows), collections.Counter(r['role'] for r in rows).most_common())
    print('来源', collections.Counter(r['how'].split('(')[0].split(' ')[0] for r in rows).most_common(8))
    cross = sorted((r for r in rows if r['role'] == '材料'), key=lambda r: -r['cross'])[:15]
    print('跨方向用得最多', [(r['id'], r['cross']) for r in cross if r['cross']])
    print('无配方用途的材料', collections.Counter(r['use'] for r in rows if r['use']).most_common())


if __name__ == '__main__':
    if len(sys.argv) < 2:
        sys.exit(__doc__)
    if sys.argv[1] == '--mod':
        by_mod(sys.argv[2])
    else:
        rx = re.compile(sys.argv[1])
        hits = [r for r in LEDGER if r['id'] == sys.argv[1]] or [r for r in LEDGER if rx.search(r['id'])]
        for row in hits[:20]:
            show(row)
        print('共', len(hits))
