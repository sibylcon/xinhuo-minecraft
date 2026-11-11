#!/usr/bin/env python3
"""O11 世界边界只读扫描。

两种用法：
  远端扫描（只读，不写任何文件，结果走 stdout）：
    ssh mc-node 'nice -n 19 ionice -c3 python3 - scan' < tools/scripts/o11_boundary_scan.py > 本地/scan.jsonl
  本地汇总（读 scan.jsonl + 拷回的 ftbchunks/、playerdata/）：
    python3 tools/scripts/o11_boundary_scan.py summarize <scan.jsonl> <拷回目录> <输出 边界.json>

筛选思路：区域头里每个区块有「最后保存时间」。预生成那几小时存下的区块之后没再被存过，
说明玩家没在那里改过东西，跳过；其余区块解压，读 InhabitedTime（玩家在附近累计 tick）和方块实体。
"""
import gzip
import io
import json
import os
import struct
import sys
import time
import zlib

W = '/opt/minecraft/server/world'
DIMS = {
    'minecraft:overworld': 'region',
    'minecraft:the_nether': 'DIM-1/region',
    'minecraft:the_end': 'DIM1/region',
    'twilightforest:twilight_forest': 'dimensions/twilightforest/twilight_forest/region',
    'undergarden:undergarden': 'dimensions/undergarden/undergarden/region',
}
# 预生成窗口（本地时间，含首尾小时），由区域头时间直方图定：见 O11 执行记录
PREGEN = {
    'minecraft:overworld': [('2026-10-30 01', '2026-10-30 10')],
    'minecraft:the_nether': [('2026-11-01 22', '2026-11-01 22')],
    'minecraft:the_end': [('2026-11-01 22', '2026-11-01 23')],
    'twilightforest:twilight_forest': [('2026-11-01 22', '2026-11-01 23')],
    'undergarden:undergarden': [('2026-11-01 22', '2026-11-01 23')],
}


# ---------- 最小 NBT 读取 ----------
class R:
    __slots__ = ('b', 'i')

    def __init__(self, b):
        self.b = b
        self.i = 0

    def u(self, fmt, n):
        v = struct.unpack_from(fmt, self.b, self.i)[0]
        self.i += n
        return v

    def s(self):
        n = self.u('>H', 2)
        v = self.b[self.i:self.i + n].decode('utf-8', 'replace')
        self.i += n
        return v


def payload(r, t, keep=True):
    if t == 1: return r.u('>b', 1)
    if t == 2: return r.u('>h', 2)
    if t == 3: return r.u('>i', 4)
    if t == 4: return r.u('>q', 8)
    if t == 5: return r.u('>f', 4)
    if t == 6: return r.u('>d', 8)
    if t == 7:
        n = r.u('>i', 4); r.i += n; return None
    if t == 8: return r.s()
    if t == 9:
        et = r.u('>b', 1); n = r.u('>i', 4)
        if et in (1, 2, 3, 4, 5, 6) and not keep:
            r.i += n * {1: 1, 2: 2, 3: 4, 4: 8, 5: 4, 6: 8}[et]; return None
        return [payload(r, et, keep) for _ in range(n)]
    if t == 10:
        d = {}
        while True:
            ct = r.u('>b', 1)
            if ct == 0: return d
            name = r.s()
            d[name] = payload(r, ct, keep and name not in ('sections', 'Heightmaps', 'structures', 'PostProcessing', 'block_ticks', 'fluid_ticks', 'Items', 'Inventory', 'EnderItems'))
    if t == 11:
        n = r.u('>i', 4)
        if n <= 4:
            v = list(struct.unpack_from('>%di' % n, r.b, r.i)); r.i += 4 * n; return v
        r.i += 4 * n; return None
    if t == 12:
        n = r.u('>i', 4); r.i += 8 * n; return None
    raise ValueError('bad tag %d' % t)


