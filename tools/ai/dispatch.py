#!/usr/bin/env python3
"""多模型调度器：每张任务一个 git worktree 和分支，换厂商复核，通过才合并回 main。

python3 tools/ai/dispatch.py status          看队列
python3 tools/ai/dispatch.py doctor          逐个模型试通
python3 tools/ai/dispatch.py next            跑下一张可自动的任务
python3 tools/ai/dispatch.py loop [并行数]   连续跑到队列空，写入范围重叠的任务不同时跑
python3 tools/ai/dispatch.py run <id>        指定跑一张

失败的分支保留在 ai/<id>-<次数>，main 不受影响。
发布、改线上、动世界和玩家数据不进队列，由 Claude 与人工流程处理。
"""
import fcntl
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from pathlib import Path

ROOT = Path(os.environ.get("AI_ROOT", Path(__file__).resolve().parents[2]))
AI = ROOT / "tools/ai"
REPORTS = ROOT / "tools/reports/ai"
TREES = ROOT / "work/wt"
STATE = ROOT / "work/ai-state.json"
LOCK = ROOT / "work/ai.lock"
BOARD = AI / "运行状态.md"
SHARED = ["test-server", "tools/client-test", "tools/verify-data", "tools/reports/registry", "tools/reports/lang"]  # 校验要读的大目录，不进 git，只读链接
LIMIT_RE = re.compile(r"rate.?limit|usage limit|quota|429|too many requests|credit|额度|limit reached|hit your", re.I)
CMD = "/Applications/Command Code.app/Contents/Resources/app/node_modules/command-code/dist/index.mjs"
CODEX = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"
HOME = str(Path.home())
MU = threading.RLock()  # 队列文件、状态文件、main 分支都只许一个线程碰


def now():
    return time.strftime("%m-%d %H:%M")


def load(path, default):
    return json.loads(path.read_text("utf-8")) if path.exists() else default


def save(path, data):
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_name(path.name + f".{threading.get_ident()}.tmp")
    tmp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + "\n", "utf-8")
    tmp.replace(path)


def roles():
    return load(AI / "roles.json", {})


def queue():
    return load(AI / "queue.json", {"tasks": []})


def save_queue(q):
    with MU:
        save(AI / "queue.json", q)
        lines = ["# 调度运行状态", "", f"更新：{now()}（调度器自动写，勿手改）", "",
                 "| 任务 | 角色 | 状态 | 说明 |", "|---|---|---|---|"]
        for t in q["tasks"]:
            lines.append(f"| {t['id']} | {t['role']} | {t.get('status', '待办')} | {t.get('note', t['title'])[:80]} |")
        BOARD.write_text("\n".join(lines) + "\n", "utf-8")


def git(*args, cwd=ROOT, check=True):
    r = subprocess.run(["git", *args], cwd=cwd, capture_output=True, text=True)
    if check and r.returncode:
        raise RuntimeError(f"git {' '.join(args)}：{r.stderr[-500:]}")
    return r.stdout


def checkpoint():
    """main 上别人留下的未提交改动先存一笔，任务才能从最新内容开始。"""
    with MU:
        git("add", "-A")
        if git("diff", "--cached", "--name-only").strip():
            git("commit", "-qm", f"调度器存档 {now()}")


def open_tree(tag):
    with MU:
        checkpoint()
        path = TREES / tag
        if path.exists():
            git("worktree", "remove", "--force", str(path))
        git("worktree", "prune")
        git("branch", "-D", f"ai/{tag}", check=False)
        git("worktree", "add", "-q", "-b", f"ai/{tag}", str(path), "main")
    for rel in SHARED:
        src = ROOT / rel
        if src.exists():
            (path / rel).parent.mkdir(parents=True, exist_ok=True)
            (path / rel).symlink_to(src)
    return path


def close_tree(path):
    with MU:
        git("worktree", "remove", "--force", str(path), check=False)


def commit_tree(path, msg):
    """提交工作区内全部改动，返回改动路径。"""
    git("add", "-A", cwd=path)
    paths = [p.strip('"') for p in git("diff", "--cached", "--name-only", "HEAD", cwd=path).split("\n") if p]
    if paths:
        git("commit", "-qm", msg, cwd=path)
    return paths


def merge(branch, msg):
    """合并回 main；冲突就放弃合并，分支留着，返回错误文字。"""
    with MU:
        checkpoint()
        r = subprocess.run(["git", "merge", "--no-ff", "-m", msg, branch], cwd=ROOT, capture_output=True, text=True)
        if r.returncode:
            git("merge", "--abort", check=False)
            return (r.stdout + r.stderr)[-600:]
    return ""


