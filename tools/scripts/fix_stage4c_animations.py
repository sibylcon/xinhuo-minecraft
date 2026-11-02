#!/usr/bin/env python3
"""一次性生成明确坏关键帧的资源覆盖；不修改官方jar。"""
import pathlib,zipfile,json,hashlib
R=pathlib.Path(__file__).resolve().parents[2]; evidence=[]
def save(pattern,name,edits):
 j=next((R/'tools/client-test/mods').glob(pattern))
 with zipfile.ZipFile(j) as z:raw=z.read(name);d=json.loads(raw)
 changes=[]
 for path,value,reason in edits:
  o=d
  for k in path[:-1]:o=o[k]
  old=o[path[-1]];o[path[-1]]=value
  changes.append({'path':path,'old':old,'new':value,'reason':reason})
 out=R/'pack/kubejs'/name;out.parent.mkdir(parents=True,exist_ok=True);out.write_text(json.dumps(d,ensure_ascii=False,indent=2)+'\n')
 evidence.append({'jar':j.name,'resource':name,'original_sha256':hashlib.sha256(raw).hexdigest(),'override_sha256':hashlib.sha256(out.read_bytes()).hexdigest(),'changes':changes})
for n in ['babyskeleton','babyskeletondeamon','boneimp']:
 save('born_in_chaos*.jar',f'assets/born_in_chaos_v1/animations/{n}.animation.json',[( ['animations','idle','bones','tail','rotation','4.0','vector',1],0,'循环末帧回到0秒的0度；其余尾摆和时序保留')])
save('born_in_chaos*.jar','assets/born_in_chaos_v1/animations/scarletpersecutor.animation.json',[( ['animations','attack','bones',arm,'rotation','0.8333','vector',0],v,'末帧恢复本手臂0秒/0.5秒姿态，保留攻击时序') for arm,v in [('right_arm',-81),('left_arm',-85)]])
j=next((R/'tools/client-test/mods').glob('mowziesmobs*.jar'))
with zipfile.ZipFile(j) as z:d=json.loads(z.read('assets/mowziesmobs/animations/elokosa.animation.json'))
edits=[]
for bone in ['tuft1','tuft2','tuft3']:
 p=['animations','attack_single','bones',bone,'rotation','0.6','vector',0];o=d
 for k in p:o=o[k]
 edits.append((p,o.replace(' -NaN',''),'保留角度偏移和余弦摆动，移除不可解析NaN相减；只影响毛簇装饰骨骼'))
save('mowziesmobs*.jar','assets/mowziesmobs/animations/elokosa.animation.json',edits)
edits=[]
for bone in ['leftRing','rightRing']:
 for t in ['0.625','1.4583']:
  s='0-(math.sin(query.anim_time * 2800) * 3)'
  if bone=='rightRing':s='-('+s+')'
  edits.append((['animations','supernova','bones',bone,'rotation',t,'vector',1],s,'未知NaN偏移取中性0，保留左右镜像和3度正弦抖动；只影响手指装饰骨骼'))
save('mowziesmobs*.jar','assets/mowziesmobs/animations/umvuthi.animation.json',edits)
(R/'tools/reports/review/stage4c-animation-fixes.json').write_text(json.dumps(evidence,ensure_ascii=False,indent=2)+'\n')
print('resource overrides',len(evidence),'keyframes',sum(len(x['changes']) for x in evidence))
