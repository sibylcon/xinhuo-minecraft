#!/usr/bin/env python3
"""仅准备隔离验收客户端的官方运行库/资源，不改pack和分发。"""
import json,pathlib,urllib.request,hashlib,concurrent.futures,re,os,uuid,sys
ROOT=pathlib.Path(__file__).resolve().parents[2]; R=ROOT/'tools/client-test'
a=json.loads((R/'versions/1.21.1/1.21.1.json').read_text());b=json.loads((R/'versions/neoforge-21.1.264/neoforge-21.1.264.json').read_text())
def fetch(job):
 p,url,h=job;p.parent.mkdir(parents=True,exist_ok=True)
 if p.exists() and hashlib.sha1(p.read_bytes()).hexdigest()==h:return
 for attempt in range(3):
  try:
   data=urllib.request.urlopen(url,timeout=45).read()
   assert hashlib.sha1(data).hexdigest()==h,(p,'hash mismatch')
   p.write_bytes(data);return
  except Exception:
   if attempt==2:raise

def allowed(x):
 if not x.get('rules'):return True
 ok=False
 for rule in x['rules']:
  if 'features' in rule:continue
  o=rule.get('os',{})
  if o.get('name','osx')!='osx':continue
  if 'arch' in o and o['arch'] not in ('aarch64','arm64'):continue
  if 'version' in o and not re.search(o['version'],os.uname().release):continue
  ok=rule['action']=='allow'
 return ok
libs={}
# NeoForge coordinates replace vanilla versions of same group/artifact/classifier.
for x in a['libraries']+b['libraries']:
 if not allowed(x):continue
 parts=x['name'].split(':');key=tuple(parts[:2]+parts[3:]);libs[key]=x
jobs=[];cp=[]
for x in libs.values():
 d=x.get('downloads',{}).get('artifact')
 if not d:continue
 p=R/'libraries'/d['path'];cp.append(str(p));jobs.append((p,d['url'],d['sha1']))
idx=a['assetIndex'];ip=R/'assets/indexes'/f"{idx['id']}.json";fetch((ip,idx['url'],idx['sha1']))
for d in json.loads(ip.read_text())['objects'].values():
 h=d['hash'];jobs.append((R/'assets/objects'/h[:2]/h,'https://resources.download.minecraft.net/'+h[:2]+'/'+h,h))
print('official library+asset objects',len(jobs),flush=True)
with concurrent.futures.ThreadPoolExecutor(max_workers=16) as pool:
 for i,_ in enumerate(pool.map(fetch,jobs),1):
  if i%500==0:print('verified',i,flush=True)
cp.append(str(R/'versions/1.21.1/1.21.1.jar'))
# Isolated offline test identity; no real account or token.
name='LiandongCTest';u=uuid.UUID(bytes=hashlib.md5(('OfflinePlayer:'+name).encode()).digest(),version=3)
v={'natives_directory':str(R/'natives'),'launcher_name':'liandong-local-acceptance','launcher_version':'1','classpath':':'.join(cp),'version_name':b['id'],'library_directory':str(R/'libraries'),'classpath_separator':':','auth_player_name':name,'version_type':'release','game_directory':str(R),'assets_root':str(R/'assets'),'assets_index_name':idx['id'],'auth_uuid':u.hex,'auth_access_token':'0','clientid':'0','auth_xuid':'0','user_type':'legacy'}
def expand(ls):
 out=[]
 for x in ls:
  if isinstance(x,dict):
   if not allowed(x):continue
   vals=x['value'] if isinstance(x['value'],list) else [x['value']]
  else:vals=[x]
  for s in vals:
   for k,val in v.items():s=s.replace('${'+k+'}',val)
   if '${' in s:raise ValueError(s)
   out.append(s)
 return out
args=['-XstartOnFirstThread','-Xms1G','-Xmx6G']+expand(a['arguments']['jvm'])+expand(b['arguments']['jvm'])+[b['mainClass']]+expand(a['arguments']['game'])+expand(b['arguments']['game'])
args=[x.replace('-DignoreList=client-extra,', '-DignoreList=1.21.1.jar,client-extra,') for x in args]
(R/'natives').mkdir(exist_ok=True)
(R/'launch-args.json').write_text(json.dumps(args,indent=2)+'\n')
print('prepared; offline identity',name,str(u),flush=True)
if '--connect-local' in sys.argv:args+=['--quickPlayMultiplayer','127.0.0.1:25565']
if '--launch' in sys.argv:
 os.chdir(R);os.execv(str(ROOT/'tools/temurin-21/jdk-21.0.13+9/Contents/Home/bin/java'),['java']+args)
