"""生成六系数据包；固定稳定 ID，已发布后不改 cost/ID。"""
import json
from pathlib import Path
root=Path('pack/kubejs/data/liandong/puffish_skills')
def write(p,d):
 p.parent.mkdir(parents=True,exist_ok=True);p.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
specs={
 'combat':('战斗','minecraft:iron_sword',[('坚韧','generic.max_health',1,'生命 +1'),('武艺','generic.attack_damage',.5,'攻击伤害 +0.5')]),
 'mining':('采矿','minecraft:iron_pickaxe',[('掘进','player.block_break_speed',.1,'挖掘速度 +10%'),('稳步','generic.safe_fall_distance',.5,'安全落差 +0.5 格')]),
 'farming':('农耕','minecraft:wheat',[('园艺','player.block_interaction_range',.25,'方块交互距离 +0.25 格'),('田园体魄','generic.max_health',.5,'生命 +0.5')]),
 'fishing':('垂钓','minecraft:fishing_rod',[('渔运','generic.luck',.5,'幸运 +0.5（原版钓鱼战利品生效）'),('潜水','generic.oxygen_bonus',1,'水下氧气加成 +1')]),
 'husbandry':('畜牧','minecraft:lead',[('亲近','player.entity_interaction_range',.25,'实体交互距离 +0.25 格'),('牧野步伐','generic.movement_speed',.015,'移动速度 +1.5%')]),
 'engineering':('工程','create:cogwheel',[('装配','player.block_interaction_range',.25,'方块交互距离 +0.25 格'),('巧工','player.mining_efficiency',.5,'正确工具挖掘效率 +0.5')])}
write(root/'config.json',{'version':3,'categories':list(specs)})
for cat,(title,icon,rewards) in specs.items():
 p=root/'categories'/cat
 ico={'type':'item','data':{'item':icon}}
 write(p/'category.json',{'title':title,'description':'起始2点；每日首份本系订单 +1实践点，上限8点；任务或研习补足。总投入上限12点。','icon':ico,'background':'minecraft:textures/block/stone.png','unlocked_by_default':True,'starting_points':2,'spent_points_limit':12,'exclusive_root':False})
 defs={};skills={}
 for i in range(6):
  name,attr,val,desc=rewards[i%2];id=f'node_{i+1}'
  defs[id]={'title':f'{name} {i//2+1}','icon':ico,'description':desc,'cost':[1,1,2,2,3,3][i],'rewards':[{'type':'puffish_skills:attribute','data':{'attribute':'minecraft:'+attr,'value':val,'operation':'multiply_base' if attr=='generic.movement_speed' else 'addition'}}]}
  skills[id]={'x':i*40,'y':0 if i%2==0 else 25,'definition':id,'root':i==0}
 write(p/'definitions.json',defs);write(p/'skills.json',skills)
 write(p/'connections.json',{'normal':{'unidirectional':[[f'node_{i}',f'node_{i+1}'] for i in range(1,6)]}})
print('六系36节点已生成')
