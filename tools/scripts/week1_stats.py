#!/usr/bin/env python3
"""O6a 首周数据统计：读 week1_pull.sh 拉回的镜像，出 stats.json + stats.md。

用法：python3 tools/scripts/week1_stats.py [快照目录] [--pack pack] [--rules tools/scripts/quest_rules.json]
      不给快照目录时取 tools/reports/stage6/week1/ 下最新的一批（忽略 tests/）。

统计口径（每项都写进 stats.md，避免 O6 时口径不清）：
  在线   —— 日志「joined/left the game」配对；服务器重启打断的会话标「未记录退出」，不计时长。
  玩法   —— world/stats/*.json 的原版统计（累积量，永不回退）。
  进度   —— world/ftbquests/<uuid>.snbt 的 completed（任务书）；分章比率用 pack 的章节 id 映射。
  经济   —— world/data/liandong_economy.<槽>.json 的 payload（当日累计，北京时间零点后首笔交易清零）。
  菜单/交易 —— 日志 [ldtel]；旧 [菜单] 仅统计匿名点击，铜数按玩家收入为正、支出为负。
  死亡   —— 日志 [ldtel] death 行（F31）；按死因、维度、玩家各出一张表。
  停在哪 —— 日志「logged in … at (x,y,z)」+ playerdata/*.dat 的 Pos/Dimension（离线 NBT 解析）。

样本不足（总在线 < 1 小时或玩家 < 2 人）时照常输出，只在结论里标「样本不足」，不报错。
"""
import argparse
import gzip
import json
import pathlib
import re
import struct
import sys
from collections import defaultdict
from datetime import datetime

ROOT = pathlib.Path(__file__).resolve().parents[2]
WEEK1 = ROOT / 'tools/reports/stage6/week1'
MONTHS = {m: i + 1 for i, m in enumerate(
    'Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec'.split())}
EV_JOIN = re.compile(r'^\[(?P<ts>[^\]]+)\] \[Server thread/INFO\] \[net\.minecraft\.server\.MinecraftServer/\]: (?P<name>\S+) joined the game$')
EV_LEAVE = re.compile(r'^\[(?P<ts>[^\]]+)\] \[Server thread/INFO\] \[net\.minecraft\.server\.MinecraftServer/\]: (?P<name>\S+) left the game$')
EV_POS = re.compile(r'(?P<name>[A-Za-z0-9_]{1,16})\[/(?P<ip>[\d.]+):\d+\] logged in with entity id \d+ at \((?P<x>-?[\d.]+), (?P<y>-?[\d.]+), (?P<z>-?[\d.]+)\)')
EV_ADV = re.compile(r'^\[[^\]]+\] \[Server thread/INFO\] \[net\.minecraft\.server\.MinecraftServer/\]: (?P<name>\S+) has made the advancement \[(?P<adv>.+)\]$')


def in_range(ts, since, until):
    return (since is None or ts >= since) and (until is None or ts <= until)


def parse_ts(s):
    """[26Oct2026 05:00:49.110] → datetime；中文/英文月份都吃。"""
    m = re.match(r'(\d{1,2})([A-Za-z]{3})(\d{4}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?', s.strip())
    if not m:
        # 本机/中文语言环境的 log4j：11Nov → 1111月；ddMM月yyyy
        m = re.match(r'(\d{1,2})(\d{1,2})月(\d{4}) (\d{2}):(\d{2}):(\d{2})(?:\.(\d+))?', s.strip())
        if not m:
            return None
        d, mon, y, hh, mm, ss, ms = m.groups()
        return datetime(int(y), int(mon), int(d), int(hh), int(mm), int(ss), int((ms or '0').ljust(6, '0')[:6]))
    d, mon, y, hh, mm, ss, ms = m.groups()
    month = MONTHS.get(mon.capitalize())
    if not month:
        return None
    return datetime(int(y), month, int(d), int(hh), int(mm), int(ss), int((ms or '0').ljust(6, '0')[:6]))


