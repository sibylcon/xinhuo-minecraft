#!/usr/bin/env python3
# E13 起停用：旧版任务系统专用，仅供归档证据复查，不可对现行包执行。
"""FTB Quests 静态闸门，规则唯一源 quest_rules.json；仅 Python 标准库。

快照接口（E2b）：原始 JSON 为 {registries:{items:[], fluids:[], entities:[],
advancements:[], dimensions:[], biomes:[], structures:[], stats:[]},
tags:{items:{"ns:tag":["ns:member"]}, ...}}。八类均须存在；tags 可为空。
--stamp-registry 验证结构后加 fingerprint（mods 元数据、KubeJS startup/data
逐文件 SHA256），写规则指定路径。导出必须来自与 pack 同步的测试服；本机
盖章只证明源指纹，运行出处由 E2b 证据证明，不伪称脚本能证明远端来源。
"""
import argparse
import copy
import hashlib
import json
import math
from pathlib import Path
import re
import sys
import tempfile

BASE = Path(__file__).resolve().parents[2]
RULES = BASE / 'tools/scripts/quest_rules.json'
KINDS = ('items', 'fluids', 'entities', 'advancements', 'dimensions', 'biomes', 'structures', 'stats')
ID = re.compile(r'[0-9A-F]{16}\Z')
RESOURCE = re.compile(r'[a-z0-9_.-]+:[a-z0-9_./-]+\Z')
HAN = re.compile(r'[\u3400-\u9fff]')


class SNBTError(ValueError):
    pass


class Parser:
    """换行或逗号分隔的 FTB SNBT；保留文件与行号，拒绝重复键。"""
    token = re.compile(r'''(?P<ws>\s+)|(?P<comment>//[^\n]*|/\*[\s\S]*?\*/)|(?P<string>"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*')|(?P<punct>[{}\[\]:,;])|(?P<bare>[^\s{}\[\]:,;"']+)''')

    def __init__(self, text, name='<snbt>'):
        self.name, self.tokens, self.pos = name, [], 0
        end = 0
        newline = False
        for m in self.token.finditer(text):
            if m.start() != end:
                raise SNBTError(f'{name}:{text.count(chr(10), 0, end)+1}: 无效字符')
            end = m.end()
            if m.lastgroup in ('ws', 'comment'):
                newline |= '\n' in m.group()
                continue
            self.tokens.append((m.group(), text.count('\n', 0, m.start())+1, newline))
            newline = False
        if end != len(text):
            raise SNBTError(f'{name}:{text.count(chr(10), 0, end)+1}: 未闭合字符串或无效字符')
        self.tokens.append(('', text.count('\n')+1, newline))

    def fail(self, msg):
        raise SNBTError(f'{self.name}:{self.tokens[self.pos][1]}: {msg}')

    def peek(self):
        return self.tokens[self.pos][0]

    def take(self, value=None):
        t = self.peek()
        if value is not None and t != value:
            self.fail(f'应为 {value!r}，实际 {t!r}')
        self.pos += 1
        return t

    def string(self, t):
        if t.startswith('"'):
            try:
                return json.loads(t)
            except ValueError:
                self.fail('字符串转义无效')
        if t.startswith("'"):
            return re.sub(r"\\(['\\])", r'\1', t[1:-1])
        return t

    def separator(self, close):
        if self.peek() == ',':
            self.take(',')
        elif self.peek() != close and not self.tokens[self.pos][2]:
            self.fail('元素之间需要逗号或换行')

    def value(self):
        t = self.peek()
        if t == '{':
            self.take('{'); result = {}
            while self.peek() != '}':
                if not self.peek(): self.fail('对象未闭合')
                key = self.string(self.take())
                if key in result: self.fail(f'重复键 {key}')
                self.take(':'); result[key] = self.value(); self.separator('}')
            self.take('}'); return result
        if t == '[':
            self.take('['); result = []; array_type = None
            if self.peek().upper() in ('B', 'I', 'L') and self.tokens[self.pos+1][0] == ';':
                array_type = self.take().upper(); self.take(';')
            while self.peek() != ']':
                if not self.peek(): self.fail('列表未闭合')
                v = self.value()
                if array_type and (type(v) is not int): self.fail('整型数组含非整数')
                result.append(v); self.separator(']')
            self.take(']'); return result
        if t in ('', '}', ']', ':', ',', ';'): self.fail('缺少值')
        self.take()
        if t.startswith(('"', "'")): return self.string(t)
        if t in ('true', 'false'): return t == 'true'
        numeric = re.fullmatch(r'([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)([bBsSlLfFdD]?)', t)
        if numeric:
            raw, suffix = numeric.groups()
            try:
                if suffix.lower() in ('b', 's', 'l') or (not suffix and not re.search('[.eE]', raw)):
                    return int(raw)
                v = float(raw)
                if not math.isfinite(v): self.fail('数值必须有限')
                return v
            except ValueError: self.fail('数字后缀与值不符')
        # 命名空间 ID 在 SNBT 中通常有引号；未加引号的冒号也兼容。
        if self.peek() == ':':
            self.take(':'); t += ':' + self.take()
        return t

    def parse(self):
        result = self.value()
        if self.peek(): self.fail('根对象后有多余内容')
        return result


def read_snbt(path):
    return Parser(path.read_text(encoding='utf-8'), str(path)).parse()


