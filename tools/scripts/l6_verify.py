#!/usr/bin/env python3
"""Read-only L6 evidence checks; does not launch or modify the client."""
import hashlib
import json
from pathlib import Path
import random
import zipfile

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/lang'


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


manifest = read(OUT / 'l6-probe-manifest.json')
rng = random.Random(20261027)
expected = []
files = sorted((ROOT / 'pack/kubejs/assets').glob('*/lang/zh_cn.json'))
for path in files:
    values = read(path)
    for key in rng.sample(sorted(values), min(3, len(values))):
        expected.append((str(path.relative_to(ROOT)), key, values[key]))
actual = [(c['file'], c['key'], c['expected']) for c in manifest['checks']
          if c['kind'] == 'sample']
assert actual == expected, 'Sampling sequence or values differ'
assert manifest['files'] == len(files)
assert manifest['samples'] == len(expected)
baseline = read(OUT / 'l6-source-baseline.json')
current = {str(p.relative_to(ROOT)): digest(p)
           for folder in ('pack', 'dist')
           for p in sorted((ROOT / folder).rglob('*'))
           if p.is_file() and '.git' not in p.parts}
assert baseline == current, 'pack or dist changed since L6 preparation'
prep = read(OUT / 'l6-preparation.json')
assert digest(ROOT / prep['archive']) == prep['sha256']
community = read(OUT / 'l6-community-runtime.json')
for original in community['input_archives']:
    assert digest(Path(original['file'])) == original['sha256']
converted = ROOT / 'tools/client-test/resourcepacks/Minecraft-Mod-Language-Modpack-Converted-1.21.1.zip'
assert digest(converted) == community['converted_sha256']
with zipfile.ZipFile(converted) as archive:
    entries = {name: hashlib.sha256(archive.read(name)).hexdigest()
               for name in sorted(archive.namelist()) if not name.endswith('/')}
    assert entries == community['entries']
with zipfile.ZipFile(ROOT / prep['archive']) as archive:
    for path in files:
        name = 'overrides/' + str(path.relative_to(ROOT / 'pack'))
        assert archive.read(name) == path.read_bytes(), name
for guard in (c for c in manifest['checks'] if c['kind'] == 'guard'):
    for origin in guard['origins']:
        directory = 'resourcepacks' if origin['archive'].endswith('.zip') else 'mods'
        with zipfile.ZipFile(ROOT / 'tools/client-test' / directory / origin['archive']) as archive:
            value = json.loads(archive.read(origin['entry']))[guard['key']]
            assert value == guard['expected'] == origin['value']
report_path = OUT / 'l6-client-lang.json'
summary = dict(files=len(files), samples=len(expected), guards=3,
               source_unchanged=True, sampling_verified=True,
               graphical_report='pending')
if report_path.exists():
    report = read(report_path)
    assert [c['key'] for c in report['checks']] == [c['key'] for c in manifest['checks']]
    assert report['language'] == 'zh_cn'
    for result, planned in zip(report['checks'], manifest['checks']):
        assert result['expected'] == planned['expected']
        assert result['passed'] == (result['actual'] == planned['expected'])
        assert all(result['sourcePackId'].values()), result['key']
    assert report['failed'] == [c['key'] for c in report['checks'] if not c['passed']]
    summary.update(graphical_report='present', failed=report['failed'])
print(json.dumps(summary, ensure_ascii=False, indent=2))
