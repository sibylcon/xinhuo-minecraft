"""F2 唯一允许的语义差异：九个指定空奖励、三处已实测的默认组件。"""
# E13 起停用：旧版任务系统专用，仅供归档证据复查，不可对现行包执行。
import json
from pathlib import Path
from e11_compare_quests import compare
from verify_quests import read_snbt

BASE = Path(__file__).resolve().parents[2]
REPORT = BASE / 'tools/reports/stage5'
SOURCE = BASE / 'pack/config/ftbquests/quests'
NATIVE = REPORT / 'e11-native-first-stop'
EMPTY = {
 'adventurers': ['23EF9A7BE3EF2276'],
 'endgame': ['777F31EF268F7C4B','0A273CA74BC43899','2637C7229C30BEE8','7303EFABF0FEFD9B'],
 'gears': ['250AC8E5B79B76E8'],
 'ranch_harbor': ['056A6C0819AC7CB6','6143F32D029846AE','256CDEE9AB1DD801'],
}
COMPONENTS = {'adventurers': ['2B37484C4A60382E'], 'arcana': ['1C0C05C21B4455A8','66E3540F80CD3C7F']}

def audit(source):
 result = compare(source, NATIVE)
 allowed_missing, allowed_components = {}, {}
 for chapter, ids in EMPTY.items():
  name=f'chapters/{chapter}.snbt'
  for i,q in enumerate(read_snbt(source/name)['quests']):
   if q['id'] in ids:
    assert q['rewards'] == []
    allowed_missing[f'{name}.quests[{i}].rewards'] = q['id']
 for chapter, ids in COMPONENTS.items():
  name=f'chapters/{chapter}.snbt'
  for i,q in enumerate(read_snbt(source/name)['quests']):
   if q['id'] in ids:
    task=q['tasks'][0]
    assert 'match_components' not in task and 'components' not in task['item']
    allowed_components[f'{name}.quests[{i}].tasks[0].item.components'] = q['id']
 assert len(allowed_missing)==9 and len(allowed_components)==3
 assert len(result['errors'])==9
 for e in result['errors']:
  assert e['path'] in allowed_missing and e['kind']=='missing' and e['source']==[]
  e['quest_id']=allowed_missing[e['path']]
 additions=[]
 for c in result['changes']:
  if c['kind']=='native_added_key':
   assert c['path'] in allowed_components
   c['quest_id']=allowed_components[c['path']]; additions.append(c)
  else:
   assert c['kind'] in ('numeric_type_only','item_stack_expansion')
 assert len(additions)==3
 # 固定本次输出的完整组件值；任何不同组件/新增键都不自动放行。
 original=json.loads((REPORT/'e11-normalize.json').read_text())
 assert additions==original['changes']
 result['allowed_missing']=allowed_missing
 result['allowed_components']=allowed_components
 result['whitelist_ok']=True
 return result

if __name__=='__main__':
 result=audit(REPORT/'e11-source-original')
 (REPORT/'f2-format-whitelist.json').write_text(json.dumps(result,ensure_ascii=False,indent=2)+'\n')
 print('严格白名单通过：9个空奖励、3处组件；其余只允许等值数字类型/单物品栈展开。')
