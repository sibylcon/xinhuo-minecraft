#!/usr/bin/env python3
"""Modrinth 搜索：python3 -I mr_search.py "关键词" [...]，只列出带 neoforge+1.21.1 的结果，以及不加过滤的前几个"""
import json, sys, urllib.request, urllib.parse
UA = "tirn-local/mc-pack-verify (personal modpack verification script)"
def get(path, params):
    url = "https://api.modrinth.com" + path + "?" + urllib.parse.urlencode(params)
    with urllib.request.urlopen(urllib.request.Request(url, headers={"User-Agent": UA}), timeout=60) as r:
        return json.load(r)
for q in sys.argv[1:]:
    print(f"## {q}")
    r = get("/v2/search", {"query": q, "limit": 6, "facets": json.dumps([["categories:neoforge"], ["versions:1.21.1"]])})
    for h in r["hits"]:
        print(f"  [nf1.21.1] {h['slug']}\t{h['project_id']}\t{h['title']}\tby {h['author']}\tdl={h['downloads']}")
    r = get("/v2/search", {"query": q, "limit": 4})
    for h in r["hits"]:
        print(f"  [any]      {h['slug']}\t{h['project_id']}\t{h['title']}\tby {h['author']}\tdl={h['downloads']}\tcat={','.join(h['categories'][:6])}")
