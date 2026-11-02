#!/usr/bin/env python3
"""校验 pack/kubejs/assets/<ns>/lang/zh_cn.json（L2–L5 汉化补丁）。

规则（见 docs/任务/L2-汉化分批.md 与 tools/reports/lang/l1-plan.md「校验规则」）：
  1. 合法 UTF-8 JSON，扁平「键→字符串」。
  2. 键属于该 jar 的英文键，且在本批缺失清单（l1-keys.json）里；不跨批、不覆盖已有译文。
  3. 占位符与源文一致：%s %d %1$s %% {0} {name}、§ 颜色码、\\n 的个数。
  4. 值非空；必须含中文；P1 名称不得整句留英文。
  5. 不与 liandong 别名键重复；不与模组/社区包主 assets 里已有的 zh_cn 键重复；文件路径符合约定。
  6. 术语与 tools/reports/lang/glossary.json 一致（不一致记为警告）。

用法：
  python3 tools/scripts/verify_lang.py              # 校验全部已知批次
  python3 tools/scripts/verify_lang.py butchery     # 只校验某批
  python3 tools/scripts/verify_lang.py --file F --jar JAR   # 校验任意文件（坏样例自测）
退出码：0 全部通过（警告不影响）；1 有错误；2 用法/环境问题。
"""
import glob
import json
import os
import re
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
KEYS_PATH = os.path.join(ROOT, "tools/reports/lang/l1-keys.json")
GLOSSARY_PATH = os.path.join(ROOT, "tools/reports/lang/glossary.json")
ALIAS_PATH = os.path.join(ROOT, "pack/kubejs/assets/liandong/lang/zh_cn.json")
# 已有中文来源：服务端/客户端测试环境的真实 jar 与社区汉化包。
# 语言键跨命名空间共享（如 culturaldelights 附带 farmersdelight 键），只查本模组中文不够。
ZH_SOURCES = ["test-server/mods/*.jar", "tools/client-test/mods/*.jar", "tools/client-test/resourcepacks/*.zip"]
# 只认主 assets；jar 内 resourcepacks/ 下的可选资源包默认不启用，不算已交付。
ZH_ENTRY = re.compile(r"^assets/[^/]+/lang/zh_cn\.json$", re.I)

# L3 批次：每个 jar 一份 zh_cn.json，只写缺失的 P1+P2 键；命名空间取自 jar 内 assets 目录。
L3_NAMESPACES = {
    "ApothicAttributes-1.21.1-2.11.0.jar": "apothic_attributes",
    "CreativeCore_NEOFORGE_v2.13.51_mc1.21.1.jar": "creativecore",
    "L_Ender's Cataclysm 1.21.1-3.33.jar": "cataclysm",
    "Patchouli-1.21.1-93-NEOFORGE.jar": "patchouli",
    "SereneSeasons-neoforge-1.21.1-10.1.0.9.jar": "sereneseasons",
    "Spice of Life Onion_NEOFORGE_v1.5.7_mc1.21.1.jar": "solonion",
    "YungsApi-1.21.1-NeoForge-5.1.9.jar": "yungsapi",
    "another_furniture-neoforge-4.0.3.jar": "another_furniture",
    "appliedenergistics2-19.2.18.jar": "ae2",
    "born_in_chaos_[Neoforge]_1.21.1_1.7.6.jar": "born_in_chaos_v1",
    "corpse-neoforge-1.21.1-1.1.22.jar": "corpse",
    "create-1.21.1-6.0.10.jar": "create",
    "createaddition-1.6.0.jar": "createaddition",
    "createdieselgenerators-1.21.1-1.3.15.jar": "createdieselgenerators",
    "dynamic-fps-3.11.4+minecraft-1.21.0-neoforge.jar": "dynamic_fps",
    "ftb-chunks-neoforge-2101.1.22.jar": "ftbchunks",
    "ftb-quests-neoforge-2101.1.37.jar": "ftbquests",
    "ftb-teams-neoforge-2101.1.11.jar": "ftbteams",
    "ftb-ultimine-neoforge-2101.1.15.jar": "ftbultimine",
    "handcrafted-neoforge-1.21.1-4.0.3.jar": "handcrafted",
    "jei-1.21.1-neoforge-19.64.0.455.jar": "jei",
    "lightmanscurrency-1.21-2.3.0.6.jar": "lightmanscurrency",
    "lionfishapi-3.1.jar": "lionfishapi",
    "mcw-bridges-3.1.2-mc1.21.1neoforge.jar": "mcwbridges",
    "mcw-doors-1.1.5-mc1.21.1neoforge.jar": "mcwdoors",
    "mcw-furniture-3.4.1-mc1.21.1neoforge.jar": "mcwfurnitures",
    "mcw-mcwpaths-1.1.1-mc1.21.1neoforge.jar": "mcwpaths",
    "moonlight-1.21.1-3.7.2-neoforge.jar": "moonlight",
    "mowziesmobs-1.21.1-1.8.2.jar": "mowziesmobs",
    "oceansdelight-neoforge-1.0.4-1.21.1.jar": "oceansdelight",
    "productivebees-1.21.1-13.14.0.jar": "productivebees",
    "puffish_skills-0.19.2-1.21-neoforge.jar": "puffish_skills",
    "relics-1.21.1-0.10.7.8.jar": "relics",
    "sophisticatedbackpacks-1.21.1-3.26.14.2222.jar": "sophisticatedbackpacks",
    "supplementaries-1.21.1-4.0.2-neoforge.jar": "supplementaries",
    "waystones-neoforge-1.21.1-21.1.46.jar": "waystones",
}

