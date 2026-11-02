#!/usr/bin/env python3
"""多模型调度器：每张任务一个 git worktree 和分支，换厂商复核，通过才合并回 main。

python3 tools/ai/dispatch.py status          看队列
python3 tools/ai/dispatch.py doctor          逐个模型试通：执行模型真写文件，复核模型只读
python3 tools/ai/dispatch.py next            跑下一张可自动的任务
python3 tools/ai/dispatch.py loop [并行数]   连续跑到没有可跑的任务，写入范围重叠的不同时跑，一张失败不拦别张
python3 tools/ai/dispatch.py run <id>        指定跑一张

队列字段：verify 是完成后调度器在主机上跑的命令，起服场景写这里，执行模型不用自己跑；
net: true 只派给 Command Code（它的沙箱挡 ssh 和密钥，Codex 沙箱断网）。
工具报错或没写结果换同级下一个模型；卡住、校验失败、复核退回升一档，并在上一轮分支上接着做。
loop 运行时不要手改 queue.json，结束时会被覆盖。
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
from contextlib import nullcontext
from concurrent.futures import FIRST_COMPLETED, ThreadPoolExecutor, wait
from pathlib import Path

ROOT = Path(os.environ.get("AI_ROOT", Path(__file__).resolve().parents[2]))
AI = ROOT / "tools/ai"
REPORTS = ROOT / "tools/reports/ai"
TREES = ROOT / "work/wt"
STATE = ROOT / "work/ai-state.json"
LOCK = ROOT / "work/ai.lock"
BOARD = AI / "运行状态.md"
EVENTS = ROOT / "work/ai-events.log"  # 面板读的流水
HEALTH = ROOT / "work/ai-doctor.json"
SHARED = ["test-server", "tools/temurin-21", "tools/client-test", "tools/verify-data", "tools/reports/registry", "tools/reports/lang"]  # 校验要读的大目录，不进 git，只读链接
LIMIT_RE = re.compile(r"rate.?limit|usage limit|quota|429|too many requests|credit|额度|limit reached|hit your", re.I)
CMD = "/Applications/Command Code.app/Contents/Resources/app/node_modules/command-code/dist/index.mjs"
CODEX = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"
DSH = "/Applications/DeepSeek Harness.app/Contents/Resources/runtime/cli/bin/dsh"
HOME = str(Path.home())
MU = threading.RLock()  # 队列文件、状态文件、main 分支都只许一个线程碰
SERVER = threading.Lock()  # 测试服只有一个，场景排队跑


def now():
    return time.strftime("%m-%d %H:%M")


def event(text):
    with MU:
        EVENTS.parent.mkdir(parents=True, exist_ok=True)
        with open(EVENTS, "a", encoding="utf-8") as f:
            f.write(f"{now()} {text}\n")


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


def open_tree(tag, base="main", save=True):
    with MU:
        if save:
            checkpoint()
        path = TREES / tag
        if path.exists():
            git("worktree", "remove", "--force", str(path))
        git("worktree", "prune")
        git("branch", "-D", f"ai/{tag}", check=False)
        git("worktree", "add", "-q", "-b", f"ai/{tag}", str(path), base)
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
    """提交工作区内全部改动，返回本分支相对 main 的全部改动路径（含前几轮）。"""
    git("add", "-A", cwd=path)
    if git("diff", "--cached", "--name-only", "HEAD", cwd=path).strip():
        git("commit", "-qm", msg, cwd=path)
    out = git("-c", "core.quotepath=off", "diff", "--name-only", "main...HEAD", cwd=path)
    return [p.strip('"') for p in out.split("\n") if p]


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


def parse_cmd(stdout):
    """Command Code 的 json 输出：返回 (最终文字, 用量)。解析不了就原样返回，额度报错才认得出。"""
    for line in reversed(stdout.splitlines()):
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if isinstance(row, dict) and row.get("type") == "result" and "finalText" in row:
            return row["finalText"], row.get("usage")
    return stdout, None


def parse_dsh(stdout):
    """DeepSeek Harness 的事件流：返回 (最终文字, 累计用量)。"""
    text, usage = stdout, {"inputTokens": 0, "outputTokens": 0, "cacheReadTokens": 0, "cacheWriteTokens": 0}
    for line in stdout.splitlines():
        try:
            row = json.loads(line)
        except ValueError:
            continue
        if not isinstance(row, dict):
            continue
        if row.get("type") == "final":
            text = row.get("text", "")
        for k, v in (row.get("usage") or {}).items():
            if k in usage:
                usage[k] += v
    return text, usage


def deepseek_key():
    """沙箱读不到 ~/.claude，由调度器取好经环境变量传入，绝不写进日志。"""
    return load(Path(HOME) / ".claude/deepseek.json", {}).get("env", {}).get("ANTHROPIC_AUTH_TOKEN", "")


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
    elif tool == "dsh":  # 只读由 Harness 自带沙箱保证；macOS 沙箱不能嵌套，外面不再套
        args = [DSH, "headless", "--json", "-"]
        env = {**clean_env(), "DEEPSEEK_API_KEY": deepseek_key(), "DSH_PERMISSION_MODE": "read-only" if readonly else "workspace-write"}
    else:
        fd, sb = tempfile.mkstemp(suffix=".sb", dir=ROOT / "work")
        os.write(fd, sandbox_profile(tree, not readonly).encode())
        os.close(fd)
        args = ["sandbox-exec", "-f", sb, "node", CMD, "-p", prompt, "--model", model, "--effort", effort,
                "--trust", "--skip-onboarding", "--no-auto-update", "--tools-all", "--max-turns", "80",
                "--output-format", "json", "--yolo"]  # -p 模式没有确认弹窗，不给会在第一个受限工具处提前收尾；写入范围由 sandbox-exec 限定
        env = clean_env()
    try:
        stdin = {"input": prompt} if tool == "dsh" else {"stdin": subprocess.DEVNULL}
        r = subprocess.run(args, cwd=tree, env=env, capture_output=True, text=True, errors="replace", timeout=timeout, **stdin)
        if tool not in ("cmd", "dsh"):
            return r.returncode, r.stdout, r.stdout + "\n" + r.stderr
        text, usage = (parse_cmd if tool == "cmd" else parse_dsh)(r.stdout)
        tail = f"\n[用量] {json.dumps(usage)}" if usage else ""
        return r.returncode, text, text + "\n" + r.stderr + tail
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
    fix = f"\n\n上一轮没过，工作区里是它留下的内容，接着做，必须先解决：\n{feedback[-3000:]}" if feedback else ""
    extra = ""
    if t.get("verify"):
        extra += f"\n- 你完成后调度器会在主机上跑：{'；'.join(t['verify'])}。你不用也不能自己跑，不要因为跑不了它写「卡住」；失败会带着输出退回给你。"
    if t.get("net"):
        extra += "\n- 本任务可以联网只读查公开资料。"
    return f"""你是《薪火》Minecraft 整合包项目的执行者，只做下面这一件事。当前目录是这张任务专用的 git 工作区。

