#!/usr/bin/env python3
"""P20两阶段接线离线反证。只AST抽取runner，无游戏、真实准入或真实存档写入。"""
import ast
import copy
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import time
import uuid
from types import SimpleNamespace

import nbtlib as n
import scenario
import xh12_finalize as F

H = 'a' * 64
TESTS = []

def extract(path, names, namespace):
    tree = ast.parse(path.read_text())
    selected = [node for node in tree.body if isinstance(node, (ast.ClassDef, ast.FunctionDef)) and node.name in names]
    assert len(selected) == len(names)
    exec(compile(ast.Module(body=selected, type_ignores=[]), 'offline-selected-definitions', 'exec'), namespace)
    return namespace

BASE = extract(F.ROOT / 'tools/scripts/test_xh12_finalize.py', {'fixture'},
               {'n': n, 'uuid': uuid, 'copy': copy, 'json': json, 'F': F, 'H': H})
RUNNER = extract(F.ROOT / 'tools/scripts/scenario.py',
                 {'ScenarioStatus', 'protocol_terminal_ready', 'finalize_xh12_report'},
                 {'Path': Path, 'json': json, 'time': time, 'STATUS_RESULT': Path('/nonexistent-offline-status')})
child = subprocess.Popen([sys.executable, '-c', 'pass']); child.wait(); EXITED_PID = child.pid

EXPORT = """
const fs=require('fs'), S=require(process.argv[1]), x=JSON.parse(fs.readFileSync(0,'utf8'));
try{process.stdout.write(JSON.stringify({ok:true,value:S.pendingExport(x.state,x.preflight,x.metadata,x.capture)}));}
catch(e){process.stdout.write(JSON.stringify({ok:false,error:String(e)}));}
"""

def node_export(state, preflight, metadata, capture):
    inp = {'state': state, 'preflight': preflight, 'metadata': metadata, 'capture': capture}
    out = subprocess.run(['node', '-e', EXPORT, str(F.CONTRACT)], input=json.dumps(inp),
                         text=True, capture_output=True, check=True, timeout=15)
    return json.loads(out.stdout)


def fixture(base):
    world, bundle, runner, path = BASE['fixture'](base, EXITED_PID)
    player = n.parse_nbt(bundle['expectedPlayerSnbt'])
    stacks = []
    for stack in player['Inventory']:
        item = copy.deepcopy(stack); slot = int(item.pop('Slot'))
        slot = {100: 36, 101: 37, 102: 38, 103: 39, -106: 40}.get(slot, slot)
        stacks.append({'slot': slot, 'snbt': item.snbt()})
    capture = {k: bundle[k] for k in ['expectedPlayerSnbt', 'expectedWorldIdentitySnbt']}
    capture['nativeStacks'] = stacks
    metadata = {'version': 1, 'id': runner['run_id'], 'scenario': 'xh12_growth', 'worldName': runner['world'],
                'sourceSha256': F.P20_SOURCE_SHA256, 'worldBeforeSha256': runner['world_before_sha256'], 'dependencies': bundle['dependencies']}
    export = node_export(bundle['state'], bundle['preflight'], metadata, capture)
    assert export['ok'], export
    pending = export['value']
    runner['terminal_status'] = {'version':1,'run_id':runner['run_id'],'state':'awaiting_persistence','sequence':10,'failure':None}
    runner['phases']['finish']['notes']['原生待审导出'] = pending
    path.write_text(json.dumps(runner))
    return world, pending, runner, path


def test(name, mutation=None, expected='unknown', reason=None):
    with tempfile.TemporaryDirectory(prefix='xh12-pipeline-') as td:
        world, pending, runner, path = fixture(Path(td))
        before = F.world_files(world)
        if mutation:
            mutation(world, pending, runner, path)
        path.write_text(json.dumps(runner))
        after_mutation = F.world_files(world)
        output = RUNNER['finalize_xh12_report'](path)
        assert output['status'] == expected, (name, output)
        assert output['realExecutionAuthorized'] is False and output['failureCount'] == 2
        assert output['m1Complete'] is False and output['miningComplete'] is False
        assert F.world_files(world) == after_mutation
        if expected == 'local_complete':
            assert output['successCheckpoint']['m1'] is False
            assert before == after_mutation
        else:
            assert output['successCheckpoint'] is None
        if reason:
            assert reason in str(output['firstCause']), (name, output)
        original = path.read_bytes()
        try:
            RUNNER['finalize_xh12_report'](path)
        except FileExistsError:
            pass
        else:
            raise AssertionError('不得覆盖既有候选')
        assert path.read_bytes() == original
        TESTS.append({'name': name, 'expected': expected, 'reason': reason, 'output': output})


