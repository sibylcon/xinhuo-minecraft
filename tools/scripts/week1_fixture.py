#!/usr/bin/env python3
"""O6a 合成样本：造一份「有玩家、有进度、有经济」的假快照，验证 week1_stats.py 的公式。

用法：python3 tools/scripts/week1_fixture.py
产物：tools/reports/stage6/week1/tests/raw/…（与真实快照同结构，绝不混入真实数据）

手算基准（验收时抽查这两项就够）：
  Alice play_time 144000 tick → 2.00 小时；mined 640+128+64 = 832 块。
  Alice 两段会话各 60 分钟 → 日志在线 120 分钟，与原版 2.00 小时吻合。
"""
import json
import pathlib
import re

ROOT = pathlib.Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/stage6/week1/tests'

A, B, C = ('a' * 8 + '-0000-0000-0000-' + '1' * 12,
           'b' * 8 + '-0000-0000-0000-' + '2' * 12,
           'c' * 8 + '-0000-0000-0000-' + '3' * 12)


def stats_json(play_time, mined=None, crafted=None, **custom):
    c = {'minecraft:play_time': play_time, 'minecraft:total_world_time': play_time}
    c.update(custom)
    return {'stats': {'minecraft:custom': c, 'minecraft:mined': mined or {},
                      'minecraft:crafted': crafted or {}}, 'DataVersion': 3953}


def pick_quests(chapter, n):
    """从真实章节文件里取前 n 个任务 id，保证与 pack 的映射对得上。"""
    f = ROOT / ('pack/config/ftbquests/quests/chapters/%s.snbt' % chapter)
    ids = re.findall(r'^\t{3}id: "([0-9A-Fa-f]{16})"', f.read_text(encoding='utf-8'), re.M)
    return ids[:n]


def snbt_progress(uuid, name, done):
    body = '\n'.join('\t\t"%s": 1726000000L' % q for q in done)
    return ('{\n\tversion: 1\n\tuuid: "%s"\n\tname: "%s#%s"\n\tlock: false\n'
            '\trewards_blocked: false\n\ttask_progress: { }\n\tstarted: { }\n'
            '\tcompleted: {\n%s\n\t}\n\trepeatable: { }\n\tcompletion_count: { }\n'
            '\tclaimed_rewards: { }\n\tplayer_data: { }\n}\n') % (
                uuid.replace('-', ''), name, uuid.split('-')[0], body)


def log_lines(events):
    out = []
    for ts, who, kind, extra in events:
        if kind == 'join':
            out.append('[%s] [User Authenticator #1/INFO] [net.minecraft.server.network.ServerLoginPacketListenerImpl/]: UUID of player %s is %s' % (ts, who[0], who[1]))
            out.append('[%s] [Server thread/INFO] [net.minecraft.server.players.PlayerList/]: %s[/203.0.113.9:51234] logged in with entity id 42 at (%s)' % (
                ts, who[0], extra))
            out.append('[%s] [Server thread/INFO] [net.minecraft.server.MinecraftServer/]: %s joined the game' % (ts, who[0]))
        elif kind == 'leave':
            out.append('[%s] [Server thread/INFO] [net.minecraft.server.MinecraftServer/]: %s left the game' % (ts, who[0]))
        else:
            out.append('[%s] [Server thread/INFO] [net.minecraft.server.MinecraftServer/]: %s has made the advancement [%s]' % (ts, who[0], extra))
    return '\n'.join(out) + '\n'


