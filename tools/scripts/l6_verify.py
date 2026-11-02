#!/usr/bin/env python3
"""Read-only L6 evidence checks; does not launch or modify the client."""
import hashlib
import json
from pathlib import Path
import random
import re
import sys
import zipfile

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/lang'


def read(path):
    return json.loads(path.read_text())


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def normalize(value):
    # Java Pattern's default \d matches ASCII digits, not all Unicode digits.
    return re.sub(r'%([0-9]+\$)?[0-9.]*[df]',
                  lambda m: '%' + (m.group(1) or '') + 's', value)


def supplement():
    manifest = read(OUT / 'l6-probe-manifest.json')
    path = OUT / 'l6-client-lang.json'
    report = read(path)
    assert report['language'] == 'zh_cn'
    assert len(report['checks']) == len(manifest['checks']) == 136
    assert [c['key'] for c in report['checks']] == [c['key'] for c in manifest['checks']]
    rows = []
    for result, planned in zip(report['checks'], manifest['checks']):
        raw = planned['expected']
        assert result['expected'] == raw
        assert result['passed'] == (result['actual'] == raw)
        assert all(result['sourcePackId'].values())
        normalized = normalize(raw)
        rows.append(dict(key=result['key'], rawExpected=raw, normalizedExpected=normalized,
                         actual=result['actual'], passed=result['actual'] == normalized))
    assert report['failed'] == [c['key'] for c in report['checks'] if not c['passed']]
    assert len(report['failed']) == 1
    assert normalize('普通中文') == '普通中文'
    assert normalize('%d %f %1$d %2$8.2f') == '%s %s %1$s %2$s'
    assert normalize('中文%d') != '中丈%s'
    assert normalize('%1$d') != '%2$s'
    assert normalize('%d') != '%f'
    failed = [r['key'] for r in rows if not r['passed']]
    output = dict(source=str(path.relative_to(ROOT)), source_sha256=digest(path),
                  raw_passed=135, total=len(rows), normalized_passed=len(rows)-len(failed),
                  normalized_failed=failed, checks=rows)
    destination = ROOT / 'tools/reports/ai/F3/f3-补充报告.json'
    destination.parent.mkdir(parents=True, exist_ok=True)
    destination.write_text(json.dumps(output, ensure_ascii=False, indent=2) + '\n')
    print(json.dumps({k: v for k, v in output.items() if k != 'checks'}, ensure_ascii=False, indent=2))
    assert not failed


if '--supplement' in sys.argv:
    supplement()
    sys.exit(0)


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
        raw = result.get('rawExpected', result.get('expected'))
        assert raw == planned['expected']
        if 'normalizedExpected' in result:
            assert result['normalizedExpected'] == normalize(raw)
            assert result['passed'] == (result['actual'] == normalize(raw))
        else:
            assert result['passed'] == (result['actual'] == raw)
        assert all(result['sourcePackId'].values()), result['key']
    assert report['failed'] == [c['key'] for c in report['checks'] if not c['passed']]
    summary.update(graphical_report='present', failed=report['failed'])
print(json.dumps(summary, ensure_ascii=False, indent=2))