def write_snbt(path, value):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(value, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


def rules():
    return json.loads(RULES.read_text())


def fingerprint():
    files = {}
    for dirname in ('pack/mods', 'pack/kubejs/startup_scripts', 'pack/kubejs/data'):
        folder = BASE / dirname
        if folder.exists():
            for p in sorted(folder.rglob('*')):
                if p.is_file(): files[p.relative_to(BASE).as_posix()] = hashlib.sha256(p.read_bytes()).hexdigest()
    return {'sha256': hashlib.sha256(json.dumps(files, sort_keys=True).encode()).hexdigest(), 'files': files}


def forbidden(r):
    spec = r['forbidden_reward_items']
    ids = set(spec['ids'])
    economy = json.loads((BASE / spec['from_economy_config']).read_text())
    def walk(obj, parts):
        if not parts:
            if isinstance(obj, str): ids.add(obj)
            return
        if parts[0] == '*':
            for v in (obj.values() if isinstance(obj, dict) else obj): walk(v, parts[1:])
        elif isinstance(obj, dict) and parts[0] in obj: walk(obj[parts[0]], parts[1:])
    for field in spec['from_economy_fields']: walk(economy, field.split('.'))
    return ids


def builtin_registry(r):
    items = forbidden(r) | set(r['budget']['coins']) | set(r['forbidden_reward_items']['limited_in_book'])
    items.add('minecraft:stone')
    entities = set()
    for c in r['chapters']:
        items.update(c['required_task_items']); entities.update(c['required_kill_entities'])
    return {'registries': {k: sorted(items if k == 'items' else entities if k == 'entities' else []) for k in KINDS},
            'tags': {}, 'fingerprint': 'builtin'}


def validate_registry(db):
    if not isinstance(db, dict) or not isinstance(db.get('registries'), dict):
        raise ValueError('快照须含 registries 对象（见脚本头部接口）')
    for kind in KINDS:
        values = db['registries'].get(kind)
        if not isinstance(values, list) or any(not isinstance(v, str) or not RESOURCE.fullmatch(v) for v in values):
            raise ValueError(f'快照缺少或包含无效注册表 {kind}')
    tags = db.get('tags', {})
    if not isinstance(tags, dict): raise ValueError('tags 须为对象')
    for kind, table in tags.items():
        if kind not in KINDS or not isinstance(table, dict): raise ValueError('标签类别无效')
        for name, members in table.items():
            if not isinstance(name, str) or not RESOURCE.fullmatch(name) or not isinstance(members, list) or any(v not in db['registries'][kind] for v in members):
                raise ValueError(f'标签 {kind}/{name} 或成员无效')


def collect_ids(value):
    if isinstance(value, dict):
        if 'id' in value: yield value['id']
        for key, v in value.items():
            if key != 'item': yield from collect_ids(v)
    elif isinstance(value, list):
        for v in value: yield from collect_ids(v)


def verify(root, r, registry=None, fixture=False, final=False, chapter=None):
    errors, summaries = [], []
    def err(code, where, message): errors.append({'rule': code, 'where': str(where), 'message': message})
    relax = set(r['fixture']['relax']) if fixture else set()
    config = {c['filename']: c for c in r['chapters']}
    if chapter and chapter not in config: raise ValueError(f'未知章节 {chapter}')
    chapters, lang, data = {}, {}, {}
    if not root.is_dir(): err('a.file', root, '任务目录不存在')
    for p in sorted(root.rglob('*')) if root.is_dir() else []:
        rel = p.relative_to(root)
        if p.is_symlink(): err('a.file', p, '任务目录不允许符号链接'); continue
        parts = rel.parts
        allowed_dir = parts[0] in r['file']['allowed_dirs']
        if p.is_dir():
            if not (len(parts) == 1 and allowed_dir): err('a.file', p, '不允许的子目录')
            continue
        allowed = (str(rel) in ('data.snbt', r['file']['empty_chapter_groups_file']) or
                   (len(parts) == 2 and parts[0] == 'chapters' and p.suffix == '.snbt' and p.stem in config) or
                   (len(parts) == 2 and parts[0] == 'lang' and p.name in r['file']['allowed_lang_files']))
        if not allowed: err('a.file', p, '不允许的任务书文件'); continue
        try:
            obj = read_snbt(p)
            if not isinstance(obj, dict): raise SNBTError(f'{p}:1: 根节点须为对象')
        except (SNBTError, UnicodeError) as exc:
            err('a.parse', p, str(exc)); continue
        if str(rel) == r['file']['empty_chapter_groups_file']:
            if obj != {'chapter_groups': []}: err('a.file', p, '首版只允许空 chapter_groups')
        elif str(rel) == 'data.snbt': data = obj
        elif parts[0] == 'lang': lang.update(obj)
        else: chapters[p.stem] = obj
    if not (root / 'data.snbt').is_file(): err('a.file', root, '缺少 data.snbt')
    if not (root / r['file']['empty_chapter_groups_file']).is_file(): err('a.file', root, '缺少原生保存必写的空 chapter_groups.snbt')
    for key in ('version', 'fallback_locale', 'drop_loot_crates'):
        if key not in data or type(data[key]) is not type(r['file'][key]) or data[key] != r['file'][key]:
            err('a.data', 'data.snbt', f'{key} 应为 {r["file"][key]!r}')
    if data.get('emergency_items', []) != r['file']['emergency_items'] or not isinstance(data.get('emergency_items', []), list):
        err('a.data', 'data.snbt', 'emergency_items 须为空或省略')
    if 'allow_emergency_items' in data: err('a.data', 'data.snbt', 'allow_emergency_items 不是FTB字段，应省略')
    if not (root / 'lang/zh_cn.snbt').is_file(): err('a.file', root, '缺少 lang/zh_cn.snbt')
    if not chapters: err('a.file', root, '没有章节')
    if chapter and chapter not in chapters: err('a.file', chapter, '指定章节不存在')
    if final and 'final_all_chapters' not in relax:
        for name in config.keys() - chapters.keys(): err('h.chapters', name, '全书缺章')
    # 先验证容器，后续规则不对畸形数据崩溃。
    for name, c in chapters.items():
        if not isinstance(c.get('quests'), list):
            err('a.schema', name, 'quests 须为列表'); c['quests'] = []
        good = []
        for q in c['quests']:
            if not isinstance(q, dict): err('a.schema', name, 'quest 须为对象'); continue
            good.append(q)
            for key in ('tasks', 'rewards', 'dependencies'):
                v = q.get(key, [])
                if not isinstance(v, list) or (key != 'dependencies' and any(not isinstance(x, dict) for x in v)):
                    err('a.schema', name, f'{key} 格式错误'); v = []
                q[key] = v
            if not q['tasks']: err('a.schema', name, '任务至少含一个 task')
        c['quests'] = good
    ids, quests, owners, nodes = {}, {}, {}, []
    banned = set()
    if not fixture:
        for directory in r['fixture']['production_bans_ids_from']:
            for p in (BASE / directory).rglob('*.snbt'):
                try: banned.update(x for x in collect_ids(read_snbt(p)) if isinstance(x, str))
                except (SNBTError, UnicodeError): err('b.fixture_id', p, '样板/探针无法解析，不能安全建立禁用 ID 表')
    for name, c in chapters.items():
        entries = [('chapter', c)]
        for q in c['quests']:
            entries += [('quest', q)] + [('task', t) for t in q['tasks']] + [('reward', v) for v in q['rewards']]
        for kind, node in entries:
            ident = node.get('id')
            valid = isinstance(ident, str) and ID.fullmatch(ident) and 1 < int(ident, 16) <= 0x7FFFFFFFFFFFFFFF
            if not valid: err('b.id', name, f'{kind} ID 非法：{ident!r}'); continue
            if ident in ids: err('b.id', ident, 'ID 全局重复')
            ids[ident] = kind; nodes.append((kind, ident))
            if ident in banned: err('b.fixture_id', ident, '生产内容混入样板/探针 ID')
            if kind == 'quest': quests[ident] = node; owners[ident] = name
    graph = {}
    for ident, q in quests.items():
        deps = q['dependencies']; graph[ident] = []
        for dep in deps:
            if not isinstance(dep, str) or dep not in quests: err('b.dependency', ident, f'依赖不存在：{dep!r}'); continue
            graph[ident].append(dep)
            if dep == ident: err('b.dependency', ident, '不能依赖自己')
            source, target = owners[ident], owners[dep]
            if source != target and config[target]['order'] >= config[source]['order']:
                err('c.order', ident, '跨章依赖必须指向更早章节')
            only = config[source].get('depends_only_on')
            if only and target not in only: err('c.bounty_dependency', ident, '悬赏只能依赖指定章节')
        if not deps and config[owners[ident]]['order'] != min(c['order'] for c in r['chapters']):
            err('c.root', ident, '非拓荒任务不能无依赖')
    state = {}
    # 迭代 DFS，畸形长链不触发 Python 递归上限。
    for start in graph:
        if state.get(start): continue
        stack = [(start, False)]
        while stack:
            node, leave = stack.pop()
            if leave: state[node] = 2; continue
            if state.get(node) == 1: err('b.cycle', node, '任务依赖成环'); continue
            if state.get(node) == 2: continue
            state[node] = 1; stack.append((node, True))
            stack.extend((d, False) for d in graph.get(node, []) if state.get(d) != 2)
    for kind, ident in nodes:
        if kind not in ('chapter', 'quest'): continue
        key = f'{kind}.{ident}.title'; title = lang.get(key)
        if not isinstance(title, str) or not HAN.search(title) or len(title) > 14:
            err('d.text', key, '标题须含汉字且不超过14字')
        if kind == 'quest':
            key = f'quest.{ident}.quest_desc'; desc = lang.get(key)
            if not isinstance(desc, list) or not 1 <= len(desc) <= 4 or any(not isinstance(v, str) for v in desc) or not HAN.search(''.join(desc)) or len(''.join(desc)) < 10:
                err('d.text', key, '描述须为1–4行，含汉字且至少10字')
    for key, value in lang.items():
        m = re.fullmatch(r'(chapter|quest|task|reward)\.([0-9A-F]{16})\.(title|quest_subtitle|quest_desc|chapter_subtitle)', key)
        if not m or ids.get(m[2]) != m[1]: err('d.orphan', key, '孤儿或非法翻译键')
        elif m[3] in ('quest_desc', 'chapter_subtitle'):
            if not isinstance(value, list) or any(not isinstance(v, str) for v in value): err('d.text', key, '此翻译键须为字符串列表')
        elif not isinstance(value, str): err('d.text', key, '此翻译键须为字符串')
    def forbidden_text(value):
        return any(word.casefold() in str(value).casefold() for word in r['forbidden_text'])
    for p in root.rglob('*') if root.exists() else []:
        if forbidden_text(p.name): err('d.forbidden', p, '文件名含禁用词')
    for key, value in lang.items():
        if forbidden_text(value): err('d.forbidden', key, '文本含禁用词')
    # 文本只能在 lang 中；不让硬编码 title 绕过检查。
    def inline_text(obj, where):
        if isinstance(obj, dict):
            for key, value in obj.items():
                if key in ('title', 'subtitle', 'description', 'quest_desc', 'quest_subtitle', 'chapter_subtitle'):
                    err('d.inline', where, '文本必须放 lang')
                inline_text(value, where)
        elif isinstance(obj, list):
            for v in obj: inline_text(v, where)
    inline_text(data, 'data.snbt')
    for name, c in chapters.items(): inline_text(c, name)
    if registry is None:
        err('e.snapshot', root, '没有真实注册表快照，先做 E2b')
    else:
        try: validate_registry(registry)
        except ValueError as exc: err('e.snapshot', root, str(exc)); registry = None
        if registry and registry.get('fingerprint') != 'builtin' and registry.get('fingerprint') != fingerprint():
            err('e.fingerprint', root, '注册表快照指纹与 pack 不符，先做 E2b')
    def registered(kind, value, where):
        if isinstance(value, dict): value = value.get('id', value.get('item'))
        if not isinstance(value, str): err('e.registry', where, f'{kind} 引用须为 ID 字符串'); return
        tag = value.startswith('#'); ident = value[1:] if tag else value
        if not RESOURCE.fullmatch(ident): err('e.registry', where, f'非法 {kind} ID {value}'); return
        if registry:
            pool = registry.get('tags', {}).get(kind, {}) if tag else registry['registries'][kind]
            if ident not in pool: err('e.registry', where, f'未知 {kind} ID {value}')
    ref_fields = {'item': 'items', 'fluid': 'fluids', 'entity': 'entities', 'entity_type': 'entities',
                  'advancement': 'advancements', 'dimension': 'dimensions', 'biome': 'biomes',
                  'structure': 'structures', 'stat': 'stats', 'statistic': 'stats'}
    def check_refs(obj, where):
        if isinstance(obj, list):
            for value in obj: check_refs(value, where)
        elif isinstance(obj, dict):
            for key, value in obj.items():
                if key in ref_fields:
                    registered(ref_fields[key], value, where)
                elif key in KINDS and isinstance(value, list):
                    for ref in value: registered(key, ref, where)
                # 注册表引用对象的 id 由 registered 处理，其余嵌套字段继续核对。
                check_refs(value, where)
    for name, c in chapters.items():
        check_refs(c, name)
    check_refs(data, 'data.snbt')
    def quantity(value, default, maximum, code, where):
        if type(value) is not int or value <= 0 or (maximum is not None and value > maximum):
            err(code, where, '数量须为正整数且不超上限'); return default
        return value
    forbidden_ids = forbidden(r)
    total_copper, total_points, limited = 0, dict.fromkeys(r['skills']['categories'], 0), {}
    if 'default_repeatable_quest' in data and data['default_repeatable_quest'] is not False:
        err('g.repeat', 'data.snbt', '全书默认不允许重复')
    for name, c in chapters.items():
        cfg = config[name]; repeat = cfg.get('repeatable', False)
        if c.get('filename') != name: err('a.file', name, 'filename 与文件名不符')
        if type(c.get('order_index')) is not int or c['order_index'] != sorted(chapters, key=lambda n: config[n]['order']).index(name): err('c.order', name, '章节顺序不符')
        if c.get('default_repeatable_quest', False) is not repeat: err('g.repeat', name, '章节默认重复值不符')
        if 'consume_items' in c and c['consume_items'] is not r['tasks']['consume_items']['repeatable' if repeat else 'one_time']:
            err('g.consume', name, '章节物品消耗默认值不符')
        count = len(c['quests'])
        selected = not chapter or chapter == name
        if count > cfg['quests'][1] or (selected and 'chapter_quest_min' not in relax and count < cfg['quests'][0]):
            err('h.count', name, '章节任务数不符')
        copper, points, roots, positions, task_items, kill_entities = 0, dict.fromkeys(total_points, 0), 0, set(), set(), set()
        for q in c['quests']:
            where = q.get('id', name)
            pos = (q.get('x'), q.get('y'))
            if any(type(v) not in (int, float) or not math.isfinite(v) for v in pos): err('b.position', where, '坐标须为有限数字')
            elif pos in positions: err('b.position', where, '同章任务坐标重叠')
            else: positions.add(pos)
            roots += not q['dependencies']
            effective = q.get('can_repeat', c.get('default_repeatable_quest', False))
            if effective is not repeat: err('g.repeat', where, '任务重复值不符')
            if repeat and (type(q.get('repeat_cooldown')) is not int or q['repeat_cooldown'] != cfg['repeat_cooldown']): err('g.cooldown', where, '悬赏冷却不符')
            if not repeat and q.get('repeat_cooldown', 0) != 0: err('g.cooldown', where, '一次性任务不能配置冷却')
            for task in q['tasks']:
                typ = task.get('type')
                if typ not in r['tasks']['allowed_types']: err('a.task_type', where, f'未知任务类型 {typ}')
                required_ref = {'item': 'item', 'kill': 'entity', 'advancement': 'advancement', 'dimension': 'dimension',
                                'biome': 'biome', 'structure': 'structure', 'fluid': 'fluid', 'stat': 'stat'}
                field = required_ref.get(typ) if isinstance(typ, str) else None
                if field and field not in task and not (typ == 'kill' and 'entity_type' in task) and not (typ == 'stat' and 'statistic' in task):
                    err('e.registry', where, f'{typ} 任务缺少注册表引用')
                if typ == 'item':
                    item = task.get('item'); item_id = item.get('id') if isinstance(item, dict) else item
                    if isinstance(item_id, str): task_items.add(item_id)
                    nested_count = item.get('count', 1) if isinstance(item, dict) else 1
                    quantity(task.get('count', 1), 1, r['tasks']['item_count_max'], 'a.task_count', where)
                    if isinstance(item, dict) and 'count' in item:
                        quantity(item['count'], 1, r['tasks']['item_count_max'], 'a.task_count', where)
                    consume = task.get('consume_items', c.get('consume_items', data.get('default_consume_items')))
                    if consume is not r['tasks']['consume_items']['repeatable' if repeat else 'one_time']:
                        err('g.consume', where, '物品任务 consume_items 不符')
                if typ == 'kill':
                    entity = task.get('entity', task.get('entity_type'))
                    if isinstance(entity, str): kill_entities.add(entity)
            qcopper, qpoints = 0, 0
            for reward in q['rewards']:
                typ = reward.get('type')
                if typ not in r['rewards']['allowed_types']: err('f.type', where, f'禁止的奖励类型 {typ}')
                if reward.get('team_reward') is not r['rewards']['team_reward']['repeatable' if repeat else 'one_time']:
                    err('g.team', where, '每项奖励必须显式写正确的 team_reward')
                if typ == 'item':
                    raw = reward.get('item'); item = raw.get('id') if isinstance(raw, dict) else raw
                    if not isinstance(item, str): err('f.item', where, '物品奖励缺少 ID'); continue
                    if item.startswith('#'): err('f.item', where, '物品奖励不能用标签（须确定值）')
                    if isinstance(raw, dict) and set(raw) - {'id', 'count'}: err('f.components', where, '物品奖励只允许 id/count')
                    if not r['rewards']['item_components_allowed'] and any(k in reward for k in ('components', 'nbt', 'tag')):
                        err('f.components', where, '奖励不能携带组件或 NBT')
                    nested_count = raw.get('count', 1) if isinstance(raw, dict) else 1
                    if isinstance(raw, dict) and 'count' in raw:
                        quantity(raw['count'], 1, None, 'f.count', where)
                    n = quantity(reward.get('count', nested_count), 1, None, 'f.count', where)
                    bonus = reward.get('random_bonus', 0)
                    if type(bonus) not in (int, float) or not math.isfinite(bonus) or bonus < 0 or bonus > r['rewards']['item_random_bonus_max']:
                        err('f.random_bonus', where, '不允许随机附加数量')
                    if item in forbidden_ids or any(re.search(p, item) for p in r['forbidden_reward_items']['patterns']):
                        err('f.forbidden', where, f'禁发物品 {item}')
                    if repeat and item in r['forbidden_reward_items']['limited_in_book']:
                        err('f.limited', where, '有限全书物品不能放进无次数上限的重复悬赏')
                    qcopper += r['budget']['coins'].get(item, 0) * n
                    limited[item] = limited.get(item, 0) + n
                elif typ == 'command':
                    cmd = reward.get('command', '')
                    match = re.fullmatch(r['skills']['command_regex'], cmd) if isinstance(cmd, str) else None
                    if not match or (type(reward.get('permission_level')) is not int or reward['permission_level'] != r['skills']['permission_level']) or reward.get('silent') is not r['skills']['silent']:
                        err('f.command', where, '只允许规定的技能点命令、权限和静默设置')
                    if match:
                        points[match[1]] += 1; qpoints += 1
                elif typ in ('xp', 'xp_levels'):
                    quantity(reward.get(typ, reward.get('xp', reward.get('count', 0))), 0, r['rewards'][typ+'_max'], 'f.xp', where)
            if qcopper > r['budget']['quest_copper_max']: err('f.quest_copper', where, '单任务铜币超限')
            if qpoints > r['skills']['max_per_quest'] or (repeat and qpoints): err('f.quest_points', where, '单任务技能点超限或悬赏发技能点')
            if r['rewards']['checkmark_only_quest_no_copper_or_points'] and q['tasks'] and all(t.get('type') == 'checkmark' for t in q['tasks']) and (qcopper or qpoints):
                err('f.checkmark', where, '纯勾选任务不能发铜币或技能点')
            copper += qcopper
        if copper > cfg['copper_max']: err('f.chapter_copper', name, '章节铜币超限')
        for skill in points:
            target = cfg['skill_points'].get(skill, 0)
            if points[skill] > target or (selected and 'chapter_skill_points_exact' not in relax and points[skill] != target):
                err('f.chapter_points', name, f'{skill} 点数 {points[skill]} 与规则 {target} 不符')
            total_points[skill] += points[skill]
        if selected and 'chapter_required_nodes' not in relax:
            for value in set(cfg['required_task_items']) - task_items: err('h.item', name, f'缺必含物品节点 {value}')
            for value in set(cfg['required_kill_entities']) - kill_entities: err('h.kill', name, f'缺必含击杀节点 {value}')
        if not repeat: total_copper += copper
        summaries.append({'chapter': name, 'quests': count, 'copper': copper, 'copper_max': cfg['copper_max'], 'skill_points': points, 'roots': roots})
    if total_copper > r['budget']['book_copper_max']: err('f.book_copper', root, '全书一次性铜币超限')
    for item, maximum in r['forbidden_reward_items']['limited_in_book'].items():
        if limited.get(item, 0) > maximum: err('f.limited', root, f'{item} 全书超限')
    if final:
        low, high = r['skills']['book_per_category']
        for skill, n in total_points.items():
            if not low <= n <= high: err('f.book_points', skill, f'全书点数 {n} 不在范围内')
    return {'mode': 'fixture' if fixture else 'production', 'root': str(root.resolve()), 'chapter': chapter,
            'final': final, 'fingerprint': registry.get('fingerprint') if registry else None,
            'ok': not errors, 'errors': errors, 'chapters': summaries, 'book_copper': total_copper, 'book_skill_points': total_points}


def dump_report(path, obj):
    path = BASE / path
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2)+'\n')


