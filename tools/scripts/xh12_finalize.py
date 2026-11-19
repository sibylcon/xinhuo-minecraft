#!/usr/bin/env python3
"""P20局部验证的停服后只读审计；只产生独立审计候选，不更新真实断点/存档。

输入bundle v1含待持久化local状态、preflight、完整expectedPlayerSnbt、世界文件清单，
以及runner报告SHA。旧runner无退出证据或已失败一律拒绝，不由离线工具补造证据。
"""
import argparse
import copy
import errno
import fcntl
import hashlib
import json
import os
from pathlib import Path
import struct
import subprocess
import tempfile
import uuid

import nbtlib
from hub_city import read_nbt, value

ROOT = Path(__file__).resolve().parents[2]
# Bind P20 receipts to the scenario version that supplied their historical protocol.
P20_SOURCE_SHA256 = 'eae59407f03151550fc075cb7e17188eb118dda675dc7f0eaee4d973af273ccd'
CONTRACT = ROOT / 'tools/scripts/xh12_mining_contract.cjs'
PROFILE_VERSION = 1
UUID = '57f26225-4ce0-4331-9dfa-1208fc496ad3'
CONFIG = ROOT / 'pack/kubejs/config/liandong_level.json'
DEPENDENCIES = ['pack/kubejs/config/liandong_level.json', 'pack/kubejs/server_scripts/20_economy.js',
                'pack/kubejs/server_scripts/27_level.js', 'pack/kubejs/server_scripts/xh_research.js']

class Reject(Exception):
    pass

def need(ok, reason):
    if not ok:
        raise Reject(reason)

def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()

def canonical(data):
    def normalize(v):
        if isinstance(v, float) and v.is_integer():
            return int(v)  # JSON/JS数字20与NBT读出的20.0同值；NBT类型另由typed保留。
        if isinstance(v, dict):
            return {k: normalize(x) for k, x in v.items()}
        if isinstance(v, list):
            return [normalize(x) for x in v]
        return v
    return json.dumps(normalize(data), ensure_ascii=False, sort_keys=True, separators=(',', ':'), allow_nan=False)

def typed(tag):
    """保留NBT类型，防止1b与1等值比较掩盖组件类型变化。"""
    if tag.tag_id == 10:
        payload = {k: typed(v) for k, v in tag.items()}
    elif tag.tag_id == 9:
        payload = [tag.subtype.tag_id, [typed(v) for v in tag]]
    elif tag.tag_id in (7, 11, 12):
        payload = [int(v) for v in tag]
    elif tag.tag_id == 8:
        payload = str(tag)
    else:
        payload = float(tag) if tag.tag_id in (5, 6) else int(tag)
    return [tag.tag_id, payload]

def snbt_same(a, b):
    return canonical(typed(a)) == canonical(typed(b))

def world_files(world):
    paths = sorted(world.rglob('*'))
    need(not any(p.is_symlink() for p in paths), 'world_symlink')
    files = [p for p in paths if p.is_file()]
    need(0 < len(files) <= 1024, 'world_file_bound')
    need(sum(p.stat().st_size for p in files) <= 2 * 1024**3, 'world_size_bound')
    return {str(p.relative_to(world)): sha(p) for p in files}

def tree_hash(files):
    digest = hashlib.sha256()
    for name, checksum in sorted(files.items()):
        digest.update(name.encode() + b'\0' + bytes.fromhex(checksum))
    return digest.hexdigest()

def pid_absent(pid):
    need(isinstance(pid, int) and not isinstance(pid, bool) and pid > 1, 'process_pid_unknown')
    try:
        os.kill(pid, 0)  # 只探测，不发送信号；无权限时不能认定已退出。
    except OSError as error:
        need(error.errno == errno.ESRCH, 'process_state_unknown')
        return True
    return False

def base36(n):
    out = ''
    while n:
        n, r = divmod(n, 36)
        out = '0123456789abcdefghijklmnopqrstuvwxyz'[r] + out
    return out or '0'

def ledger_checksum(payload):
    # JsonIO.writeJsonHash(JsonPrimitive string): '=' + DataOutputStream.writeBytes低8位。
    raw = payload.encode('utf-16-be', 'surrogatepass')[1::2]
    return base36(int.from_bytes(hashlib.md5(b'=' + raw).digest(), 'big'))