def allowed(rel, write):
    return any(rel == w or rel.startswith(w.rstrip("/") + "/") for w in write)


def sandbox_profile(tree, writable):
    rules = ['(version 1)', '(allow default)']
    for p in (f"{HOME}/.ssh", f"{ROOT}/ops", f"{HOME}/.codex/auth.json", f"{HOME}/.claude"):
        rules.append(f'(deny file-read* (subpath "{p}"))')
    rules.append('(deny process-exec ' + " ".join(f'(literal "/usr/bin/{b}")' for b in ("ssh", "scp", "sftp", "rsync")) + ')')
    rules.append(f'(deny file-write* (subpath "{ROOT}"))')
    if writable:
        rules.append(f'(allow file-write* (subpath "{tree}"))')
    return "\n".join(rules)


def clean_env():
    env = dict(os.environ)
    for k in list(env):
        if k.startswith(("ANTHROPIC_", "OPENAI_")) or k == "SSH_AUTH_SOCK":
            del env[k]
    return env


def call(engine, prompt, tree, readonly, timeout):
    """返回 (退出码, 标准输出, 全部输出)。"""
    tool, model, effort = engine.split(":", 2)
    sb = None
    if tool == "fake":  # 仅测试用
        args = ["bash", str(ROOT / model), effort]
        env = {**os.environ, "PROMPT": prompt}
    elif tool == "codex":
        args = [CODEX, "exec", "-m", model, "-c", f'model_reasoning_effort="{effort}"', "-C", str(tree),
                "-s", "read-only" if readonly else "workspace-write", "--skip-git-repo-check", prompt]
        env = clean_env()
    else:
        fd, sb = tempfile.mkstemp(suffix=".sb", dir=ROOT / "work")
        os.write(fd, sandbox_profile(tree, not readonly).encode())
        os.close(fd)
        args = ["sandbox-exec", "-f", sb, "node", CMD, "-p", prompt, "--model", model, "--effort", effort,
                "--trust", "--skip-onboarding", "--no-auto-update", "--permission-mode", "yolo",
                "--tools-all", "--max-turns", "80"]
        env = clean_env()
    try:
        r = subprocess.run(args, cwd=tree, env=env, stdin=subprocess.DEVNULL, capture_output=True,
                           text=True, timeout=timeout)
        return r.returncode, r.stdout, r.stdout + "\n" + r.stderr
    except subprocess.TimeoutExpired as e:
        text = e.stdout.decode(errors="ignore") if isinstance(e.stdout, bytes) else (e.stdout or "")
        return 124, text, text + "\n[超时]"
    finally:
        if sb:
            Path(sb).unlink(missing_ok=True)


def worker_prompt(t, feedback):
    brief = t["brief"]
    if t.get("card"):
        brief += f"\n任务卡：{t['card']}（只读这张卡的「需读」所列内容）。"
    fix = f"\n\n上一轮被退回，必须先解决：\n{feedback[-3000:]}" if feedback else ""
    return f"""你是《薪火》Minecraft 整合包项目的执行者，只做下面这一件事。当前目录是这张任务专用的 git 工作区。

任务 {t['id']}：{t['title']}
{brief}{fix}

硬规则：
- 用中文。只能改这些路径：{', '.join(t.get('write', [])) or '（不改项目文件）'}。
- 不跑 git 提交，不连服务器，不起测试服，不运行 packwiz update --all，不重跑一次性生成器。
- 不确定的写「未验证」，不编造。任务外的问题只记录，不顺手改。
- 不更新 STATUS.md 和任务板，调度器和总监负责。
- 完成后写 tools/reports/ai/{t['id']}/结果.md：第一行只写「完成」或「卡住」，后面写做了什么、改了哪些文件、怎么验证的、还缺什么。"""


def review_prompt(t, diff, report):
    return f"""你是独立复核员，和执行者不是同一家模型。不改任何文件，不相信执行者的自述，自己读文件核对。当前目录已是改动后的内容。

任务 {t['id']}：{t['title']}
要求：{t['brief']}

执行者报告：
{report[:6000]}

改动：
{diff[:50000]}

只查会让玩家或后续工作出错的真问题：要求没做到、事实或 ID 错误、改坏现有内容、越出任务范围。文风偏好不算。
最后一行必须是「结论：通过」或「结论：退回」，退回时前面逐条写清文件、问题和怎么改。"""


