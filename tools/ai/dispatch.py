#!/usr/bin/env python3
"""多模型调度器：每张任务一个 git worktree 和分支，换厂商复核，通过才合并回 main。

python3 tools/ai/dispatch.py status          看队列
python3 tools/ai/dispatch.py doctor          逐个模型试通：执行模型真写文件，复核模型只读
python3 tools/ai/dispatch.py start [并行数]  后台常驻跑（平时用这个）：额度冷却和等复核都自己等，到点继续，不用守着
python3 tools/ai/dispatch.py next            跑下一张可自动的任务
python3 tools/ai/dispatch.py loop [并行数] [--watch]  前台连续跑；--watch 时没活也等到冷却结束再跑
python3 tools/ai/dispatch.py run <id>        指定跑一张
python3 tools/ai/dispatch.py learn           看学到了什么：各类卡各模型的战绩、不算模型账的原因；learn add 文字 记一条经验
python3 tools/ai/dispatch.py judge <任务> <模型> <胜|败|不计|误退> <原因>  Claude 改判战绩；误退=复核员退回了没问题的改动
python3 tools/ai/dispatch.py defect <任务> <原因>  合并后才发现这张卡有问题：执行模型记败，放行的复核员记漏放
python3 tools/ai/dispatch.py eval            综合评判：考试＋实战，写进 docs/历史/模型能力.md
python3 tools/ai/dispatch.py retry <id> [提示]  把停下的任务放回队列，提示会交给执行模型；调度运行中也能用

队列字段：verify 是完成后调度器在主机上跑的命令，起服场景写这里，执行模型不用自己跑；
net: true 只派给 Command Code（它的沙箱挡 ssh 和密钥，Codex 沙箱断网）。
校验失败、复核退回不算模型不行：同一模型在同一工作区、同一上下文里续修（fix_rounds 次），修不好才升一档。
工具报错或没写结果换同级下一个模型；环境坏了和结果写「需总监」的直接停，不扣模型、不升档。
运行中可以改 queue.json 的任务定义（标题、brief、依赖等）和加新任务，下一次保存时读回；status 等运行字段以调度器内存为准。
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
RESET_RE = re.compile(r"(?:resets?|try again) in (?:(\d+)\s*h\w*\s*)?(\d+)\s*m", re.I)  # 报错里写了几时恢复就照它等
SESSION_RE = re.compile(r"^session id: (\S+)", re.M)  # Codex 的会话 ID，续修靠它
ENV_RE = re.compile(r"FileNotFoundError.*(temurin|/java)|No space left|Address already in use|没有世界 ")  # 这类失败与模型的改动无关
SERVER_BUSY = "已有测试服在跑"
JOB_FIELDS = ("title", "role", "card", "brief", "after", "write", "verify", "net", "review", "auto", "hard", "light", "hint")  # Claude 写的任务定义，其余字段由调度器维护
STOPPED = ("已停止", "等合并")
CMD = "/Applications/Command Code.app/Contents/Resources/app/node_modules/command-code/dist/index.mjs"
CODEX = "/Applications/ChatGPT.app/Contents/Resources/codex-cli/CodexCLI.app/Contents/MacOS/codex"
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
    cfg = load(AI / "roles.json", {})
    groups = [r["chain"] for r in cfg.get("roles", {}).values()] + list(cfg.get("first", {}).values()) + list(cfg.get("review", {}).values())
    used = {e.split(":")[1] for g in groups for e in ([g] if isinstance(g, str) else g) if e.startswith("cmd:")}
    extra = used - set(cfg.get("goat", {}).get("prices", {}))
    if extra:  # GOAT 上别的模型用不起，配错就别开跑
        raise SystemExit(f"roles.json 用了 GOAT 不允许的模型：{'、'.join(sorted(extra))}")
    return cfg


def queue():
    return load(AI / "queue.json", {"tasks": []})


def refresh(q):
    """运行中读回 Claude 改的任务定义和新任务，内存只保留运行字段，手改不再被覆盖。"""
    with MU:
        mine = {t["id"]: t for t in q["tasks"]}
        for d in queue()["tasks"]:
            t = mine.get(d["id"])
            if t is None:
                q["tasks"].append(d)
                continue
            for k in JOB_FIELDS:
                if k in d:
                    t[k] = d[k]
                else:
                    t.pop(k, None)
            if d.get("requeue") and t.get("requeued") != d["requeue"]:  # retry 命令留的记号
                t["requeued"] = d["requeue"]
                t["fresh"] = True
                if t.get("status") in STOPPED:
                    t.update(status="待办", note="Claude 放回队列")
                t.pop("hold_tries", None)


def save_queue(q):
    with MU:
        refresh(q)
        requeue = {x["id"]: x["requeue"] for x in queue()["tasks"] if x.get("requeue")}
        for t in q["tasks"]:
            if t["id"] in requeue:
                t["requeue"] = requeue[t["id"]]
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
        if base != "main":  # 续修也要用最新的校验脚本和别的卡的内容；有冲突留给合并时报
            r = subprocess.run(["git", "merge", "-q", "--no-edit", "main"], cwd=path, capture_output=True, text=True)
            if r.returncode:
                git("merge", "--abort", cwd=path, check=False)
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


def call(engine, prompt, tree, readonly, timeout, session=None):
    """返回 (退出码, 标准输出, 全部输出)。session 只有 Codex 用得上，别的工具靠同一工作区和反馈接着做。"""
    tool, model, effort = engine.split(":", 2)
    sb = None
    if tool == "fake":  # 仅测试用
        args = ["bash", str(ROOT / model), effort]
        env = {**os.environ, "PROMPT": prompt, "RESUMED": session or ""}
    elif tool == "codex" and session:
        args = [CODEX, "exec", "resume", session, "-m", model, "-c", f'model_reasoning_effort="{effort}"',
                "-c", 'sandbox_mode="workspace-write"', "--skip-git-repo-check", prompt]
        env = clean_env()
    elif tool == "codex":
        args = [CODEX, "exec", "-m", model, "-c", f'model_reasoning_effort="{effort}"', "-C", str(tree),
                "-s", "read-only" if readonly else "workspace-write", "--skip-git-repo-check", prompt]
        env = clean_env()
    else:
        fd, sb = tempfile.mkstemp(suffix=".sb", dir=ROOT / "work")
        os.write(fd, sandbox_profile(tree, not readonly).encode())
        os.close(fd)
        args = ["sandbox-exec", "-f", sb, "node", CMD, "-p", prompt, "--model", model, "--effort", effort,
                "--trust", "--skip-onboarding", "--no-auto-update", "--tools-all", "--max-turns", os.environ.get("CMD_MAX_TURNS", "160"),
                "--output-format", "json", "--yolo"]  # -p 模式没有确认弹窗，不给会在第一个受限工具处提前收尾；写入范围由 sandbox-exec 限定
        env = clean_env()
    try:
        r = subprocess.run(args, cwd=tree, env=env, capture_output=True, text=True, errors="replace", timeout=timeout, stdin=subprocess.DEVNULL)
        if tool != "cmd":
            return r.returncode, r.stdout, r.stdout + "\n" + r.stderr
        text, usage = parse_cmd(r.stdout)
        tail = f"\n[用量] {json.dumps(usage)}" if usage else ""
        return r.returncode, text, text + "\n" + r.stderr + tail
    except subprocess.TimeoutExpired as e:
        text = e.stdout.decode(errors="ignore") if isinstance(e.stdout, bytes) else (e.stdout or "")
        return 124, text, text + "\n[超时]"
    finally:
        if sb:
            Path(sb).unlink(missing_ok=True)


def worker_prompt(t, feedback, resumed=False):
    if resumed:  # 模型还记得任务和读过的文件，只给这一次的问题
        return f"""调度器校验或复核没过，你的上一轮改动已提交在当前工作区。只修下面的问题，不要重读无关内容，不要重做已经对的部分：

