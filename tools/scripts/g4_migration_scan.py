#!/usr/bin/env python3
"""G4迁移只读快照。--pull 只用ssh的find/tar/sha256sum读取线上；只写本机。

复用week1_stats的NBT解析。扫描所有玩家、末影箱/Curios/嵌套背包、统计/进度、团队领地
完整区块（方块调色板/容器/实体，含AE2物品组件、Mek多方块、蜂箱）并给团队成员合并。
快照保留逐ID证据，G2/G5定锁表后复核floor；本工具不授权发布、不写任何玩家数据。
"""
import argparse
import fnmatch
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import shlex
import struct
import subprocess
import tarfile
import tempfile
import uuid
import zlib
from datetime import datetime
from week1_stats import _payload, _name, read_nbt

ROOT = Path(__file__).resolve().parents[2]
REPORT = ROOT / 'tools/reports/g4/迁移只读扫描.json'
REMOTE_ROOT = '/opt/minecraft/server'
UUID = r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}'
PULL_WARNINGS = []
IDENT = re.compile(r'^[a-z0-9_.-]+:[a-z0-9_./-]+$')


def map_existing():
    """按数据规则重算现有报告的永久下限；不连接线上，绝不自动置 ready。"""
    report = json.loads(REPORT.read_text())
    rules_path = ROOT / 'pack/kubejs/config/liandong_level_migration_rules.json'
    rules = json.loads(rules_path.read_text())
    target = ROOT / 'pack/kubejs/config/liandong_level_migration.json'
    config = json.loads(target.read_text())
    directions = list(json.loads((ROOT / 'pack/kubejs/config/liandong_level.json').read_text())['directions'])
    evidence, results = {}, {}
    def requirements(ids):
        floor, dirs, hits = 0, dict.fromkeys(directions, 0), []
        for ident in sorted(set(ids)):
            matched = [r for r in rules['items'] if any(fnmatch.fnmatchcase(ident, pat) for pat in r['ids'])]
            row = {'stage': max([r['stage'] for r in matched] or [0]),
                   'directions': {d: max([r.get('directions', {}).get(d, 0) for r in matched] or [0]) for d in directions},
                   '依据': [r['依据'] for r in matched] or ['当前05/06未指定锁的资源、基础物品、装饰、生物或元数据；不因模组首见阶授予权限，G2/G5新锁必须复核']}
            evidence[ident] = row
            floor = max(floor, row['stage'])
            for d in directions:
                dirs[d] = max(dirs[d], row['directions'][d])
            if matched:
                hits.append(ident)
        return floor, dirs, hits
    team_floors = {}
    for tid, team in report['teams'].items():
        stage, dirs, hits = requirements(team['ids'])
        team_floors[tid] = {'stage_floor': stage, 'dir_floor': dirs, '依据ID': hits, 'members': team['members']}
    for pid, p in report['players'].items():
        stage, dirs, hits = requirements(p['ids'] + p['shared_ids'])
        extra = []
        for r in rules['advancements']:
            if r['id'] in p['advancements_done']:
                stage = max(stage, r['stage']); extra.append(r['id'])
        # 世界等级已经选择过的能力也保留；不把根进度或普通资源当作维度通行证。
        stage = max(stage, rules['world_tiers'].get(p['world_tier'], 0))
        for tid in p['team_ids']:
            shared = team_floors[tid]
            stage = max(stage, shared['stage_floor'])
            for d in directions:
                dirs[d] = max(dirs[d], shared['dir_floor'][d])
        old = config['players'].get(pid, {})
        row = {'old_level': max(p['old_level'], old.get('old_level', 0)),
               'stage_floor': max(stage, old.get('stage_floor', 0)),
               'dir_floor': {d: max(dirs[d], old.get('dir_floor', {}).get(d, 0)) for d in directions}}
        config['players'][pid] = row
        results[pid] = dict(row, name=p['name'], 依据ID=hits, 维度进度=extra, 世界等级=p['world_tier'], 团队=p['team_ids'])
    config['ready'] = False
    config['scan_time'] = report['时间']
    config['说明'] = '已按05/06现存机器及顶端装备需求映射；未命中不按模组首见阶升级。G2/G5最终锁表、AE2组件原生抽查及发布停服快照未完成，禁止应用。'
    target.write_text(json.dumps(config, ensure_ascii=False, indent=2) + '\n')
    out = {'证据等级': '静（Codex按05/06设计需求映射，非玩家反馈）', 'ready': False,
           '扫描时间': report['时间'], '规则文件': str(rules_path.relative_to(ROOT)),
           '规则SHA256': hashlib.sha256(rules_path.read_bytes()).hexdigest(),
           '说明': '逐ID保留依据；不匹配的天然矿/基础物品/元数据不授高阶。未覆盖将来的锁，G2/G5必须做差集。',
           '缺口': report['缺口'], 'players': results, 'teams': team_floors, 'ids': evidence}
    (REPORT.parent / '迁移权限映射.json').write_text(json.dumps(out, ensure_ascii=False, indent=2) + '\n')
    print('迁移权限映射：%d玩家、%d个ID；ready:false；未改线上' % (len(results), len(evidence)))
    for p in results.values():
        print('  %s：旧等级%d，保留阶%d，方向%s' % (p['name'], p['old_level'], p['stage_floor'], p['dir_floor']))


