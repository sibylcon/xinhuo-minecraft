#!/usr/bin/env python3
"""调度监控面板：python3 tools/ai/panel.py，浏览器开 http://127.0.0.1:8765 。只读，不影响调度。"""
import json
import re
import subprocess
import sys
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

sys.path.insert(0, str(Path(__file__).parent))
import dispatch as d  # noqa: E402

PORT = 8765
PAGE = Path(__file__).with_name("panel.html")


def processes():
    """调度器本身和正在跑的模型进程。"""
    out = subprocess.run(["ps", "-axo", "etime=,command="], capture_output=True, text=True, errors="replace").stdout
    sched, models = [], []
    for line in out.splitlines():
        parts = line.strip().split(None, 1)
        if len(parts) < 2:
            continue
        etime, cmd = parts
        m = re.match(r"\S*[Pp]ython\S*\s+\S*dispatch\.py (loop|next|run|doctor)\b(.*)", cmd)  # 只认进程本身，不认提到它的 shell 命令
        if m:
            sched.append({"what": (m.group(1) + m.group(2)[:20]).strip(), "etime": etime})
        elif "sandbox-exec" not in cmd and ("command-code/dist/index.mjs" in cmd or " exec -m " in cmd):
            m = re.search(r"(?:--model|exec -m) (\S+)", cmd)
            models.append({"model": m.group(1) if m else "?", "etime": etime})
    return sched, models


def trees():
    result = []
    for path in sorted(d.TREES.glob("*")) if d.TREES.exists() else []:
        r = subprocess.run(["git", "status", "--short"], cwd=path, capture_output=True, text=True, errors="replace")
        result.append({"name": path.name, "changed": len(r.stdout.splitlines())})
    return result


def goat_spend(tasks, cfg):
    """调度器自己花掉的 GOAT 额度（官方单价估算），不含在别处手动用的。"""
    now, week, month, models = time.time(), 0.0, 0.0, {}
    for t in tasks:
        for r in t["round_list"]:
            for model, cost in ((r["model"], r["cost"]), (r.get("reviewer"), r.get("review_cost"))):
                if not cost:
                    continue
                if now - r["at"] < 7 * 86400:
                    week += cost
                if now - r["at"] < 30 * 86400:
                    month += cost
                    models[model] = models.get(model, 0) + cost
    goat = cfg.get("goat", {})
    return {"week": week, "month": month, "week_cap": goat.get("week"), "month_cap": goat.get("month"),
            "models": [{"model": k, "spent": models.get(k, 0), "cap": v[3], "price": v[:2]} for k, v in goat.get("prices", {}).items()]}


def snapshot():
    q = d.queue()
    sched, models = processes()
    tasks = q["tasks"]
    cfg = d.roles()
    times = d.round_times()
    for t in tasks:
        t["ready"] = t.get("status", "待办") != "进行中" and d.ready(t, q)
        t["seconds"] = int(time.time() - t["round_started"]) if t.get("current") and t.get("round_started") else None
        t["round_list"] = d.rounds(t, cfg, times)
        t.pop("brief", None)
        t.pop("write", None)
        t.pop("changed", None)
    cool = {k: int((v - time.time()) / 60) + 1 for k, v in d.load(d.STATE, {}).get("cooldown", {}).items() if v > time.time()}
    events = d.EVENTS.read_text("utf-8", "replace").splitlines()[-40:][::-1] if d.EVENTS.exists() else []
    board = [{"model": k, "runs": v[0], "wins": v[1], "spent": v[2]} for k, v in d.scoreboard().items()]
    tiers = [{"role": r, "use": v.get("用途", ""), "chain": v["chain"]} for r, v in cfg.get("roles", {}).items()]
    tiers += [{"role": "复核 " + {"codex": "Codex 的活", "cmd": "Command Code 的活"}.get(k, k), "use": "只读挑错，和执行者不同厂商",
               "chain": [v] if isinstance(v, str) else v} for k, v in cfg.get("review", {}).items()]
    return {"time": time.strftime("%H:%M:%S"), "sched": sched, "models": models, "tasks": tasks, "cooldown": cool,
            "events": events, "board": board, "health": d.load(d.HEALTH, {}), "trees": trees(), "tiers": tiers,
            "goat": goat_spend(tasks, cfg)}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api":
            body, kind = json.dumps(snapshot(), ensure_ascii=False).encode(), "application/json; charset=utf-8"
        elif path == "/":
            body, kind = PAGE.read_bytes(), "text/html; charset=utf-8"
        else:
            self.send_error(404)
            return
        self.send_response(200)
        self.send_header("Content-Type", kind)
        self.send_header("Cache-Control", "no-store")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    print(f"面板：http://127.0.0.1:{PORT}", flush=True)
    ThreadingHTTPServer(("127.0.0.1", PORT), Handler).serve_forever()
