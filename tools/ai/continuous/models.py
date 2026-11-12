"""现装模型入口、原始事件与系统级文件权限。凭据只供本机模型入口使用。"""

import hashlib
import json
import os
from pathlib import Path
import re
import selectors
import shutil
import signal
import subprocess
import time


GOAT_MODEL = "deepseek/deepseek-v4.1-flash"
CODEX_MODELS = {"gpt-6.1-terra", "gpt-6.1-sol", "gpt-6-luna"}
QUOTA = re.compile(r"rate.?limit|usage limit|quota|credit balance|insufficient credit|额度|429", re.I)
SENSITIVE_ENV = ("OPENAI_", "ANTHROPIC_", "AWS_", "AZURE_", "GITHUB_", "GH_", "SSH_", "CODEX_API_KEY", "GOOGLE_API_KEY", "GEMINI_API_KEY", "DEEPSEEK_API_KEY")


def _quoted(path):
    return json.dumps(str(path), ensure_ascii=False)


def validate_paths(root, paths):
    """仅接受项目内明确文件或目录，拒绝凭据、符号链接逃逸与生产数据。"""
    root = Path(root).resolve()
    result = []
    forbidden = {"ops", ".git", "dist", "test-server", ".claude", ".commandcode"}
    for rel in paths:
        if not isinstance(rel, str) or not rel or Path(rel).is_absolute():
            raise ValueError("写入范围须为明确的项目相对路径")
        parts = Path(rel).parts
        if ".." in parts or parts[0] in forbidden or any(x in rel for x in "*?[]"):
            raise ValueError("写入范围包含受保护路径或未展开通配符 " + rel)
        target = root / rel
        if not target.resolve().is_relative_to(root):
            raise ValueError("写入路径离开项目 " + rel)
        if target.is_symlink():
            raise ValueError("写入路径为符号链接 " + rel)
        result.append(target)
    return result


def sandbox_profile(root, paths, run_dir, provider=None):
    root, run_dir = Path(root).resolve(), Path(run_dir).resolve()
    targets = validate_paths(root, paths)
    if not run_dir.is_relative_to(root / "work/continuous"):
        raise ValueError("运行目录须位于work/continuous")
    home = Path.home()
    rules = ["(version 1)", "(allow default)", "(deny file-write*)",
             "(deny network-bind)", "(deny network-inbound)"]
    for path in (home / ".ssh", home / ".codex", root / "ops", root / ".git", home / ".aws", home / ".config/gcloud",
                 home / ".git-credentials", home / ".netrc", home / "Library/Keychains"):
        rules.append(f"(deny file-read* (subpath {_quoted(path)}))")
    if provider == "pi":
        rules.append(f"(deny file-read* (subpath {_quoted(home / '.commandcode')}))")
    # 模型入口需要联网。生产SSH及Git变更没有执行入口，系统规则沿子进程继承。
    binaries = ["/usr/bin/ssh", "/usr/bin/scp", "/usr/bin/sftp", "/usr/bin/rsync",
                "/usr/bin/git", "/opt/homebrew/bin/git", "/usr/local/bin/git",
                "/usr/bin/launchctl", "/usr/bin/osascript", "/usr/bin/open", "/usr/bin/security",
                "/usr/bin/xcrun", "/Library/Developer/CommandLineTools/usr/bin/git"]
    rules.append("(deny process-exec " + " ".join(f"(literal {_quoted(p)})" for p in binaries) + ")")
    # 每次调用独享临时区，允许编辑器在该目录写临时文件。
    rules.append(f"(allow file-write* (subpath {_quoted(run_dir)}))")
    for path in targets:
        kind = "subpath" if path.is_dir() else "literal"
        rules.append(f"(allow file-write* ({kind} {_quoted(path)}))")
    for path in ("/dev/null", "/dev/tty", "/dev/stdout", "/dev/stderr"):
        rules.append(f"(allow file-write* (literal {_quoted(path)}))")
    rules.append('(allow file-write-data (regex "^/dev/fd/[0-9]+$"))')
    if provider == "goat":
        rules.append(f"(allow file-write* (literal {_quoted(home / '.commandcode/config.json')}))")
        config_temp = re.escape(str(home / '.commandcode/config.json')) + r'\.tmp-[A-Za-z0-9-]+$'
        rules.append(f"(allow file-write* (regex {_quoted(config_temp)}))")
        for suffix in ("cache", "logs"):
            rules.append(f"(allow file-write* (subpath {_quoted(home / '.commandcode' / suffix)}))")
    return "\n".join(rules) + "\n"


