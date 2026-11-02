#!/usr/bin/env python3
"""K2 发布一次性冒烟：复用原生夹具，不重跑 K3/K4 全套场景。"""
import datetime
import json
from pathlib import Path
import re
import shutil
import tempfile
import time

import scenario
import seed_trial

ROOT = Path(__file__).resolve().parents[2]
SERVER = ROOT / 'test-server'
OUT = ROOT / 'tools/reports/k2'
PROBE = r'''
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-release-smoke').requires(s => s.hasPermission(2)).executes(ctx => {
  var server = ctx.source.server, checks = {}, notes = {}, error = '';
  try {
    var p = LDTest.online(server), inv = p.getInventory(), stacks = [];
    for (var i = 0; i < inv.getContainerSize(); i++) {
      var s = inv.getItem(i);
      if (!s.isEmpty()) stacks.push({id: String(s.id), name: String(s.getHoverName().getString()), count: s.getCount()});
    }
    notes['首登物品'] = stacks;
    checks['首登火盆和白床'] = stacks.some(s => s.id === 'supplementaries:fire_pit') && stacks.some(s => s.id === 'minecraft:white_bed');
    checks['首登第9格联动菜单'] = LDGui.isMenu(inv.getItem(8));
    checks['无信无旧时钟'] = !stacks.some(s => /祁远|信|账房时钟/.test(s.name));
    checks['首登标记已写'] = p.getPersistentData().getBoolean('liandong_station_intro');
    var snapshot = function() { var a = []; for (var j = 0; j < inv.getContainerSize(); j++) a.push(String(inv.getItem(j))); return a.join('|'); };
    var before = snapshot();
    LDStationIntro.deliver(p, server);
    checks['已有标记不重发开场物品'] = before === snapshot();
    checks['技能反馈已加载'] = typeof LDSkillFeedback.check === 'function' && typeof LDSkills.apply === 'function';
    server.runCommandSilent('guild-audit');
    var audit = JsonIO.read('kubejs/exported/liandong-economy-audit.json');
    checks['经济审计零失败'] = audit.failed.length === 0;
    notes['经济审计'] = {total: Object.keys(audit.checks).length, failed: audit.failed};
  } catch (err) { error = String(err); }
  finally { notes['夹具清理'] = LDTest.cleanup(server); }
  JsonIO.write('kubejs/exported/k2-smoke.json', {checks: checks, notes: notes, error: error});
  return 1;
})));
'''


def main():
    if scenario.busy():
        raise SystemExit('已有测试服运行，不占用')
    OUT.mkdir(parents=True, exist_ok=True)
    original = scenario.PROPS.read_bytes()
    source = SERVER / 't1-new-20261027'
    world = SERVER / scenario.TMP_WORLD
    if world.exists():
        raise SystemExit('临时世界已存在，先核实占用')
    paths = ['kubejs/' + s for s in scenario.SYNC_DIRS] + ['config', 'defaultconfigs']
    console = None
    report = {'时间': datetime.datetime.now().isoformat(), '未测': ['图形客户端、标题画面、听感、真实网络握手', '石碑列表与模组命令效果', '真人、长期体验、好玩']}
    with tempfile.TemporaryDirectory(prefix='ld-k2-smoke-') as tmp:
        for sub in paths:
            if (SERVER / sub).exists():
                shutil.copytree(SERVER / sub, Path(tmp) / sub)
        try:
            for sub in paths:
                shutil.rmtree(SERVER / sub, ignore_errors=True)
                if (ROOT / 'pack' / sub).exists():
                    shutil.copytree(ROOT / 'pack' / sub, SERVER / sub)
            shutil.copytree(source, world, ignore=shutil.ignore_patterns('session.lock'))
            scenario.PROPS.write_text(scenario.patch_props(original.decode()))
            shutil.copy2(ROOT / 'tools/scenarios/_lib.js', scenario.SCRIPTS / '98_scenario_lib.js')
            (scenario.SCRIPTS / '99_release_smoke.js').write_text(PROBE)
            result = SERVER / 'kubejs/exported/k2-smoke.json'
            result.unlink(missing_ok=True)
            seed_trial.OUT = OUT
            started = time.monotonic()
            console = seed_trial.Console('101', log_prefix='smoke')
            console.until(r'Done \(', timeout=900)
            report['启动秒'] = round(time.monotonic() - started, 1)
            console.command('ld-release-smoke')
            report['冒烟'] = json.loads(result.read_text())
            time.sleep(20)
            report['TPS原文'] = console.command('neoforge tps')
        finally:
            if console:
                console.stop()
            scenario.PROPS.write_bytes(original)
            for sub in paths:
                shutil.rmtree(SERVER / sub, ignore_errors=True)
                if (Path(tmp) / sub).exists():
                    shutil.copytree(Path(tmp) / sub, SERVER / sub)
            shutil.rmtree(world, ignore_errors=True)
    log = (OUT / 'smoke-101.log').read_text(errors='replace')
    clean = re.sub(r'\x1b\[[0-9;]*[A-Za-z]|\[K', '', log)
    lines = clean.splitlines()
    report['ERROR行'] = [s for s in lines if '/ERROR]' in s]
    report['新人播报'] = [s for s in lines if '第一次来到这片地' in s]
    report['旧提示'] = [s for s in lines if any(t in s for t in ['农事拿不准', '账房时钟放进背包', '账房：右键时钟', '按 M 开地图', '按 T 说话'])]
    report['脚本错误行'] = [s for s in lines if 'server_scripts/' in s and any(t in s for t in ['/ERROR]', 'Error', 'Exception'])]
    report['环境已还原'] = scenario.PROPS.read_bytes() == original and not world.exists() and not scenario.busy()
    (OUT / 'smoke.json').write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    r = report['冒烟']
    passed = not r['error'] and all(v is True for v in r['checks'].values()) and len(report['新人播报']) == 1 and not report['旧提示'] and not report['脚本错误行'] and report['环境已还原']
    print(json.dumps({'通过': passed, '检查': r['checks'], '异常': r['error'], 'ERROR数': len(report['ERROR行']), '新人播报数': len(report['新人播报']), '证据': str(OUT / 'smoke.json')}, ensure_ascii=False))
    raise SystemExit(0 if passed else 1)


if __name__ == '__main__':
    main()
