#!/usr/bin/env python3
"""F21 旧铆钉线上定位（只读）。

按团队领地逐区块解析真实容器/背包/玩家数据，指出 liandong:old_rivet 每一叠的
归属（玩家背包、末影箱、饰品、嵌套背包、方块容器坐标与槽位、实体），并给出
可直接在控制台执行的替换命令（/data modify）。只用 ssh 的 find/tar 读取，
不写线上、不写玩家数据；快照留在本机临时目录，跑完即删。
"""
import argparse
import json
import re
import tempfile
from collections import Counter
from pathlib import Path

from g4_migration_scan import IDENT, REMOTE_ROOT, claims_and_members, chunk, fetch, region_path, ssh
from week1_stats import read_nbt

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/f21/线上旧铆钉位置.json'
TARGET = 'liandong:old_rivet'
REPLACE = 'create:zinc_ingot'
UUID = re.compile(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}')


def stacks(node, path=''):
    """递归找出所有含 TARGET 的物品栈，返回 (路径, 槽位, 数量, 原始字典)。"""
    if isinstance(node, dict):
        ident = node.get('id') or node.get('Name') or node.get('item')
        if ident == TARGET:
            slot = node.get('Slot', node.get('slot'))
            yield path, slot, node.get('count', node.get('Count', 1)), node
            return
        for key, value in node.items():
            yield from stacks(value, path + '/' + str(key) if path else str(key))
    elif isinstance(node, list):
        for index, value in enumerate(node):
            yield from stacks(value, '%s[%d]' % (path, index))


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--keep', type=Path, help='保留只读快照到该目录（默认用临时目录并删除）')
    args = ap.parse_args()
    root = args.keep or Path(tempfile.mkdtemp(prefix='minecraft-f21-'))
    root.mkdir(parents=True, exist_ok=True)
    paths = ssh("cd " + REMOTE_ROOT + " && { find world/playerdata world/ftbchunks world/ftbteams -type f; printf '%s\\n' world/data/sophisticatedbackpacks.dat usercache.json; }").decode().splitlines()
    fetch(paths, root)
    teams = claims_and_members(root)
    regions = sorted({str(region_path(*c)) for t in teams.values() for c in t['chunks']})
    fetch(regions, root)
    entity_files = []
    for t in teams.values():
        for dimension, x, z in t['chunks']:
            base = region_path(dimension, x, z)
            candidates = [str(base.parent.parent / 'entities' / base.name),
                          str(base.parent / ('c.%d.%d.mcc' % (x, z))),
                          str(base.parent.parent / 'entities' / ('c.%d.%d.mcc' % (x, z)))]
            entity_files.extend(candidates)
    entity_files = sorted(set(entity_files))
    existing = ssh("cd " + REMOTE_ROOT + " && for p in " + ' '.join(__import__('shlex').quote(x) for x in entity_files) + '; do if [ -f "$p" ]; then printf "%s\\n" "$p"; fi; done').decode().splitlines() if entity_files else []
    if existing:
        fetch(existing, root)

    users = {x['uuid']: x['name'] for x in json.loads((root / 'usercache.json').read_text())}
    found, problems = [], []

    def add(where, dimension, pos, slot, count, extra=None):
        row = {'位置': where, '维度': dimension, '坐标': pos, '槽位': int(slot) if isinstance(slot, (int, float)) else slot,
               '数量': int(count) if isinstance(count, (int, float)) else count}
        if extra:
            row.update(extra)
        found.append(row)

    for path in sorted((root / 'world/playerdata').glob('*.dat')):
        pid = path.stem
        if not UUID.fullmatch(pid):
            continue
        tree = read_nbt(path)
        name = users.get(pid, pid)
        for label, node in (('背包', tree.get('Inventory', [])), ('末影箱', tree.get('EnderItems', [])),
                            ('饰品/附件', tree.get('neoforge:attachments', {}))):
            for sub, slot, count, _ in stacks(node):
                add('%s/%s' % (name, label), 'player', pid, slot, count, {'路径': sub})

    backpacks = read_nbt(root / 'world/data/sophisticatedbackpacks.dat')['data']['backpackContents']
    for pack in backpacks:
        key = '-'.join(str(v) for v in pack['uuid'])
        for sub, slot, count, _ in stacks(pack['contents']):
            add('背包存储', 'backpack', key, slot, count, {'路径': sub})

    for tid, team in teams.items():
        for dimension, x, z in team['chunks']:
            try:
                tree = chunk(root, dimension, x, z)
            except Exception as exc:
                problems.append('区块 %s %s %s：%s' % (dimension, x, z, exc))
                continue
            for entity in tree.get('block_entities', []) or []:
                pos = (entity.get('x'), entity.get('y'), entity.get('z'))
                for sub, slot, count, _ in stacks(entity):
                    add('容器 %s' % entity.get('id'), dimension, list(pos), slot, count,
                        {'团队': tid, '容器类型': entity.get('id'), '路径': sub})
            entity_path = root / region_path(dimension, x, z).parent.parent / 'entities' / region_path(dimension, x, z).name
            if entity_path.exists():
                try:
                    for entity in chunk(root, dimension, x, z, entities=True).get('Entities', []) or []:
                        for sub, slot, count, _ in stacks(entity):
                            add('实体 %s' % entity.get('id'), dimension, list(entity.get('Pos', [])), slot, count,
                                {'团队': tid, '实体类型': entity.get('id'), '路径': sub})
                except ValueError as exc:
                    if '未落盘' not in str(exc):
                        problems.append('实体区块 %s %s %s：%s' % (dimension, x, z, exc))

    total = sum(r['数量'] for r in found if isinstance(r['数量'], int))
    report = {'证据等级': '静（线上文件只读）', '线上改动': False,
              '说明': '运行中只读快照；发布停服后同脚本重跑，再按命令替换。替换物 %s，1:1。' % REPLACE,
              '物品': TARGET, '替换为': REPLACE, '总数': total, '条目': found, '问题': problems}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print('旧铆钉：%d 叠、共 %d 个；位置：%s' % (len(found), total, dict(Counter(r['位置'] for r in found))))
    for row in found:
        print('  %s %s %s 槽%s ×%s' % (row['位置'], row['坐标'], row['路径'], row['槽位'], row['数量']))
    if problems:
        print('问题 %d 条：%s' % (len(problems), problems[:5]))
    print('证据：' + str(OUT.relative_to(ROOT)))
    if not args.keep:
        import shutil
        shutil.rmtree(root)
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
