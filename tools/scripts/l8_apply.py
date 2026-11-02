#!/usr/bin/env python3
"""L8：把 tools/reports/lang/l8/L8-0x.json（键→译文）按 L7 普查写入 pack。

  A 缺键 → pack/kubejs/assets/<ns>/lang/zh_cn.json（按键合并，保留文件里其他键与顺序）
  B/C   → pack/kubejs/assets/liandong/lang_override/zh_cn.json（{ns:{键:译文}}，client_scripts 置顶生成）

只按键写入、不删除别的键；译文源是唯一真源，重复运行结果相同。写完请跑 verify_lang.py l8。
B/C 的键按 l8_namespaces.py 复算结果写入「普查命名空间 + 社区包同键不同值的命名空间」，
避免后载入的命名空间把译文压回去。
用法：python3 tools/scripts/l8_apply.py [批次 ...]    # 缺省为全部已有源文件
"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools/scripts"))
import verify_lang as v  # noqa: E402
import l8_namespaces as l8ns  # noqa: E402


def dump(path, data):
    text = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    os.makedirs(os.path.dirname(path), exist_ok=True)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            if f.read() == text:
                return  # 内容未变就不改 mtime，免得交接体检把整批静态文件当成新改动
    with open(path, "w", encoding="utf-8") as f:
        f.write(text)


def main(argv):
    _, index = v.l8_census()
    sources = v.l8_sources()
    names = argv or list(sources)
    override = v.load_json(v.OVERRIDE_PATH) if os.path.exists(v.OVERRIDE_PATH) else {}
    statics = {}
    for name in names:
        for key, zh in sources.get(name, {}).items():
            e = index.get(key)
            if e is None or e["batch"] != name:
                print(f"跳过 {name} {key}：不属于本批", file=sys.stderr)
                continue
            ns = e["namespace"]
            if e["kind"] == "A":
                if ns not in statics:
                    path = os.path.join(ROOT, "pack/kubejs/assets", ns, "lang/zh_cn.json")
                    statics[ns] = v.load_json(path) if os.path.exists(path) else {}
                statics[ns][key] = zh
            else:
                required = [ns, *l8ns.extras_for(key, ns, zh)]
                for old_ns in list(override):
                    override[old_ns].pop(key, None)
                for target_ns in required:
                    override.setdefault(target_ns, {})[key] = zh
    for ns in [n for n, data in override.items() if not data]:
        del override[ns]
    for ns, data in statics.items():
        dump(os.path.join(ROOT, "pack/kubejs/assets", ns, "lang/zh_cn.json"), data)
    dump(v.OVERRIDE_PATH, {ns: override[ns] for ns in sorted(override)})
    print(f"写入：静态 {sum(len(d) for d in statics.values())} 键（{len(statics)} 个命名空间），"
          f"覆盖共 {sum(len(d) for d in override.values())} 键")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
