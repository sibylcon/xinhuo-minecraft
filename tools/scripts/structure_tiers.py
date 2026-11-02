#!/usr/bin/env python3
"""核对结构分档、箱子注入与排重，并生成排除暮色的五档结构标签。"""
import csv
import json
import re
import sys
import zipfile
from collections import Counter
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
MODS = ROOT / 'test-server/mods'
VANILLA = ROOT / 'tools/client-test/versions/1.21.1/1.21.1.jar'
TABLE = ROOT / 'docs/改造/结构分档表.tsv'
OUT = ROOT / 'pack/kubejs/data/liandong/tags/worldgen/structure'
PATTERN = re.compile(r'data/([^/]+)/worldgen/structure/(.+)\.json\Z')
LOOT_PATTERN = re.compile(r'data/([^/]+)/loot_table/(.+)\.json\Z')
DATA = ROOT / 'pack/kubejs/data'
MODIFIERS = DATA / 'liandong/loot_modifiers'


def location(tier):
    return {'condition': 'minecraft:location_check',
            'predicate': {'structures': f'#liandong:tier_{tier}'}}


def outside_tiers(tiers):
    return {'condition': 'minecraft:inverted',
            'term': {'condition': 'minecraft:any_of',
                     'terms': [location(tier) for tier in tiers]}}


def is_chest(namespace, path):
    # 兼容嵌套 chests 路径；排除注入表及 RogueSpawner 方块掉落表。
    parts = path.split('/')
    return (namespace != 'twilightforest' and parts[0] != 'inject'
            and not (namespace == 'apotheosis' and path.startswith('chests/spawner_'))
            and 'chests' in parts[:-1])


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8'))


def main():
    jars = sorted(MODS.glob('*.jar'))
    if not jars or not VANILLA.is_file():
        raise ValueError('缺少模组 jar 或原版 jar，不能核对结构清单')
    discovered, chests = set(), set()
    for jar in [*jars, VANILLA]:
        with zipfile.ZipFile(jar) as archive:
            for name in archive.namelist():
                match = PATTERN.fullmatch(name)
                if match:
                    discovered.add(f'{match[1]}:{match[2]}')
                loot = LOOT_PATTERN.fullmatch(name)
                if loot and is_chest(loot[1], loot[2]):
                    chests.add(f'{loot[1]}:{loot[2]}')
    for path in DATA.glob('*/loot_table/**/*.json'):
        namespace, _, loot_path = path.relative_to(DATA).as_posix().split('/', 2)
        if is_chest(namespace, loot_path[:-5]):
            chests.add(f'{namespace}:{loot_path[:-5]}')
    with TABLE.open(encoding='utf-8', newline='') as f:
        reader = csv.DictReader(f, delimiter='\t')
        if reader.fieldnames != ['ID', '档', '理由']:
            raise ValueError('分档表表头应为 ID、档、理由')
        rows = list(reader)
    if any(set(row) != {'ID', '档', '理由'} or any(v is None for v in row.values()) for row in rows):
        raise ValueError('分档表存在缺列或多列')
    counts = Counter(row['ID'] for row in rows)
    duplicates = sorted(k for k, n in counts.items() if n != 1)
    missing = sorted(discovered - counts.keys())
    extra = sorted(counts.keys() - discovered)
    invalid = [row for row in rows if row['档'] not in '01234' or len(row['档']) != 1 or not row['理由'].strip() or (row['ID'].startswith('twilightforest:') and row['档'] != '2')]
    if duplicates or missing or extra or invalid:
        raise ValueError(f'重复={duplicates}；缺少={missing}；多余={extra}；无效={invalid}')
    # ID 条件只支持精确相等，不支持 chests/* 通配符：核对完整现存箱子表白名单。
    chest_condition = {'condition': 'minecraft:any_of', 'terms': [
        {'condition': 'neoforge:loot_table_id', 'loot_table_id': rid}
        for rid in sorted(chests)]}
    if not chests:
        raise ValueError('没有读到任何箱子表，停止生成')
    registered = read_json(DATA / 'neoforge/loot_modifiers/global_loot_modifiers.json')['entries']
    for tier in range(5):
        rid = f'liandong:tier_{tier}'
        expected = [chest_condition, location(tier)]
        if tier < 4:
            expected.append(outside_tiers(range(tier + 1, 5)))
        modifier = read_json(MODIFIERS / f'tier_{tier}.json')
        if modifier != {'type': 'neoforge:add_table', 'conditions': expected,
                        'table': f'liandong:tier/tier_{tier}'}:
            raise ValueError(f'{rid} 修改器与箱子白名单/最高档排重规则不一致')
        if registered.count(rid) != 1:
            raise ValueError(f'{rid} 全局注册须恰好一次')
        reward = read_json(DATA / f'liandong/loot_table/tier/tier_{tier}.json')
        if reward.get('type') != 'minecraft:chest' or not reward.get('pools'):
            raise ValueError(f'{rid} 缺少箱子奖励池')
    for legacy in ('layer_1_scrap', 'layer_1_pages'):
        path = MODIFIERS / f'{legacy}.json'
        if path.exists() and f'liandong:{legacy}' in registered:
            if outside_tiers(range(5)) not in read_json(path).get('conditions', []):
                raise ValueError(f'{legacy} 未避让五档结构，可能同箱双发')
    OUT.mkdir(parents=True, exist_ok=True)
    for tier in range(5):
        ids = sorted(row['ID'] for row in rows if row['档'] == str(tier) and not row['ID'].startswith('twilightforest:'))
        data = {'replace': False, 'values': [{'id': value, 'required': False} for value in ids]}
        (OUT / f'tier_{tier}.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        print(f'档 {tier}: {len(ids)} 个结构')
    print(f'已核对 {len(discovered)} 个结构与 {len(chests)} 个箱子表，暮色只列入台账；旧注入在五档结构外保留')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        print(f'结构分档失败：{exc}', file=sys.stderr)
        sys.exit(1)
