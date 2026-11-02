#!/usr/bin/env python3
# 已停用：10-27 用户取消手记；仅保留历史证据。日志审计仍供 E13/D8 显式调用。
"""手记专项验收已停用；保留通用任务书错误审计，供 E13/D8 显式调用并保留多行异常关联。"""
import argparse
import json
import re
from pathlib import Path

ANSI = re.compile(r'\x1b\[[0-?]*[ -/]*[@-~]')
# 同时支持原始客户端日期前缀和服务端时间前缀。
HEADER = re.compile(r'^\[[^\]\n]+\] \[[^\]\n]+/(?:TRACE|DEBUG|INFO|WARN|ERROR|FATAL)\]')
RELATED = re.compile(r'ftbquests|ftb[._ -]?quests|ClientQuestFile', re.I)


def audit(path):
    records = []
    current = None
    for number, line in enumerate(ANSI.sub('', path.read_bytes().decode(errors='replace')).split('\n'), 1):
        if HEADER.match(line):
            current = {'行': number, '内容': [line]}
            records.append(current)
        elif current is not None:
            current['内容'].append(line)
    failures = []
    for record in records:
        lines = record['内容']
        if re.search(r'/(?:ERROR|FATAL)\]', lines[0]) and RELATED.search('\n'.join(lines)):
            text = '\n'.join(lines)
            kind = '旧书物品解码' if 'Tried to load invalid item' in text and 'ftbquests:book' in text else '运行时兼容错误'
            failures.append({'行': record['行'], '类别': kind, '摘要': lines[0]})
    return {'路径': str(path), '日志记录数': len(records), '相关错误数': len(failures), '错误': failures,
            '通过': bool(records) and not failures}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('logs', nargs='+', type=Path, help='真实运行日志路径')
    parser.add_argument('--output', type=Path, help='保存审计结果')
    args = parser.parse_args()
    results = [audit(path) for path in args.logs]
    report = {'来源': 'Codex；输入日志的多行堆栈审计，运行时间与范围以原始日志及卡片记录为准', '日志': results,
              '通过': all(result['通过'] for result in results)}
    text = json.dumps(report, ensure_ascii=False, indent=2) + '\n'
    if args.output:
        args.output.write_text(text)
    print(text, end='')
    return 0 if report['通过'] else 1


if __name__ == '__main__':
    raise SystemExit(main())