def read_ledger(world):
    slots = []
    for slot in range(2):
        p = world / f'data/liandong_economy.{slot}.json'
        envelope = json.loads(p.read_text())
        gen, payload = envelope['generation'], envelope['payload']
        need(isinstance(gen, int) and not isinstance(gen, bool) and gen >= 0 and gen % 2 == slot, 'ledger_generation')
        need(isinstance(payload, str) and envelope['checksum'] == ledger_checksum(payload), 'ledger_checksum')
        data = json.loads(payload)
        need(data['version'] == 1, 'ledger_version')
        slots.append((gen, p, data))
    need(abs(slots[0][0] - slots[1][0]) == 1, 'ledger_generation_gap')
    latest = max(slots, key=lambda row: row[0])
    need(not latest[2].get('pending'), 'ledger_pending')
    return latest

def first_failure(report):
    if report.get('failure'):
        return report['failure']
    for name, phase in report.get('phases', {}).items():
        notes = phase.get('notes', {})
        for key in ['场景失败证据', '异步状态', '停服后异步状态']:
            evidence = notes.get(key, {})
            if isinstance(evidence, dict) and evidence.get('failure'):
                return evidence['failure']  # 保留原始message/tick/time，不仅摘要。
        if phase.get('failure') or phase.get('firstCause') or phase.get('notes', {}).get('场景失败证据') or phase.get('error') or any(v is not True for v in phase.get('checks', {}).values()):
            return {'phase': name, 'error': phase.get('error'), 'checks': phase.get('checks')}
    return None

def readback_view(player, expected, ledger):
    cfg = json.loads(CONFIG.read_text())
    raw = value(read_nbt(player)[1])
    need(raw['DataVersion'] == 3955, 'player_data_version')
    need(str(uuid.UUID(bytes=b''.join(struct.pack('>i', n) for n in raw['UUID']))) == UUID, 'player_uuid')
    need(raw['playerGameType'] == 0 and not raw['Invulnerable'], 'player_mode')
    d = raw['KubeJSPersistentData']
    need(d['ld_growth_version'] == cfg['growth']['version'] and d['ld_civilization']['version'] == cfg['civilization']['version'], 'progress_version')
    result = copy.deepcopy(expected)
    for a, b in [('position', 'Pos'), ('health', 'Health'), ('food', 'foodLevel'), ('dimension', 'Dimension')]:
        result[a] = raw[b]
    result['uuid'], result['xp'], result['stage'] = UUID, d['ld_growth_xp'], d['ld_civilization']['stage']
    def required(lv):
        n = lv - 1
        return n * cfg['xp_curve']['first'] + cfg['xp_curve']['step'] * n * (n - 1) // 2
    result['level'] = max(lv for lv in range(1, cfg['max_level'] + 1) if required(lv) <= result['xp'])
    for name, key in [('researchWater', 'xh1:research_water_wheel'), ('researchMagic', 'xh1:research_source_gem')]:
        proof = d.get('ld_research', {}).get(key, {})
        result[name] = bool(proof.get('completed') and proof.get('version') == cfg['civilization']['version'] and
                            proof.get('player') == UUID and proof.get('research') == key and
                            proof.get('kind') == cfg['growth']['evidence_kind'] and str(proof.get('receipt', '')).startswith('xh7:'))
    expected_items = {i['slot']: i for i in expected['inventory']}
    saved = nbtlib.load(player)
    inventory, balance = [], 0
    coins = ['copper', 'iron', 'gold', 'emerald', 'diamond', 'netherite']
    for stack in saved['Inventory']:
        slot = int(stack['Slot']);slot = {100: 36, 101: 37, 102: 38, 103: 39, -106: 40}.get(slot, slot)
        need(slot in expected_items, 'inventory_slot_extra')
        e = expected_items[slot]
        comp = copy.deepcopy(stack.get('components', nbtlib.Compound()))
        damage = int(comp.pop('minecraft:damage', 0))
        need(snbt_same(comp, nbtlib.parse_nbt(e['components'])), 'inventory_component_mismatch')
        item_id, count = str(stack['id']), int(stack['count'])
        default_damage = {'minecraft:stone_pickaxe': 131, 'minecraft:iron_pickaxe': 250, 'minecraft:wooden_pickaxe': 59}.get(item_id, 0)
        maximum = int(comp.get('minecraft:max_damage', default_damage))
        inventory.append({'slot': slot, 'id': item_id, 'count': count, 'damage': damage, 'maxDamage': maximum, 'components': e['components']})
        if slot < 36 and not comp and item_id.startswith('lightmanscurrency:coin_'):
            kind = item_id.split('coin_', 1)[1]
            if kind in coins:
                balance += count * 10**coins.index(kind)
    need(len(inventory) == len(expected_items), 'inventory_slot_missing')
    result['inventory'], result['balance'], result['ledger'] = sorted(inventory, key=lambda i: i['slot']), balance, ledger
    need(canonical(result) == canonical(expected), 'player_view_mismatch')
    return result