任务 {t['id']}：{t['title']}
{brief}{fix}

硬规则：
- 用中文。只能改这些路径：{', '.join(t.get('write', [])) or '（不改项目文件）'}。
- 不跑 git 提交，不连服务器，不起测试服，不运行 packwiz update --all，不重跑一次性生成器。
- 不确定的写「未验证」，不编造。任务外的问题只记录，不顺手改。
- 不更新 STATUS.md 和任务板，调度器和总监负责。{extra}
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
        with SERVER if "scenario.py" in c else nullcontext():
            try:
                r = subprocess.run(c, shell=True, cwd=tree, capture_output=True, text=True, errors="replace", timeout=1800)
            except subprocess.TimeoutExpired:
                return f"校验超时：{c}"
        if r.returncode:
            return f"校验失败：{c}\n{(r.stdout + r.stderr)[-1500:]}"
    return ""


def cool_key(engine):
    """GOAT 每个模型有自己的月额度，只冷却用完的那个；Plus 共用一个池，整体冷却。"""
    tool, model = engine.split(":")[:2]
    return f"{tool}:{model}" if tool == "cmd" else tool


def cooled(engine):
    with MU:
        return load(STATE, {}).get("cooldown", {}).get(cool_key(engine), 0) > time.time()


def set_cooldown(engine, minutes):
    with MU:
        state = load(STATE, {})
        state.setdefault("cooldown", {})[cool_key(engine)] = time.time() + minutes * 60
        save(STATE, state)


