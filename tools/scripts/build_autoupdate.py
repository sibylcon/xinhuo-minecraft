#!/usr/bin/env python3
"""生成 packwiz-installer 用的托管副本：客户端模组改由本服 8080 托管，只收客户端 jar。

产物 dist/autoupdate/<版本>/：packwiz 包副本 + files/ 下按侧别筛选的客户端 jar；
同目录外的 dist/autoupdate/<版本>.sha256 是整份文件的校验清单（部署后逐文件核对）。
不修改 pack/ 源，也不改模组集。
"""
import hashlib, json, os, pathlib, re, shutil, subprocess, sys
from urllib.parse import quote
try:
    import tomllib
except ImportError:
    from pip._vendor import tomli as tomllib

ROOT = pathlib.Path(__file__).resolve().parents[2]
PACK = pathlib.Path(os.environ.get('LIANDONG_PACK') or ROOT / 'pack')
PACK_URL = os.environ.get('LIANDONG_PACK_URL', 'http://124.220.187.16:8080').rstrip('/')
COPY_DIRS = ('mods', 'config', 'defaultconfigs', 'kubejs', 'patchouli_books')
COPY_FILES = ('pack.toml', 'index.toml')


def read(p):
    return tomllib.loads(p.read_text())


def digest(path, kind):
    h = hashlib.new(kind)
    with path.open('rb') as f:
        for chunk in iter(lambda: f.read(1 << 20), b''):
            h.update(chunk)
    return h.hexdigest()


def jar_pool():
    """与 build_release.py 同一来源：本地校验缓存 + 测试服 mods。"""
    paths = list((ROOT / 'tools/verify-data/jars').rglob('*.jar'))
    paths += list((ROOT / 'test-server/mods').glob('*.jar'))
    pool = {}
    for p in paths:
        pool.setdefault(p.name, []).append(p)
    return pool


def main():
    pack = read(PACK / 'pack.toml')
    version = pack['version']
    out = pathlib.Path(os.environ.get('LIANDONG_OUT') or ROOT / 'dist') / 'autoupdate' / version
    if out.exists():
        shutil.rmtree(out)
    out.mkdir(parents=True)

    for name in COPY_FILES:
        shutil.copy2(PACK / name, out / name)
    for name in COPY_DIRS:
        src = PACK / name
        if src.is_dir():
            shutil.copytree(src, out / name, ignore=shutil.ignore_patterns('.DS_Store'))
    # 托管 jar 放在 files/，不是整合包内容；防止以后在副本里跑 refresh 时被收进 index。
    (out / '.packwizignore').write_text('files/\n')

    pool = jar_pool()
    hosted, skipped = [], 0
    for meta_path in sorted((out / 'mods').glob('*.pw.toml')):
        meta = read(meta_path)
        if meta.get('side') == 'server':
            skipped += 1
            continue
        fn = meta['filename']
        dl = meta['download']
        jars = [p for p in pool.get(fn, []) if digest(p, dl['hash-format']) == dl['hash']]
        if not jars:
            sys.exit('找不到校验通过的文件: ' + fn)
        # 文件名可能带空格/撇号（如 L_Ender's Cataclysm），URL 必须百分号编码。
        url = f'{PACK_URL}/files/{quote(fn, safe="")}'
        text = meta_path.read_text()
        # 130 个走 Modrinth CDN（有 url），9 个走 CurseForge 元数据（mode）；两种都改成直连本服。
        text, n = re.subn(r'^url = ".*"$', 'url = ' + json.dumps(url), text, count=1, flags=re.M)
        if n == 0:
            text, n = re.subn(r'^mode = "metadata:curseforge"$', 'url = ' + json.dumps(url),
                              text, count=1, flags=re.M)
        if n != 1:
            sys.exit('下载地址改写失败: ' + str(meta_path))
        meta_path.write_text(text)
        (out / 'files').mkdir(exist_ok=True)
        shutil.copy2(jars[0], out / 'files' / fn)
        hosted.append(fn)

    # 只动副本：重算 index 与 pack.toml 里的索引哈希。
    subprocess.run([str(ROOT / 'tools/packwiz/pw'), 'refresh'], cwd=out, check=True,
                   stdout=subprocess.DEVNULL)

    index = read(out / 'index.toml')
    entries = [f['file'] for f in index['files']]
    if any(name.startswith('files/') for name in entries):
        sys.exit('index 误收了 files/ 目录')
    missing = [name for name in entries if not (out / name).is_file()]
    if missing:
        sys.exit('index 引用了不存在的文件: ' + ', '.join(missing[:3]))

    files = sorted(p for p in out.rglob('*') if p.is_file())
    manifest = out.parent / f'{version}.sha256'
    lines = []
    for p in files:
        rel = p.relative_to(out).as_posix()
        lines.append(f'{digest(p, "sha256")}  {rel}')
    manifest.write_text('\n'.join(lines) + '\n')

    total = sum(p.stat().st_size for p in files)
    print(json.dumps({
        'version': version,
        'client_mods': len(hosted),
        'server_mods_skipped': skipped,
        'hosted_jars': len(list((out / 'files').glob('*.jar'))),
        'index_entries': len(entries),
        'files': len(files),
        'bytes': total,
        'url_base': PACK_URL,
        'manifest': str(manifest),
    }, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