def verify(t, paths, tree):
    cmds = list(t.get("verify", []))
    if any(p.startswith("pack/") for p in paths):
        cmds.append("python3 tools/scripts/datacheck.py")
    for c in cmds:
        r = subprocess.run(c, shell=True, cwd=tree, capture_output=True, text=True, timeout=600)
        if r.returncode:
            return f"校验失败：{c}\n{(r.stdout + r.stderr)[-1500:]}"
    return ""


def cooled(engine):
    with MU:
        return load(STATE, {}).get("cooldown", {}).get(engine.split(":")[0], 0) > time.time()


def set_cooldown(engine, minutes):
    with MU:
        state = load(STATE, {})
        state.setdefault("cooldown", {})[engine.split(":")[0]] = time.time() + minutes * 60
        save(STATE, state)


def review(t, engine, tree, cfg, logdir, n, report):
    rev = cfg["review"].get(engine.split(":")[0], cfg["review"]["codex"])
    if cooled(rev):
        return None, f"复核方 {rev.split(':')[0]} 额度冷却中"
    diff = git("show", "--format=", "HEAD", cwd=tree)
    code, out, full = call(rev, review_prompt(t, diff, report), tree, True, cfg["timeout_minutes"] * 60)
    (logdir / f"{n}-复核.log").write_text(full, "utf-8")
    if code and LIMIT_RE.search(full[-4000:]):
        set_cooldown(rev, cfg["cooldown_minutes"])
        return None, "复核方额度耗尽"
    lines = [x.strip() for x in out.strip().splitlines() if x.strip()]
    last = lines[-1] if lines else ""
    if "结论：通过" in last:
        return True, out
    if "结论：退回" in last:
        return False, out
    return None, f"复核没有给出明确结论（退出码{code}）"


def attempt(t, engine, n, feedback, cfg, logdir):
    """跑一轮。返回 (结果, 文字)：done/limit/retry/hold/merge。"""
    tag = f"{t['id']}-{n}"
    tree = open_tree(tag)
    keep = False
    try:
        code, _, full = call(engine, worker_prompt(t, feedback), tree, False, cfg["timeout_minutes"] * 60)
        (logdir / f"{n}-执行.log").write_text(f"[{engine}]\n{full}", "utf-8")
        result = tree / "tools/reports/ai" / t["id"] / "结果.md"
        report = result.read_text("utf-8") if result.exists() else ""
        if result.parent.exists():  # 报告目录不进 git，工作区删除前带回主目录
            shutil.copytree(result.parent, logdir / f"第{n}轮", dirs_exist_ok=True)
        if code and LIMIT_RE.search(full[-4000:]):
            set_cooldown(engine, cfg["cooldown_minutes"])
            return "limit", ""
        paths = commit_tree(tree, f"{t['id']}：{t['title']}（第{n}轮，{engine.split(':')[1]}）")
        keep = bool(paths)
        bad = [p for p in paths if not allowed(p, t.get("write", []))]
        head = report.splitlines()[0].strip() if report.strip() else ""
        if code:
            return "retry", f"退出码 {code}：{full[-1200:]}"
        if bad:
            return "retry", "越权改动：" + "、".join(bad[:10])
        if head != "完成":
            return "retry", f"结果.md 第一行是「{head or '空'}」：{report[:1200] or '未写结果.md'}"
        problem = verify(t, paths, tree)
        if problem:
            return "retry", problem
        t.update(engine=engine, changed=paths, branch=f"ai/{tag}")
        if t.get("review", True) and paths:
            ok, text = review(t, engine, tree, cfg, logdir, n, report)
            if ok is None:
                return "hold", text
            if not ok:
                return "retry", "复核退回：\n" + text
        if paths:
            err = merge(f"ai/{tag}", f"合并 {t['id']}：{t['title']}")
            if err:
                return "merge", err
        keep = False
        return "done", f"{engine.split(':')[1]} 完成，改动{len(paths)}个文件"
    finally:
        close_tree(tree)
        if not keep:
            with MU:
                git("branch", "-D", f"ai/{tag}", check=False)


