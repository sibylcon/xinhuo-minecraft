#!/usr/bin/env python3
"""L8-res-01：把资源类英文（Patchouli 指南书、战利品表、进度、卷册配方、函数）生成中文覆盖文件。

输入：tools/reports/lang/l8/work/L8-res-01.txt（序号<TAB>JSON；@文件/页/字段<TAB>JSON 为错位页新译）。
输出：pack/kubejs/data/**（同路径覆盖模组数据）、pack/kubejs/assets/**/zh_cn/**（指南书），
      以及清单 pack/kubejs/assets/liandong/l8_books.json（由 00_resource_overrides.js 在 last 阶段置顶）。
用法：l8_res.py 生成；l8_res.py --check 只比对磁盘与生成结果并做静态校验，不写文件。
"""
import json
import os
import re
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
BATCH = "L8-res-01"
WORK = os.path.join(ROOT, "tools/reports/lang/l8/work", BATCH + ".txt")
CENSUS = os.path.join(ROOT, "tools/reports/lang/l7-census.json")
COMMUNITY = os.path.join(ROOT, "tools/client-test/resourcepacks/Minecraft-Mod-Language-Modpack-Converted-1.21.1.zip")
JAR_DIRS = ("test-server/mods", "tools/client-test/mods")
OUT_DATA = os.path.join(ROOT, "pack/kubejs/data")
OUT_ASSETS = os.path.join(ROOT, "pack/kubejs/assets")
MANIFEST = os.path.join(OUT_ASSETS, "liandong/l8_books.json")

# 不处理、列入残留清单：调试套件、从 data 读取的书名（客户端资源覆盖不到）、非显示文本（颜色名、%BUNDLE 占位）。
SKIP = {163, 193, 208, 211, 213, 216, 217, 338, 339, 340}
# 中文文件结构与英文错位：英文页号→现有中文页号；未列出的英文页用 @ 新译。
PAGE_MAP = {
    "affixes": {0: 0, 1: 1, 2: 2, 3: 3, 5: 4, 6: 5},
    "overheal": {0: 0},
    "invaders": {0: 0, 3: 2, 4: 3},
    "select_screen": {0: 0, 1: 1, 2: 2, 4: 3},
    "earths_boon": {0: 0},
    "enchantability": {0: 0},
    "blood_grate": {0: 0},
    "rag": {0: 0},
    "craftable_spell_books": {0: 0, 1: 1, 2: 2, 3: 3},
}
# 拉丁字母白名单（专名、按键、标签、学名）。
LATIN_OK = re.compile(r"JEI|AI|Shift|forge:salt|c:salt|Discord|Stardust Labs|MissLilitus|YUNG|"
                      r"\[[^\]]*· [A-Z][a-z]+ [a-z]+\]")
MARK = re.compile(r"\$\([^)]*\)")


def jar(name):
    for d in JAR_DIRS:
        p = os.path.join(ROOT, d, name)
        if os.path.exists(p):
            return zipfile.ZipFile(p)
    raise SystemExit("找不到 jar：" + name)


def get_ptr(obj, ptr):
    for part in ptr.strip("/").split("/"):
        obj = obj[int(part)] if isinstance(obj, list) else obj[part]
    return obj


def set_ptr(obj, ptr, val):
    parts = ptr.strip("/").split("/")
    for part in parts[:-1]:
        obj = obj[int(part)] if isinstance(obj, list) else obj[part]
    last = parts[-1]
    if isinstance(obj, list):
        obj[int(last)] = val
    else:
        obj[last] = val


def text_of(val):
    """组件值可能是 JSON 文本字符串，取其中的 text。"""
    if isinstance(val, str) and val.startswith("{"):
        try:
            return json.loads(val).get("text")
        except ValueError:
            pass
    return val


def load_work():
    tr, extra = {}, {}
    with open(WORK, encoding="utf-8") as f:
        for n, line in enumerate(f, 1):
            if not line.strip() or line.startswith("#"):
                continue
            k, _, v = line.rstrip("\n").partition("\t")
            val = json.loads(v)
            if k.startswith("@"):
                extra[k[1:]] = val
            else:
                tr[int(k)] = val
    return tr, extra