# ---------- 极简 NBT 读取（只读 playerdata，解 Pos/Dimension/foodLevel/XpLevel） ----------
def _payload(buf, i, t):
    if t == 1:
        return struct.unpack_from('>b', buf, i)[0], i + 1
    if t == 2:
        return struct.unpack_from('>h', buf, i)[0], i + 2
    if t == 3:
        return struct.unpack_from('>i', buf, i)[0], i + 4
    if t == 4:
        return struct.unpack_from('>q', buf, i)[0], i + 8
    if t == 5:
        return struct.unpack_from('>f', buf, i)[0], i + 4
    if t == 6:
        return struct.unpack_from('>d', buf, i)[0], i + 8
    if t == 7:  # byte array
        n = struct.unpack_from('>i', buf, i)[0]
        return list(buf[i + 4:i + 4 + n]), i + 4 + n
    if t == 8:  # string
        n = struct.unpack_from('>H', buf, i)[0]
        return buf[i + 2:i + 2 + n].decode('utf-8', 'replace'), i + 2 + n
    if t == 9:  # list
        et = buf[i]
        n = struct.unpack_from('>i', buf, i + 1)[0]
        i += 5
        out = []
        for _ in range(n):
            v, i = _payload(buf, i, et)
            out.append(v)
        return out, i
    if t == 10:  # compound
        out = {}
        while True:
            tt = buf[i]
            if tt == 0:
                return out, i + 1
            name, i = _name(buf, i + 1)
            v, i = _payload(buf, i, tt)
            out[name] = v
    if t == 11:  # int array
        n = struct.unpack_from('>i', buf, i)[0]
        return list(struct.unpack_from('>%di' % n, buf, i + 4)), i + 4 + 4 * n
    if t == 12:  # long array
        n = struct.unpack_from('>i', buf, i)[0]
        return list(struct.unpack_from('>%dq' % n, buf, i + 4)), i + 4 + 8 * n
    raise ValueError('未知 NBT 标签 %d' % t)


def _name(buf, i):
    n = struct.unpack_from('>H', buf, i)[0]
    return buf[i + 2:i + 2 + n].decode('utf-8', 'replace'), i + 2 + n


def read_nbt(path):
    with gzip.open(path, 'rb') as f:
        buf = f.read()
    t = buf[0]
    name, i = _name(buf, 1)
    return _payload(buf, i, t)[0]


def dig(obj, key, depth=6):
    """在 NBT 树里按名找第一个值（playerdata 根层结构随版本变，别写死路径）。"""
    if depth <= 0:
        return None
    if isinstance(obj, dict):
        if key in obj:
            return obj[key]
        for v in obj.values():
            r = dig(v, key, depth - 1)
            if r is not None:
                return r
    return None


# ---------- 数据源 ----------
def load_names(root):
    names = {}
    p = root / 'usercache.json'
    if p.exists():
        for e in json.loads(p.read_text(encoding='utf-8')):
            names[e.get('uuid', '')] = e.get('name', '')
    return names


def load_ledger(root):
    """两槽代际日志：取 generation 最大的一槽；payload 是 JSON 字符串。"""
    best = None
    for slot in (0, 1):
        p = root / ('world/data/liandong_economy.%d.json' % slot)
        if not p.exists():
            continue
        try:
            v = json.loads(p.read_text(encoding='utf-8'))
            if best is None or int(v.get('generation', 0)) > int(best.get('generation', 0)):
                best = v
        except Exception as e:  # 损坏槽跳过，不影响另一槽
            print('  ! 账本槽 %d 读不了：%s' % (slot, e), file=sys.stderr)
    if not best:
        return {'generation': 0, 'players': {}, 'pending': {}}
    try:
        return {'generation': best.get('generation', 0), **json.loads(best['payload'])}
    except Exception as e:
        print('  ! 账本 payload 解析失败：%s' % e, file=sys.stderr)
        return {'generation': best.get('generation', 0), 'players': {}, 'pending': {}}


def load_stats(root):
    out = {}
    for p in sorted((root / 'world/stats').glob('*.json')):
        try:
            out[p.stem] = json.loads(p.read_text(encoding='utf-8')).get('stats', {})
        except Exception as e:
            print('  ! %s 解析失败：%s' % (p.name, e), file=sys.stderr)
    return out


def load_chapters(pack):
    """章节文件 → {order, filename, title, quest ids}；quest id 在 3 个 tab 缩进处。"""
    chdir = pack / 'config/ftbquests/quests/chapters'
    out = []
    if not chdir.is_dir():
        return out
    for f in sorted(chdir.glob('*.snbt')):
        txt = f.read_text(encoding='utf-8', errors='replace')
        qids = set(re.findall(r'^\t{3}id: "([0-9A-Fa-f]{16})"', txt, re.M))
        out.append({'filename': f.stem, 'quests': qids, 'path': f})
    return out


def load_quest_progress(root):
    """玩家任务书进度：completed / completion_count 里的任务 id。"""
    out = {}
    for p in sorted((root / 'world/ftbquests').glob('*.snbt')):
        txt = p.read_text(encoding='utf-8', errors='replace')
        done = set()
        for field in ('completed', 'claimed_rewards'):
            m = re.search(r'^\t%s: \{(.*?)^\t\}' % field, txt, re.M | re.S)
            if m:
                done |= set(re.findall(r'"([0-9A-Fa-f]{16})"', m.group(1)))
        out[p.stem] = done
    return out


