#!/usr/bin/env python3
"""按 selection.tsv 下载每个模组选定版本（默认最新正式版，没有正式版则最新版）的主文件到 jars/<slug>/，并校验哈希。
用法: python3 -I fetch_jars.py <verify-data目录>"""
import json, os, sys, hashlib, urllib.request
vd = sys.argv[1]
UA = {"User-Agent": "tirn-local/mc-pack-verify (personal modpack verification script)"}
jroot = os.path.join(vd, "jars")
os.makedirs(jroot, exist_ok=True)
chosen = {}
for line in open(os.path.join(vd, "selection.tsv")):
    if line.startswith("#") or not line.strip():
        continue
    src, key, ver, grp = (line.rstrip("\n").split("\t") + ["", "", "", ""])[:4]
    if src == "mr":
        d = json.load(open(os.path.join(vd, "modrinth", key + ".json")))
        vs = d["versions_1211_neoforge"]
        if ver:
            v = [x for x in vs if x["id"] == ver or x["version_number"] == ver][0]
        else:
            rel = [x for x in vs if x["version_type"] == "release"]
            v = rel[0] if rel else vs[0]
        f = [x for x in v["files"] if x["primary"]] or v["files"]
        f = f[0]
        url, fn, h, algo = f["url"], f["filename"], f["hashes"]["sha512"], "sha512"
        info = {"src": "mr", "project_id": d["project"]["id"], "version_id": v["id"], "version": v["version_number"], "type": v["version_type"], "date": v["date_published"][:10]}
    else:
        d = json.load(open(os.path.join(vd, "curseforge", key + ".json")))
        fs = d["files"]
        if ver:
            fx = [x for x in fs if str(x["id"]) == ver][0]
        else:
            rel = [x for x in fs if x["releaseType"] == "release"]
            fx = rel[0] if rel else fs[0]
        url, fn = fx["downloadUrl"], fx["fileName"]
        h = [x["value"] for x in fx["hashes"] if x["algo"] == 1][0]
        algo = "sha1"
        info = {"src": "cf", "project_id": d["id"], "file_id": fx["id"], "version": fx["displayName"], "type": fx["releaseType"], "date": fx["fileDate"][:10]}
    info.update({"filename": fn, "url": url, "hash": h, "hash_algo": algo, "group": grp})
    chosen[key] = info
    pd = os.path.join(jroot, key)
    os.makedirs(pd, exist_ok=True)
    for old in os.listdir(pd):
        if old != fn:
            os.remove(os.path.join(pd, old))
    path = os.path.join(pd, fn)
    if os.path.exists(path) and hashlib.new(algo, open(path, "rb").read()).hexdigest() == h:
        continue
    data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=300).read()
    got = hashlib.new(algo, data).hexdigest()
    if got != h:
        print(f"HASH MISMATCH {key} {fn}"); continue
    open(path, "wb").write(data)
    print(f"downloaded {key}: {fn} ({len(data)//1024} KiB)")
json.dump(chosen, open(os.path.join(vd, "chosen.json"), "w"), ensure_ascii=False, indent=1)
print("total", len(chosen))
