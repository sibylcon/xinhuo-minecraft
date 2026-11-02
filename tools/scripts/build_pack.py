#!/usr/bin/env python3
"""按 final.tsv 用 packwiz 精确添加每个模组（指定版本/文件 ID，不自动拉依赖），并写入侧别。
用法: python3 -I build_pack.py <verify-data目录> <pack目录> <pw包装脚本>"""
import json, os, sys, subprocess, re, glob
vd, pack, pw = sys.argv[1:4]
CF_OVERRIDE = {"productivebees": (377897, 8987967)}
def mr_ids(slug):
    d = json.load(open(os.path.join(vd, "modrinth", slug + ".json")))
    vs = d["versions_1211_neoforge"]
    rel = [v for v in vs if v["version_type"] == "release"]
    v = rel[0]
    return d["project"]["id"], v["id"], v["version_number"]
def cf_ids(slug):
    if slug in CF_OVERRIDE:
        return CF_OVERRIDE[slug] + ("override",)
    d = json.load(open(os.path.join(vd, "curseforge", slug + ".json")))
    rel = [f for f in d["files"] if f["releaseType"] == "release"]
    return d["id"], rel[0]["id"], rel[0]["fileName"]
def find_meta(src, pid):
    for f in glob.glob(os.path.join(pack, "mods", "*.pw.toml")):
        t = open(f).read()
        if src == "mr" and re.search(r'mod-id = "%s"' % re.escape(pid), t): return f
        if src == "cf" and re.search(r'project-id = %s\b' % pid, t): return f
    return None
rows = [l.rstrip("\n").split("\t") for l in open(os.path.join(vd, "final.tsv")) if l.strip() and not l.startswith("#")]
for src, slug, side, grp in rows:
    if src == "mr":
        pid, vid, ver = mr_ids(slug)
        existing = find_meta("mr", pid)
        if not existing:
            cmd = [pw, "modrinth", "add", "--project-id", pid, "--version-id", vid]
    else:
        pid, fid, ver = cf_ids(slug)
        existing = find_meta("cf", pid)
        if not existing:
            cmd = [pw, "curseforge", "add", "--addon-id", str(pid), "--file-id", str(fid)]
    if not existing:
        r = subprocess.run(cmd, input="n\n", capture_output=True, text=True, cwd=pack)
        if "successfully added" not in r.stdout:
            print("FAILED", slug, r.stdout[-400:], r.stderr[-400:]); continue
        existing = find_meta(src, pid)
    t = open(existing).read()
    t2 = re.sub(r'^side = "[a-z]+"', f'side = "{side}"', t, count=1, flags=re.M)
    if t2 != t:
        open(existing, "w").write(t2)
    print(f"{slug}\t{side}\t{os.path.basename(existing)}\t{ver}")
