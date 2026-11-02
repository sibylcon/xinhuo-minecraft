#!/usr/bin/env python3
"""向 Q1 隔离客户端发送一条（分号分隔的）命令；seq 递增。"""
import json, sys, pathlib
root = pathlib.Path('/Users/tirn/Documents/minecraft')
seqf = root/'tools/reports/q1/seq.txt'
seq = int(seqf.read_text().strip()) + 1 if seqf.exists() else 1
seqf.write_text(str(seq) + '\n')
script = sys.argv[1] if len(sys.argv) > 1 else ''
(root/'tools/client-test/q1-cmd.json').write_text(json.dumps({'seq': seq, 'script': script}, ensure_ascii=False))
print(f'seq={seq} script={script}')