def nbt(b):
    r = R(b)
    t = r.u('>b', 1)
    r.s()
    return payload(r, t)


# ---------- 远端扫描 ----------
def in_pregen(dim, ts):
    h = time.strftime('%Y-%m-%d %H', time.localtime(ts))
    return any(a <= h <= b for a, b in PREGEN[dim])


def scan():
    out = sys.stdout
    for dim, sub in DIMS.items():
        d = os.path.join(W, sub)
        tot = cand = 0
        for fn in sorted(os.listdir(d)):
            if not fn.endswith('.mca'): continue
            _, rx, rz, _ = fn.split('.')
            rx, rz = int(rx), int(rz)
            with open(os.path.join(d, fn), 'rb') as fh:
                data = fh.read(8192)
                if len(data) < 8192: continue
                locs = struct.unpack_from('>1024I', data, 0)
                tss = struct.unpack_from('>1024I', data, 4096)
                if all(not l or in_pregen(dim, t) for l, t in zip(locs, tss)):
                    tot += sum(1 for l in locs if l)
                    continue
                data += fh.read()  # 只在有候选区块时读整个区域文件
            for idx in range(1024):
                loc, ts = locs[idx], tss[idx]
                if not loc: continue
                tot += 1
                if in_pregen(dim, ts): continue
                cand += 1
                cx, cz = rx * 32 + (idx & 31), rz * 32 + (idx >> 5)
                off = (loc >> 8) * 4096
                ln, comp = struct.unpack_from('>IB', data, off)
                raw = data[off + 5: off + 4 + ln]
                if comp & 128:
                    with open(os.path.join(d, 'c.%d.%d.mcc' % (cx, cz)), 'rb') as fh:
                        raw = fh.read()
                    comp &= 127
                try:
                    if comp == 2: raw = zlib.decompress(raw)
                    elif comp == 1: raw = gzip.decompress(raw)
                    elif comp != 3:
                        out.write(json.dumps({'dim': dim, 'cx': cx, 'cz': cz, 'err': 'comp%d' % comp}) + '\n'); continue
                    c = nbt(raw)
                except Exception as e:
                    out.write(json.dumps({'dim': dim, 'cx': cx, 'cz': cz, 'err': repr(e)[:80]}) + '\n'); continue
                inh = c.get('InhabitedTime', 0) or 0
                bes = []
                for be in c.get('block_entities') or []:
                    if not isinstance(be, dict): continue
                    bes.append([be.get('id', '?'), be.get('x'), be.get('y'), be.get('z'), 1 if 'LootTable' in be else 0])
                if inh >= 200 or bes:
                    out.write(json.dumps({'dim': dim, 'cx': cx, 'cz': cz, 'ts': ts, 'inh': inh, 'st': c.get('Status'), 'be': bes}, ensure_ascii=False) + '\n')
        out.write(json.dumps({'dim': dim, 'summary': True, 'chunks': tot, 'candidates': cand}) + '\n')
        out.flush()


# ---------- 本地汇总 ----------
def snbt_chunks(path):
    """从 FTB Chunks 的 snbt 里抠出 {维度: [(x,z,force)]}，不依赖完整 SNBT 解析。"""
    import re
    txt = open(path, encoding='utf-8').read()
    m = re.search(r'\n\tchunks: \{(.*?)\n\t\}', txt, re.S)
    res = {}
    if not m: return res
    for dm in re.finditer(r'"([^"]+)": \[(.*?)\n\t\t\]', m.group(1), re.S):
        lst = []
        for cm in re.finditer(r'\{ x: (-?\d+), z: (-?\d+)([^}]*)\}', dm.group(2)):
            lst.append((int(cm.group(1)), int(cm.group(2)), 'force_loaded' in cm.group(3)))
        res[dm.group(1)] = lst
    return res


