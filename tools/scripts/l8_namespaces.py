#!/usr/bin/env python3
"""L8 同键多命名空间覆盖（返修 R1，见 docs/任务/L8-全量汉化补齐.md「22:45 Claude 验收」）。

背景：语言表按资源命名空间逐表载入，同一语言键若在社区包多个
`assets/<ns>/lang/zh_cn.json` 中出现，后载入者胜。只把覆盖写在普查命名空间，
会输给社区包里的其他命名空间（实测 5 键）。本脚本从社区包（路径与 sha256 由
l7-census.json 固定）复算出「同键、不同值」的其余命名空间，写入
`tools/reports/lang/l8/override-namespaces.json` 作为精确清单；verify_lang 用同一
复算结果做守卫，l8_apply 按复算结果把同键写入全部命名空间。

用法：
  python3 tools/scripts/l8_namespaces.py --write   # 重新生成清单（社区包不变时结果相同）
  python3 tools/scripts/l8_namespaces.py --check   # 只核对清单与复算是否一致
"""
import json
import os
import sys
import zipfile

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
CENSUS_PATH = os.path.join(ROOT, "tools/reports/lang/l7-census.json")
OVERRIDE_PATH = os.path.join(ROOT, "pack/kubejs/assets/liandong/lang_override/zh_cn.json")
LIST_PATH = os.path.join(ROOT, "tools/reports/lang/l8/override-namespaces.json")


def load_json(path):
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def census_index(census=None):
    census = census or load_json(CENSUS_PATH)
    return {e["key"]: e for e in census["entries"] + census["mixed_review"]}


def _community():
    """社区包里所有 assets/<ns>/lang/zh_cn.json → {ns: {键: 值}}，只读一次。"""
    global _COMMUNITY
    if _COMMUNITY is not None:
        return _COMMUNITY
    census = load_json(CENSUS_PATH)
    path = os.path.join(ROOT, census["community"]["path"])
    data = {}
    with zipfile.ZipFile(path) as z:
        for name in z.namelist():
            parts = name.split("/")
            if len(parts) != 4 or parts[0] != "assets" or parts[2] != "lang" or parts[3] != "zh_cn.json":
                continue
            try:
                table = json.loads(z.read(name).decode("utf-8"))
            except (UnicodeDecodeError, json.JSONDecodeError):
                continue
            if isinstance(table, dict):
                data[parts[1]] = {k: v for k, v in table.items() if isinstance(v, str)}
    _COMMUNITY = data
    return data


_COMMUNITY = None


def community_values(key, comm=None):
    """社区包中该键出现的 {命名空间: 值}。"""
    comm = comm or _community()
    return {ns: table[key] for ns, table in comm.items() if key in table}


def extras_for(key, base_ns, value, comm=None):
    """除普查命名空间外，社区包中同键且值不同的命名空间（需要一并覆盖）。"""
    return sorted(ns for ns, val in community_values(key, comm).items()
                  if ns != base_ns and val != value)


def expected(override, index=None, comm=None):
    """按 pack 里现有覆盖值复算：{键: {"census_namespace":…, "extra": […], "value": …}}。"""
    index = index or census_index()
    comm = comm or _community()
    flat = {}
    for kv in override.values():
        for k, v in kv.items():
            if k in flat and flat[k] != v:
                raise ValueError(f"覆盖 {k}: 多个命名空间值不一致")
            flat[k] = v
    out = {}
    for key, value in flat.items():
        entry = index.get(key)
        if entry is None:
            continue
        base = entry["namespace"]
        extras = extras_for(key, base, value, comm)
        if extras:
            out[key] = {"census_namespace": base, "extra": extras, "value": value}
    return out


