#!/usr/bin/env python3
"""调度器离线测试：全部用 fake 引擎，不花任何额度。python3 tools/ai/test_dispatch.py"""
import importlib.util
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
from pathlib import Path

SRC = Path(__file__).with_name("dispatch.py")
WORKER = r'''#!/bin/bash
# 第一个参数是行为
R=tools/reports/ai/T1; mkdir -p "$R"
case "$PROMPT" in *任务\ T2*) R=tools/reports/ai/T2; mkdir -p "$R";; esac
case "$1" in
  good)    echo 新内容 > docs/a.md; printf '完成\n改了a\n' > "$R/结果.md";;
  outside) echo 坏 > pack/x.txt; echo 新文件 > pack/new.txt; printf '完成\n' > "$R/结果.md";;
  stuck)   echo 半成品 > docs/a.md; printf '卡住\n' > "$R/结果.md";;
  limit)   echo 'usage limit reached' >&2; exit 1;;
  pass)    echo '看过了'; echo '结论：通过';;
  reject)  echo 'a.md 写错'; echo '结论：退回';;
  mumble)  echo '我觉得还行';;
  blame)   echo '断言写错了'; echo '归因：夹具';;
  blamem)  echo '模型没做对'; echo '归因：模型';;
  outscope) echo '需总监：要改范围外的 x.json'; echo '结论：退回';;
  slow)    sleep 2; f=docs/a.md; case "$R" in *T2) f=docs/b.md;; esac; echo 并行 > $f; printf '完成\n' > "$R/结果.md";;
  crash)   echo 工具坏了 >&2; exit 3;;
  silent)  echo 只说话不干活;;
  half)    echo 上一轮 > docs/b.md; echo 半成品 > docs/a.md; printf '卡住\n' > "$R/结果.md";;
  needfix) echo 'session id: abc'; case "$PROMPT" in *只修下面*) [ "$RESUMED" = abc ] && echo 对 > docs/a.md;; *) echo 错 > docs/a.md;; esac; printf '完成\n' > "$R/结果.md";;
  ask)     printf '需总监\n任务卡写错了\n' > "$R/结果.md";;
  reset)   echo 半成品 > docs/a.md; echo "You've reached your 5-hour usage limit. Resets in 34m (4:13 PM)." >&2; exit 1;;
  seen)    grep -q 半成品 docs/a.md && echo 接上了 > docs/a.md && printf '完成\n' > "$R/结果.md";;
  race)    echo 任务版 > docs/a.md; echo 主线抢先 > "$MAIN/docs/a.md"; printf '完成\n' > "$R/结果.md";;
esac
'''


def setup(chain_a, chain_b, review="fake:w.sh:pass"):
    d = Path(tempfile.mkdtemp())
    for p in ("tools/ai", "docs", "pack", "work"):
        (d / p).mkdir(parents=True)
    shutil.copy(SRC, d / "tools/ai/dispatch.py")
    (d / "w.sh").write_text(WORKER)
    (d / "docs/a.md").write_text("原内容\n")
    (d / "pack/x.txt").write_text("原包\n")
    (d / "docs/b.md").write_text("原b\n")
    (d / "STATUS.md").write_text("- 执行者：无\n")
    (d / ".gitignore").write_text("/work\n/tools/reports\n/tools/ai/queue.json\n/tools/ai/运行状态.md\n/tools/ai/战绩.jsonl\n/tools/ai/经验.md\n/w.sh\n")
    cfg = {"roles": {"低": {"chain": chain_a, "next": "高"}, "高": {"chain": chain_b, "next": None}},
           "review": {"fake": review, "codex": review}, "cooldown_minutes": 60, "timeout_minutes": 1}
    (d / "tools/ai/roles.json").write_text(json.dumps(cfg, ensure_ascii=False))
    q = {"tasks": [{"id": "T1", "title": "测试", "role": "低", "brief": "改 a", "write": ["docs/a.md"]}]}
    (d / "tools/ai/queue.json").write_text(json.dumps(q, ensure_ascii=False))
    for c in (["init", "-qb", "main"], ["config", "user.name", "t"], ["config", "user.email", "t@t"], ["add", "-A"], ["commit", "-qm", "基线"]):
        subprocess.run(["git", *c], cwd=d, check=True)
    return d