{feedback[-4000:]}

规则不变（只改任务允许的路径、不提交、不起服）。修完更新 tools/reports/ai/{t['id']}/结果.md，第一行仍写「完成」「卡住」或「需总监」。问题在写入范围外的文件、测试夹具或任务卡本身时写「需总监」，不要写「卡住」。"""
    brief = t["brief"]
    if t.get("card"):
        brief += f"\n任务卡：{t['card']}（只读这张卡的「需读」所列内容）。"
    if t.get("hint"):
        brief += f"\n总监补充：{t['hint']}"
    fix = f"\n\n上一轮没过，工作区里是它留下的内容，接着做，必须先解决：\n{feedback[-4000:]}" if feedback else ""
    extra = lessons()
    if t.get("verify"):
        extra += f"\n- 你完成后调度器会在主机上跑：{'；'.join(t['verify'])}。你不用也不能自己跑，跑不了不算「卡住」，写「完成」交上来；失败会带着输出退回给你。"
    if t.get("net"):
        extra += "\n- 本任务可以联网只读查公开资料。"
    return f"""你是《薪火》Minecraft 整合包项目的执行者，只做下面这一件事。当前目录是这张任务专用的 git 工作区。

任务 {t['id']}：{t['title']}
{brief}{fix}

硬规则：
- 用中文。只能改这些路径：{', '.join(t.get('write', [])) or '（不改项目文件）'}；另外 tools/reports/ai/{t['id']}/结果.md 永远允许写，不算越界。
- 不跑 git 提交，不连服务器，不起测试服，不运行 packwiz update --all，不重跑一次性生成器。
- 不确定的写「未验证」，不编造。任务外的问题只记录，不顺手改。
- 不更新 STATUS.md 和任务板，调度器和总监负责。{extra}
- 查资料别全盘搜索：Java 工具（含 javap）在 tools/temurin-21/jdk-21.0.13+9/Contents/Home/bin，模组 jar 在 test-server/mods，原版 jar 是 tools/client-test/versions/1.21.1/1.21.1.jar，物品先查 docs/全量台账.md，不要 find /。
- 完成后写 tools/reports/ai/{t['id']}/结果.md：第一行只写「完成」「卡住」或「需总监」，后面写做了什么、改了哪些文件、怎么验证的、还缺什么。「卡住」是任务本身合理、你试过仍做不下去；「需总监」是任务卡有误、要改的文件不在写入范围、校验器或测试夹具有问题，或要定方向，换更强的模型也解决不了，写清要定什么。"""


def lessons():
    """经验库是踩过的坑，每张卡都带上，同样的错别再犯。"""
    path = AI / "经验.md"
    text = path.read_text("utf-8")[-3000:] if path.exists() else ""
    return "\n- 已知的坑，动手前先看：\n" + text.rstrip() if text.strip() else ""


def judge_prompt(t, text):
    return f"""你是归因员，只判断这次失败的责任，不改文件，不修问题。升档会记成执行模型能力不够，所以判断要准。

任务 {t['id']}：{t['title']}
要求：{t['brief']}
任务卡：{t.get('card') or '无'}
写入范围：{', '.join(t.get('write', [])) or '无'}
最后一轮的改动在分支：{t.get('base') or '（已丢弃，看失败信息）'}（用 git show、git diff main...分支 看）

失败信息：
{text[-4000:]}

三选一：
- 模型：任务合理、范围够用，模型做错了或做不出，换更强的模型能做成。
- 夹具：产物本身是对的，错在场景断言、测试夹具、校验器或环境。
- 卡片：任务卡要求矛盾、写入范围不够，或要总监定方向。
拿不准就选夹具或卡片，不要选模型。最后一行必须是「归因：模型」「归因：夹具」或「归因：卡片」，前面用两三句写依据。"""


def review_prompt(t, diff, report):
    scope = ", ".join(t.get("write", [])) or "（不改项目文件）"
    return f"""你是独立复核员，和执行者不是同一家模型。不改任何文件，不相信执行者的自述，自己读文件核对。当前目录已是改动后的内容。

任务 {t['id']}：{t['title']}
要求：{t['brief']}

执行者报告：
{report[:6000]}

改动（超长时截断，完整的用 git diff main...HEAD 看）：
{diff[:50000]}

执行者只能改：{scope}

