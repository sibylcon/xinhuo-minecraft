#!/usr/bin/env python3
"""通过 MCIM 镜像（CurseForge 官方 API 的只读镜像）查询 CurseForge 项目与 1.21.1 NeoForge 文件。
用法: python3 -I cf_fetch.py <输出目录> <slug或数字ID> [...]"""
import json, sys, os, time, urllib.request, urllib.parse, urllib.error
BASE = "https://mod.mcimirror.top/curseforge"
RT = {1: "release", 2: "beta", 3: "alpha"}
REL = {1: "embedded", 2: "optional", 3: "required", 4: "tool", 5: "incompatible", 6: "include"}
def get(path, params=None):
    url = BASE + path + ("?" + urllib.parse.urlencode(params) if params else "")
    for i in range(4):
        try:
            with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": "tirn-local/mc-pack-verify"}), timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404: return None
            time.sleep(3)
        except Exception:
            time.sleep(3)
    raise RuntimeError(url)
def find(q):
    if q.isdigit():
        r = get(f"/v1/mods/{q}")
        return r["data"] if r else None
    r = get("/v1/mods/search", {"gameId": 432, "classId": 6, "slug": q})
    if r and r["data"]: return r["data"][0]
    return None
def files(mid):
    out, idx = [], 0
    while True:
        r = get(f"/v1/mods/{mid}/files", {"gameVersion": "1.21.1", "modLoaderType": 6, "pageSize": 50, "index": idx})
        if not r: break
        out += r["data"]
        if len(r["data"]) < 50 or idx > 400: break
        idx += 50
    out.sort(key=lambda f: f["fileDate"], reverse=True)
    return out
outdir = sys.argv[1]
for q in sys.argv[2:]:
    m = find(q)
    if not m:
        print(f"{q}\tNOT_FOUND"); continue
    fs = files(m["id"])
    # 只保留明确标了 NeoForge 的文件
    fs = [f for f in fs if "NeoForge" in f.get("gameVersions", [])]
    data = {"query": q, "id": m["id"], "slug": m["slug"], "name": m["name"], "summary": m.get("summary"),
            "authors": [a["name"] for a in m.get("authors", [])], "links": m.get("links"),
            "dateModified": m.get("dateModified"), "allowModDistribution": m.get("allowModDistribution"),
            "downloadCount": m.get("downloadCount"),
            "files": [{"id": f["id"], "fileName": f["fileName"], "displayName": f["displayName"], "releaseType": RT.get(f["releaseType"]),
                       "fileDate": f["fileDate"], "gameVersions": f["gameVersions"], "isServerPack": f.get("isServerPack"),
                       "downloadUrl": f.get("downloadUrl"), "fileLength": f.get("fileLength"),
                       "hashes": f.get("hashes"), "fileFingerprint": f.get("fileFingerprint"),
                       "dependencies": [{"modId": d["modId"], "type": REL.get(d["relationType"])} for d in f.get("dependencies", [])]} for f in fs]}
    json.dump(data, open(os.path.join(outdir, m["slug"] + ".json"), "w"), ensure_ascii=False, indent=1)
    rel = [f for f in fs if f["releaseType"] == 1]
    lt = fs[0] if fs else None
    print("\t".join(str(x) for x in [q, m["id"], m["name"], ",".join(a["name"] for a in m.get("authors", [])[:3]),
          f"latest={lt['fileName']}({RT[lt['releaseType']]},{lt['fileDate'][:10]})" if lt else "NO_1211_NEOFORGE",
          f"rel={rel[0]['fileName']}({rel[0]['fileDate'][:10]})" if rel else "NO_RELEASE",
          f"dist={m.get('allowModDistribution')}"]))
    sys.stdout.flush()
