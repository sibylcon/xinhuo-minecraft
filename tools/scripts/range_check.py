#!/usr/bin/env python3
"""检查每个 jar 声明的 minecraft / neoforge 版本范围是否包含 1.21.1 / 21.1.264（简化版 Maven 范围比较）。
用法: python3 -I range_check.py <jar_analysis.json>"""
import json, sys, re
def key(v):
    parts = re.split(r"[.\-+]", v)
    out = []
    for p in parts:
        if p.isdigit(): out.append((0, int(p)))
        elif p == "": continue
        else: out.append((-1, p))  # 限定词视为比纯数字小
    return out
def cmp(a, b):
    ka, kb = key(a), key(b)
    n = max(len(ka), len(kb))
    ka += [(0, 0)] * (n - len(ka)); kb += [(0, 0)] * (n - len(kb))
    return (ka > kb) - (ka < kb)
def contains(rng, v):
    rng = (rng or "").strip()
    if rng in ("", "*"): return True
    for part in re.findall(r"[\[\(][^\]\)]*[\]\)]", rng) or [rng]:
        if not part[0] in "[(":
            return cmp(v, part) >= 0  # 软要求：视为 >=
        lo_inc, hi_inc = part[0] == "[", part[-1] == "]"
        body = part[1:-1]
        if "," not in body:
            if cmp(v, body.strip()) == 0: return True
            continue
        lo, hi = [x.strip() for x in body.split(",", 1)]
        ok = True
        if lo: ok &= cmp(v, lo) >= 0 if lo_inc else cmp(v, lo) > 0
        if hi: ok &= cmp(v, hi) <= 0 if hi_inc else cmp(v, hi) < 0
        if ok: return True
    return False
a = json.load(open(sys.argv[1]))
target = {"minecraft": "1.21.1", "neoforge": "21.1.264"}
for p, n in sorted(a.items()):
    for d in n.get("deps", []):
        if d["modId"] in target and d["type"] == "required":
            if not contains(d.get("versionRange"), target[d["modId"]]):
                print(f"!! {p}: {d['modId']} {d.get('versionRange')} 不包含 {target[d['modId']]}")
print("检查完毕")