# L4 批次：生活冒险 9 个 jar，每个 jar 一份 zh_cn.json，只写缺失的 P1+P2 键。
L4_NAMESPACES = {
    "naturalist-2.0.7-neoforge-1.21.1.jar": "naturalist",
    "letsdo-vinery-neoforge-1.5.6.jar": "vinery",
    "culturaldelights-1.21.1-0.19.5.jar": "culturaldelights",
    "irons_lib-1.21.1-2.2.0.jar": "irons_lib",
    "dungeons-and-taverns-v4.4.4.jar": "dnt",
    "letsdo-herbalbrews-neoforge-1.1.4.jar": "herbalbrews",
    "friendsandfoes-neoforge-5.0.3+mc1.21.1.jar": "friendsandfoes",
    "Apotheosis-1.21.1-8.9.0.jar": "apotheosis",
    "twilightforest-1.21.1-4.8.3345-universal.jar": "twilightforest",
}

# L5 批次：进度与按键名（P3）。多数 jar 的 zh_cn.json 已由 L3/L4/butchery 写入 P1+P2，
# 本批只追加 P3（合并、不覆盖），因此这些批次的条目允许文件里出现 P3 键。
L5_NAMESPACES = {
    "Apotheosis-1.21.1-8.9.0.jar": "apotheosis",
    "MutantMonsters-v21.1.1-1.21.1-NeoForge.jar": "mutantmonsters",
    "butchery-5.3.1-neoforge-1.21.1.jar": "butchery",
    "culturaldelights-1.21.1-0.19.5.jar": "culturaldelights",
    "dungeons-and-taverns-v4.4.4.jar": "dnt",
    "friendsandfoes-neoforge-5.0.3+mc1.21.1.jar": "friendsandfoes",
    "ftb-chunks-neoforge-2101.1.22.jar": "ftbchunks",
    "ftb-quests-neoforge-2101.1.37.jar": "ftbquests",
    "jei-1.21.1-neoforge-19.64.0.455.jar": "jei",
    "letsdo-herbalbrews-neoforge-1.1.4.jar": "herbalbrews",
    "letsdo-vinery-neoforge-1.5.6.jar": "vinery",
}
L5_JARS = set(L5_NAMESPACES)

BATCHES = {
    "butchery": [
        {"jar": "butchery-5.3.1-neoforge-1.21.1.jar", "ns": "butchery", "classes": ["P1", "P2"],
         "allow": ["P3"]},
    ],
    "l3": [{"jar": jar, "ns": ns, "classes": ["P1", "P2"], "allow": ["P3"] if jar in L5_JARS else []}
           for jar, ns in L3_NAMESPACES.items()],
    "l4": [{"jar": jar, "ns": ns, "classes": ["P1", "P2"], "allow": ["P3"] if jar in L5_JARS else []}
           for jar, ns in L4_NAMESPACES.items()],
    "l5": [{"jar": jar, "ns": ns, "classes": ["P3"], "allow": ["P1", "P2"]}
           for jar, ns in L5_NAMESPACES.items()],
}