def load_sessions(root, since=None, until=None):
    """日志 → 每个玩家的事件时间线与登录坐标（gz 与 latest.log 有重叠，按原始行去重）。"""
    events = defaultdict(list)
    pos = defaultdict(dict)
    advs = defaultdict(set)
    seen = set()
    files = sorted((root / 'logs').glob('*.log')) + sorted((root / 'logs').glob('*.log.gz'))
    for f in files:
        try:
            with (gzip.open(f, 'rt', encoding='utf-8', errors='replace') if f.suffix == '.gz'
                  else open(f, encoding='utf-8', errors='replace')) as fh:
                for line in fh:
                    line = line.rstrip('\n')
                    key = line
                    if key in seen:
                        continue
                    m = EV_JOIN.match(line) or EV_LEAVE.match(line)
                    if m:
                        seen.add(key)
                        ts = parse_ts(m.group('ts'))
                        if ts and in_range(ts, since, until):
                            kind = 'join' if 'joined' in line else 'leave'
                            events[m.group('name')].append((ts, kind))
                        continue
                    m = EV_POS.search(line)
                    if m:
                        ts = parse_ts(line.split(']')[0][1:])
                        if ts and in_range(ts, since, until):
                            pos[m.group('name')][ts] = (float(m.group('x')), float(m.group('y')), float(m.group('z')))
                        continue
                    m = EV_ADV.match(line)
                    if m:
                        advs[m.group('name')].add(m.group('adv'))
        except Exception as e:
            print('  ! 日志 %s 读不了：%s' % (f.name, e), file=sys.stderr)
    return events, pos, advs, [f.name for f in files]


def load_ldtel(root, since=None, until=None):
    """菜单/交易日志；压缩归档与当前日志按原始行去重，旧点击无法归属玩家。"""
    current = re.compile(r'\[KubeJS Server/\]: \[ldtel\] (?P<kind>\w+) (?P<name>\S+) (?P<rest>.*)$')
    legacy = re.compile(r'\[KubeJS Server/\]: \[菜单\] (?P<rest>.*)$')
    events, seen = [], set()
    files = sorted((root / 'logs').glob('*.log')) + sorted((root / 'logs').glob('*.log.gz'))
    for f in files:
        try:
            with (gzip.open(f, 'rt', encoding='utf-8', errors='replace') if f.suffix == '.gz'
                  else open(f, encoding='utf-8', errors='replace')) as fh:
                for line in fh:
                    line = line.rstrip('\n')
                    if line in seen:
                        continue
                    m = current.search(line)
                    old = False
                    if not m:
                        m = legacy.search(line)
                        old = True
                        if not m or m.group('rest').startswith('操作失败'):
                            continue
                    seen.add(line)
                    ts = parse_ts(line.split(']')[0][1:])
                    if ts and in_range(ts, since, until):
                        events.append({'ts': ts, 'kind': 'click' if old else m.group('kind'),
                                       'name': '?' if old else m.group('name'),
                                       'rest': m.group('rest'), 'legacy': old})
        except Exception as e:
            print('  ! 遥测日志 %s 读不了：%s' % (f.name, e), file=sys.stderr)
    return sorted(events, key=lambda e: e['ts'])


def menu_pages(pack):
    """从菜单实际注册表取页名，避免统计脚本维护第二份菜单。"""
    s = (pack / 'kubejs/server_scripts/22_guild_ui.js').read_text(encoding='utf-8')
    m = re.search(r'var PAGES = \{(.*?)\};', s, re.S)
    if not m:
        raise ValueError('找不到菜单 PAGES 注册表')
    return re.findall(r'(\w+):', m.group(1))


def build_sessions(evs):
    """配对登录/退出；重启打断的会话记「未记录退出」且不计时长。"""
    out = []
    open_at = None
    for ts, kind in sorted(evs):
        if kind == 'join':
            if open_at is not None:
                out.append({'join': open_at, 'leave': None, 'min': None})
            open_at = ts
        elif open_at is not None:
            out.append({'join': open_at, 'leave': ts,
                        'min': round((ts - open_at).total_seconds() / 60, 1)})
            open_at = None
    if open_at is not None:
        out.append({'join': open_at, 'leave': None, 'min': None})
    return out


def pdata_last_pos(root, uuid):
    for name in (uuid + '.dat', uuid + '.dat_old'):
        p = root / 'world/playerdata' / name
        if not p.exists():
            continue
        try:
            nbt = read_nbt(p)
            p_pos, dim = dig(nbt, 'Pos'), dig(nbt, 'Dimension')
            extra = {k: dig(nbt, k) for k in ('foodLevel', 'XpLevel', 'Health', 'playerGameType')}
            return {'pos': p_pos, 'dim': dim, **extra}
        except Exception as e:
            print('  ! playerdata %s 解析失败：%s' % (name, e), file=sys.stderr)
    return {}


def fmt_pos(p):
    if not p:
        return '—'
    try:
        return '(%.0f, %.0f, %.0f)' % (p[0], p[1], p[2])
    except Exception:
        return '—'


