#!/usr/bin/env python3
"""汇总 jar_analysis.json：每个 jar 提供的 modId、必需依赖（含版本范围）、不兼容声明；找出缺失的必需依赖。
用法: python3 -I dep_report.py <jar_analysis.json> [排除的项目slug,逗号分隔]"""
import json, sys, re
a = json.load(open(sys.argv[1]))
exclude = set(sys.argv[2].split(",")) if len(sys.argv) > 2 and sys.argv[2] else set()
IGN = {"minecraft", "neoforge", "forge", "java", "fml", "javafml", "lowcodefml", "kotlinforforge_lang"}
provided = {}  # modId -> (project, version, via)
def walk(proj, node, via):
    for m in node.get("mods", []):
        provided.setdefault(m["modId"], []).append((proj, m.get("version"), via))
    for j in node.get("jij", []):
        if "analysis" in j:
            walk(proj, j["analysis"], (via + ">" if via else "") + j["id"] + "@" + str(j.get("version")))
for p, n in a.items():
    if p in exclude: continue
    walk(p, n, "")
missing = {}
print("## 每个项目的必需依赖（不含 minecraft/neoforge）与不兼容声明")
for p, n in sorted(a.items()):
    if p in exclude: continue
    mods = ",".join(m["modId"] for m in n.get("mods", []))
    req = []
    inc = []
    def walkdeps(node, inner):
        for d in node.get("deps", []):
            if d["modId"] in IGN: continue
            own = {m["modId"] for m in node.get("mods", [])}
            if d["of"] not in own and own: pass
            if d["type"] == "required":
                req.append(f"{d['modId']}{d.get('versionRange') or ''}{'(' + d['side'] + ')' if d.get('side') and d['side'] != 'BOTH' else ''}{' [JiJ内]' if inner else ''}")
                if d["modId"] not in provided:
                    missing.setdefault(d["modId"], set()).add(p)
            elif d["type"] in ("incompatible", "discouraged"):
                inc.append(f"{d['type']}:{d['modId']}{d.get('versionRange') or ''}")
        for j in node.get("jij", []):
            if "analysis" in j: walkdeps(j["analysis"], True)
    walkdeps(n, False)
    jij = [j["id"] + "@" + str(j.get("version")) for j in n.get("jij", [])]
    print(f"- {p} [{mods}] 必需: {', '.join(req) or '-'}" + (f" | 不兼容: {', '.join(inc)}" if inc else "") + (f" | 内嵌: {', '.join(jij)}" if jij else ""))
print("\n## 缺失的必需依赖")
for m, ps in sorted(missing.items()):
    print(f"  {m} ← {', '.join(sorted(ps))}")
print("\n## 同一 modId 被多个来源提供（可能重复/冲突）")
for m, lst in sorted(provided.items()):
    projs = {x[0] for x in lst}
    if len(lst) > 1:
        print(f"  {m}: " + "; ".join(f"{x[0]} v{x[1]} {('via ' + x[2]) if x[2] else '(顶层)'}" for x in lst))