def entries():
    return [e for batch in BATCHES.values() for e in batch]


PH = re.compile(r"%(?:\d+\$)?[-#+ 0,(]*\d*(?:\.\d+)?[a-zA-Z%]|\{\d+\}|\{[A-Za-z_]+\}|§.")
CJK = re.compile(r"[\u3400-\u9fff]")
EN_SENTENCE = re.compile(r"[A-Za-z]{2,}\s+[A-Za-z]{2,}\s+[A-Za-z]{2,}")


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def existing_zh_index():
    """键 → 首个提供中文的「归档!条目」。读不了的条目跳过（只影响本检查的覆盖面）。"""
    index = {}
    for pattern in ZH_SOURCES:
        for archive in sorted(glob.glob(os.path.join(ROOT, pattern))):
            try:
                zf = zipfile.ZipFile(archive)
            except zipfile.BadZipFile:
                continue
            with zf:
                for name in zf.namelist():
                    if not ZH_ENTRY.match(name):
                        continue
                    try:
                        data = json.loads(zf.read(name).decode("utf-8-sig"), strict=False)
                    except ValueError:
                        continue
                    where = os.path.relpath(archive, ROOT) + "!" + name
                    for k in data if isinstance(data, dict) else ():
                        index.setdefault(k, where)
    return index


def placeholders(s):
    """占位符、颜色码、换行：按多重集比较。"""
    # JSON 解码后的真实换行与字面反斜杠+n 是两种独立标记，不能互相抵消。
    return sorted(PH.findall(s) + ["\n"] * s.count("\n") + [r"\n"] * s.count(r"\n"))


def check_pairs(src, val, errors, warns, key, pclass, glossary, allow_ascii=False):
    if src and not re.search(r"[A-Za-zÀ-ɏ㐀-鿿]", src):
        # 字体图标等无字符号：必须原样保留，不套中文检查
        if val != src:
            errors.append(f"{key}: 无字可译的键须原样保留（源={src!r} 译={val!r}）")
        return
    if not src and not val:
        # 空英文占位：原样保留为空；空字幕允许按音效意译（见 butchery 批次）
        return
    sp, vp = placeholders(src), placeholders(val)
    if sp != vp:
        errors.append(f"{key}: 占位符不一致 源={sp} 译={vp}")
    if not val.strip():
        errors.append(f"{key}: 译文为空")
    # 只含占位符的串（如 "[%s]"）没有可译文字，原样保留即可。
    words_free = not re.search(r"[A-Za-z]", PH.sub("", src))
    if not CJK.search(val) and not allow_ascii and not (words_free and val == src):
        errors.append(f"{key}: 译文没有中文（{val!r}）")
    if pclass == "P1" and val.strip() == src.strip() and not allow_ascii:
        errors.append(f"{key}: 名称未翻译（与英文原文相同）")
    if EN_SENTENCE.search(val) and len(val) > len(src) * 0.8:
        warns.append(f"{key}: 译文疑似仍有整句英文（{val!r}）")
    for en, zh in glossary.items():
        if re.search(r"(?<![A-Za-z])" + re.escape(en) + r"(?![A-Za-z])", src, re.I) and zh not in val:
            warns.append(f"{key}: 术语「{en}→{zh}」未出现在译文中（{val!r}）")


