#!/usr/bin/env python3
"""只做持久化适配的合成文件/现有失败档只读反证，不启动Minecraft或runner。"""
import ast
import copy
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import uuid

import nbtlib as n
import xh12_finalize as F

TESTS = []
H = 'a' * 64

def record(name, input_description, run):
    output = run()
    TESTS.append({'name': name, 'input': input_description, 'output': output})

def fixture(base, pid):
    w = base / 'world';(w / 'playerdata').mkdir(parents=True);(w / 'data').mkdir()
    (w / 'session.lock').write_bytes(b'synthetic-lock')
    uid = n.IntArray([int.from_bytes(uuid.UUID(F.UUID).bytes[i:i+4], 'big', signed=True) for i in range(0,16,4)])
    inv = []
    items = [('minecraft:stone_pickaxe',1,50),('minecraft:iron_ingot',4,0),('minecraft:copper_ingot',16,0),
             ('create:andesite_alloy',2,0),('lightmanscurrency:coin_copper',23,0),('minecraft:cobblestone',1,0),('test:component_item',1,0)]
    expected_items=[]
    for slot,(item_id,count,damage) in enumerate(items):
        components=n.Compound()
        if damage:components['minecraft:damage']=n.Int(damage)
        if item_id=='test:component_item':
            components['test:nested']=n.Compound({'flag':n.Byte(1),'owner':n.IntArray([1,2,3,4]),'list':n.List[n.String](['中文','x'])})
        inv.append(n.Compound({'Slot':n.Byte(slot),'id':n.String(item_id),'count':n.Int(count),'components':components}))
        stable=copy.deepcopy(components);stable.pop('minecraft:damage',None)
        expected_items.append({'slot':slot,'id':item_id,'count':count,'damage':damage,'maxDamage':131 if slot==0 else 0,'components':stable.snbt()})
    persistent=n.Compound({'ld_growth_xp':n.Long(115),'ld_growth_version':n.Int(2),
      'ld_civilization':n.Compound({'version':n.Int(1),'stage':n.Int(0)}),
      'ld_research':n.Compound({'xh1:research_water_wheel':n.Compound({'completed':n.Byte(1),'version':n.Int(1),
        'player':n.String(F.UUID),'research':n.String('xh1:research_water_wheel'),'kind':n.String('xh4:research-complete-v1'),'receipt':n.String('xh7:synthetic')})})})
    player=n.File({'DataVersion':n.Int(3955),'UUID':uid,'playerGameType':n.Int(0),'Invulnerable':n.Byte(0),
      'Dimension':n.String('minecraft:overworld'),'Pos':n.List[n.Double]([0.5,82,-0.5]),'Health':n.Float(20),
      'foodLevel':n.Int(20),'Inventory':n.List[n.Compound](inv),'KubeJSPersistentData':persistent})
    player_path=w/'playerdata'/f'{F.UUID}.dat';player.save(player_path,gzipped=True)
    identity=n.Compound({'LevelName':n.String('offline-fixture'),'WorldGenSettings':n.Compound({'seed':n.Long(42)}),
       'SpawnX':n.Int(0),'SpawnY':n.Int(83),'SpawnZ':n.Int(0)})
    data=copy.deepcopy(identity);data['DataVersion']=n.Int(3955);n.File({'Data':data}).save(w/'level.dat',gzipped=True)
    for slot,gen in [(0,8),(1,9)]:
        payload=json.dumps({'version':1,'players':{F.UUID:{}},'pending':{}},ensure_ascii=False,separators=(',',':'))
        (w/f'data/liandong_economy.{slot}.json').write_text(json.dumps({'generation':gen,'payload':payload,'checksum':F.ledger_checksum(payload)}))
    end={'uuid':F.UUID,'dimension':'minecraft:overworld','position':[0.5,82,-0.5],'health':20,'food':20,'level':1,'stage':0,'xp':115,'balance':23,
      'researchWater':True,'researchMagic':False,'inventory':expected_items,'ledger':{}}
    baseline=copy.deepcopy(end);baseline['position']=[0.5,83,0.5];baseline['inventory'][0]['damage']=49;baseline['inventory'].pop(5)
    request={'version':1,'scope':'local_one_step','failureCount':2,'runId':'synthetic-offline-finalize','decisionId':'synthetic-not-authority',
      'uuid':F.UUID,'sourceSha256':F.P20_SOURCE_SHA256,'worldSha256':'d'*64,'from':[0,83,0],'target':[0,82,-1],'targets':[[0,84,-1]]}
    action={'runId':request['runId'],'steps':1,'blocks':[{'position':[0,84,-1],'id':'minecraft:stone','tool':'minecraft:stone_pickaxe','nativeBreak':True,'startTick':1,'endTick':41}],
      'end':end,'window':{'done':True,'stopped':None,'start':100,'last':140,'stable':40,'signature':'synthetic-world'},'survival':True,'safe':True}
    exit={'runId':request['runId'],'cleanupErrors':[],'playerRemoved':True,'connectionRemoved':True,'heartbeatStopped':True,'end':end}
    preflight={**request,'checks':{k:{'ok':True,'evidenceSha256':H} for k in ['dotStopLineDisposition','independentReview','sourceReviewed','sameWorldAndPlayer','machineExclusive','backupRestore','safeCandidate','nativeObservationReady','persistenceAdapterReady']}}
    state={'scope':'local_one_step','status':'awaiting_persistence','firstCause':None,'successCheckpoint':None,'previousCheckpoint':'unchanged-real-checkpoint',
      'request':request,'baseline':baseline,'actions':action,'exit':exit,'miningComplete':False,'m1Complete':False}
    runner={'kept_world':str(w.resolve()),'kept_world_sha256':F.tree_hash(F.world_files(w)),'scenario':'xh12_growth','run_id':request['runId'],'world':'offline-fixture','world_before_sha256':request['worldSha256'],
      'process_exit':{'version':1,'run_id':request['runId'],'source_sha256':request['sourceSha256'],'pid':pid,'returncode':0,'stopped':True},
      'phases':{'finish':{'checks':{'局部退出完成':True},'notes':{'局部契约':state},'error':''}}}
    runner_path=base/'runner.json';runner_path.write_text(json.dumps(runner))
    bundle={'version':1,'state':state,'preflight':preflight,'runnerSha256':F.sha(runner_path),'worldName':'offline-fixture',
      'worldFiles':F.world_files(w),'expectedPlayerSnbt':player.snbt(),'expectedWorldIdentitySnbt':identity.snbt(),
      'dependencies':{k:F.sha(F.ROOT/k) for k in F.DEPENDENCIES}}
    bundle['worldAfterSha256']=F.tree_hash(bundle['worldFiles'])
    return w,bundle,runner,runner_path

