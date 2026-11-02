#!/usr/bin/env python3
"""4C静态一致性：生成标签、配置与阶段4B接口保护；运行结果另存报告。"""
import json,pathlib,re
root=pathlib.Path(__file__).resolve().parents[2];pack=root/'pack';checks={}
rows=json.loads((pack/'kubejs/config/liandong_seasons.json').read_text())['crops']
for kind,key in [('block','blocks'),('item','items')]:
 for season in ['spring','summer','autumn','winter','year_round']:
  data=json.loads((pack/f'kubejs/data/sereneseasons/tags/{kind}/{season}_crops.json').read_text())
  checks[f'{kind}/{season}']=data=={'replace':False,'values':sorted({v for r in rows if season in r['seasons'] for v in r[key]})}
cfg=json.loads((pack/'config/solonion.json').read_text())
checks['diet_queue']=cfg['trackCount']==64 and not cfg['trackedFoodDiversityDecay'] and not cfg['resetOnDeath']
checks['diet_no_penalty']=cfg['detriments']==[] and cfg['minFoodsToActivate']==0
checks['diet_fixed']=cfg['disableDiversityCalculations'] and cfg['disabledDefaultDiversity']==1 and not cfg['foodDiversity']
checks['diet_health_only']=cfg['benefits']==[{'threshold':t,'benefit':'{key:"minecraft:generic.max_health",op:0,type:"att",val:2.0d}'} for t in [4,8,12]]
checks['pause_empty']='progress_season_while_offline = false' in (pack/'config/sereneseasons/seasons.toml').read_text()
checks['gentle_seasons']='out_of_season_crop_behavior = 0' in (pack/'config/sereneseasons/fertility.toml').read_text()
checks['no_test_scripts']=not any('test' in p.name.lower() for p in (pack/'kubejs/server_scripts').iterdir())
checks['no_quests']=not (pack/'config/ftbquests/quests').exists()
result={'checks':checks,'failed':[k for k,v in checks.items() if not v], 'crop_groups':len(rows),'blocks':len({v for r in rows for v in r['blocks']}),'items':len({v for r in rows for v in r['items']})}
print(json.dumps(result,ensure_ascii=False,indent=2));assert not result['failed']