def go(d, *cmd):
    env = {**os.environ, "AI_ROOT": str(d), "MAIN": str(d)}
    subprocess.run([sys.executable, str(d / "tools/ai/dispatch.py"), *(cmd or ["next"])], env=env, capture_output=True, text=True, timeout=60)
    return json.loads((d / "tools/ai/queue.json").read_text("utf-8"))["tasks"][0]


CASES = []


def case(fn):
    CASES.append(fn)
    return fn


def clean(d):
    assert "work/wt" not in subprocess.run(["git", "worktree", "list"], cwd=d, capture_output=True, text=True).stdout


@case
def 正常完成合并回主线():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    t = go(d)
    assert t["status"] == "完成", t
    assert (d / "docs/a.md").read_text().strip() == "新内容"
    log = subprocess.run(["git", "log", "--oneline"], cwd=d, capture_output=True, text=True).stdout
    assert "合并 T1" in log, log
    clean(d)


@case
def 越权改动不进主线且分支留底():
    d = setup(["fake:w.sh:outside"], ["fake:w.sh:outside"])
    t = go(d)
    assert t["status"] == "已停止", t
    assert (d / "pack/x.txt").read_text().strip() == "原包"
    assert not (d / "pack/new.txt").exists()
    kept = subprocess.run(["git", "show", "ai/T1-1:pack/x.txt"], cwd=d, capture_output=True, text=True).stdout
    assert kept.strip() == "坏", kept
    clean(d)


@case
def 失败后升级到高档():
    d = setup(["fake:w.sh:stuck"], ["fake:w.sh:good"])
    t = go(d)
    assert t["status"] == "完成" and (d / "docs/a.md").read_text().strip() == "新内容", t


@case
def 额度耗尽进入冷却():
    d = setup(["fake:w.sh:limit"], ["fake:w.sh:good"])
    t = go(d)
    assert t["status"] == "等额度", t
    state = json.loads((d / "work/ai-state.json").read_text("utf-8"))
    assert "fake" in state["cooldown"]
    assert go(d, "loop", "1")["status"] == "等额度"  # 超时说明在空转


@case
def 复核退回不进主线():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"], review="fake:w.sh:reject")
    t = go(d)
    assert t["status"] == "已停止", t
    assert (d / "docs/a.md").read_text().strip() == "原内容"


@case
def 复核含糊时停下等人():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"], review="fake:w.sh:mumble")
    t = go(d)
    assert t["status"] == "等复核", t
    assert (d / "docs/a.md").read_text().strip() == "原内容"


@case
def 有人占用时不跑():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    (d / "STATUS.md").write_text("- 执行者：Codex（G9）\n")
    t = go(d)
    assert t.get("status", "待办") == "待办", t


@case
def 主线未提交改动先存档再开工():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    (d / "docs/b.md").write_text("手改\n")
    t = go(d)
    assert t["status"] == "完成", t
    assert (d / "docs/b.md").read_text().strip() == "手改"


@case
def 与主线冲突时不强合():
    d = setup(["fake:w.sh:race"], ["fake:w.sh:race"])
    t = go(d)
    assert t["status"] == "等合并", t
    assert (d / "docs/a.md").read_text().strip() == "主线抢先"
    assert not (d / ".git/MERGE_HEAD").exists()


@case
def 不重叠的任务并行且全部合并():
    d = setup(["fake:w.sh:slow"], ["fake:w.sh:slow"])
    q = {"tasks": [{"id": "T1", "title": "甲", "role": "低", "brief": "a", "write": ["docs/a.md"]},
                   {"id": "T2", "title": "乙", "role": "低", "brief": "b", "write": ["docs/b.md"]}]}
    (d / "tools/ai/queue.json").write_text(json.dumps(q, ensure_ascii=False))
    start = time.time()
    go(d, "loop", "2")
    spent = time.time() - start
    tasks = json.loads((d / "tools/ai/queue.json").read_text("utf-8"))["tasks"]
    assert [x["status"] for x in tasks] == ["完成", "完成"], tasks
    assert (d / "docs/a.md").read_text().strip() == "并行" and (d / "docs/b.md").read_text().strip() == "并行"
    assert spent < 7, spent  # 串行至少要 8 秒（各执行+复核）
    clean(d)


@case
def 工具报错先换同级不升档():
    for bad in ("crash", "silent"):
        d = setup([f"fake:w.sh:{bad}", "fake:w.sh:good"], ["fake:w.sh:stuck"])
        t = go(d)
        assert t["status"] == "完成" and t["rounds"] == 2, t


