#!/usr/bin/env python3
"""从 Modrinth API 拉取项目、成员、1.21.1 NeoForge 版本信息，存成 JSON。
用法: python3 -I mr_fetch.py <输出目录> <slug或ID> [...]"""
import json, sys, time, os, urllib.request, urllib.parse, urllib.error

API = "https://api.modrinth.com"
UA = "tirn-local/mc-pack-verify (personal modpack verification script)"
_last = [0.0]

def get(path, params=None):
    url = API + path
    if params:
        url += "?" + urllib.parse.urlencode(params)
    for attempt in range(5):
        wait = 0.25 - (time.time() - _last[0])
        if wait > 0:
            time.sleep(wait)
        _last[0] = time.time()
        req = urllib.request.Request(url, headers={"User-Agent": UA})
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except urllib.error.HTTPError as e:
            if e.code == 404:
                return None
            if e.code == 429:
                time.sleep(10)
                continue
            raise
        except Exception:
            time.sleep(3)
    raise RuntimeError("failed " + url)

def fetch(slug, outdir):
    proj = get(f"/v2/project/{slug}")
    if proj is None:
        return {"query": slug, "found": False}
    pid = proj["id"]
    members = get(f"/v2/project/{pid}/members") or []
    org = None
    if proj.get("organization"):
        o = get(f"/v3/organization/{proj['organization']}")
        if o:
            org = {"id": o.get("id"), "name": o.get("name"), "slug": o.get("slug")}
    vers = get(f"/v2/project/{pid}/version", {"loaders": json.dumps(["neoforge"]), "game_versions": json.dumps(["1.21.1"])}) or []
    allvers = get(f"/v2/project/{pid}/version", {"loaders": json.dumps(["neoforge"])}) or []
    data = {
        "query": slug, "found": True,
        "project": {k: proj.get(k) for k in ["id", "slug", "title", "description", "project_type", "client_side", "server_side",
                                               "source_url", "issues_url", "wiki_url", "license", "downloads", "published", "updated",
                                               "loaders", "game_versions", "team", "organization", "status", "categories", "additional_categories"]},
        "body": proj.get("body", ""),
        "members": [{"user": m["user"]["username"], "role": m.get("role")} for m in members],
        "organization": org,
        "versions_1211_neoforge": [{
            "id": v["id"], "version_number": v["version_number"], "name": v["name"], "version_type": v["version_type"],
            "date_published": v["date_published"], "loaders": v["loaders"], "game_versions": v["game_versions"],
            "dependencies": v["dependencies"],
            "files": [{"filename": f["filename"], "primary": f["primary"], "size": f["size"], "url": f["url"], "hashes": f["hashes"]} for f in v["files"]],
        } for v in vers],
        "latest_neoforge_any_mc": [{"version_number": v["version_number"], "version_type": v["version_type"], "game_versions": v["game_versions"], "date_published": v["date_published"]} for v in allvers[:5]],
    }
    with open(os.path.join(outdir, proj["slug"] + ".json"), "w") as f:
        json.dump(data, f, ensure_ascii=False, indent=1)
    return data

def main():
    outdir = sys.argv[1]
    for slug in sys.argv[2:]:
        try:
            d = fetch(slug, outdir)
        except Exception as e:
            print(f"{slug}\tERROR\t{e}")
            continue
        if not d["found"]:
            print(f"{slug}\tNOT_FOUND")
            continue
        p = d["project"]
        vs = d["versions_1211_neoforge"]
        rel = [v for v in vs if v["version_type"] == "release"]
        latest = vs[0] if vs else None
        lr = rel[0] if rel else None
        owner = d["organization"]["name"] if d["organization"] else ",".join(m["user"] for m in d["members"] if m["role"] in ("Owner",)) or ",".join(m["user"] for m in d["members"][:2])
        print("\t".join(str(x) for x in [
            slug, p["id"], p["title"], f"c={p['client_side']}/s={p['server_side']}", owner,
            f"latest={latest['version_number']}({latest['version_type']},{latest['date_published'][:10]})" if latest else "NO_1211_NEOFORGE",
            f"rel={lr['version_number']}({lr['date_published'][:10]})" if lr else "NO_RELEASE",
            f"n={len(vs)}",
        ]))
        sys.stdout.flush()

if __name__ == "__main__":
    main()
