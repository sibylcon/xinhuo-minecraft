#!/usr/bin/env python3
"""统计已下载汉化资源覆盖；键覆盖不等于语言质量或界面验收。"""
import pathlib,json,zipfile,hashlib
R=pathlib.Path(__file__).resolve().parents[2];C=R/'tools/client-test';pack=next((C/'resourcepacks').glob('Minecraft-Mod-Language-Modpack-Converted-*.zip'))
with zipfile.ZipFile(pack) as z:extra={n:json.loads(z.read(n)) for n in z.namelist() if n.endswith('/lang/zh_cn.json')}
rows=[]
for j in sorted((C/'mods').glob('*.jar')):
 with zipfile.ZipFile(j) as z:
  en={};zh={};names=z.namelist()
  for n in names:
   if n.endswith('/lang/en_us.json'):
    try:en.update(json.loads(z.read(n)))
    except Exception:continue
   elif n.endswith('/lang/zh_cn.json'):
    try:zh.update(json.loads(z.read(n)))
    except Exception:continue
  langpaths={n.replace('en_us.json','zh_cn.json') for n in names if n.endswith('/lang/en_us.json')}
  external={k:v for n,d in extra.items() if n in langpaths for k,v in d.items()};merged=dict(external);merged.update(zh)
  missing=sorted(set(en)-set(merged));rows.append({'jar':j.name,'en':len(en),'bundled_zh':len(zh),'external_zh':len(external),'missing':missing,'coverage':round((len(en)-len(missing))/len(en),4) if en else None})
report={'scope':'static key coverage; not translation quality or rendered GUI','pack':pack.name,'sha256':hashlib.sha256(pack.read_bytes()).hexdigest(),'rows':rows,'english_keys':sum(x['en'] for x in rows),'missing_keys':sum(len(x['missing']) for x in rows)}
(R/'tools/reports/review/stage4c-language-coverage.json').write_text(json.dumps(report,ensure_ascii=False,indent=2)+'\n')
print({k:v for k,v in report.items() if k!='rows'});print('major missing',[(x['jar'],len(x['missing']),x['en']) for x in rows if len(x['missing'])>40])