def emit(result):
    for c in result['chapters']:
        print(f"{c['chapter']}: 任务 {c['quests']}，铜币 {c['copper']}/{c['copper_max']}，点数 {json.dumps(c['skill_points'], ensure_ascii=False)}，根任务 {c['roots']}")
    for e in result['errors']:
        print(f"[{e['rule']}] {e['where']}: {e['message']}")


def build_book(root, r, fixture=False):
    """合成全书仅用于自测；独立 ID 段，不导入游戏源。"""
    counter = 0x6200000000000000 if fixture else 0x4200000000000000
    def ident():
        nonlocal counter
        counter += 1; return f'{counter:016X}'
    data = {k: r['file'][k] for k in ('version', 'fallback_locale', 'drop_loot_crates')}
    data.update(default_reward_team=False, default_consume_items=False, default_autoclaim_rewards='disabled')
    write_snbt(root/'data.snbt', data)
    write_snbt(root/r['file']['empty_chapter_groups_file'], {'chapter_groups': []})
    lang, first, all_chapters = {}, None, {}
    for cfg in r['chapters']:
        name = cfg['filename']
        if fixture and name not in ('pioneer', 'weekly_bounty'): continue
        repeat = cfg.get('repeatable', False)
        c = {'id': ident(), 'filename': name, 'order_index': (0 if name == 'pioneer' else 1) if fixture else cfg['order'], 'default_repeatable_quest': repeat, 'consume_items': repeat, 'quests': []}
        lang[f"chapter.{c['id']}.title"] = cfg['title']
        n = (2 if name == 'pioneer' else 1) if fixture else cfg['quests'][0]
        skills = [s for s, count in cfg['skill_points'].items() for _ in range(count)] if not fixture else []
        for i in range(n):
            q = {'id': ident(), 'x': i, 'y': 0, 'dependencies': [] if first is None else [first], 'can_repeat': repeat, 'tasks': [], 'rewards': []}
            if first is None: first = q['id']
            if repeat: q['repeat_cooldown'] = cfg['repeat_cooldown']
            item = cfg['required_task_items'][i] if i < len(cfg['required_task_items']) else 'minecraft:stone'
            task = {'id': ident(), 'type': 'item', 'item': item, 'count': 1, 'consume_items': repeat}
            if not fixture and i < len(cfg['required_kill_entities']):
                # 同一任务可兼有物品与击杀；必含物品保持独立覆盖。
                q['tasks'].append({'id': ident(), 'type': 'kill', 'entity': cfg['required_kill_entities'][i]})
            q['tasks'].append(task)
            if fixture and name == 'pioneer' and i == 1: q['tasks'] = [{'id': task['id'], 'type': 'checkmark'}]
            if fixture and i == 0:
                q['rewards'].append({'id': ident(), 'type': 'item', 'item': 'lightmanscurrency:coin_copper' if repeat else 'lightmanscurrency:coin_iron', 'count': 1, 'team_reward': repeat})
            if i < len(skills):
                q['rewards'].append({'id': ident(), 'type': 'command', 'command': f'puffish_skills points add @s liandong:{skills[i]} 1 liandong:quest', 'permission_level': r['skills']['permission_level'], 'silent': r['skills']['silent'], 'team_reward': repeat})
            lang[f"quest.{q['id']}.title"] = '公会成长之路'
            lang[f"quest.{q['id']}.quest_desc"] = ['收集所需物资，在公会确认下一段成长旅程。']
            c['quests'].append(q)
        all_chapters[name] = c
        write_snbt(root/'chapters'/f'{name}.snbt', c)
    write_snbt(root/'lang/zh_cn.snbt', lang)
    return all_chapters


