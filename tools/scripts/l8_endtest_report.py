#!/usr/bin/env python3
"""L8 端级探针结果归类：把 396 项里与预期不一致的键分成三类，便于写残留清单。

用法：python3 tools/scripts/l8_endtest_report.py [客户端导出 json]
输出：tools/reports/lang/l8/client-endtest.json
分类规则（按优先级）：
  higher_pack_priority — 实际值来自社区汉化包（I18nUpdateMod 下载并置顶的资源包）或模组 jar 自带 zh_cn；
                         先查是否「同键在别的命名空间也有定义」而本包只写了一个命名空间（R1 已修 5 键，
                         清单见 l8/override-namespaces.json）；覆盖写全后该分类应为 0。
  placeholder_normalized — 实际值 = 本包译文，但 %d 被改写成 %s（社区模组的占位符兼容改写）。
  stale_expectation — 实际值 = 本包覆盖文件里的新译文，而探针期望取自被覆盖的旧静态文件（采样基线取错）。
  unresolved — 都不匹配，需人工看。
"""
import json, pathlib, zipfile

ROOT = pathlib.Path(__file__).resolve().parents[2]
L8 = ROOT / 'tools/reports/lang/l8'
export = json.loads(pathlib.Path(__import__('sys').argv[1] if len(__import__('sys').argv) > 1
                                  else ROOT / 'tools/client-test/kubejs/exported/l8-client-lang.json').read_text())

def flatten(obj):
    out = {}
    if isinstance(obj, dict):
        for k, v in obj.items():
            if isinstance(v, str):
                out[k] = v
            else:
                _walk(v, k, out)
    return out

def _walk(obj, key, out):
    if isinstance(obj, dict):
        for k, v in obj.items():
            if isinstance(v, str):
                out[k] = v
            else:
                _walk(v, k, out)

pack_files = {}
for p in sorted((ROOT / 'pack/kubejs/assets').rglob('zh_cn.json')):
    try:
        pack_files[str(p.relative_to(ROOT))] = flatten(json.loads(p.read_text()))
    except Exception:
        pass

cfpa = {}
for z in sorted((ROOT / 'tools/client-test/resourcepacks').glob('*.zip')):
    with zipfile.ZipFile(z) as zf:
        for n in zf.namelist():
            if n.endswith('lang/zh_cn.json'):
                try:
                    cfpa.setdefault(z.name, {}).update(flatten(json.loads(zf.read(n))))
                except Exception:
                    pass

chars = str.maketrans({'d': 's'})
rows = []
for c in export['checks']:
    if c['passed']:
        continue
    actual, expected, key = c['actual'], c['expected'], c['key']
    where = [f for f, m in pack_files.items() if m.get(key) == actual]
    cfpa_hit = any(m.get(key) == actual for m in cfpa.values())
    kind = 'unresolved'
    if cfpa_hit:
        kind = 'higher_pack_priority'
    elif expected.replace('%d', '%s') == actual:
        kind = 'placeholder_normalized'
    elif where:
        kind = 'stale_expectation'
    rows.append({'key': key, 'probeKind': c['kind'], 'expected': expected, 'actual': actual,
                 'class': kind, 'actualFrom': where[:3], 'communityPackHasIt': cfpa_hit})

summary = {}
for r in rows:
    summary[r['class']] = summary.get(r['class'], 0) + 1
report = {
    'scope': 'L8 末批端级探针归类；数据来自真实图形客户端（离线身份、临时单人世界）',
    'language': export.get('language'), 'player': export.get('player'), 'seed': export.get('seed'),
    'checks': len(export['checks']), 'failed': len(export['failed']),
    'exactMatch': len(export['checks']) - len(export['failed']),
    'classes': summary, 'rows': rows,
    'screenshots': sorted(p.name for p in L8.glob('l8-*.png')),
}
target = L8 / 'client-endtest.json'
if target.exists():
    try:
        old = json.loads(target.read_text(encoding='utf-8'))
        if isinstance(old.get('repair'), dict):
            report['repair'] = old['repair']  # 返修补测段（7 键）不是本脚本算的，重跑时保留
    except (ValueError, OSError):
        pass
target.write_text(json.dumps(report, ensure_ascii=False, indent=1) + '\n', encoding='utf-8')
print(json.dumps({'checks': report['checks'], 'failed': report['failed'], 'classes': summary},
                 ensure_ascii=False))
for r in rows:
    print(f"  {r['class']:22} {r['key'][:52]}")
