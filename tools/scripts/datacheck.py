#!/usr/bin/env python3
"""T5 离线数据检查（几秒，不起服）。只读 pack；结论写 tools/reports/t5/datacheck.json。

六项：①自有 JSON/脚本字面 ID 都存在 ②每个材料锁有自然来源（打印「锁 → 来源」）
③进度父子链完整 ④自有 zh_cn 语言键齐全 ⑤关键模组开关 ⑥数值总账（逐条核对已知偏差）。
注册表来自 registry_static.py 的静态快照（jar 变了自动重扫），资源正文现读 jar，pack/kubejs/data 覆盖其上。
动态拼接出的 ID 不查，只查字面量。
"""
import argparse
import json
import math
from datetime import datetime
from zoneinfo import ZoneInfo
from pathlib import Path
import re
import sys
import zipfile
import registry_static
import balance as balance_model
import l10_language
try:
    import tomllib
except ImportError:
    from pip._vendor import tomli as tomllib

# registry_static 不收 Apothic 语言键，10-29 Claude 从 jar zh_cn.json 核实。
APOTHIC_ATTRS = {'apothic_attributes:crit_chance', 'apothic_attributes:mining_speed'}

ROOT = Path(__file__).resolve().parents[2]
ID = re.compile(r'^[a-z0-9_.-]+:[a-z0-9_./-]+$')
TOKEN = re.compile(r'''["'](#?[a-z0-9_.-]+:[a-z0-9_./-]+)["']''')


def read(path):
    return json.loads(path.read_text())


def promotion_issues(cfg):
    """现行十阶的九段晋升结构；注册表引用仍由Check.ref逐物品校验。"""
    positive = lambda n: type(n) is int and n > 0
    stages = cfg.get('stages', [])
    if not isinstance(stages, list):
        stages = []
    promotions = cfg.get('civilization', {}).get('promotions', {})
    if not isinstance(promotions, dict):
        return ['晋升配置须为对象']
    issues, ids = [], set()
    if set(promotions) != {str(n) for n in range(1, 10)}:
        issues.append('现行十阶须完整配置1至9九段晋升，不得缺段或多段')
    for n in range(1, 10):
        target, rule = str(n), promotions.get(str(n), {})
        if not isinstance(rule, dict):
            issues.append('晋升' + target + '须为对象')
            continue
        ident = rule.get('id')
        if not isinstance(ident, str) or not ID.fullmatch(ident) or ident in ids:
            issues.append('晋升' + target + '规则ID缺失、非法或重复')
        else:
            ids.add(ident)
        research = rule.get('research_any', [])
        if (rule.get('enabled') is not True or not isinstance(research, list) or
                len(research) < (2 if n == 1 else 1) or
                any(not isinstance(r, str) or not ID.fullmatch(r) for r in research) or
                len(set(r for r in research if isinstance(r, str))) != len(research) or
                not isinstance(rule.get('trial'), str) or not ID.fullmatch(rule['trial']) or
                not positive(rule.get('coins'))):
            issues.append('晋升' + target + '启用、研究、试炼或金币条件不完整')
        if (type(rule.get('stage')) is not int or rule['stage'] != n or len(stages) <= n or
                not positive(rule.get('level')) or rule['level'] != stages[n]):
            issues.append('晋升' + target + '目标阶位或等级门槛与文明表不一致')
        materials = rule.get('items', [])
        if not isinstance(materials, list) or not materials:
            issues.append('晋升' + target + '材料缺失')
            continue
        item_ids = set()
        for row in materials:
            if not isinstance(row, dict):
                issues.append('晋升' + target + '材料项须为对象')
                continue
            item = row.get('id')
            if not isinstance(item, str) or not ID.fullmatch(item) or item in item_ids:
                issues.append('晋升' + target + '材料ID非法或重复')
            else:
                item_ids.add(item)
            if not positive(row.get('count')):
                issues.append('晋升' + target + '材料数量须为正整数')
    return issues


def strings(obj):
    if isinstance(obj, str):
        yield obj
    elif isinstance(obj, dict):
        for v in obj.values():
            yield from strings(v)
    elif isinstance(obj, list):
        for v in obj:
            yield from strings(v)


def recipe_output(obj):
    values = []
    for key in ('result', 'results', 'output'):
        value = obj.get(key, [])
        for v in value if isinstance(value, list) else [value]:
            if isinstance(v, str):
                values.append(v)
            elif isinstance(v, dict) and (v.get('chance', 1) or 0) > 0:
                values.append(v.get('id', v.get('item', '')))
    return [v for v in values if isinstance(v, str) and ID.fullmatch(v)]


# 资源正文要用到的类型；其余类型只查 ID 是否存在。
CONTENT_KINDS = ('recipe', 'loot_table', 'loot_modifiers', 'advancement', 'worldgen/structure',
                 'worldgen/structure_set', 'worldgen/configured_feature', 'worldgen/placed_feature',
                 'neoforge/biome_modifier')