def load_registry(path):
    return json.loads(path.read_text()) if path.is_file() else None


def arguments(argv):
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument('--root'); p.add_argument('--chapter'); p.add_argument('--list', action='store_true')
    p.add_argument('--final', action='store_true'); p.add_argument('--fixture', action='store_true')
    p.add_argument('--registry'); p.add_argument('--find'); p.add_argument('--stamp-registry', metavar='RAW_JSON')
    p.add_argument('--self-test', action='store_true')
    args = p.parse_args(argv)
    if args.self_test and any((args.root, args.chapter, args.list, args.final, args.fixture, args.registry, args.find, args.stamp_registry)):
        p.error('--self-test 必须单独使用')
    if args.fixture and (not args.root or args.final): p.error('--fixture 须指定 --root 且不能与 --final 同用')
    r = rules()
    root = Path(args.root).resolve() if args.root else (BASE / r['quest_dir']).resolve()
    if args.fixture:
        for prefix in r['fixture']['forbidden_root_prefixes']:
            if root.is_relative_to((BASE / prefix).resolve()): p.error('--fixture 禁止指向 pack 内（含不存在的路径）')
    if args.registry == 'builtin' and not (args.fixture or args.self_test): p.error('生产模式禁止 --registry builtin')
    if args.chapter and args.chapter not in {c['filename'] for c in r['chapters']}: p.error('未知 --chapter')
    actions = sum(bool(v) for v in (args.list, args.find is not None, args.stamp_registry is not None, args.self_test))
    if actions > 1: p.error('查询、盖章、自测操作不能组合')
    if actions and any((args.root, args.chapter, args.final, args.fixture)):
        p.error('查询、盖章、自测操作不能与校验模式混用')
    return args, r, root