def placement_errors(override, index, comm):
    """守卫：每个覆盖键必须写在「普查命名空间 + 社区包同键不同值的命名空间」的全部位置。

    返回 (errors, flat)：flat 为 {键: 值}，供上层构造 flat_override。
    """
    errors = []
    flat = {}
    placed = {}
    for ns, kv in override.items():
        for k, v in kv.items():
            placed.setdefault(k, {})[ns] = v
            if k in flat and flat[k] != v:
                errors.append(f"覆盖 {k}: 命名空间 {ns} 的值与其他命名空间不一致")
            flat.setdefault(k, v)
    for key, value in flat.items():
        entry = index.get(key)
        if entry is None:
            continue  # verify_lang 另有「不在普查」错误
        base = entry["namespace"]
        extras = extras_for(key, base, value, comm)
        required = {base, *extras}
        actual = set(placed[key])
        missing = sorted(required - actual)
        unknown = sorted(actual - required)
        if missing:
            errors.append(f"覆盖 {key}: 缺少命名空间 {missing}（社区包同键不同值，会被压过）")
        if unknown:
            errors.append(f"覆盖 {key}: 多出命名空间 {unknown}（不在普查与社区包实测列表内）")
        # 全量检查：社区包里仍有未覆盖且值不同的命名空间 → 该键仍会显示旧值。
        uncovered = sorted(ns for ns, val in community_values(key, comm).items()
                           if val != value and ns not in actual)
        if uncovered:
            errors.append(f"覆盖 {key}: 社区包 {uncovered} 仍为不同值且未覆盖")
    return errors, flat


def check_override(override, index, comm=None):
    """verify_lang 守卫：placement_errors + 清单文件与社区包复算一致。"""
    comm = comm or _community()
    errors, _ = placement_errors(override, index, comm)
    if os.path.exists(LIST_PATH):
        recorded = (load_json(LIST_PATH).get("keys") or {})
    else:
        recorded = {}
    recomputed = expected(override, index, comm)
    for key in sorted(set(recorded) | set(recomputed)):
        r = recorded.get(key, {})
        e = recomputed.get(key, {})
        if r.get("census_namespace") != e.get("census_namespace") or r.get("extra") != e.get("extra"):
            errors.append(f"覆盖清单 {key}: 记录 {r.get('extra')} ≠ 社区包复算 {e.get('extra')}（运行 l8_namespaces.py --write）")
    return errors


def write_list():
    override = load_json(OVERRIDE_PATH)
    index = census_index()
    census = load_json(CENSUS_PATH)
    comm = _community()
    rows = expected(override, index, comm)
    keys = {}
    for key in sorted(rows):
        row = rows[key]
        reasons = []
        for ns in row["extra"]:
            old = community_values(key, comm).get(ns)
            reasons.append(f"社区包 assets/{ns}/lang/zh_cn.json 同键值为「{old}」，与本包译文不同")
        keys[key] = {
            "census_namespace": row["census_namespace"],
            "extra": row["extra"],
            "reason": "；".join(reasons),
        }
    payload = {
        "schema": 1,
        "note": "同键多命名空间覆盖清单：语言表逐命名空间载入、后载入者胜；社区包在多个命名空间定义同一键时，本包须在各命名空间都写入译文。本文件由 tools/scripts/l8_namespaces.py 从社区包复算生成，verify_lang.py 每次复算核对。",
        "community": {"path": census["community"]["path"], "sha256": census["community"]["sha256"]},
        "keys": keys,
    }
    os.makedirs(os.path.dirname(LIST_PATH), exist_ok=True)
    with open(LIST_PATH, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        f.write("\n")
    print(f"写入 {LIST_PATH}：{len(keys)} 键")
    for key, row in keys.items():
        print(f"  {key} ← +{row['extra']}")
    return 0


def main(argv):
    if "--write" in argv:
        return write_list()
    errors = check_override(load_json(OVERRIDE_PATH), census_index())
    for e in errors:
        print("错误 " + e)
    print(f"同键多命名空间检查：错误 {len(errors)}")
    return 1 if errors else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
