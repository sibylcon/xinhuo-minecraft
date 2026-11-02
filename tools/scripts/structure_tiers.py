#!/usr/bin/env python3
"""核对已安装模组及原版结构清单，并生成排除暮色的五档结构标签。"""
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


def main():
    jars = sorted(MODS.glob('*.jar'))
    if not jars or not VANILLA.is_file():
        raise ValueError('缺少模组 jar 或原版 jar，不能核对结构清单')
    discovered = set()
    for jar in [*jars, VANILLA]:
        with zipfile.ZipFile(jar) as archive:
            for name in archive.namelist():
                match = PATTERN.fullmatch(name)
                if match:
                    discovered.add(f'{match[1]}:{match[2]}')
    with TABLE.open(encoding='utf-8', newline='') as f:
        reader = csv.DictReader(f, delimiter='\t')
        if reader.fieldnames != ['ID', '档', '理由']:
            raise ValueError('分档表表头应为 ID、档、理由')
        rows = list(reader)
    counts = Counter(row['ID'] for row in rows)
    duplicates = sorted(k for k, n in counts.items() if n != 1)
    missing = sorted(discovered - counts.keys())
    extra = sorted(counts.keys() - discovered)
    invalid = [row for row in rows if row['档'] not in '01234' or len(row['档']) != 1 or not row['理由'].strip() or (row['ID'].startswith('twilightforest:') and row['档'] != '2')]
    if duplicates or missing or extra or invalid:
        raise ValueError(f'重复={duplicates}；缺少={missing}；多余={extra}；无效={invalid}')
    OUT.mkdir(parents=True, exist_ok=True)
    for tier in range(5):
        ids = sorted(row['ID'] for row in rows if row['档'] == str(tier) and not row['ID'].startswith('twilightforest:'))
        data = {'replace': False, 'values': [{'id': value, 'required': False} for value in ids]}
        (OUT / f'tier_{tier}.json').write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf-8')
        print(f'档 {tier}: {len(ids)} 个结构')
    print(f'已核对 {len(discovered)} 个结构，暮色结构只列入台账')


if __name__ == '__main__':
    try:
        main()
    except (OSError, ValueError, zipfile.BadZipFile) as exc:
        print(f'结构分档失败：{exc}', file=sys.stderr)
        sys.exit(1)
