#!/usr/bin/env python3
"""核资料切片是否恰好分配旧导出的物品/方块/实体，不验证机制事实。

用法：python3 tools/scripts/knowledge_slices.py docs/资料库/切片/<清单标识>.json
"""
import collections
import json
from pathlib import Path
import sys

ROOT = Path(__file__).resolve().parents[2]
KINDS = ('物品', '方块', '实体类型')


def check(path):
    plan = json.loads(path.read_text())
    ns = plan['命名空间']
    catalog = json.loads((ROOT / 'tools/reports/knowledge/catalog.json').read_text())
    row = catalog['命名空间'].get(ns)
    expected = {k: [] for k in KINDS}
    if row:
        expected = json.loads((ROOT / row['索引路径']).read_text())['已导出']
    elif not plan.get('无同名空间说明'):
        raise ValueError('索引没有同名空间，必须记录证据与机制待查，不能当没有内容')
    actual = collections.defaultdict(list)
    names = set()
    for part in plan['切片']:
        if part['名称'] in names:
            raise ValueError('切片名重复：' + part['名称'])
        names.add(part['名称'])
        if part['类别'] not in KINDS or part['状态'] != '待查':
            raise ValueError('这里只分配待查切片，不能标机制已核')
        members = part['成员']
        if not members or any(not isinstance(v, str) or not v.startswith(ns + ':') or '*' in v for v in members):
            raise ValueError('成员必须是该命名空间的显式非空ID集合')
        # 对象分组是覆盖索引，不代表一次窗口的阅读量；不按80/250强制切窗。
        actual[part['类别']].extend(members)
    for kind in KINDS:
        if len(actual[kind]) != len(set(actual[kind])) or set(actual[kind]) != set(expected[kind]):
            raise ValueError('导出对象遗漏、多出或重复：' + kind)
    if not isinstance(plan['其他候选与代码内容'], list):
        raise ValueError('须单列其他候选与代码内容的后续入口')
    print('切片分配通过：' + ns + '；' + '、'.join(str(len(actual[k])) + k for k in KINDS))
    print('仅核旧导出对象分配，机制、其他候选完整性与好玩均未验证。')


if __name__ == '__main__':
    if len(sys.argv) != 2:
        sys.exit('用法：python3 tools/scripts/knowledge_slices.py <切片JSON路径>')
    try:
        check(Path(sys.argv[1]))
    except (OSError, ValueError, KeyError, TypeError) as error:
        sys.exit('切片校验失败：' + str(error))