def check_file(path, jar, classes, ns, keys_db=None, glossary=None, alias_keys=None, quiet=False, check_path=True,
               existing_zh=None, allow_classes=(), additional_keys=(), selfauthored=()):
    errors, warns = [], []
    keys_db = keys_db or load_json(KEYS_PATH)
    glossary = glossary if glossary is not None else (
        load_json(GLOSSARY_PATH) if os.path.exists(GLOSSARY_PATH) else {})
    alias_keys = alias_keys or set()
    existing_zh = existing_zh or {}
    allowed = set(classes) | set(allow_classes)
    want = os.path.join("pack/kubejs/assets", ns, "lang", "zh_cn.json").replace(os.sep, "/")
    rel = os.path.relpath(os.path.abspath(path), ROOT).replace(os.sep, "/")
    if check_path and rel != want:
        errors.append(f"路径不合约定：{rel} ≠ {want}")
    if jar not in keys_db:
        return None, [f"l1-keys.json 里没有 jar：{jar}"], []
    jar_classes = keys_db[jar]
    missing = {}
    for c in classes:
        missing.update(jar_classes.get(c, {}))
    all_jar = {}
    for c, kv in jar_classes.items():
        all_jar.update(kv)

    def class_of(k):
        return next((c for c, kv in jar_classes.items() if k in kv), "?")

    try:
        data = load_json(path)
    except Exception as e:  # noqa: BLE001
        return None, [f"JSON 解析失败：{e}"], []
    if not isinstance(data, dict):
        return None, ["顶层不是对象"], []
    for k, v in data.items():
        if not isinstance(v, str):
            errors.append(f"{k}: 值不是字符串")
            continue
        if k in alias_keys:
            errors.append(f"{k}: 与 liandong 别名键重复")
            continue
        if k in existing_zh:
            errors.append(f"{k}: 会覆盖已有中文（{existing_zh[k]}）")
            continue
        if k not in all_jar:
            # 上游 jar 根本没有该键（灾变/暮色/女仆属性），只放行 lang_selfauthored.json 登记过的键，值仍须是中文。
            if k in selfauthored:
                if not re.search(r"[\u4e00-\u9fff]", v):
                    errors.append(f"{k}: 自补键必须是中文")
                elif v != v.strip():
                    errors.append(f"{k}: 首尾有空白")
                continue
            errors.append(f"{k}: 不是 {jar} 的键")
            continue
        pclass = class_of(k)
        if pclass not in allowed and k not in additional_keys:
            errors.append(f"{k}: 不在本批（等级 {pclass}，已译文或跨批）")
            continue
        if k in additional_keys:
            # L8 对机器格式/坐标/原文误判有逐键规则；仍检查占位符与英文残留。
            allow = load_json(L8_ALLOW_PATH) if os.path.exists(L8_ALLOW_PATH) else {}
            l8_check_value({"key": k, "en_us": all_jar[k]}, v, errors, allow)
        else:
            check_pairs(all_jar[k], v, errors, warns, k, pclass, glossary,
                        bool(re.search(r"\.author$", k)))  # 画作作者等专有名词照抄
    # 别名表或已有中文覆盖的键不由本批交付，不计入应有键数；写了会在上面报错。
    # 允许的既有批次键（allow）也不计入本批计数，只校验内容。
    expected = len([k for k in missing if k not in alias_keys and k not in existing_zh])
    batch_present = [k for k in data if class_of(k) in classes]
    if not quiet:
        print(f"[{ns}] {rel}: {len(data)} 键（本批 {len(batch_present)}）/ 本批应有 {expected}，"
              f"错误 {len(errors)}，警告 {len(warns)}")
        for e in errors:
            print("  错误 " + e)
        for w in warns:
            print("  警告 " + w)
    if expected and len(batch_present) != expected:
        errors.append(f"本批键数 {len(batch_present)} ≠ 本批 {expected}")
    return len(data), errors, warns


# ---------------------------------------------------------------------------
# L8 全量补齐（见 docs/任务/L8-全量汉化补齐.md、tools/reports/lang/l7-plan.md）
# 译文源：tools/reports/lang/l8/<批次>.json（键→译文）；tools/scripts/l8_apply.py 按 L7 普查写入：
#   A 缺键 → pack/kubejs/assets/<ns>/lang/zh_cn.json（静态补键）
#   B 纯英文 / C 混排 → OVERRIDE_PATH（{ns:{键:译文}}），由 client_scripts 在 generateAssets('last') 置顶
# 规则：键集合与批次一致；占位符/换行/颜色码与英文源一致；最终显示值除白名单外不含拉丁字母；
#       覆盖仅准 B 与 C，不得覆盖普查外键（即已有真中文）；社区包哈希须与普查一致。
CENSUS_PATH = os.path.join(ROOT, "tools/reports/lang/l7-census.json")
L8_DIR = os.path.join(ROOT, "tools/reports/lang/l8")
L8_ALLOW_PATH = os.path.join(L8_DIR, "latin-allow.json")
SELFAUTHORED_PATH = os.path.join(ROOT, "tools/scripts/lang_selfauthored.json")
OVERRIDE_PATH = os.path.join(ROOT, "pack/kubejs/assets/liandong/lang_override/zh_cn.json")
L8_LANG_BATCHES = ("L8-01", "L8-02", "L8-03", "L8-04", "L8-05", "L8-06")

