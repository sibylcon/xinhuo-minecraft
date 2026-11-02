#!/usr/bin/env python3
"""K6 发布前只读核对源、索引、缓存与相对 1.0.2 的模组增量；仅写结论证据。"""
import datetime
import hashlib
import json
from pathlib import Path
import tarfile
import zipfile

try:
    import tomllib
except ImportError:
    from pip._vendor import tomli as tomllib

ROOT = Path(__file__).resolve().parents[2]
OLD = 'liandong-1.0.2'


def main():
    pack = ROOT / 'pack'
    read = lambda p: tomllib.loads(p.read_text())
    sha = lambda p: hashlib.sha256(p.read_bytes()).hexdigest()
    meta, index = read(pack / 'pack.toml'), read(pack / 'index.toml')
    checks, notes = {}, {}
    checks['索引哈希'] = sha(pack / 'index.toml') == meta['index']['hash']
    bad = [f['file'] for f in index['files'] if
           hashlib.new(index['hash-format'], (pack / f['file']).read_bytes()).hexdigest() != f['hash']]
    checks['全部索引文件哈希'] = not bad
    notes['索引不一致'] = bad
    mods = [read(p) for p in sorted((pack / 'mods').glob('*.pw.toml'))]
    jars = list((ROOT / 'tools/verify-data/jars').rglob('*.jar')) + list((ROOT / 'test-server/mods').glob('*.jar'))
    missing = []
    for m in mods:
        d = m['download']
        if not any(p.name == m['filename'] and hashlib.new(d['hash-format'], p.read_bytes()).hexdigest() == d['hash'] for p in jars):
            missing.append(m['filename'])
    checks['全部模组缓存匹配packwiz哈希'] = not missing
    notes['缺失或错误缓存'] = missing
    with zipfile.ZipFile(ROOT / f'dist/{OLD}-offline.mrpack') as z:
        old_client = {Path(n).name for n in z.namelist() if n.startswith('overrides/mods/') and n.endswith('.jar')}
    with tarfile.open(ROOT / f'dist/{OLD}-server.tar.gz') as t:
        old_server = {Path(m.name).name for m in t if m.name.startswith('mods/') and m.name.endswith('.jar')}
    # K6 只发数据，不增删模组：两侧集合必须与 1.0.2 完全相同。
    for side, old, total in [('client', old_client, 118), ('server', old_server, 133)]:
        current = {m['filename'] for m in mods if m['side'] != ('server' if side == 'client' else 'client')}
        checks[side + '模组集与1.0.2相同且数量正确'] = len(current) == total and current == old
        notes[side] = {'数量': len(current), '新增': sorted(current - old), '移除': sorted(old - current)}
    text = (ROOT / 'tools/scripts/build_release.py').read_text()
    checks['构建断言118和133'] = 'assert len(client)==118 and len(server)==133' in text
    intro = (pack / 'kubejs/server_scripts/40_station_intro.js').read_text()
    checks['包名为薪火'] = meta.get('name') == '薪火'
    checks['开场标题为薪火'] = '"text":"薪火"' in intro
    # 历史对级证据只核结果：四大卡已由 Claude 合并复核，K6 不重跑，只防源被改坏。
    for name in ['k5-1029-1602', 't14-1029-1808', 't15-1029-1754', 't16-1029-1745']:
        r = json.loads((ROOT / f'tools/reports/scenario/{name}.json').read_text())
        values = [v for ph in r['phases'].values() for v in ph.get('checks', {}).values()]
        checks['历史证据有效 ' + name] = bool(values) and all(v is True for v in values) and all(not ph.get('error') for ph in r['phases'].values()) and r['overworld_tps'] >= 19.5
        notes[name] = {'通过': sum(v is True for v in values), 'TPS': r['overworld_tps'], '范围': '历史版本；K6只做发布冒烟，不重跑全套'}
    files = ['tools/scripts/build_release.py', 'tools/scripts/k6_preflight.py',
             'pack/kubejs/server_scripts/27_level.js', 'pack/kubejs/server_scripts/20_economy.js',
             'pack/kubejs/server_scripts/40_station_intro.js',
             'pack/kubejs/config/liandong_level.json', 'pack/kubejs/data/liandong/gateways/deep.json',
             'pack/pack.toml', 'pack/index.toml']
    if (ROOT / 'tools/scenarios/k6.js').exists():
        files.append('tools/scenarios/k6.js')
    report = {'时间': datetime.datetime.now().isoformat(), '工具作者': 'DeepSeek', '证据等级': ['静'],
              '版本': meta['version'], '索引文件数': len(index['files']), 'checks': checks, '核对': notes,
              '文件sha256': {p: sha(ROOT / p) for p in files},
              '范围限制': ['本工具只核静态，场景结果另见k6报告', '不验证客户端、真人、长期、遥测、好玩', '不代表另一模型发布独立验收'],
              '环境': '未起服、未打包、未改线上或玩家数据'}
    out = ROOT / 'tools/reports/k6/preflight.json'
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    failed = [k for k, v in checks.items() if not v]
    print(json.dumps({'通过': len(checks) - len(failed), '失败': failed, '证据': str(out.relative_to(ROOT))}, ensure_ascii=False))
    return bool(failed)


if __name__ == '__main__':
    raise SystemExit(main())
