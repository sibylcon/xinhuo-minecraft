#!/usr/bin/env python3
# E13 起停用：旧版任务系统专用，仅供归档证据复查，不可对现行包执行。
"""L8隔离端测准备：只同步现行源，不从旧分发覆盖。"""
from pathlib import Path
import hashlib,json,random,shutil
R=Path(__file__).resolve().parents[2]; O=R/'tools/reports/lang/l8'; C=R/'tools/client-test'
def sha(p):return hashlib.sha256(p.read_bytes()).hexdigest()
def snapshot(root):return {str(p.relative_to(root)):sha(p) for p in sorted(root.rglob('*')) if p.is_file() and '.git' not in p.parts}
base={'pack':snapshot(R/'pack'),'dist':snapshot(R/'dist')};(O/'client-baseline.json').write_text(json.dumps(base,ensure_ascii=False,indent=2))
changes={}
for target in [C,R/'test-server']:
 rows={}
 for folder in ['kubejs','config/ftbquests','defaultconfigs']:
  for src in sorted((R/'pack'/folder).rglob('*')):
   if not src.is_file():continue
   rel=src.relative_to(R/'pack');dst=target/rel
   if dst.exists() and sha(dst)==sha(src):continue
   if dst.exists():
    backup=O/'sync-before'/target.name/rel;backup.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(dst,backup)
   dst.parent.mkdir(parents=True,exist_ok=True);shutil.copy2(src,dst);rows[str(rel)]=sha(dst)
 changes[str(target.relative_to(R))]=rows
rng=random.Random(20261027); checks=[];files=[]
for p in sorted((R/'pack/kubejs/assets').glob('*/lang/zh_cn.json')):
 data=json.loads(p.read_text());keys=sorted(data);chosen=rng.sample(keys,min(3,len(keys)));files.append(str(p.relative_to(R)))
 for k in chosen:checks.append(dict(key=k,expected=data[k],namespace=p.parts[-3],kind='静态抽样'))
over=json.loads((R/'pack/kubejs/assets/liandong/lang_override/zh_cn.json').read_text())
for ns,data in sorted(over.items()):
 for k in rng.sample(sorted(data),min(3,len(data))):checks.append(dict(key=k,expected=data[k],namespace=ns,kind='置顶覆盖抽样'))
meta=json.loads((R/'pack/kubejs/assets/liandong/lang/zh_cn.json').read_text())
for k in ['modmenu.nameTranslation.minecraft','fml.menu.mods.info.description.create','fml.menu.mods.info.description.jade']:
 checks.append(dict(key=k,expected=meta[k],namespace='liandong',kind='重点核实'))
old=json.loads((R/'tools/reports/lang/l6-probe-manifest.json').read_text())
checks.extend(x for x in old['checks'] if x['key'] in ['item.farmersdelight.pie_crust','dimension.ae2.spatial_storage','leaves_type.ulterlands.souldrained'])
manifest=dict(seed=20261027,files=files,samples=len(checks)-3,checks=checks)
(C/'kubejs/l8-probe-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2));(O/'probe-manifest.json').write_text(json.dumps(manifest,ensure_ascii=False,indent=2))
probe=(R/'tools/scripts/l6_client_lang.js').read_text().replace('l6','l8').replace('L6','L8').replace('temporary client probe; install only in tools/client-test.','临时客户端资源探针；仅安装于隔离客户端。')
(R/'tools/scripts/l8_client_lang.js').write_text(probe);(C/'kubejs/client_scripts/l8_client_lang.js').write_text(probe)
(O/'preparation.json').write_text(json.dumps(dict(changes=changes,checks=len(checks),files=len(files)),ensure_ascii=False,indent=2))
print(json.dumps(dict(changed={k:len(v) for k,v in changes.items()},checks=len(checks),files=len(files)),ensure_ascii=False))