BRIDGE = r'''
const fs=require('fs'),S=require(process.argv[1]),x=JSON.parse(fs.readFileSync(0,'utf8'));
const a=S.admission(x.state.request,x.preflight),s=S.localBegin(a,x.state.baseline,x.state.previousCheckpoint);
S.localRecord(s,'actions',x.state.actions);S.localRecord(s,'exit',x.state.exit);S.localRecord(s,'persist',x.persistence);
process.stdout.write(JSON.stringify(s));
'''

def audit(bundle, world, runner_path):
    result = {'version': 1, 'kind': 'offline_local_audit_candidate', 'status': 'unknown', 'successCheckpoint': None,
              'firstCause': None, 'realExecutionAuthorized': False, 'failureCount': 2, 'miningComplete': False, 'm1Complete': False}
    try:
        need(bundle['version'] == PROFILE_VERSION, 'audit_version')
        state = bundle['state']
        if state.get('firstCause'):
            result['firstCause'] = state['firstCause'];raise Reject('local_first_cause_exists')
        need(state['status'] == 'awaiting_persistence' and state.get('successCheckpoint') is None, 'local_pending_state')
        request = state['request']
        result['run_id'] = request['runId']
        runner = json.loads(Path(runner_path).read_text())
        need(sha(runner_path) == bundle['runnerSha256'], 'runner_hash')
        failure = first_failure(runner)
        if failure:
            result['firstCause'] = {'kind': 'failed', 'reason': 'runner_first_failure', 'detail': failure};raise Reject('runner_failed')
        need(runner['run_id'] == request['runId'] and runner['world'] == bundle['worldName'] and runner['scenario'] == 'xh12_growth', 'run_world_binding')
        need(canonical(runner['phases']['finish']['notes']['局部契约']) == canonical(state), 'runner_local_state_mismatch')
        need(runner['world_before_sha256'] == request['worldSha256'], 'world_before_binding')
        receipt = runner['process_exit']
        need(receipt['version'] == 1 and receipt['run_id'] == request['runId'] and receipt['source_sha256'] == request['sourceSha256'], 'exit_binding')
        need(receipt['stopped'] is True and type(receipt['returncode']) is int and receipt['returncode'] == 0, 'process_not_cleanly_stopped')
        need(pid_absent(receipt['pid']), 'process_still_alive')
        need(P20_SOURCE_SHA256 == request['sourceSha256'], 'source_changed')
        need(set(bundle['dependencies']) == set(DEPENDENCIES) and all(sha(ROOT / name) == checksum for name, checksum in bundle['dependencies'].items()), 'dependency_changed')
        world = Path(world).resolve()
        need(isinstance(runner.get('kept_world'), str) and Path(runner['kept_world']).resolve() == world, 'kept_world_path_mismatch')
        need(isinstance(runner.get('kept_world_sha256'), str), 'kept_world_hash_missing')
        need(not (world / 'session.lock').is_symlink(), 'world_lock_symlink')
        with (world / 'session.lock').open('rb') as lock:
            fcntl.lockf(lock, fcntl.LOCK_SH | fcntl.LOCK_NB)  # 与Java独占fcntl锁冲突，全程持有只读共享锁。
            files = world_files(world)
            need(files == bundle['worldFiles'] and tree_hash(files) == bundle['worldAfterSha256'], 'world_manifest_mismatch')
            need(tree_hash(files) == runner['kept_world_sha256'], 'kept_world_hash_mismatch')
            level = nbtlib.load(world / 'level.dat')['Data']
            need(int(level['DataVersion']) == 3955, 'world_data_version')
            identity = nbtlib.Compound({k: level[k] for k in ['LevelName', 'WorldGenSettings', 'SpawnX', 'SpawnY', 'SpawnZ']})
            need(snbt_same(identity, nbtlib.parse_nbt(bundle['expectedWorldIdentitySnbt'])), 'world_identity_mismatch')
            player = world / 'playerdata' / (UUID + '.dat')
            need(snbt_same(nbtlib.load(player), nbtlib.parse_nbt(bundle['expectedPlayerSnbt'])), 'complete_player_nbt_mismatch')
            gen, ledger_path, ledger = read_ledger(world)
            readback = readback_view(player, state['actions']['end'], ledger['players'][UUID])
            need(world_files(world) == files, 'world_changed_during_audit')
            need(pid_absent(receipt['pid']), 'process_reappeared')
            persistence = {'runId': request['runId'], 'nativeSaveComplete': True, 'processStopped': True,
                           'sourceSha256': P20_SOURCE_SHA256, 'worldBeforeSha256': request['worldSha256'],
                           'worldAfterSha256': tree_hash(files), 'playerFileSha256': sha(player),
                           'ledgerFileSha256': sha(ledger_path), 'readback': readback}
            bridge = subprocess.run(['node', '-e', BRIDGE, str(CONTRACT)], input=json.dumps({'state': state, 'preflight': bundle['preflight'], 'persistence': persistence}),
                                    text=True, capture_output=True, timeout=15, check=True)
            final = json.loads(bridge.stdout)
            need(final['status'] == 'local_complete' and final['firstCause'] is None and final['successCheckpoint'], 'local_contract_rejected')
            result.update(status='local_complete', successCheckpoint=final['successCheckpoint'], verifiedWorldSha256=tree_hash(files), ledgerGeneration=gen)
    except Exception as error:
        result['successCheckpoint'] = None
        if result['firstCause'] is None:
            result['firstCause'] = {'kind': 'unknown', 'reason': str(error) or type(error).__name__}
        result['status'] = 'failed' if result['firstCause'].get('kind') == 'failed' else 'unknown'
    return result