def untouched_report(players, chapters, econ):
    """哪些系统从没被碰过：章节 0 完成、订单 0 成交、技能系 0 实践点。"""
    done_ch = {}
    for pl in players.values():
        for ch, n in pl['quests']['chapters'].items():
            done_ch[ch] = done_ch.get(ch, 0) + n
    used = {}
    trained = {}
    for pl in players.values():
        for k, v in (pl['ledger'].get('used') or {}).items():
            used[k] = used.get(k, 0) + v
        for k in (pl['ledger'].get('trained') or {}):
            trained[k] = trained.get(k, 0) + 1
    return {
        'chapters_never_completed': [c['filename'] for c in chapters if not done_ch.get(c['filename'])],
        'orders_never_sold': [k for k in (econ.get('orders') or {}) if not used.get(k)],
        'skill_categories_never_trained': [k for k in (econ.get('skill_names') or {}) if not trained.get(k)],
        'note': '商店购买（/guild buy）在服务端没有任何记录，只有玩家聊天栏回显；要统计须在 kubejs 20_economy.js 的 buy 分支加 console.info（改 pack，属 D8 范围）。',
    }


def summarize(snapshot, pack, rules, since=None, until=None):
    root = snapshot / 'raw'
    names = load_names(root)
    ledger = load_ledger(root)
    stats = load_stats(root)
    quests = load_quest_progress(root)
    chapters = load_chapters(pack)
    events, pos, advs, logfiles = load_sessions(root, since, until)
    telemetry = load_ldtel(root, since, until)
    menu, clicks, trades, traders = {}, {}, {}, {}
    opened = set()
    for e in telemetry:
        kind, name, rest = e['kind'], e['name'], e['rest']
        if kind == 'menu':
            row = menu.setdefault(rest, {'opens': 0, 'names': set()})
            row['opens'] += 1
            if name != '?':
                row['names'].add(name)
                opened.add(name)
        elif kind == 'click':
            row = clicks.setdefault(rest, {'count': 0, 'names': set()})
            row['count'] += 1
            row['names'].add(name)
        elif kind == 'trade':
            m = re.fullmatch(r'(sell|buy|sysbuy|syssell) (\S+) (-?\d+)', rest)
            if not m:
                continue
            trade_kind, key, copper = m.groups()
            copper = int(copper)
            row = trades.setdefault((trade_kind, key), {'count': 0, 'copper': 0})
            row['count'] += 1
            row['copper'] += copper
            row = traders.setdefault(name, {'count': 0, 'copper': 0, 'orders': 0})
            row['count'] += 1
            row['copper'] += copper
            row['orders'] += int(trade_kind == 'sell')
    death_rows = []
    for e in telemetry:
        if e['kind'] != 'death':
            continue
        kv = dict(re.findall(r'([a-z]+)=(\S+)', e['rest']))
        death_rows.append({'ts': e['ts'], 'name': e['name'], 'dim': kv.get('dim', '?'),
                           'cause': kv.get('cause', '?'), 'killer': kv.get('killer', '-'),
                           'x': kv.get('x', '?'), 'y': kv.get('y', '?'), 'z': kv.get('z', '?'),
                           'chain': kv.get('chain', '?'), 'body': kv.get('body', '-')})

    def death_table(keyfunc):
        agg = defaultdict(lambda: {'count': 0, 'names': set()})
        for d in death_rows:
            row = agg[keyfunc(d)]
            row['count'] += 1
            row['names'].add(d['name'])
        return [{'key': k, 'count': v['count'], 'names': sorted(v['names'])} for k, v in
                sorted(agg.items(), key=lambda kv: (-kv[1]['count'], kv[0]))]

    last_by_player = {}
    for d in death_rows:
        last_by_player[d['name']] = d
    death_by_player = []
    for row in death_table(lambda d: d['name']):
        last = last_by_player[row['key']]
        death_by_player.append({**row, 'last_cause': last['cause'], 'last_dim': last['dim'],
                                'last_pos': '{},{},{}'.format(last['x'], last['y'], last['z']),
                                'last_ts': last['ts'].isoformat(timespec='minutes')})

    ldtel = {
        'has_new_format': any(not e['legacy'] for e in telemetry),
        'menu': {page: {'opens': row['opens'], 'players': len(row['names']),
                        'names': sorted(row['names'])} for page, row in sorted(menu.items())},
        'never_opened': [page for page in menu_pages(pack) if page not in menu],
        'click_top': [{'label': label, 'count': row['count'], 'names': sorted(row['names'])}
                      for label, row in sorted(clicks.items(), key=lambda kv: (-kv[1]['count'], kv[0]))[:30]],
        'trade': {'by_item': [dict(kind=kind, key=key, **row) for (kind, key), row in sorted(trades.items())],
                  'by_player': [dict(name=name, **row) for name, row in sorted(traders.items())]},
        'players_opened_menu': len(opened),
        'death': {'count': len(death_rows), 'by_cause': death_table(lambda d: d['cause']),
                  'by_dimension': death_table(lambda d: d['dim']), 'by_player': death_by_player},
    }
    econ = {}
    ecfg = pack / 'kubejs/config/liandong_economy.json'
    if ecfg.exists():
        econ = json.loads(ecfg.read_text(encoding='utf-8'))

    # 任务 id → 章节
    q2ch = {}
    for ch in chapters:
        for q in ch['quests']:
            q2ch[q] = ch['filename']

    players = {}
    for uuid in sorted(set(list(stats) + list(ledger['players']) + list(names) + list(quests))):
        players[uuid] = {
            'uuid': uuid,
            'name': names.get(uuid, ''),
            'stats': {},
            'sessions': [],
            'quests': {'completed': 0, 'chapters': {}},
            'ledger': {},
            'advancements': 0,
            'last': {},
        }

    for uuid, st in stats.items():
        c = st.get('minecraft:custom', {})
        pl = players[uuid]
        pl['stats'] = {
            'play_time_ticks': c.get('minecraft:play_time', 0),
            'play_hours': round(c.get('minecraft:play_time', 0) / 72000, 2),
            'walk_km': round(c.get('minecraft:walk_one_cm', 0) / 100000, 2),
            'fly_km': round(c.get('minecraft:fly_one_cm', 0) / 100000, 2),
            'jumps': c.get('minecraft:jump', 0),
            'deaths': c.get('minecraft:deaths', 0),
            'mob_kills': c.get('minecraft:mob_kills', 0),
            'damage_taken': c.get('minecraft:damage_taken', 0),
            'leave_game': c.get('minecraft:leave_game', 0),
            'mined_blocks': sum(st.get('minecraft:mined', {}).values()),
            'crafted_items': sum(st.get('minecraft:crafted', {}).values()),
            'top_mined': sorted(st.get('minecraft:mined', {}).items(), key=lambda kv: -kv[1])[:5],
        }

    for uuid, lp in ledger['players'].items():
        if uuid in players:
            players[uuid]['ledger'] = {
                'day': lp.get('day', ''),
                'earned': lp.get('earned', 0),
                'orders': lp.get('orders', 0),
                'used': lp.get('used', {}),
                'trained': lp.get('trained', {}),
            }

    for uuid, done in quests.items():
        if uuid not in players:
            continue
        per = defaultdict(int)
        for q in done:
            per[q2ch.get(q, '未知章节')] += 1
        players[uuid]['quests'] = {
            'completed': len(done),
            'chapters': {k: v for k, v in sorted(per.items())},
        }

    # 会话按玩家名归并（日志只有名字，没有 uuid）
    by_name = {pl['name']: uuid for uuid, pl in players.items() if pl['name']}
    for name, evs in events.items():
        uuid = by_name.get(name)
        if uuid is None:
            players.setdefault('name:' + name, {'uuid': '', 'name': name, 'stats': {}, 'sessions': [],
                                                'quests': {'completed': 0, 'chapters': {}},
                                                'ledger': {}, 'advancements': 0, 'last': {}})
            uuid = 'name:' + name
        players[uuid]['sessions'] = build_sessions(evs)
        players[uuid]['advancements'] = len(advs.get(name, ()))

    for uuid, pl in list(players.items()):
        uuid = pl['uuid'] or uuid
        if not uuid or uuid.startswith('name:'):
            continue
        last_nbt = pdata_last_pos(root, uuid)
        pl['last'] = {
            'nbt_pos': last_nbt.get('pos'),
            'dimension': last_nbt.get('dim'),
            'food': last_nbt.get('foodLevel'),
            'xp_level': last_nbt.get('XpLevel'),
            'game_type': {0: '生存', 1: '创造', 2: '冒险', 3: '旁观'}.get(last_nbt.get('playerGameType'), '—'),
            'health': round(last_nbt.get('Health') or 0, 1),
            'login_positions': {k.isoformat(): fmt_pos(v) for k, v in sorted(pos.get(pl['name'], {}).items())},
        }

    # 章节总表
    ch_rows = []
    for ch in chapters:
        total = len(ch['quests'])
        done = sum(1 for u, pl in players.items()
                   if pl['quests']['chapters'].get(ch['filename'], 0))
        ch_rows.append({'filename': ch['filename'], 'quests': total, 'done_by_anyone': done,
                        'rule': next((r for r in rules.get('chapters', []) if r.get('filename') == ch['filename']), {})})

    total_min = sum(s['min'] or 0 for pl in players.values() for s in pl['sessions'])
    total_hours = round(total_min / 60, 2)
    staged_hours = round(sum((pl['stats'].get('play_hours') or 0) for pl in players.values()), 2)
    # 日志跨世界重置时，日志口径会远大于原版统计（原版统计随世界重置归零）
    window_warning = ('日志在线 %.1f 小时远大于原版统计 %.1f 小时：日志里含世界重置前的记录，'
                      '用 --since \'世界重置时刻\' 重跑' % (total_hours, staged_hours)
                      if total_hours > max(2 * staged_hours, staged_hours + 0.5) else None)
    real_players = [p for k, p in players.items() if not k.startswith('name:')]
    insufficient = total_hours < 1.0 or len(real_players) < 2

    return {
        'snapshot': snapshot.name,
        'generated': datetime.now().strftime('%Y-%m-%d %H:%M:%S'),
        'log_files': len(logfiles),
        'window': {'since': since.isoformat() if since else None, 'until': until.isoformat() if until else None},
        'ledger_generation': ledger.get('generation'),
        'players': players,
        'ldtel': ldtel,
        'chapters': ch_rows,
        'untouched': untouched_report(players, chapters, econ),
        'econ': {k: econ.get(k) for k in ('daily_copper', 'daily_orders')},
        'budget': {'book_copper_max': rules.get('budget', {}).get('book_copper_max'),
                   'quest_copper_max': rules.get('budget', {}).get('quest_copper_max')},
        'totals': {'players': len(real_players), 'sessions': sum(len(p['sessions']) for p in players.values()),
                   'online_hours': total_hours, 'stats_hours': staged_hours,
                   'insufficient_sample': insufficient, 'window_warning': window_warning},
    }


