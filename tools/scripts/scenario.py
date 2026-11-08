#!/usr/bin/env python3
"""服务端场景测试：一条命令起测试服、跑 tools/scenarios/<名>.js、收结果、停服、还原。

用法：python3 tools/scripts/scenario.py t1 [--world t1-new-20261027] [--datapack DIR] [--dim DIR --keep-dim OUT]
- --dim 把一个维度文件夹放进临时世界的 dimensions/liandong/hub/；--keep-dim 停服后把它拷出到 ops/hub/ 下（H4b 交升级好的主城）。
- 世界每次从 --world 复制一份到 test-server/scenario-tmp，跑完删掉，原档不动。
- server.properties 临时改成离线、spawn-protection=0（与线上 ops 模板一致），结束必还原。
- 模组配置（pack/config、defaultconfigs）每次覆盖到测试服、不还原（测试服＝要发的包）。
- 先把 pack/kubejs 的 server_scripts / startup_scripts / config / data / assets 精确同步到测试服，结束还原，测的就是 pack 源。
- 场景脚本注册 /ld-scenario <阶段>，把结果写到 kubejs/exported/scenario.json：
  {"checks": {"名字": true/false, ...}, "notes": {...}, "error": ""}
  脚本第一行可写 `// PHASES: setup,wait:5,check` 指定阶段顺序（wait:N 为等 N 秒，让服务端跑 tick）。
- 只打印十几行摘要；完整日志与 JSON 在 tools/reports/scenario/。
"""
import argparse
import datetime
import json
import os
from pathlib import Path
import re
import shutil
import subprocess
import sys
import tempfile
import time

sys.path.insert(0, str(Path(__file__).resolve().parent))
import seed_trial  # noqa: E402  复用 PTY 控制台

ROOT = Path(__file__).resolve().parents[2]
SERVER = ROOT / 'test-server'
PROPS = SERVER / 'server.properties'
TMP_WORLD = 'scenario-tmp'
SCRIPTS = SERVER / 'kubejs/server_scripts'
PROBE = SCRIPTS / '99_scenario.js'
LIB = ROOT / 'tools/scenarios/_lib.js'  # 公用夹具 LDTest，见文件头
RESULT = SERVER / 'kubejs/exported/scenario.json'
OUT = ROOT / 'tools/reports/scenario'
HUB_DIM = Path('dimensions/liandong/hub')
OVERRIDES = {'level-name': TMP_WORLD, 'online-mode': 'false', 'spawn-protection': '0'}


def busy():
    r = subprocess.run(['pgrep', '-f', 'unix_args.txt nogui'], capture_output=True, text=True)
    return r.stdout.strip()


MOD_CONFIG_DIRS = ('config', 'defaultconfigs')


def sync_mod_configs():
    """模组配置（pack/config、pack/defaultconfigs）覆盖到测试服且不还原：测试服就该和要发的包一样。
    K27 教训：只同步 kubejs 时，测试服跑了一周旧的 Mek/冷汗/罗盘/随机传送配置，场景和 x4dump 测的不是发的包。"""
    changed = []
    for sub in MOD_CONFIG_DIRS:
        for f in sorted((ROOT / 'pack' / sub).rglob('*')):
            if not f.is_file():
                continue
            dst = SERVER / sub / f.relative_to(ROOT / 'pack' / sub)
            if not dst.is_file() or dst.read_bytes() != f.read_bytes():
                dst.parent.mkdir(parents=True, exist_ok=True)
                shutil.copy2(f, dst)
                changed.append(f'{sub}/{f.relative_to(ROOT / "pack" / sub)}')
    return changed


SYNC_DIRS = ('server_scripts', 'startup_scripts', 'config', 'data', 'assets')


