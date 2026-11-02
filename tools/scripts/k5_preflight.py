#!/usr/bin/env python3
"""K5 发布前只读核对源、索引、缓存与相对 1.0.1 的模组增量；仅写结论证据。"""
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
    with zipfile.ZipFile(ROOT / 'dist/liandong-1.0.1-offline.mrpack') as z:
        old_client = {Path(n).name for n in z.namelist() if n.startswith('overrides/mods/') and n.endswith('.jar')}
    with tarfile.open(ROOT / 'dist/liandong-1.0.1-server.tar.gz') as t:
        old_server = {Path(m.name).name for m in t if m.name.startswith('mods/') and m.name.endswith('.jar')}
    added = {'GatewaysToEternity-1.21.1-5.1.0.jar'}
    for side, old, total in [('client', old_client, 118), ('server', old_server, 133)]:
        current = {m['filename'] for m in mods if m['side'] != ('server' if side == 'client' else 'client')}
        checks[side + '仅新增永恒之门且数量正确'] = len(current) == total and current - old == added and not old - current
        notes[side] = {'数量': len(current), '新增': sorted(current - old), '移除': sorted(old - current)}
    text = (ROOT / 'tools/scripts/build_release.py').read_text()
    checks['构建断言118和133'] = 'assert len(client)==118 and len(server)==133' in text
    ui = (pack / 'kubejs/server_scripts/22_guild_ui.js').read_text()
    checks['开门说明改为右键'] = '拿门珍珠对空地上的方块右键开启讨伐' in ui and '门珍珠扔地上' not in ui and '做成后扔在空地上' not in ui
    # 历史对级证据只核结果，不能据此宣称覆盖本次文字修订。
    for name in ['t9-1029-1304', 'k3-1029-1535', 't11-1029-1536']:
        r = json.loads((ROOT / f'tools/reports/scenario/{name}.json').read_text())
        values = [v for ph in r['phases'].values() for v in ph.get('checks', {}).values()]
        checks['历史证据有效 ' + name] = bool(values) and all(v is True for v in values) and all(not ph.get('error') for ph in r['phases'].values())
        notes[name] = {'通过': sum(v is True for v in values), 'TPS': r['overworld_tps'], '范围': '历史版本；不覆盖本次文字修订，当前版本由k5补测'}
    files = ['tools/scripts/build_release.py', 'tools/scripts/k5_preflight.py', 'tools/scenarios/k5.js',
             'pack/kubejs/server_scripts/22_guild_ui.js', 'tools/scenarios/k3.js',
             'pack/kubejs/config/liandong_menu.json', 'pack/pack.toml', 'pack/index.toml']
    report = {'时间': datetime.datetime.now().isoformat(), '工具作者': 'Codex', '证据等级': ['静'],
              '版本': meta['version'], '索引文件数': len(index['files']), 'checks': checks, '核对': notes,
              '文件sha256': {p: sha(ROOT / p) for p in files},
              '范围限制': ['本工具只核静态，场景结果另见k5报告', '不验证客户端、真人、长期、遥测、好玩', '不代表另一模型合并复核或发布独立验收'],
              '环境': '未起服、未打包、未改线上或玩家数据'}
    out = ROOT / 'tools/reports/k5/preflight.json'
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    failed = [k for k, v in checks.items() if not v]
    print(json.dumps({'通过': len(checks) - len(failed), '失败': failed, '证据': str(out.relative_to(ROOT))}, ensure_ascii=False))
    return bool(failed)


if __name__ == '__main__':
    raise SystemExit(main())
