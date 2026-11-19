#!/usr/bin/env python3
"""核对 packwiz 源与归档。源预检只读，可在构建前汇总全部阻断。"""
import argparse
import hashlib
import json
import os
import pathlib
import subprocess
import tarfile
import zipfile

try:
    import tomllib
except ImportError:
    from pip._vendor import tomli as tomllib

ROOT = pathlib.Path(__file__).resolve().parents[2]
CONTENT_DIRS = ('config', 'defaultconfigs', 'kubejs', 'patchouli_books')
CHECKOUT_SCOPE = ('pack', 'tools/scripts', 'tools/scenarios', 'tools/balance')


def toml(path):
    return tomllib.loads(path.read_text())


def digest(data, kind='sha256'):
    return hashlib.new(kind, data).hexdigest()


def file_sha256(path):
    hasher = hashlib.sha256()
    with path.open('rb') as source:
        for chunk in iter(lambda: source.read(1024 * 1024), b''):
            hasher.update(chunk)
    return hasher.hexdigest()


def verify_source(pack):
    meta = toml(pack / 'pack.toml')
    index_path = pack / meta['index']['file']
    index = toml(index_path)
    errors = []
    if digest(index_path.read_bytes(), meta['index'].get('hash-format', 'sha256')) != meta['index']['hash']:
        errors.append('pack.toml 记录的索引哈希过期')
    listed = set()
    for entry in index['files']:
        name = entry['file']
        path = pack / name
        if name in listed:
            errors.append('索引重复：' + name)
            continue
        listed.add(name)
        if not path.is_file():
            errors.append('索引文件缺失：' + name)
        elif digest(path.read_bytes(), entry.get('hash-format', index['hash-format'])) != entry['hash']:
            errors.append('索引哈希过期：' + name)
    required = {path.relative_to(pack).as_posix() for directory in CONTENT_DIRS
                for path in (pack / directory).rglob('*') if path.is_file()}
    required.update(path.relative_to(pack).as_posix() for pattern in ('*.pw.toml', '*.jar')
                    for path in (pack / 'mods').glob(pattern))
    errors.extend('打包输入未索引：' + name for name in sorted(required - listed))
    return meta['version'], len(listed), errors


def checkout_errors(pack):
    if pack.resolve() != ROOT / 'pack':
        return ['--require-checkout 只核主目录 pack/ 的 HEAD 可复现性']
    state = subprocess.check_output(
        ['git', 'status', '--porcelain=v1', '-z', '--no-renames', '--untracked-files=all', '--', *CHECKOUT_SCOPE],
        cwd=ROOT, text=True,
    )
    return ['与 HEAD 不一致：' + row for row in state.split('\0') if row]


def verify_checksums(version, out):
    table = out / 'SHA256SUMS'
    if table.is_symlink():
        return ['SHA256SUMS 不得为符号链接']
    try:
        text = table.read_text(encoding='utf-8')
    except FileNotFoundError:
        return ['SHA256SUMS 缺失']
    except (OSError, UnicodeError) as exc:
        return ['SHA256SUMS 无法读取：' + str(exc)]
    if not text.strip():
        return ['SHA256SUMS 为空']

    rows = {}
    errors = []
    for number, line in enumerate(text.splitlines(), 1):
        fields = line.split(None, 1)
        if len(fields) != 2:
            errors.append(f'SHA256SUMS 第{number}行格式错误')
            continue
        checksum, name = fields
        if len(checksum) != 64 or any(char not in '0123456789abcdef' for char in checksum):
            errors.append(f'SHA256SUMS 第{number}行摘要格式错误')
            continue
        if (not name or name in ('.', '..') or name != name.strip()
                or pathlib.PurePosixPath(name).name != name
                or pathlib.PureWindowsPath(name).name != name
                or any(ord(char) < 32 for char in name)
                or not (name.endswith('.mrpack') or name.endswith('.gz'))):
            errors.append(f'SHA256SUMS 第{number}行文件名不合法：{name or "<空>"}')
            continue
        if name in rows:
            errors.append('SHA256SUMS 重复：' + name)
            continue
        rows[name] = checksum

    if errors:
        return errors

    expected = {
        f'liandong-{version}.mrpack',
        f'liandong-{version}-offline.mrpack',
        f'liandong-{version}-server.tar.gz',
    }
    errors.extend('SHA256SUMS 缺少当前归档：' + name
                  for name in sorted(expected - rows.keys()))
    if errors:
        return errors

    paths = {name: out / name for name in rows}
    for name, path in paths.items():
        if path.is_symlink() or not path.is_file():
            errors.append('SHA256SUMS 文件缺失或非本地普通文件：' + name)
    if errors:
        return errors

    for name, path in paths.items():
        try:
            actual = file_sha256(path)
        except OSError as exc:
            errors.append(f'SHA256SUMS 文件读取失败：{name}：{exc}')
            continue
        if actual != rows[name]:
            errors.append('SHA256SUMS 摘要不匹配：' + name)
    return errors