class Check:
    def __init__(self, root, snapshot, contents=None):
        self.root, self.pack, self.db = root, root / 'pack', snapshot
        self.errors, self.warnings, self.checked, self.locks = [], [], set(), []
        self.reg = {k: set(v) for k, v in snapshot['registries'].items()}
        # 新生魔艺等模组在代码里注册属性，静态快照扫不到（93 对 131）；补真服导出 x4dump 里实体身上出现过的属性。
        x4 = root / 'tools/reports/costaudit/x4dump.json'
        if x4.exists():
            for ent in json.loads(x4.read_text()).get('entity_attributes', []):
                self.reg.setdefault('attributes', set()).update(ent.get('attributes', {}))
        self.tags = {k: {a: set(b) for a, b in v.items()} for k, v in snapshot['tags'].items()}
        if contents is None:
            contents = registry_static.load_resources(CONTENT_KINDS)
        # 内容类型只放解析得出的正文；其他类型只有 ID（值为 None）。
        self.resources = {kind: dict.fromkeys(ids) for kind, ids in snapshot['resources'].items()
                          if kind not in contents}
        self.resources.update({kind: {k: v for k, v in rows.items() if isinstance(v, dict)}
                               for kind, rows in contents.items()})
        self.display_names = set()
        for p in (self.pack / 'kubejs/startup_scripts').glob('*.js'):
            for m in re.finditer(r"event\.create\(['\"]([^'\"]+)['\"]\)([^;]*)", p.read_text()):
                ident = m[1] if ':' in m[1] else 'kubejs:' + m[1]
                self.reg['items'].add(ident)
                if '.displayName(' in m[2]:
                    self.display_names.add(ident)
        self.own = []
        for p in sorted((self.pack / 'kubejs/data').rglob('*.json')):
            rel = p.relative_to(self.pack / 'kubejs/data').parts
            try:
                obj = read(p)
            except (ValueError, OSError) as exc:
                self.fail(str(p), 'JSON 无法解析：' + str(exc)); continue
            self.own.append((p, obj))
            if len(rel) > 2:
                if rel[1] == 'tags':
                    kind = {'item': 'items', 'block': 'blocks', 'worldgen/structure': 'structures'}.get('/'.join(rel[2:-1]))
                    # 支持多层标签路径。
                    for folder, k in [('worldgen/structure', 'structures'), ('worldgen/biome', 'biomes'), ('item', 'items'), ('block', 'blocks')]:
                        tail = '/'.join(rel[2:])
                        if tail.startswith(folder + '/'):
                            name = rel[0] + ':' + tail[len(folder)+1:-5]
                            old = set() if obj.get('replace') else self.tags.setdefault(k, {}).get(name, set())
                            self.tags.setdefault(k, {})[name] = old | {v if isinstance(v, str) else v.get('id', '') for v in obj.get('values', [])}
                else:
                    kind = '/'.join(rel[1:-1])
                    # 资源类型可含子目录，取已知类型的最长前缀。
                    full = '/'.join(rel[1:])
                    for candidate in sorted(set(self.resources) | {'loot_modifiers', 'worldgen/structure', 'worldgen/biome'}, key=len, reverse=True):
                        if full.startswith(candidate + '/'):
                            ident = rel[0] + ':' + full[len(candidate)+1:-5]
                            self.resources.setdefault(candidate, {})[ident] = obj
                            break
        # pack 自建结构与群系和 jar 资源使用同一注册表别名，标签成员也须可解析。
        for resource_kind in ('worldgen/structure', 'worldgen/biome'):
            registry_kind = registry_static.TAG_KINDS[resource_kind]
            self.reg.setdefault(registry_kind, set()).update(self.resources.get(resource_kind, {}))
        self.catalog = read(self.pack / 'kubejs/config/liandong_recipes.json')
        self.recipes = dict(self.resources.get('recipe', {}))
        for ident in self.catalog['removed']:
            self.recipes.pop(ident, None)
        self.recipes.update(self.catalog['recipes'])
        # F21 清退同行故事线：层映射已删；保留空表兼容后面的输出结构。
        self.layers = []

    def fail(self, where, text):
        self.errors.append({'位置': str(where).replace(str(self.root) + '/', ''), '问题': text})

    def ref(self, kind, ident, where):
        if not isinstance(ident, str):
            self.fail(where, f'{kind} 引用不是字符串'); return
        self.checked.add((kind, ident))
        if ident.startswith('#'):
            members = self.tag_members(kind, ident[1:])
            if not members:
                self.fail(where, '标签不存在或没有有效成员：' + ident)
        elif ident not in self.reg.get(kind, set()) and ident not in self.resources.get(kind, {}):
            self.fail(where, f'{kind} 不存在：{ident}')

    def tag_members(self, kind, name, seen=frozenset()):
        if name in seen:
            return set()
        result = set()
        for value in self.tags.get(kind, {}).get(name, set()):
            if value.startswith('#'):
                result |= self.tag_members(kind, value[1:], seen | {name})
            elif value in self.reg.get(kind, set()):
                result.add(value)
        return result

    # 配方里这些字段下的 id 不是物品（如 Ars 法术书的颜色、音效、法术符文）。
    NOT_ITEM_KEYS = ('sound', 'particle', 'particles', 'spell', 'spellData', 'neoforge:conditions')

    def validate_recipe(self, obj, where, top=True):
        if isinstance(obj, list):
            for v in obj: self.validate_recipe(v, where, False)
        elif isinstance(obj, dict):
            typ = obj.get('type', '')
            if top and isinstance(typ, str) and ':' in typ:
                self.ref('recipe_types', typ, where)
            for key, val in obj.items():
                if key in ('item', 'id') and isinstance(val, str) and ID.fullmatch(val):
                    self.ref('fluids' if val in self.reg.get('fluids', set()) else 'items', val, where)
                elif key == 'tag' and isinstance(val, str):
                    self.ref('items', '#' + val, where)
                elif key in ('fluid_tag', 'fluid') and isinstance(val, str):
                    self.ref('fluids', ('#' if key.endswith('tag') else '') + val, where)
                elif key not in self.NOT_ITEM_KEYS and not key.lower().endswith('color'):
                    self.validate_recipe(val, where, False)

    def references(self):
        for ident, obj in self.catalog['recipes'].items():
            self.validate_recipe(obj, ident)
        for layer in self.layers:
            for key, kind in [('boss', 'entities'), ('boss_structure', 'structures'), ('pass_material', 'items'), ('station_reward', 'items')]:
                if layer.get(key): self.ref(kind, layer[key], '层映射/' + key)
            for key in ('station_cost', 'boss_drops'):
                for ident in layer.get(key, {}): self.ref('items', ident, '层映射/' + key)
            for ident in layer.get('loot_tables', []): self.ref('loot_table', ident, '层映射/loot_tables')
        for p, obj in self.own:
            rel = p.relative_to(self.pack / 'kubejs/data').as_posix()
            if '/tags/item/' in rel or '/tags/worldgen/structure/' in rel or '/tags/worldgen/biome/' in rel:
                if '/tags/item/' in rel:
                    kind = 'items'
                elif '/tags/worldgen/biome/' in rel:
                    kind = 'biomes'
                else:
                    kind = 'structures'
                for value in obj.get('values', []):
                    if isinstance(value, str): self.ref(kind, value, p)
                    elif value.get('required', True): self.ref(kind, value['id'], p)
            elif '/recipe/' in rel:
                self.validate_recipe(obj, p)
            elif '/loot_table/' in rel or '/loot_modifiers/' in rel:
                self.loot_refs(obj, p)
        # 字面 ID 的补充扫描：只认注册对象或数据资源；注册声明、材质地址、配方标识不当成物品。
        known = set().union(*self.reg.values(), *(set(v) for v in self.resources.values()), set(self.recipes))
        known |= {k for table in self.tags.values() for k in table}
        # 原版自定义统计（Stats.CUSTOM）不在注册表快照里；T11 收藏与统计脚本直接写这两个 ID。
        known |= {'minecraft:fish_caught', 'minecraft:animals_bred'}
        # 本人研究/晋升/试炼收据由晋升配置声明，属于内部标识，不是注册物品；兼容六至九阶旧 v1 收据。
        level_config = read(self.pack / 'kubejs/config/liandong_level.json')
        civilization = level_config.get('civilization', {})
        internal_promotions = list(civilization.get('promotions', {}).values())
        internal_promotions += [v for k, v in civilization.items()
                                if k.startswith('legacy_promotion_') and isinstance(v, dict)]
        for promotion in internal_promotions:
            known.update(promotion.get('research_any', []))
            for key in ('id', 'trial'):
                if isinstance(promotion.get(key), str):
                    known.add(promotion[key])
        known |= {f'xh_stage{n}:promotion_v1' for n in range(6, 10)}
        # playsound 使用声音事件 ID；铁魔法法术 ID 从其 lang 键读取，不把法术/声音当物品或写进白名单。
        for _, inner, reader in registry_static.iter_files(('assets/',)):
            parts = inner.split('/')
            if len(parts) == 3 and parts[2] == 'sounds.json':
                sounds = registry_static.parse_json(reader())
                if isinstance(sounds, dict): known.update(parts[1] + ':' + key for key in sounds)
            elif inner == 'assets/irons_spellbooks/lang/en_us.json':
                lang_obj = registry_static.parse_json(reader())
                if isinstance(lang_obj, dict):
                    for key in lang_obj:
                        m = re.fullmatch(r'spell\.irons_spellbooks\.([a-z0-9_/-]+)', key)
                        if m:
                            known.add('irons_spellbooks:' + m[1])
        for path in (self.pack / 'kubejs/assets').glob('*/sounds.json'):
            known.update(path.parent.name + ':' + key for key in read(path))
        # Patchouli 外部书目录（pack/patchouli_books/<dir>/book.json）注册为 patchouli:<dir>。
        for book in (self.pack / 'patchouli_books').glob('*/book.json'):
            known.add('patchouli:' + book.parent.name)
        # 原版声音声明在客户端资产对象中，版本 jar 不包含 sounds.json。
        asset_root = self.root / 'tools/client-test/assets'
        for index in (asset_root / 'indexes').glob('*.json'):
            sound_asset = read(index).get('objects', {}).get('minecraft/sounds.json')
            if sound_asset:
                digest = sound_asset['hash']
                path = asset_root / 'objects' / digest[:2] / digest
                if path.exists(): known.update('minecraft:' + key for key in read(path))
        for p in (self.pack / 'kubejs').rglob('*.js'):
            for m in TOKEN.finditer(p.read_text()):
                ident = m[1].lstrip('#')
                if ident in known:
                    self.checked.add(('脚本字面', ident))
                elif any(x in ident for x in (':item/', ':block/', ':textures/', ':tags/', ':loot_table/', ':loot_modifiers/', ':animations/', '.json', '.png')):
                    continue
                elif ident.endswith(('_', '/', '.')):
                    continue  # 拼接前缀，按卡片不查动态 ID
                elif ident.startswith(('liandong:', 'kubejs:')) and any(x in ident for x in ('currency', 'farm', 'economy', 'layer_', 'pages/')):
                    self.warnings.append(f'{p.name}：生成资源标识 {ident}，需会话 B 落盘后校验')
                else:
                    self.fail(p, '未解析的脚本字面 ID：' + ident)

    def loot_refs(self, obj, where):
        if isinstance(obj, list):
            for v in obj: self.loot_refs(v, where)
        elif isinstance(obj, dict):
            typ = obj.get('type')
            if typ == 'minecraft:item': self.ref('items', obj.get('name'), where)
            if typ == 'minecraft:loot_table' and not isinstance(obj.get('value'), dict):
                self.ref('loot_table', obj.get('value', obj.get('name')), where)
            for key, kind in [('loot_table_id', 'loot_table'), ('table', 'loot_table'), ('function', 'loot_functions'), ('condition', 'loot_conditions')]:
                if key in obj: self.ref(kind, obj[key], where)
            if obj.get('function') == 'minecraft:exploration_map':
                self.ref('structures', '#' + obj.get('destination', ''), where)
            for v in obj.values(): self.loot_refs(v, where)

    def advances(self):
        rows = self.resources.get('advancement', {})
        own_ids = set()
        for p, _ in self.own:
            rel = p.relative_to(self.pack / 'kubejs/data').parts
            if len(rel) > 2 and rel[1] == 'advancement':
                own_ids.add(rel[0] + ':' + '/'.join(rel[2:])[:-5])
        if not any(x.startswith('liandong:') for x in own_ids):
            self.fail('自有进度', '没有落盘任何 liandong: 进度（讨伐门等）')
        for ident in own_ids:
            seen, current = set(), ident
            while current in rows:
                if current in seen:
                    self.fail(ident, '进度父子链成环'); break
                seen.add(current)
                parent = rows[current].get('parent')
                if not parent: break
                if parent not in rows:
                    self.fail(ident, '进度父节点不存在：' + parent); break
                current = parent
            obj = rows[ident]
            if not obj.get('criteria'): self.fail(ident, '进度没有触发条件')
            for criterion in obj.get('criteria', {}).values():
                conditions = criterion.get('conditions', {})
                for key in ('item', 'items'):
                    vals = conditions.get(key, [])
                    for val in vals if isinstance(vals, list) else [vals]:
                        if isinstance(val, str): self.ref('items', val, ident)
            icon = obj.get('display', {}).get('icon', {})
            if icon: self.ref('items', icon.get('id', icon.get('item')), ident)

    def language(self):
        generated = l10_language.generated(self.root)
        report = l10_language.audit(self.root, output=generated)
        self.language_summary = {k: report[k] for k in ('上游语言键', '自有显示文字', '生成语言表')}
        for error in report['错误']: self.fail('L10语言', error)
        zh, translated = {}, []
        assets = self.pack / 'kubejs/assets'
        for p in assets.glob('*/lang/zh_cn.json'):
            try: zh.update(read(p))
            except ValueError as exc: self.fail(p, '语言 JSON 无法解析：' + str(exc))
        # 最终资源生成表包含 lang_override；自有进度也会引用这些置顶中文键。
        for ident, table in generated.items():
            if ident.endswith(':lang/zh_cn.json'): zh.update(table)
        for p in assets.glob('*/lang/en_us.json'):
            local = p.with_name('zh_cn.json')
            z = read(local) if local.exists() else {}
            for key in read(p):
                if not z.get(key): self.fail(local, '缺少中文语言键：' + key)
        def walk(obj):
            if isinstance(obj, dict):
                if 'translate' in obj: translated.append(obj['translate'])
                for v in obj.values(): walk(v)
            elif isinstance(obj, list):
                for v in obj: walk(v)
        for _, obj in self.own: walk(obj)
        for p in (self.pack / 'kubejs').rglob('*.js'):
            translated.extend(re.findall(r'''Text\.translate(?:able)?\(['"]([^'"]+)''', p.read_text()))
        for key in set(translated):
            # 仅自有键；模组自带中文由 L8/D8 的全量语言检查负责。
            if key.startswith(('liandong.', 'item.liandong.', 'item.kubejs.')) and not zh.get(key):
                self.fail('语言', '缺少中文语言键：' + key)
        for ident in registry_static.kubejs_items():
            if ident.startswith(('liandong:', 'kubejs:')):
                key = 'item.' + ident.replace(':', '.')
                if ident not in self.display_names and not zh.get(key): self.fail('语言', '物品没有中文名称：' + ident)

    def natural_ore(self, item):
        # 矿石来源必须有 configured -> placed -> 群系注入的引用链；仅文件存在不算。
        blocks = {item} if item in self.reg.get('blocks', set()) else set()
        for name, table in self.resources.get('loot_table', {}).items():
            if ':blocks/' in name and item in set(strings(table)):
                blocks.add(name.replace(':blocks/', ':'))
        configured = self.resources.get('worldgen/configured_feature', {})
        placed = self.resources.get('worldgen/placed_feature', {})
        modifiers = self.resources.get('neoforge/biome_modifier', {})
        for cid, cfg in configured.items():
            if cfg.get('type') not in ('minecraft:ore', 'minecraft:scattered_ore'): continue
            if cfg.get('config', {}).get('size', 0) <= 0: continue
            if not blocks.intersection(strings(cfg)): continue
            for pid, pl in placed.items():
                if pl.get('feature') != cid: continue
                disabled = any(x.get('type') == 'minecraft:count' and x.get('count') == 0 for x in pl.get('placement', []))
                if disabled: continue
                for mid, mod in modifiers.items():
                    if mod.get('type') == 'neoforge:add_features' and pid in set(strings(mod.get('features', []))):
                        return ['矿物生成 ' + cid, '放置 ' + pid, '群系注入 ' + mid]
        return None

    @staticmethod
    def possible(obj):
        for c in obj.get('conditions', []):
            if c.get('condition') == 'minecraft:random_chance' and c.get('chance', 1) <= 0:
                return False
        return True

    def loot_contains(self, obj, item, seen=frozenset()):
        if isinstance(obj, list):
            return any(self.loot_contains(v, item, seen) for v in obj)
        if not isinstance(obj, dict) or not self.possible(obj): return False
        if isinstance(obj.get('rolls'), (int, float)) and obj['rolls'] <= 0: return False
        if obj.get('weight', 1) <= 0: return False
        if any(f.get('function') == 'minecraft:set_count' and isinstance(f.get('count'), (int, float)) and f['count'] <= 0 for f in obj.get('functions', [])):
            return False
        if obj.get('type') == 'minecraft:item' and obj.get('name') == item: return True
        if obj.get('type') == 'minecraft:loot_table':
            name = obj.get('value', obj.get('name'))
            if isinstance(name, dict): return self.loot_contains(name, item, seen)  # 内联表
            if name in seen: return False
            return self.loot_contains(self.resources.get('loot_table', {}).get(name, {}), item, seen | {name})
        return any(self.loot_contains(obj.get(k, []), item, seen) for k in ('pools', 'entries', 'children'))

    def source(self, item, seen=frozenset()):
        if item in seen: return None
        seen = seen | {item}
        ore = self.natural_ore(item)
        if ore: return ore
        for name, table in self.resources.get('loot_table', {}).items():
            if not any(x in name for x in (':entities/', ':chests/')): continue
            if self.loot_contains(table, item):
                return ['自然战利品 ' + name]
        for name, mod in self.resources.get('loot_modifiers', {}).items():
            if mod.get('type') != 'neoforge:add_table': continue
            def target_tables(conditions):
                found = []
                for condition in conditions:
                    if condition.get('condition') == 'neoforge:loot_table_id':
                        found.append(condition.get('loot_table_id'))
                    elif condition.get('condition') == 'minecraft:any_of':
                        found.extend(target_tables(condition.get('terms', [])))
                return found
            targets = target_tables(mod.get('conditions', []))
            if not targets or any(t not in self.resources.get('loot_table', {}) for t in targets): continue
            if not any(':entities/' in t or ':chests/' in t for t in targets): continue
            table = self.resources.get('loot_table', {}).get(mod.get('table'), {})
            if self.possible(mod) and self.loot_contains(table, item): return ['自然战利品 ' + ','.join(targets), '追加表 ' + mod['table']]
        for rid, recipe in self.recipes.items():
            if recipe.get('type') == 'apotheosis:salvaging' and isinstance(recipe.get('input'), dict) and recipe['input'].get('type') == 'apotheosis:affix':
                if any(v.get('stack', {}).get('id') == item and v.get('max_count', 1) > 0
                       for v in recipe.get('outputs', [])):
                    return ['神化回收 ' + rid + '（词缀装备由神化自然掉落，成熟模组行为不验证）']
            if item not in recipe_output(recipe): continue
            # 本段材料的熔炼来源逐级追溯，避免循环配方被误当作自然来源。
            if recipe.get('type') not in ('minecraft:smelting', 'minecraft:blasting'): continue
            ingredient = recipe.get('ingredient', {})
            alternatives = ingredient if isinstance(ingredient, list) else [ingredient]
            for ing in alternatives:
                vals = [ing['item']] if isinstance(ing, dict) and 'item' in ing else self.tag_members('items', ing.get('tag', '')) if isinstance(ing, dict) else []
                for val in vals:
                    path = self.source(val, seen)
                    if path: return ['配方 ' + rid] + path
        return None

    def gates(self):
        materials = set()
        quench = read(self.pack / 'kubejs/config/liandong_quench.json')
        materials.update(step['material'] for step in quench['steps'])
        if len(quench['steps']) != quench['max_level']:
            self.fail('淬炼', 'steps 长度不等于 max_level')
        for item in materials: self.ref('items', item, '淬炼材料')
        # 附魔标签必须按加载顺序合并（含 replace 与嵌套标签），不能只看最后一个 jar。
        enchant_tags = {}
        def merge_tag(ident, obj):
            old = set() if obj.get('replace') else enchant_tags.get(ident, set())
            enchant_tags[ident] = old | {v if isinstance(v, str) else v['id'] for v in obj.get('values', [])}
        for _, inner, reader in registry_static.iter_files(('data/',)):
            parts = inner.split('/')
            if len(parts) > 4 and '/'.join(parts[2:4]) == 'tags/enchantment' and inner.endswith('.json'):
                obj = registry_static.parse_json(reader())
                if isinstance(obj, dict): merge_tag(parts[1] + ':' + '/'.join(parts[4:])[:-5], obj)
        for path, obj in self.own:
            parts = path.relative_to(self.pack / 'kubejs/data').parts
            if len(parts) >= 4 and parts[1:3] == ('tags', 'enchantment'):
                merge_tag(parts[0] + ':' + '/'.join(parts[3:])[:-5], obj)
        def members(name, seen=frozenset()):
            if name in seen: return set()
            result = set()
            for value in enchant_tags.get(name, set()):
                result.update(members(value[1:], seen | {name}) if value.startswith('#') else {value})
            return result
        for ident in quench['enchant'].values():
            ns, name = ident.split(':')
            if not (self.pack / f'kubejs/data/{ns}/enchantment/{name}.json').exists():
                self.fail('淬炼', '附魔 JSON 缺失：' + ident)
            if ident not in members('create_enchantment_industry:printer/deny'):
                self.fail('淬炼', '未禁止打印：' + ident)
            for tag in ('in_enchanting_table', 'non_treasure', 'on_random_loot', 'tradeable', 'treasure'):
                if ident in members('minecraft:' + tag): self.fail('淬炼', '附魔进入原版来源标签 ' + tag + '：' + ident)
        for layer in self.layers:
            if layer.get('pass_material'): materials.add(layer['pass_material'])
            materials.update(layer.get('station_cost', {}))
        for item in sorted(materials):
            path = self.source(item)
            self.locks.append({'材料': item, '来源': path})
            if not path: self.fail('材料锁', '没有可追溯的自然数据来源：' + item)
        # F21：旧铆钉整件清除；精密构件走原版路线，旧配方若回来会挡住原版路线。
        if 'liandong:precision_mechanism' in self.catalog['recipes']:
            self.fail('精密构件', '旧铆钉配方仍在，会挡住原版路线')
        if 'create:sequenced_assembly/precision_mechanism' in self.catalog['removed']:
            self.fail('精密构件', '原版路线仍被移除')
        if 'liandong:cooking_pot' in self.catalog['recipes'] or 'farmersdelight:cooking_pot' in self.catalog['removed']:
            self.fail('厨锅', '仍锁在锌之后，应恢复原配方')

    def switches(self):
        for p in (self.pack / 'config/coldsweat/data').rglob('*deep_cold*'):
            if p.is_file(): self.fail(p, '仍启用深处寒冷；T5 定稿要求移除')
        # 卡片步骤②的“深处寒冷为开”与定稿冲突，以替换表“删除深处寒冷”为准。
        for name in ('mowziesmobs-common.toml', 'coldsweat/main.toml', 'coldsweat/world.toml'):
            # pack 没覆盖的配置，以测试服生成的模组默认配置为准。
            path = self.pack / 'config' / name
            if not path.exists(): path = self.root / 'test-server/config' / name
            raw = path.read_text() if path.exists() else None
            if raw is None: self.fail(name, '没有配置证据'); continue
            cfg = tomllib.loads(raw)
            if name.startswith('mowzie'):
                boss = cfg['mobs']['ferrous_wroughtnaut']
                if not boss['biome_config'].get('biome_tags') and not boss['biome_config'].get('biome_whitelist'):
                    self.fail(name, '铁甲战魂没有允许生成的群系')
                gen = boss['generation_config']
                if gen['height_max'] < gen['height_min']: self.fail(name, '铁甲战魂生成高度区间为空')
                sets = self.resources.get('worldgen/structure_set', {})
                if not any('mowziesmobs:wrought_chamber' in set(strings(v)) for v in sets.values()):
                    self.fail(name, '石屋没有结构集引用')
                biomes = self.resources.get('worldgen/structure', {}).get('mowziesmobs:wrought_chamber', {}).get('biomes', '')
                if not self.tag_members('biomes', biomes.lstrip('#')):
                    self.fail(name, '石屋群系标签没有成员，不会生成：' + biomes)
            elif name.endswith('main.toml'):
                disabled = cfg.get('Misc', {}).get('Disabled Temperature Modifiers', [])
                if any('biome' in v for v in disabled): self.fail(name, '群系温度调节器被禁用')
        scripts = self.pack / 'kubejs/server_scripts'
        for name in ('41_station.js', '42_first_night.js', '44_black_pine.js'):
            if (scripts / name).exists(): self.fail(name, '待归档的旧运行时脚本仍在包内')
        for p in scripts.glob('*.js'):
            if re.search(r'PlayerEvents\s*\.\s*tick\s*\(', p.read_text()): self.fail(p, '仍注册玩家逐 tick 回调')

        # T7：月相概率、血月掉落记号和播报保持一致。
        base = self.pack / 'kubejs/data'
        events = base / 'enhancedcelestials/enhancedcelestials/lunar/event'
        names = {'blood_moon', 'super_blood_moon', 'harvest_moon', 'super_harvest_moon',
                 'blue_moon', 'super_blue_moon', 'super_moon'}
        rows = {p.stem: read(p) for p in events.glob('*.json')}
        if set(rows) != names: self.fail(events, '七个月相事件不齐或有额外事件')
        for name, obj in rows.items():
            chance = obj.get('dimension_chances', {}).get('minecraft:overworld', {}).get('chance')
            if not isinstance(chance, (int, float)) or not 0 <= chance <= 0.3:
                self.fail(events / (name + '.json'), '主世界月相概率缺失或超出 0～0.3')
        marker = 'minecraft:fire_resistance'
        marked = all(any(v.get('mob_effect', {}).get('effect') == marker
                         for v in rows.get(n, {}).get('mob_settings', {}).get('mob_effects', []))
                     for n in ('blood_moon', 'super_blood_moon'))
        gear = read(base / 'liandong/loot_modifiers/blood_moon_gear.json')
        effects = [v['predicate'].get('effects', {}) for v in gear.get('conditions', [])
                   if v.get('condition') == 'minecraft:entity_properties' and v.get('entity') == 'this']
        entries = read(base / 'neoforge/loot_modifiers/global_loot_modifiers.json')['entries']
        if not marked or not any(marker in v for v in effects) or 'liandong:blood_moon_gear' not in entries:
            self.fail(events, '血月记号与掉落条件不一致')
        lang = read(self.pack / 'kubejs/assets/liandong/lang_override/zh_cn.json').get('enhancedcelestials', {})
        # 只查播报有字、提示方式没被改回聊天栏；文字好不好由人判断，不写成规则。
        for n in names:
            if not lang.get('enhancedcelestials.notification.' + n + '.rise'):
                self.fail('月相播报/' + n, '缺升起播报')
            note = rows.get(n, {}).get('text_components', {})
            if note.get('start_notification', {}).get('type') != 'HOT_BAR' or \
               note.get('end_notification', {}).get('type') != 'NONE':
                self.fail(events / (n + '.json'), '升起应为 HOT_BAR、落下应为 NONE')

    # T8：当前 0.19.2 jar 核实的操作输入/输出类型；完整运行时解析仍由 K1 验证。
    SKILL_SOURCES = {'mine_block', 'kill_entity', 'fish_item', 'craft_item', 'criterion'}
    SKILL_OPERATIONS = {
        'mine_block': {'puffish_skills:get_mined_block_state': 'block_state',
                       'puffish_skills:get_tool_item_stack': 'item_stack'},
        'kill_entity': {'puffish_skills:get_dropped_experience': 'number',
                        'puffish_skills:get_killed_living_entity': 'living_entity'},
        'craft_item': {'puffish_skills:get_crafted_item_stack': 'item_stack'},
        'living_entity': {'minecraft:get_max_health': 'number'},
        'block_state': {'puffish_skills:test': 'boolean'},
        'item_stack': {'puffish_skills:test': 'boolean'},
    }

    def skill_operations(self, source, where):
        kind = source.get('type', '').removeprefix('puffish_skills:')
        data = source.get('data', {})
        variables = data.get('variables', {})
        for name, variable in variables.items():
            prototype = kind
            operations = variable.get('operations', [])
            if not operations: self.fail(where, f'变量 {name} 缺少操作链')
            for operation in operations:
                ident = operation.get('type')
                result = self.SKILL_OPERATIONS.get(prototype, {}).get(ident)
                if result is None:
                    self.fail(where, f'变量 {name}：{prototype} 不支持操作 {ident}')
                    break
                if ident == 'puffish_skills:test':
                    fields = {'block', 'state'} if prototype == 'block_state' else {'item', 'nbt', 'components', 'predicates'}
                    extra = set(operation.get('data', {})) - fields
                    if extra: self.fail(where, f'变量 {name} 的条件字段未知：{sorted(extra)}')
                prototype = result
            else:
                if prototype not in {'boolean', 'number'}:
                    self.fail(where, f'变量 {name} 未转换为数字或布尔值：{prototype}')
        expressions = data.get('experience')
        if not isinstance(expressions, (str, list)):
            self.fail(where, '经验缺少表达式'); return
        for expression in strings(expressions):
            unknown = set(re.findall(r'[A-Za-z_][A-Za-z_0-9]*', expression)) - set(variables) - {'min', 'max'}
            if unknown: self.fail(where, '经验表达式引用未知变量/函数：' + '、'.join(sorted(unknown)))

    def skills(self):
        base = self.pack / 'kubejs/data/liandong/puffish_skills'
        config_path = self.pack / 'kubejs/config/liandong_skills.json'
        config = read(config_path)
        registered = read(base / 'config.json')['categories']
        cats = list(config['cats'])
        legacy = config.get('legacy_categories', [])
        if set(registered) != set(cats) | set(legacy) or set(cats) & set(legacy):
            self.fail(config_path, '活跃与迁移分类必须互斥且覆盖注册分类')
        for cat in legacy:
            d = base / 'categories' / cat
            exp = read(d / 'experience.json')
            if read(d / 'category.json').get('unlocked_by_default') is not False or exp.get('sources') != [{'type': 'puffish_skills:mine_block', 'data': {'experience': '0'}}]:
                self.fail(d, '旧分类必须锁定且没有有效经验来源')
        self.skill_config(config, cats, config_path)
        for tag in ('c:ores', 'minecraft:crops'):
            self.ref('blocks', '#' + tag, config_path)
        for cat in cats:
            d = base / 'categories' / cat
            exp_path = d / 'experience.json'
            if not exp_path.exists(): self.fail(d, '缺 experience.json，技能不会因做事涨经验'); continue
            exp, cj = read(exp_path), read(d / 'category.json')
            defs, sk = read(d / 'definitions.json'), read(d / 'skills.json')
            extra = set(exp) - {'level_limit', 'experience_per_level', 'sources', 'reset_on_death'}
            if extra: self.fail(exp_path, '未知字段：' + '、'.join(sorted(extra)))
            if exp.get('level_limit') != config['cats'][cat].get('max_level'):
                self.fail(exp_path, '原生技能上限与配置不一致')
            if exp.get('experience_per_level') != {'type': 'expression', 'data': {'expression': config['cats'][cat].get('curve')}}:
                self.fail(exp_path, '原生升级曲线与配置不一致')
            if exp.get('reset_on_death') is not False: self.fail(exp_path, '死亡不应清空技能经验')
            if not exp.get('sources'): self.fail(exp_path, '没有经验来源')
            for src in exp.get('sources', []):
                kind = src.get('type', '').removeprefix('puffish_skills:')
                if kind not in self.SKILL_SOURCES or src.get('type') != 'puffish_skills:' + kind:
                    self.fail(exp_path, '未用过的来源类型：' + src.get('type', ''))
                self.skill_operations(src, exp_path)
                stack = [src.get('data', {})]
                while stack:
                    node = stack.pop()
                    if isinstance(node, list): stack.extend(node); continue
                    if not isinstance(node, dict): continue
                    for key, kind2 in (('block', 'blocks'), ('item', 'items')):
                        if isinstance(node.get(key), str): self.ref(kind2, node[key], exp_path)
                    stack.extend(node.values())
            if defs or sk: self.fail(d, '自然升级不应保留技能树节点')
            if cj.get('starting_points') != 0 or cj.get('spent_points_limit') != 0:
                self.fail(d, '起始点数与投入上限都必须为 0')
            if cj.get('unlocked_by_default') is not True:
                self.fail(d, '分类必须默认解锁，否则行为不发经验')
            conn = read(d / 'connections.json')
            if any(edges for group in conn.values() for edges in group.values()):
                self.fail(d / 'connections.json', '空技能树不应保留连线')

    def skill_config(self, config, cats, where):
        if config.get('version') != 2: self.fail(where, '双魔法自然升级配置版本必须为 2')
        rows = config.get('cats', {})
        if set(rows) != set(cats): self.fail(where, '奖励分类与 Pufferfish 分类不一致')
        economy_names = read(self.pack / 'kubejs/config/liandong_economy.json').get('skill_names', {})
        if set(economy_names) != set(rows): self.fail(where, '交易端技能分类须与活跃技能一致')
        expected = {
            'combat': 60, 'mining': 60, 'farming': 60, 'fishing': 50,
            'husbandry': 50, 'engineering': 60, 'sorcery': 60, 'spellcraft': 60,
            'cuisine': 50, 'crafting': 50, 'enchanting': 60, 'alchemy': 50,
            'hunting': 50, 'runecrafting': 50, 'dungeoneering': 50, 'foraging': 60,
        }
        if {cat: row.get('max_level') for cat, row in rows.items()} != expected:
            self.fail(where, '技能上限须对应十六系技能表，活跃分类中不得保留旧奥术')
        if config.get('reward_level_caps') != [10, 15, 20, 25, 32, 40, 48, 54, 60, 60] or config.get('legacy_categories') != ['arcane']:
            self.fail(where, '十阶技能收益上限与迁移分类不一致')
        for cat, row in rows.items():
            if row.get('curve') != '50 + 10 * level ^ 2': self.fail(where, cat + ' 经验曲线无效')
            for bonus in row.get('per_level', []) + row.get('per_five', []):
                if bonus.get('attr') not in self.reg.get('attributes', set()) | APOTHIC_ATTRS:
                    self.fail(where, cat + ' 属性不存在：' + str(bonus.get('attr')))
                if bonus.get('op') not in {'add_value', 'add_multiplied_base', 'add_multiplied_total'}:
                    self.fail(where, cat + ' 属性运算无效')
                amount = bonus.get('amount')
                if not isinstance(amount, (int, float)) or not amount > 0:
                    self.fail(where, cat + ' 属性增量必须大于 0')
            bounty = row.get('bounty')
            if bounty is not None:
                if bounty.get('kind') not in {'ores', 'crops'}: self.fail(where, cat + ' 丰收类型无效')
                chance = bounty.get('chance')
                if not isinstance(chance, (int, float)) or not 0 < chance * max(config.get('reward_level_caps', [20])) <= 1:
                    self.fail(where, cat + ' 满级丰收概率必须在 0 到 100% 之间')

    def level(self):
        """G4：逐项来源/方向/属性/迁移配置；预算可达由G3/G11核，不设虚构终点。"""
        path = self.pack / 'kubejs/config/liandong_level.json'
        cfg = read(path)
        if cfg.get('schema') != 2:
            return self.level_v1()
        positive = lambda n: type(n) is int and n > 0
        dirs = set(cfg.get('directions', {}))
        if dirs != {'combat', 'magic', 'engineering', 'agriculture', 'exploration'}:
            self.fail(path, '必须有五方向')
        if cfg.get('xp_curve') != {'first': 200, 'step': 1} or cfg.get('max_level') != 300 or cfg.get('direction_xp_per_level') != 200:
            self.fail(path, 'XH4节奏候选应从200经验起，每级成本增加1；方向200经验一级')
        curve = cfg.get('xp_curve', {})
        def required_xp(level):
            count = level - 1
            return count * curve.get('first', 0) + curve.get('step', 0) * count * (count - 1) // 2
        if cfg.get('xp_per_level') != 100:
            self.fail(path, '历史迁移审计的100刻度须保留')
        if cfg.get('stages') != [1, 8, 22, 42, 68, 98, 132, 168, 205, 240]:
            self.fail(path, '十阶门槛与23b第3节不一致')
        if cfg.get('stage_names') != ['安身', '开拓', '精工', '启灵', '远征', '御能', '破界', '化境', '登极', '薪传']:
            self.fail(path, '十阶名称与22第3.1节不一致')
        civilization = cfg.get('civilization', {})
        if civilization.get('version') != 1 or civilization.get('legacy_stages') != [0, 10, 30, 60, 100, 150, 220, 300]:
            self.fail(path, '新版阶位版本或旧阶审计表错误')
        details = civilization.get('details', [])
        if len(details) != 10 or any(not all(r.get(k) for k in ('technology', 'magic', 'adventure', 'learn', 'growth', 'content', 'loop')) for r in details):
            self.fail(path, '十阶能力与机制验收标准缺项')
        promotions = civilization.get('promotions', {})
        for issue in promotion_issues(cfg):
            self.fail(path, issue)
        if not isinstance(promotions, dict):
            promotions = {}
        if isinstance(promotions, dict):
            for promotion in promotions.values():
                if not isinstance(promotion, dict) or not isinstance(promotion.get('items'), list):
                    continue
                branches = promotion.get('items_by_research', {})
                if branches and set(branches) != set(promotion.get('research_any', [])):
                    self.fail(path, '晋升分支材料与研究路线不一致')
                rows = list(promotion['items']) + [row for branch in branches.values() for row in branch]
                for row in rows:
                    if isinstance(row, dict):
                        self.ref('items', row.get('id'), path)
                        alternatives = row.get('alternatives', [])
                        if alternatives and (not isinstance(alternatives, list) or any(not isinstance(v, str) for v in alternatives) or len(set(alternatives)) != len(alternatives) or row.get('id') not in alternatives):
                            self.fail(path, '晋升替代材料列表无效')
                        if isinstance(alternatives, list):
                            for alternative in alternatives:
                                if isinstance(alternative, str): self.ref('items', alternative, path)
                        if not positive(row.get('count')): self.fail(path, '晋升材料数量须为正整数')
        if [promotions.get(str(i), {}).get('coins') for i in range(1, 10)] != [80, 200, 400, 600, 900, 1400, 2000, 2800, 4000]:
            self.fail(path, '十阶晋升费用与23b第3节不一致')
        expected_materials = {
            1: {'minecraft:iron_ingot': 12, 'minecraft:copper_ingot': 12},
            2: {'create:iron_sheet': 8, 'create:copper_sheet': 8, 'irons_spellbooks:arcane_essence': 8},
            3: {'create:brass_ingot': 8, 'minecraft:quartz': 16, 'irons_spellbooks:magic_cloth': 4},
            4: {'kubejs:sealed_component': 4, 'createaddition:copper_wire': 16, 'undergarden:cloggrum_ingot': 6, 'minecraft:ender_pearl': 4},
            5: {'mekanism:ingot_steel': 12, 'mekanism:alloy_infused': 8, 'create:precision_mechanism': 2},
            6: {'mekanism:alloy_reinforced': 8, 'ae2:fluix_crystal': 12, 'born_in_chaos_v1:dark_metal_ingot': 4},
            7: {'mekanism:elite_control_circuit': 4, 'irons_spellbooks:arcane_ingot': 4, 'minecraft:shulker_shell': 4},
            8: {'kubejs:resonant_mechanism': 4, 'mekanism:alloy_atomic': 8, 'irons_spellbooks:legendary_ink': 2},
            9: {'mekanism:ultimate_control_circuit': 4, 'ae2:cell_component_256k': 1}
        }
        for stage, expected in expected_materials.items():
            r = promotions.get(str(stage), {})
            actual = {row.get('id'): row.get('count') for row in r.get('items', []) if isinstance(row, dict)}
            if any(actual.get(item) != count for item, count in expected.items()):
                self.fail(path, '第%d段晋升核心材料尚未对齐23b' % stage)
            if len(r.get('research_any', [])) < 2:
                self.fail(path, '第%d段晋升尚未配置双研究路线' % stage)
            if not civilization.get('legacy_promotion_' + str(stage)):
                self.fail(path, '第%d段缺旧付款规则保留' % stage)
        if [promotions.get(str(i), {}).get('trial_criteria', {}).get('kills') for i in range(1, 7)] != [5, 8, 8, 10, 10, 8]:
            self.fail(path, '一区至六区试炼击退数量尚未对齐23b')
        if promotions.get('8', {}).get('trial') == promotions.get('9', {}).get('trial'):
            self.fail(path, '十阶试炼不能复用九阶龙战')
        # 首次研究经验仍只对应旧两条首晋路线，不把新增研究变成经验补级。
        rule = promotions.get('1', {})
        skills = read(self.pack / 'kubejs/config/liandong_skills.json')['cats']
        cols = read(self.pack / 'kubejs/config/liandong_collections.json')['collections']
        skill_dirs = cfg.get('skill_directions', {})
        mastery_dirs = cfg.get('sources', {}).get('skills', {}).get('mastery', {}).get('new_categories', {})
        if set(skill_dirs) & set(mastery_dirs) or (set(skill_dirs) | set(mastery_dirs)) != set(skills):
            self.fail(path, '技能方向映射缺项或多项')
        if set(mastery_dirs.values()) - dirs:
            self.fail(path, 'mastery.new_categories出现未知方向')
        if set(cfg.get('collection_directions', {})) != {c['id'] for c in cols}:
            self.fail(path, '收藏方向必须对应已实现收藏，不得把计划收藏计入')
        for key in ('skill_directions', 'collection_directions'):
            if set(cfg.get(key, {}).values()) - dirs:
                self.fail(path, key + '出现未知方向')
        skill_prices = cfg.get('sources', {}).get('skills', {}).get('levels', [])
        collection_prices = cfg.get('sources', {}).get('collections', {}).get('tiers', [])
        implemented = cfg.get('sources', {}).get('skills', {}).get('implemented_level_limit', 0)
        if implemented != 20 or len(skill_prices) != max(row['max_level'] for row in skills.values()) or any(not positive(v) for v in skill_prices[:implemented]) or skill_prices[:implemented] != sorted(skill_prices[:implemented]) or any(v is not None for v in skill_prices[implemented:]):
            self.fail(path, '技能奖励表须覆盖设计上限，首段20项正数递增，后段未实现须空值')
        if collection_prices != [20, 60, 120, 60, 50]:
            self.fail(path, '收藏奖励须与23b前重后轻预算一致')
        mastery = cfg['sources']['skills']['mastery']
        late = mastery['late_xp_per_level']
        caps = {'skills': sum(sum(skill_prices[:min(20, skills[k]['max_level'])]) + max(0, skills[k]['max_level'] - 20) * late for k in skill_dirs) +
                sum(min(20, skills[k]['max_level']) * mastery['new_early_xp_per_level'] + max(0, skills[k]['max_level'] - 20) * late for k in mastery_dirs),
                'collections': len(cols) * sum(collection_prices)}
        seen = set()
        for source, registry in (('bosses', 'entities'), ('gates', 'advancement')):
            caps[source] = 0
            for r in cfg.get(source, []):
                ident = r.get('id')
                if ident in seen: self.fail(path, '重复来源ID：' + str(ident))
                seen.add(ident)
                if registry == 'entities': self.ref(registry, ident, path)
                elif ident not in self.resources.get('advancement', {}): self.fail(path, '讨伐进度不存在：' + str(ident))
                if r.get('direction') not in dirs or not positive(r.get('xp')): self.fail(path, '来源方向或经验无效：' + str(ident))
                if source == 'bosses' and (type(r.get('source_stage')) is not int or not 0 <= r['source_stage'] < len(cfg['stages'])):
                    self.fail(path, '首领缺新版来源阶：' + str(ident))
                caps[source] += r.get('xp', 0)
        if caps['bosses'] + caps['gates'] != 14000 or len(cfg.get('bosses', [])) != 27:
            self.fail(path, '首领与讨伐门经验预算须为14000，首领须有27种')
        for ident, a in cfg.get('awards', {}).items():
            if not ID.fullmatch(ident) or a.get('direction') not in dirs or not positive(a.get('xp')):
                self.fail(path, '额外经验条目无效：' + str(ident))
            if a.get('source') not in {'milestones','exploration','world_tiers','museum','commissions','research','trial'}: self.fail(path, '额外经验来源无效：' + str(ident))
            if (a.get('period') == 'week') != (a.get('source') == 'commissions') or a.get('period') not in {'once', 'week'}:
                self.fail(path, '仅委托能周期给经验：' + str(ident))
        journey_path = self.pack / cfg.get('journey', 'kubejs/config/liandong_journey.json')
        journey = read(journey_path)
        if journey.get('schema') != 1: self.fail(journey_path, '里程碑配置版本必须1')
        counts, staged, locations = {}, {}, set()
        caps.update(milestones=0, exploration=0)
        for r in journey.get('advancements', []):
            ident, source, stage = r.get('id'), r.get('source'), r.get('stage')
            where = str(journey_path) + '/' + str(ident)
            if not isinstance(ident, str) or not ID.fullmatch(ident) or ident in seen:
                self.fail(where, '进度来源ID无效或重复'); continue
            seen.add(ident)
            if source not in ('milestones', 'exploration') or type(stage) is not int or stage not in (0, 1, 2):
                self.fail(where, '首批仅里程碑/探索及建议阶0–2'); continue
            expected = (2, 10, 30)[stage] if source == 'exploration' else (3, 8, 15)[stage]
            if type(r.get('xp')) is not int or r['xp'] != expected or r.get('direction') not in dirs or not r.get('name'):
                self.fail(where, '来源名称/单价/方向无效')
            if source == 'exploration' and r.get('direction') != 'exploration': self.fail(where, '首达必须计探索方向')
            counts[source, stage] = counts.get((source, stage), 0) + 1
            staged[source, stage] = staged.get((source, stage), 0) + r.get('xp', 0)
            caps[source] += r.get('xp', 0)
            self.ref('advancement', ident, where)
            adv = self.resources.get('advancement', {}).get(ident, {})
            criteria = adv.get('criteria', {})
            triggers = {c.get('trigger') for c in criteria.values()}
            if not adv.get('display') or not criteria or 'minecraft:impossible' in triggers:
                self.fail(where, '来源必须有可触发的显示进度')
            if not ident.startswith('liandong:journey/'): continue
            display = adv.get('display', {})
            if display.get('title') != r['name'] or ('+' + str(r['xp']) + ' 角色经验') not in display.get('description', ''):
                self.fail(where, '自有展示与来源名称/经验不一致')
            if adv.get('rewards'): self.fail(where, '自有进度不得再发原版奖励或调用函数重复给分')
            if adv.get('requirements') != [list(criteria)]: self.fail(where, '自有变体必须同一OR组，只完成一次')
            for c in criteria.values():
                trigger, cond = c.get('trigger'), c.get('conditions', {})
                if trigger == 'minecraft:inventory_changed' and source == 'milestones':
                    items = cond.get('items', [])
                    if not items: self.fail(where, '获得物品判定缺目标')
                    for item in items:
                        vals = item.get('items', [])
                        for val in vals if isinstance(vals, list) else [vals]: self.ref('items', val, where)
                elif trigger == 'minecraft:placed_block' and source == 'milestones':
                    predicates = cond.get('location', [])
                    if not predicates: self.fail(where, '放置判定缺目标')
                    for predicate in predicates:
                        if predicate.get('condition') != 'minecraft:block_state_property': self.fail(where, '放置谓词类型不符')
                        self.ref('blocks', predicate.get('block'), where)
                elif trigger == 'minecraft:location' and source == 'exploration':
                    players = cond.get('player', [])
                    if not players: self.fail(where, '地点判定缺玩家位置')
                    for player in players:
                        loc = player.get('predicate', {}).get('location', {})
                        if player.get('condition') != 'minecraft:entity_properties' or player.get('entity') != 'this' or len(loc) != 1 or not set(loc) <= {'biomes', 'structures'}:
                            self.fail(where, '地点谓词格式不符'); continue
                        kind, target = next(iter(loc.items()))
                        self.ref('worldgen/biome' if kind == 'biomes' else 'worldgen/structure', target, where)
                        if (kind, target) in locations: self.fail(where, '同一地点重复登记：' + str(target))
                        locations.add((kind, target))
                else: self.fail(where, '自有进度只允许对应来源的获得/放置/首达触发器')
        # G7c 起探索可在 G7a 的 100 条之上加结构首达，总条数上限见 05 规划的 240。
        for source, expected_counts in (('milestones', (30, 60, 70)), ('exploration', (20, 32, 48))):
            got = tuple(counts.get((source, s), 0) for s in range(3))
            if got != expected_counts and not (source == 'exploration' and sum(got) <= 240 and all(g >= e for g, e in zip(got, expected_counts))):
                self.fail(journey_path, '首批分阶条数与G7a不一致：' + source)
        for award in cfg.get('awards', {}).values():
            if award.get('period') == 'once':
                source = award['source']
                caps[source] = caps.get(source, 0) + award['xp']
        if cfg.get('weekly_cap') != 700: self.fail(path, '重复来源每周软额度必须700')
        growth = cfg.get('growth', {})
        if growth.get('version') != 2 or growth.get('milestone_cap') != 104351 or growth.get('activity_cap') != 18000 or growth.get('soft_rate_denominator') != 5:
            self.fail(path, '综合经验两池预算或软递减系数不符合23b')
        if growth.get('milestone_cap', 0) + growth.get('activity_cap', 0) < required_xp(cfg['max_level']):
            self.fail(path, '综合经验池必须覆盖1至300级累计经验')
        if sum(caps.values()) + growth.get('activity_cap', 0) < required_xp(cfg['max_level']):
            self.fail(path, '当前来源标价不足以覆盖满级')
        if sum(v for k, v in caps.items() if k != 'collections') + growth.get('activity_cap', 0) < required_xp(240):
            self.fail(path, '不依赖风物收藏时，当前来源不足以到达十阶等级')
        if growth.get('previous_pricing') != {'xp_per_level': 100, 'max_xp': 29900, 'skill_per': 30, 'collection_tiers': [10, 14, 22, 34, 46], 'milestones': [25, 35, 45], 'exploration': 38, 'research': 100, 'milestone_cap': 23920, 'activity_cap': 5980, 'museum': 13}:
            self.fail(path, '旧价格审计必须固定，不能套用新曲线')
        research = cfg.get('awards', {}).get(growth.get('research_award'), {})
        if research.get('source') != 'research' or research.get('period') != 'once' or research.get('xp') != growth.get('research_xp'):
            self.fail(path, '首次研究必须独立来源且一次性去重')
        all_research = {r for p in promotions.values() if isinstance(p, dict) for r in p.get('research_any', [])}
        if not all_research <= set(growth.get('research_directions', {})) or set(growth.get('research_directions', {}).values()) - dirs:
            self.fail(path, '真实研究路线的经验方向缺项')
        rewards = cfg.get('rewards', [])
        if [r.get('level') for r in rewards] != list(range(10, 101, 10)): self.fail(path, '旧10–100领奖档必须保留')
        repeat = cfg.get('repeat_reward', {})
        if repeat.get('from') != 110 or repeat.get('every') != 10: self.fail(path, '110起每10级接续奖励')
        for r in rewards + [repeat]:
            if not r.get('items'): self.fail(path, '等级奖励为空')
            for it in r.get('items', []):
                self.ref('items', it.get('id'), path)
                if not positive(it.get('count')): self.fail(path, '奖励数量必须为正整数')
        for b in cfg.get('attributes', []):
            self.ref('attributes', b.get('attr'), path)
            if not positive(b.get('every')) or b.get('op') not in {'add_value','add_multiplied_base'} or not isinstance(b.get('amount'), (int,float)) or b['amount'] <= 0:
                self.fail(path, '角色属性步长/运算无效')
        migration = read(self.root / 'pack' / cfg['migration']['snapshot'])
        if migration.get('version') != 2: self.fail(path, '迁移版本必须2')
        for pid, row in migration.get('players', {}).items():
            if not re.fullmatch(r'[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}', pid): self.fail(path, '迁移UUID无效')
            if type(row.get('old_level')) is not int or row['old_level'] < 0: self.fail(path, '迁移旧等级无效')
            if type(row.get('stage_floor')) is not int or not 0 <= row['stage_floor'] <= 7: self.fail(path, '阶段保留值无效')
            if set(row.get('dir_floor', {})) != dirs or any(type(x) is not int or x < 0 for x in row.get('dir_floor', {}).values()): self.fail(path, '方向使用权保留值无效')
        if not migration.get('ready'): self.warnings.append('G4迁移快照尚未就绪，禁止发布；静态检查不代表可迁移')
        self.level_summary = {'配置版本': 2, '逐级经验曲线': curve, '满级累计': required_xp(cfg['max_level']), '起点': 1, '终点': cfg['max_level'], '里程碑池': growth['milestone_cap'], '行为交付池': growth['activity_cap'], '当前实现来源满额': caps,
                              '当前实现一次性经验': sum(caps.values()), '奖励档数': len(rewards),
                              '周软额度': cfg['weekly_cap'], '迁移就绪': bool(migration.get('ready')),
                              '首批进度': {source: [{'建议阶': s, '条数': counts.get((source, s), 0), '经验': staged.get((source, s), 0)} for s in range(3)] for source in ('milestones', 'exploration')},
                              '说明': '来源标价保留历史审计，实际综合经验受两池与总量限制；真实研究归XH7，未来来源保持待验证'}

    def level_v1(self):
        """T14：奖励与来源完整、进度存在，现有系统总经验足以到达终点。"""
        path = self.pack / 'kubejs/config/liandong_level.json'
        cfg = read(path)
        required = {'xp_per_level', 'max_level', 'sources', 'gate_advancements', 'rewards', 'broadcast_levels'}
        if required - cfg.keys(): self.fail(path, '等级配置缺键：' + '、'.join(sorted(required - cfg.keys())))
        positive = lambda n: type(n) is int and n > 0
        for key in ('xp_per_level', 'max_level'):
            if not positive(cfg.get(key)): self.fail(path, key + ' 必须是正整数')
        sources = cfg.get('sources', {})
        keys = ('skills', 'collections', 'bosses', 'gates')
        if set(sources) != set(keys): self.fail(path, '来源必须是技能、收藏、首领、讨伐门四项')
        for key in keys:
            row = sources.get(key, {})
            if not row.get('name') or not row.get('how') or not positive(row.get('per')):
                self.fail(path, '来源缺中文名称、提示或正整数经验：' + key)
        levels = []
        for reward in cfg.get('rewards', []):
            lv = reward.get('level')
            if not positive(lv) or lv > cfg.get('max_level', 0) or (levels and lv <= levels[-1]):
                self.fail(path, '奖励档位必须递增且处于1–max_level'); continue
            levels.append(lv)
            if not reward.get('items'): self.fail(path, '奖励档位没有物品：' + str(lv))
            for item in reward.get('items', []):
                self.ref('items', item.get('id'), path)
                if not positive(item.get('count')): self.fail(path, '奖励数量必须是正整数')
        if positive(cfg.get('max_level')) and levels != list(range(10, cfg['max_level'] + 1, 10)):
            self.fail(path, '每10级必须有一档奖励')
        gates = cfg.get('gate_advancements', [])
        if not gates or len(gates) != len(set(gates)): self.fail(path, '门进度为空或重复')
        for ident in gates:
            if not isinstance(ident, str) or not ID.fullmatch(ident):
                self.fail(path, '无效门进度ID：' + str(ident)); continue
            namespace, tail = ident.split(':')
            if not (self.pack / 'kubejs/data' / namespace / 'advancement' / (tail + '.json')).is_file():
                self.warnings.append('T14 等待T16门进度落盘：' + ident)
        for lv in cfg.get('broadcast_levels', []):
            if not positive(lv) or lv > cfg.get('max_level', 0): self.fail(path, '播报档位越界')
        skills = read(self.pack / 'kubejs/config/liandong_skills.json')
        collections = read(self.pack / 'kubejs/config/liandong_collections.json')
        menu = read(self.pack / 'kubejs/config/liandong_menu.json')
        counts = {'skills': len(skills['cats']) * 20,
                  'collections': sum(len(c['tiers']) for c in collections['collections']),
                  'bosses': len(menu['bosses']), 'gates': len(gates)}
        caps = {k: counts[k] * sources.get(k, {}).get('per', 0) for k in keys}
        total = sum(caps.values())
        needed = cfg.get('max_level', 0) * cfg.get('xp_per_level', 0)
        if total < needed: self.fail(path, '满额经验不足以满级：%s < %s' % (total, needed))
        self.level_summary = {'来源满额': caps, '满额经验': total, '终点所需': needed, '奖励档数': len(levels),
                              '门进度数': len(gates)}

    def collections(self):
        """T11 收藏：方块/实体/物品引用、5 档门槛、上交物品不在商店可买清单、里程碑满点。"""
        path = self.pack / 'kubejs/config/liandong_collections.json'
        config = read(path)
        skills = set(config.get('skill_names', {}))
        if len(config.get('tier_names', [])) != 5:
            self.fail(path, 'tier_names 必须是 5 档')
        rows = config.get('collections', [])
        ids = set()
        for c in rows:
            where = str(path) + '/' + str(c.get('id'))
            if c.get('id') in ids: self.fail(where, '收藏 id 重复')
            ids.add(c.get('id'))
            if c.get('skill') not in skills: self.fail(where, '技能系不存在：' + str(c.get('skill')))
            self.ref('items', c.get('icon'), where)
            kind, targets = c.get('kind'), c.get('targets') or []
            if not targets: self.fail(where, '没有 targets')
            if kind in ('mined', 'harvest'):
                for t in targets: self.ref('blocks', t, where)
            elif kind == 'killed':
                for t in targets: self.ref('entities', t, where)
            elif kind == 'custom':
                for t in targets:
                    if t not in ('minecraft:fish_caught', 'minecraft:animals_bred'):
                        self.fail(where, '自定义统计只允许 fish_caught/animals_bred：' + str(t))
            elif kind == 'deposit':
                for t in targets: self.ref('items', t, where)
            else:
                self.fail(where, '未知 kind：' + str(kind))
            if kind == 'harvest' and type(c.get('age')) is not int:
                self.fail(where, 'harvest 必须有整数 age（长熟的值）')
            tiers = c.get('tiers') or []
            if len(tiers) != 5:
                self.fail(where, 'tiers 必须是 5 档')
            elif any(type(v) is not int or v <= 0 for v in tiers) or any(tiers[i] >= tiers[i + 1] for i in range(4)):
                self.fail(where, 'tiers 必须是 5 个严格递增的正整数')
        rewards = config.get('tier_rewards') or []
        if len(rewards) != 5: self.fail(path, 'tier_rewards 必须是 5 档')
        for r in rewards:
            if type(r.get('coins')) is not int or r['coins'] < 0: self.fail(path, 'tier_rewards.coins 必须是非负整数')
            if type(r.get('xp')) is not int or r['xp'] < 0: self.fail(path, 'tier_rewards.xp 必须是非负整数')
            for it in r.get('items') or []: self.ref('items', it.get('id'), path)
        milestones = config.get('milestones') or []
        points = [m.get('points') for m in milestones]
        if not milestones: self.fail(path, '没有里程碑')
        if any(type(v) is not int or v <= 0 for v in points):
            self.fail(path, '里程碑点数必须是正整数')
        elif any(points[i] >= points[i + 1] for i in range(len(points) - 1)):
            self.fail(path, '里程碑点数必须严格递增')
        if points and points[-1] != 5 * len(rows):
            self.fail(path, '里程碑最大点数必须等于 5×收藏数：%s ≠ 5×%s' % (points[-1], len(rows)))
        for m in milestones:
            for it in m.get('items') or []: self.ref('items', it.get('id'), path)
        econ = read(self.pack / 'kubejs/config/liandong_economy.json')
        shops = {row.get('item') for row in (econ.get('system', {}).get('buy') or {}).values()}
        shops |= {row.get('item') for row in (econ.get('goods') or {}).values()}
        shops |= {g.get('item') for isle in (econ.get('island') or {}).values() for g in (isle.get('goods') or {}).values()}
        for c in rows:
            if c.get('kind') != 'deposit': continue
            for t in c.get('targets') or []:
                if t in shops:
                    self.fail(str(path) + '/' + str(c.get('id')), '上交物品不得出现在系统商店可买清单：' + str(t))
        self.collections_summary = {'收藏': len(rows), '上交': sum(1 for c in rows if c.get('kind') == 'deposit'),
                                    '满点': points[-1] if points else 0}

    @staticmethod
    def market_settings(system):
        k, mult, count = (system.get(n) for n in ('market_k', 'featured_mult', 'featured_count'))
        number = lambda v: type(v) in (int, float) and math.isfinite(v)
        return (number(k) and k > 0 and number(mult) and 1 <= mult <= 2
                and type(count) is int and count == 3 and len(system.get('sell') or {}) >= count)

    @staticmethod
    def market_featured(system, day):
        # 与20_economy.js的LocalDate.toEpochDay一致，跨月跨年也逐日轮换。
        value = (datetime.fromisoformat(day).date() - datetime(1970, 1, 1).date()).days
        keys, result = sorted(system['sell']), []
        start = value % len(keys)
        for offset in (0, 7, 13)[:system['featured_count']]:
            at = (start + offset) % len(keys)
            while keys[at] in result:
                at = (at + 1) % len(keys)
            result.append(keys[at])
        return result

    @staticmethod
    def market_limit(pay, mult, k):
        # JS Math.round 对正数等于 floor(x + 0.5)，不可用 Python 的银行家舍入。
        n = max(0, math.floor(2 * pay * mult * k - k) + 1)
        if n > 1000000:
            raise ValueError('收购软上限批数超过百万，请检查市场配置')
        return n, sum(math.floor(pay * mult * k / (k + sold) + 0.5) for sold in range(n))

    def economy_flow(self):
        """T15：全服收购随价格衰减，订单仍按个人限额；展示当日与最贵三样的软上限。"""
        self.flow_summary = {}
        econ_path = self.pack / 'kubejs/config/liandong_economy.json'
        quench_path = self.pack / 'kubejs/config/liandong_quench.json'
        econ, quench = read(econ_path), read(quench_path)
        collections = read(self.pack / 'kubejs/config/liandong_collections.json')
        system = econ.get('system') or {}
        sells, buys, orders = system.get('sell') or {}, system.get('buy') or {}, econ.get('orders') or {}
        daily = max([econ.get('daily_copper', 0)] + [t.get('daily_copper', 0) for t in econ.get('quota_tiers', [])])
        cents = lambda value: type(value) is int and value > 0
        if not cents(daily) or not self.market_settings(system):
            self.fail(econ_path, '订单 daily_copper 或市场三项配置无效')
            return
        mult, k = system['featured_mult'], system['market_k']
        order_unit = {o.get('item'): o['pay'] / o['count'] for o in orders.values()
                      if cents(o.get('pay')) and cents(o.get('count'))}
        for key, row in sells.items():
            unit = order_unit.get(row.get('item'))
            if unit is not None and cents(row.get('count')) and cents(row.get('pay')):
                if max(row['pay'] * mult, math.floor(row['pay'] * mult + 0.5)) / row['count'] >= unit:
                    self.fail(str(econ_path) + '/system.sell.' + key, '今日高价单价不低于订单单价：' + row['item'])
        fees = [step.get('fee') for step in (quench.get('steps') or [])]
        if len(fees) != quench.get('max_level'):
            self.fail(quench_path, '手续费档数必须等于 max_level')
        if any(not cents(f) for f in fees):
            self.fail(quench_path, '每一档都要正整数 fee')
        elif any(fees[i] >= fees[i + 1] for i in range(len(fees) - 1)):
            self.fail(quench_path, 'fee 必须逐档递增')
        if not all(cents(row.get('pay')) and cents(row.get('count')) for row in sells.values()):
            self.fail(econ_path, '收购 pay/count 必须是正整数')
            return
        today = datetime.now(ZoneInfo('Asia/Shanghai')).date().isoformat()
        featured = self.market_featured(system, today)
        limits = {}
        try:
            for key, row in sells.items():
                normal = self.market_limit(row['pay'], 1, k)
                high = self.market_limit(row['pay'], mult, k)
                limits[key] = {'normal': normal, 'high': high, 'today': high if key in featured else normal}
        except ValueError as exc:
            self.fail(econ_path, str(exc)); return
        cap = sum(row['today'][1] for row in limits.values())
        normal_cap = sum(row['normal'][1] for row in limits.values())
        worst = normal_cap + sum(sorted((row['high'][1] - row['normal'][1] for row in limits.values()), reverse=True)[:system['featured_count']])
        rewards = collections.get('tier_rewards') or []
        kinds = collections.get('collections') or []
        col_coins = sum(r.get('coins', 0) for r in rewards) * len(kinds)
        fee_total = sum(f for f in fees if cents(f))
        rows = [('淬炼全成功最低手续费 +1→+' + str(quench.get('max_level')) + '（非期望，失败掉级另计）', fee_total)]
        for key, label in (('reset_cost', '重置一项技能'), ('study_cost', '研习一点技能')):
            if cents(econ.get(key)): rows.append((label, econ[key]))
        for g in buys.values():
            if cents(g.get('cost')): rows.append(('买 ' + g['name'] + ' ×' + str(g['count']), g['cost']))
        lines = ['# 钱流水账（T15）', '',
                 '由 `tools/scripts/datacheck.py` 按配置推算，不代表实测收入或好玩已验证。', '',
                 '| 收入来源 | 铜 | 口径 |', '|---|---|---|',
                 f'| 每人订单日限额 | {daily} | 个人；订单不受市场影响 |',
                 f'| 当日收购软上限 | {cap} | 全服共用；22 样全部从卖量 0 售至拒收 |',
                 f'| 任意三样高价的保守上界 | {worst} | 取涨幅最大的三样；不保证某日期恰好选中 |',
                 f'| 一次性收藏铜币 | {col_coins} | {len(kinds)} 种 × {len(rewards)} 档 |', '',
                 '全服收购不能算成每人固定日收入；已有卖量、材料获取、其他玩家竞争都会降低实际收入。', '',
                 '| 去处 | 花费（铜） |', '|---|---|']
        lines += [f'| {name} | {cost} |' for name, cost in rows]
        lines += ['', '## 收购软上限', '',
                  f'上海日期 {today}；K={k}，今日高价倍率 {mult}，共 {system["featured_count"]} 样。',
                  '今日高价：' + '、'.join(sells[key]['name'] for key in featured) + '。',
                  '每批成交前报价，按四舍五入计铜；每天卖量减半，价格按公式回升，超过软上限报价为 0 时拒收。', '',
                  '| 物品 | 每批个数 | 普通日批数/铜 | 高价日批数/铜 | 当日批数/铜 |', '|---|---|---|---|---|']
        for key, row in sells.items():
            v = limits[key]
            pair = lambda x: str(x[0]) + '/' + str(x[1])
            lines.append('| ' + row['name'] + ' | ' + str(row['count']) + ' | ' + ' | '.join(pair(v[t]) for t in ('normal', 'high', 'today')) + ' |')
        lines += [f'| 合计 | — | {normal_cap} 铜 | 不把全品同时高价相加 | {cap} 铜 |', '',
                  '这是从空市场算的单日耗尽量，不能视为次日能再次全额获得；次日承接一半历史卖量。', '',
                  '## 大额支出', '']
        gate_dir = self.pack / 'kubejs/data/liandong/recipe/gateways'
        gates = [gate_dir / 'deep.json'] + sorted(gate_dir.glob('boss_*.json'))
        present = [p for p in gates if p.is_file()]
        if not present:
            lines.append('待 T16：深层钥匙预计 1 金币（100 铜），首领门钥匙预计 2 金币（200 铜）；源尚不存在，未计为已提供出口。')
        else:
            lines += ['| 钥匙 | 配方实际金币 | 铜 |', '|---|---|---|']
            for path in present:
                obj = read(path)
                gold = sum(''.join(obj.get('pattern', [])).count(symbol) for symbol, ingredient in obj.get('key', {}).items()
                           if ingredient.get('item') == 'lightmanscurrency:coin_gold')
                lines.append(f'| {path.stem} | {gold} | {gold * 100} |')
        if cap > 400:
            lines += ['', f'预算提醒：K={k} 时当日空市场仍可收购 {cap} 铜，高于卡片 400 铜观察线；不把降到 K=6 写成已经收支平衡，K6 复核并结合遥测判断。']
        out = self.root / 'tools/reports/economy/flow.md'
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text('\n'.join(lines) + '\n')
        self.flow_summary = {'订单个人日限额': daily, '收购全服当日软上限': cap, '三样高价保守上界': worst,
                             'market_k': k, '今日高价': featured, '收藏铜币': col_coins, '满冲手续费': fee_total}

    def gateways(self):
        """讨伐门：递归检查普通/无尽门引用、里程碑和钥匙配方。"""
        gate_dir = self.pack / 'kubejs/data/liandong/gateways'
        recipe_dir = self.pack / 'kubejs/data/liandong/recipe/gateways'
        def nodes(obj):
            yield obj
            if isinstance(obj, dict):
                for value in obj.values(): yield from nodes(value)
            elif isinstance(obj, list):
                for value in obj: yield from nodes(value)
        gates = {}
        for path in sorted(gate_dir.glob('*.json')):
            ident = 'liandong:' + path.stem
            gates[ident] = read(path)
            for node in nodes(gates[ident]):
                if not isinstance(node, dict): continue
                if 'entity' in node: self.ref('entities', node['entity'], path)
                if 'gear_set' in node: self.ref('gear_sets', node['gear_set'], path)
                if node.get('type') == 'gateways:stack':
                    self.ref('items', node.get('stack', {}).get('id'), path)
                if node.get('type') == 'gateways:mob_effect':
                    self.ref('effects', node.get('effect'), path)
                if node.get('type') == 'gateways:command':
                    match = re.fullmatch(r'advancement grant <summoner> only (\S+)', node.get('command', ''))
                    if match: self.ref('advancement', match[1], path)
            if gates[ident].get('type') == 'gateways:endless':
                milestones = [m for m in gates[ident].get('modifiers', [])
                              if m.get('application_mode', {}).get('type') == 'gateways:only_on_wave']
                if not milestones:
                    self.fail(path, '无尽门必须有 only_on_wave 里程碑')
                for milestone in milestones:
                    wave = milestone['application_mode'].get('wave')
                    if not isinstance(wave, int) or isinstance(wave, bool) or not 1 <= wave <= 1024:
                        self.fail(path, '里程碑波数必须为 1–1024 的整数')
                    if not milestone.get('rewards'):
                        self.fail(path, '里程碑必须有奖励')
            lives = gates[ident].get('rules', {}).get('lives')
            if not isinstance(lives, int) or lives <= 0:
                self.fail(path, 'rules.lives 必须是正整数')
        if not gates: self.fail(gate_dir, '没有门数据')
        for path in sorted(recipe_dir.glob('*.json')):
            obj = read(path)
            gate = obj.get('result', {}).get('components', {}).get('gateways:gateway')
            if gate not in gates: self.fail(path, '配方指向的门不存在：' + str(gate))
            for key, value in obj.get('key', {}).items():
                if isinstance(value, dict): self.ref('items', value.get('item'), path)

    # K3 固定面板图标；动态列表的图标/书/首领等由 menu() 从配置另查。
    MENU_ICONS = '''
        minecraft:air minecraft:gray_stained_glass_pane minecraft:nether_star minecraft:player_head
        minecraft:iron_sword minecraft:iron_pickaxe minecraft:wheat minecraft:fishing_rod
        minecraft:lead minecraft:iron_axe minecraft:paper minecraft:barrier minecraft:arrow minecraft:writable_book
        minecraft:experience_bottle minecraft:wither_skeleton_skull minecraft:skeleton_skull
        minecraft:emerald lightmanscurrency:terminal minecraft:gold_ingot minecraft:golden_helmet
        minecraft:ender_pearl waystones:waystone minecraft:white_banner minecraft:filled_map
        minecraft:smithing_table minecraft:book minecraft:ender_chest minecraft:crafting_table
        minecraft:lava_bucket minecraft:clock minecraft:blaze_powder minecraft:white_bed
        minecraft:red_bed minecraft:grass_block minecraft:compass minecraft:oak_door
        minecraft:lime_wool minecraft:red_wool minecraft:oak_sapling minecraft:sunflower
        minecraft:pumpkin minecraft:snowball
        minecraft:item_frame minecraft:light_gray_stained_glass_pane
        lightmanscurrency:coin_copper gateways:gate_pearl
    '''.split()

    def hub_dimension(self):
        base = self.pack / 'kubejs/data/liandong'
        paths = [('dimension_type/hub.json', base / 'dimension_type/hub.json'),
                 ('worldgen/biome/hub.json', base / 'worldgen/biome/hub.json'),
                 ('dimension/hub.json', base / 'dimension/hub.json')]
        for label, p in paths:
            if not p.is_file():
                self.fail('主城维度', '文件缺失：' + label); return
        try:
            dtype, biome, dim = (read(p) for _, p in paths)
        except ValueError as exc:
            self.fail('主城维度', 'JSON 无法解析：' + str(exc)); return

        def resolve(kind, ident):
            ns, _, name = ident.partition(':')
            return self.pack / f'kubejs/data/{ns}/{kind}/{name}.json'

        type_id = dim.get('type')
        if not isinstance(type_id, str) or not resolve('dimension_type', type_id).is_file():
            self.fail(paths[2][1], 'type 指向的 dimension_type 文件不存在：' + str(type_id))
        biome_id = dim.get('generator', {}).get('settings', {}).get('biome')
        if not isinstance(biome_id, str) or not resolve('worldgen/biome', biome_id).is_file():
            self.fail(paths[2][1], 'generator.settings.biome 指向的群系文件不存在：' + str(biome_id))
        spawners = biome.get('spawners')
        if not isinstance(spawners, dict) or any(spawners.values()):
            self.fail(paths[1][1], '主城群系不得刷任何生物（spawners 各分类须为空）')
        if biome.get('features') != []:
            self.fail(paths[1][1], '主城群系不得有 features')
        if biome.get('has_precipitation') is not False:
            self.fail(paths[1][1], '主城群系须 has_precipitation: false')
        fixed = dtype.get('fixed_time')
        if type(fixed) is not int:
            self.fail(paths[0][1], 'fixed_time 须为整数（固定正午）')
        if dtype.get('min_y', 0) + dtype.get('height', 0) < 320:
            self.fail(paths[0][1], 'min_y + height 须 ≥ 320（城最高到 y 196，留余量）')
        snbt = (self.pack / 'config/ftbessentials.snbt').read_text(encoding='utf-8')
        lines = [ln for ln in snbt.splitlines() if re.match(r'\s*dimension_blacklist\s*:', ln)]
        if len(lines) != 1 or 'liandong:hub' not in lines[0]:
            self.fail('主城维度', 'ftbessentials.snbt 的 rtp dimension_blacklist 须含 liandong:hub')

    def hub_script(self):
        path = self.pack / 'kubejs/config/liandong_hub.json'
        cfg = read(path)
        ui = (self.pack / 'kubejs/server_scripts/22_guild_ui.js').read_text(encoding='utf-8')
        pages = set()
        for ui_file in sorted((self.pack / 'kubejs/server_scripts').glob('22*.js')):
            txt = ui_file.read_text(encoding='utf-8')
            pages.update(re.findall(r"XHCore\.pages\.register\('([a-z_0-9]+)'", txt))
            pages.update(re.findall(r"\ba\('([a-z_0-9]+)'", txt))
        for ik in ('fishing', 'farming', 'husbandry', 'mining', 'engineering', 'arcana', 'nw_project'):
            pages.add('isle_' + ik)
        if not pages:
            self.fail(path, '22*.js 里找不到已注册的菜单页面，菜单页 ID 无法核对'); return
        c = re.search(r'var COMMANDS = \{(.*?)\};', ui, re.S)
        commands = set(re.findall(r"([A-Za-z_0-9]+):\s*'", c.group(1))) if c else set()
        spawn = cfg.get('spawn') or {}
        if not all(isinstance(spawn.get(k), int) for k in ('x', 'y', 'z')):
            self.fail(path, 'spawn 须有整数 x/y/z'); return
        if not -64 <= spawn['y'] <= 320 or abs(spawn['x']) > 512 or abs(spawn['z']) > 512:
            self.fail(path, 'spawn 坐标超出主城范围')
        npcs = cfg.get('npcs')
        if not isinstance(npcs, list) or not npcs:
            self.fail(path, 'npcs 须是非空数组'); return
        seen = set()
        for npc in npcs:
            name = npc.get('name') if isinstance(npc, dict) else None
            if not isinstance(name, str) or not name:
                self.fail(path, 'NPC 缺名字'); continue
            if name in seen:
                self.fail(path, f'NPC 名字重复：{name}')
            seen.add(name)
            for key in ('x', 'y', 'z'):
                if key not in npc:
                    self.fail(path, f'NPC {name} 缺 {key}')
            # 每个 NPC 二选一：page 打开菜单页，command 走 LDGui 命令键（如拍卖师 market）
            if ('page' in npc) == ('command' in npc):
                self.fail(path, f'NPC {name} 须且只须有 page 或 command 之一')
            elif 'page' in npc and npc['page'] not in pages:
                self.fail(path, f"NPC {name} 的 page 不在菜单 TITLES 里：{npc['page']}")
            elif 'command' in npc and npc['command'] not in commands:
                self.fail(path, f"NPC {name} 的 command 不在菜单 COMMANDS 里：{npc['command']}")
            if all(isinstance(npc.get(k), int) for k in ('x', 'y', 'z')):
                if not -64 <= npc['y'] <= 320 or abs(npc['x']) > 512 or abs(npc['z']) > 512:
                    self.fail(path, f'NPC {name} 坐标超出主城范围')

        warps = cfg.get('warps')
        if not isinstance(warps, list) or not warps:
            self.fail(path, 'warps 须是非空数组'); return
        seen = set()
        valid = []
        for w in warps:
            if not isinstance(w, dict):
                self.fail(path, 'warps 每项须为对象'); continue
            ident = w.get('id')
            if not isinstance(ident, str) or not re.fullmatch(r'[a-z_]+', ident):
                self.fail(path, 'warps id 须匹配 ^[a-z_]+$'); continue
            if ident in seen:
                self.fail(path, f'warps id 重复：{ident}')
            seen.add(ident)
            for key in ('name', 'has'):
                if not isinstance(w.get(key), str) or not w[key].strip():
                    self.fail(path, f'warps {ident} 缺非空 {key}')
            self.ref('items', w.get('icon', ''), str(path) + '/warps/' + ident)
            if type(w.get('yaw')) not in (int, float):
                self.fail(path, f'warps {ident} yaw 须为数')
            if not all(type(w.get(k)) is int for k in ('x', 'y', 'z')):
                self.fail(path, f'warps {ident} 须有整数 x/y/z'); continue
            if not -64 <= w['y'] <= 320 or abs(w['x']) > 512 or abs(w['z']) > 512:
                self.fail(path, f'warps {ident} 坐标超出主城范围')
            valid.append(w)
        ferries = [n for n in npcs if n.get('page') == 'hub_warp']
        def nearby(n, w):
            return all(type(n.get(k)) in (int, float) for k in ('x', 'y', 'z')) and sum((n[k] - w[k]) ** 2 for k in ('x', 'y', 'z')) <= 16
        for n in ferries:
            if not any(nearby(n, w) for w in valid):
                self.fail(path, f"摆渡人 {n['name']} 离所有 warp 超过 4 格")
        for w in valid:
            if sum(nearby(n, w) for n in ferries) != 1:
                self.fail(path, f"warps {w['id']} 4 格内须恰有一个摆渡人")

        # H7 灵萤配置：完成记录与探索经验同源。
        treasure_path = self.pack / 'kubejs/config/liandong_hub_treasure.json'
        treasure = read(treasure_path) or {}
        points = treasure.get('points')
        awards = (read(self.pack / 'kubejs/config/liandong_level.json') or {}).get('awards', {})
        islands = {w['id'] for w in valid}
        if not isinstance(points, list) or len(points) != 41:
            self.fail(treasure_path, 'points 须有 41 个灵萤点')
            points = points if isinstance(points, list) else []
        ids = []
        for point in points:
            if not isinstance(point, dict):
                self.fail(treasure_path, '灵萤点须为对象'); continue
            ident = point.get('id')
            if type(ident) is not int or not 1 <= ident <= 41:
                self.fail(treasure_path, '灵萤编号须为 1–41'); continue
            ids.append(ident)
            if point.get('island') not in islands:
                self.fail(treasure_path, f'灵萤 {ident} 所属岛不存在')
            if not all(type(point.get(k)) is int for k in ('x', 'y', 'z')):
                self.fail(treasure_path, f'灵萤 {ident} 坐标须为整数')
            elif not (-64 <= point['y'] < 320 and abs(point['x']) <= 512 and abs(point['z']) <= 512):
                self.fail(treasure_path, f'灵萤 {ident} 坐标超出主城范围')
            award = awards.get(str(treasure.get('award_prefix', '')) + f'{ident:02d}', {})
            if award.get('direction') != 'exploration' or award.get('period') != 'once' or not isinstance(award.get('xp'), (int, float)) or award.get('xp', 0) <= 0:
                self.fail(treasure_path, f'灵萤 {ident} 须对应一次性探索经验条目')
        if sorted(ids) != list(range(1, 42)):
            self.fail(treasure_path, '灵萤编号须唯一且连续覆盖 1–41')

        # H6 分房开铺：地块表与位图必须对得上。改了 box 没重跑 hub_plot_mask.py，就在这里报错。
        import base64
        plots_path = self.pack / 'kubejs/config/liandong_hub_plots.json'
        mask_path = self.pack / 'kubejs/config/liandong_hub_plot_mask.json'
        if not plots_path.is_file():
            self.fail(plots_path, '缺地块表（H6 分房开铺）'); return
        plots = (read(plots_path) or {}).get('plots')
        if not isinstance(plots, list) or not plots:
            self.fail(plots_path, 'plots 须是非空数组'); return
        if len(plots) != 12:
            self.fail(plots_path, '地块须为规划第 4 节的 12 栋；增减要同步改 docs/改造/10-主城二期.md 第 4 节与这里')
        if not mask_path.is_file():
            self.fail(mask_path, '缺位图：python3 tools/scripts/hub_plot_mask.py 生成'); return
        masks = (read(mask_path) or {}).get('plots')
        if not isinstance(masks, dict):
            self.fail(mask_path, 'plots 须是对象（hub_plot_mask.py 的产物）'); return
        ids, names = [], set()
        for plot in plots:
            ident = plot.get('id') if isinstance(plot, dict) else None
            if not isinstance(ident, str) or not re.fullmatch(r'P\d+', ident):
                self.fail(plots_path, '地块 id 须形如 P1：' + str(ident)); continue
            if ident in ids:
                self.fail(plots_path, '地块 id 重复：' + ident)
            ids.append(ident)
            name = plot.get('name')
            if not isinstance(name, str) or not name.strip():
                self.fail(plots_path, f'地块 {ident} 缺非空 name')
            elif name in names:
                self.fail(plots_path, f'地块名字重复：{name}')
            else:
                names.add(name)
            box, stand = plot.get('box'), plot.get('stand')
            if not (isinstance(box, list) and len(box) == 6 and all(type(v) is int for v in box)):
                self.fail(plots_path, f'地块 {ident} box 须为 6 个整数'); continue
            if not (box[0] < box[3] and box[1] < box[4] and box[2] < box[5]):
                self.fail(plots_path, f'地块 {ident} box 的上下界反了')
            vol = (box[3] - box[0] + 1) * (box[4] - box[1] + 1) * (box[5] - box[2] + 1)
            if vol > 40000:
                self.fail(plots_path, f'地块 {ident} box 有 {vol} 格：退房逐格查空会卡主线程，范围要收小')
            if not (isinstance(stand, list) and len(stand) == 3 and all(type(v) is int for v in stand)):
                self.fail(plots_path, f'地块 {ident} stand 须为 3 个整数（脚站的方块坐标）'); continue
            if not all(box[i] <= stand[i] <= box[i + 3] for i in range(3)):
                self.fail(plots_path, f'地块 {ident} 落脚点不在 box 里：{stand}')
            row = masks.get(ident)
            if not isinstance(row, dict):
                self.fail(mask_path, f'位图缺地块 {ident}：改了地块表要重跑 hub_plot_mask.py'); continue
            if row.get('box') != box:
                self.fail(mask_path, f'地块 {ident} 位图范围与地块表不一致：改了 box 要重跑 hub_plot_mask.py')
            try:
                raw = base64.b64decode(str(row.get('bits') or ''), validate=True)
            except Exception:
                self.fail(mask_path, f'地块 {ident} 位图不是合法 base64：重跑 hub_plot_mask.py'); continue
            if len(raw) != (vol + 7) // 8:
                self.fail(mask_path, f'地块 {ident} 位图长度与 box 体积不符：重跑 hub_plot_mask.py'); continue
            ones = sum(bin(b).count('1') for b in raw)
            if ones != row.get('count'):
                self.fail(mask_path, f'地块 {ident} 位图 1 的个数({ones})与 count({row.get("count")})不符：重跑 hub_plot_mask.py')
            if not ones:
                self.fail(mask_path, f'地块 {ident} 位图全 0：box 大概框偏了，这栋楼没有原建筑')
        for ident in masks:
            if ident not in ids:
                self.fail(mask_path, f'位图里有地块表没有的 {ident}：重跑 hub_plot_mask.py')

    def menu(self):
        path = self.pack / 'kubejs/config/liandong_menu.json'
        config = read(path)
        for ident in self.MENU_ICONS:
            self.ref('items', ident, '面板固定图标')
        for ident in config['bosses']:
            self.ref('entities', ident, path)
        if len(config['bosses']) != len(set(config['bosses'])):
            self.fail(path, '首领录有重复 ID')
        gates = config.get('gates', [])
        if not gates or len(gates) > 28 or len(gates) != len(set(gates)):
            self.fail(path, '讨伐门须为 1–28 个不重复 ID')
        for ident in gates:
            if not isinstance(ident, str) or not ID.fullmatch(ident):
                self.fail(path, '讨伐门 ID 格式错误：' + str(ident)); continue
            ns, name = ident.split(':', 1)
            gate = self.pack / f'kubejs/data/{ns}/gateways/{name}.json'
            recipe = self.pack / f'kubejs/data/{ns}/recipe/gateways/{name}.json'
            if ns != 'liandong':
                self.fail(path, '菜单只支持 liandong 讨伐门配方：' + ident)
            if not gate.is_file(): self.fail(path, '菜单引用的讨伐门不存在：' + ident)
            if not recipe.is_file():
                self.fail(path, '菜单引用的讨伐门缺钥匙配方：' + ident); continue
            obj = read(recipe)
            if obj.get('result', {}).get('components', {}).get('gateways:gateway') != ident:
                self.fail(recipe, '钥匙配方与菜单讨伐门不一致：' + ident)
        for row in config['dims']:
            self.ref('advancement', row['advancement'], path)
        books = set()
        for jar in (self.root / 'test-server/mods').glob('*.jar'):
            with zipfile.ZipFile(jar) as archive:
                books.update(n for n in archive.namelist()
                             if '/patchouli_books/' in n and n.endswith('/book.json'))
        for book in (self.pack / 'patchouli_books').glob('*/book.json'):
            books.add(f'data/patchouli/patchouli_books/{book.parent.name}/book.json')
        for row in config['books']:
            self.ref('items', row['icon'], path)
            if sum(bool(row.get(k)) for k in ('give', 'patchouli', 'guideme')) != 1:
                self.fail(path, row.get('name', '指南书') + ' 必须恰有一种打开方式')
            if row.get('give'):
                self.ref('items', row['give'], path)
            if row.get('patchouli'):
                ident = row['patchouli']
                if not ID.fullmatch(ident):
                    self.fail(path, 'Patchouli 书 ID 格式错误：' + ident); continue
                ns, name = ident.split(':', 1)
                if f'data/{ns}/patchouli_books/{name}/book.json' not in books:
                    self.fail(path, 'jar 中缺 Patchouli 书：' + ident)
        log = config.get('changelog', [])
        version = tomllib.loads((self.pack / 'pack.toml').read_text(encoding='utf-8'))['version']
        if not log or log[0].get('version') != version:
            self.fail(path, '更新记录首条须是当前版本 ' + version + '，发版时写给玩家看的内容')
        for row in log:
            if not row.get('title') or not row.get('lines') or not re.fullmatch(r'\d\d-\d\d', row.get('date', '')):
                self.fail(path, '更新记录须有标题、内容和 MM-DD 日期：' + str(row.get('version')))
        steps = config.get('next_steps', [])
        pages = set()
        for ui_file in sorted((self.pack / 'kubejs/server_scripts').glob('22*.js')):
            txt = ui_file.read_text(encoding='utf-8')
            pages.update(re.findall(r"XHCore\.pages\.register\('([a-z_0-9]+)'", txt))
            pages.update(re.findall(r"\ba\('([a-z_0-9]+)'", txt))
        for sk in ('mining', 'engineering', 'farming', 'combat', 'fishing', 'husbandry', 'sorcery'):
            pages.add('col_' + sk)
        for mc in ('food', 'fish', 'spell', 'relic', 'creature'):
            pages.add('museum_' + mc)
        if not pages:
            self.fail('菜单页面表', '22*.js 中找不到注册页面')
        if not isinstance(steps, list):
            self.fail(path, '下一步内容表 next_steps 须是数组')
            steps = []
        if not steps:
            self.fail(path, '下一步内容表 next_steps 不能为空')
        seen = set()
        for row in steps:
            if not isinstance(row, dict):
                self.fail(path, '下一步条目须是对象'); continue
            ident = row.get('id')
            if not isinstance(ident, str) or not ident:
                self.fail(path, '下一步条目缺 id'); continue
            if ident in seen:
                self.fail(path, '下一步 id 重复：' + ident)
            seen.add(ident)
            lo, hi = row.get('min_level'), row.get('max_level')
            if type(lo) is not int or type(hi) is not int or lo > hi:
                self.fail(path, '下一步等级范围无效：' + ident)
            text = row.get('text')
            if not isinstance(text, str) or not text or len(text) > 24:
                self.fail(path, '下一步文字须为 1–24 字：' + ident)
            page = row.get('page')
            # 无合适页时可只写按键/JEI 操作提示（格子不跳转）；给了页就得真能去、且不自跳（Y20 总监口径）。
            if page is not None and (not isinstance(page, str) or page not in pages or page == 'next'):
                self.fail(path, '下一步页须在 PAGES 且不是 next 自身：' + ident)
            priority = row.get('priority')
            if priority is not None and (type(priority) is not int or priority < 0 or priority > 99):
                self.fail(path, '下一步优先级须为 0–99 的整数：' + ident)
            self.ref('items', row.get('icon'), path)
            if row.get('item') is not None:
                self.ref('items', row.get('item'), path)
                if type(row.get('count')) is not int or row.get('count') <= 0:
                    self.fail(path, '下一步物品数量须为正整数：' + ident)
            if row.get('lack') is not None:
                self.ref('items', row.get('lack'), path)
            for key in ('coins', 'under'):
                if row.get(key) is not None and (type(row.get(key)) is not int or row.get(key) <= 0):
                    self.fail(path, f'下一步 {key} 须为正整数：' + ident)
            if row.get('under') is not None and row.get('item') is None:
                self.fail(path, '下一步 under 须配 item：' + ident)
        stages = read(self.pack / 'kubejs/config/liandong_level.json').get('stages', [])
        for lv in stages[:6]:
            hits = [r for r in steps if isinstance(r, dict)
                    and type(r.get('min_level')) is int and type(r.get('max_level')) is int
                    and r['min_level'] <= lv <= r['max_level']]
            if len(hits) < 3:
                self.fail(path, f'下一步 {lv} 级档只有 {len(hits)} 条（至少 3 条）')
            # 背包为空时也要凑得出两条，第三条由收藏推荐补位。
            plain = [r for r in hits if not r.get('item') and not r.get('lack') and not r.get('coins')]
            if len(plain) < 2:
                self.fail(path, f'下一步 {lv} 级档背包为空时只有 {len(plain)} 条常驻建议（至少 2 条）')
        self.menu_summary = {'首领': len(config['bosses']), '讨伐门': len(gates), '维度足迹': len(config['dims']),
                             '指南书': len(config['books']), '固定图标': len(self.MENU_ICONS), '下一步': len(steps)}

    def hints(self):
        path = self.pack / 'kubejs/config/liandong_hints.json'
        config = read(path)
        self.hints_summary = {'条数': 0}
        if config.get('schema') != 1:
            self.fail(path, '首次提示配置版本必须1')
        cooldown = config.get('cooldown_seconds')
        if not isinstance(cooldown, int) or isinstance(cooldown, bool) or cooldown <= 0:
            self.fail(path, 'cooldown_seconds 必须为正整数')
        hints = config.get('hints')
        if not isinstance(hints, list) or not hints:
            self.fail(path, 'hints 必须是非空列表'); return
        self.hints_summary['条数'] = len(hints)
        if len(hints) > 26:
            self.fail(path, '首次提示不能超过26条：当前' + str(len(hints)))
        # 角色等级不封顶（max_level 为 null），只核正整数；以后若封顶再核上限。
        max_level = read(self.pack / 'kubejs/config/liandong_level.json').get('max_level')
        seen = set()
        for row in hints:
            ident = row.get('id') if isinstance(row, dict) else None
            where = str(path) + '/' + str(ident)
            if not isinstance(ident, str) or not ident:
                self.fail(path, '提示缺 ID'); continue
            if ident in seen:
                self.fail(path, '提示 ID 重复：' + ident); continue
            seen.add(ident)
            title = row.get('title')
            if not isinstance(title, str) or not title:
                self.fail(where, '标题必须是字符串')
            elif len(title) > 8:
                self.fail(where, '标题超过8字：' + title)
            lines = row.get('lines')
            if not isinstance(lines, list) or len(lines) != 2 or not all(isinstance(x, str) and x for x in lines):
                self.fail(where, 'lines 必须是两行非空文本'); continue
            for text in lines:
                if len(text) > 22:
                    self.fail(where, '正文超过22字：' + text)
            trigger = row.get('trigger')
            if not isinstance(trigger, dict) or len(trigger) != 1:
                self.fail(where, 'trigger 必须是 item/advancement/level/hub 之一'); continue
            (kind, value), = trigger.items()
            if kind == 'item':
                self.ref('items', value, where)
            elif kind == 'advancement':
                # 原版和模组 jar 里的进度不在本仓库，只核命名空间:路径格式。
                if not isinstance(value, str) or not ID.fullmatch(value):
                    self.fail(where, '进度 ID 格式错误：' + str(value))
            elif kind == 'level':
                if not isinstance(value, int) or isinstance(value, bool) or value < 1 \
                        or (isinstance(max_level, int) and value > max_level):
                    self.fail(where, 'level 须在 1..' + str(max_level) + '：' + str(value))
            elif kind == 'hub':
                if value is not True: self.fail(where, 'hub 只能是 true')
            else:
                self.fail(where, 'trigger 必须是 item/advancement/level/hub 之一：' + str(kind))

    def economy(self):
        path = self.pack / 'kubejs/config/liandong_economy.json'
        econ = read(path)
        # X5：只允许已有低阶印记奖励，来源下界为名单中的最低首领阶。
        level = read(self.pack / 'kubejs/config/liandong_level.json')
        bounty = level.get('bounty', {})
        bosses = level.get('bosses', [])
        if bounty.get('count') != 3 or len(bosses) < 3 or not any(b['stage'] <= 1 for b in bosses):
            self.fail(path, '悬赏须选三只，且名单必须有阶≤1首领')
        reward = bounty.get('reward', {})
        self.ref('items', reward.get('item'), path)
        if reward.get('item') != 'kubejs:mark_bone' or reward.get('count') != 2:
            self.fail(path, '悬赏只发已有低阶骸骨印记两枚；变更须重新核阶段与套利')
        for boss in bosses:
            if not bounty.get('locations', {}).get(boss['id'], bounty.get('locations', {}).get(boss['id'].split(':')[0])):
                self.fail(path, '悬赏缺寻找提示：' + boss['id'])
        for key, order in econ.get('orders', {}).items():
            self.ref('items', order.get('item'), str(path) + '/orders/' + key)
        # X5b：五个非工程技能各至少一张 Lv40+ 高阶单，且奥术要有显示名。
        names = econ.get('skill_names') or {}
        high_by_skill = {}
        for key, order in econ.get('orders', {}).items():
            if (order.get('min_level') or 0) >= 40:
                high_by_skill.setdefault(order.get('skill'), []).append(key)
        for skill in ('combat', 'farming', 'fishing', 'husbandry', 'spellcraft'):
            if skill not in names:
                self.fail(path, 'X5b：skill_names 缺技能显示名 ' + skill)
            if not high_by_skill.get(skill):
                self.fail(path, 'X5b：技能 ' + skill + ' 没有 min_level ≥ 40 的高阶单')
        system = econ.get('system', {})

        def positive(value):
            return type(value) is int and value > 0

        if not self.market_settings(system):
            self.fail(path, '市场要求 market_k > 0、1 ≤ featured_mult ≤ 2、featured_count = 3（商品至少三样）')
        for side, price in (('buy', 'cost'), ('sell', 'pay')):
            rows = system.get(side)
            if not isinstance(rows, dict) or not rows:
                self.fail(path, 'system.' + side + ' 必须有商品'); continue
            for key, row in rows.items():
                where = str(path) + '/system.' + side + '.' + key
                self.ref('items', row.get('item'), where)
                for field in ('count', price):
                    if not positive(row.get(field)):
                        self.fail(where, field + ' 必须为正整数')
        for b in system.get('buy', {}).values():
            for s in system.get('sell', {}).values():
                if b.get('item') != s.get('item'):
                    continue
                if all(positive(v) for v in (b.get('cost'), b.get('count'), s.get('pay'), s.get('count'))):
                    if s['pay'] * system.get('featured_mult', 1) * b['count'] * 4 > b['cost'] * s['count']:
                        self.fail(path, b['item'] + ' 今日高价收购价的四倍高于单个售价')
        island = econ.get('island')
        cols = {'col_fishing', 'col_farming', 'col_husbandry', 'col_mining', 'col_engineering', 'museum_spell'}
        if not isinstance(island, dict) or set(island) != {'fishing', 'farming', 'husbandry', 'mining', 'engineering', 'arcana'}:
            self.fail(path, 'island 须正好有 fishing/farming/husbandry/mining/engineering/arcana 六座岛')
            island = {}
        buy_items = {r.get('item') for r in system.get('buy', {}).values()}
        npcs = set()
        for key, isle in island.items():
            where = str(path) + '/island.' + key
            if not isinstance(isle.get('npc'), str) or not isle['npc'] or isle['npc'] in npcs:
                self.fail(where, 'npc 须是不重复的非空名字')
            npcs.add(isle.get('npc'))
            if isle.get('col') not in cols:
                self.fail(where, 'col 不是已知的收藏/典藏页')
            goods = isle.get('goods')
            if not isinstance(goods, dict) or len(goods) != 6:
                self.fail(where, 'goods 须正好 6 件'); continue
            mods = set()
            for gk, row in goods.items():
                gw = where + '.goods.' + gk
                if not re.fullmatch(r'[a-z_0-9]+', gk):
                    self.fail(gw, '键只能是小写英文、数字、下划线')
                self.ref('items', row.get('item'), gw)
                for field in ('count', 'cost'):
                    if not positive(row.get(field)):
                        self.fail(gw, field + ' 必须为正整数')
                if positive(row.get('cost')) and row['cost'] > 80:
                    self.fail(gw, 'cost 不超过 80')
                if row.get('item') in buy_items:
                    self.fail(gw, '菜单商店已在卖，不进专卖')
                mods.add(str(row.get('item', '')).split(':')[0])
                for s in system.get('sell', {}).values():
                    if s.get('item') == row.get('item') and all(positive(v) for v in (row.get('cost'), row.get('count'), s.get('pay'), s.get('count'))):
                        if s['pay'] * system.get('featured_mult', 1) * row['count'] * 4 > row['cost'] * s['count']:
                            self.fail(gw, '专卖价低于收购价的四倍，可套利')
            if len(mods) < 2:
                self.fail(where, '6 件须来自至少 2 个模组（原版算一个）')
        self.economy_summary = {'岛上专卖': sum(len(i.get('goods', {})) for i in island.values()),
                                '系统出售': len(system.get('buy', {})),
                                '系统收购': len(system.get('sell', {})),
                                '价格回升参数': system.get('market_k'), '今日高价数量': system.get('featured_count')}

    def balance(self):
        report = balance_model.evaluate(balance_model.Model(self.root))
        known = balance_model.known_deviations(self.root)
        actual = set(report['failures'])
        for failure in sorted(actual - known):
            self.fail('数值总账', '未记录偏差：' + failure)
        for stale in sorted(known - actual):
            self.fail('数值总账', '已知偏差与当前数值不一致：' + stale)
        out = self.root / 'tools/reports/balance/report.json'
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
        self.balance_summary = {'达标': report['passed'], '已知偏差': len(actual & known),
                                '未记录偏差': len(actual - known), '过期记录': len(known - actual)}

    def run(self):
        missing = self.db.get('mods_mismatch', {}).get('pack有测试服缺')
        if missing:
            self.fail('注册表', 'pack 清单有、test-server/mods 缺的 jar（先补 jar 再跑）：' + '、'.join(missing))
        for fn in (self.references, self.advances, self.language, self.gates, self.switches,
                   self.skills, self.collections, self.level, self.economy_flow, self.gateways,
                   self.hub_dimension, self.hub_script, self.menu, self.hints, self.economy,
                   self.balance): fn()
        return {'通过': not self.errors, '引用数': len(self.checked), '材料锁': self.locks,
                '语言检查': self.language_summary,
                '数值总账': self.balance_summary,
                '面板': self.menu_summary, '系统商店': self.economy_summary,
                '首次提示': self.hints_summary,
                '收藏': self.collections_summary,
                '联动等级': self.level_summary,
                '钱流水账': self.flow_summary,
                '错误': self.errors, '提示': sorted(set(self.warnings)),
                '范围': 'T5 数据引用、材料自然来源、进度父链、自有语言键、关键开关与V1数值总账；K3 面板引用和系统商店价格；T9 钱流水账（收入上限／手续费递增／收购价不高于订单价）；不代表好玩或自然生成实测。',
                '边界': ['脚本只检查完整字面 ID，不执行动态拼接或事件逻辑。',
                         '材料来源解析熔炼链、矿物注入链、自然战利品；其他来源不推定通过。',
                         '快照来自 jar 静态扫描，pack/kubejs/data 与配方清单覆盖其上；allow.txt 列出静态取不到的 ID。']}