def ssh(command, data=None):
    return subprocess.check_output(['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', 'mc-node', command], input=data)


def fetch(paths, dest):
    if not paths:
        return
    result = subprocess.run(['ssh', '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=8', 'mc-node', 'cd ' + REMOTE_ROOT + ' && tar -czf - -T -'], input=('\n'.join(paths) + '\n').encode(), stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    messages = result.stderr.decode().splitlines()
    if result.returncode and not (result.returncode == 1 and messages and all('file changed as we read it' in x for x in messages)):
        raise RuntimeError('快照拉取失败：' + result.stderr.decode())
    PULL_WARNINGS.extend(messages)
    raw = result.stdout
    with tarfile.open(fileobj=io.BytesIO(raw), mode='r:gz') as tar:
        if any(p.name.startswith('/') or '..' in Path(p.name).parts or not p.isfile() for p in tar.getmembers()):
            raise ValueError('只接受清单内的普通相对文件')
        tar.extractall(dest)


def claims_and_members(root):
    teams = {}
    for p in sorted((root / 'world/ftbchunks').glob('*.snbt')):
        body = p.read_text().split('member_data:')[0]
        chunks, dimension = [], None
        for line in body.splitlines():
            match = re.search(r'"([a-z0-9_]+:[a-z0-9_/]+)":\s*\[', line)
            if match:
                dimension = match[1]
            coords = re.search(r'\{ x: (-?\d+), z: (-?\d+)', line)
            if coords:
                if dimension is None:
                    raise ValueError('领地维度无法识别：' + p.name)
                chunks.append((dimension, int(coords[1]), int(coords[2])))
        party = root / 'world/ftbteams/party' / p.name
        if party.exists():
            text = party.read_text()
            ranks = text.split('ranks: {', 1)[1].split('}', 1)[0]
            members = re.findall('(' + UUID + r'):\s*"(?:owner|member|officer)"', ranks)
            if not members:
                raise ValueError('团队成员无法识别：' + p.name)
        else:
            members = [p.stem]
        teams[p.stem] = {'members': members, 'chunks': chunks}
    return teams


def region_path(dimension, x, z):
    if dimension == 'minecraft:overworld':
        parent = Path('world')
    elif dimension in ('minecraft:the_nether', 'minecraft:the_end'):
        parent = Path('world') / ('DIM-1' if dimension.endswith('nether') else 'DIM1')
    else:
        ns, tail = dimension.split(':', 1)
        parent = Path('world/dimensions') / ns / tail
    return parent / 'region' / ('r.%d.%d.mca' % (x // 32, z // 32))


def chunk(root, dimension, x, z, entities=False):
    relative = region_path(dimension, x, z)
    if entities:
        relative = relative.parent.parent / 'entities' / relative.name
    path = root / relative
    with path.open('rb') as f:
        f.seek(4 * ((x % 32) + 32 * (z % 32)))
        location = f.read(4)
        offset = int.from_bytes(location[:3], 'big') * 4096
        if not offset:
            raise ValueError('领地区块未落盘：%s %s %s' % (dimension, x, z))
        f.seek(offset)
        size = int.from_bytes(f.read(4), 'big')
        compression = f.read(1)[0]
        if compression & 128:
            # 超大区块外置文件必须明确读取，不能当空区块。
            raw = (path.parent / ('c.%d.%d.mcc' % (x, z))).read_bytes()
            compression &= 127
        else:
            raw = f.read(size - 1)
        if compression == 2:
            raw = zlib.decompress(raw)
        elif compression == 1:
            raw = gzip.decompress(raw)
        elif compression != 3:
            raise ValueError('未支持的区块压缩：' + str(compression))
    _, pos = _name(raw, 1)
    return _payload(raw, pos, raw[0])[0]


def int_uuid(values):
    return str(uuid.UUID(int=int.from_bytes(struct.pack('>4i', *values), 'big')))


def strings(value):
    # 只读真实物品栈/方块状态/实体的ID字段；配方书里同名配方不代表拥有物品。
    if isinstance(value, dict):
        for k, v in value.items():
            if k in ('id', 'Name', 'item', 'itemId') and isinstance(v, str):
                yield v
            if isinstance(v, (dict, list)):
                yield from strings(v)
    elif isinstance(value, list):
        for v in value:
            if isinstance(v, (dict, list)):
                yield from strings(v)


def backpack_refs(value):
    if isinstance(value, dict):
        for k, v in value.items():
            if k == 'sophisticatedcore:storage_uuid' and isinstance(v, list) and len(v) == 4:
                yield int_uuid(v)
            else:
                yield from backpack_refs(v)
    elif isinstance(value, list):
        for v in value:
            if isinstance(v, (dict, list)):
                yield from backpack_refs(v)


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--root', type=Path, help='已有本地只读快照目录')
    ap.add_argument('--pull', action='store_true', help='只读拉取线上后扫描')
    ap.add_argument('--map-existing', action='store_true', help='只按已有报告和配置规则映射下限，不连接线上')
    args = ap.parse_args()
    if args.map_existing:
        if args.pull or args.root:
            ap.error('--map-existing 不和拉取/扫描混用')
        map_existing()
        return 0
    if args.pull:
        root = Path(tempfile.mkdtemp(prefix='minecraft-g4-'))
        command = "cd " + REMOTE_ROOT + " && { find world/playerdata world/stats world/advancements world/ftbteams world/ftbchunks -type f; printf '%s\\n' world/data/puffish_skills.dat world/data/scoreboard.dat world/data/sophisticatedbackpacks.dat usercache.json release.json; }"
        paths = ssh(command).decode().splitlines()
        before = ssh('cd ' + REMOTE_ROOT + " && xargs -d '\\n' sha256sum", ('\n'.join(paths) + '\n').encode()).decode()
        fetch(paths, root)
    elif args.root:
        root = args.root
        paths, before = [], None
    else:
        ap.error('指定--pull或--root')
    teams = claims_and_members(root)
    regions = sorted({str(region_path(*c)) for t in teams.values() for c in t['chunks']})
    if args.pull:
        # 所有领地涉及的region，按文件取证；解析只读被声明的区块。
        fetch(regions, root)
        candidates = [str(Path(p).parent.parent / 'entities' / Path(p).name) for p in regions]
        for t in teams.values():
            for dim, x, z in t['chunks']:
                parent = region_path(dim, x, z).parent
                candidates.extend([str(parent / ('c.%d.%d.mcc' % (x, z))), str(parent.parent / 'entities' / ('c.%d.%d.mcc' % (x, z)))])
        candidates = sorted(set(candidates))
        # 未生成的实体region不必存在；已有的必须读取。
        existing = ssh('cd ' + REMOTE_ROOT + ' && for p in ' + ' '.join(shlex.quote(x) for x in candidates) + '; do if [ -f \"$p\" ]; then printf \"%s\\n\" \"$p\"; fi; done').decode().splitlines() if candidates else []
        fetch(existing, root)
        after = ssh('cd ' + REMOTE_ROOT + " && xargs -d '\\n' sha256sum", ('\n'.join(paths) + '\n').encode()).decode()
    else:
        after = None
    registry = json.loads((ROOT / 'tools/reports/registry/snapshot.json').read_text())['registries']
    valid = set(registry['items']) | set(registry['blocks']) | set(registry['entities'])
    backpacks = read_nbt(root / 'world/data/sophisticatedbackpacks.dat')['data']['backpackContents']
    backmap = {int_uuid(b['uuid']): b['contents'] for b in backpacks}
    errors = []

    def scan(tree):
        ids = {s for s in strings(tree) if IDENT.fullmatch(s)}
        visited, pending = set(), list(backpack_refs(tree))
        while pending:
            key = pending.pop()
            if key in visited:
                continue
            visited.add(key)
            if key not in backmap:
                errors.append('背包UUID缺存储：' + key)
                continue
            ids.update(s for s in strings(backmap[key]) if IDENT.fullmatch(s))
            pending.extend(backpack_refs(backmap[key]))
        return sorted(ids)

    users = {x['uuid']: x['name'] for x in json.loads((root / 'usercache.json').read_text())}
    scores = {x['Name']: x['Score'] for x in read_nbt(root / 'world/data/scoreboard.dat')['data']['PlayerScores'] if x['Objective'] == 'ld_level'}
    skilldata = read_nbt(root / 'world/data/puffish_skills.dat')['data']['players']
    players = {}
    for path in sorted((root / 'world/playerdata').glob('*.dat')):
        pid = path.stem
        if not re.fullmatch(UUID, pid):
            continue
        tree = read_nbt(path)
        statpath, advpath = root / 'world/stats' / (pid + '.json'), root / 'world/advancements' / (pid + '.json')
        stats = json.loads(statpath.read_text()) if statpath.exists() else None
        advs = json.loads(advpath.read_text()) if advpath.exists() else None
        if stats is None or advs is None:
            errors.append('玩家统计/进度缺文件：' + pid)
        pdata = tree.get('KubeJSPersistentData', {})
        players[pid] = {'name': users.get(pid, pid), 'old_level': scores.get(users.get(pid, ''), 0),
                        'claimed': pdata.get('liandong_level_claimed', 0), 'ids': scan({'Inventory': tree.get('Inventory', []), 'EnderItems': tree.get('EnderItems', []), 'attachments': tree.get('neoforge:attachments', {})}),
                        'world_tier': tree.get('neoforge:attachments', {}).get('apotheosis:world_tier'),
                        'skills': skilldata.get(pid, {}).get('categories', {}),
                        'collections_claimed': pdata.get('liandong_col_claimed', {}),
                        'kills': (stats or {}).get('stats', {}).get('minecraft:killed', {}),
                        'advancements_done': sorted(k for k, v in (advs or {}).items() if isinstance(v, dict) and v.get('done')),
                        'shared_ids': [], 'team_ids': []}
    for tid, team in teams.items():
        ids, summaries = set(), []
        for c in team['chunks']:
            try:
                tree = chunk(root, *c)
                found = scan(tree)
                entitypath = region_path(*c)
                entitypath = root / entitypath.parent.parent / 'entities' / entitypath.name
                if entitypath.exists():
                    try:
                        found = sorted(set(found) | set(scan(chunk(root, *c, entities=True))))
                    except ValueError as exc:
                        if '未落盘' not in str(exc):
                            raise
                ids.update(found)
                # 区块内实体含资源蜂/背包载具，和方块实体容器同样归团队。
                summaries.append({'dimension': c[0], 'x': c[1], 'z': c[2], 'id_count': len(found)})
            except Exception as exc:
                errors.append('区块扫描失败：%s %s' % (c, exc))
        team['ids'], team['chunk_evidence'] = sorted(ids), summaries
        for member in team['members']:
            if member in players:
                players[member]['shared_ids'] = sorted(set(players[member]['shared_ids']) | ids)
                players[member]['team_ids'].append(tid)
    # 运行中快照不具有停服原子性；floor须和G2/G5最终需求映射复核，明确不标ready。
    file_hashes = {str(p.relative_to(root)): hashlib.sha256(p.read_bytes()).hexdigest() for p in root.rglob('*') if p.is_file()}
    report = {'证据等级': '静（线上文件只读）', '时间': datetime.now().astimezone().isoformat(),
              '线上改动': False, '线上版本': json.loads((root / 'release.json').read_text()).get('version'),
              '元数据拉取前后SHA一致': before == after if before is not None else None,
              '原子性': '运行中只读，发布停服后必须重取；前后变化仅记录，不擅自停服',
              '拉取期间变化': PULL_WARNINGS, '缺口': errors + ['G2/G5锁表未定稿，stage_floor/dir_floor逐ID映射待复核', '运行中快照不能代替发布前停服快照；AE2字节编码组件尚需复核'],
              'players': players, 'teams': teams, '未登记候选ID': sorted({s for v in players.values() for s in v['ids'] + v['shared_ids'] if s not in valid}), 'SHA256': file_hashes}
    REPORT.parent.mkdir(parents=True, exist_ok=True)
    REPORT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print('迁移只读扫描：%d玩家、%d团队、%d领地区块、%d个region；解析问题%d；未授权迁移/发布' % (len(players), len(teams), sum(len(t['chunks']) for t in teams.values()), len(regions), len(errors)))
    print('结论：' + str(REPORT.relative_to(ROOT)))
    if args.pull:
        import shutil
        shutil.rmtree(root)  # 本机临时快照；结论保留逐ID和SHA，不保留玩家原始NBT。
    return 1 if errors else 0


if __name__ == '__main__':
    raise SystemExit(main())
