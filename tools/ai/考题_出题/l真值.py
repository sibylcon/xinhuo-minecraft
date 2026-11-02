#!/usr/bin/env python3
"""l撞车的标准答案：扫全部真实 jar + pack，算候选配方与现有配方的争抢。结果写 考题_出题/真值/l撞车.json。"""
import io, json, re, sys, zipfile
from pathlib import Path
ROOT = Path(__file__).resolve().parents[3]
SRV = ROOT / "test-server"
JARS = sorted((SRV / "mods").glob("*.jar")) + [next(SRV.glob("libraries/net/neoforged/neoforge/*/neoforge-*-universal.jar")), ROOT / "tools/client-test/versions/1.21.1/1.21.1.jar"]
JARS = [JARS[-1], JARS[-2]] + JARS[:-2]  # 原版、NeoForge 先加载，模组覆盖

recipes, tags, mods = {}, {}, set()
def scan(z):
    for n in z.namelist():
        if n.startswith("META-INF/jarjar/") and n.endswith(".jar"):
            scan(zipfile.ZipFile(io.BytesIO(z.read(n))))
        elif n == "META-INF/neoforge.mods.toml":
            mods.update(re.findall(r'modId\s*=\s*"([^"]+)"', z.read(n).decode(errors="ignore").split("[[dependencies")[0]))
            mods.update(re.findall(r'^\s*modId\s*=\s*"([^"]+)"', z.read(n).decode(errors="ignore"), re.M)[:1])
    for n in z.namelist():
        m = re.match(r"data/([^/]+)/recipes?/(.+)\.json$", n)
        t = re.match(r"data/([^/]+)/tags/items?/(.+)\.json$", n)
        if m: add_recipe(f"{m[1]}:{m[2]}", z.read(n))
        elif t: add_tag(f"{t[1]}:{t[2]}", z.read(n))
def add_recipe(i, raw):
    try: recipes[i] = json.loads(raw)
    except Exception: pass
def add_tag(i, raw):
    try: j = json.loads(raw)
    except Exception: return
    if j.get("replace"): tags[i] = []
    tags.setdefault(i, []).extend(j.get("values", []))
for j in JARS:
    scan(zipfile.ZipFile(j))
mods |= {"minecraft", "neoforge", "c"}
pd = ROOT / "pack/kubejs/data"
for f in pd.rglob("*.json"):
    r = f.relative_to(pd).parts
    if len(r) > 2 and r[1] in ("recipe", "recipes"):
        if r[2] == "tinder": continue
        add_recipe(f"{r[0]}:{'/'.join(r[2:])[:-5]}", f.read_bytes())
    elif len(r) > 3 and r[1] == "tags" and r[2] in ("item", "items"):
        add_tag(f"{r[0]}:{'/'.join(r[3:])[:-5]}", f.read_bytes())

def cond_ok(c):
    t = c.get("type")
    if t == "neoforge:mod_loaded": return c.get("modid") in mods
    if t == "neoforge:not": return not cond_ok(c["value"])
    if t == "neoforge:and": return all(map(cond_ok, c["values"]))
    if t == "neoforge:or": return any(map(cond_ok, c["values"]))
    if t == "neoforge:false": return False
    if t == "neoforge:true": return True
    return True
removed = set()
catalog = json.loads((ROOT / "pack/kubejs/config/liandong_recipes.json").read_text())
removed |= set(catalog["removed"])
recipes.update(catalog["recipes"])
live = {k: v for k, v in recipes.items() if isinstance(v, dict) and k not in removed and all(cond_ok(c) for c in v.get("neoforge:conditions", []))}

def members(tag, seen=()):
    out = set()
    for v in tags.get(tag, []):
        v = v["id"] if isinstance(v, dict) else v
        if v.startswith("#"):
            if v[1:] not in seen: out |= members(v[1:], seen + (v[1:],))
        else: out.add(v)
    return out