def render_md(res):
    t = res['totals']
    L = []
    A = L.append
    A('# O6a 首周数据统计 · %s' % res['snapshot'])
    A('')
    A('生成：%s ｜ 日志 %d 份 ｜ 账本 generation %s' % (res['generated'], res['log_files'], res['ledger_generation']))
    w = res.get('window') or {}
    if w.get('since') or w.get('until'):
        A('时间窗：%s → %s' % ((w.get('since') or '全部').replace('T', ' ')[:16],
                              (w.get('until') or '现在').replace('T', ' ')[:16]))
    A('')
    A('## 概览')
    A('')
    A('| 项 | 值 |')
    A('|---|---|')
    A('| 玩家数 | %d |' % t['players'])
    A('| 会话数 | %d |' % t['sessions'])
    A('| 日志口径在线时长 | %s 小时 |' % t['online_hours'])
    A('| 样本 | %s |' % ('**样本不足**（<1 小时或 <2 人，O6 时需再拉）' if t['insufficient_sample'] else '可用'))
    if t.get('window_warning'):
        A('| ⚠ 时间窗 | %s |' % t['window_warning'])
    A('')
    A('## 逐玩家')
    A('')
    for key, p in sorted(res['players'].items(), key=lambda kv: -(kv[1]['stats'].get('play_hours') or 0)):
        s = p['stats']
        sess = p['sessions']
        days = sorted({x['join'].date().isoformat() for x in sess})
        A('### %s `%s`' % (p['name'] or '未知', p['uuid'] or key))
        A('')
        A('| 项 | 值 | 项 | 值 |')
        A('|---|---|---|---|')
        A('| 原版在线 | %s 小时 | 日志在线 | %s 分钟 / %d 次会话 |' % (
            s.get('play_hours', 0), round(sum(x['min'] or 0 for x in sess), 1), len(sess)))
        A('| 登录天数 | %d 天 | 首次/末次 | %s / %s |' % (
            len(days), days[0] if days else '—', days[-1] if days else '—'))
        A('| 步行/飞行 | %s km / %s km | 跳跃 | %s |' % (s.get('walk_km', 0), s.get('fly_km', 0), s.get('jumps', 0)))
        A('| 挖掘方块 | %s | 合成物品 | %s |' % (s.get('mined_blocks', 0), s.get('crafted_items', 0)))
        A('| 击杀/死亡 | %s / %s | 受伤 | %s |' % (s.get('mob_kills', 0), s.get('deaths', 0), s.get('damage_taken', 0)))
        A('| 任务书完成 | %d 个 | 进度条 | %s |' % (
            p['quests']['completed'], p['quests']['chapters'] or '无'))
        lg = p['ledger']
        A('| 当日铜币 | 收 %s / 单 %s | 订单用掉 | %s |' % (
            lg.get('earned', '—'), lg.get('orders', '—'), lg.get('used') or '无'))
        A('| 实践点已领 | %s | 成就 | %s |' % (lg.get('trained') or '无', p['advancements']))
        last = p['last']
        A('| 最后位置 | %s | 维度 | %s |' % (fmt_pos(last.get('nbt_pos')), last.get('dimension') or '—'))
        A('| 饥饿/等级 | %s / %s | 模式/血量 | %s / %s |' % (
            last.get('food') if last.get('food') is not None else '—',
            last.get('xp_level') if last.get('xp_level') is not None else '—',
            last.get('game_type', '—'), last.get('health', '—')))
        if sess:
            A('')
            A('| 上线 | 下线 | 分钟 | 上线位置 |')
            A('|---|---|---|---|')
            for x in sess[:20]:
                pmap = {datetime.fromisoformat(k): v for k, v in (last.get('login_positions') or {}).items()}
                lp = min(pmap.items(), key=lambda kv: abs((kv[0] - x['join']).total_seconds()), default=(None, None))
                A('| %s | %s | %s | %s |' % (
                    x['join'].strftime('%m-%d %H:%M'), x['leave'].strftime('%m-%d %H:%M') if x['leave'] else '未记录（重启）',
                    x['min'] if x['min'] is not None else '—', lp[1] or '—'))
        if s.get('top_mined'):
            A('')
            A('挖得最多：' + '、'.join('%s ×%d' % (k.split(':')[-1], v) for k, v in s['top_mined']))
        A('')
    tel = res['ldtel']
    def cell(value):
        return str(value).replace('|', '\\|').replace('\n', ' ')

    A('## 菜单与交易')
    A('')
    if not tel['has_new_format']:
        A('1.0.16 前没有玩家名，只有旧点击统计。开页人数、未打开页及交易均未验证。')
        A('')
    A('口径：仅统计所选时间窗内留存的日志，按原始行去重；开页含操作后刷新，点击含失败尝试，交易仅记成功。铜数为玩家净收入（收入为正、支出为负），委托对应 `sell`。`?` 表示旧点击无法归属玩家。')
    A('')
    A('| 项 | 值 |')
    A('|---|---|')
    A('| 开过菜单的玩家数 | %s |' % (tel['players_opened_menu'] if tel['has_new_format'] else '未验证'))
    A('')
    A('| 页面 | 打开次数 | 打开人数 | 玩家 |')
    A('|---|---|---|---|')
    for page, row in tel['menu'].items():
        A('| %s | %d | %d | %s |' % (cell(page), row['opens'], row['players'], cell('、'.join(row['names']))))
    if not tel['menu']:
        A('| 无开页日志 | — | 未验证 | — |')
    A('')
    A('| 没有打开记录的页面 | 判定 |')
    A('|---|---|')
    A('| %s | %s |' % (cell('、'.join(tel['never_opened']) or '无'),
                            '仅指当前日志时间窗，不代表从未使用' if tel['has_new_format'] else '未验证，旧格式不记录开页'))
    A('')
    A('| 点击前 30 名 | 次数 | 玩家 |')
    A('|---|---|---|')
    for row in tel['click_top']:
        A('| %s | %d | %s |' % (cell(row['label']), row['count'], cell('、'.join(row['names']))))
    if not tel['click_top']:
        A('| 无点击日志 | — | — |')
    A('')
    A('| 交易类型 | 商品/委托键 | 成功次数 | 铜数合计 |')
    A('|---|---|---|---|')
    for row in tel['trade']['by_item']:
        A('| %s | %s | %d | %+d |' % (row['kind'], cell(row['key']), row['count'], row['copper']))
    if not tel['trade']['by_item']:
        A('| 无成功交易日志 | — | 未验证 | — |')
    A('')
    A('| 交易玩家 | 成功次数 | 委托单数 | 铜数合计 |')
    A('|---|---|---|---|')
    for row in tel['trade']['by_player']:
        A('| %s | %d | %d | %+d |' % (cell(row['name']), row['count'], row['orders'], row['copper']))
    if not tel['trade']['by_player']:
        A('| 无成功交易日志 | 未验证 | 未验证 | — |')
    A('')
    death = tel.get('death') or {'count': 0, 'by_cause': [], 'by_dimension': [], 'by_player': []}
    A('## 死亡取数')
    A('')
    A('口径：只统计日志里的 `[ldtel] death` 行（F31 埋点上线后才有）；死因取 KubeJS 的伤害类型，维度/坐标/体温防护/穿戴只有服务器日志，不在游戏内显示。')
    A('')
    A('| 死因 | 次数 | 玩家 |')
    A('|---|---|---|')
    for row in death['by_cause']:
        A('| %s | %d | %s |' % (cell(row['key']), row['count'], cell('、'.join(row['names']))))
    if not death['by_cause']:
        A('| 无死亡日志 | — | 未验证 |')
    A('')
    A('| 维度 | 次数 | 玩家 |')
    A('|---|---|---|')
    for row in death['by_dimension']:
        A('| %s | %d | %s |' % (cell(row['key']), row['count'], cell('、'.join(row['names']))))
    if not death['by_dimension']:
        A('| 无死亡日志 | — | 未验证 |')
    A('')
    A('| 玩家 | 死亡次数 | 最近一次死因 | 最近维度/位置 | 最近时间 |')
    A('|---|---|---|---|---|')
    for row in death['by_player']:
        A('| %s | %d | %s | %s / %s | %s |' % (cell(row['key']), row['count'], cell(row['last_cause']),
                                               cell(row['last_dim']), cell(row['last_pos']),
                                               row['last_ts'].replace('T', ' ')))
    if not death['by_player']:
        A('| 无死亡日志 | 未验证 | — | — | — |')
    A('')
    A('## 任务书各章（0.3.1 任务书，E13 下线前的最后数据）')
    A('')
    A('| 章节 | 任务数 | 有人完成 | 铜币预算上限 |')
    A('|---|---|---|---|')
    for ch in res['chapters']:
        A('| %s | %d | %d | %s |' % (ch['filename'], ch['quests'], ch['done_by_anyone'],
                                      ch['rule'].get('copper_max', '—')))
    A('')
    A('全书铜币预算上限 %s，单任务上限 %s。' % (res['budget']['book_copper_max'], res['budget']['quest_copper_max']))
    A('')
    u = res['untouched']
    A('## 从没碰过的系统')
    A('')
    A('- 章节 0 完成：%s' % ('、'.join(u['chapters_never_completed']) or '无'))
    A('- 订单 0 成交：%s' % ('、'.join(u['orders_never_sold']) or '无'))
    A('- 技能系 0 实践点：%s' % ('、'.join(u['skill_categories_never_trained']) or '无'))
    A('- 商店购买：%s' % u['note'])
    A('')
    A('## 口径与留存（O6 判断时先看这段）')
    A('')
    A('- **在线/会话**：日志 joined/left 配对。服务器重启会打断会话，这类会话标「未记录退出」不计时长；`leave_game` 统计可交叉核对。')
    A('- **玩法量**：`world/stats` 原版统计是终身累积，不会回退；`play_time` 单位 tick，72000 tick = 1 小时。')
    A('- **经济**：`world/data/liandong_economy.<槽>.json` 的 `earned/orders/used/trained` 是**当日累计**，北京时间零点后首笔交易清零，只有玩家当日再交易才会刷新。单次拉取只能看到「最后一次交易那天」的数，整周曲线需每日快照（restic 日备保 7 天，11-02 仍能还原 10-27 起每天的状态）。')
    A('- **死亡**：`[ldtel] death` 一行一次死亡，死因是伤害类型（如 `mob`、`lava`、`cold_sweat:cold`），维度/坐标/体温防护/穿戴只进服务器日志。F31 上线前的日志没有这类行，表空只说明没记录。')
    A('- **日志**：`logs/*.log.gz` 在磁盘上累积、不进 restic 备份（`config/backup.exclude` 排除 logs）。11-02 前丢日志就补不回来，O6 前至少再拉一次。')
    A('')
    A('## 下一步')
    A('')
    A('- O6 当天：`bash tools/scripts/week1_pull.sh day-final` 再拉一次，`python3 tools/scripts/week1_stats.py day-final` 出当日报告。')
    A('- 若首周有人玩：对账本每日快照与日志交易行，核「实际铜币 vs 预算」与各章完成断崖。')
    A('- 哪个系统 0 使用（章节 0 完成、订单 0 单、商店 0 买），O6 直接判「先改或砍」，不再往上加。')
    return '\n'.join(L) + '\n'


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('snapshot', nargs='?')
    ap.add_argument('--pack', default=str(ROOT / 'pack'))
    ap.add_argument('--rules', default=str(ROOT / 'tools/scripts/quest_rules.json'))
    ap.add_argument('--since', help='只统计该时间之后的日志，例如 "2026-10-26 17:41"')
    ap.add_argument('--until', help='只统计该时间之前的日志')
    args = ap.parse_args()
    since = datetime.strptime(args.since, '%Y-%m-%d %H:%M') if args.since else None
    until = datetime.strptime(args.until, '%Y-%m-%d %H:%M') if args.until else None

    if args.snapshot:
        snap = pathlib.Path(args.snapshot)
        if not snap.is_absolute():
            snap = (WEEK1 / args.snapshot) if (WEEK1 / args.snapshot).exists() else pathlib.Path(args.snapshot)
    else:
        cands = sorted(p for p in WEEK1.glob('*') if (p / 'raw').is_dir() and p.name != 'tests')
        if not cands:
            sys.exit('没有快照目录，先跑 bash tools/scripts/week1_pull.sh')
        snap = cands[-1]
    if not (snap / 'raw').is_dir():
        sys.exit('快照目录里没有 raw/：%s' % snap)

    rules = json.loads(pathlib.Path(args.rules).read_text(encoding='utf-8'))
    res = summarize(snap, pathlib.Path(args.pack), rules, since, until)
    (snap / 'stats.json').write_text(json.dumps(res, ensure_ascii=False, indent=2, default=str), encoding='utf-8')
    (snap / 'stats.md').write_text(render_md(res), encoding='utf-8')
    t = res['totals']
    print('✓ %s：玩家 %d、会话 %d、在线 %s 小时%s' % (
        snap.name, t['players'], t['sessions'], t['online_hours'],
        '（样本不足）' if t['insufficient_sample'] else ''))
    if t.get('window_warning'):
        print('  ⚠ ' + t['window_warning'])
    print('  → %s/stats.json、stats.md' % snap)


if __name__ == '__main__':
    main()