# 玩家才会放的方块实体：科技/魔法模组机器与存储；同一结构批量出现的（下界 90 个一组的 create 传动件）
# 在汇总时按「完全相同组合重复出现」剔除，见 NATURAL_ID 与 STRUCT_SIG。
BUILT_NS = {'create', 'ae2', 'mekanism', 'mekanismgenerators', 'ars_nouveau', 'ars_additions', 'sophisticatedstorage',
            'sophisticatedbackpacks', 'fluxnetworks', 'cookingforblockheads', 'touhou_little_maid',
            'createoreexcavation', 'apothic_enchanting', 'create_enchantment_industry', 'createaddition',
            'createdieselgenerators', 'create_connected', 'productivebeesgenesis', 'farmersdelight', 'cold_sweat'}
BUILT_ID = {'minecraft:ender_chest', 'minecraft:enchanting_table', 'minecraft:beacon', 'apotheosis:salvaging_table',
            'productivebees:incubator', 'productivebees:gene_indexer', 'irons_spellbooks:alchemist_cauldron'}
# 天然生成：AE2 陨石、女仆神社、村庄里的收银机
NATURAL_ID = {'ae2:mysterious_cube', 'touhou_little_maid:shrine', 'lightmanscurrency:cash_register'}
NAMES = {'981e103f': 'Tisarion', '6f4bb992': 'tersnake', 'c9f238d9': 'xilo374', '885a9981': 'Dea_KaRuo',
         'bf8d35e7': 'oldoldoldyinbi', '02fa8247': 'oldoldoldyinbi 队（含 tersnake）'}
REGION = 512
MARGIN = 512   # 外扩一个区域文件宽：家能再扩一圈，且大于服务端视距 128 格，玩家站在家边上看不到边界墙
# 建议边界（正方形，原版世界边界只能是正方形）：包住最小边界，再兼顾随机远行和已预生成范围，理由见 tools/reports/o11/结论.md
RECOMMEND = {
    'minecraft:overworld': {'中心': [-1024, 0], '边长': 12288, '可否重置': '否（是家）',
                            '理由': '包住全部建筑＋外扩 512，同时包住 /rtp 圆（出生点 -160,128 半径 4800）与 5000 格预生成方块'},
    'minecraft:the_nether': {'中心': [-1536, -1024], '边长': 8192, '可否重置': '否（有领地与常驻加载）',
                             '理由': '最小正方形；炎魔传送石 (-5028,-2490) 决定西北角，已含 1500 格预生成'},
    'minecraft:the_end': {'中心': [0, 0], '边长': 4096, '可否重置': '否（有领地、常驻加载与传送石）',
                          '理由': '最小矩形 x[-1024,1536) z[-1024,2048) 放进已预生成的 2000 格方块，多留外岛末地城'},
    'twilightforest:twilight_forest': {'中心': [0, 0], '边长': 3072, '可否重置': '可以，整片',
                                       '理由': '预生成后 0 个区块再被保存过：没人进过，无领地无方块实体变化'},
    'undergarden:undergarden': {'中心': [0, 0], '边长': 3072, '可否重置': '可以，整片',
                                '理由': '预生成后 0 个区块再被保存过：没人进过，无领地无方块实体变化'},
}
MAIN_ISLAND = {'minecraft:the_end': (-256, -256, 256, 256)}  # 末地主岛（龙战）必须在界内


def be_built(i):
    return i not in NATURAL_ID and (i in BUILT_ID or i.split(':')[0] in BUILT_NS)