def update_tree(world, pending, runner, path):
    runner['kept_world_sha256'] = F.tree_hash(F.world_files(world))


def change_player(world, transform):
    path = world / 'playerdata' / (F.UUID + '.dat')
    player = n.load(path); transform(player); player.save(path, gzipped=True)


test('完整导出→退出→留存→外审候选；输出只新建且runner不改', expected='local_complete')
test('缺导出拒绝', lambda w,p,r,f:r['phases']['finish']['notes'].pop('原生待审导出'), reason='pending_missing')
test('导出未知版本拒绝', lambda w,p,r,f:p.update(version=99), reason='pending_version')
test('已完成冒充pending拒绝', lambda w,p,r,f:p['state'].update(status='local_complete'), reason='pending_state_invalid')
test('局部失败首因原样保留', lambda w,p,r,f:p['state'].update(firstCause={'kind':'failed','reason':'native-first','tick':123}), 'failed', 'native-first')
test('局部未知首因原样保留', lambda w,p,r,f:p['state'].update(firstCause={'kind':'unknown','reason':'unknown-first'}), reason='unknown-first')
test('runner失败优先，后续待审不能覆盖', lambda w,p,r,f:r['phases'].update(early={'checks':{},'error':'early-first'}), 'failed', 'early-first')
test('runner原始首因tick/time保留', lambda w,p,r,f:r.update(failure={'message':'original','tick':7,'time':8}), 'failed', 'original')
test('未知run绑定拒绝', lambda w,p,r,f:p['metadata'].update(id='other'), reason='pending_metadata_binding')
test('错误源码版本拒绝', lambda w,p,r,f:p['metadata'].update(sourceSha256=H), reason='pending_metadata_binding')
test('依赖版本不明拒绝', lambda w,p,r,f:p['metadata']['dependencies'].pop(F.DEPENDENCIES[0]), reason='dependency_changed')
test('缺待审终态拒绝', lambda w,p,r,f:r.pop('terminal_status'))
test('旧completed不能冒充待审终态', lambda w,p,r,f:r['terminal_status'].update(state='completed'), reason='pending_terminal_status')
test('缺退出收据拒绝', lambda w,p,r,f:r.pop('process_exit'))
test('未退出拒绝', lambda w,p,r,f:r['process_exit'].update(stopped=False), reason='process_not_cleanly_stopped')
test('非零退出拒绝', lambda w,p,r,f:r['process_exit'].update(returncode=1), reason='process_not_cleanly_stopped')
test('未知PID拒绝', lambda w,p,r,f:r['process_exit'].update(pid=None), reason='process_pid_unknown')
test('没有留存拒绝', lambda w,p,r,f:r.update(kept_world=None), reason='kept_world_missing')
test('缺原生组件栈拒绝', lambda w,p,r,f:p.update(nativeStacks=[]), reason='pending_stacks_missing')
test('重复原生栈槽位拒绝', lambda w,p,r,f:p['nativeStacks'].__setitem__(1,p['nativeStacks'][0]), reason='pending_stack_slot')
test('组件同值异型拒绝', lambda w,p,r,f:p['nativeStacks'][-1].update(snbt=p['nativeStacks'][-1]['snbt'].replace('flag: 1b','flag: 1')), reason='pending_stack_mismatch')
test('未知完整NBT拒绝', lambda w,p,r,f:p.update(expectedPlayerSnbt='broken'))
test('未知世界身份拒绝', lambda w,p,r,f:p.update(expectedWorldIdentitySnbt='{}'), reason='world_identity_mismatch')
test('错误留存树拒绝', lambda w,p,r,f:r.update(kept_world_sha256=H), reason='kept_world_hash_mismatch')