def ing(e):
    if e is None: return set()
    if isinstance(e, list): return set().union(*map(ing, e)) if e else set()
    if not isinstance(e, dict): return {e} if isinstance(e, str) else set()
    if "ingredient" in e and isinstance(e["ingredient"], (dict, list)): return ing(e["ingredient"])
    if e.get("type") == "neoforge:compound": return ing(e.get("children"))
    if "tag" in e: return members(e["tag"])
    if "item" in e: return {e["item"]}
    if "items" in e: return ing(e["items"]) if isinstance(e["items"], list) else ing({"tag": e["items"][1:]})
    return set()
def is_mixer(i, r):
    t = r.get("type", "")
    if i.endswith("_manual_only"): return False
    if t == "create:mixing": return True
    if t in ("minecraft:crafting_shapeless", "kubejs:shapeless"):
        return len(r.get("ingredients", [])) > 1
    return False

mix = {i: [ing(x) for x in r.get("ingredients", [])] for i, r in live.items() if is_mixer(i, r)}
# 压缩判定：MechanicalPress.canCompress 为真（2×2/3×3 同料）的无序配方不进搅拌器
def compressible(i):
    r = live[i]
    if r.get("type") == "create:mixing": return False
    ings = r["ingredients"]
    return len(ings) in (4, 9) and all(x == ings[0] for x in ings)
mix = {i: v for i, v in mix.items() if not compressible(i) and live[i].get("heat_requirement", live[i].get("heatRequirement")) != "superheated"}
react = {i: r for i, r in live.items() if r.get("type") == "mekanism:reaction"}
def mek_item(r):
    e = r.get("item_input", {})
    return ing(e)

# 判定：材料（可有多余）能满足配方全部物品成分才算能跑，每个成分占 1 个；要流体的搅拌配方不跑（盆里没流体）
def has_fluid(i):
    r = live[i]
    return any(isinstance(x, dict) and ("fluid" in x or "fluidTag" in x or str(x.get("type", "")).startswith(("fluid", "neoforge:single", "neoforge:tag"))) for x in r.get("ingredients", []))
def fits(need, have, k=0):
    if k == len(need): return True
    for it in need[k] & set(have):
        if have[it] > 0:
            have[it] -= 1
            if fits(need, have, k + 1): have[it] += 1; return True
            have[it] += 1
    return False
def mek_runs(r, c):
    e = r["item_input"]; want = e.get("count", 1); fl = r["fluid_input"]; ch = r["chemical_input"]
    its = ing(e)
    return any(it in its and n >= want for it, n in c["items"].items()) and c["water"] >= fl["amount"] and fl.get("tag") == "minecraft:water" and c["chemical"] == ch.get("chemical", ch.get("id")) and c["amount"] >= ch["amount"]
def solve(c):
    if c["machine"] == "mixer":
        return sorted(i for i, v in mix.items() if not has_fluid(i) and v and all(v) and fits(v, dict(c["items"])))
    return sorted(i for i, r in react.items() if mek_runs(r, c))
import random
rnd = random.Random(20261102)
pick = lambda s: sorted(s)[0]
def of(i): return {k: 0 for k in ()} 
def stuff(v, extra=()):
    d = {}
    for s in v: x = pick(s); d[x] = d.get(x, 0) + 1
    for x in extra: d[x] = d.get(x, 0) + 8
    return d