def floor_r(v): return (v // REGION) * REGION
def ceil_r(v): return -((-v) // REGION) * REGION


def summarize(scan_path, copy_dir, out_path):
    import collections, glob, re
    rows = [json.loads(l) for l in open(scan_path, encoding='utf-8') if l.strip()]
    summ = {r['dim']: r for r in rows if r.get('summary')}
    ev = collections.defaultdict(list)       # dim -> [(x, z, 类别, 说明)]
    # 1 领地与常驻加载
    for f in sorted(glob.glob(os.path.join(copy_dir, 'ftbchunks', '*.snbt'))):
        who = NAMES.get(os.path.basename(f)[:8], os.path.basename(f)[:8])
        for dim, lst in snbt_chunks(f).items():
            for x, z, fl in lst:
                for px, pz in ((x * 16, z * 16), (x * 16 + 15, z * 16 + 15)):
                    ev[dim].append((px, pz, '常驻加载' if fl else '领地', who))
    # 2 玩家放的传送石
    wd = nbt(gzip.open(os.path.join(copy_dir, 'data', 'waystones.dat')).read())
    for w in wd['data']['Waystones']:
        if w.get('Origin') == 'PLAYER' and w.get('BlockPos'):
            x, _, z = w['BlockPos']
            ev[w['World']].append((x, z, '玩家传送石', '%s %s' % (w.get('OwnerUsername', ''), w.get('NameV2', '').strip('"'))))
    # 3 玩家位置与重生点
    players = []
    for f in sorted(glob.glob(os.path.join(copy_dir, 'playerdata', '*.dat'))):
        d = nbt(gzip.open(f).read())
        who = NAMES.get(os.path.basename(f)[:8], os.path.basename(f)[:8])
        pos = [round(v) for v in d['Pos']]
        sp = [d.get('SpawnDimension'), d.get('SpawnX'), d.get('SpawnY'), d.get('SpawnZ')]
        players.append({'玩家': who, '最后位置': [d.get('Dimension')] + pos, '重生点': sp,
                        '存档时间': time.strftime('%m-%d %H:%M', time.localtime(os.path.getmtime(f)))})
        ev[d.get('Dimension')].append((pos[0], pos[2], '最后位置', who))
        if sp[0]: ev[sp[0]].append((sp[1], sp[3], '重生点', who))
    # 4 机器/存储（剔除整组重复的天然结构）
    sig = collections.Counter()
    chunk_be = {}
    for r in rows:
        if 'be' not in r: continue
        b = [x for x in r['be'] if be_built(x[0])]
        if b:
            chunk_be[(r['dim'], r['cx'], r['cz'])] = b
    # 天然结构判据：按 128 格聚类，同一维度里「方块实体种类集合」相同的簇出现 ≥3 次＝结构自带（下界 11 处同款 create 传动件）
    pts = collections.defaultdict(list)
    for (dim, cx, cz), b in chunk_be.items():
        pts[dim].extend(b)
    dropped = collections.Counter()
    for dim, lst in pts.items():
        cl = []
        for x in lst:
            for c in cl:
                if abs(c[0] - x[1]) <= 128 and abs(c[1] - x[3]) <= 128:
                    c[2].append(x); break
            else:
                cl.append([x[1], x[3], [x]])
        sig = lambda c: frozenset(y[0] for y in c[2])
        sc = collections.Counter(sig(c) for c in cl if len(c[2]) >= 10)
        for c in cl:
            if len(c[2]) >= 10 and any(sc[k] >= 3 and len(k & sig(c)) >= 0.6 * len(sig(c)) for k in sc):
                dropped[dim] += len(c[2]); continue
            for x in c[2]:
                ev[dim].append((x[1], x[3], '机器存储', x[0]))
    # 5 长时间停留（≥30 分钟）的区块
    for r in rows:
        # 停留≥2 小时才当「生活过的地方」（打地牢、跑图一般 <2 小时），用来兜住没放机器的木屋
        if r.get('inh', 0) >= 144000:
            ev[r['dim']].append((r['cx'] * 16, r['cz'] * 16, '停留≥2时', round(r['inh'] / 72000, 1)))
    # 已知例外：10-29 夜的远点（见结论），只记不纳入
    out = {'生成时间': time.strftime('%Y-%m-%d %H:%M'), '外扩': MARGIN, '取整': REGION, '维度': {}}
    for dim in DIMS:
        e = [p for p in ev.get(dim, []) if not (p[0] > 9000 and p[1] > 14000)]
        far = [p for p in ev.get(dim, []) if (p[0] > 9000 and p[1] > 14000)]
        info = {'区块总数': summ.get(dim, {}).get('chunks'), '预生成后改过的区块': summ.get(dim, {}).get('candidates'),
                '证据计数': dict(collections.Counter(p[2] for p in e)), '剔除的天然结构方块实体': dropped.get(dim, 0)}
        hard = list(e)
        if dim in MAIN_ISLAND:
            x0, z0, x1, z1 = MAIN_ISLAND[dim]
            hard += [(x0, z0, '主岛', ''), (x1, z1, '主岛', '')]
        if e:
            xs = [p[0] for p in e]; zs = [p[1] for p in e]
            info['建筑最远点'] = {'西': min(e, key=lambda p: p[0]), '东': max(e, key=lambda p: p[0]),
                             '北': min(e, key=lambda p: p[1]), '南': max(e, key=lambda p: p[1])}
            bx0, bx1 = floor_r(min(xs + [p[0] for p in hard]) - MARGIN), ceil_r(max(xs + [p[0] for p in hard]) + 1 + MARGIN)
            bz0, bz1 = floor_r(min(zs + [p[1] for p in hard]) - MARGIN), ceil_r(max(zs + [p[1] for p in hard]) + 1 + MARGIN)
            info['最小边界_矩形'] = {'x': [bx0, bx1], 'z': [bz0, bz1], '说明': '左闭右开，全在区域文件边上'}
            side = max(bx1 - bx0, bz1 - bz0)
            cx, cz = (bx0 + bx1) // 2, (bz0 + bz1) // 2
            sx0, sz0 = floor_r(cx - side // 2), floor_r(cz - side // 2)
            info['最小边界_正方形'] = {'中心': [sx0 + side // 2, sz0 + side // 2], '边长': side,
                                 'x': [sx0, sx0 + side], 'z': [sz0, sz0 + side]}
        else:
            info['建筑最远点'] = None
        if far: info['界外远点_不纳入'] = far[:5] + [('…共', len(far))]
        # 领地/常驻加载逐条核对是否在最小矩形内
        if e:
            r_ = info['最小边界_矩形']
            claims = [p for p in e if p[2] in ('领地', '常驻加载')]
            info['领地常驻加载全在界内'] = all(r_['x'][0] <= p[0] < r_['x'][1] and r_['z'][0] <= p[1] < r_['z'][1] for p in claims)
            info['领地常驻加载点数'] = len(claims)
        rc = dict(RECOMMEND[dim])
        h = rc['边长'] // 2
        rc['x'] = [rc['中心'][0] - h, rc['中心'][0] + h]; rc['z'] = [rc['中心'][1] - h, rc['中心'][1] + h]
        rc['在区域边上'] = all(v % REGION == 0 for v in rc['x'] + rc['z'])
        if e:
            m = info['最小边界_矩形']
            rc['包住最小边界'] = rc['x'][0] <= m['x'][0] and m['x'][1] <= rc['x'][1] and rc['z'][0] <= m['z'][0] and m['z'][1] <= rc['z'][1]
        info['建议边界'] = rc
        out['维度'][dim] = info
    out['玩家'] = players
    with open(out_path, 'w', encoding='utf-8') as fh:
        json.dump(out, fh, ensure_ascii=False, indent=1, default=list)
    print(json.dumps({d: {k: v for k, v in i.items() if k in ('建议边界', '领地常驻加载全在界内', '领地常驻加载点数', '证据计数', '剔除的天然结构方块实体')} for d, i in out['维度'].items()}, ensure_ascii=False, indent=1))


if __name__ == '__main__':
    mode = sys.argv[1] if len(sys.argv) > 1 else 'scan'
    if mode == 'scan':
        scan()
    else:
        summarize(*sys.argv[2:5])