def corrupt_player(w,p,r,f):
    change_player(w,lambda tag:tag.update(foodLevel=n.Int(19))); update_tree(w,p,r,f)
test('读回不一致不能倒填期望', corrupt_player, reason='complete_player_nbt_mismatch')

def no_lock(w,p,r,f):
    (w/'session.lock').unlink(); update_tree(w,p,r,f)
test('留存缺锁拒绝且不补造', no_lock)

def malformed_ledger(w,p,r,f):
    (w/'data/liandong_economy.1.json').write_text('{broken'); update_tree(w,p,r,f)
test('账本损坏拒绝', malformed_ledger)

def export_boundary():
    with tempfile.TemporaryDirectory() as td:
        w,p,r,f = fixture(Path(td))
        capture = {key:p[key] for key in ['expectedPlayerSnbt','expectedWorldIdentitySnbt','nativeStacks']}
        for field, value, reason in [('expectedPlayerSnbt',None,'pending_capture_unknown'),('nativeStacks',[],'pending_capture_unknown')]:
            changed = copy.deepcopy(capture); changed[field] = value
            out = node_export(p['state'],p['preflight'],p['metadata'],changed)
            assert not out['ok'] and reason in out['error'], out
        state=copy.deepcopy(p['state']);state['firstCause']={'kind':'failed','reason':'failed'}
        out=node_export(state,p['preflight'],p['metadata'],capture)
        assert not out['ok'] and 'pending_state_invalid' in out['error']
        TESTS.append({'name':'纯导出拒绝失败状态/缺完整NBT/缺组件，不制造persist','output':out})
export_boundary()


def status_protocol():
    with tempfile.TemporaryDirectory() as td:
        w,p,r,f=fixture(Path(td));path=Path(td)/'status.json'
        def put(state,sequence=1):
            path.write_text(json.dumps({'version':1,'run_id':r['run_id'],'state':state,'sequence':sequence}))
        S=RUNNER['ScenarioStatus']
        put('awaiting_persistence')
        legacy=S(r['run_id'],path,required=True); assert legacy.read()['state']=='failed'
        local=S(r['run_id'],path,required=True,allow_pending=True)
        assert local.read()['state']=='awaiting_persistence'
        assert RUNNER['protocol_terminal_ready'](local,r['phases'])
        assert not RUNNER['protocol_terminal_ready'](local,{})
        put('running',2); assert local.read()['state']=='failed'
        put('completed',3);old=S(r['run_id'],path,allow_pending=True);old.read()
        assert not RUNNER['protocol_terminal_ready'](old,r['phases'])
        try:scenario.require_real_entry_closed('xh12_growth')
        except ValueError as error:assert '归档' in str(error)
        else:raise AssertionError('真实入口未拒绝')
        scenario.require_real_entry_closed('other')
        TESTS.append({'name':'pending仅P20接受/需导出/终态回退拒绝/completed不能绕外审/真实入口拒绝','output':'通过'})
status_protocol()

def output_world_boundary():
    with tempfile.TemporaryDirectory() as td:
        world,pending,runner,path=fixture(Path(td))
        inside=world/'runner.json';inside.write_text(json.dumps(runner))
        before=F.world_files(world)
        try:RUNNER['finalize_xh12_report'](inside)
        except F.Reject as error:assert str(error)=='output_inside_world'
        else:raise AssertionError('输出写进世界')
        assert F.world_files(world)==before and not (world/'runner-audit.json').exists()
        TESTS.append({'name':'runner外审wrapper拒绝世界内输出且未改动世界','output':'output_inside_world'})
output_world_boundary()