def build():
    census = json.load(open(CENSUS, encoding="utf-8"))
    rows = [x for x in census["non_language"]["raw"] if x.get("batch") == BATCH]
    tr, extra = load_work()
    comm = zipfile.ZipFile(COMMUNITY)
    out, errs, pairs = {}, [], []
    by_path = {}
    for i, x in enumerate(rows):
        by_path.setdefault((x["jar"], x["path"]), []).append((i, x))

    for (jname, path), items in sorted(by_path.items()):
        z = jar(jname)
        stem = os.path.basename(path).rsplit(".", 1)[0]
        todo = [(i, x) for i, x in items if i not in SKIP]
        if not todo:
            continue
        if path.startswith("data/ars_nouveau/recipe/tomes/"):
            data = json.loads(z.read(path))
            zh = json.loads(z.read("assets/ars_nouveau/lang/zh_cn.json"))
            name = zh.get("ars_nouveau.tome_name." + stem)
            if not name:
                errs.append("卷册缺中文名：" + stem)
                continue
            for i, x in todo:
                set_ptr(data, x["pointer"], name)
                pairs.append((x["original"], name, False))
            flav = zh.get("ars_nouveau.tome_flavor." + stem)
            if flav and "flavour_text" in data:
                pairs.append((data["flavour_text"], flav, False))
                data["flavour_text"] = flav
            out[os.path.join(OUT_DATA, path[5:])] = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
        elif path.endswith(".mcfunction"):
            text = z.read(path).decode("utf-8")
            for i, x in todo:
                old = '"text":' + json.dumps(x["original"], ensure_ascii=False)
                if text.count(old) != 1:
                    errs.append(f"{path} 找不到唯一文本：{x['original']}")
                    continue
                text = text.replace(old, '"text":' + json.dumps(tr[i], ensure_ascii=False))
                pairs.append((x["original"], tr[i], True))
            out[os.path.join(OUT_DATA, path[5:])] = text
        elif path.startswith("data/"):
            data = json.loads(z.read(path))
            todo = [(x["pointer"], x["original"], tr[i]) for i, x in todo]
            # 普查漏掉的同文件文本：@文件名:指针<TAB>译文
            for key, val in extra.items():
                if key.startswith(stem + ":"):
                    ptr = key.split(":", 1)[1]
                    todo.append((ptr, text_of(get_ptr(data, ptr)), val))
            for ptr, orig, zh in todo:
                cur = get_ptr(data, ptr)
                if text_of(cur) != orig:
                    errs.append(f"{path}{ptr} 原文不符")
                    continue
                if cur != orig:  # 组件里存的是 JSON 文本，如 {"text":...,"italic":false}
                    comp = json.loads(cur)
                    comp["text"] = zh
                    zh_val = json.dumps(comp, ensure_ascii=False, separators=(",", ":"))
                else:
                    zh_val = zh
                set_ptr(data, ptr, zh_val)
                pairs.append((orig, zh, True))
            out[os.path.join(OUT_DATA, path[5:])] = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
        else:  # assets/<ns>/patchouli_books/<book>/en_us/...
            zpath = path.replace("/en_us/", "/zh_cn/")
            en = json.loads(z.read(path))
            if zpath in comm.namelist():
                base = json.loads(comm.read(zpath))
            elif zpath in z.namelist():
                base = json.loads(z.read(zpath))
            else:
                base = json.loads(z.read(path))
            if stem in PAGE_MAP:
                pages = []
                for p, page in enumerate(en["pages"]):
                    if p in PAGE_MAP[stem]:
                        pages.append(base["pages"][PAGE_MAP[stem][p]])
                        continue
                    page = dict(page)
                    for fld in ("title", "text"):
                        if fld in page:
                            key = f"{stem}/{p}/{fld}"
                            if key not in extra:
                                errs.append("错位页缺新译：" + key)
                                continue
                            pairs.append((page[fld], extra[key], True))
                            page[fld] = extra[key]
                    pages.append(page)
                base["pages"] = pages
            for i, x in todo:
                try:
                    cur = get_ptr(base, x["pointer"])
                except (KeyError, IndexError):
                    cur = None
                if stem in PAGE_MAP and cur is not None and cur != x["original"]:
                    continue  # 已由页映射或新译填好
                if i not in tr:
                    errs.append(f"缺译文：序号{i} {path}{x['pointer']}")
                    continue
                if cur is None and len(x["pointer"].strip("/").split("/")) > 1:
                    try:
                        get_ptr(base, x["pointer"].rsplit("/", 1)[0])
                    except (KeyError, IndexError):
                        errs.append(f"{zpath}{x['pointer']} 中文底本结构不符")
                        continue
                set_ptr(base, x["pointer"], tr[i])
                pairs.append((x["original"], tr[i], True))
            out[os.path.join(OUT_ASSETS, zpath[7:])] = json.dumps(base, ensure_ascii=False, indent=4) + "\n"

    books = sorted(p[len(OUT_ASSETS) + 1:].replace("/", ":", 1) for p in out if p.startswith(OUT_ASSETS))
    out[MANIFEST] = json.dumps({"files": books}, ensure_ascii=False, indent=1) + "\n"
    return out, errs, pairs


def lint(out, pairs):
    errs = []
    for p, text in out.items():
        if p.endswith(".json"):
            try:
                json.loads(text)
            except ValueError as e:
                errs.append(f"JSON 不合法：{p}：{e}")
    for orig, zh, latin in pairs:
        if sorted(MARK.findall(orig)) != sorted(MARK.findall(zh)):
            errs.append(f"Patchouli 标记不一致：{zh[:40]}")
        if re.findall(r"%\d*\$?[sd]", orig) != re.findall(r"%\d*\$?[sd]", zh):
            errs.append(f"占位符不一致：{zh[:40]}")
        rest = LATIN_OK.sub("", MARK.sub("", zh))
        if latin and re.search(r"[A-Za-z]{2,}", rest):
            errs.append(f"残留英文：{zh[:60]}")
    return errs


def main(argv):
    out, errs, pairs = build()
    errs += lint(out, pairs)
    if "--check" in argv:
        for p, text in out.items():
            if not os.path.exists(p) or open(p, encoding="utf-8").read() != text:
                errs.append("磁盘文件与生成结果不一致：" + os.path.relpath(p, ROOT))
    else:
        for p, text in out.items():
            os.makedirs(os.path.dirname(p), exist_ok=True)
            with open(p, "w", encoding="utf-8") as f:
                f.write(text)
    for e in errs:
        print(e, file=sys.stderr)
    nbook = len(json.loads(out[MANIFEST])["files"])
    print(f"{BATCH}: 文件 {len(out) - 1}（指南书 {nbook}），译文对 {len(pairs)}，问题 {len(errs)}")
    return 1 if errs else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