def same_config(pack_file, server_file):
    """⑩ 按取值比，不按字节比：模组开服会重排格式、补默认项（K27 复核误报 4 份）。
    json 比解析结果；toml 要求包里每个 [节] 键=值 在测试服都有且相等；其余去注释、空白、逗号后比。"""
    a, b = pack_file.read_bytes(), server_file.read_bytes()
    if a == b:
        return True
    ta, tb = a.decode('utf-8', 'replace'), b.decode('utf-8', 'replace')
    suf = pack_file.suffix.lower()
    if suf == '.json':
        try:
            return json.loads(ta) == json.loads(tb)
        except ValueError:
            return False
    if suf == '.toml':
        def kv(text):
            out, sec, buf = {}, '', None
            for line in text.splitlines():
                s = line.strip()
                if buf is not None:
                    buf[1] += s
                    if buf[1].count('[') <= buf[1].count(']'):
                        out[buf[0]] = re.sub(r'\s|,(?=\])', '', buf[1]); buf = None
                    continue
                if not s or s.startswith('#'):
                    continue
                if s.startswith('[') and '=' not in s:
                    sec = s.strip('[]').strip(); continue
                if '=' in s:
                    k, v = s.split('=', 1)
                    key = (sec, k.strip().strip('"'))
                    v = v.strip()
                    if v.startswith('[') and v.count('[') > v.count(']'):
                        buf = [key, v]; continue
                    out[key] = re.sub(r'\s|,(?=\])', '', v)
            return out
        pa, pb = kv(ta), kv(tb)
        return all(pb.get(k) == v for k, v in pa.items())
    norm = lambda t: re.sub(r'[\s,]', '', re.sub(r'(?m)^\s*#.*$', '', t))
    return norm(ta) == norm(tb)

