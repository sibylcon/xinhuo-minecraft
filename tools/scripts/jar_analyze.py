#!/usr/bin/env python3
"""解析 jar 中的 neoforge.mods.toml（含 jar-in-jar），输出提供的 modId、依赖与版本范围、mixin 配置。
用法: python3 -I jar_analyze.py <jar目录根> > out.json   （目录结构: 根/<项目>/<文件>.jar）"""
import zipfile, io, json, os, sys, re

def parse_toml(text):
    """足够解析 mods.toml 的极简 TOML 解析器：[[数组表]]、[表]、key = 字符串/布尔/数字，跳过多行字符串。"""
    res = {"_arrays": []}
    cur = None
    lines = text.splitlines()
    i = 0
    while i < len(lines):
        line = lines[i].strip()
        i += 1
        if not line or line.startswith("#"):
            continue
        m = re.match(r"^\[\[\s*([^\]]+?)\s*\]\]", line)
        if m:
            cur = {"_table": m.group(1).strip()}
            res["_arrays"].append(cur)
            continue
        m = re.match(r"^\[\s*([^\]]+?)\s*\]", line)
        if m:
            cur = {"_table": m.group(1).strip(), "_single": True}
            res["_arrays"].append(cur)
            continue
        m = re.match(r'^([A-Za-z0-9_\-\."]+)\s*=\s*(.*)$', line)
        if not m:
            continue
        k, v = m.group(1).strip('"'), m.group(2).strip()
        if v.startswith("'''") or v.startswith('"""'):
            q = v[:3]
            if v.count(q) >= 2 and len(v) > 3:
                val = v[3:v.index(q, 3)]
            else:
                buf = [v[3:]]
                while i < len(lines) and q not in lines[i]:
                    buf.append(lines[i]); i += 1
                if i < len(lines):
                    buf.append(lines[i].split(q)[0]); i += 1
                val = "\n".join(buf)
        elif v.startswith('"'):
            mm = re.match(r'^"((?:[^"\\]|\\.)*)"', v)
            val = mm.group(1) if mm else v
        elif v.startswith("'"):
            mm = re.match(r"^'([^']*)'", v)
            val = mm.group(1) if mm else v
        elif v.startswith("["):
            val = re.findall(r'"([^"]*)"', v)
        else:
            val = v.split("#")[0].strip()
            if val in ("true", "false"):
                val = (val == "true")
        target = cur if cur is not None else res
        target[k] = val
    return res

def analyze_zip(zf, name, depth=0):
    out = {"jar": name, "mods": [], "deps": [], "mixins": [], "jij": [], "accessTransformers": False}
    names = zf.namelist()
    tomlname = "META-INF/neoforge.mods.toml" if "META-INF/neoforge.mods.toml" in names else ("META-INF/mods.toml" if "META-INF/mods.toml" in names else None)
    if tomlname:
        out["toml"] = tomlname
        t = parse_toml(zf.read(tomlname).decode("utf-8", "replace"))
        for a in t["_arrays"]:
            tb = a["_table"]
            if tb == "mods":
                out["mods"].append({"modId": a.get("modId"), "version": a.get("version"), "displayName": a.get("displayName"), "displayTest": a.get("displayTest")})
            elif tb.startswith("dependencies.") and not a.get("_single") and a.get("modId"):
                dtype = a.get("type")
                if dtype is None:
                    # NeoForge：未写 type 时默认 required；兼容旧写法 mandatory= 与非标准的 required=
                    mand = a.get("mandatory", a.get("required"))
                    dtype = "optional" if mand is False else "required"
                out["deps"].append({"of": tb.split(".", 1)[1], "modId": a.get("modId"), "type": str(dtype).lower(), "versionRange": a.get("versionRange"), "side": a.get("side"), "reason": a.get("reason")})
            elif tb == "mixins":
                out["mixins"].append(a.get("config"))
            elif tb == "accessTransformers":
                out["accessTransformers"] = True
        if t.get("loaderVersion"):
            out["loaderVersion"] = t.get("loaderVersion")
    else:
        mf = zf.read("META-INF/MANIFEST.MF").decode("utf-8", "replace") if "META-INF/MANIFEST.MF" in names else ""
        out["manifest_flags"] = [l for l in mf.splitlines() if l.split(":")[0] in ("FMLModType", "Automatic-Module-Name", "Implementation-Title")]
    if "META-INF/jarjar/metadata.json" in names and depth < 3:
        meta = json.loads(zf.read("META-INF/jarjar/metadata.json"))
        for j in meta.get("jars", []):
            p = j.get("path")
            ident = j.get("identifier", {})
            entry = {"path": p, "id": f"{ident.get('group')}:{ident.get('artifact')}", "version": j.get("version", {}).get("artifactVersion"), "range": j.get("version", {}).get("range")}
            if p in names:
                try:
                    inner = zipfile.ZipFile(io.BytesIO(zf.read(p)))
                    entry["analysis"] = analyze_zip(inner, p, depth + 1)
                except Exception as e:
                    entry["error"] = str(e)
            out["jij"].append(entry)
    return out

root = sys.argv[1]
result = {}
for proj in sorted(os.listdir(root)):
    pd = os.path.join(root, proj)
    if not os.path.isdir(pd):
        continue
    for fn in os.listdir(pd):
        if fn.endswith(".jar"):
            with zipfile.ZipFile(os.path.join(pd, fn)) as zf:
                result[proj] = analyze_zip(zf, fn)
json.dump(result, sys.stdout, ensure_ascii=False, indent=1)