def review(t, engine, tree, cfg, logdir, n, report):
    revs = cfg["review"].get(engine.split(":")[0], cfg["review"]["codex"])
    diff = git("diff", "main...HEAD", cwd=tree)
    note = "复核方额度冷却中"
    for rev in [revs] if isinstance(revs, str) else revs:
        if cooled(rev):
            continue
        code, out, full = call(rev, review_prompt(t, diff, report), tree, True, cfg["timeout_minutes"] * 60)
        (logdir / f"{n}-复核.log").write_text(f"[{rev}]\n{full}", "utf-8")
        if code and LIMIT_RE.search(full[-4000:]):
            set_cooldown(rev, cfg["cooldown_minutes"])
            note = "复核方额度耗尽"
            continue
        lines = [x.strip() for x in out.strip().splitlines() if x.strip()]
        last = lines[-1] if lines else ""
        if "结论：通过" in last:
            return True, out
        if "结论：退回" in last:
            return False, out
        note = f"复核没有给出明确结论（退出码{code}）"
    return None, note


def attempt(t, q, engine, n, feedback, cfg, logdir):
    """跑一轮。返回 (结果, 文字)：done/limit/tool/retry/hold/merge。"""
    tag = f"{t['id']}-{n}"
    base = t.get("base", "main")
    if not git("rev-parse", "--verify", "-q", base, check=False).strip():
        base = "main"
    tree = open_tree(tag, base)
    keep = False
    try:
        code, _, full = call(engine, worker_prompt(t, feedback), tree, False, cfg["timeout_minutes"] * 60)
        (logdir / f"{n}-执行.log").write_text(f"[{engine}]\n{full}", "utf-8")
        result = tree / "tools/reports/ai" / t["id"] / "结果.md"
        report = result.read_text("utf-8") if result.exists() else ""
        if result.parent.exists():  # 报告目录不进 git，工作区删除前带回主目录
            shutil.copytree(result.parent, logdir / f"第{n}轮", dirs_exist_ok=True)
        if (code or not report.strip()) and LIMIT_RE.search(full[-4000:]):
            set_cooldown(engine, cfg["cooldown_minutes"])
            return "limit", "额度耗尽"
        paths = commit_tree(tree, f"{t['id']}：{t['title']}（第{n}轮，{engine.split(':')[1]}）")
        keep = bool(paths)
        bad = [p for p in paths if not allowed(p, t.get("write", []))]
        head = report.splitlines()[0].strip() if report.strip() else ""
        if bad:
            t.pop("base", None)  # 越权的内容不带进下一轮
            return "retry", "越权改动：" + "、".join(bad[:10])
        if paths:
            t["base"] = f"ai/{tag}"
        if code or not report.strip():
            return "tool", f"退出码 {code}，未写结果.md：{full[-1200:]}"
        if head != "完成":
            return "retry", f"结果.md 第一行是「{head or '空'}」：{report[:1200] or '未写结果.md'}"
        problem = verify(t, paths, tree)
        if problem:
            return "retry", problem
        t.update(engine=engine, changed=paths, branch=f"ai/{tag}")
        if t.get("review", True) and paths:
            t["phase"] = "复核"
            save_queue(q)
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


KINDS = {"done": "完成", "limit": "额度耗尽，换模型", "tool": "工具失败，换同级", "retry": "没过，升一档",
         "hold": "等复核", "merge": "合并冲突，等 Claude"}