def refreshed(bundle,runner,path):
    path.write_text(json.dumps(runner));bundle['runnerSha256']=F.sha(path)

def negative(name,mutate,reason=None,update_manifest=False):
    with tempfile.TemporaryDirectory(prefix='xh12-audit-test-') as td:
        w,b,runner,rp=fixture(Path(td),EXITED_PID);mutate(w,b,runner,rp)
        refreshed(b,runner,rp)
        if update_manifest:
            b['worldFiles']=F.world_files(w);b['worldAfterSha256']=F.tree_hash(b['worldFiles'])
            runner['kept_world_sha256']=b['worldAfterSha256'];refreshed(b,runner,rp)
        out=F.audit(b,w,rp);assert out['status']!='local_complete',name;assert out['successCheckpoint'] is None,name
        if reason:assert reason in str(out['firstCause']),out
        return out

# 非Minecraft的短命Python进程，仅用于真实poll/不存在pid反证，不读取任何聊天或启动Java。
child=subprocess.Popen([sys.executable,'-c','pass']);child.wait();EXITED_PID=child.pid

def positive():
    with tempfile.TemporaryDirectory(prefix='xh12-audit-test-') as td:
        w,b,runner,rp=fixture(Path(td),EXITED_PID);before=F.world_files(w)
        out=F.audit(b,w,rp);assert out['status']=='local_complete',out;assert out['successCheckpoint']['m1'] is False
        assert F.world_files(w)==before
        output=Path(td)/'independent.json';F.write_report(output,out,w);assert output.is_file()
        try:F.write_report(output,out,w)
        except FileExistsError:pass
        else:raise AssertionError('覆盖既有证据')
        try:F.write_report(w/'checkpoint.json',out,w)
        except F.Reject:pass
        else:raise AssertionError('写入世界')
        return out