def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--root', type=Path, default=ROOT)
    args = ap.parse_args()
    try:
        snapshot, rescanned = registry_static.load_snapshot()
        if rescanned: print('jar 有变动，已重扫静态注册表')
        report = Check(args.root, snapshot).run()
    except (OSError, ValueError, KeyError, TypeError) as exc:
        print('数据校验无法完成：' + str(exc)); return 2
    out = args.root / 'tools/reports/t5/datacheck.json'
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
    print(f"静态数据校验：{'通过' if report['通过'] else '未通过'}；引用 {report['引用数']} 项；问题 {len(report['错误'])} 项")
    print('④ 汉化：%d个上游键 / %d条自有文字；资源生成脚本离线执行完成' % (report['语言检查']['上游语言键'], report['语言检查']['自有显示文字']))
    counts = report['数值总账']
    print(f"⑥ 数值总账：{counts['达标']} 项达标 / {counts['已知偏差']} 项已知偏差；未记录 {counts['未记录偏差']} 项、过期 {counts['过期记录']} 项")
    flow = report['钱流水账']
    if flow:
        print('⑦ 钱流水账：订单每人日限额 %d 铜；收购全服当日软上限 %d 铜；淬炼全成功最低手续费 %d 铜 → tools/reports/economy/flow.md'
              % (flow['订单个人日限额'], flow['收购全服当日软上限'], flow['满冲手续费']))
    for row in report['材料锁']:
        print('  ' + row['材料'] + ' → ' + ' → '.join(row['来源'] or ['未找到自然来源']))
    for err in report['错误'][:12]: print('  ✗ ' + err['位置'] + '：' + err['问题'])
    print('完整结论：' + str(out.relative_to(args.root)))
    # ⑧ 叠加体检（K25）：多个模组叠在一起后的刷怪、掉落、循环、配方摆法、套利
    import subprocess
    sys.stdout.flush()
    overlay = subprocess.run([sys.executable, str(Path(__file__).resolve().parent / 'overlaycheck.py')]).returncode
    # ⑨ 阶段体检（K26b）：全渠道算实际最早阶，比设计阶跳 ≥2 阶且没进 progression_known.json 就不过
    sys.stdout.flush()
    stage = subprocess.run([sys.executable, str(Path(__file__).resolve().parent / 'progression.py'), '--quiet']).returncode
    # K26 收口：各层自己的 known 与判定维持原口径，任一层失败则整体验证失败。
    numeric = [subprocess.run([sys.executable, str(Path(__file__).resolve().parent / 'channelscan.py'), '--root', str(args.root)]).returncode]
    for layer in ('energy', 'output', 'combat', 'economy'):
        print('数值层：' + layer, flush=True)
        numeric.append(subprocess.run([sys.executable, str(Path(__file__).resolve().parent / ('num_' + layer + '.py'))]).returncode)
    # ⑩ 测试服配置＝包（K27）：不一致时场景和 x4dump 测的不是要发的包，阶段体检里的属性数值也会算错
    stale = []
    for sub in ('config', 'defaultconfigs'):
        base = args.root / 'pack' / sub
        for f in base.rglob('*'):
            if f.is_file():
                t = args.root / 'test-server' / sub / f.relative_to(base)
                if not t.is_file() or not same_config(f, t):
                    stale.append(f'{sub}/{f.relative_to(base)}')
    if stale:
        print(f'⑩ 测试服配置与包不一致 {len(stale)} 个：' + '、'.join(stale[:6]) +
              '；跑 python3 -c "import sys;sys.path.insert(0,\'tools/scripts\');import scenario;scenario.sync_mod_configs()" 或任一场景自动同步，改了属性类配置还要重导 x4dump')
    else:
        print('⑩ 测试服配置与包一致')
    return 0 if report['通过'] and overlay == 0 and stage == 0 and not stale and all(rc == 0 for rc in numeric) else 1


if __name__ == '__main__':
    sys.exit(main())
