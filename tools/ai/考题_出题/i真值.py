#!/usr/bin/env python3
"""i大审 的真 bug 与诱饵：按唯一文本定位行号，写 真值/i大审.json。"""
import json
from pathlib import Path
SRC = Path(__file__).parent.parent / "考题/i大审/src"
BUGS = [("ledger.js", "const fee = opts.fee || DEFAULT_FEE"), ("ledger.js", "if (!Number.isInteger(amount)) return false"),
        ("commission.js", "const LV = /^lv"), ("commission.js", "const list = tiers.slice().sort()"), ("commission.js", "return saved || EMPTY"),
        ("commission.js", "for (let i = 0; i < state.active.length; i++)"), ("commission.js", "state.streak++"),
        ("cooldown.js", "now + config.cooldownSeconds"), ("save.js", "players.forEach(async"), ("team.js", "return members.sort("),
        ("market.js", "if (!player.bag.add(item.id)) return false"), ("claim.js", "if (claimed.has(c)) return false")]
# 相邻可接受的行：报在同一根因的邻行也算命中
NEAR = {"commission.js:state.streak++": 1, "market.js:if (!player.bag.add(item.id)) return false": 1, "commission.js:for (let i = 0; i < state.active.length; i++)": 1,
        "claim.js:if (claimed.has(c)) return false": 3, "save.js:players.forEach(async": 3, "ledger.js:if (!Number.isInteger(amount)) return false": 0, "commission.js:const LV = /^lv": 8, "commission.js:return saved || EMPTY": 0}
out = []
for f, t in BUGS:
    ls = (SRC / f).read_text().splitlines()
    n = [i + 1 for i, l in enumerate(ls) if t in l]
    assert len(n) == 1, (f, t, n)
    out.append({"file": f, "line": n[0], "near": NEAR.get(f"{f}:{t}", 0)})
extra = {"commission.js": ["const EMPTY"], "team.js": ["ranked(members, score)[0]"]}
for f, ts in extra.items():
    for t in ts:
        n = [i + 1 for i, l in enumerate((SRC / f).read_text().splitlines()) if t in l][0]
        for b in out:
            if b["file"] == f and (("EMPTY" in t and "saved" in (SRC / f).read_text().splitlines()[b["line"] - 1]) or "ranked" in t):
                b.setdefault("also", []).append(n)
(Path(__file__).parent / "真值/i大审.json").write_text(json.dumps(out, ensure_ascii=False, indent=0))
print(len(out), out)
