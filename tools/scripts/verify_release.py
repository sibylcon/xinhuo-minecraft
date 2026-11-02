#!/usr/bin/env python3
"""核对 packwiz 索引、两种玩家包、更新归档的内容与哈希；不启动服务器。"""
import hashlib,json,os,pathlib,tarfile,zipfile
try:
    import tomllib
except ImportError:
    from pip._vendor import tomli as tomllib
ROOT=pathlib.Path(__file__).resolve().parents[2]
def toml(p):return tomllib.loads(p.read_text())
def digest(b,kind='sha256'):return hashlib.new(kind,b).hexdigest()
pack=pathlib.Path(os.environ.get('LIANDONG_PACK') or ROOT/'pack');meta=toml(pack/'pack.toml');version=meta['version'];out=pathlib.Path(os.environ.get('LIANDONG_OUT') or ROOT/'dist')
index=toml(pack/'index.toml')
assert digest((pack/'index.toml').read_bytes())==meta['index']['hash']
for f in index['files']:
    assert digest((pack/f['file']).read_bytes(),index['hash-format'])==f['hash'],f['file']
mods=[toml(p) for p in (pack/'mods').glob('*.pw.toml')]
client={m['filename']:m for m in mods if m['side']!='server'}
server={m['filename']:m for m in mods if m['side']!='client'}
content={str(p.relative_to(pack)):p.read_bytes() for folder in ['config','defaultconfigs','kubejs','patchouli_books'] for p in (pack/folder).rglob('*') if p.is_file()}
for suffix in ['','-offline']:
    with zipfile.ZipFile(out/f'liandong-{version}{suffix}.mrpack') as z:
        assert z.testzip() is None
        ri=json.loads(z.read('modrinth.index.json'));assert ri['versionId']==version
        for name,b in content.items():assert z.read('overrides/'+name)==b,(suffix,name)
        if suffix:
            names={pathlib.PurePosixPath(n).name for n in z.namelist() if n.startswith('overrides/mods/') and n.endswith('.jar')}
            assert names==set(client)
            for name,m in client.items():assert digest(z.read('overrides/mods/'+name),m['download']['hash-format'])==m['download']['hash'],name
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
                m=client[name];kind=m['download']['hash-format'];assert f['hashes'][kind]==m['download']['hash'],name
            for name in embedded:
                m=client[name];assert digest(z.read('overrides/mods/'+name),m['download']['hash-format'])==m['download']['hash'],name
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
            names.add(fn);m=server[fn]
            assert digest(data,m['download']['hash-format'])==m['download']['hash'],name
    assert seen==set(release['files'])|{'release.json'}
    assert source_seen==set(content) and names==set(server)
for line in (out/'SHA256SUMS').read_text().splitlines():
    h,name=line.split(None,1);assert digest((out/name).read_bytes())==h,name
print(json.dumps({'version':version,'packwiz_entries':len(index['files']),'content_files':len(content),'client_mods':len(client),'server_mods':len(server),'result':'全部通过'},ensure_ascii=False,indent=2))