@case
def 升档后接着上一轮成果做():
    d = setup(["fake:w.sh:half"], ["fake:w.sh:good"])
    q = json.loads((d / "tools/ai/queue.json").read_text("utf-8"))
    q["tasks"][0]["write"] = ["docs/a.md", "docs/b.md"]
    (d / "tools/ai/queue.json").write_text(json.dumps(q, ensure_ascii=False))
    t = go(d)
    assert t["status"] == "完成", t
    assert (d / "docs/b.md").read_text().strip() == "上一轮", "上一轮成果丢了"
    assert (d / "docs/a.md").read_text().strip() == "新内容"
    left = subprocess.run(["git", "branch"], cwd=d, capture_output=True, text=True).stdout
    assert "ai/T1" not in left, left


@case
def 等复核的任务补复核不重做():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:stuck"], review="fake:w.sh:mumble")
    t = go(d)
    assert t["status"] == "等复核" and t["hold"], t
    cfg = json.loads((d / "tools/ai/roles.json").read_text("utf-8"))
    cfg["review"]["fake"] = ["fake:w.sh:mumble", "fake:w.sh:pass"]
    (d / "tools/ai/roles.json").write_text(json.dumps(cfg, ensure_ascii=False))
    t = go(d)
    assert t["status"] == "完成" and t["rounds"] == 1, t
    assert (d / "docs/a.md").read_text().strip() == "新内容"
    clean(d)


@case
def 一张失败不拦别张且不空转():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    cfg = json.loads((d / "tools/ai/roles.json").read_text("utf-8"))
    cfg["roles"]["坏"] = {"chain": ["fake:w.sh:stuck"], "next": None}
    (d / "tools/ai/roles.json").write_text(json.dumps(cfg, ensure_ascii=False))
    q = {"tasks": [{"id": "T9", "title": "甲", "role": "坏", "brief": "a", "write": ["docs/b.md"]},
                   {"id": "T1", "title": "乙", "role": "低", "brief": "b", "write": ["docs/a.md"]}]}
    (d / "tools/ai/queue.json").write_text(json.dumps(q, ensure_ascii=False))
    go(d, "loop", "1")
    tasks = json.loads((d / "tools/ai/queue.json").read_text("utf-8"))["tasks"]
    assert tasks[0]["status"] == "已停止", tasks
    assert (d / "docs/a.md").read_text().strip() == "新内容", tasks


@case
def 被打断的任务重新排队():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    q = json.loads((d / "tools/ai/queue.json").read_text("utf-8"))
    q["tasks"][0]["status"] = "进行中"
    (d / "tools/ai/queue.json").write_text(json.dumps(q, ensure_ascii=False))
    assert go(d)["status"] == "完成"


@case
def 联网任务不派给Codex():
    d = setup(["codex:不存在:low", "fake:w.sh:good"], ["fake:w.sh:good"])
    q = json.loads((d / "tools/ai/queue.json").read_text("utf-8"))
    q["tasks"][0]["net"] = True
    (d / "tools/ai/queue.json").write_text(json.dumps(q, ensure_ascii=False))
    t = go(d)
    assert t["status"] == "完成" and t["rounds"] == 1, t


