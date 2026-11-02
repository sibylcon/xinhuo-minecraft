#!/usr/bin/env python3
"""读 Q1 客户端回写的结果/状态日志尾部。"""
import json, sys, pathlib
root = pathlib.Path('/Users/tirn/Documents/minecraft/tools/client-test')
n = int(sys.argv[1]) if len(sys.argv) > 1 else 30
mode = sys.argv[2] if len(sys.argv) > 2 else 'res'
for name in ('q1-res.json', 'q1-state.json'):
    if mode == 'res' and name != 'q1-res.json': continue
    if mode == 'state' and name != 'q1-state.json': continue
    p = root/name
    if not p.exists(): print(name, 'missing'); continue
    try: d = json.loads(p.read_text())
    except Exception as e: print(name, 'unreadable', e); continue
    print(f'--- {name} ({len(d)}) ---')
    print('\n'.join(d[-n:]))