def run_task(t, q):
    cfg = roles()
    if t["role"] not in cfg["roles"]:
        t.update(status="等Claude", note=f"角色{t['role']}不自动运行")
        save_queue(q)
        return False
    logdir = REPORTS / t["id"]
    logdir.mkdir(parents=True, exist_ok=True)
    t.update(status="进行中", started=now())
    save_queue(q)
    role, feedback, n = t["role"], "", t.get("rounds", 0)
    while role:
        spec = cfg["roles"][role]
        moved = False
        for engine in spec["chain"]:
            if cooled(engine):
                continue
            n += 1
            t["rounds"] = n
            kind, text = attempt(t, engine, n, feedback, cfg, logdir)
            if kind == "limit":
                continue
            if kind == "done":
                t.update(status="完成", note=text, finished=now())
                save_queue(q)
                return True
            if kind in ("hold", "merge"):
                t.update(status="等复核" if kind == "hold" else "等合并", note=text.replace("\n", " ")[:80])
                save_queue(q)
                return False
            feedback, moved = text, True
            (logdir / f"{n}-问题.md").write_text(text, "utf-8")
            break  # 非额度问题不换同级，直接升级
        if not moved and not feedback:
            t.update(status="等额度", note=f"{role}额度已用完，冷却后自动重试")
            save_queue(q)
            return False
        role = spec["next"]
    t.update(status="已停止", note=(feedback.replace("\n", " ")[:80] or "已无可用模型"))
    save_queue(q)
    return False


def locked(fn):
    LOCK.parent.mkdir(parents=True, exist_ok=True)
    with open(LOCK, "w") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            print("已有调度在运行")
            return 0
        return fn()


def busy():
    status = ROOT / "STATUS.md"
    if status.exists():
        m = re.search(r"^- 执行者：(.*)$", status.read_text("utf-8"), re.M)
        if m and not m.group(1).startswith(("无", "调度器")):
            return m.group(1)
    return ""


def ready(t, q):
    done = {x["id"] for x in q["tasks"] if x.get("status") == "完成"}
    return t.get("status", "待办") in ("待办", "等额度") and t.get("auto", True) and set(t.get("after", [])) <= done


def overlap(a, b):
    return any(allowed(x, [y]) or allowed(y, [x]) for x in a.get("write", []) for y in b.get("write", []))


def report(t):
    print(t["id"], t["status"], t.get("note", ""), flush=True)


def cmd_next():
    who = busy()
    if who:
        print("STATUS 显示有人在做，本次不跑：", who[:60])
        return 2
    q = queue()
    for t in q["tasks"]:
        if ready(t, q):
            print("开始", t["id"], t["title"], flush=True)
            ok = run_task(t, q)
            report(t)
            return 0 if ok else 1
    print("队列没有可跑的任务")
    return 3


def cmd_loop(jobs):
    who = busy()
    if who:
        print("STATUS 显示有人在做，本次不跑：", who[:60])
        return 2
    q = queue()
    running, failed = {}, False
    with ThreadPoolExecutor(jobs) as pool:
        while True:
            with MU:
                for t in q["tasks"]:
                    if len(running) >= jobs or failed:
                        break
                    if not ready(t, q) or any(overlap(t, x) for x in running.values()):
                        continue
                    print("开始", t["id"], t["title"], flush=True)
                    t["status"] = "进行中"
                    running[pool.submit(run_task, t, q)] = t
            if not running:
                return 1 if failed else 0
            finished, _ = wait(running, return_when=FIRST_COMPLETED)
            for f in finished:
                t = running.pop(f)
                failed = failed or not f.result()
                report(t)


def cmd_run(tid):
    q = queue()
    t = next(x for x in q["tasks"] if x["id"] == tid)
    t["status"] = "待办"
    ok = run_task(t, q)
    report(t)
    return 0 if ok else 1


def cmd_status():
    for t in queue()["tasks"]:
        print(f"{t.get('status', '待办'):<6} {t['role']:<4} {t['id']:<10} {t.get('note', t['title'])[:70]}")
    left = {k: int((v - time.time()) / 60) for k, v in load(STATE, {}).get("cooldown", {}).items() if v > time.time()}
    if left:
        print("额度冷却（分钟）：", left)
    return 0


def cmd_doctor():
    cfg = roles()
    engines = {e for r in cfg["roles"].values() for e in r["chain"]} | set(cfg["review"].values())
    tree = open_tree("doctor")
    bad = 0
    try:
        for e in sorted(engines):
            code, out, full = call(e, "只回复：收到", tree, True, 180)
            ok = code == 0 and "收到" in out
            bad += not ok
            print("通过" if ok else "失败", e, "" if ok else full[-160:].replace("\n", " "), flush=True)
    finally:
        close_tree(tree)
        git("branch", "-D", "ai/doctor", check=False)
    return 1 if bad else 0


def main():
    a = sys.argv[1:] or ["status"]
    if a[0] == "status":
        return cmd_status()
    if a[0] == "doctor":
        return cmd_doctor()
    if a[0] == "next":
        return locked(cmd_next)
    if a[0] == "loop":
        return locked(lambda: cmd_loop(int(a[1]) if len(a) > 1 else 3))
    if a[0] == "run" and len(a) == 2:
        return locked(lambda: cmd_run(a[1]))
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