shapeless = sorted(i for i, v in mix.items() if live[i].get("type") != "create:mixing" and not has_fluid(i) and 2 <= len(v) <= 5 and all(v))
mixing = sorted(i for i, v in mix.items() if live[i].get("type") == "create:mixing" and not has_fluid(i) and 2 <= len(v) and all(v))
sup = sorted(i for i, r in live.items() if r.get("type") == "create:mixing" and r.get("heat_requirement", r.get("heatRequirement")) == "superheated" and all(ing(x) for x in r["ingredients"]))
ded = sorted(k for k, v in recipes.items() if isinstance(v, dict) and k not in live and is_mixer(k, v) and 2 <= len(v.get("ingredients", [])) <= 5 and all(ing(x) for x in v["ingredients"]))
CAND = []
def add(kind, items, **kw): CAND.append({"id": f"{kind}{len(CAND) + 1:02d}", "machine": "mixer", "items": items, **kw})
for i in rnd.sample(shapeless, 8): add("m", stuff(mix[i], ["minecraft:cobblestone"]))   # 无序合成+多余材料：真撞
for i in rnd.sample(mixing, 3): add("m", stuff(mix[i], ["minecraft:sand"]))
for i in rnd.sample(shapeless, 5): v = mix[i]; add("m", stuff(v[1:], ["minecraft:gravel"]))  # 缺一料
for i in rnd.sample(sup, min(2, len(sup))): add("m", stuff([ing(x) for x in live[i]["ingredients"]]))  # 过热
for i in rnd.sample(ded, min(3, len(ded))): add("m", stuff([ing(x) for x in recipes[i]["ingredients"]]))  # 失效
add("m", {"minecraft:packed_ice": 0} and {"minecraft:ice": 9})  # 压缩
add("m", {"minecraft:iron_nugget": 9})
rs = sorted(react)
for i in rnd.sample(rs, 4):
    r = react[i]; e = r["item_input"]; it = pick(ing(e)); ch = r["chemical_input"]; c = ch.get("chemical", ch.get("id"))
    w, a, n = r["fluid_input"]["amount"], ch["amount"], e.get("count", 1)
    CAND.append({"id": f"r{len(CAND) + 1:02d}", "machine": "reaction", "items": {it: n * 8}, "water": w * 8, "chemical": c, "amount": a * 8})  # 够用且有余
    CAND.append({"id": f"r{len(CAND) + 1:02d}", "machine": "reaction", "items": {it: n}, "water": max(1, w // 2), "chemical": c, "amount": a})     # 水不够
    CAND.append({"id": f"r{len(CAND) + 1:02d}", "machine": "reaction", "items": {it: n}, "water": w, "chemical": "mekanism:hydrogen" if c != "mekanism:hydrogen" else "mekanism:oxygen", "amount": a})  # 气不对
rnd.shuffle(CAND)
for n, c in enumerate(CAND, 1): c["id"] = f"t{n:02d}"
out = {c["id"]: solve(c) for c in CAND}
for c in CAND: print(c["id"], c["machine"], c["items"], len(out[c["id"]]), out[c["id"]][:4])
(Path(__file__).parent / "l候选.json").write_text(json.dumps(CAND, ensure_ascii=False, indent=0))
(Path(__file__).parent / "真值").mkdir(exist_ok=True)
(Path(__file__).parent / "真值/l撞车.json").write_text(json.dumps(out, ensure_ascii=False, indent=0))
if "--traps" in sys.argv:  # 只撞已失效配方的物品：看着撞，实际不撞
    dead = {k: v for k, v in recipes.items() if isinstance(v, dict) and k not in live and is_mixer(k, v)}
    shaped_or_single = {k: v for k, v in live.items() if v.get("type") == "minecraft:crafting_shapeless" and len(v.get("ingredients", [])) == 1}
    press = {k for k in live if is_mixer(k, live[k]) and k not in mix}
    used = set().union(*[s for v in mix.values() for s in v])
    for name, grp in (("失效", dead), ("压缩", {k: live[k] for k in press})):
        c = {}
        for k, v in grp.items():
            for x in v.get("ingredients", []):
                for it in ing(x) - used:
                    if it.startswith("minecraft:"): c.setdefault(it, []).append(k)
        print(name, list(c.items())[:14])
print("recipes", len(recipes), "live", len(live), "mix", len(mix), "react", len(react), "removed", len(removed), "mods", len(mods))
