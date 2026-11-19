#!/usr/bin/env python3
"""构建完整玩家包与服务端更新包；每个 jar 必须匹配 packwiz 哈希。"""
import argparse, hashlib, json, os, pathlib, tarfile, zipfile
parser = argparse.ArgumentParser(description='构建完整玩家包与服务端更新包；不接收命令行参数。')
parser.parse_args()
from verify_release import verify_source
try:
    import tomllib
except ImportError:
    from pip._vendor import tomli as tomllib
ROOT = pathlib.Path(__file__).resolve().parents[2]
# 发布过滤：默认用 pack/ 源；LIANDONG_PACK 指向临时发布源时从那里构建（不改变平时行为）。
PACK = pathlib.Path(os.environ.get('LIANDONG_PACK') or ROOT/'pack')
def read(p):
    return tomllib.loads(p.read_text())
version, _, source_errors = verify_source(PACK)
if source_errors:
    raise SystemExit('\n'.join(source_errors))
pack = read(PACK/'pack.toml')
out = pathlib.Path(os.environ.get('LIANDONG_OUT') or ROOT/'dist'); out.mkdir(parents=True,exist_ok=True)
mods = []
jar_paths = list((ROOT/'tools/verify-data/jars').rglob('*.jar')) + list((ROOT/'test-server/mods').glob('*.jar'))
for p in sorted((PACK/'mods').glob('*.pw.toml')):
    m = read(p); fn = m['filename']; d = m['download']
    candidates = [p for p in jar_paths if p.name == fn]
    jar = next((f for f in candidates if hashlib.new(d['hash-format'],f.read_bytes()).hexdigest() == d['hash']), None)
    if jar is None:
        raise SystemExit('找不到校验通过的文件: '+fn)
    mods.append((m,jar))
# 本地最小兼容模组没有 .pw.toml，但 pack/ 同步与 pw modrinth export 都会带上；
# 这里把 pack/mods 下未登记的 jar 同时放进客户端完整包与服务端包，避免服务端漏模组。
listed = {m['filename'] for m, _ in mods}
for jar in sorted((PACK/'mods').glob('*.jar')):
    if jar.name not in listed:
        mods.append(({'filename': jar.name, 'side': 'both'}, jar))
client = [(m,j) for m,j in mods if m['side'] != 'server']
server = [(m,j) for m,j in mods if m['side'] != 'client']
# 152 个 packwiz 模组 + 1 个本地兼容模组（xinhuo-region）；增减须同步发布核对。
assert len(client)==131 and len(server)==145, (len(client), len(server))
installer = {n: ROOT/'tools/packwiz-installer'/n for n in ('packwiz-installer-bootstrap.jar','packwiz-installer.jar')}
content = {}
for folder in ('config','defaultconfigs','kubejs','patchouli_books'):
    for p in sorted((PACK/folder).rglob('*')):
        if p.is_file(): content[str(p.relative_to(PACK))] = p
index = {'formatVersion':1,'game':'minecraft','versionId':version,'name':pack['name']+'（本地完整包）','files':[],
         'dependencies':{'minecraft':pack['versions']['minecraft'],'neoforge':pack['versions']['neoforge']}}
with zipfile.ZipFile(out/f'liandong-{version}-offline.mrpack','w',zipfile.ZIP_DEFLATED) as z:
    z.writestr('modrinth.index.json',json.dumps(index,ensure_ascii=False,indent=2))
    for m,j in client:
        z.write(j,'overrides/mods/'+m['filename'])
    for name,p in content.items():
        z.write(p,'overrides/'+name)
    z.writestr('overrides/options.txt','lang:zh_cn\n')
    # 玩家最后一次手动装的包自带启动前同步器；之后只跟着 8080 的清单下载增量（O8）。
    for name,p in installer.items(): z.write(p,'overrides/'+name)
files = {f'mods/{m["filename"]}':j for m,j in server}
files.update(content)
manifest={'format':1,'version':version,'minecraft':pack['versions']['minecraft'],'neoforge':pack['versions']['neoforge'],
          'files':{name:hashlib.sha256(p.read_bytes()).hexdigest() for name,p in files.items()}}
manifest_path=out/'release.json'; manifest_path.write_text(json.dumps(manifest,ensure_ascii=False,indent=2)+'\n')
with tarfile.open(out/f'liandong-{version}-server.tar.gz','w:gz') as t:
    t.add(manifest_path,arcname='release.json')
    for name,p in files.items(): t.add(p,arcname=name)
checks={p.name:hashlib.sha256(p.read_bytes()).hexdigest() for p in out.iterdir() if p.suffix in ('.mrpack','.gz')}
(out/'SHA256SUMS').write_text(''.join(f'{h}  {n}\n' for n,h in sorted(checks.items())))
print(json.dumps({'version':version,'server':len(server),'client':len(client),'sha256':checks},indent=2))