def module(d):
    os.environ["AI_ROOT"] = str(d)
    spec = importlib.util.spec_from_file_location("dispatch_t", d / "tools/ai/dispatch.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


@case
def 额度只冷却用完的模型():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    assert m.cool_key("cmd:a:high") == "cmd:a" and m.cool_key("codex:a:high") == "codex"
    m.set_cooldown("cmd:a:high", 60)
    assert m.cooled("cmd:a:high") and not m.cooled("cmd:b:high")


@case
def 解析用量和最终文字():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    row = json.dumps({"type": "result", "finalText": "结论：通过", "usage": {"inputTokens": 1000000, "outputTokens": 0}})
    text, usage = m.parse_cmd('{"type":"event"}\n' + row)
    assert text == "结论：通过" and usage["inputTokens"] == 1000000
    assert m.parse_cmd("usage limit reached") == ("usage limit reached", None)
    assert m.tokens_of("x\n[用量] " + json.dumps(usage) + "\n") == usage
    assert m.tokens_of("tokens used\n82,776\n") == {"total": 82776}
    assert m.cost_of("p", usage, {"goat": {"prices": {"p": [2, 10, 0.1, 20]}}}) == 2
    assert m.cost_of("p", {"inputTokens": 1000000, "outputTokens": 0, "cacheReadTokens": 1000000}, {"goat": {"prices": {"p": [2, 10, 0.1, 20]}}}) == 0.1


@case
def 进行中的轮不算成功():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    logdir = m.REPORTS / "T1"
    logdir.mkdir(parents=True)
    (logdir / "1-执行.log").write_text("[cmd:甲:high]\n", "utf-8")
    (logdir / "1-问题.md").write_text("复核退回：错", "utf-8")
    (logdir / "2-执行.log").write_text("[cmd:乙:high]\n", "utf-8")
    t = {"id": "T1", "status": "进行中"}
    assert [r["state"] for r in m.rounds(t)] == ["没过", "进行中"]
    assert m.rounds({"id": "T1", "status": "完成"})[1]["state"] == "通过"


@case
def 便宜梯队按能力跳过():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    cfg = {"first": {"数据": ["cmd:甲:high", "cmd:乙:high"]}, "cheap_skip_after": 3}
    m.record_of = lambda t: {"甲": [3, 0], "乙": [3, 1]}
    assert m.ladder({"role": "数据"}, cfg) == ["cmd:乙:high"]
    cfg["probe_every"] = 1  # 到了复试的那张，弱模型也放回来
    assert m.ladder({"role": "数据"}, cfg) == ["cmd:甲:high", "cmd:乙:high"]
    del cfg["probe_every"]
    assert m.ladder({"role": "数据", "hard": True}, cfg) == []


@case
def 权限放开写入靠沙箱限制():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    seen = []
    m.subprocess = type("S", (), {"run": lambda args, **k: seen.append(args) or type("R", (), {"returncode": 0, "stdout": "", "stderr": ""})(),
                                  "TimeoutExpired": subprocess.TimeoutExpired, "DEVNULL": subprocess.DEVNULL})
    m.call("cmd:x:high", "p", d, False, 5)
    m.call("cmd:x:high", "p", d, True, 5)
    assert "--yolo" in seen[0] and "--yolo" in seen[1], seen  # 复核也要能跑工具，否则中途收尾
    assert m.sandbox_profile(d, True).count("allow file-write") == 1
    assert "allow file-write" not in m.sandbox_profile(d, False)


@case
def 沙箱只放行工作区():
    d = Path(os.path.realpath(setup(["fake:w.sh:good"], ["fake:w.sh:good"])))
    m = module(d)
    tree = d / "work/wt/x"
    tree.mkdir(parents=True)
    sb = d.parent / f"{d.name}.sb"
    sb.write_text(m.sandbox_profile(tree, True))
    def touch(p):
        return subprocess.run(["sandbox-exec", "-f", str(sb), "touch", str(p)], capture_output=True).returncode
    assert touch(tree / "ok.txt") == 0
    assert touch(d / "docs/外面.txt") != 0
    sb.write_text(m.sandbox_profile(tree, False))
    assert touch(tree / "no.txt") != 0


def edit(d, **kw):
    p = d / "tools/ai/queue.json"
    q = json.loads(p.read_text("utf-8"))
    q["tasks"][0].update(kw)
    p.write_text(json.dumps(q, ensure_ascii=False))


def module(d):
    os.environ["AI_ROOT"] = str(d)
    spec = importlib.util.spec_from_file_location("dispatch_x", d / "tools/ai/dispatch.py")
    m = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(m)
    return m


@case
def 校验没过同模型同会话续修():
    d = setup(["fake:w.sh:needfix"], ["fake:w.sh:stuck"])
    edit(d, verify=["grep -q 对 docs/a.md"])
    t = go(d)
    assert t["status"] == "完成" and t["rounds"] == 2, t
    assert (d / "docs/a.md").read_text().strip() == "对"
    clean(d)


@case
def 续修用完才升档():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    edit(d, verify=["false"])
    t = go(d)
    assert t["status"] == "已停止" and t["rounds"] == 6, t  # 两档各 1 次加 2 次续修
    clean(d)


@case
def 同一项连败判夹具就停不升档不记败():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    cfg = json.loads((d / "tools/ai/roles.json").read_text("utf-8"))
    cfg["judge"] = "fake:w.sh:blame"
    (d / "tools/ai/roles.json").write_text(json.dumps(cfg, ensure_ascii=False))
    edit(d, verify=["echo '✗ run.档位 = False 用时 12'; false"])
    t = go(d)
    assert t["status"] == "已停止" and t["rounds"] == 2 and "归因夹具" in t["note"], t
    row = json.loads((d / "tools/ai/战绩.jsonl").read_text("utf-8").splitlines()[-1])
    assert row["结果"] == "不计" and row["原因"] == "夹具" and row["轮数"] == 2, row
    clean(d)


@case
def 判模型才升档并记败():
    d = setup(["fake:w.sh:good", "fake:w.sh:good2"], ["fake:w.sh:good"])
    cfg = json.loads((d / "tools/ai/roles.json").read_text("utf-8"))
    cfg["judge"] = "fake:w.sh:blamem"
    (d / "tools/ai/roles.json").write_text(json.dumps(cfg, ensure_ascii=False))
    edit(d, verify=["echo '✗ run.档位 = False'; false"])
    go(d)
    rows = [json.loads(x) for x in (d / "tools/ai/战绩.jsonl").read_text("utf-8").splitlines()]
    assert rows and all(r["结果"] == "败" and r["来源"] == "归因" for r in rows), rows
    clean(d)


@case
def 改判后战绩以最后一笔为准():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    m.tally({"id": "A", "role": "数据"}, "x:甲:y", 3, "败", "模型")
    assert m.record_of({"role": "数据"}) == {"甲": [1, 0]}
    assert m.cmd_judge("A", "甲", "不计", "夹具") == 0
    assert m.record_of({"role": "数据"}) == {}
    clean(d)


@case
def 经验库注入提示词():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    assert m.lessons() == ""
    m.cmd_learn(["add", "别比较", "JSON 文本"])
    assert "别比较 JSON 文本" in m.worker_prompt({"id": "A", "title": "t", "brief": "b"}, "")
    clean(d)


@case
def 复核说要改范围外文件就停():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"], "fake:w.sh:outscope")
    t = go(d)
    assert t["status"] == "已停止" and t["rounds"] == 1 and "要总监定" in t["note"], t


@case
def GOAT只放行两个Flash():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    cfg = json.loads((d / "tools/ai/roles.json").read_text("utf-8"))
    cfg["goat"] = {"prices": {"甲": [1, 1, 1, 1]}}
    cfg["first"] = {"低": ["cmd:贵模型:high"]}
    (d / "tools/ai/roles.json").write_text(json.dumps(cfg, ensure_ascii=False))
    try:
        module(d).roles()
    except SystemExit as e:
        assert "贵模型" in str(e)
    else:
        raise AssertionError("没拦住")


@case
def 需总监立即停不升档():
    d = setup(["fake:w.sh:ask"], ["fake:w.sh:good"])
    t = go(d)
    assert t["status"] == "已停止" and t["rounds"] == 1 and "要总监定" in t["note"], t


@case
def 环境问题不耗轮不升档():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    edit(d, verify=["echo 'FileNotFoundError: x/temurin-21/java'; false"])
    t = go(d)
    assert t["status"] == "已停止" and t["rounds"] == 1 and "环境问题" in t["note"], t


@case
def 额度按报错时间冷却且半成品不丢():
    d = setup(["fake:w.sh:reset"], ["fake:w.sh:seen"])
    t = go(d)
    assert t["status"] == "等额度" and t["base"] == "ai/T1-1", t
    assert "半成品" in subprocess.run(["git", "show", "ai/T1-1:docs/a.md"], cwd=d, capture_output=True, text=True).stdout
    left = json.loads((d / "work/ai-state.json").read_text("utf-8"))["cooldown"]["fake"] - time.time()
    assert 2000 < left < 2300, left  # 共用池：34 分钟加 2 分钟余量，整个工具都等
    (d / "work/ai-state.json").write_text("{}")
    cfg = json.loads((d / "tools/ai/roles.json").read_text("utf-8"))
    cfg["roles"]["低"]["chain"] = ["fake:w.sh:seen"]
    (d / "tools/ai/roles.json").write_text(json.dumps(cfg, ensure_ascii=False))
    t = go(d)
    assert t["status"] == "完成" and (d / "docs/a.md").read_text().strip() == "接上了", t


@case
def 等额度到点自动继续():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    m.set_cooldown("fake:w.sh:good", 0.05)
    edit(d, status="等额度")
    t = go(d, "loop", "1", "--watch")
    assert t["status"] == "完成", t


@case
def 运行中手改定义不被覆盖():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    q = m.queue()
    q["tasks"][0]["status"] = "进行中"
    edit(d, brief="新说明")
    p = d / "tools/ai/queue.json"
    disk = json.loads(p.read_text("utf-8"))
    disk["tasks"].append({"id": "T9", "title": "新", "role": "低", "brief": "b", "write": []})
    p.write_text(json.dumps(disk, ensure_ascii=False))
    m.save_queue(q)
    out = json.loads(p.read_text("utf-8"))["tasks"]
    assert out[0]["brief"] == "新说明" and out[0]["status"] == "进行中" and out[1]["id"] == "T9", out


@case
def 放回队列带提示():
    d = setup(["fake:w.sh:ask"], ["fake:w.sh:good"])
    go(d)
    r = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    edit(r, status="已停止", note="x", first_done=True)
    go(r, "retry", "T1", "看第三步")
    t = go(r, "next")
    assert t["status"] == "完成", t


@case
def 打断的补复核恢复为等复核():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    q = m.queue()
    q["tasks"][0].update(status="进行中", hold=True)
    m.recover(q)
    assert q["tasks"][0]["status"] == "等复核"


@case
def 结论取最后一次且容忍尾话():
    m = module(setup(["fake:w.sh:good"], ["fake:w.sh:good"]))
    assert m.verdict("结论：退回\n改好后\n**结论：通过**\n谢谢") == "通过"
    assert m.verdict("还行") == ""


@case
def 失败要点不被警告挤掉():
    m = module(setup(["fake:w.sh:good"], ["fake:w.sh:good"]))
    text = "✗ run.五档门槛\n" + "[12] ain/WARN mixin 噪音\n" * 500 + "通过 30 项，失败 1 项\n"
    got = m.digest(text)
    assert "✗ run.五档门槛" in got and "噪音" not in got


@case
def 便宜模型并行时各接各的卡():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    ladder = ["fake:甲:x", "fake:乙:x", "fake:丙:x"]
    assert m.spread({"id": "A"}, ladder) == ladder
    assert m.spread({"id": "B"}, ladder) == ladder[1:]
    assert m.spread({"id": "C"}, ladder) == ladder[2:]
    assert m.spread({"id": "D"}, ladder) == ladder  # 全忙按原顺序排
    m.LIVE.pop("A")
    assert m.spread({"id": "E"}, ladder) == ladder


@case
def 主程不走便宜梯队():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    cfg = {"first": {"文书": ["fake:w.sh:good"]}, "cheap_skip_after": 3, "roles": {"主程": {"chain": []}}}
    assert m.ladder({"role": "主程", "id": "x"}, cfg) == []


@case
def 每轮工作记录含执行和复核():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    go(d)
    m = module(d)
    rows = m.work_rows()
    assert [(r["工作"], r["结果"]) for r in rows] == [("复核", "通过"), ("执行", "完成")], rows
    clean(d)


@case
def 返工算执行败和复核漏放():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    go(d)
    m = module(d)
    assert m.cmd_defect("T1", "线上发现配方错") == 0
    rows = m.evaluation()
    done = next(r for r in rows if r["工种"] != "复核")
    assert done["成"] == 0 and done["返工"] == 1, rows
    check = next(r for r in rows if r["工种"] == "复核")
    assert check["漏放"] == 1 and check["成"] == 0, rows
    assert m.cmd_defect("没有这张", "x") == 2
    clean(d)


@case
def 综合分考试只作起点():
    d = setup(["fake:w.sh:good"], ["fake:w.sh:good"])
    m = module(d)
    assert m.blended(1.0, 0, 0) == 100 and m.blended(1.0, 0, 8) == 20 and m.blended(None, 3, 4) == 75
    assert m.blended(None, 0, 0) is None
    assert m.tier(90, 2) == "样本少" and m.tier(90, 3) == "主力" and m.tier(50, 3) == "少派"
    m.MODEL_DOC.parent.mkdir(exist_ok=True)
    m.MODEL_DOC.write_text("# 档案\n\n后文\n", "utf-8")
    m.write_eval()
    m.write_eval()
    text = m.MODEL_DOC.read_text("utf-8")
    assert text.count(m.EVAL_HEAD) == 1 and text.startswith("# 档案") and "后文" in text
    clean(d)


fails = 0
for c in CASES:
    try:
        c()
        print("通过", c.__name__)
    except Exception as e:
        fails += 1
        print("失败", c.__name__, repr(e)[:300])
sys.exit(1 if fails else 0)