def main():
    raw = OUT / 'raw'
    for sub in ('world/stats', 'world/playerdata', 'world/ftbquests', 'world/advancements',
                'world/data', 'logs'):
        (raw / sub).mkdir(parents=True, exist_ok=True)

    (raw / 'usercache.json').write_text(json.dumps([
        {'name': 'Alice', 'uuid': A}, {'name': 'Bob', 'uuid': B}, {'name': 'Carol', 'uuid': C}],
        ensure_ascii=False), encoding='utf-8')

    (raw / ('world/stats/%s.json' % A)).write_text(json.dumps(stats_json(
        144000,
        mined={'minecraft:stone': 640, 'minecraft:oak_log': 128, 'minecraft:iron_ore': 64},
        crafted={'minecraft:stick': 96, 'minecraft:oak_planks': 48},
        **{'minecraft:walk_one_cm': 1200000, 'minecraft:fly_one_cm': 50000,
           'minecraft:jump': 300, 'minecraft:deaths': 2, 'minecraft:mob_kills': 15,
           'minecraft:damage_taken': 480, 'minecraft:leave_game': 2})), encoding='utf-8')
    (raw / ('world/stats/%s.json' % B)).write_text(json.dumps(stats_json(
        86400, mined={'minecraft:wheat': 200},
        **{'minecraft:walk_one_cm': 300000, 'minecraft:leave_game': 1})), encoding='utf-8')
    (raw / ('world/stats/%s.json' % C)).write_text(json.dumps(stats_json(3600)), encoding='utf-8')

    # 账本：槽 0 是旧一代（应被丢弃），槽 1 是新一代
    older = {'version': 1, 'players': {A: {'day': '2026-10-31', 'earned': 999, 'orders': 4,
                                           'used': {}, 'trained': {}}}, 'pending': {}}
    newer = {'version': 1, 'players': {
        A: {'day': '2026-11-01', 'earned': 95, 'orders': 3,
            'used': {'wheat': 2, 'log': 1}, 'trained': {'farming': True}},
        B: {'day': '2026-11-01', 'earned': 40, 'orders': 1, 'used': {'wheat': 1}, 'trained': {}},
    }, 'pending': {}}
    (raw / 'world/data/liandong_economy.0.json').write_text(json.dumps(
        {'generation': 11, 'payload': json.dumps(older, ensure_ascii=False), 'checksum': 'old'}), encoding='utf-8')
    (raw / 'world/data/liandong_economy.1.json').write_text(json.dumps(
        {'generation': 12, 'payload': json.dumps(newer, ensure_ascii=False), 'checksum': 'new'}), encoding='utf-8')

    pioneer = pick_quests('pioneer', 2)
    farmstead = pick_quests('farmstead', 1)
    (raw / ('world/ftbquests/%s.snbt' % A)).write_text(snbt_progress(A, 'Alice', pioneer + farmstead), encoding='utf-8')
    (raw / ('world/ftbquests/%s.snbt' % B)).write_text(snbt_progress(B, 'Bob', pioneer[:1]), encoding='utf-8')

    day1 = [
        ('26Oct2026 10:00:00.000', ('Alice', A), 'join', '-100.0, 70.0, 200.0'),
        ('26Oct2026 10:20:00.000', ('Alice', A), 'adv', 'Getting Wood'),
        ('26Oct2026 11:00:00.000', ('Alice', A), 'leave', ''),
        ('26Oct2026 19:00:00.000', ('Bob', B), 'join', '50.0, 64.0, -300.0'),
        ('26Oct2026 20:00:00.000', ('Bob', B), 'leave', ''),
    ]
    day2 = [
        ('27Oct2026 20:00:00.000', ('Alice', A), 'join', '-90.0, 72.0, 210.0'),
        ('27Oct2026 21:00:00.000', ('Alice', A), 'leave', ''),
    ]
    (raw / 'logs/2026-10-26-3.log').write_text(log_lines(day1), encoding='utf-8')
    (raw / 'logs/2026-10-27-2.log').write_text(log_lines(day2), encoding='utf-8')
    # 重启打断的会话：Carol 上线后服务器重启，没有 left
    (raw / 'logs/2026-10-27-3.log').write_text(log_lines([
        ('27Oct2026 22:00:00.000', ('Carol', C), 'join', '0.0, 65.0, 0.0')]), encoding='utf-8')

    (OUT / 'README.md').write_text(
        '# O6a 合成样本\n\n'
        '由 `tools/scripts/week1_fixture.py` 生成，**不是真实玩家数据**。\n\n'
        '- Alice：原版 2.00 小时、挖 832 块、两段各 60 分钟会话、完成 3 个任务、当日 95 铜/3 单。\n'
        '- Bob：1.20 小时、一段 60 分钟、1 个任务、40 铜。\n'
        '- Carol：6 分钟，且会话被重启打断（应记「未记录退出」、不计时长）。\n'
        '- 账本槽 0 是旧一代（earned 999），槽 1 才是当前（95）；用来验证取新代。\n\n'
        '跑：`python3 tools/scripts/week1_stats.py tools/reports/stage6/week1/tests`\n', encoding='utf-8')
    print('✓ 合成样本：%s' % OUT)


if __name__ == '__main__':
    main()