# 拉丁字母白名单：机器输入与键帽，理由见 l7-plan.md「L8 白名单」。
_NB, _NA = r"(?<![A-Za-z0-9_])", r"(?![A-Za-z0-9_])"
LATIN_ALLOW = re.compile("|".join([
    r"https?://[^\s，。！？）」”、；]+",                              # 网址
    r"\$\([^)]*\)",                                                   # Patchouli 排版标记
    PH.pattern, r"&[0-9a-fk-or]", r"#[0-9A-Fa-f]{6}" + _NA,           # 占位符、颜色码
    r"(?:(?<=§[0-9a-fk-or])|(?<![A-Za-z0-9_]))/[a-z][a-z0-9_\-]*(?: (?:<[A-Za-z_]+>|\[[A-Za-z_]+\]|[a-z0-9_:@~^.\-<>\[\]=*/#]+))*",  # 命令（可紧跟颜色码）
    r"[a-z0-9_.\-]+:[a-z0-9_./\-*]+",                                 # 资源 ID（含通配符）
    r'\["[a-z0-9_:\-]+"(?:, ?"[a-z0-9_:\-]+")*\]',                    # 配置列表示例 ["modid"]
    _NB + r"[a-z][a-z0-9]*(?:[A-Z][a-z0-9]*)+" + _NA,                 # 驼峰配置键
    _NB + r"[a-z0-9]+(?:[_.][a-z0-9]+)+" + _NA,                       # 下划线/点分标识符
    _NB + r"[A-Z0-9]+(?:_[A-Z0-9]+)+" + _NA,
    _NB + r"(?:Shift|SHIFT|Ctrl|CTRL|Alt|ALT|Cmd|CMD) ?\+ ?[A-Z0-9]" + _NA,  # 组合键里的字母/数字键
    _NB + r"(?:Shift|SHIFT|Ctrl|CTRL|Alt|ALT|Esc|ESC|Tab|TAB|Cmd|CMD|F[1-9]|F1[0-2])" + _NA,  # 键帽
    _NB + r"[XYZ]" + _NA,                                             # 坐标轴
    _NB + r"(?=[IVX])X{0,3}(?:IX|IV|V?I{0,3})" + _NA,                 # 罗马级数 I–XXXIX
    _NB + r"TNT" + _NA,                                               # 原版中文名即 TNT
    r"\{\d+,(?:choice|lower|upper|number|date|time)(?![A-Za-z])",        # Java MessageFormat 格式名
    _NB + r"@[aeprs]" + _NA,                                          # 目标选择器
    r"\{[A-Za-z_]+: ?-?[0-9.]+[bsLlfd]?\}",                           # SNBT 示例 {Color: 4b}
    _NB + r"[0-9]+[kKMG]" + _NA,                                      # 容量规格 1k/64k/2M
    _NB + r"MC-[0-9]+" + _NA,                                         # 原版漏洞追踪编号
    _NB + r"0x[0-9A-Fa-f]+" + _NA,                                    # 十六进制数
    _NB + r"[A-Za-z0-9_\-]+\.(?:json5?|toml|txt|png|jar|cfg|snbt|log|zip)" + _NA,  # 文件名
]))
_LAT = "A-Za-zÀ-ÖØ-öø-ɏ"                                           # 不含 × ÷
LATIN = re.compile(f"[{_LAT}]")


def latin_left(s):
    """去掉白名单后仍残留的拉丁词。"""
    return re.findall(f"[{_LAT}][{_LAT}'\\-]*", LATIN_ALLOW.sub(" ", s or ""))


def sha256_file(path):
    import hashlib
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def l8_census():
    census = load_json(CENSUS_PATH)
    index = {e["key"]: e for e in census["entries"] + census["mixed_review"]}
    return census, index


def l8_sources():
    """已开始的批次 → {键: 译文}。"""
    out = {}
    for name in L8_LANG_BATCHES:
        path = os.path.join(L8_DIR, name + ".json")
        if os.path.exists(path):
            out[name] = load_json(path)
    return out


def l8_static_files():
    found = {}
    for path in sorted(glob.glob(os.path.join(ROOT, "pack/kubejs/assets/*/lang/zh_cn.json"))):
        ns = path.split(os.sep)[-3]
        found[ns] = load_json(path)
    return found