def _environment(run_dir):
    env = {key: value for key, value in os.environ.items()
           if not key.startswith(SENSITIVE_ENV) and key not in {"CODEX_THREAD_ID", "CODEX_INTERNAL_ORIGINATOR_OVERRIDE"}}
    tmp = Path(run_dir) / "tmp"
    tmp.mkdir(parents=True, exist_ok=True)
    env.update(TMPDIR=str(tmp), TMP=str(tmp), TEMP=str(tmp), PYTHONDONTWRITEBYTECODE="1",
               NO_COLOR="1", GIT_TERMINAL_PROMPT="0", CMD_DISABLE_AUTO_UPDATE="1")
    return env


def _terminate(process):
    try:
        os.killpg(process.pid, signal.SIGTERM)
    except ProcessLookupError:
        process.wait()
        return
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        pass
    # leader退出后同组后台子进程仍可能存活，按本次独立进程组一并清理。
    try:
        os.killpg(process.pid, signal.SIGKILL)
    except ProcessLookupError:
        pass
    process.wait()


def _usage(row):
    return {
        "input_tokens": int(row.get("input_tokens", row.get("inputTokens", 0)) or 0),
        "output_tokens": int(row.get("output_tokens", row.get("outputTokens", 0)) or 0),
        "cached_tokens": int(row.get("cached_input_tokens", row.get("cacheReadTokens", 0)) or 0),
        "cost_usd": None,
    }


def parse_event(row, state):
    """复用旧调度器result/usage解析，并保留实际工具调用以核验独立复跑。"""
    kind = row.get("type", "")
    if kind == "thread.started":
        state["session_id"] = row.get("thread_id")
    if kind == "turn.completed":
        state["usage"] = _usage(row.get("usage", {}))
    if kind == "result":
        state["text"] = row.get("finalText", row.get("result", ""))
        if row.get("usage"):
            state["usage"] = _usage(row["usage"])
        state["session_id"] = row.get("sessionId", state.get("session_id"))
    event = row.get("event", {})
    if isinstance(event, dict) and event.get("type") == "model_request_end" and event.get("usage"):
        incoming = _usage(event["usage"])
        previous = state.get("usage", {})
        state["usage"] = {key: previous.get(key, 0) + incoming[key]
                          for key in ("input_tokens", "output_tokens", "cached_tokens")}
        state["usage"]["cost_usd"] = None
    item = row.get("item", {})
    if isinstance(item, dict) and kind == "item.completed" and item.get("type") == "agent_message":
        state["text"] = item.get("text", "")
    if isinstance(item, dict) and item.get("type") == "command_execution" and kind == "item.completed" and item.get("exit_code") == 0:
        state["commands"].append(item.get("command", ""))
    # Command Code的非交互流使用tool-call/tool-result；具体版本以真实原始事件为证。
    def walk(obj):
        if isinstance(obj, dict):
            name = obj.get("toolName", obj.get("tool_name", obj.get("name", "")))
            args = obj.get("args", obj.get("input", obj.get("arguments", {})))
            if name in {"bash", "shell", "terminal", "execute_bash", "Bash", "shell_command"}:
                if isinstance(args, str):
                    try:
                        args = json.loads(args)
                    except ValueError:
                        args = {"command": args}
                if isinstance(args, dict) and args.get("command"):
                    command = args["command"]
                    if command not in state["commands"]:
                        state["commands"].append(command)
            for value in obj.values():
                walk(value)
        elif isinstance(obj, list):
            for value in obj:
                walk(value)
    walk(row)


