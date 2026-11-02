#!/usr/bin/env python3
"""生成 考题/h可达 与 真值/h可达.json。固定种子，重跑结果一致。solve() 同时用来判分时的基准。"""
import json, random, shutil
from fractions import Fraction as F
from pathlib import Path
HERE = Path(__file__).parent
OUT = HERE.parent / "考题/h可达"
R = random.Random(20261102)
PACKS = ["base", "zeta", "alpha", "overlay", "kit"]   # 加载顺序故意不是字母序


def w(p, name, o):
    f = OUT / "packs" / p / name
    f.parent.mkdir(parents=True, exist_ok=True)
    f.write_text(json.dumps(o, ensure_ascii=False, indent=1))


def r(machine, inputs, outputs, **k):
    d = {"machine": machine, "inputs": inputs, "outputs": outputs, "energy": k.pop("energy", R.choice([0, 10, 25, 40]))}
    d.update(k)
    return d


def I(x, c=1): return {"item": x, "count": c}
def T(x, c=1): return {"tag": x, "count": c}
def O(x, c=1, ch=1): return {"item": x, "count": c, "chance": ch}


def build():
    if OUT.exists():
        for x in OUT.iterdir():
            if x.name != "题目.md":
                shutil.rmtree(x) if x.is_dir() else x.unlink()
    OUT.mkdir(exist_ok=True)
    items = [f"m:i{n:03d}" for n in range(420)]
    machines = [f"m:mach{n}" for n in range(1, 7)]
    trap = [f"t:{x}" for x in ("a1 a2 b1 b2 c1 c2 d1 d2 e1 e2 f1 f2 g1 g2 h1 h2 j1 j2 k1 k2 l1 l2 n1 n2 p1 p2 q1 q2 q3 u1 u2 u3 v1 v2 v3 w1 w2 w3 x1 x2 x3 y1 y2 z1 z2".split())]
    never = ["m:ghost"]  # 不在注册表
    reg = items + machines + trap
    (OUT / "registry.txt").write_text("\n".join(sorted(reg)) + "\n")
    (OUT / "mods.txt").write_text("base\nzeta\nalpha\nkit\n")
    (OUT / "packs").mkdir()
    (OUT / "order.txt").write_text("\n".join(PACKS) + "\n")
    start = {"m:i000": 1, "m:i001": 2, "m:i002": 1.5, "m:i003": 4, "m:i004": 3, "t:a1": 5, "t:q1": 2, "t:u1": 1, "t:x1": 1}
    (OUT / "start.json").write_text(json.dumps(start, indent=1))

    # 标签
    tags = []
    for n in range(24):
        hi = 30 + n * 16
        tags.append(R.sample(items[max(0, hi - 40):hi], R.randint(2, 5)))
        w("base", f"tags/g{n}.json", {"values": tags[n]})
    w("base", "tags/nest_a.json", {"values": ["#g1", "#nest_b", "m:i005"]})
    w("base", "tags/nest_b.json", {"values": ["#g2", "#nest_a"]})          # 互相引用
    w("base", "tags/rep.json", {"values": ["t:b1"]})
    w("zeta", "tags/rep.json", {"values": ["t:b2"]})
    w("overlay", "tags/rep.json", {"replace": True, "values": ["m:i003"]})   # 清掉 b1 b2
    w("kit", "tags/rep.json", {"values": ["t:c1"]})                          # 替换之后再并入
    w("base", "tags/opt.json", {"values": ["t:d1", {"id": "m:ghost", "required": False}]})
    w("base", "tags/broken.json", {"values": ["t:d2"]})
    w("alpha", "tags/broken.json", {"values": ["t:e1", "m:ghost"]})          # 必需条目缺失，只作废这份
    w("base", "tags/void.json", {"values": [{"id": "m:ghost", "required": False}]})

    # 主体：分层 DAG。第一条配方只用已保证可得的料，之后的备选可能走不通
    n = 0
    ok = items[:5]
    for i in range(5, 420):
        for alt in range(R.choice([1, 1, 2, 3])):
            pool = ok[-60:] if alt == 0 else items[max(0, i - 60):i]
            inp = []
            for _k in range(R.choice([1, 2, 2, 3])):
                if R.random() < .25:
                    good = [t for t in range(24) if (set(tags[t]) & set(ok) if alt == 0 else all(int(x[3:]) < i for x in tags[t]))]
                    if good:
                        inp.append(T(f"#g{R.choice(good)}", R.randint(1, 3)))
                        continue
                inp.append(I(R.choice(pool), R.randint(1, 4)))
            usable = machines[:i // 70]
            d = r(R.choice(["hand"] + usable), inp, [O(items[i], R.randint(1, 3), R.choice([1, 1, 1, .5, .25]))])
            if R.random() < .35:
                d["min_stage"] = min(6, i // 70 + R.randint(0, 1))
            if alt and R.random() < .2:
                d["catalysts"] = [I(items[R.randrange(0, 420)])]
            if alt and R.random() < .15:
                d["min_stage"] = 0
            n += 1
            w(R.choice(["base", "base", "zeta", "alpha"]), f"recipes/r{n}.json", d)
        ok.append(items[i])
    for k, mc in enumerate(machines):
        w("base", f"recipes/mach{k}.json", r("hand", [I(items[10 + k * 60], 2), I(items[20 + k * 50])], [O(mc)], min_stage=k + 1))
    # 回环（不净增，且让不动点不能一次扫完）
    for k in range(40):
        a, b = R.randrange(5, 400), R.randrange(5, 400)
        if a < b:
            a, b = b, a
        w("zeta", f"recipes/loop{k}.json", r("hand", [I(items[a], 4)], [O(items[b], 1)]))

    # 陷阱
    w("base", "recipes/t_over.json", r("hand", [I("t:a1")], [O("t:a2")]))
    w("alpha", "recipes/t_over.json", r("hand", [I("t:a1")], [O("t:b1")], conditions=[{"type": "mod_loaded", "mod": "nope"}]))  # 条件不过：两个都没了
    w("base", "recipes/t_ord.json", r("hand", [I("t:a1")], [O("t:c2")]))
    w("alpha", "recipes/t_ord.json", r("hand", [I("t:a1")], [O("t:e2")]))     # alpha 晚于 zeta，早于 overlay
    w("zeta", "recipes/t_ord2.json", r("hand", [I("t:a1")], [O("t:f1")]))
    w("alpha", "recipes/t_ord2.json", r("hand", [I("t:a1")], [O("t:f2")]))
    w("base", "recipes/t_dis.json", r("hand", [I("t:a1")], [O("t:g1")]))
    w("overlay", "recipes/t_dis.json", {"disabled": True})
    w("base", "recipes/t_cond.json", r("hand", [I("t:a1")], [O("t:g2")], conditions=[{"type": "or", "values": [{"type": "mod_loaded", "mod": "nope"}, {"type": "not", "value": {"type": "mod_loaded", "mod": "nope2"}}]}]))
    w("base", "recipes/t_tag1.json", r("hand", [T("#rep")], [O("t:h1")]))     # rep 有 i003、c1
    w("base", "recipes/t_tag2.json", r("hand", [T("#void")], [O("t:h2")]))    # 空标签不能做
    w("base", "recipes/t_tag3.json", r("hand", [I("t:a1")], [O("t:d1")]))
    w("base", "recipes/t_tag4.json", r("hand", [T("#opt")], [O("t:j1")]))
    w("base", "recipes/t_tag5.json", r("hand", [T("#broken")], [O("t:j2")]))  # 只有 d2（不可得）
    w("base", "recipes/t_bad.json", r("hand", [I("t:a1")], [O("t:k1"), O("m:ghost")]))   # 产出不存在：整条无效
    w("base", "recipes/t_ch0.json", r("hand", [I("t:a1")], [O("t:k2", 1, 0), O("t:l1", 1, .01)]))
    w("base", "recipes/t_boot.json", r("hand", [I("t:a1")], [O("t:l2")], catalysts=[I("t:l2")]))    # 催化剂要它自己
    w("base", "recipes/t_boot2.json", r("hand", [I("t:a1")], [O("t:n1")], catalysts=[I("t:n2")]))
    w("base", "recipes/t_boot3.json", r("hand", [I("t:a1")], [O("t:n2")], catalysts=[I("t:n1")]))   # 互为催化
    w("base", "recipes/t_rm.json", r("hand", [I("t:a1")], [O("t:p1"), O("m:i001")]))
    w("base", "recipes/t_rm2.json", r("hand", [I("t:a1")], [O("t:p2")]))
    (OUT / "removals.json").write_text(json.dumps({"ids": ["t_rm2"], "outputs": ["t:p1"], "keep_ids": []}, indent=1))
    # 增殖：u 三件恰好 1 倍（不算）；v 环净增；w 环净增但靠概率才小于 1；x 走标签
    w("base", "recipes/g_u1.json", r("hand", [I("t:u1", 2)], [O("t:u2")], energy=0))
    w("base", "recipes/g_u2.json", r("hand", [I("t:u2")], [O("t:u3", 3)], energy=0))
    w("base", "recipes/g_u3.json", r("hand", [I("t:u3", 3)], [O("t:u1", 2)], energy=0))
    w("base", "recipes/g_v0.json", r("hand", [I("t:u1")], [O("t:v1")], energy=5))
    w("base", "recipes/g_v1.json", r("hand", [I("t:v1", 2)], [O("t:v2", 3)], energy=0))
    w("base", "recipes/g_v2.json", r("hand", [I("t:v2")], [O("t:v3", 2)], energy=0))
    w("base", "recipes/g_v3.json", r("hand", [I("t:v3", 3)], [O("t:v1", 2)], energy=0))        # 4/3 倍
    w("base", "recipes/g_w0.json", r("hand", [I("t:u1")], [O("t:w1")], energy=5))
    w("base", "recipes/g_w1.json", r("hand", [I("t:w1")], [O("t:w2", 2, .5)], energy=0))
    w("base", "recipes/g_w2.json", r("hand", [I("t:w2")], [O("t:w3", 4, .25)], energy=0))
    w("base", "recipes/g_w3.json", r("hand", [I("t:w3")], [O("t:w1", 1)], energy=0))           # 恰好 1 倍
    w("base", "recipes/g_w4.json", r("hand", [I("t:w3"), I("t:u1")], [O("t:w1", 9)], energy=0))  # 双输入不进增殖判断
    (OUT / "packs/base/tags").joinpath("xt.json").write_text(json.dumps({"values": ["t:x1", "t:x2"]}))
    w("base", "recipes/g_x1.json", r("hand", [T("#xt")], [O("t:x3", 3)], energy=0))
    w("base", "recipes/g_x2.json", r("hand", [I("t:x3", 2)], [O("t:x2")], energy=0))           # x2→x3→x2 1.5 倍
    w("base", "recipes/g_x3.json", r("hand", [I("t:x3", 2)], [O("t:y1"), O("t:y2")], energy=7))
    w("base", "recipes/g_z1.json", r("hand", [I("t:z1")], [O("t:z2", 2)], energy=0))           # z 不可得，其环不算
    w("base", "recipes/g_z2.json", r("hand", [I("t:z2")], [O("t:z1", 2)], energy=0))
    w("base", "recipes/g_q1.json", r("m:mach1", [I("t:q1")], [O("t:q2")], energy=100))
    w("base", "recipes/g_q2.json", r("hand", [I("t:q2")], [O("t:q3", 4, .5)], energy=0, min_stage=4))
    w("zeta", "recipes/g_q3.json", r("hand", [I("t:q1", 9)], [O("t:q3")], energy=0))           # 贵但阶段低
    return reg, start


def load():
    reg = set((OUT / "registry.txt").read_text().split())
    mods = set((OUT / "mods.txt").read_text().split())
    order = (OUT / "order.txt").read_text().split()
    start = json.loads((OUT / "start.json").read_text())
    rm = json.loads((OUT / "removals.json").read_text())

    def cond(c):
        t = c["type"]
        return c["mod"] in mods if t == "mod_loaded" else not cond(c["value"]) if t == "not" else \
            all(map(cond, c["values"])) if t == "and" else any(map(cond, c["values"]))
    rec, tags = {}, {}
    for p in order:
        for f in sorted((OUT / "packs" / p / "tags").glob("*.json")) if (OUT / "packs" / p / "tags").exists() else []:
            j = json.loads(f.read_text())
            good = True
            for v in j["values"]:
                req = not isinstance(v, dict) or v.get("required", True)
                v = v if isinstance(v, str) else v["id"]
                if not v.startswith("#") and v not in reg and req:
                    good = False
            if not good:
                continue
            if j.get("replace"):
                tags[f.stem] = []
            tags.setdefault(f.stem, []).extend(j["values"])
        for f in sorted((OUT / "packs" / p / "recipes").glob("*.json")) if (OUT / "packs" / p / "recipes").exists() else []:
            rec[f.stem] = json.loads(f.read_text())
    live = {}
    for i, x in rec.items():
        if x.get("disabled") or not all(map(cond, x.get("conditions", []))) or i in rm["ids"]:
            continue
        if any(o["item"] in rm["outputs"] for o in x["outputs"]) and i not in rm["keep_ids"]:
            continue
        if any(o["item"] not in reg for o in x["outputs"]):
            continue
        live[i] = x

    def members(t, seen=()):
        out = set()
        for v in tags.get(t, []):
            v = v if isinstance(v, str) else v["id"]
            if v.startswith("#"):
                if v[1:] not in seen:
                    out |= members(v[1:], seen + (v[1:],))
            elif v in reg:
                out.add(v)
        return out

    def ing(e):
        return members(e["tag"][1:]) if "tag" in e else ({e["item"]} & reg)
    return reg, start, live, ing


def solve():
    reg, start, live, ing = load()
    rs = [(i, [(ing(e), e["count"]) for e in x["inputs"]], [ing(e) for e in x.get("catalysts", [])], x) for i, x in live.items()]
    # 阶段：极小极大不动点
    stage = {k: 0 for k in start}
    ch = True
    while ch:
        ch = False
        for i, ins, cats, x in rs:
            need = [x.get("min_stage", 0)]
            if x["machine"] != "hand":
                if x["machine"] not in stage:
                    continue
                need.append(stage[x["machine"]])
            sets = [s for s, _ in ins] + cats
            if not all(any(m in stage for m in s) for s in sets):
                continue
            need += [min(stage[m] for m in s if m in stage) for s in sets]
            v = max(need)
            for o in x["outputs"]:
                if o["chance"] > 0 and stage.get(o["item"], 99) > v:
                    stage[o["item"]] = v
                    ch = True
    # 增殖：可得物品上的单输入边
    edges = []
    for i, ins, cats, x in rs:
        if len(ins) != 1 or x["machine"] != "hand" and x["machine"] not in stage:
            continue
        if not all(any(m in stage for m in s) for s in cats) or x.get("min_stage", 0) > 99:
            continue
        for a in ins[0][0]:
            if a in stage:
                for o in x["outputs"]:
                    if o["chance"] > 0 and o["item"] in stage:
                        edges.append((a, o["item"], F(o["count"]) * F(str(o["chance"])) / ins[0][1], i))
    nodes = {a for a, *_ in edges} | {b for _, b, *_ in edges}
    reach = {n: {n} for n in nodes}
    ch = True
    while ch:
        ch = False
        for a, b, *_ in edges:
            if not reach[b] <= reach[a]:
                reach[a] |= reach[b]
                ch = True
    comp = {n: frozenset(m for m in reach[n] if n in reach[m]) for n in nodes}
    gain = set()
    for c in set(comp.values()):
        inner = [(a, b, g) for a, b, g, _ in edges if a in c and b in c]
        if not inner:
            continue
        best = {n: F(1) for n in c}   # Bellman-Ford 最大乘积，第 |c| 轮还能松弛即有净增环
        pos = False
        for k in range(len(c) + 1):
            ch = False
            for a, b, g in inner:
                if best[a] * g > best[b]:
                    best[b] = best[a] * g
                    ch = True
            if not ch:
                break
        else:
            pos = True
        if pos:
            gain |= c
    # 成本：跳过增殖分量内部配方
    skip = {i for a, b, g, i in edges if a in gain and b in gain and comp[a] == comp[b]}
    cost = {k: float(v) for k, v in start.items()}
    for _ in range(600):
        ch = False
        for i, ins, cats, x in rs:
            if i in skip or (x["machine"] != "hand" and x["machine"] not in stage):
                continue
            if not all(any(m in stage for m in s) for s in cats):
                continue
            if not all(any(m in cost for m in s) for s, _ in ins):
                continue
            base = sum(min(cost[m] for m in s if m in cost) * c for s, c in ins) + x["energy"] * .01
            for o in x["outputs"]:
                y = o["count"] * o["chance"]
                if y > 0 and base / y < cost.get(o["item"], 1e18) - 1e-9:
                    cost[o["item"]] = base / y
                    ch = True
        if not ch:
            break
    return {"stage": stage, "cost": {k: round(v, 3) for k, v in cost.items()}, "gain": sorted(gain)}


if __name__ == "__main__":
    build()
    a = solve()
    (HERE / "真值").mkdir(exist_ok=True)
    (HERE / "真值/h可达.json").write_text(json.dumps(a, ensure_ascii=False))
    print(len(a["stage"]), len(a["cost"]), a["gain"])
    for k in "t:a2 t:b1 t:c2 t:e2 t:f1 t:f2 t:g1 t:g2 t:h1 t:h2 t:j1 t:j2 t:k1 t:k2 t:l1 t:l2 t:n1 t:p1 t:p2 t:q3 t:v1 t:w1 t:x3 t:y1 t:z1".split():
        print(k, a["stage"].get(k), a["cost"].get(k))
    from collections import Counter
    print(Counter(a["stage"].values()))
