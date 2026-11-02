"""静态交叉核验经济清单与六系数据包，不代替完整服运行测试。"""
import json
from pathlib import Path
root=Path(__file__).resolve().parents[2]
cfg=json.loads((root/'pack/kubejs/config/liandong_economy.json').read_text())
assert cfg['daily_copper']==120 and cfg['daily_orders']==4
sell={v['item'] for v in cfg['orders'].values()};buy={v['item'] for v in cfg['goods'].values()}
assert not sell&buy
assert not any('lightmanscurrency:' in i or any(t in i for t in ['bucket','bottle','coin','drink']) for i in sell)
for v in cfg['orders'].values():assert 0<v['pay']<=30 and 0<v['count']<=64
for v in cfg['goods'].values():assert 240<=v['cost']<=600 and v['count']==1
p=root/'pack/kubejs/data/liandong/puffish_skills'
cats=json.loads((p/'config.json').read_text())['categories'];assert len(cats)==6
for c in cats:
 d=json.loads((p/'categories'/c/'definitions.json').read_text());s=json.loads((p/'categories'/c/'skills.json').read_text())
 assert set(d)==set(s)=={f'node_{n}' for n in range(1,7)}
 assert sum(v['cost'] for v in d.values())==12
 assert json.loads((p/'categories'/c/'category.json').read_text())['spent_points_limit']==12
 assert not (p/'categories'/c/'experience.json').exists()
print(json.dumps({'orders':len(sell),'sale_goods':len(buy),'categories':len(cats),'skills':36,'direct_buyback_overlap':False,'result':'全部通过'},ensure_ascii=False,indent=2))
