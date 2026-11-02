#!/usr/bin/env python3
"""读取 verify-data/modrinth/*.json，按「最新正式版」列出每个模组的依赖（必需/可选/内嵌/不兼容），并解析项目名。
用法: python3 -I mr_deps.py <数据目录> slug [...]"""
import json, sys, os, urllib.request, urllib.parse
UA = {"User-Agent": "tirn-local/mc-pack-verify (personal modpack verification script)"}
d0 = sys.argv[1]
slugs = sys.argv[2:]
cache_path = os.path.join(d0, "_projnames.json")
names = json.load(open(cache_path)) if os.path.exists(cache_path) else {}
def resolve(ids):
    need = [i for i in ids if i not in names]
    for k in range(0, len(need), 50):
        chunk = need[k:k+50]
        url = "https://api.modrinth.com/v2/projects?" + urllib.parse.urlencode({"ids": json.dumps(chunk)})
        for p in json.load(urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=60)):
            names[p["id"]] = p["slug"]
    json.dump(names, open(cache_path, "w"))
allv = {}
for s in slugs:
    d = json.load(open(os.path.join(d0, s + ".json")))
    vs = d["versions_1211_neoforge"]
    rel = [v for v in vs if v["version_type"] == "release"]
    v = rel[0] if rel else (vs[0] if vs else None)
    allv[s] = v
ids = set()
for v in allv.values():
    if v:
        for dep in v["dependencies"]:
            if dep.get("project_id"): ids.add(dep["project_id"])
resolve(list(ids))
missing = {}
for s, v in allv.items():
    if not v:
        print(f"{s}: 无 1.21.1 NeoForge 版本"); continue
    deps = {}
    for dep in v["dependencies"]:
        n = names.get(dep.get("project_id"), dep.get("project_id") or dep.get("file_name"))
        deps.setdefault(dep["dependency_type"], []).append(n + (f"@{dep['version_id']}" if dep.get("version_id") else ""))
        if dep["dependency_type"] == "required" and n not in slugs:
            missing.setdefault(n, []).append(s)
    print(f"{s} [{v['version_number']} {v['version_type']}] " + "; ".join(f"{k}: {', '.join(x)}" for k, x in sorted(deps.items())))
print("\n## 缺少的必需前置：")
for n, by in sorted(missing.items()):
    print(f"  {n}  ← {', '.join(by)}")