record('合成文件正例及只读输出边界','完整带嵌套/IntArray/中文组件NBT，两槽账本，已退出非游戏PID；无真实授权',positive)
record('缺失退出证据','旧runner字段缺失',lambda:negative('receipt',lambda w,b,r,p:r.pop('process_exit')))
record('未停服或非零退出','stopped=false',lambda:negative('not_stopped',lambda w,b,r,p:r['process_exit'].update(stopped=False),'process_not_cleanly_stopped'))
record('run/source/world绑定不符','修改run_id',lambda:negative('run',lambda w,b,r,p:r.update(run_id='other'),'run_world_binding'))
record('源版本不符','修改source_sha256',lambda:negative('source',lambda w,b,r,p:r['process_exit'].update(source_sha256=H),'exit_binding'))
record('原世界绑定不符','修改world_before_sha256',lambda:negative('world',lambda w,b,r,p:r.update(world_before_sha256=H),'world_before_binding'))
record('bundle版本不符','version=2',lambda:negative('version',lambda w,b,r,p:b.update(version=2),'audit_version'))
record('首因已失败锁存','pending状态已有firstCause',lambda:negative('first',lambda w,b,r,p:b['state'].update(firstCause={'kind':'failed','reason':'original-first'}),'original-first'))
record('runner原失败拒绝','阶段error',lambda:negative('runnerfail',lambda w,b,r,p:r['phases']['finish'].update(error='original-runner-failure'),'runner_first_failure'))
def exact_first():
    cause={'message':'native-original','tick':160,'time':12345}
    out=negative('exact-first',lambda w,b,r,p:r['phases']['finish']['notes'].update({'场景失败证据':{'failure':cause}}))
    assert out['firstCause']['detail']==cause
    return out
record('runner原始首因完整保留','message/tick/time原样保留',exact_first)
record('待审计契约不属于runner证据','bundle单独改previousCheckpoint',lambda:negative('statebinding',lambda w,b,r,p:b.update(state={**b['state'],'previousCheckpoint':'other'}),'runner_local_state_mismatch'))
record('留存目录与runner不符拒绝','同内容副本也不能冒充本次留存',lambda:negative('keptpath',lambda w,b,r,p:r.update(kept_world=str(w.parent/'different-copy')),'kept_world_path_mismatch'))
record('留存树缺失或不符拒绝','runner留存树哈希与实际不符',lambda:negative('kepthash',lambda w,b,r,p:r.update(kept_world_sha256=H),'kept_world_hash_mismatch'))
record('缺失锁拒绝','不事后创建session.lock',lambda:negative('lockmissing',lambda w,b,r,p:(w/'session.lock').unlink()))
record('存档文件清单不符','文件被添加',lambda:negative('manifest',lambda w,b,r,p:(w/'extra').write_text('changed'),'world_manifest_mismatch'))
record('损坏NBT拒绝','重绑清单后仍损坏',lambda:negative('nbt',lambda w,b,r,p:(w/'level.dat').write_bytes(b'broken'),update_manifest=True))
record('账本缺失拒绝','重绑清单后少一槽',lambda:negative('ledger_missing',lambda w,b,r,p:(w/'data/liandong_economy.1.json').unlink(),update_manifest=True))
record('账本损坏拒绝','checksum不符',lambda:negative('ledger_bad',lambda w,b,r,p:(w/'data/liandong_economy.1.json').write_text('{"generation":9,"payload":"{}","checksum":"bad"}'),'ledger_checksum',True))

def change_player(w,key,value):
    path=w/'playerdata'/f'{F.UUID}.dat';p=n.load(path);p[key]=value;p.save(path,gzipped=True)
def version_case():
    def mutate(w,b,r,p):
        level=n.load(w/'level.dat');level['Data']['DataVersion']=n.Int(9999);level.save(w/'level.dat',gzipped=True)
    return negative('world_version',mutate,'world_data_version',True)
record('世界版本不符','DataVersion未知，即使文件清单匹配也拒绝',version_case)
record('角色UUID不符','改UUID并重绑清单',lambda:negative('uuid',lambda w,b,r,p:change_player(w,'UUID',n.IntArray([1,2,3,4])),'complete_player_nbt_mismatch',True))

def component_case():
    def mutate(w,b,r,p):
        pp=w/'playerdata'/f'{F.UUID}.dat';player=n.load(pp);player['Inventory'][-1]['components']['test:nested']['flag']=n.Int(1);player.save(pp,gzipped=True)
    return negative('component',mutate,'complete_player_nbt_mismatch',True)
record('组件类型不符','嵌套flag从Byte改Int，数值相等',component_case)

