#!/usr/bin/env python3
"""H6 只读生成器：从《璃花镜3》主城 region 读出每块房产范围内的「原建筑」方块，写成位图。

用法：python3 tools/scripts/hub_plot_mask.py [region目录] [plots配置] [输出]
默认：ops/hub/lihuajing3/dimension-1.21.1/region、pack/kubejs/config/liandong_hub_plots.json、
      pack/kubejs/config/liandong_hub_plot_mask.json
位图：box=[x0,y0,z0,x1,y1,z1]（含两端），下标 i=((y-y0)*DZ+(z-z0))*DX+(x-x0)，
      第 i 位在字节 i>>3 的第 (i&7) 位（低位在前），1=原建筑不可替换方块，base64 存。
房主只能拆位为 0 的格子（空气、原有可替换格及后放方块）；原建筑不可替换格拆不动。
replaceable 记录原有可替换格的下标和运行时 ID，退房时排除尚未被替换的天然方块。
"""
import base64, glob, json, os, struct, sys, zlib, zipfile

def nbt(buf):
    pos = [0]
    def rd(n):
        p = pos[0]; pos[0] += n; return buf[p:p + n]
    def s():
        return rd(struct.unpack('>H', rd(2))[0]).decode('utf-8', 'replace')
    def pay(t):
        if t == 1: return struct.unpack('>b', rd(1))[0]
        if t == 2: return struct.unpack('>h', rd(2))[0]
        if t == 3: return struct.unpack('>i', rd(4))[0]
        if t == 4: return struct.unpack('>q', rd(8))[0]
        if t == 5: return struct.unpack('>f', rd(4))[0]
        if t == 6: return struct.unpack('>d', rd(8))[0]
        if t == 7: return rd(struct.unpack('>i', rd(4))[0])
        if t == 8: return s()
        if t == 9:
            et = rd(1)[0]; n = struct.unpack('>i', rd(4))[0]
            return [pay(et) for _ in range(n)]
        if t == 10:
            d = {}
            while True:
                tt = rd(1)[0]
                if tt == 0: return d
                k = s(); d[k] = pay(tt)
        if t == 11:
            n = struct.unpack('>i', rd(4))[0]; return struct.unpack('>%di' % n, rd(4 * n))
        if t == 12:
            n = struct.unpack('>i', rd(4))[0]; return struct.unpack('>%dq' % n, rd(8 * n))
        raise ValueError(t)
    t = rd(1)[0]; s(); return pay(t)

def replaceable_ids():
    """从随包原版标签取规则；旧地图 grass 在 1.21 对应 short_grass。"""
    with zipfile.ZipFile("tools/client-test/versions/1.21.1/1.21.1.jar") as jar:
        def resolve(tag):
            values = json.loads(jar.read("data/minecraft/tags/block/" + tag + ".json"))["values"]
            return {x for v in values for x in (resolve(v[11:]) if v.startswith("#minecraft:") else [v])}
        return resolve("replaceable") | {"minecraft:grass"}

def solid_in(regdir, boxes, vegetation=None):
    """返回 {plot_id: set((x,y,z))}，只收 box 内不可替换的非空气方块，可替换格另记 vegetation。"""
    out = {k: set() for k in boxes}
    replaceable = replaceable_ids()
    if vegetation is None: vegetation = {k: {} for k in boxes}
    for f in glob.glob(os.path.join(regdir, 'r.*.mca')):
        data = open(f, 'rb').read()
        for i in range(1024):
            off = int.from_bytes(data[i * 4:i * 4 + 3], 'big')
            if not off: continue
            o = off * 4096
            ln = struct.unpack('>I', data[o:o + 4])[0]
            raw = data[o + 5:o + 4 + ln]
            c = nbt(zlib.decompress(raw) if data[o + 4] == 2 else raw)
            cx, cz = c['xPos'], c['zPos']
            hit = [k for k, b in boxes.items() if b[0] <= cx * 16 + 15 and b[3] >= cx * 16 and b[2] <= cz * 16 + 15 and b[5] >= cz * 16]
            if not hit: continue
            for sec in c.get('sections', []):
                bs = sec.get('block_states')
                if not bs: continue
                pal = [p['Name'] for p in bs['palette']]
                if all(p.endswith(':air') or p.endswith(':cave_air') for p in pal): continue
                sy = sec['Y']; d = bs.get('data')
                bits = max(4, (len(pal) - 1).bit_length()); per = 64 // bits; mask = (1 << bits) - 1
                idx = []
                if d:
                    for v in d:
                        v &= (1 << 64) - 1
                        for k in range(per):
                            idx.append((v >> (k * bits)) & mask)
                            if len(idx) == 4096: break
                        if len(idx) == 4096: break
                else:
                    idx = [0] * 4096
                air = [p.endswith(':air') or p.endswith(':cave_air') for p in pal]
                for n, pi in enumerate(idx):
                    if air[pi]: continue
                    x = cx * 16 + (n & 15); z = cz * 16 + ((n >> 4) & 15); y = sy * 16 + (n >> 8)
                    for k in hit:
                        b = boxes[k]
                        if b[0] <= x <= b[3] and b[1] <= y <= b[4] and b[2] <= z <= b[5]:
                            if pal[pi] in replaceable:
                                vegetation[k][(x, y, z)] = 'minecraft:short_grass' if pal[pi] == 'minecraft:grass' else pal[pi]
                            else: out[k].add((x, y, z))
    return out

def main():
    regdir = sys.argv[1] if len(sys.argv) > 1 else 'ops/hub/lihuajing3/dimension-1.21.1/region'
    cfgp = sys.argv[2] if len(sys.argv) > 2 else 'pack/kubejs/config/liandong_hub_plots.json'
    outp = sys.argv[3] if len(sys.argv) > 3 else 'pack/kubejs/config/liandong_hub_plot_mask.json'
    plots = json.load(open(cfgp, encoding='utf-8'))['plots']
    boxes = {p['id']: p['box'] for p in plots}
    vegetation = {k: {} for k in boxes}
    solid = solid_in(regdir, boxes, vegetation)
    res = {'_说明': 'hub_plot_mask.py 生成，勿手改；位为1=原建筑方块，房主拆不动。', 'plots': {}}
    for k, b in boxes.items():
        dx, dy, dz = b[3] - b[0] + 1, b[4] - b[1] + 1, b[5] - b[2] + 1
        buf = bytearray((dx * dy * dz + 7) // 8)
        for (x, y, z) in solid[k]:
            i = ((y - b[1]) * dz + (z - b[2])) * dx + (x - b[0])
            buf[i >> 3] |= 1 << (i & 7)
        res['plots'][k] = {'box': b, 'count': len(solid[k]), 'replaceable': {str(((y-b[1])*dz+(z-b[2]))*dx+(x-b[0])): name for (x,y,z), name in vegetation[k].items()}, 'bits': base64.b64encode(bytes(buf)).decode()}
        print(k, '范围格', dx * dy * dz, '原建筑', len(solid[k]))
    json.dump(res, open(outp, 'w', encoding='utf-8'), ensure_ascii=False, indent=1)
    print('写出', outp, os.path.getsize(outp), '字节')

if __name__ == '__main__':
    main()
