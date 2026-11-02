#!/usr/bin/env python3
"""G8a：仅同步典藏经验条目；清单顺序就是永久凭证序号，发布后只可尾部追加。"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
CONFIG = ROOT / 'pack/kubejs/config'


def build_awards(museum, level):
    categories = museum['categories']
    assert museum['version'] == 1 and museum['min_stage'] < len(level['stages'])
    assert len(categories) == 5 and len({c['id'] for c in categories}) == 5
    items = [item for c in categories for item in c['items']]
    assert len(items) == len(set(items)), '典藏物品不可重复'
    xp = max(1, 3800 // len(items))
    generated = {}
    for c in categories:
        assert 30 <= len(c['items']) <= 100 and c['direction'] in level['directions']
        for i, item in enumerate(c['items'], 1):
            ident = f"liandong:museum_{c['id']}_{i}"
            generated[ident] = dict(source='museum', direction=c['direction'], xp=xp, period='once')
    # 不删旧凭证、不覆盖其他系统碰巧占用的同名条目。
    for ident, award in level['awards'].items():
        if ident in generated:
            assert award['source'] == 'museum', f'经验凭证冲突：{ident}'
        elif award.get('source') == 'museum':
            raise ValueError(f'不能删除已登记凭证：{ident}')
    return {**level['awards'], **generated}


def main():
    museum = json.loads((CONFIG / 'liandong_museum.json').read_text())
    path = CONFIG / 'liandong_level.json'
    original = path.read_text()
    level = json.loads(original)
    level['awards'] = build_awards(museum, level)
    # 保留其他键的原有格式，尤其是手工整理的阶段名与方向。
    decoder = json.JSONDecoder()
    marker = '"awards": '
    start = original.index(marker) + len(marker)
    _, end = decoder.raw_decode(original[start:])
    awards = json.dumps(level['awards'], ensure_ascii=False, indent=2).replace('\n', '\n  ')
    path.write_text(original[:start] + awards + original[start + end:])
    rows = [a for a in level['awards'].values() if a['source'] == 'museum']
    print(f"典藏 {len(rows)} 项，总经验 {sum(a['xp'] for a in rows)}")


if __name__ == '__main__':
    main()