只查会让玩家或后续工作出错的真问题：要求没做到、事实或 ID 错误、改坏现有内容、越出任务范围。文风偏好、任务卡和结果.md 里记录的措辞与编号不算。
最后一行必须是「结论：通过」或「结论：退回」，退回时前面逐条写清文件、问题和怎么改。问题要改的文件不在上面的范围内时，执行者修不了，退回并单独写一行「需总监」说明要改哪里。"""


def digest(out):
    """失败要点：场景的 ✗ 行不能被结尾的模组警告挤掉，否则模型根本不知道哪项没过。"""
    keep = [x for x in out.splitlines() if re.search(r"✗|未通过|通过 \d+ 项|Error:|异常", x) and not re.match(r"\s*\[\d+\]", x)]
    return "\n".join(keep)[:3000] or out[-1500:]


def verify(t, paths, tree, logdir=None, n=0):
    try:
        return run_checks(t, paths, tree, logdir, n)
    finally:  # 校验脚本生成的东西不算任务改动，续修时不能带进提交
        git("checkout", "--", ".", cwd=tree, check=False)
        git("clean", "-fdq", cwd=tree, check=False)


def run_checks(t, paths, tree, logdir, n):
    """返回 (问题文字, 种类)：种类 fix 是改动有问题，env 是环境有问题。"""
    cmds = list(t.get("verify", []))
    if any(p.startswith("pack/") for p in paths) and "python3 tools/scripts/datacheck.py" not in cmds:
        cmds.append("python3 tools/scripts/datacheck.py")
    for c in cmds:
        for _ in range(10):  # 测试服被别的窗口占着就等，不算失败
            with SERVER if "scenario.py" in c else nullcontext():
                try:
                    r = subprocess.run(c, shell=True, cwd=tree, capture_output=True, text=True, errors="replace", timeout=1800)
                except subprocess.TimeoutExpired:
                    return f"校验超时：{c}", "fix"
            if SERVER_BUSY not in r.stdout + r.stderr:
                break
            time.sleep(60)
        out = r.stdout + r.stderr
        if not r.returncode:
            continue
        if SERVER_BUSY in out or ENV_RE.search(out):
            return f"环境问题：{c}\n{out[-800:]}", "env"
        where = ""
        if logdir:
            log = logdir / f"{n}-校验.log"
            log.write_text(out, "utf-8")
            where = f"\n完整输出：{log}"
            m = re.search(r"详情 (\S+\.json)", out)
            if m and (tree / m[1]).exists():
                shutil.copy(tree / m[1], logdir / f"{n}-场景.json")
                where += f"\n逐项结果：{logdir / f'{n}-场景.json'}"
        return f"校验失败：{c}\n{digest(out)}{where}", "fix"
    return "", ""


def cool_key(engine):
    """GOAT 每个模型有自己的月额度，只冷却用完的那个；Plus 共用一个池，整体冷却。"""
    tool, model = engine.split(":")[:2]
    return f"{tool}:{model}" if tool == "cmd" else tool


def cooled(engine):
    with MU:
        cd = load(STATE, {}).get("cooldown", {})
    return max(cd.get(cool_key(engine), 0), cd.get(engine.split(":")[0], 0)) > time.time()


def set_cooldown(engine, minutes, pool=False):
    with MU:
        state = load(STATE, {})
        state.setdefault("cooldown", {})[engine.split(":")[0] if pool else cool_key(engine)] = time.time() + minutes * 60
        save(STATE, state)


def hit_limit(engine, full, cfg):
    """报错写了恢复时间就照它等；5 小时额度是整个账号共用，一个模型撞上，其余模型不用再试。"""
    m = RESET_RE.search(full)
    minutes = int(m[1] or 0) * 60 + int(m[2]) + 2 if m else cfg["cooldown_minutes"]
    set_cooldown(engine, minutes, pool="5-hour" in full)


def verdict(out):
    """「结论：通过/退回」取最后一次出现，模型在后面多说一句也认得出。"""
    found = re.findall(r"结论[：:]\s*\**\s*(通过|退回)", out)
    return found[-1] if found else ""


def review(t, engine, tree, cfg, logdir, n, report):
    revs = cfg["review"].get(engine.split(":")[0], cfg["review"]["codex"])
    diff = git("diff", "main...HEAD", cwd=tree)
    note = "复核方额度冷却中"
    for rev in [revs] if isinstance(revs, str) else revs:
        if cooled(rev):
            continue
        started = time.time()
        code, out, full = call(rev, review_prompt(t, diff, report), tree, True, cfg["timeout_minutes"] * 60)
        (logdir / f"{n}-复核.log").write_text(f"[{rev}]\n{full}", "utf-8")
        said = verdict(out)
        if said:
            worked(t, rev, n, "复核", said, started, logdir / f"{n}-复核.log", cfg)
            return said == "通过", out
        if code and LIMIT_RE.search(full[-4000:]):
            hit_limit(rev, full, cfg)
            note = "复核方额度耗尽"
            continue
        note = f"复核没有给出明确结论（退出码{code}）"
    return None, note


def sync_main(t, tree, paths):
    """合并前先并入最新 main 再查一遍，别的任务刚合进去的内容可能和这张相撞。返回 (种类, 文字)，都空表示可以合并。"""
    with MU:
        checkpoint()
        head = git("rev-parse", "HEAD", cwd=tree)
        r = subprocess.run(["git", "merge", "-q", "--no-edit", "main"], cwd=tree, capture_output=True, text=True)
        if r.returncode:
            git("merge", "--abort", cwd=tree, check=False)
            return "merge", (r.stdout + r.stderr)[-600:]
    if head != git("rev-parse", "HEAD", cwd=tree) and any(p.startswith("pack/") for p in paths):
        problem, why = verify({}, paths, tree)
        if problem:
            return ("env" if why == "env" else "fix"), "并入最新 main 后：" + problem
    return "", ""


def attempt(t, q, engine, n, feedback, cfg, logdir, ctx):
    """跑一轮。返回 (结果, 文字)：done/limit/tool/retry/fix/ask/env/hold/merge。
    ctx 记着这个模型的工作区和会话；返回 fix 时工作区留着，同一模型接着修。"""
    tag = ctx.get("tag") or f"{t['id']}-{n}"
    tree = ctx.get("tree")
    if not tree:
        base = t.get("base", "main")
        if not git("rev-parse", "--verify", "-q", base, check=False).strip():
            base = "main"
        tree = open_tree(tag, base)
        ctx.update(tag=tag, tree=tree)
    ctx["live"] = False
    keep = False
    try:
        timeout = cfg["timeout_minutes"] * 60
        code, _, full = call(engine, worker_prompt(t, feedback, bool(ctx.get("session"))), tree, False, timeout, ctx.get("session"))
        if code and ctx.get("session") and not LIMIT_RE.search(full[-4000:]):  # 会话续不上就新开，工作区和反馈都还在
            code, _, full = call(engine, worker_prompt(t, feedback), tree, False, timeout)
        found = SESSION_RE.search(full)
        ctx["session"] = found[1] if found else None
        (logdir / f"{n}-执行.log").write_text(f"[{engine}]\n{full}", "utf-8")
        result = tree / "tools/reports/ai" / t["id"] / "结果.md"
        report = result.read_text("utf-8") if result.exists() else ""
        if result.parent.exists():  # 报告目录不进 git，工作区删除前带回主目录
            shutil.copytree(result.parent, logdir / f"第{n}轮", dirs_exist_ok=True)
        limited = (code or not report.strip()) and LIMIT_RE.search(full[-4000:])
        paths = commit_tree(tree, f"{t['id']}：{t['title']}（第{n}轮，{engine.split(':')[1]}）")
        keep = bool(paths)
        bad = [p for p in paths if not allowed(p, t.get("write", []))]
        head = report.splitlines()[0].strip() if report.strip() else ""
        if bad:
            t.pop("base", None)  # 越权的内容不带进下一轮
            return "retry", "越权改动：" + "、".join(bad[:10])
        if paths:
            t["base"] = f"ai/{tag}"
        if limited:  # 半成品已提交，下一个模型接着做
            hit_limit(engine, full, cfg)
            return "limit", "额度耗尽"
        if code or not report.strip():
            return "tool", f"退出码 {code}，未写结果.md：{full[-1200:]}"
        if head == "需总监":
            return "ask", report[:1200]
        if head != "完成":
            return "retry", f"结果.md 第一行是「{head or '空'}」：{report[:1200] or '未写结果.md'}"
        problem, why = verify(t, paths, tree, logdir, n)
        if problem:
            ctx["live"] = why != "env"
            return why, problem
        t.update(engine=engine, changed=paths, branch=f"ai/{tag}")
        if t.get("review", True) and paths:
            t["phase"] = "复核"
            save_queue(q)
            ok, text = review(t, engine, tree, cfg, logdir, n, report)
            if ok is None:
                return "hold", text
            if not ok:
                if "需总监" in text:
                    return "ask", "复核：" + text[-1000:]
                ctx["live"] = True
                return "fix", "复核退回：\n" + text
        if paths and t.get("trial"):  # 试做只留分支给总监比，不并进 main
            return "done", f"{engine.split(':')[1]} 试做通过，分支 ai/{tag} 未合并"
        if paths:
            why, text = sync_main(t, tree, paths)
            if why:
                ctx["live"] = why == "fix"
                return why, text
            err = merge(f"ai/{tag}", f"合并 {t['id']}：{t['title']}")
            if err:
                return "merge", err
        keep = False
        return "done", f"{engine.split(':')[1]} 完成，改动{len(paths)}个文件"
    finally:
        if not ctx["live"]:
            close_tree(tree)
            ctx.pop("tree", None)
            if not keep:
                with MU:
                    git("branch", "-D", f"ai/{tag}", check=False)


KINDS = {"done": "完成", "limit": "额度耗尽，换模型", "tool": "工具失败，换同级", "retry": "没过，升一档",
         "fix": "校验或复核没过，同模型续修", "ask": "要总监定，停下", "env": "环境问题，停下",
         "hold": "等复核", "merge": "合并冲突，等 Claude"}


def recheck(t, cfg, logdir):
    """等复核的任务不重做，只重新复核并合并。"""
    tag = f"{t['id']}-复核"
    tree = open_tree(tag, t["branch"])
    try:
        path = logdir / f"第{t['rounds']}轮/结果.md"
        report = path.read_text("utf-8") if path.exists() else ""
        ok, text = review(t, t["engine"], tree, cfg, logdir, t["rounds"], report)
        if ok is None:
            return "hold", text
        if not ok:
            t["base"] = t["branch"]
            text = "复核退回：\n" + text
            (logdir / f"{t['rounds']}-问题.md").write_text(text, "utf-8")
            return "retry", text
        why, text = sync_main(t, tree, t.get("changed", []))
        if why:
            t["base"] = t["branch"]
            return ("retry" if why == "fix" else why), text
        git("update-ref", f"refs/heads/{t['branch']}", "HEAD", cwd=tree)  # 并入 main 的结果带回分支
        err = merge(t["branch"], f"合并 {t['id']}：{t['title']}")
        return ("merge", err) if err else ("done", f"{t['engine'].split(':')[1]} 完成，复核补过")
    finally:
        close_tree(tree)
        with MU:
            git("branch", "-D", f"ai/{tag}", check=False)


def failed_items(text):
    """校验里没过的项，数字不算，用来认出「同一项又没过」。"""
    return {re.sub(r"\d+", "#", x.strip()) for x in text.splitlines() if "✗" in x}


def settle(t, q, kind, text):
    """done/hold/merge/ask/env 收尾，返回 True/False；其余返回 None 表示继续。"""
    if kind in ("done", "hold", "merge", "ask", "env"):
        t.pop("current", None)
        t.pop("phase", None)
    if kind == "done":
        t.pop("base", None)
        t.pop("feedback", None)
        t.update(status="完成", note=text, finished=now())
        with MU:
            for i in range(1, t["rounds"] + 1):  # -d 只删已合并的，越权留底的不动
                git("branch", "-d", f"ai/{t['id']}-{i}", check=False)
        save_queue(q)
        return True
    if kind == "hold":
        if "没有给出明确结论" in text:
            t["hold_tries"] = t.get("hold_tries", 0) + 1
        gave_up = t.get("hold_tries", 0) >= 3
        t.update(status="已停止" if gave_up else "等复核", note=text.replace("\n", " ")[:80], hold=not gave_up)
        save_queue(q)
        return False
    if kind in ("merge", "ask", "env"):
        event(f"{t['id']} {KINDS[kind]}")
        t.update(status="等合并" if kind == "merge" else "已停止", note=("要总监定：" if kind == "ask" else "") + text.replace("\n", " ")[:100])
        save_queue(q)
        return False
    return None


LIVE = {}  # 任务 → 它正在用或已占下的模型


def spread(t, cheap):
    """并行时便宜模型各接各的卡：从第一个空闲的模型起步，升档只往上走。全忙就按原顺序。"""
    usable = [e for e in cheap if not cooled(e)]
    with MU:
        free = [e for e in usable if e not in LIVE.values()]
        if free:
            LIVE[t["id"]] = free[0]
            return cheap[cheap.index(free[0]):]
    return cheap


def run_task(t, q):
    try:
        return work_task(t, q)
    finally:
        with MU:
            LIVE.pop(t["id"], None)


def work_task(t, q):
    cfg = roles()
    if t["role"] not in cfg["roles"]:
        t.update(status="等Claude", note=f"角色{t['role']}不自动运行")
        save_queue(q)
        return False
    logdir = REPORTS / t["id"]
    logdir.mkdir(parents=True, exist_ok=True)
    held = t.get("hold", False)  # 复核跑完才清，半路被打断下次还是补复核
    t.pop("note", None)
    t.update(status="进行中", started=now())
    save_queue(q)
    logs = [int(p.name.split("-")[0]) for p in logdir.glob("*-执行.log")]
    role, feedback, n = t["role"], t.get("feedback", ""), max([t.get("rounds", 0), *logs])  # 轮次只增不减，旧日志不被盖掉
    if held:
        kind, feedback = recheck(t, cfg, logdir)
        t.pop("hold", None)
        if kind == "done":
            tally(t, t["engine"], 1, "胜", "通过", note="补复核后合并")
        done = settle(t, q, kind, feedback)
        if done is not None:
            return done
    # 便宜模型逐级试：做成就省钱，失败带着反馈升到下一级，都不行再走原角色链。
    only = t.get("only")  # 试做：指定模型各做各的，失败不升档，看它本来的水平
    cheap = [] if held or t.get("first_done") else (list(only) if only else ladder(t, cfg))
    tried = set(cheap)
    cheap = cheap if only else spread(t, cheap)
    if cheap:
        t["first_done"] = True
        role = "首发"
    while role:
        if role == "首发" and not cheap:
            role = None if only else t["role"]
            if not role:
                break
        spec = {"chain": [cheap.pop(0)], "next": "首发"} if role == "首发" else cfg["roles"][role]
        moved = False
        for engine in spec["chain"]:
            if cooled(engine) or (t.get("net") and engine.startswith("codex:")) or (role != "首发" and engine in tried):
                continue
            ctx, fixes, used = {}, 0, 0
            while True:
                n += 1
                used += 1
                t["rounds"] = n
                LIVE[t["id"]] = engine
                t.update(current=engine.split(":")[1], phase="执行", round_started=time.time())
                save_queue(q)
                event(f"{t['id']} 第{n}轮开始：{engine.split(':')[1]}")
                started = time.time()
                kind, text = attempt(t, q, engine, n, feedback, cfg, logdir, ctx)
                event(f"{t['id']} 第{n}轮结果：{KINDS.get(kind, kind)}")
                worked(t, engine, n, "执行", KINDS.get(kind, kind), started, logdir / f"{n}-执行.log", cfg)
                (logdir / f"{n}-问题.md").write_text(text, "utf-8") if kind != "done" and kind != "hold" else None
                done = settle(t, q, kind, text)
                if done is not None:
                    if kind == "done":
                        tally(t, engine, used, "胜", "通过")
                    elif kind != "hold":
                        tally(t, engine, used, "不计", {"ask": "卡片", "env": "环境", "merge": "合并"}[kind], note=text)
                    return done
                if kind == "limit":
                    tally(t, engine, used, "不计", "额度")
                    break
                stuck = kind == "fix" and failed_items(text) and failed_items(text) == failed_items(feedback)
                feedback = t["feedback"] = text
                if kind != "fix" or stuck or fixes >= cfg.get("fix_rounds", 2):  # 同样的项再修也一样，直接去定责任
                    break
                fixes += 1
            if ctx.get("live"):
                close_tree(ctx["tree"])
            if kind == "limit":  # 额度没了换同级，不算这一档做不了
                continue
            if kind == "tool":
                turns = "maximum conversation turns" in text  # 回合上限是我们设的预算，用完说明卡大或上限小，不算它能力不行（11-03 PG10 冤枉过 DeepSeek）
                tally(t, engine, used, "不计", "回合上限" if turns else "工具", note=text[-200:])
                continue
            cause, why = attribute(t, text, cfg)
            tally(t, engine, used, "败" if cause == "模型" else "不计", cause, "归因", why)
            if cause != "模型":  # 不是能力问题，升档只会冤枉模型、白花钱
                t.pop("current", None)
                t.pop("phase", None)
                event(f"{t['id']} 归因：{cause}，不升档，等 Claude 处理")
                t.update(status="已停止", note=f"归因{cause}：" + digest(text).replace("\n", " ")[:80])
                save_queue(q)
                return False
            moved = True
            break  # 做不下去才升级
        if not moved and role != "首发" and (not feedback or not spec["next"]) and any(cooled(e) for e in spec["chain"]):
            t.pop("current", None)
            t.pop("phase", None)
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


NOT_COUNTED = ("中断", "额度", "环境")  # 这几种不是模型能力问题，不进轮次统计


def card_kind(t):
    """同一模型做场景和做纯数据能力差很多，分开记；小卡（light）单独记，难卡上的败绩不连累它接小活。"""
    kind = "场景" if any("scenario.py" in c for c in t.get("verify", [])) else t["role"]
    return kind + "·小" if t.get("light") else kind


def tally(t, engine, rounds_used, result, cause, source="调度器", note=""):
    """记一笔：胜=这个模型做成了这张卡，败=确认是它能力不够，不计=别的原因，不算它的账。"""
    row = {"时间": now(), "任务": t["id"], "类型": card_kind(t), "模型": engine.split(":")[1], "轮数": rounds_used,
           "结果": result, "原因": cause, "来源": source, "说明": note.replace("\n", " ")[:200]}
    with MU:
        with open(AI / "战绩.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")


def worked(t, engine, n, job, result, started, log, cfg):
    """每轮记一笔工作记录（报告目录不入库，这里长期留存）。tally 记一张卡的胜负，这里记这一轮花了多少。"""
    model = engine.split(":")[1]
    usage = tokens_of(log.read_text("utf-8", "replace")) if log.exists() else None
    row = {"时间": now(), "任务": t["id"], "类型": card_kind(t), "工作": job, "模型": model, "轮": n, "结果": result,
           "分钟": round((time.time() - started) / 60, 1), "用量": usage, "花费": cost_of(model, usage, cfg)}
    with MU:
        with open(AI / "工作记录.jsonl", "a", encoding="utf-8") as f:
            f.write(json.dumps(row, ensure_ascii=False) + "\n")


def work_rows():
    path = AI / "工作记录.jsonl"
    return [json.loads(x) for x in path.read_text("utf-8").splitlines() if x.strip()] if path.exists() else []


def ledger():
    """同一任务同一模型只留最后一笔，Claude 改判直接追加就生效。"""
    path = AI / "战绩.jsonl"
    rows = [json.loads(x) for x in path.read_text("utf-8").splitlines() if x.strip()] if path.exists() else []
    return list({(r["任务"], r["模型"]): r for r in rows}.values())


def attribute(t, text, cfg):
    """升档前先定责任，返回 (模型/夹具/卡片/待判, 依据)。复核退回和「卡住」是模型自己的账，校验失败可能是夹具或卡片，要判。"""
    if text.startswith("复核退回") or text.startswith("结果.md 第一行是「卡住"):
        return "模型", text[:200]
    judge = cfg.get("judge")
    if not judge:
        return "模型", "未配置归因"
    if cooled(judge):
        return "待判", "归因模型额度冷却中"
    code, out, full = call(judge, judge_prompt(t, text), ROOT, True, cfg["timeout_minutes"] * 60)
    (REPORTS / t["id"] / f"{t['rounds']}-归因.log").write_text(f"[{judge}]\n{full}", "utf-8")
    found = re.findall(r"归因[：:]\s*\**\s*(模型|夹具|卡片)", out)
    return (found[-1], out[-300:]) if found else ("待判", f"归因没有结论（退出码{code}）")


def record_of(t):
    """{模型: [这类卡接过几张, 做成几张]}，不计的不进来，按实际战绩决定便宜模型还接不接这类活。"""
    record = {}
    for r in ledger():
        if r["类型"] == card_kind(t) and r["结果"] != "不计":
            row = record.setdefault(r["模型"], [0, 0])
            row[0] += 1
            row[1] += r["结果"] == "胜"
    return record


def weak(row, limit):
    """卡数够了还几乎做不成才算弱：全败，或胜率不到四分之一。"""
    return row[0] >= limit and row[1] * 4 < row[0]


def ladder(t, cfg):
    """这张任务要试的便宜模型。hard 卡直接走角色链；同类卡战绩差的模型自动跳过，隔几张复试。"""
    if t.get("hard"):
        return []
    record = record_of(t)
    limit, every = cfg.get("cheap_skip_after", 3), cfg.get("probe_every", 5)
    seen = len({r["任务"] for r in ledger() if r["类型"] == card_kind(t)})
    first = cfg.get("first", {}).get(t["role"], [])
    if every and (seen + 1) % every == 0:  # 隔几张让弱模型再试一次，它变强了或卡变了才看得出来
        return first
    return [e for e in first if not weak(record.get(e.split(":")[1], [0, 0]), limit)]


def locked(fn):
    LOCK.parent.mkdir(parents=True, exist_ok=True)
    with open(LOCK, "w") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            print("已有调度在运行")
            return 0
        return fn()


def running():
    """有没有调度器拿着运行锁。"""
    LOCK.parent.mkdir(parents=True, exist_ok=True)
    with open(LOCK, "a") as f:
        try:
            fcntl.flock(f, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except OSError:
            return True
        fcntl.flock(f, fcntl.LOCK_UN)
    return False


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
    refresh(q)
    for t in q["tasks"]:
        if t.get("status") == "进行中":
            t.update(status="等复核" if t.get("hold") else "待办", note="上次运行被打断，重新排队")


def overlap(a, b):
    if a.get("trial") or b.get("trial"):  # 试做不合并，碰不到别人
        return False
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


def waiting(q):
    return [t for t in q["tasks"] if t.get("status") == "等额度" or (t.get("status") == "等复核" and t.get("hold"))]


def next_wake(q):
    """等额度、等复核的任务下一次该试的时间，没有这种任务返回 0。"""
    if not waiting(q):
        return 0
    left = [v for v in load(STATE, {}).get("cooldown", {}).values() if v > time.time()]
    return min(left) if left else time.time() + 1800


def cmd_loop(jobs, watch=False):
    born = Path(__file__).stat().st_mtime
    who = "" if os.environ.pop("AI_RELOADED", "") else busy()
    if who:
        print("STATUS 显示有人在做，本次不跑：", who[:60])
        return 2
    q = queue()
    recover(q)
    running_, tried, failed, wake = {}, set(), False, 0
    with ThreadPoolExecutor(jobs) as pool:
        while True:
            if not running_ and Path(__file__).stat().st_mtime > born:  # 改了调度器不用手动重启：手上没活时换成新代码再跑
                print("dispatch.py 已更新，重载", flush=True)
                save_queue(q)
                os.environ["AI_RELOADED"] = "1"
                os.execv(sys.executable, [sys.executable, str(Path(__file__).resolve()), "loop", str(jobs)] + (["--watch"] if watch else []))
            with MU:
                refresh(q)
                if wake and time.time() >= wake:
                    tried -= {t["id"] for t in waiting(q)}
                    wake = 0
                for t in q["tasks"]:
                    if len(running_) >= jobs:
                        break
                    if not ready(t, q) or any(overlap(t, x) for x in running_.values()):
                        continue
                    if t["id"] in tried and not t.pop("fresh", False):
                        continue
                    print("开始", t["id"], t["title"], flush=True)
                    tried.add(t["id"])
                    t["status"] = "进行中"
                    running_[pool.submit(run_task, t, q)] = t
                wake = wake or (next_wake(q) if watch else 0)
            if not running_:
                if not wake:
                    write_eval()
                    return 1 if failed else 0
                time.sleep(min(30, max(1, wake - time.time())))
                continue
            finished, _ = wait(running_, timeout=30 if watch else None, return_when=FIRST_COMPLETED)
            for f in finished:
                t = running_.pop(f)
                try:
                    failed = not f.result() or failed
                except Exception as e:
                    failed = True
                    t.update(status="已停止", note=f"调度器出错：{e}"[:80])
                    save_queue(q)
                report(t)


def cmd_start(jobs):
    if running():
        print("调度器已在运行")
        return 0
    log = open(ROOT / "work/ai-loop.log", "a")
    subprocess.Popen([sys.executable, str(Path(__file__).resolve()), "loop", str(jobs), "--watch"], cwd=ROOT,
                     stdin=subprocess.DEVNULL, stdout=log, stderr=log, start_new_session=True)
    print("已在后台启动，日志 work/ai-loop.log")
    return 0


def cmd_retry(tid, hint):
    q = queue()
    t = next((x for x in q["tasks"] if x["id"] == tid), None)
    if not t:
        print("队列里没有", tid)
        return 2
    t["requeue"] = time.time()
    if hint:
        t["hint"] = hint
    with MU:
        save(AI / "queue.json", q)
    print("已放回队列" + ("，运行中的调度器会读到" if running() else "，dispatch.py start 后开跑"))
    return 0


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
    q = queue()
    stuck = [t["id"] for t in q["tasks"] if t.get("status") in STOPPED]
    print(f"调度器：{'运行中' if running() else '未运行'}" + (f"；停下等处理：{'、'.join(stuck)}" if stuck else ""))
    for t in q["tasks"]:
        doing = ""
        if t.get("status") == "进行中" and t.get("current"):
            doing = f"{t['current']} {t.get('phase', '')} {int((time.time() - t.get('round_started', time.time())) / 60)}分钟 第{t.get('rounds', 1)}轮"
        print(f"{t.get('status', '待办'):<6} {t['role']:<4} {t['id']:<10} {(doing or t.get('note') or t['title'])[:70]}")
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
    """按官方单价估算美元；走 Plus 的不按量计费，返回 None。Command Code 的 inputTokens 已含缓存命中，要扣掉。"""
    p = cfg.get("goat", {}).get("prices", {}).get(model)
    if not p or not usage or "inputTokens" not in usage:
        return None
    cached = usage.get("cacheReadTokens", 0)
    return ((usage["inputTokens"] - cached) * p[0] + usage["outputTokens"] * p[1] + cached * p[2]) / 1e6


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
        said = problem.read_text("utf-8", "replace")[:6] if problem.exists() else ""
        state = "额度" if said.startswith("额度耗尽") else "环境" if said.startswith("环境问题") else "没过" if problem.exists() else {"完成": "通过", "进行中": "进行中", "等复核": "等复核",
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
            s[0] += r["state"] not in NOT_COUNTED
            s[1] += r["state"] == "通过"
            s[2] += r["cost"] or 0
            if r.get("review_cost"):
                stats.setdefault(r["reviewer"], [0, 0, 0.0])[2] += r["review_cost"]
    return stats


def cmd_learn(a):
    """看调度器学到了什么；add 记一条经验。"""
    if a and a[0] == "add":
        with open(AI / "经验.md", "a", encoding="utf-8") as f:
            f.write("- " + " ".join(a[1:]) + "\n")
        print("已记入经验库，后续任务都会带上")
        return 0
    table, skipped = {}, {}
    for r in ledger():
        if r["结果"] == "不计":
            skipped.setdefault(r["原因"], []).append(f"{r['任务']}/{r['模型'].split('/')[-1]}")
        else:
            x = table.setdefault((r["类型"], r["模型"]), [0, 0, 0])
            x[0] += 1
            x[1] += r["结果"] == "胜"
            x[2] += r["轮数"]
    print("类型   模型                            卡数 做成 平均轮数")
    for (kind, model), x in sorted(table.items()):
        print(f"{kind:<5}{model:<32}{x[0]:>3}{x[1]:>5}{x[2] / x[0]:>8.1f}")
    print("\n不算模型的账：")
    for cause, items in sorted(skipped.items()):
        print(f"  {cause} {len(items)}：{'、'.join(items[:12])}")
    return 0


def cmd_judge(tid, model, result, cause):
    """Claude 改判。自动归因可能判错，这里是最终说法。"""
    if result == "误退":
        return flag_review(tid, model, "退回", "误退", cause)
    last = next((r for r in reversed(ledger()) if r["任务"] == tid and model in r["模型"]), None)
    if not last or result not in ("胜", "败", "不计"):
        print("战绩里没有这一笔，或结果不是 胜/败/不计")
        return 2
    with open(AI / "战绩.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(dict(last, 时间=now(), 结果=result, 原因=cause, 来源="Claude", 说明="改判"), ensure_ascii=False) + "\n")
    print("已改判", tid, last["模型"], result, cause)
    return 0


def flag_review(tid, model, said, mark, cause):
    """给复核员的某次结论盖章：放行后漏放，或退回了没问题的改动。"""
    row = next((r for r in reversed(work_rows()) if r["工作"] == "复核" and r["任务"] == tid and r["结果"] == said and model in r["模型"]), None)
    if not row:
        print(f"工作记录里没有 {tid} 这次复核{said}")
        return 2
    with open(AI / "工作记录.jsonl", "a", encoding="utf-8") as f:
        f.write(json.dumps(dict(row, 时间=now(), 工作="复核判定", 结果=mark, 用量=None, 花费=None, 分钟=0, 说明=cause), ensure_ascii=False) + "\n")
    print("已记", tid, row["模型"], mark)
    return 0


def cmd_defect(tid, cause):
    """合并后才发现问题，比复核更晚的证据：算到最后做成它的模型和放行它的复核员头上。卡片或夹具的问题不要用这条。"""
    won = next((r for r in reversed(ledger()) if r["任务"] == tid and r["结果"] == "胜"), None)
    if not won:
        print("战绩里没有这张卡做成的记录")
        return 2
    cmd_judge(tid, won["模型"], "败", "返工：" + cause)
    passed = next((r for r in reversed(work_rows()) if r["工作"] == "复核" and r["任务"] == tid and r["结果"] == "通过"), None)
    return flag_review(tid, passed["模型"], "通过", "漏放", cause) if passed else 0


EXAM_FILE = REPORTS / "考试/结果.jsonl"
EXAM_TOPICS = {"文书": ("d汉化",), "数据": ("a数据", "f跨源", "l撞车"), "主程": ("c逻辑", "g重构", "h可达", "j撮合"),
               "场景": ("c逻辑", "g重构", "h可达", "j撮合"), "复核": ("e复核", "i大审")}
EXAM_WEIGHT = 2  # 考试抵两张真实卡：题是小夹具，只作起点，实战一多就被盖过
MODEL_DOC = ROOT / "docs/历史/模型能力.md"
EVAL_HEAD, EVAL_TAIL = "<!-- 综合评判开始 -->", "<!-- 综合评判结束 -->"


def exam_means():
    """{(模型, 题): 均分}。作废的不算，没做完算 0 分，超时交不了卷也是能力。"""
    rows = [json.loads(x) for x in EXAM_FILE.read_text("utf-8").splitlines() if x.strip()] if EXAM_FILE.exists() else []
    seen = {}
    for r in rows:
        if not r.get("作废"):
            seen.setdefault((r["模型"], r["题"]), []).append(r["分"] or 0)
    return {k: sum(v) / len(v) for k, v in seen.items()}


def exam_of(means, model, kind):
    got = [means[(model, x)] for x in EXAM_TOPICS[kind] if (model, x) in means]
    return sum(got) / len(got) if got else None


def blended(exam, good, total):
    """综合分：考试当作先验，实战逐张盖过它。"""
    weight = EXAM_WEIGHT if exam is not None else 0
    return round(100 * (good + (exam or 0) * weight) / (total + weight)) if total + weight else None


def tier(score, total):
    if not total:
        return "未实战"
    if total < 3:
        return "样本少"
    return "主力" if score >= 85 else "可用" if score >= 60 else "少派"


def per_unit(rows, units):
    """平均分钟。回填的老记录没有时长，不当 0 算。"""
    known = [r for r in rows if r["分钟"] is not None]
    return sum(r["分钟"] for r in known) / units if known and units else None


def evaluation():
    """算每个 工种×模型 的综合分。执行看卡，复核看每次结论。"""
    means, rows, work, out = exam_means(), ledger(), work_rows(), []
    for kind in sorted({r["类型"] for r in rows} | (set(EXAM_TOPICS) - {"复核"})):
        models = {r["模型"] for r in rows if r["类型"] == kind} | {m for m, x in means if x in EXAM_TOPICS.get(kind, ())}
        for model in models:
            mine = [r for r in rows if r["类型"] == kind and r["模型"] == model and r["结果"] != "不计"]
            good = sum(r["结果"] == "胜" for r in mine)
            spent = [r for r in work if r["工作"] == "执行" and r["类型"] == kind and r["模型"] == model]
            cards = {r["任务"] for r in spent} or {None}
            exam = exam_of(means, model, kind) if kind in EXAM_TOPICS else None
            out.append({"工种": kind, "模型": model, "考试": exam, "卡": len(mine), "成": good, "综合": blended(exam, good, len(mine)),
                        "轮/卡": sum(1 for _ in spent) / len(cards) if spent else None,
                        "分钟/卡": per_unit(spent, len({r["任务"] for r in spent if r["分钟"] is not None})),
                        "花费": sum(r["花费"] or 0 for r in spent), "返工": sum(str(r["原因"]).startswith("返工") for r in mine)})
    calls = [r for r in work if r["工作"] == "复核"]
    marks = [r for r in work if r["工作"] == "复核判定"]
    for model in {r["模型"] for r in calls} | {m for m, x in means if x in EXAM_TOPICS["复核"]}:
        mine = [r for r in calls if r["模型"] == model]
        missed = sum(r["模型"] == model and r["结果"] == "漏放" for r in marks)
        wrong = sum(r["模型"] == model and r["结果"] == "误退" for r in marks)
        exam = exam_of(means, model, "复核")
        out.append({"工种": "复核", "模型": model, "考试": exam, "卡": len(mine), "成": len(mine) - missed - wrong,
                    "综合": blended(exam, len(mine) - missed - wrong, len(mine)), "放行": sum(r["结果"] == "通过" for r in mine),
                    "退回": sum(r["结果"] == "退回" for r in mine), "漏放": missed, "误退": wrong,
                    "分钟/卡": per_unit(mine, sum(r["分钟"] is not None for r in mine)), "花费": sum(r["花费"] or 0 for r in mine)})
    return sorted(out, key=lambda x: (x["工种"], not x["卡"], -(x["综合"] or 0)))


def advice(rows, cfg):
    """现行首选和评判第一不一样时提一句。只提建议，换序由 Claude 定，样本不够不提。"""
    short = lambda e: e.split(":")[1]
    current = {"文书": cfg.get("first", {}).get("文书"), "数据": cfg.get("first", {}).get("数据"),
               "主程": cfg["roles"].get("主程", {}).get("chain"), "场景": cfg["roles"].get("主程", {}).get("chain")}
    tips = []
    for kind, chain in current.items():
        ranked = [r for r in rows if r["工种"] == kind and r["卡"] >= 3]
        now_first = next((r for r in rows if chain and r["工种"] == kind and r["模型"] == short(chain[0])), None)
        if ranked and now_first and ranked[0]["模型"] != now_first["模型"] and ranked[0]["综合"] - now_first["综合"] >= 10:
            tips.append(f"{kind}：现首选 {now_first['模型']} {now_first['综合']} 分，{ranked[0]['模型']} {ranked[0]['综合']} 分（{ranked[0]['卡']} 张）")
    return tips


def eval_text(rows, cfg):
    num = lambda v, f="{:.1f}": f.format(v) if v is not None else "—"
    lines = [EVAL_HEAD, f"## 综合评判（`dispatch.py eval` 自动生成，{now()}，勿手改）", "",
             f"综合分＝（实战做成数＋考试分×{EXAM_WEIGHT}）÷（实战数＋{EXAM_WEIGHT}）×100，考试只抵两张卡。这是调度数据算的，不是用户评价。满 3 个样本才分主力（≥85）、可用（≥60）、少派；没接过实卡的只列考试分。复核的漏放只有 `defect` 记过才算，没人追查时分数偏高。", "",
             "| 工种 | 模型 | 综合 | 评级 | 考试 | 实战 做成/张 | 平均轮 | 分钟/卡 | 花费 | 返工 |", "|---|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        if r["工种"] != "复核":
            lines.append(f"| {r['工种']} | {r['模型']} | {r['综合'] if r['卡'] else '—'} | {tier(r['综合'], r['卡'])} | {num(r['考试'], '{:.2f}')} | {r['成']}/{r['卡']} | "
                         f"{num(r['轮/卡'])} | {num(r['分钟/卡'])} | {'$%.2f' % r['花费'] if r['花费'] else '—'} | {r['返工'] or '—'} |")
    lines += ["", "| 复核 模型 | 综合 | 评级 | 考试 | 次数 | 放行 | 退回 | 漏放 | 误退 | 分钟/次 | 花费 |", "|---|---|---|---|---|---|---|---|---|---|---|"]
    for r in rows:
        if r["工种"] == "复核":
            lines.append(f"| {r['模型']} | {r['综合'] if r['卡'] else '—'} | {tier(r['综合'], r['卡'])} | {num(r['考试'], '{:.2f}')} | {r['卡']} | {r['放行']} | {r['退回']} | "
                         f"{r['漏放']} | {r['误退']} | {num(r['分钟/卡'])} | {'$%.2f' % r['花费'] if r['花费'] else '—'} |")
    tips = advice(rows, cfg)
    lines += ["", "**换序建议**：" + ("；".join(tips) if tips else "暂无（差距不到 10 分或样本不足）"), EVAL_TAIL]
    return "\n".join(lines)


def write_eval(cfg=None):
    """重写 docs/历史/模型能力.md 里的评判段，其余内容不动。"""
    cfg = cfg or roles()
    block = eval_text(evaluation(), cfg)
    text = MODEL_DOC.read_text("utf-8") if MODEL_DOC.exists() else "# 模型能力档案\n"
    if EVAL_HEAD in text and EVAL_TAIL in text:
        text = text[:text.index(EVAL_HEAD)] + block + text[text.index(EVAL_TAIL) + len(EVAL_TAIL):]
    else:
        text = text.rstrip() + "\n\n" + block + "\n"
    MODEL_DOC.write_text(text, "utf-8")
    return block


def cmd_eval():
    print(write_eval())
    return 0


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
    if a[0] == "learn":
        return cmd_learn(a[1:])
    if a[0] == "judge" and len(a) == 5:
        return cmd_judge(*a[1:])
    if a[0] == "defect" and len(a) >= 3:
        return cmd_defect(a[1], " ".join(a[2:]))
    if a[0] == "eval":
        return cmd_eval()
    if a[0] == "next":
        return locked(cmd_next)
    if a[0] == "loop":
        jobs = next((int(x) for x in a[1:] if x.isdigit()), 3)
        return locked(lambda: cmd_loop(jobs, "--watch" in a))
    if a[0] == "start":
        return cmd_start(int(a[1]) if len(a) > 1 else 3)
    if a[0] == "retry" and len(a) >= 2:
        return cmd_retry(a[1], " ".join(a[2:]))
    if a[0] == "run" and len(a) == 2:
        return locked(lambda: cmd_run(a[1]))
    print(__doc__)
    return 2


if __name__ == "__main__":
    sys.exit(main())