def verify_archives(pack, version, out):
    mods=[toml(p) for p in (pack/'mods').glob('*.pw.toml')]
    client={m['filename']:m for m in mods if m['side']!='server'}
    server={m['filename']:m for m in mods if m['side']!='client'}
    # 本地最小兼容模组没有 .pw.toml：packwiz 索引与客户端导出会带上，构建脚本同时放进两端。
    local={p.name:p for p in (pack/'mods').glob('*.jar') if p.name not in client and p.name not in server}
    for name in local:
        meta={'filename':name,'side':'both'}
        client[name]=meta;server[name]=meta
    content={str(p.relative_to(pack)):p.read_bytes() for folder in CONTENT_DIRS for p in (pack/folder).rglob('*') if p.is_file()}
    for suffix in ['','-offline']:
        with zipfile.ZipFile(out/f'liandong-{version}{suffix}.mrpack') as z:
            assert z.testzip() is None
            ri=json.loads(z.read('modrinth.index.json'));assert ri['versionId']==version
            for name,b in content.items():assert z.read('overrides/'+name)==b,(suffix,name)
            if suffix:
                names={pathlib.PurePosixPath(n).name for n in z.namelist() if n.startswith('overrides/mods/') and n.endswith('.jar')}
                assert names==set(client)
                for name,m in client.items():
                    data=z.read('overrides/mods/'+name)
                    if name in local: assert data==local[name].read_bytes(),name
                    else: assert digest(data,m['download']['hash-format'])==m['download']['hash'],name
                # O8：1.0.5 起完整包必须自带两个启动前同步器；1.0.4 及更早的已发产物不带。
                for name in ('packwiz-installer-bootstrap.jar','packwiz-installer.jar'):
                    if 'overrides/'+name in z.namelist():
                        assert z.read('overrides/'+name)==(ROOT/'tools/packwiz-installer'/name).read_bytes(),name
                    else:
                        assert tuple(int(x) for x in version.split('.')) < (1,0,5),'完整包缺启动前同步器: '+name
            else:
                network={pathlib.PurePosixPath(f['path']).name:f for f in ri['files'] if f.get('env',{}).get('client')!='unsupported'}
                embedded={pathlib.PurePosixPath(n).name for n in z.namelist() if n.startswith('overrides/mods/') and n.endswith('.jar')}
                assert set(network)|embedded==set(client)
                for name,f in network.items():
                    assert name not in local,name
                    m=client[name];kind=m['download']['hash-format'];assert f['hashes'][kind]==m['download']['hash'],name
                for name in embedded:
                    data=z.read('overrides/mods/'+name)
                    if name in local: assert data==local[name].read_bytes(),name
                    else:
                        m=client[name];assert digest(data,m['download']['hash-format'])==m['download']['hash'],name
    with tarfile.open(out/f'liandong-{version}-server.tar.gz','r|gz') as t:
        # 顺序读取 gzip，避免逐名查找时反复解压整个归档；检查范围保持不变。
        first=t.next();assert first is not None and first.name=='release.json' and first.isfile()
        release=json.load(t.extractfile(first));assert release['version']==version
        seen={'release.json'};names=set();source_seen=set()
        for member in t:
            name=member.name
            if name=='release.json' and member is first:continue
            assert name not in seen and member.isfile(),name
            seen.add(name);assert name in release['files'],name
            data=t.extractfile(member).read()
            assert digest(data)==release['files'][name],name
            if name in content:
                assert data==content[name],name
                source_seen.add(name)
            if name.startswith('mods/'):
                fn=pathlib.PurePosixPath(name).name;assert fn in server,name
                names.add(fn)
                if fn in local: assert data==local[fn].read_bytes(),name
                else:
                    m=server[fn];assert digest(data,m['download']['hash-format'])==m['download']['hash'],name
        assert seen==set(release['files'])|{'release.json'}
        assert source_seen==set(content) and names==set(server)
    return {'content_files': len(content), 'client_mods': len(client), 'server_mods': len(server)}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--source-only', action='store_true', help='只读检查源和索引，不读 dist')
    ap.add_argument('--require-checkout', action='store_true', help='另核构建与测试源码和 HEAD 一致')
    args = ap.parse_args()
    pack = pathlib.Path(os.environ.get('LIANDONG_PACK') or ROOT / 'pack')
    out = pathlib.Path(os.environ.get('LIANDONG_OUT') or ROOT / 'dist')
    version, entries, errors = verify_source(pack)
    if args.require_checkout:
        errors.extend(checkout_errors(pack))
    report = {'version': version, 'packwiz_entries': entries, 'errors': errors}
    if not errors and not args.source_only:
        errors.extend(verify_checksums(version, out))
        if not errors:
            report.update(verify_archives(pack, version, out))
    report['result'] = '阻断' if errors else '全部通过'
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return bool(errors)


if __name__ == '__main__':
    raise SystemExit(main())