def main(argv=None):
    args, r, root = arguments(argv)
    if args.self_test: return self_test(r)
    if args.list:
        for c in r['chapters']: print(f"{c['order']} {c['filename']} {c['title']} 任务{c['quests']} 铜币≤{c['copper_max']} 点数{c['skill_points']}")
        return 0
    snapshot = BASE / r['registry_snapshot']
    try:
        if args.stamp_registry:
            db = load_registry(Path(args.stamp_registry)); validate_registry(db)
            db['fingerprint'] = fingerprint()
            dump_report(r['registry_snapshot'], db); print(f'注册表快照已盖章：{snapshot}'); return 0
        db = builtin_registry(r) if args.registry == 'builtin' else load_registry(Path(args.registry) if args.registry else snapshot)
        if args.find is not None:
            if db is None: print('[e.snapshot] 没有快照，先做 E2b'); return 1
            validate_registry(db)
            if db.get('fingerprint') != fingerprint(): print('[e.fingerprint] 快照与 pack 不符，先做 E2b'); return 1
            for kind, values in db['registries'].items():
                for v in sorted(values):
                    if args.find.casefold() in v.casefold(): print(f'{kind}: {v}')
            for kind, table in db.get('tags', {}).items():
                for v, members in sorted(table.items()):
                    if args.find.casefold() in v.casefold(): print(f'{kind}: #{v} ({len(members)} members)')
            return 0
        # 生产绝不接受手工塞入 builtin 指纹的 JSON。
        if not args.fixture and db and db.get('fingerprint') == 'builtin':
            db = None
        result = verify(root, r, db, args.fixture, args.final, args.chapter)
        dump_report(r['fixture']['report'] if args.fixture else r['report'], result)
        emit(result); return 0 if result['ok'] else 1
    except (OSError, ValueError, TypeError, KeyError) as exc:
        print(f'[a.input] {exc}', file=sys.stderr); return 1


