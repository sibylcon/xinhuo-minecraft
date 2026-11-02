#!/usr/bin/env python3
"""生成经当前jar注册与资源核对的季节标签；不触碰世界/技能/经济数据。"""
import json,pathlib
root=pathlib.Path(__file__).resolve().parents[2]; pack=root/'pack'
rows=[]
def crop(name,ns,blocks,items,seasons):
 rows.append(dict(name=name,blocks=[ns+':'+x for x in blocks.split()],items=[ns+':'+x for x in items.split()],seasons=seasons.split()))
crop('玉米','culturaldelights','corn','corn_kernels','summer autumn')
crop('黄瓜','culturaldelights','cucumbers','cucumber_seeds','spring summer')
crop('茄子与白茄子','culturaldelights','eggplants','eggplant_seeds','summer autumn')
crop('牛油果树','culturaldelights','avocado_sapling avocado_leaves fruiting_avocado_leaves','avocado_sapling avocado_pit','spring summer autumn')
for color in ['red','white']:
 crop('普通'+('红' if color=='red' else '白')+'葡萄','vinery',color+'_grape_bush',color+'_grape_seeds','summer autumn')
 for biome,season in [('taiga','spring autumn winter'),('savanna','spring summer autumn'),('jungle','spring summer autumn')]:
  crop(biome+('红' if color=='red' else '白')+'葡萄','vinery',biome+'_grape_bush_'+color,biome+'_grape_seeds_'+color,season)
crop('茶树','herbalbrews','tea_plant','tea_blossom','spring summer autumn')
crop('咖啡','herbalbrews','coffee_plant','coffee_beans','summer autumn')
crop('路易波士','herbalbrews','rooibos_plant','rooibos_leaf','spring summer autumn')
crop('马黛茶','herbalbrews','yerba_mate_plant','yerba_mate_leaf','spring summer autumn')
crop('魔源浆果与魔艺花','ars_nouveau','sourceberry_bush magebloom_crop','sourceberry_bush magebloom_crop','year_round')
crop('地下花园作物','undergarden','blisterberry_bush gloomgourd_stem gloomgourd_stem_attached','blisterberry gloomgourd_seeds','year_round')
for berry in ['dusk','sting','rasp','blue','blight','malo','black','sky']:
 crop('暮色'+berry+'浆果','twilightforest',berry+'berry_bush',berry+'berry_bush '+berry+'berry','year_round')
for kind in ['block','item']:
 for season in ['spring','summer','autumn','winter','year_round']:
  vals=sorted({v for r in rows if season in r['seasons'] for v in r['blocks' if kind=='block' else 'items']})
  p=pack/f'kubejs/data/sereneseasons/tags/{kind}/{season}_crops.json';p.parent.mkdir(parents=True,exist_ok=True)
  p.write_text(json.dumps({'replace':False,'values':vals},ensure_ascii=False,indent=2)+'\n')
(pack/'kubejs/config/liandong_seasons.json').write_text(json.dumps({"crops":rows},ensure_ascii=False,indent=2)+'\n')
# 读取真实首次生成配置，保留当前字段及格式。
src=root/'test-server/config/sereneseasons';dst=pack/'config/sereneseasons';dst.mkdir(exist_ok=True)
(dst/'fertility.toml').write_text((src/'fertility.toml').read_text())
(dst/'seasons.toml').write_text((src/'seasons.toml').read_text().replace('progress_season_while_offline = true','progress_season_while_offline = false'))
cfg=json.loads((root/'test-server/config/solonion.json').read_text())
cfg.update(trackCount=64,resetOnDeath=False,limitProgressionToSurvival=True,minFoodsToActivate=0,trackedFoodDiversityDecay=False,disableDiversityCalculations=True,disabledDefaultDiversity=1,foodDiversity=[],detriments=[])
cfg['benefits']=[{'threshold':t,'benefit':'{key:"minecraft:generic.max_health",op:0,type:"att",val:2.0d}'} for t in [4,8,12]]
(pack/'config/solonion.json').write_text(json.dumps(cfg,ensure_ascii=False,indent=2)+'\n')
print(len(rows),'组作物')

vinery=(root/'test-server/config/vinery-common.toml').read_text()
vinery=vinery.replace('maxLevel = 5','maxLevel = 1').replace('maxDuration = 15000','maxDuration = 6000')
(pack/'config/vinery-common.toml').write_text(vinery)