def recheck(t, cfg, logdir):
    """等复核的任务不重做，只重新复核并合并。"""
    tag = f"{t['id']}-复核"
    tree = open_tree(tag, t["branch"])
    try:
        path = logdir / f"第{t['rounds']}轮/结果.md"
        report = path.read_text("utf-8") if path.exists() else ""
        ok, text = review(t, t["engine"], tree, cfg, logdir, t["rounds"], report)
    finally:
        close_tree(tree)
        with MU:
            git("branch", "-D", f"ai/{tag}", check=False)
    if ok is None:
        return "hold", text
    if not ok:
        t["base"] = t["branch"]
        return "retry", "复核退回：\n" + text
    err = merge(t["branch"], f"合并 {t['id']}：{t['title']}")
    return ("merge", err) if err else ("done", f"{t['engine'].split(':')[1]} 完成，复核补过")


def settle(t, q, kind, text):
    """done/hold/merge 收尾，返回 True/False；其余返回 None 表示继续。"""
    if kind in ("done", "hold", "merge"):
        t.pop("current", None)
        t.pop("phase", None)
    if kind == "done":
        t.pop("base", None)
        t.update(status="完成", note=text, finished=now())
        with MU:
            for i in range(1, t["rounds"] + 1):  # -d 只删已合并的，越权留底的不动
                git("branch", "-d", f"ai/{t['id']}-{i}", check=False)
        save_queue(q)
        return True
    if kind in ("hold", "merge"):
        t.update(status="等复核" if kind == "hold" else "等合并", note=text.replace("\n", " ")[:80], hold=kind == "hold")
        save_queue(q)
        return False
    return None


def run_task(t, q):
    cfg = roles()
    if t["role"] not in cfg["roles"]:
        t.update(status="等Claude", note=f"角色{t['role']}不自动运行")
        save_queue(q)
        return False
    logdir = REPORTS / t["id"]
    logdir.mkdir(parents=True, exist_ok=True)
    held = t.pop("hold", False)
    t.update(status="进行中", started=now())
    save_queue(q)
    role, feedback, n = t["role"], "", t.get("rounds", 0)
    if held:
        kind, feedback = recheck(t, cfg, logdir)
        done = settle(t, q, kind, feedback)
        if done is not None:
            return done
    # 便宜模型逐级试：做成就省钱，失败带着反馈升到下一级，都不行再走原角色链。
    cheap = [] if held or t.get("first_done") else ladder(t, cfg)
    tried = set(cheap)
    if cheap:
        t["first_done"] = True
        role = "首发"
    while role:
        if role == "首发" and not cheap:
            role = t["role"]
        spec = {"chain": [cheap.pop(0)], "next": "首发"} if role == "首发" else cfg["roles"][role]
        moved = False
        for engine in spec["chain"]:
            if cooled(engine) or (t.get("net") and engine.startswith("codex:")) or (role != "首发" and engine in tried):
                continue
            n += 1
            t["rounds"] = n
            t.update(current=engine.split(":")[1], phase="执行", round_started=time.time())
            save_queue(q)
            event(f"{t['id']} 第{n}轮开始：{engine.split(':')[1]}")
            kind, text = attempt(t, q, engine, n, feedback, cfg, logdir)
            event(f"{t['id']} 第{n}轮结果：{KINDS.get(kind, kind)}")
            done = settle(t, q, kind, text)
            if done is not None:
                return done
            (logdir / f"{n}-问题.md").write_text(text, "utf-8")
            if kind == "limit":
                continue
            feedback = text
            if kind == "tool":  # 工具坏了换同级，不算这一档做不了
                continue
            moved = True
            break  # 做不下去才升级
        if not moved and not feedback and role != "首发":
            t.pop("current", None)
            t.update(status="等额度", note=f"{role}额度已用完，冷却后自动重试")
            save_queue(q)
            return False
        role = spec["next"]
    t.pop("current", None)
    t.pop("phase", None)
    event(f"{t['id']} 已停止，等 Claude 处理")
    t.update(status="已停止", note=(feedback.replace("\n", " ")[:80] or "已无可用模型"))
    save_queue(q)
    return False