def alive_case():
    proc=subprocess.Popen([sys.executable,'-c','import sys;sys.stdin.read()'],stdin=subprocess.PIPE)
    try:return negative('alive',lambda w,b,r,p:r['process_exit'].update(pid=proc.pid),'process_still_alive')
    finally:proc.stdin.close();proc.wait(timeout=5)
record('PID仍存活拒绝','仅非游戏Python子进程',alive_case)

def lock_case():
    with tempfile.TemporaryDirectory(prefix='xh12-audit-test-') as td:
        w,b,r,rp=fixture(Path(td),EXITED_PID)
        code='import fcntl,sys;f=open(sys.argv[1],"r+b");fcntl.lockf(f,fcntl.LOCK_EX);print("locked",flush=True);sys.stdin.read()'
        proc=subprocess.Popen([sys.executable,'-c',code,str(w/'session.lock')],stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
        try:
            assert proc.stdout.readline().strip()=='locked';out=F.audit(b,w,rp);assert out['status']=='unknown' and out['successCheckpoint'] is None;return out
        finally:proc.stdin.close();proc.wait(timeout=5)
record('存档被独占锁占用拒绝','非游戏进程只锁合成session.lock',lock_case)

def runner_helpers():
    # 只提取3个纯函数，绝不导入/运行scenario.py模块或main。
    tree=ast.parse((F.ROOT/'tools/scripts/scenario.py').read_text());names={'world_tree_sha256','process_exit_evidence'}
    nodes=[x for x in tree.body if isinstance(x,ast.FunctionDef) and x.name in names]
    namespace={'hashlib':__import__('hashlib'),'Path':Path};exec(compile(ast.Module(body=nodes,type_ignores=[]),'runner-pure-helper-extract','exec'),namespace)
    class Proc:
        pid=EXITED_PID
        def poll(self):return 0
    class Console:proc=Proc()
    receipt=namespace['process_exit_evidence'](Console(),'synthetic',H);assert receipt['stopped'] is True
    assert namespace['process_exit_evidence'](None,'synthetic',H)['stopped'] is False
    with tempfile.TemporaryDirectory() as td:
        w,b,r,rp=fixture(Path(td),EXITED_PID);(w/'a').mkdir();(w/'a'/'x').write_text('x');(w/'a.json').write_text('{}');assert namespace['world_tree_sha256'](w)==F.tree_hash(F.world_files(w))
    return receipt
record('runner退出/树哈希纯函数','AST抽取，不导入或启动runner',runner_helpers)

def real_read_only():
    world=F.ROOT/'test-server/xh12-growth-resume-20261114-1437';before=F.world_files(world)
    player=n.load(world/'playerdata'/f'{F.UUID}.dat');d=player['KubeJSPersistentData']
    assert int(d['ld_growth_xp'])==115 and [float(v) for v in player['Pos']]==[-878.5,83.0,190.5]
    gen,_,ledger=F.read_ledger(world);assert gen==9 and ledger['players'][F.UUID]['orders']==1
    b={'version':1,'state':{'status':'awaiting_persistence','firstCause':{'kind':'failed','reason':'两轮失败止线，不创建成功断点'}}}
    out=F.audit(b,world,F.ROOT/'tools/reports/scenario/xh12_growth-1114-1434.json');assert out['successCheckpoint'] is None
    assert F.world_files(world)==before
    return {'xp':115,'position':[-878.5,83,190.5],'ledgerGeneration':gen,'audit':out,'worldFilesUnchanged':len(before)}
record('现有失败档只读反证','角色/两槽账本独立已知答案，保持原失败首因',real_read_only)
report={'性质':'纯离线文件审计反证；合成正例不是实际授权、自然动作或Minecraft物理验证','passed':len(TESTS),'tests':TESTS,
 'source_sha256':{name:F.sha(F.ROOT/name) for name in ['tools/scripts/scenario.py','tools/scripts/xh12_finalize.py','tools/scripts/test_xh12_finalize.py','tools/scripts/xh12_mining_contract.cjs']},
 '真实入口':'未运行Minecraft/runner，准入未安装，真实失败累计2，输出仅候选报告'}
if '--json' in sys.argv:print(json.dumps(report,ensure_ascii=False,indent=2))
else:print(json.dumps({'passed':len(TESTS),'tests':[t['name'] for t in TESTS]},ensure_ascii=False,indent=2))
