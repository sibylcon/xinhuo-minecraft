#!/usr/bin/env python3
"""写卡自检：Claude 写完或改完卡后跑，挡住以往「卡写错」里能机械发现的几类。

用法：python3 tools/scripts/cardcheck.py docs/任务/H6b-原建筑可替换格.md [更多卡...]
      不带参数 = 查任务板「在途」表里的卡。
只查形状，不评判设计好坏；每条提示要么改卡，要么确认无误后忽略。
来由（docs/任务 各卡「需总监」记录）：
  - H5/H8b/H1：卡里写死坐标/断言，与实际不符，或同卡前后两处数字不一致
  - K26a/H5/W3v：验收要做的事超出写入范围
  - K26a：「全部/每个」类交付没有停止线，执行者穷举
"""
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
TASKS = ROOT / "docs" / "任务"

COORD = re.compile(r"\(\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*,\s*-?\d+(?:\.\d+)?\s*\)")
OPEN_ENDED = re.compile(r"全部|所有|每个|每件|全量|穷举|逐个|逐条")
STOP_LINE = re.compile(r"收口|停止|上限|至多|最多|只查|只做|够用|为止|不超过|≤")
PATHLIKE = re.compile(r"`([^`\s]+\.(?:js|py|json|md|toml|mcmeta|snbt))`")


def body_of(text):
    cut = text.find("## 执行记录")
    return text if cut < 0 else text[:cut]


def section(body, name):
    m = re.search(rf"^## {name}[^\n]*\n(.*?)(?=^## |\Z)", body, re.S | re.M)
    return m.group(1) if m else ""


def check(path):
    text = path.read_text(encoding="utf-8")
    body = body_of(text)
    out = []
    size = len(body.encode("utf-8"))
    if size > 8192:
        out.append(f"✗ 正文 {size}B 超 8KB：数据挪进配置文件或拆卡")
    elif size > 4096:
        out.append(f"! 正文 {size}B 超 4KB 目标")

    head = body[:600]
    if "写入范围" not in head:
        out.append("✗ 头部没有「写入范围」")
    for name in ("目标", "验收"):
        if not section(body, name).strip():
            out.append(f"✗ 缺「## {name}」")

    for m in COORD.finditer(body):
        line = body[: m.start()].count("\n") + 1
        out.append(f"! 第{line}行写了坐标 {m.group(0)}：数据只放一处，改成配置文件名＋键；"
                   "确需写的，标出处且已用命令核实")

    goal = section(body, "交付") + section(body, "验收") + section(body, "目标")
    if OPEN_ENDED.search(goal) and not STOP_LINE.search(goal):
        out.append("! 交付/验收有「全部/每个」类说法但没写停止线（做到哪就算完）")

    scope_line = next((l for l in head.splitlines() if "写入范围" in l), "")
    scope = {Path(x).name for x in PATHLIKE.findall(scope_line)}
    acc = section(body, "验收")
    for p in sorted(set(PATHLIKE.findall(acc))):
        if p.startswith("tools/scenarios/") or p.startswith("tools/reports/"):
            continue
        if Path(p).name not in scope and "写入范围" not in acc.split(p, 1)[1][:40]:
            if re.search(rf"(改|同步|更新|写进|刷新)[^\n]{{0,20}}`{re.escape(p)}`|`{re.escape(p)}`[^\n]{{0,20}}(改|同步|更新|刷新)", acc):
                out.append(f"✗ 验收要改 `{p}`，但它不在写入范围")
    return out


def queued_cards():
    readme = (TASKS / "README.md").read_text(encoding="utf-8")
    seg = readme.split("## 在途", 1)[-1].split("\n## ", 1)[0]
    rows = [re.search(r"\]\(([^)]+\.md)\)", l) for l in seg.splitlines() if l.startswith("| [")]
    return [TASKS / m.group(1) for m in rows
            if m and (TASKS / m.group(1)).exists() and "计划" not in m.group(1)]


def main():
    paths = [Path(a) for a in sys.argv[1:]] or queued_cards()
    bad = 0
    for p in paths:
        msgs = check(p)
        mark = "✓" if not msgs else ("✗" if any(m.startswith("✗") for m in msgs) else "!")
        print(f"{mark} {p.name}")
        for m in msgs:
            print(f"    {m}")
        bad += any(m.startswith("✗") for m in msgs)
    sys.exit(1 if bad else 0)


if __name__ == "__main__":
    main()