def self_test(r):
    """调用真正 CLI 入口；拦截报告写入，磁盘仅保留 selftest 报告。"""
    import contextlib
    import io
    from unittest.mock import patch
    results = []
    tracked = [BASE / r['report'], BASE / r['fixture']['report']]
    before = {str(p): p.read_bytes() if p.exists() else None for p in tracked}
    def run(argv):
        reports = []
        output = io.StringIO()
        with patch(__name__+'.dump_report', side_effect=lambda path, obj: reports.append(copy.deepcopy(obj))):
            with contextlib.redirect_stdout(output), contextlib.redirect_stderr(output):
                try: code = main(argv)
                except SystemExit as exc: code = exc.code
        return code, reports[-1] if reports else None, output.getvalue()
    def result(group, name, expected, got, rule=None, report=None, output=''):
        codes = sorted({e['rule'] for e in report['errors']}) if report else []
        ok = got == expected and (rule is None or rule in codes)
        results.append({'group': group, 'name': name, 'expected_exit': expected, 'exit': got,
                        'expected_rule': rule, 'rules': codes, 'ok': ok,
                        **({'output': output[-2000:]} if not ok else {})})
    with tempfile.TemporaryDirectory(prefix='quest-selftest-') as tmp:
        tmp = Path(tmp); strict = tmp/'book'; fixture = tmp/'fixture'
        build_book(strict, r); build_book(fixture, r, True)
        db = builtin_registry(r); db['fingerprint'] = fingerprint()
        registry_path = tmp/'registry.json'; registry_path.write_text(json.dumps(db))
        snapshots = {root: {p.relative_to(root): p.read_bytes() for p in root.rglob('*') if p.is_file()} for root in (strict, fixture)}
        def reset(root):
            import shutil
            shutil.rmtree(root)
            for relative, content in snapshots[root].items():
                p = root/relative; p.parent.mkdir(parents=True, exist_ok=True); p.write_bytes(content)
        def edit(root, name, change):
            p = root/'chapters'/f'{name}.snbt'; obj = read_snbt(p); change(obj); write_snbt(p, obj)
        def quest(root, name, index, change): edit(root, name, lambda c: change(c['quests'][index]))
        def lang(root, change):
            p = root/'lang/zh_cn.snbt'; obj = read_snbt(p); change(obj); write_snbt(p, obj)
        def argv(root):
            return ['--root', str(root), '--fixture', '--registry', 'builtin'] if root == fixture else ['--root', str(root), '--final', '--registry', str(registry_path)]
        for group, root in [('S', strict), ('F', fixture)]:
            code, report, output = run(argv(root)); result(group, '合法基线', 0, code, report=report, output=output)
        def negative(group, name, rule, mutation):
            root = strict if group == 'S' else fixture
            reset(root); mutation(root)
            code, report, output = run(argv(root)); result(group, name, 1, code, rule, report, output)
        def reward_change(root, fields):
            def change(q):
                q['rewards'] = [dict({'id':'5200000000000001', 'type':'item', 'item':'minecraft:stone', 'count':1, 'team_reward':False}, **fields)]
            quest(root, 'pioneer', 0, change)
        cases = [
            ('额外奖励表目录', 'a.file', lambda p: (p/'reward_tables').mkdir()),
            ('缺空章节分组文件', 'a.file', lambda p: (p/'chapter_groups.snbt').unlink()),
            ('非空章节分组', 'a.file', lambda p: write_snbt(p/'chapter_groups.snbt', {'chapter_groups':[{'id':'5200000000000002'}]})),
            ('应急物品禁止', 'a.data', lambda p: write_snbt(p/'data.snbt', dict(read_snbt(p/'data.snbt'), emergency_items=[{'id':'minecraft:stone','count':1}]))),
            ('伪应急开关', 'a.data', lambda p: write_snbt(p/'data.snbt', dict(read_snbt(p/'data.snbt'), allow_emergency_items=False))),
            ('额外文件', 'a.file', lambda p: (p/'extra.snbt').write_text('{}')),
            ('data版本错误', 'a.data', lambda p: write_snbt(p/'data.snbt', dict(read_snbt(p/'data.snbt'), version=-1))),
            ('SNBT语法与行号', 'a.parse', lambda p: (p/'chapters/pioneer.snbt').write_text('{\n id: "unterminated\n}')),
            ('任务类型错误', 'a.task_type', lambda p: quest(p,'pioneer',0,lambda q:q['tasks'][0].update(type='unknown'))),
            ('零ID', 'b.id', lambda p: edit(p,'pioneer',lambda c:c.update(id='0000000000000000'))),
            ('保留ID一', 'b.id', lambda p: edit(p,'pioneer',lambda c:c.update(id='0000000000000001'))),
            ('ID高位溢出', 'b.id', lambda p: edit(p,'pioneer',lambda c:c.update(id='8000000000000000'))),
            ('ID全F溢出', 'b.id', lambda p: edit(p,'pioneer',lambda c:c.update(id='FFFFFFFFFFFFFFFF'))),
            ('重复ID', 'b.id', lambda p: edit(p,'pioneer',lambda c:c['quests'][1].update(id=c['quests'][0]['id']))),
            ('不存在的依赖', 'b.dependency', lambda p: quest(p,'pioneer',1,lambda q:q.update(dependencies=['FFFFFFFFFFFFFFFF']))),
            ('依赖成环', 'b.cycle', lambda p: edit(p,'pioneer',lambda c:c['quests'][0].update(dependencies=[c['quests'][1]['id']]))),
            ('重叠坐标', 'b.position', lambda p: edit(p,'pioneer',lambda c:c['quests'][1].update(x=0,y=0))),
            ('顺序错误', 'c.order', lambda p: edit(p,'gears',lambda c:c.update(order_index=-1))),
            ('后章根任务', 'c.root', lambda p: quest(p,'gears',0,lambda q:q.update(dependencies=[]))),
            ('逆向跨章', 'c.order', lambda p: quest(p,'pioneer',0,lambda q:q.update(dependencies=[read_snbt(p/'chapters/endgame.snbt')['quests'][0]['id']]))),
            ('悬赏依赖田园', 'c.bounty_dependency', lambda p: quest(p,'weekly_bounty',0,lambda q:q.update(dependencies=[read_snbt(p/'chapters/farmstead.snbt')['quests'][0]['id']]))),
            ('缺少中文', 'd.text', lambda p: lang(p,lambda l:l.update({next(k for k in l if k.endswith('.title')):'English'}))),
            ('孤儿翻译', 'd.orphan', lambda p: lang(p,lambda l:l.update({'quest.FFFFFFFFFFFFFFFF.title':'公会成长之路'}))),
            ('禁用词', 'd.forbidden', lambda p: lang(p,lambda l:l.update({next(iter(l)):'临时公会'}))),
            ('内联文本', 'd.inline', lambda p: quest(p,'pioneer',0,lambda q:q.update(title='公会成长之路'))),
            ('未知物品', 'e.registry', lambda p: quest(p,'pioneer',0,lambda q:q['tasks'][0].update(item='absent:missing'))),
            ('未知标签', 'e.registry', lambda p: quest(p,'pioneer',0,lambda q:q['tasks'][0].update(item='#absent:missing'))),
            ('random奖励', 'f.type', lambda p: reward_change(p,{'type':'random'})),
            ('choice奖励', 'f.type', lambda p: reward_change(p,{'type':'choice'})),
            ('随机附加数量', 'f.random_bonus', lambda p: reward_change(p,{'random_bonus':1})),
            ('奖励物品组件', 'f.components', lambda p: reward_change(p,{'item':{'id':'minecraft:stone','components':{'x':1}}})),
            ('订单物品禁发', 'f.forbidden', lambda p: reward_change(p,{'item':sorted(forbidden(r)-set(r['forbidden_reward_items']['ids']))[0]})),
            ('奖励技能命令越权', 'f.command', lambda p: quest(p,'pioneer',0,lambda q:q['rewards'][0].update(permission_level=4))),
            ('单任务铜币超限', 'f.quest_copper', lambda p: reward_change(p,{'item':next(iter(r['budget']['coins'])),'count':r['budget']['quest_copper_max']+1})),
            ('共鸣机构超限', 'f.limited', lambda p: reward_change(p,{'item':'kubejs:resonant_mechanism','count':r['forbidden_reward_items']['limited_in_book']['kubejs:resonant_mechanism']+1})),
            ('悬赏发全书限量物品', 'f.limited', lambda p: quest(p,'weekly_bounty',0,lambda q:q.update(rewards=[{'id':'5200000000000001','type':'item','item':next(iter(r['forbidden_reward_items']['limited_in_book'])),'count':1,'team_reward':True}]))),
            ('一次性可重复', 'g.repeat', lambda p: quest(p,'pioneer',0,lambda q:q.update(can_repeat=True))),
            ('章节默认可重复', 'g.repeat', lambda p: edit(p,'pioneer',lambda c:c.update(default_repeatable_quest=True))),
            ('悬赏冷却错误', 'g.cooldown', lambda p: quest(p,'weekly_bounty',0,lambda q:q.update(repeat_cooldown=1))),
            ('一次性奖励归队伍', 'g.team', lambda p: quest(p,'pioneer',0,lambda q:q['rewards'][0].update(team_reward=True))),
            ('悬赏不消耗物品', 'g.consume', lambda p: quest(p,'weekly_bounty',0,lambda q:q['tasks'][0].update(consume_items=False))),
            ('任务数不足', 'h.count', lambda p: edit(p,'pioneer',lambda c:c['quests'].pop())),
            ('某系少1点', 'f.chapter_points', lambda p: quest(p,'pioneer',0,lambda q:q.update(rewards=[]))),
            ('缺必含物品', 'h.item', lambda p: quest(p,'pioneer',0,lambda q:q['tasks'][0].update(item='minecraft:stone'))),
            ('缺必含击杀', 'h.kill', lambda p: quest(p,'adventurers',0,lambda q:q.update(tasks=[t for t in q['tasks'] if t['type']!='kill']))),
            ('全书缺章', 'h.chapters', lambda p: (p/'chapters/weekly_bounty.snbt').unlink()),
            ('混入样板ID', 'b.fixture_id', lambda p: edit(p,'pioneer',lambda c:c.update(id=read_snbt(BASE/'tools/quests/template/chapters/pioneer.snbt')['id']))),
        ]
        for name, rule, mutation in cases: negative('S', name, rule, mutation)
        # 注册表指纹与缺失的独立负例。
        reset(strict)
        for name, bad, rule in [('快照指纹过期', dict(db, fingerprint={}), 'e.fingerprint'), ('快照缺失', None, 'e.snapshot')]:
            if bad is None: registry_path.unlink()
            else: registry_path.write_text(json.dumps(bad))
            code, report, output = run(argv(strict)); result('S',name,1,code,rule,report,output)
        registry_path.write_text(json.dumps(db))
        fcases = [
            ('拓荒铜币超限','f.chapter_copper',lambda p: quest(p,'pioneer',0,lambda q:q['rewards'][0].update(count=r['chapters'][0]['copper_max']//r['budget']['coins']['lightmanscurrency:coin_iron']+1))),
            ('一次性可重复','g.repeat',lambda p: quest(p,'pioneer',0,lambda q:q.update(can_repeat=True))),
            ('悬赏奖励不归队伍','g.team',lambda p: quest(p,'weekly_bounty',0,lambda q:q['rewards'][0].update(team_reward=False))),
            ('标题含禁用词','d.forbidden',lambda p: lang(p,lambda l:l.update({next(iter(l)):'临时公会'}))),
        ]
        for name, rule, mutation in fcases: negative('F',name,rule,mutation)
        guards = [
            ('pack内样板路径', ['--fixture','--root',str(BASE/r['quest_dir'])]),
            ('样板与final混用', ['--fixture','--final','--root',str(fixture)]),
            ('生产内置注册表', ['--registry','builtin']),
        ]
        for name, av in guards:
            code, report, output = run(av); result('G',name,2,code,report=report,output=output)
        unchanged = all((p.read_bytes() if p.exists() else None) == before[str(p)] for p in tracked)
        result('G','生产与样板报告原样保留',0,0 if unchanged else 1)
        # 真实样板通过 CLI；检查报告路径只能落 fixture.report。
        captured = []
        with patch(__name__+'.dump_report', side_effect=lambda path,obj:captured.append(path)), contextlib.redirect_stdout(io.StringIO()):
            code = main(['--fixture','--registry','builtin','--root',str(BASE/'tools/quests/template')])
        result('F','仓库样板与独立报告路径',0,code if captured == [r['fixture']['report']] else 1)
        # 解析器正例：换行/逗号、所有后缀、整型数组、字符串转义。
        parsed = Parser('{\n a:1b\n b:2s, c:3L, d:4f, e:5d, f:[I;1,2,3], g:"中文\\n文字", h:true\n}').parse()
        result('P','SNBT支持格式',0,0 if parsed == dict(a=1,b=2,c=3,d=4,e=5,f=[1,2,3],g='中文\n文字',h=True) else 1)
        for text in ('{a:1 a:2}', '{\na: [1,\n}', '{a:"bad\\q"}', '{a:1,a:2}'):
            try: Parser(text,'invalid.snbt').parse(); code = 1
            except SNBTError as exc: code = 0 if re.search(r'invalid.snbt:\d+:', str(exc)) else 1
            result('P','SNBT错误定位 '+repr(text),0,code)
    summary = {'ok': all(x['ok'] for x in results), 'groups': {g: {'cases':sum(x['group']==g for x in results), 'passed':sum(x['group']==g and x['ok'] for x in results)} for g in ('S','F','G','P')}, 'cases':results}
    dump_report('tools/reports/stage5/verify-quests-selftest.json',summary)
    print(json.dumps(summary['groups'], ensure_ascii=False))
    for x in results:
        if not x['ok']: print(json.dumps(x,ensure_ascii=False))
    return 0 if summary['ok'] else 1


if __name__ == '__main__':
    sys.exit(main())