def role_record(role, cfg):
    """{模型: [该角色任务里的执行轮数, 成功数]}，按实际战绩决定便宜模型还接不接这类活。"""
    record, times = {}, round_times()
    for x in queue()["tasks"]:
        if x["role"] == role:
            for r in rounds(x, cfg, times):
                row = record.setdefault(r["model"], [0, 0])
                row[0] += r["state"] != "中断"
                row[1] += r["state"] == "通过"
    return record


def ladder(t, cfg):
    """这张任务要试的便宜模型。hard 卡直接走角色链；同角色连败到门槛的模型自动跳过。"""
    if t.get("hard"):
        return []
    record = role_record(t["role"], cfg)
    limit = cfg.get("cheap_skip_after", 3)
    return [e for e in cfg.get("first", []) if not (record.get(e.split(":")[1], [0, 0])[0] >= limit
                                                     and record[e.split(":")[1]][1] == 0)]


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
    waiting = t.get("status", "待办") in ("待办", "等额度") or (t.get("status") == "等复核" and t.get("hold"))
    return waiting and t.get("auto", True) and set(t.get("after", [])) <= done


def recover(q):
    """拿到运行锁时还写着进行中的，是上次被打断留下的，放回队列。"""
    for t in q["tasks"]:
        if t.get("status") == "进行中":
            t.update(status="待办", note="上次运行被打断，重新排队")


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
    recover(q)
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
    recover(q)
    running, tried, failed = {}, set(), False
    with ThreadPoolExecutor(jobs) as pool:
        while True:
            with MU:
                for t in q["tasks"]:
                    if len(running) >= jobs:
                        break
                    if t["id"] in tried or not ready(t, q) or any(overlap(t, x) for x in running.values()):
                        continue
                    print("开始", t["id"], t["title"], flush=True)
                    tried.add(t["id"])
                    t["status"] = "进行中"
                    running[pool.submit(run_task, t, q)] = t
            if not running:
                return 1 if failed else 0
            finished, _ = wait(running, return_when=FIRST_COMPLETED)
            for f in finished:
                t = running.pop(f)
                try:
                    failed = not f.result() or failed
                except Exception as e:
                    failed = True
                    t.update(status="已停止", note=f"调度器出错：{e}"[:80])
                    save_queue(q)
                report(t)


def cmd_run(tid):
    q = queue()
    t = next((x for x in q["tasks"] if x["id"] == tid), None)
    if not t:
        print("队列里没有", tid)
        return 2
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
    print("\n模型 执行轮数/成功：")
    for model, (runs, wins, spent) in scoreboard().items():
        print(f"  {model:<36} {runs}/{wins}" + (f"  约${spent:.2f}" if spent else ""))
    return 0


def read_log(log):
    """日志可能很大：只取第一行的模型和结尾 20KB（用量、复核结论都在结尾）。"""
    with open(log, "rb") as f:
        head = f.readline().decode("utf-8", "replace").strip().strip("[]").split(":")
        f.seek(0, 2)
        f.seek(max(0, f.tell() - 20000))
        return head, f.read().decode("utf-8", "replace")


def tokens_of(text):
    m = re.search(r"^\[用量\] (\{.*\})$", text, re.M)
    if m:
        return json.loads(m.group(1))
    m = re.search(r"tokens used\s+([\d,]+)", text)  # Codex 只给总数
    return {"total": int(m.group(1).replace(",", ""))} if m else None


def cost_of(model, usage, cfg):
    """按官方单价估算美元；走 Plus 的不按量计费，返回 None。"""
    p = cfg.get("goat", {}).get("prices", {}).get(model)
    if not p or not usage or "inputTokens" not in usage:
        return None
    return (usage["inputTokens"] * p[0] + usage["outputTokens"] * p[1] + usage.get("cacheReadTokens", 0) * p[2]) / 1e6


def round_times():
    """(任务, 轮次) → 分钟，来自事件流水。"""
    marks = {}
    for line in EVENTS.read_text("utf-8", "replace").splitlines() if EVENTS.exists() else []:
        m = re.match(r"(\d\d-\d\d \d\d:\d\d) (\S+) 第(\d+)轮(开始|结果)", line)
        if m:
            marks.setdefault((m[2], int(m[3])), {})[m[4]] = time.mktime(time.strptime("2026-" + m[1], "%Y-%m-%d %H:%M"))
    return {k: int((v["结果"] - v["开始"]) / 60) for k, v in marks.items() if len(v) == 2}