def _run(argv, root, run_dir, env, timeout, progress, limits):
    run_dir = Path(run_dir)
    stdout_path, stderr_path = run_dir / "stdout.jsonl", run_dir / "stderr.log"
    result = {"ok": False, "text": "", "usage": {}, "commands": [], "session_id": None}
    start = time.monotonic()
    count = 0
    tail = []
    process = None
    selector = None
    try:
        with stdout_path.open("wb") as stdout, stderr_path.open("wb") as stderr:
            process = subprocess.Popen(argv, cwd=root, env=env, stdin=subprocess.DEVNULL,
                                       stdout=subprocess.PIPE, stderr=subprocess.PIPE, start_new_session=True)
            # PID与开始时间供电脑/父进程中断后核实，绝不根据旧PID盲目杀进程。
            started = subprocess.run(["/bin/ps", "-p", str(process.pid), "-o", "lstart="],
                                     capture_output=True, text=True).stdout.strip()
            command_line = subprocess.run(["/bin/ps", "-p", str(process.pid), "-o", "command="],
                                          capture_output=True, text=True).stdout.strip()
            (run_dir / "process.json").write_text(json.dumps({
                "pid": process.pid, "started": time.time(), "argv0": argv[0],
                "process_started": started,
                "command_hash": hashlib.sha256(command_line.encode()).hexdigest() if command_line else None,
            }))
            selector = selectors.DefaultSelector()
            buffers = {"stdout": b"", "stderr": b""}
            selector.register(process.stdout, selectors.EVENT_READ, ("stdout", stdout))
            selector.register(process.stderr, selectors.EVENT_READ, ("stderr", stderr))
            while selector.get_map():
                if time.monotonic() - start > timeout:
                    raise TimeoutError("模型或检查达到单次时间上限")
                progress({"event": "heartbeat", "pid": process.pid})
                for key, _ in selector.select(timeout=0.5):
                    name, output = key.data
                    chunk = os.read(key.fd, 65536)
                    if not chunk:
                        selector.unregister(key.fileobj)
                        continue
                    count += len(chunk)
                    if count > limits.get("max_output_bytes", 12000000):
                        raise TimeoutError("模型输出达到单次上限")
                    output.write(chunk)
                    output.flush()
                    buffers[name] += chunk
                    while b"\n" in buffers[name]:
                        line, buffers[name] = buffers[name].split(b"\n", 1)
                        decoded = line.decode("utf-8", "replace")
                        tail.append(decoded)
                        tail = tail[-50:]
                        try:
                            row = json.loads(decoded)
                        except ValueError:
                            continue
                        if isinstance(row, dict):
                            parse_event(row, result)
                            if sum(result["usage"].get(k, 0) for k in ("input_tokens", "output_tokens")) > limits.get("max_tokens_per_call", 100000):
                                raise TimeoutError("模型达到单次用量上限")
                            usage = result["usage"]
                            uncached = max(0, usage.get("input_tokens", 0) - usage.get("cached_tokens", 0)) + usage.get("output_tokens", 0)
                            if uncached > limits.get("max_uncached_tokens_per_call", 100000):
                                raise TimeoutError("模型达到单次非缓存用量上限")
                            progress({"event": row.get("type", "event"), "usage": result["usage"]})
            for remainder in buffers.values():
                if remainder:
                    decoded = remainder.decode("utf-8", "replace")
                    tail.append(decoded)
                    try:
                        row = json.loads(decoded)
                    except ValueError:
                        continue
                    if isinstance(row, dict):
                        parse_event(row, result)
            result["returncode"] = process.wait(timeout=5)
            result["ok"] = result["returncode"] == 0
    except InterruptedError:
        if process:
            _terminate(process)
        raise
    except (OSError, TimeoutError, subprocess.TimeoutExpired) as error:
        if process:
            _terminate(process)
        result["error"] = str(error)
        result["classification"] = "budget" if '用量上限' in str(error) else "tool"
    finally:
        if process:
            _terminate(process)
            for stream in (process.stdout, process.stderr):
                if stream:
                    stream.close()
        if selector:
            selector.close()
    if not result.get("ok"):
        details = "\n".join(tail)[-6000:]
        result.setdefault("error", details or "执行失败，详见原始日志")
        result["classification"] = "quota" if QUOTA.search(details) else result.get("classification", "tool")
    result["elapsed_seconds"] = round(time.monotonic() - start, 1)
    result["stdout"] = str(stdout_path)
    result["stderr"] = str(stderr_path)
    return result


