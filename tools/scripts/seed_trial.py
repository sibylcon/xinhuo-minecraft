#!/usr/bin/env python3
"""K1：隔离种子试跑、原生定位、可续跑证据与清理。"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import pty
import re
import secrets
import select
import shutil
import subprocess
import threading
import time

ROOT = Path(__file__).resolve().parents[2]
SERVER = ROOT / 'test-server'
OUT = ROOT / 'tools/reports/k1'
REPORT = OUT / 'seed-trials.json'
PROPS = SERVER / 'server.properties'
HELPER = SERVER / 'kubejs/server_scripts/99_o2_seed_probe.js'
# LD_JAVA 优先（家里测试机 ld-test 设为 /opt/jdk21/bin/java，见 O13），否则用本机 Mac 自带的 Temurin。
JAVA = Path(os.environ.get('LD_JAVA') or ROOT / 'tools/temurin-21/jdk-21.0.13+9/Contents/Home/bin/java')
ALLOWED = ['plains', 'forest', 'birch_forest', 'meadow', 'cherry_grove', 'flower_forest']
QUERIES = {
    'village': 'structure #minecraft:village',
    'river': 'biome minecraft:river',
    'ocean': 'biome #minecraft:is_ocean',
    'badlands': 'biome minecraft:badlands',
    'snow': 'biome minecraft:snowy_plains',
    'jungle': 'biome minecraft:jungle',
    'outpost': 'structure minecraft:pillager_outpost',
    'taiga': 'biome #minecraft:is_taiga',
    'wrought': 'structure mowziesmobs:wrought_chamber',
}


def save(data):
    temp = REPORT.with_suffix('.tmp')
    temp.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n')
    temp.replace(REPORT)


def checkpoint(message):
    p = ROOT / 'STATUS.md'
    s = p.read_text()
    now = datetime.datetime.now().strftime('%m-%d %H:%M')
    s = re.sub(r'^- 更新：.*$', f'- 更新：{now} · Codex（K1 种子）', s, flags=re.M)
    s = re.sub(r'^- 断点：.*$', '- 断点：K1-A2：' + message + '；核实 k1/seed-trials.json、seed-run.log 和 java 进程；原配置哈希见 o2-before.json。', s, flags=re.M)
    p.write_text(s)


class Console:
    # 优先用 pty（能拿到完整控制台回显）；macOS 的 pty 名额被其它会话占满时，
    # 自动退到 stdin/stdout 管道，行为对场景一致（命令仍是控制台命令，日志仍是同一份）。
    CMD = [str(JAVA), '-Xms3G', '-Xmx5G',
           '@libraries/net/neoforged/neoforge/21.1.264/unix_args.txt', 'nogui']

    def __init__(self, seed, log_prefix='seed'):
        self.text = ''
        self.lock = threading.Lock()
        self.master = None
        self.log = (OUT / f'{log_prefix}-{seed}.log').open('w')
        try:
            self.master, slave = pty.openpty()
            self.proc = subprocess.Popen(self.CMD, cwd=SERVER, stdin=slave, stdout=slave,
                                         stderr=slave, start_new_session=True)
            os.close(slave)
            self.pty = True
        except OSError as err:
            self.log.write(f'[Console] pty 不可用（{err}），改用管道\n')
            self.log.flush()
            self.proc = subprocess.Popen(self.CMD, cwd=SERVER, stdin=subprocess.PIPE,
                                         stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                                         start_new_session=True)
            self.pty = False
            self.reader = threading.Thread(target=self._pump, daemon=True)
            self.reader.start()

    def _append(self, chunk):
        with self.lock:
            self.text += chunk
        self.log.write(chunk)
        self.log.flush()

    def _snapshot(self, start):
        with self.lock:
            return self.text[start:]

    def position(self):
        with self.lock:
            return len(self.text)

    def _pump(self):
        while True:
            chunk = self.proc.stdout.readline()
            if not chunk:
                break
            self._append(chunk.decode(errors='replace'))

    def until(self, pattern, timeout=600, progress_callback=None, start=None):
        if start is None:
            start = len(self.text)
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            if progress_callback is not None:
                progress_callback()
            if re.search(pattern, self._snapshot(start)):
                return self._snapshot(start)
            if self.pty:
                if select.select([self.master], [], [], 1)[0]:
                    try:
                        b = os.read(self.master, 65536)
                    except OSError:
                        b = b''
                    if b:
                        self._append(b.decode(errors='replace'))
                    else:
                        raise RuntimeError('Server PTY closed; inspect seed log')
                else:
                    time.sleep(0)
            else:
                time.sleep(0.2)
            if self.proc.poll() is not None:
                if not self.pty:
                    time.sleep(0.3)
                    if re.search(pattern, self._snapshot(start)):
                        return self._snapshot(start)
                raise RuntimeError(f'Server exited {self.proc.returncode}')
        raise TimeoutError(pattern)

    def send(self, data):
        if self.pty:
            os.write(self.master, data)
        else:
            self.proc.stdin.write(data)
            self.proc.stdin.flush()

    def command(self, cmd, timeout=600, progress_callback=None):
        marker = 'O2_DONE_' + secrets.token_hex(6)
        start = self.position()
        self.send((cmd + '\nsay ' + marker + '\n').encode())
        # Match server output only: PTY also echoes command input.
        return self.until(r'\[Server\] ' + marker, timeout, progress_callback=progress_callback,
                          start=start)

    def stop(self):
        if self.proc.poll() is None:
            try:
                self.send(b'stop\n')
            except OSError:
                pass
            deadline = time.monotonic() + 180
            while self.proc.poll() is None and time.monotonic() < deadline:
                if self.pty and select.select([self.master], [], [], 1)[0]:
                    try:
                        chunk = os.read(self.master, 65536).decode(errors='replace')
                        self.log.write(chunk)
                    except OSError:
                        break
                else:
                    time.sleep(0.5)
            if self.proc.poll() is None:
                self.proc.terminate()
                try:
                    self.proc.wait(timeout=30)
                except subprocess.TimeoutExpired:
                    self.proc.kill()
                    self.proc.wait(timeout=10)
            else:
                self.proc.wait(timeout=10)
        if not self.pty and getattr(self, 'reader', None):
            self.reader.join(timeout=10)
        self.log.close()
        if self.master is not None:
            try:
                os.close(self.master)
            except OSError:
                pass
        if self.proc.returncode != 0:
            raise RuntimeError(f'Unclean stop: {self.proc.returncode}')


def score(row, village_limit=1000):
    d = {k: v if v is not None else float('inf') for k,v in row['distances'].items()}
    parts = {'village': 10 if d['village'] <= 600 else 5 if d['village'] <= village_limit else 0,
             'river': 5 if d['river'] <= 300 else 0,
             'ocean': 5 if d['ocean'] <= 1500 else 0,
             'adventure': 3 if min(d[k] for k in ['badlands', 'snow', 'jungle']) <= 1500 else 0,
             'outpost': -5 if d['outpost'] <= 300 else 0,
             'taiga': 10 if d['taiga'] <= 800 else 5 if d['taiga'] <= 1200 else 0,
             'wrought': 5 if d['wrought'] <= 1500 else 0}
    row.update(score_parts=parts, score=sum(parts.values()),
               qualified=row['biome'] in ['minecraft:' + x for x in ALLOWED]
               and d['village'] <= village_limit and d['taiga'] <= 1200)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--seed', type=int, help='Independent replay of one seed; separate report required')
    parser.add_argument('--report', type=Path)
    args = parser.parse_args()
    if args.seed is not None and args.report is None:
        parser.error('--seed requires --report to preserve the original batch evidence')
    global REPORT
    if args.report:
        REPORT = args.report.resolve()
    baseline = json.loads((OUT / 'o2-before.json').read_text())
    original = (OUT / 'o2-server.properties.backup').read_bytes()
    assert hashlib.sha256(original).hexdigest() == baseline['properties_sha256']
    assert PROPS.read_bytes() == original, 'Restore/inspect prior run before resuming'
    assert not HELPER.exists(), 'Probe already exists; inspect prior run'
    # Verify every target and tag against the approved real registry snapshot.
    snapshot = json.loads((ROOT / 'tools/reports/registry/snapshot.json').read_text())
    for query in QUERIES.values():
        kind, target = query.split()
        category = 'structures' if kind == 'structure' else 'biomes'
        assert target.lstrip('#') in snapshot['tags' if target.startswith('#') else 'registries'][category]
    data = json.loads(REPORT.read_text()) if REPORT.exists() else {
        'method': 'native execute positioned at shared spawn; locate structure/biome; execute if biome',
        'allowed_biomes': ['minecraft:' + x for x in ALLOWED],
        'registry': 'tools/reports/registry/snapshot.json',
        'candidates': [args.seed] if args.seed is not None else [secrets.randbits(63) for _ in range(10)],
        'trials': [], 'village_limit': 1000}
    save(data)
    helper = """ServerEvents.commandRegistry(e=>e.register(e.commands.literal('o2-spawn').requires(s=>s.hasPermission(2)).executes(ctx=>{
var w=ctx.source.server.overworld(),p=w.getSharedSpawnPos();
console.info('O2_SPAWN '+JSON.stringify({x:p.getX(),y:p.getY(),z:p.getZ(),biome:String(w.getBiome(p).unwrapKey().get().location())}));return 1;
})));
"""
    try:
        HELPER.write_text(helper)
        while True:
            done = {r['seed'] for r in data['trials']}
            for seed in data['candidates']:
                if seed in done:
                    continue
                world = SERVER / f'seedtrial-{seed}'
                assert not world.exists(), f'Unrecorded world exists: {world}'
                checkpoint(f'即将启动种子 {seed}（已完成 {len(done)}/{len(data["candidates"])}）；临时世界 {world.name}')
                text = original.decode()
                text = re.sub(r'^level-name=.*$', 'level-name=' + world.name, text, flags=re.M)
                text = re.sub(r'^level-seed=.*$', 'level-seed=' + str(seed), text, flags=re.M)
                PROPS.write_text(text)
                console = None
                try:
                    console = Console(seed, REPORT.stem if args.seed is not None else 'seed')
                    console.until(r'Done \([\d.]+s\)!')
                    output = console.command('o2-spawn')
                    spawn = json.loads(re.search(r'O2_SPAWN (\{[^\r\n]+\})', output).group(1))
                    position = f'execute in minecraft:overworld positioned {spawn["x"]} {spawn["y"]} {spawn["z"]} run '
                    proof = console.command(position + f'execute if biome ~ ~ ~ {spawn["biome"]} run say O2_BIOME_OK')
                    assert '[Server] O2_BIOME_OK' in proof
                    row = {'seed': seed, 'spawn': {k:spawn[k] for k in ['x','y','z']},
                           'biome': spawn['biome'], 'biome_command_verified': True,
                           'distances': {}, 'locations': {}, 'not_found': {}, 'log': str(console.log.name)}
                    for key, target in QUERIES.items():
                        output = console.command(position + 'locate ' + target)
                        match = re.search(r'(?:located at|is at) \[(-?\d+), [^,]+, (-?\d+)\] \((\d+) blocks away\)', output)
                        if not match:
                            missing = re.search(r'Could not find (?:a biome|a structure).*', output)
                            if missing:
                                row['distances'][key] = None
                                row['locations'][key] = None
                                row['not_found'][key] = missing.group(0).strip()
                                continue
                            raise RuntimeError(f'No locate result for {key}: {output[-2000:]}')
                        row['locations'][key] = [int(match[1]), int(match[2])]
                        row['distances'][key] = int(match[3])
                    score(row, data['village_limit'])
                    console.stop()
                    console = None
                    data['trials'].append(row)
                    save(data)
                    done.add(seed)
                    print(json.dumps(row, ensure_ascii=False), flush=True)
                finally:
                    if console is not None:
                        console.stop()
                    PROPS.write_bytes(original)
                # Remove only this invocation's world, after a clean saved exit.
                shutil.rmtree(world)
                checkpoint(f'种子 {seed} 已保存评分并停服、清理，完成 {len(done)}/{len(data["candidates"])}')
            qualified = [r for r in data['trials'] if r['qualified']]
            # 卡片允许 10～30 个；满分候选已覆盖全部加分项，不再为凑三个重复起服。
            if args.seed is not None or len(qualified) >= 3 or (len(done) >= 10 and any(r['score'] == 38 for r in qualified)):
                break
            if len(data['candidates']) < 30:
                data['candidates'].extend(secrets.randbits(63) for _ in range(10))
                save(data)
                continue
            # K1 不放宽条件；没有合格种子时保留完整证据并交接。
            break
        data['ranking'] = [r['seed'] for r in sorted(data['trials'], key=lambda r: (-r['score'], r['seed'])) if r['qualified']][:3]
        save(data)
    finally:
        PROPS.write_bytes(original)
        HELPER.unlink(missing_ok=True)
        cleanup = {'properties_sha256': hashlib.sha256(PROPS.read_bytes()).hexdigest(),
                   'scripts_unchanged': all(Path(p).read_bytes() and hashlib.sha256(Path(p).read_bytes()).hexdigest() == h for p,h in baseline['scripts_sha256'].items()),
                   'remaining_trial_worlds': [p.name for p in SERVER.glob('seedtrial-*')],
                   'probe_removed': not HELPER.exists()}
        cleanup_path = REPORT.with_name(REPORT.stem + '-cleanup.json') if args.seed is not None else OUT / 'o2-cleanup.json'
        cleanup_path.write_text(json.dumps(cleanup, indent=2) + '\n')


if __name__ == '__main__':
    main()