def rounds(t, cfg=None, times=None):
    """一张任务每轮的明细，面板和战绩都用它。"""
    cfg = cfg or roles()
    times = round_times() if times is None else times
    logdir, out = REPORTS / t["id"], []
    logs = sorted(logdir.glob("*-执行.log"), key=lambda p: int(p.name.split("-")[0])) if logdir.exists() else []
    last = int(logs[-1].name.split("-")[0]) if logs else 0
    for log in logs:
        n = int(log.name.split("-")[0])
        head, text = read_log(log)
        if len(head) < 2:
            continue
        problem = logdir / f"{n}-问题.md"
        status = t.get("status", "待办")
        state = "没过" if problem.exists() else {"完成": "通过", "进行中": "进行中", "等复核": "等复核",
                                                  "等合并": "等合并"}.get(status, "中断") if n == last else "中断"
        usage = tokens_of(text)
        row = {"n": n, "model": head[1], "tool": head[0], "state": state, "time": time.strftime("%m-%d %H:%M", time.localtime(log.stat().st_mtime)),
               "at": log.stat().st_mtime, "minutes": times.get((t["id"], n)), "usage": usage, "cost": cost_of(head[1], usage, cfg),
               "reason": problem.read_text("utf-8", "replace")[:6000] if problem.exists() else ""}
        revlog = logdir / f"{n}-复核.log"
        if revlog.exists():
            rev, tail = read_log(revlog)
            verdict = re.findall(r"结论：(通过|退回)", tail)
            rev_usage = tokens_of(tail)
            if len(rev) >= 2:
                row.update(reviewer=rev[1], verdict=verdict[-1] if verdict else "未给结论", review_usage=rev_usage,
                           review_cost=cost_of(rev[1], rev_usage, cfg))
        out.append(row)
    return out


def scoreboard():
    """模型 → [执行轮数, 成功, 花费估算]。进行中和被打断的轮不算成功。"""
    cfg = roles()
    groups = [r["chain"] for r in cfg.get("roles", {}).values()]
    groups += [[v] if isinstance(v, str) else v for v in cfg.get("review", {}).values()]
    stats = {e.split(":")[1]: [0, 0, 0.0] for g in groups for e in g}
    times = round_times()
    for t in queue()["tasks"]:
        for r in rounds(t, cfg, times):
            s = stats.setdefault(r["model"], [0, 0, 0.0])
            s[0] += 1
            s[1] += r["state"] == "通过"
            s[2] += r["cost"] or 0
            if r.get("review_cost"):
                stats.setdefault(r["reviewer"], [0, 0, 0.0])[2] += r["review_cost"]
    return stats


def cmd_doctor():
    cfg = roles()
    workers = {e for r in cfg["roles"].values() for e in r["chain"]}
    reviewers = {e for v in cfg["review"].values() for e in ([v] if isinstance(v, str) else v)}
    tree = open_tree("doctor", save=False)
    probe = tree / "doctor-check.txt"
    bad = 0
    try:
        for kind, group in (("执行", workers), ("复核", reviewers)):
            for e in sorted(group):
                probe.unlink(missing_ok=True)
                if kind == "执行":
                    code, out, full = call(e, f"在当前目录创建文件 {probe.name}，内容只有两个字：收到。不做别的。", tree, False, 300)
                    ok = code == 0 and probe.exists() and "收到" in probe.read_text("utf-8", "replace")
                else:
                    code, out, full = call(e, "只回复：收到", tree, True, 180)
                    ok = code == 0 and "收到" in out
                bad += not ok
                detail = "" if ok else full[-160:].replace("\n", " ")
                print("通过" if ok else "失败", kind, e, detail, flush=True)
                with MU:
                    health = load(HEALTH, {})
                    health[f"{kind} {e}"] = {"ok": ok, "time": now(), "detail": detail}
                    save(HEALTH, health)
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