def call_model(root, task, role, writable, run_dir, config, progress):
    root, run_dir = Path(root).resolve(), Path(run_dir).resolve()
    run_dir.mkdir(parents=True, exist_ok=True)
    order = config["review_order" if role in {"review", "reviewer"} else "worker_order"]
    provider = task.get("_provider", order[0])
    if provider not in order:
        return {"ok": False, "error": "模型通道未获该角色授权", "classification": "tool", "usage": {}, "model": provider}
    settings = config["providers"][provider]
    model = settings["model"]
    if (provider == "goat" and model != GOAT_MODEL) or (provider == "codex" and model not in CODEX_MODELS):
        raise ValueError("模型未获授权 " + model)
    if not Path("/usr/bin/sandbox-exec").exists():
        raise RuntimeError("系统级文件隔离不可用，暂停该调用")
    prompt = task.get("_prompt", "")
    if not prompt:
        raise ValueError("模型任务缺少完整指令")
    (run_dir / "prompt.txt").write_text(prompt, encoding="utf-8")
    env = _environment(run_dir)
    command = list(settings["command"])
    auth_directory_fd = None
    pi_credential = None
    is_pi = provider == "goat" and settings.get("transport") == "pi"
    if is_pi:
        credential_dir = root / "work/continuous/credentials"
        credential_dir.mkdir(exist_ok=True)
        pi_credential = credential_dir / (run_dir.name + '-' + str(os.getpid()) + '.json')
        request = {'root': str(root), 'run_dir': str(run_dir), 'model': model,
                   'task_id': task.get('id', 'probe'), 'credential_file': str(pi_credential),
                   'max_turns': settings.get('max_turns', 24),
                   'prompt': prompt + '\n项目共同规则\n' + (root / 'AGENTS.md').read_text()}
        request_file = run_dir / 'pi-request.json'
        request_file.write_text(json.dumps(request, ensure_ascii=False))
        command = ['/usr/local/bin/node', str(root / 'tools/ai/continuous/pi_bridge.mjs'), str(request_file)]
    elif provider == "goat":
        command += ["-p", prompt, "--model", model, "--effort", "high", "--trust",
                    "--skip-onboarding", "--no-auto-update", "--no-session", "--safe-mode", "--no-skills",
                    "--max-turns", str(settings.get("max_turns", 24)), "--output-format", "json", "--yolo"]
    else:
        codex_home = run_dir / "codex-home"
        codex_home.mkdir(exist_ok=True)
        auth = Path.home() / ".codex/auth.json"
        if not auth.exists():
            return {"ok": False, "error": "Codex尚未登录", "classification": "quota", "usage": {}, "model": model}
        env["CODEX_HOME"] = str(codex_home)
        command += ["exec", "--json", "--ignore-user-config", "--ignore-rules", "--skip-git-repo-check",
                    "--ephemeral", "-m", model, "-c", f'model_reasoning_effort="{settings.get("effort", "medium")}"',
                    "-c", 'approval_policy="never"', "-s", "danger-full-access", "-C", str(root), prompt]
    profile = run_dir / "permissions.sb"
    profile.write_text(sandbox_profile(root, writable, run_dir, 'pi' if is_pi else provider))
    try:
        if is_pi:
            account = json.loads((Path.home() / '.commandcode/auth.json').read_text())
            pi_credential.write_text(json.dumps({'apiKey': account['apiKey']}))
            pi_credential.chmod(0o600)
        if provider == "codex":
            auth_directory_fd = os.open(codex_home, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW)
            shutil.copyfile(auth, codex_home / "auth.json")
            (codex_home / "auth.json").chmod(0o600)
        progress({"event": "model.started", "model": model, "message": "正在调用模型"})
        result = _run(["/usr/bin/sandbox-exec", "-f", str(profile)] + command,
                      root, run_dir, env, config.get("model_timeout_seconds", 1200), progress, config)
        result["model"] = model
    finally:
        # 调用工件中不保留认证令牌，原账号文件始终由现装入口管理。
        if auth_directory_fd is not None:
            try:
                os.unlink("auth.json", dir_fd=auth_directory_fd)
            except FileNotFoundError:
                pass
            finally:
                os.close(auth_directory_fd)
        if pi_credential and pi_credential.exists():
            pi_credential.unlink()
    return result


def run_check(root, argv, writable, run_dir, timeout=300):
    root, run_dir = Path(root).resolve(), Path(run_dir).resolve()
    run_dir.mkdir(parents=True, exist_ok=True)
    if not isinstance(argv, list) or not argv or not all(isinstance(x, str) for x in argv):
        raise ValueError("检查命令必须是参数数组")
    if argv[:2] == ['tools/scripts/remote.sh', 'scenario']:
        if len(argv) < 3 or not re.fullmatch(r'[A-Za-z][A-Za-z0-9_-]*', argv[2]):
            raise ValueError('远端测试场景名不合法')
        if any(any(char in value for char in '\n\r\x00') for value in argv):
            raise ValueError('远端测试参数包含控制字符')
        config = json.loads((root / 'tools/ai/continuous/config.json').read_text())
        pinned = config.get('test_broker_hashes', {})
        for name in ['tools/scripts/remote.sh', 'tools/scripts/scenario.py']:
            actual = hashlib.sha256((root / name).read_bytes()).hexdigest()
            if pinned.get(name) != actual:
                return {'ok': False, 'returncode': 1, 'output': '测试入口已变化，需先独立复核入口哈希'}
        env = _environment(run_dir)
        env['LD_TEST_HOST'] = config.get('test_host', 'ld-test')
        if env['LD_TEST_HOST'] not in {'ld-test', 'ld-win'}:
            raise ValueError('测试目标未获授权')
        result = _run(['/bin/bash', str(root / argv[0])] + argv[1:], root, run_dir, env,
                      timeout, lambda event: None, {})
        result['output'] = (run_dir / 'stdout.jsonl').read_text(errors='replace') + (run_dir / 'stderr.log').read_text(errors='replace')
        return result
    # 检查走与模型相同的文件隔离，执行入口不接受任意shell拼接。
    profile = run_dir / "permissions.sb"
    profile.write_text(sandbox_profile(root, writable, run_dir))
    result = _run(["/usr/bin/sandbox-exec", "-f", str(profile)] + argv,
                  root, run_dir, _environment(run_dir), timeout, lambda event: None, {})
    result["output"] = (run_dir / "stdout.jsonl").read_text(errors="replace") + (run_dir / "stderr.log").read_text(errors="replace")
    return result