def sync_pack():
    changed = []
    for sub in SYNC_DIRS:
        src, dst = ROOT / 'pack/kubejs' / sub, SERVER / 'kubejs' / sub
        before = {str(f.relative_to(dst)): f.read_bytes() for f in dst.rglob('*') if f.is_file()}
        after = {str(f.relative_to(src)): f.read_bytes() for f in src.rglob('*') if f.is_file()}
        changed.extend(f'{sub}/{name}' for name in sorted(before.keys() | after.keys())
                       if before.get(name) != after.get(name))
        shutil.rmtree(dst, ignore_errors=True)
        shutil.copytree(src, dst)
    return changed


def patch_props(text):
    lines = []
    for line in text.splitlines():
        k = line.split('=', 1)[0]
        lines.append(f'{k}={OVERRIDES[k]}' if k in OVERRIDES else line)
    return '\n'.join(lines) + '\n'


def error_signatures(log):
    sigs = {}
    log = re.sub(r'\x1b\[[0-9;]*[A-Za-z]|\[[0-9;]*m|\[K', '', log)
    for line in log.splitlines():
        if '/ERROR]' not in line and 'Exception' not in line:
            continue
        sig = re.sub(r'^.*?\[\d\d:\d\d:\d\d[^\]]*\] ', '', line)
        sig = re.sub(r'\d+', 'N', sig)[:160]
        sigs[sig] = sigs.get(sig, 0) + 1
    return sigs


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('name')
    ap.add_argument('--world', default='t1-new-20261027')
    ap.add_argument('--keep-world', help='停服后留一份场景世界供文字端测；目标必须不存在')
    ap.add_argument('--datapack', type=Path, help='开服前复制到临时世界的数据包目录')
    ap.add_argument('--dim', type=Path, help='开服前复制到临时世界 dimensions/liandong/hub/ 的维度文件夹')
    ap.add_argument('--keep-dim', type=Path, help='停服后把临时世界的主城维度拷到这里（只许在 ops/hub/ 下）')
    args = ap.parse_args()
    dim = args.dim.resolve() if args.dim else None
    if dim and not (dim / 'region').is_dir():
        ap.error('--dim 必须是含 region/ 的维度文件夹')
    keep_dim = args.keep_dim.resolve() if args.keep_dim else None
    if keep_dim and (ROOT / 'ops/hub') not in keep_dim.parents:
        ap.error('--keep-dim 只允许在 ops/hub/ 下')
    datapack = args.datapack.resolve() if args.datapack else None
    if datapack and (not datapack.is_dir() or not (datapack / 'pack.mcmeta').is_file()):
        ap.error('--datapack 必须是含 pack.mcmeta 的数据包目录')
    scen = ROOT / 'tools/scenarios' / f'{args.name}.js'
    if not scen.exists():
        sys.exit(f'没有场景 {scen}')
    if busy():
        sys.exit('已有测试服在跑（pgrep unix_args.txt nogui），不动它')
    src_world = SERVER / args.world
    if not src_world.is_dir():
        sys.exit(f'没有世界 {src_world}')
    kept_world = SERVER / args.keep_world if args.keep_world else None
    if kept_world and (kept_world.parent != SERVER or kept_world.exists()):
        sys.exit('--keep-world 必须是 test-server 下尚不存在的目录名')
    phases = ['run']
    m = re.match(r'//\s*PHASES:\s*(.+)', scen.read_text().splitlines()[0])
    if m:
        phases = [x.strip() for x in m.group(1).split(',') if x.strip()]

    OUT.mkdir(parents=True, exist_ok=True)
    stamp = datetime.datetime.now().strftime('%m%d-%H%M')
    seed_trial.OUT = OUT
    original = PROPS.read_bytes()
    results, tps, hub_tps, console, boot = {}, None, None, None, None
    backup = tempfile.TemporaryDirectory(prefix='ld-scenario-')
    for sub in SYNC_DIRS:
        shutil.copytree(SERVER / 'kubejs' / sub, Path(backup.name) / sub)
    try:
        synced = sync_mod_configs() + sync_pack()
        shutil.rmtree(SERVER / TMP_WORLD, ignore_errors=True)
        shutil.copytree(src_world, SERVER / TMP_WORLD, ignore=shutil.ignore_patterns('session.lock'))
        if datapack:
            target = SERVER / TMP_WORLD / 'datapacks' / datapack.name
            if target.is_dir() and not target.is_symlink():
                shutil.rmtree(target)
            elif target.exists() or target.is_symlink():
                target.unlink()
            shutil.copytree(datapack, target)
        if dim:
            shutil.copytree(dim, SERVER / TMP_WORLD / HUB_DIM)
        PROPS.write_text(patch_props(original.decode()))
        shutil.copy2(scen, PROBE)
        if LIB.exists():
            shutil.copy2(LIB, SCRIPTS / '98_scenario_lib.js')
        if args.name == 'k1':
            # 与数值总账用同一算法，避免场景硬编码另一套期望血量。
            from balance import Model
            model = Model()
            expected = {mob['id']: model.mob_config(mob)[0] for mob in model.mobs['boss']}
            (SERVER / 'kubejs/exported').mkdir(exist_ok=True)
            (SERVER / 'kubejs/exported/k1-expected.json').write_text(json.dumps(expected))
        if args.name == 'H4b':
            if not dim or not (dim.parent / 'samples.json').is_file():
                sys.exit('H4b 要 --dim，且其同级有 samples.json（hub_import.py 生成）')
            (SERVER / 'kubejs/exported').mkdir(exist_ok=True)
            shutil.copy2(dim.parent / 'samples.json', SERVER / 'kubejs/exported/h4b-samples.json')
        RESULT.unlink(missing_ok=True)
        t0 = time.monotonic()
        console = seed_trial.Console(stamp, log_prefix=args.name)
        console.until(r'Done \(', timeout=900)
        boot = round(time.monotonic() - t0)
        for ph in phases:
            if ph.startswith('wait:'):
                deadline = time.monotonic() + int(ph[5:])
                # 持续排空 PTY，防止长时间稳定性抽查被日志写满阻塞。
                while time.monotonic() < deadline:
                    time.sleep(min(30, max(0, deadline - time.monotonic())))
                    console.command('list', timeout=60)
                continue
            console.command('ld-scenario ' + ph, timeout=300)
            if RESULT.exists():
                results[ph] = json.loads(RESULT.read_text())
                RESULT.unlink()
            else:
                results[ph] = {'checks': {}, 'error': '没有写出 scenario.json（命令未注册或脚本加载失败）'}
            if results[ph].get('error') or any(v is not True for v in results[ph].get('checks', {}).values()):
                print(f'阶段 {ph} 未通过，跳过后续等待并保存证据。', flush=True)
                break
        time.sleep(20)  # 刚启动和场景本身的尖峰不算，稳定 20 秒后再取 100 tick 平均
        out = console.command('neoforge tps', timeout=60)
        m = re.search(r'Overall: ([\d.]+) TPS', out)
        tps = float(m.group(1)) if m else None
        m = re.search(r'liandong:hub.*?([\d.]+) TPS', out)
        hub_tps = float(m.group(1)) if m else None
    finally:
        if console:
            try:
                console.stop()
            except Exception as err:  # 停服失败要让人看到，但仍须还原
                print('停服异常：', err)
        PROPS.write_bytes(original)
        for sub in SYNC_DIRS:
            dst = SERVER / 'kubejs' / sub
            shutil.rmtree(dst, ignore_errors=True)
            shutil.copytree(Path(backup.name) / sub, dst)
        backup.cleanup()
        if keep_dim and (SERVER / TMP_WORLD / HUB_DIM).is_dir():
            shutil.rmtree(keep_dim, ignore_errors=True)
            shutil.copytree(SERVER / TMP_WORLD / HUB_DIM, keep_dim)
        if kept_world and (SERVER / TMP_WORLD).exists():
            shutil.copytree(SERVER / TMP_WORLD, kept_world, ignore=shutil.ignore_patterns('session.lock'))
        shutil.rmtree(SERVER / TMP_WORLD, ignore_errors=True)

    log = (OUT / f'{args.name}-{stamp}.log').read_text(errors='replace')
    sigs = error_signatures(log)
    if args.name == 'H1':
        lines = re.sub(r'\x1b\[[0-9;]*[A-Za-z]', '', log).splitlines()
        hits = [line for line in lines if re.search(r'\bhub[:/]|\bH1\b', line, re.I)
                and re.search(r'unknown|failed|could not|exception|error|invalid|incorrect|incomplete', line, re.I)]
        results['主城函数日志'] = {
            'checks': {'hub函数无加载或执行报错': not hits},
            'notes': {'命中日志': hits[:10]}, 'error': ''}
    if args.name == 'H4b':
        lines = re.sub(r'\x1b\[[0-9;]*[A-Za-z]', '', log).splitlines()
        hits = [line for line in lines if ('liandong:hub' in line or 'DataFixer' in line or 'liandong/hub' in line)
                and '/ERROR]' in line]
        results['主城日志'] = {
            'checks': {'Chunky载完主城': any('Task finished for liandong:hub' in line for line in lines),
                       '主城无升级报错': not hits,
                       '主城TPS至少19.5': hub_tps is not None and hub_tps >= 19.5},
            'notes': {'主城TPS': hub_tps, **({'命中日志': hits[:10]} if hits else {})}, 'error': ''}
    if args.name == 'k1':
        lines = re.sub(r'\x1b\[[0-9;]*[A-Za-z]', '', log).splitlines()
        patterns = {
            '冷汗火盆无解析警告': lambda s: 'coldsweat' in s.lower() and 'fire_pit' in s.lower() and any(k in s for k in ('WARN', 'ERROR')),
            '技能包无加载警告': lambda s: 'puffish' in s.lower() and any(k in s.lower() for k in ('could not be loaded', 'warning', '/warn]')),
            '自有源无错误': lambda s: 'liandong' in s.lower() and 'ERROR' in s,
            '掉落修改器无错误': lambda s: 'loot_modifier' in s.lower() and 'ERROR' in s,
        }
        matched = {name: [line for line in lines if predicate(line)] for name, predicate in patterns.items()}
        results['日志与性能'] = {
            'checks': {**{name: not hits for name, hits in matched.items()},
                       '主世界TPS至少19.5': tps is not None and tps >= 19.5},
            'notes': {name: hits[:5] for name, hits in matched.items() if hits}, 'error': ''}
    report = {'scenario': args.name, 'world': args.world, 'time': stamp, 'boot_seconds': boot,
              'kept_world': str(kept_world) if kept_world else None,
              'datapack': str(datapack) if datapack else None,
              'dim': str(dim) if dim else None, 'kept_dim': str(keep_dim) if keep_dim else None,
              'synced_from_pack': synced, 'phases': results, 'overworld_tps': tps, 'error_signatures': sigs}
    (OUT / f'{args.name}-{stamp}.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')

    ok = fail = 0
    print(f'场景 {args.name} · 世界 {args.world} · 启动 {boot}s · TPS {tps}')
    for ph, r in results.items():
        for k, v in r.get('checks', {}).items():
            ok += v is True
            fail += v is not True
            if v is not True:
                print(f'  ✗ {ph}.{k} = {v}')
        if r.get('error'):
            fail += 1
            print(f'  ✗ {ph} 异常：{r["error"][:200]}')
        for k, v in r.get('notes', {}).items():
            print(f'  · {ph}.{k}: {json.dumps(v, ensure_ascii=False)[:160]}')
    print(f'通过 {ok} 项，失败 {fail} 项；ERROR/异常签名 {len(sigs)} 种')
    for s, n in sorted(sigs.items(), key=lambda x: -x[1])[:8]:
        print(f'  [{n}] {s}')
    print(f'详情 tools/reports/scenario/{args.name}-{stamp}.json')
    sys.exit(1 if fail else 0)


if __name__ == '__main__':
    main()