def finalize_pending(pending, runner_path):
    """阶段二：只消费已落盘runner及其原生待审导出；缺证只出拒绝候选。

    清单来自停服留存，期望NBT只来自阶段一；绝不从留存倒填期望。
    此函数不保存玩家、不清理世界、不写真实断点，也不安装执行准入。
    """
    refused = {'version': 1, 'kind': 'offline_local_audit_candidate', 'status': 'unknown',
               'successCheckpoint': None, 'firstCause': None, 'realExecutionAuthorized': False,
               'failureCount': 2, 'miningComplete': False, 'm1Complete': False}
    try:
        runner = json.loads(Path(runner_path).read_text())
        failure = first_failure(runner)
        if failure:
            refused['status'] = 'failed'
            refused['firstCause'] = {'kind': 'failed', 'reason': 'runner_first_failure', 'detail': failure}
            return refused
        need(isinstance(pending, dict), 'pending_missing')
        state = pending['state']
        if state.get('firstCause'):
            refused['firstCause'] = state['firstCause']
            refused['status'] = 'failed' if state['firstCause'].get('kind') == 'failed' else 'unknown'
            return refused
        need(pending['version'] == 1 and pending['kind'] == 'xh12_native_pending', 'pending_version')
        need(pending['realExecutionAuthorized'] is False and pending['failureCount'] == 2 and
             pending['miningComplete'] is False and pending['m1Complete'] is False, 'pending_boundary')
        need(state['status'] == 'awaiting_persistence' and state.get('successCheckpoint') is None and
             state.get('persistence') is None, 'pending_state_invalid')
        finish = runner['phases']['finish']
        need(canonical(finish['notes']['原生待审导出']) == canonical(pending), 'pending_runner_mismatch')
        metadata, request = pending['metadata'], state['request']
        need(metadata['version'] == 1 and metadata['scenario'] == runner['scenario'] == 'xh12_growth' and
             metadata['id'] == runner['run_id'] == request['runId'] and
             metadata['worldName'] == runner['world'] and
             metadata['worldBeforeSha256'] == runner['world_before_sha256'] == request['worldSha256'] and
             metadata['sourceSha256'] == request['sourceSha256'] == P20_SOURCE_SHA256, 'pending_metadata_binding')
        need(set(metadata['dependencies']) == set(DEPENDENCIES) and all(
             sha(ROOT / name) == checksum for name, checksum in metadata['dependencies'].items()), 'dependency_changed')
        terminal = runner['terminal_status']
        need(terminal['version'] == 1 and terminal['run_id'] == request['runId'] and
             terminal['state'] == 'awaiting_persistence' and terminal.get('failure') is None and
             type(terminal['sequence']) is int and terminal['sequence'] >= 0, 'pending_terminal_status')
        receipt = runner['process_exit']
        need(receipt['stopped'] is True and type(receipt['returncode']) is int and receipt['returncode'] == 0,
             'process_not_cleanly_stopped')
        need(pid_absent(receipt['pid']), 'process_still_alive')
        need(isinstance(runner.get('kept_world'), str) and runner['kept_world'], 'kept_world_missing')
        world = Path(runner['kept_world']).resolve()
        # 完整原生栈(含damage和组件patch)必须与阶段一完整玩家NBT逐槽同型同值。
        expected = nbtlib.parse_nbt(pending['expectedPlayerSnbt'])
        need(isinstance(expected, nbtlib.Compound), 'pending_player_tag')
        stacks = {}
        for stack in expected['Inventory']:
            slot = int(stack['Slot']); slot = {100: 36, 101: 37, 102: 38, 103: 39, -106: 40}.get(slot, slot)
            need(0 <= slot <= 40 and slot not in stacks, 'pending_inventory_slot')
            stacks[slot] = copy.deepcopy(stack); stacks[slot].pop('Slot')
        exported = pending['nativeStacks']
        need(isinstance(exported, list) and len(exported) == len(stacks), 'pending_stacks_missing')
        seen = set()
        for entry in exported:
            slot = entry['slot']
            need(type(slot) is int and slot in stacks and slot not in seen, 'pending_stack_slot')
            need(snbt_same(stacks[slot], nbtlib.parse_nbt(entry['snbt'])), 'pending_stack_mismatch')
            seen.add(slot)
        files = world_files(world)
        bundle = {'version': PROFILE_VERSION, 'state': state, 'preflight': pending['preflight'],
                  'runnerSha256': sha(runner_path), 'worldName': metadata['worldName'],
                  'expectedPlayerSnbt': pending['expectedPlayerSnbt'],
                  'expectedWorldIdentitySnbt': pending['expectedWorldIdentitySnbt'],
                  'dependencies': metadata['dependencies'], 'worldFiles': files, 'worldAfterSha256': tree_hash(files)}
        return audit(bundle, world, runner_path)
    except Exception as error:
        refused['firstCause'] = {'kind': 'unknown', 'reason': str(error) or type(error).__name__}
        return refused

def write_report(output, result, world):
    output, world = Path(output).resolve(), Path(world).resolve()
    allowed_tmp = Path(tempfile.gettempdir()).resolve()
    report_dir = (ROOT / 'tools/reports/p20/p1').resolve()
    need(not output.is_relative_to(world), 'output_inside_world')
    need(output.is_relative_to(allowed_tmp) or (output.parent == report_dir and output.name.startswith('采掘安全持久化')), 'output_not_independent')
    with output.open('x') as f:  # 只新建，禁止覆盖既有证据或真实断点。
        json.dump(result, f, ensure_ascii=False, indent=2);f.write('\n')

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--bundle', type=Path, required=True);ap.add_argument('--world', type=Path, required=True)
    ap.add_argument('--runner-report', type=Path, required=True);ap.add_argument('--output', type=Path, required=True)
    args = ap.parse_args()
    result = audit(json.loads(args.bundle.read_text()), args.world, args.runner_report)
    write_report(args.output, result, args.world)
    print(json.dumps({'status': result['status'], 'firstCause': result['firstCause'], 'output': str(args.output)}, ensure_ascii=False))
    raise SystemExit(0 if result['status'] == 'local_complete' else 1)

if __name__ == '__main__':
    main()
