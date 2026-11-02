#!/usr/bin/env python3
"""L8：把 tools/reports/lang/l8/work/<批次>.txt（序号<TAB>JSON字符串）转成 l8/<批次>.json（键→译文）。"""
import json
import os
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.join(ROOT, "tools/scripts"))
import verify_lang as v  # noqa: E402


def main(argv):
    census = v.load_json(v.CENSUS_PATH)
    allent = census["entries"] + census["mixed_review"]
    for batch in argv:
        rows = [e for e in allent if e["batch"] == batch]
        out, bad = {}, 0
        with open(os.path.join(v.L8_DIR, "work", batch + ".txt"), encoding="utf-8") as f:
            for n, line in enumerate(f, 1):
                if not line.strip() or line.startswith("#"):
                    continue
                idx, _, val = line.rstrip("\n").partition("\t")
                try:
                    key = rows[int(idx)]["key"]
                    out[key] = json.loads(val)
                except (ValueError, IndexError) as e:
                    print(f"{batch}.txt 第{n}行无法解析：{e}", file=sys.stderr)
                    bad += 1
        with open(os.path.join(v.L8_DIR, batch + ".json"), "w", encoding="utf-8") as f:
            json.dump(out, f, ensure_ascii=False, indent=1)
            f.write("\n")
        print(f"{batch}: {len(out)} 条 / 本批 {len(rows)}，解析失败 {bad}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