def l8_check_value(entry, val, errors, allow):
    key, src = entry["key"], entry["en_us"]
    if not isinstance(val, str):
        errors.append(f"{key}: 值不是字符串")
        return
    if src and not re.search(r"[A-Za-zÀ-ɏ㐀-鿿]", src):
        if val != src:
            errors.append(f"{key}: 无字可译的键须原样保留（源={src!r} 译={val!r}）")
        return
    if placeholders(src) != placeholders(val) and not str(allow.get(key, "")).startswith("占位符误判"):
        errors.append(f"{key}: 占位符不一致 源={placeholders(src)} 译={placeholders(val)}")
    if not val.strip():
        errors.append(f"{key}: 译文为空")
    if key in allow:
        return
    # 源文只剩单个字母（倍数 x、单位缩写等）时不强求出现中文
    words = [w for w in latin_left(src) if len(w) > 1]
    if words and not CJK.search(val):
        errors.append(f"{key}: 译文没有中文（{val!r}）")
    left = latin_left(val)
    if left:
        errors.append(f"{key}: 含白名单外拉丁字母 {sorted(set(left))[:6]}（{val[:60]!r}）")


def l8_check(quiet=False):
    errors = []
    census, index = l8_census()
    comm = census["community"]
    if not os.path.exists(os.path.join(ROOT, comm["path"])) or sha256_file(os.path.join(ROOT, comm["path"])) != comm["sha256"]:
        errors.append(f"社区包与普查不一致：{comm['path']}")
    allow = load_json(L8_ALLOW_PATH) if os.path.exists(L8_ALLOW_PATH) else {}
    for k, why in allow.items():
        if k not in index or not isinstance(why, str) or len(why) < 4:
            errors.append(f"latin-allow {k}: 不在普查或缺理由")
    alias_keys = set(load_json(ALIAS_PATH)) if os.path.exists(ALIAS_PATH) else set()
    sources = l8_sources()
    statics = l8_static_files()
    override = load_json(OVERRIDE_PATH) if os.path.exists(OVERRIDE_PATH) else {}
    flat_override = {}
    for ns, kv in override.items():
        for k, v in kv.items():
            e = index.get(k)
            if e is None:
                errors.append(f"覆盖 {k}: 不在普查（可能覆盖已有真中文）")
                continue
            if e["kind"] not in ("B", "C"):
                errors.append(f"覆盖 {k}: 类别 {e['kind']} 不准覆盖")
            if k in alias_keys:
                errors.append(f"覆盖 {k}: 与 liandong 别名键重复")
            flat_override[k] = v
    # 同键多命名空间：语言表逐命名空间载入，社区包在别的命名空间也定义同一键时会压过本包。
    # 允许的命名空间 = 普查命名空间 + 社区包实测「同键不同值」列表（l8/override-namespaces.json），
    # 列表由 l8_namespaces.py 从固定哈希的社区包复算，这里每次复算核对，不放宽其他守卫。
    from l8_namespaces import check_override
    errors.extend(check_override(override, index))
    static_l8 = {}
    for ns, kv in statics.items():
        for k, v in kv.items():
            e = index.get(k)
            if e is None:
                continue
            if e["kind"] != "A":
                # L2–L5 旧静态译文被社区包压住（普查记为 B/C），由覆盖接管，此处不计。
                continue
            if e["namespace"] != ns:
                errors.append(f"静态 {k}: 放在 {ns} ≠ 普查 {e['namespace']}")
            static_l8[k] = v
    for batch, kv in sources.items():
        for k, v in kv.items():
            e = index.get(k)
            if e is None or e["batch"] != batch:
                errors.append(f"{batch} 源 {k}: 不属于本批")
                continue
            placed = static_l8.get(k) if e["kind"] == "A" else flat_override.get(k)
            if placed != v:
                errors.append(f"{batch} 源 {k}: 未按源写入 pack（运行 l8_apply.py）")
    srckeys = {k for kv in sources.values() for k in kv}
    for k in list(flat_override) + list(static_l8):
        if k not in srckeys:
            errors.append(f"{k}: pack 中有 L8 键但译文源没有")
    counts = {}
    for batch in sources:
        keys = [k for k, e in index.items() if e["batch"] == batch]
        n_err = len(errors)
        for k in keys:
            e = index[k]
            val = flat_override.get(k, static_l8.get(k, e["effective_zh_cn"]))
            if val is None:
                errors.append(f"{batch} {k}: 缺译文")
                continue
            l8_check_value(e, val, errors, allow)
        counts[batch] = (len(keys), len(sources[batch]), len(errors) - n_err)
    # 元数据简介不在 jar 的 en_us 普通键表中，单独按元数据普查校验。
    if os.path.exists(os.path.join(L8_DIR, "L8-meta.json")):
        from l8_meta import check as check_meta
        meta_errors, _ = check_meta(quiet=quiet)
        errors.extend(meta_errors)
    if not quiet:
        for batch, (total, written, bad) in counts.items():
            print(f"[{batch}] 普查 {total} 键，本批写入 {written}，错误 {bad}")
        print(f"[L8] 覆盖 {len(flat_override)} 键 / 静态 {len(static_l8)} 键，总错误 {len(errors)}")
        for e in errors[:200]:
            print("  错误 " + e)
    return errors


