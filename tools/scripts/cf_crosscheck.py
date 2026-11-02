#!/usr/bin/env python3
"""用 CurseForge 指纹（MurmurHash2，去空白字节）把选定 jar 对应到 CF 项目，再比较 CF 上 1.21.1 NeoForge 最新正式版是否比所选版本更新。
数据走 MCIM 只读镜像。用法: python3 -I cf_crosscheck.py <verify-data目录>"""
import json, os, sys, urllib.request, urllib.parse
vd = sys.argv[1]
BASE = "https://mod.mcimirror.top/curseforge"
UA = {"User-Agent": "tirn-local/mc-pack-verify", "Content-Type": "application/json"}
def murmur2(data, seed=1):
    data = bytes(b for b in data if b not in (9, 10, 13, 32))
    m, r = 0x5bd1e995, 24
    length = len(data)
    h = (seed ^ length) & 0xffffffff
    i = 0
    while length - i >= 4:
        k = data[i] | (data[i+1] << 8) | (data[i+2] << 16) | (data[i+3] << 24)
        k = (k * m) & 0xffffffff
        k ^= k >> r
        k = (k * m) & 0xffffffff
        h = (h * m) & 0xffffffff
        h ^= k
        i += 4
    rem = length - i
    if rem == 3: h ^= data[i+2] << 16
    if rem >= 2: h ^= data[i+1] << 8
    if rem >= 1:
        h ^= data[i]
        h = (h * m) & 0xffffffff
    h ^= h >> 13
    h = (h * m) & 0xffffffff
    h ^= h >> 15
    return h
def req(path, body=None, params=None):
    url = BASE + path + ("?" + urllib.parse.urlencode(params) if params else "")
    data = json.dumps(body).encode() if body is not None else None
    with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=UA), timeout=120) as r:
        return json.load(r)
chosen = json.load(open(os.path.join(vd, "chosen.json")))
fps = {}
for key, info in chosen.items():
    p = os.path.join(vd, "jars", key, info["filename"])
    fps[murmur2(open(p, "rb").read())] = key
res = req("/v1/fingerprints/432", {"fingerprints": list(fps.keys())})
matches = {}
for m in res["data"]["exactMatches"]:
    key = fps.get(m["file"]["fileFingerprint"])
    if key: matches[key] = m
print(f"指纹完全匹配 {len(matches)}/{len(chosen)}")
out = {}
for key, info in sorted(chosen.items()):
    m = matches.get(key)
    if not m:
        out[key] = {"cf": None}
        continue
    mid, fid = m["id"], m["file"]["id"]
    files = req(f"/v1/mods/{mid}/files", params={"gameVersion": "1.21.1", "modLoaderType": 6, "pageSize": 50})["data"]
    files = [f for f in files if "NeoForge" in f["gameVersions"]]
    files.sort(key=lambda f: f["fileDate"], reverse=True)
    rel = [f for f in files if f["releaseType"] == 1]
    newest_rel = rel[0] if rel else None
    same = newest_rel and newest_rel["id"] == fid
    out[key] = {"cf_mod": mid, "cf_file": fid, "cf_latest_release": newest_rel and newest_rel["fileName"], "cf_latest_release_date": newest_rel and newest_rel["fileDate"][:10], "same": bool(same)}
    flag = "OK " if same else "!! "
    print(f"{flag}{key}: 所选 {info['filename']} ({info['date']}) | CF项目 {mid} 最新正式版 {newest_rel and newest_rel['fileName']} ({newest_rel and newest_rel['fileDate'][:10]})")
json.dump(out, open(os.path.join(vd, "cf_crosscheck.json"), "w"), ensure_ascii=False, indent=1)
print("\n未在 CF 指纹匹配到：", ", ".join(k for k, v in out.items() if v.get("cf") is None and "cf_mod" not in v))