# 只提取未执行分支中的原生capture适配，JS mock确认显式签名/字段传递；不是Rhino实测。
MOCK_CAPTURE = r'''
const fs=require('fs'),source=fs.readFileSync(0,'utf8');
const block=source.slice(source.indexOf('      function capturePending(p){'),source.indexOf('      function snapshot(p)'));
function Tag(name){this.name=name;this.values={};}
Tag.prototype.toString=function(){return this.name||'native-world-identity';};
Tag.prototype.put=function(k,v){this.values[k]=v;};
const names=['LevelName','WorldGenSettings','SpawnX','SpawnY','SpawnZ'], registry={};
const identity={contains:k=>names.includes(k),get:k=>({copy:()=>({native:k})})};
const server={getWorldData:()=>({'createTag(net.minecraft.core.RegistryAccess,net.minecraft.nbt.CompoundTag)':(r,p)=>{if(r!==registry||p!==null)throw Error('bad-world-args');return identity;}}),registryAccess:()=>registry};
const Java={loadClass:n=>{if(n!=='net.minecraft.nbt.CompoundTag')throw Error(n);return Tag;}};
const factory=new Function('server','Java',block+';return capturePending;'), capture=factory(server,Java);
const stack={'isEmpty':()=>false,'save(net.minecraft.core.HolderLookup$Provider)':r=>{if(r!==registry)throw Error('bad-registry');return new Tag('native-component-stack');}};
const player={'saveWithoutId(net.minecraft.nbt.CompoundTag)':tag=>new Tag('complete-native-player'),getInventory:()=>({getContainerSize:()=>2,getItem:i=>i?{isEmpty:()=>true}:stack})};
const out=capture(player);
if(out.expectedPlayerSnbt!=='complete-native-player'||out.expectedWorldIdentitySnbt!=='native-world-identity'||out.nativeStacks.length!==1||out.nativeStacks[0].snbt!=='native-component-stack')throw Error('lost-evidence');
identity.contains=k=>k!=='SpawnY';let rejected=false;try{capture(player);}catch(e){rejected=String(e).includes('pending_world_identity_unknown');}if(!rejected)throw Error('unknown-identity-accepted');
process.stdout.write(JSON.stringify({nativeCallsMockOnly:true,fullPlayerAndStackPreserved:true,unknownIdentityRejected:true}));
'''
# Only the old native adapter is checked against the immutable archived source.
source = subprocess.check_output(['git', 'show', 'b211ae0:tools/scenarios/xh12_growth.js'], cwd=F.ROOT, text=True)
assert F.hashlib.sha256(source.encode()).hexdigest() == F.P20_SOURCE_SHA256
mock=subprocess.run(['node','-e',MOCK_CAPTURE],input=source,text=True,capture_output=True,timeout=15,check=True)
TESTS.append({'name':'原生导出适配JS mock：完整NBT/组件原样传递、未知世界字段拒绝（非Rhino）','output':json.loads(mock.stdout)})

# AST核硬拒绝先于占用/同步/Java；finish不再调用同JVM读回provider。
tree=ast.parse((F.ROOT/'tools/scripts/scenario.py').read_text())
main=next(node for node in tree.body if isinstance(node,ast.FunctionDef) and node.name=='main')
lines={node.func.id:node.lineno for node in ast.walk(main) if isinstance(node,ast.Call) and isinstance(node.func,ast.Name) and node.func.id in {'require_real_entry_closed','busy','sync_pack'}}
assert lines['require_real_entry_closed']<lines['busy']<lines['sync_pack']
finish=source[source.index("} else if(phase==='finish')"):]
assert 'XH12LocalReadbackProvider(' not in finish and "signal('completed')" not in finish
assert "throw Error('P20两轮真实失败止线" in source and 'XH12LocalAdmission=null' in source and 'XH12LocalReadbackProvider=null' in source
TESTS.append({'name':'静态拒绝顺序及原生finish只导出pending','output':'通过'})

report={'性质':'最终接线纯离线/合成输入；原生Rhino/保存/组件默认值仍未验，无真实授权或M1通过',
        'passed':len(TESTS),'tests':TESTS,'source_sha256':{name:F.sha(F.ROOT/name) for name in
        ['tools/scripts/scenario.py','tools/scripts/xh12_finalize.py','tools/scripts/xh12_mining_contract.cjs','tools/scripts/test_xh12_pipeline.py']}}
print(json.dumps(report if '--json' in sys.argv else {'passed':len(TESTS),'tests':[t['name'] for t in TESTS]},ensure_ascii=False,indent=2))