def main(argv):
    if "--file" in argv:
        i = argv.index("--file")
        path = argv[i + 1]
        if "--jar" not in argv:
            print("--file 需要 --jar", file=sys.stderr)
            return 2
        jar = argv[argv.index("--jar") + 1]
        hit = next((e for e in entries() if e["jar"] == jar), None)
        ns = hit["ns"] if hit else "unknown"
        classes = hit["classes"] if hit else ["P1", "P2", "P3"]
        allow = hit.get("allow", []) if hit else []
        _, errors, _ = check_file(path, jar, classes, ns, check_path=False,
                                  existing_zh=existing_zh_index(), allow_classes=allow)
        return 0 if not errors else 1

    db = load_json(KEYS_PATH)
    glossary = load_json(GLOSSARY_PATH) if os.path.exists(GLOSSARY_PATH) else {}
    alias_keys = set(load_json(ALIAS_PATH).keys()) if os.path.exists(ALIAS_PATH) else set()
    existing_zh = existing_zh_index()
    names = [a for a in argv if not a.startswith("-")] or list(BATCHES) + ["l8"]
    # 旧批次与 L8 共用静态文件；只放行本命名空间、已交付的 A 类精确键。
    _, l8_index = l8_census()
    delivered = {k for kv in l8_sources().values() for k in kv}
    extra_by_ns = {}
    for k in delivered:
        e = l8_index.get(k)
        if e and e["kind"] == "A":
            extra_by_ns.setdefault(e["namespace"], set()).add(k)
    selfauthored = {}
    if os.path.exists(SELFAUTHORED_PATH):
        for ns, keys in (load_json(SELFAUTHORED_PATH).get("namespaces") or {}).items():
            selfauthored.setdefault(ns, set()).update(keys)
    # 自补键白名单自检：登记过的键必须真的写在对应命名空间文件里且是中文，避免白名单腐烂。
    bad_pre = 0
    for ns, keys in selfauthored.items():
        path = os.path.join(ROOT, "pack/kubejs/assets", ns, "lang", "zh_cn.json")
        if not os.path.exists(path):
            print(f"[selfauthored] 缺少 {path}", file=sys.stderr)
            bad_pre = 1
            continue
        data = load_json(path)
        for k in sorted(keys):
            if k not in data:
                print(f"[selfauthored] {ns} 缺键 {k}", file=sys.stderr)
                bad_pre = 1
            elif not re.search(r"[\u4e00-\u9fff]", data[k]):
                print(f"[selfauthored] {ns} {k} 不是中文", file=sys.stderr)
                bad_pre = 1
    bad = 0
    for name in names:
        if name == "l8":
            bad += bool(l8_check())
            continue
        if name not in BATCHES:
            print(f"未知批次：{name}", file=sys.stderr)
            return 2
        for b in BATCHES[name]:
            path = os.path.join(ROOT, "pack/kubejs/assets", b["ns"], "lang/zh_cn.json")
            if not os.path.exists(path):
                print(f"[{name}] 缺少 {path}", file=sys.stderr)
                bad += 1
                continue
            _, errors, _ = check_file(path, b["jar"], b["classes"], b["ns"], db, glossary, alias_keys,
                                      existing_zh=existing_zh, allow_classes=b.get("allow", []),
                                      additional_keys=extra_by_ns.get(b["ns"], ()),
                                      selfauthored=selfauthored.get(b["ns"], set()))
            bad += bool(errors)
    return 0 if bad == 0 and bad_pre == 0 else 1


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
