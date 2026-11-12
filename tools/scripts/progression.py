#!/usr/bin/env python3
"""阶段体检（只读，不起服）：每件东西「实际最早第几阶段能拿到」对比「设计上该在第几阶段」，差 ≥2 即跳阶。

为什么要它（11-08 玩家 oldyinbi 存档实锤三处跳科技，见 docs/验收矩阵.md）：以前的体检把设计阶当下限，
等于先假定不会跳阶。这里两边分开算：
- 实际最早阶（全渠道）：世界方块按维度、生物掉落按刷新维度/首领阶、结构箱子按结构、商店、等级奖励、
  收藏奖励、门关奖励，再沿全部配方（含机器配方，机器本身的阶也算）推到不动点。配方阶＝max(每个配料槽里最容易的
  那件, 机器)。
- 设计阶：progression_anchors.json 的里程碑锚点、战力预算（护甲/攻击比同部位钻石件多多少）、飞行，以及
  「正当渠道阶」（去掉商店/等级奖励/收藏奖励再算一遍的实际阶）。

产出 tools/reports/numbers/progression.json（每件阶段＋最短路线、跳阶清单、钻空子报告）。
已知且有理由的条目写 tools/scripts/progression_known.json；有未记录的跳阶 rc=1（datacheck 带跑）。
配方以 x4dump 为底，再叠 pack/kubejs/config/liandong_recipes.json（removed 先删，recipes 再加），
所以改了联动配方不用重导就能复查。

用法：python3 tools/scripts/progression.py [--item ID ...] [--quiet]
"""
import argparse
import collections
import json
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import reachability  # noqa: E402
import registry_static
import structmap  # noqa: E402
# 配方类型 → 做这道配方要的机器（K26b 初版整理）；机器本身的阶也算进配方阶。
MACHINE = {
    'create:cutting': 'create:mechanical_saw', 'create:pressing': 'create:mechanical_press',
    'create:mixing': 'create:mechanical_mixer', 'create:compacting': 'create:mechanical_press',
    'create:crushing': 'create:crushing_wheel', 'create:milling': 'create:millstone',
    'create:deploying': 'create:deployer', 'create:item_application': 'create:deployer',
    'create:sandpaper_polishing': 'create:deployer', 'create:filling': 'create:spout',
    'create:emptying': 'create:item_drain', 'create:splashing': 'create:encased_fan',
    'create:haunting': 'create:encased_fan', 'create:mechanical_crafting': 'create:mechanical_crafter',
    'createaddition:rolling': 'createaddition:rolling_mill', 'createaddition:charging': 'createaddition:tesla_coil',
    'createdieselgenerators:wire_cutting': 'createdieselgenerators:wire_cutters',
    'createoreexcavation:drilling': 'createoreexcavation:drilling_machine',
    'mekanism:crushing': 'mekanism:crusher', 'mekanism:enriching': 'mekanism:enrichment_chamber',
    'mekanism:sawing': 'mekanism:precision_sawmill', 'mekanism:smelting': 'mekanism:energized_smelter',
    'mekanism:combining': 'mekanism:combiner', 'mekanism:purifying': 'mekanism:purification_chamber',
    'mekanism:injecting': 'mekanism:chemical_injection_chamber', 'mekanism:pigment_extracting': 'mekanism:pigment_extractor',
    'mekanism:pigment_mixing': 'mekanism:pigment_mixer', 'mekanism:painting': 'mekanism:painting_machine',
    'mekanism:metallurgic_infusing': 'mekanism:metallurgic_infuser', 'mekanism:compressing': 'mekanism:osmium_compressor',
    'mekanism:oxidizing': 'mekanism:chemical_oxidizer', 'mekanism:dissolution': 'mekanism:chemical_dissolution_chamber',
    'mekanism:washing': 'mekanism:chemical_washer', 'mekanism:crystallizing': 'mekanism:chemical_crystallizer',
    'mekanism:nucleosynthesizing': 'mekanism:antiprotonic_nucleosynthesizer',
    'mekanism:rotary': 'mekanism:rotary_condensentrator', 'mekanism:reaction': 'mekanism:pressurized_reaction_chamber',
    'ars_nouveau:enchanting_apparatus': 'ars_nouveau:enchanting_apparatus',
    'ars_nouveau:imbuement': 'ars_nouveau:imbuement_chamber', 'ars_nouveau:glyph': 'ars_nouveau:scribes_table',
    'ars_nouveau:enchantment': 'ars_nouveau:enchanting_apparatus', 'ars_nouveau:caster_tome': 'ars_nouveau:scribes_table',
    'farmersdelight:cutting': 'farmersdelight:cutting_board', 'sliceanddice:cutting': 'sliceanddice:slicer',
    'productivebees:centrifuge': 'productivebees:centrifuge',
    'productivebees:advanced_beehive': 'productivebees:advanced_oak_beehive',
    'apotheosis:salvaging': 'apotheosis:salvaging_table',
    'apothic_enchanting:infusion': 'apothic_enchanting:apothic_enchanting_table',
    'brewinandchewin:keg_pouring': 'brewinandchewin:keg', 'brewinandchewin:fermenting': 'brewinandchewin:keg',
    'vinery:wine_fermentation': 'vinery:fermentation_barrel',
    'ae2:inscriber': 'ae2:inscriber', 'ae2:storage_cell_disassembly': 'ae2:cell_workbench',
}
MACHINE = {k: v for k, v in MACHINE.items() if k != 'create:item_application'}  # 机壳等可徒手右键做（不然机壳↔机械手互锁）

ROOT = Path(__file__).resolve().parents[2]
DUMP = ROOT / 'tools/reports/costaudit/x4dump.json'
FULL = ROOT / 'tools/reports/costaudit/full.json'
SPAWN = ROOT / 'tools/reports/costaudit/spawndump.json'
CFG = ROOT / 'pack/kubejs/config'
ANCHORS = Path(__file__).with_name('progression_anchors.json')
KNOWN = Path(__file__).with_name('progression_known.json')
OUT = ROOT / 'tools/reports/numbers/progression.json'

INF = 99
OFFCHAIN = ('商店', '等级奖励', '收藏奖励')
LEDGER = Path(__file__).with_name('item_ledger.json')
DIAMOND = {'HEAD': 5, 'CHEST': 10, 'LEGS': 8, 'FEET': 5}
DIAMOND_SWORD = 6


MEK_TOML_PACK = ROOT / 'pack/config/Mekanism/tools-materials-startup.toml'
MEK_TOML_TEST = ROOT / 'test-server/config/Mekanism/tools-materials-startup.toml'


def mek_toml(path):
    """{(材料, 键后缀): 数值}；只读 [materials.X] 下的数字键（Python 3.9 没有 tomllib）。"""
    out, mat = {}, None
    if not path.exists():
        return out
    for line in path.read_text(encoding='utf-8').splitlines():
        line = line.strip()
        m = re.match(r'\[materials\.([a-z_]+)\]$', line)
        if m:
            mat = m.group(1)
            continue
        m = re.match(r'([A-Za-z_]+)\s*=\s*(-?[0-9.]+)$', line)
        if mat and m and m.group(1).startswith(mat):
            out[(mat, m.group(1)[len(mat):])] = float(m.group(2))
    return out


def jload(path):
    return json.loads(Path(path).read_text(encoding='utf-8'))


class Data:
    """读全部静态数据，一次。"""

    def __init__(self):
        self.anchors = jload(ANCHORS)
        dump = jload(DUMP)
        self.items = {x['id'] for x in dump['items']} - {'minecraft:air'}
        self.attrs = {x['id']: x.get('attrs', []) for x in dump['items']}
        self.apply_overrides()
        self.blocks = {b if isinstance(b, str) else b.get('id') for b in dump['blocks']}
        self.tags = collections.defaultdict(set)
        for x in dump['items']:
            for t in x.get('t', []):
                self.tags[t].add(x['id'])
        self.level = jload(CFG / 'liandong_level.json')
        self.res = registry_static.load_resources(['loot_table', 'worldgen/configured_feature',
                                                   'worldgen/placed_feature', 'worldgen/biome',
                                                   'neoforge/biome_modifier', 'gateways'])
        self.biome_tags = collections.defaultdict(set)
        for _, inner, reader in registry_static.iter_files(('data/',)):
            parts = inner.split('/')
            if len(parts) > 5 and parts[2:5] == ['tags', 'worldgen', 'biome'] and inner.endswith('.json'):
                obj = registry_static.parse_json(reader()) or {}
                self.biome_tags[parts[1] + ':' + '/'.join(parts[5:])[:-5]] |= {
                    v if isinstance(v, str) else v.get('id', '') for v in obj.get('values', [])}
        for path in (ROOT / 'pack/kubejs/data').rglob('*.json'):
            parts = path.relative_to(ROOT / 'pack/kubejs/data').parts
            kind, sub = registry_static.data_kind('/'.join(parts[1:]))
            if kind in self.res:
                obj = registry_static.parse_json(path.read_bytes())
                if obj is not None:
                    self.res[kind][parts[0] + ':' + sub[:-5]] = obj
        self.recipes = self.load_recipes(dump)
        self.items |= self.fluids  # 伪物品参与求解，报告里过滤
        self.full = {r['id']: r for r in jload(FULL)}
        self.spawn = jload(SPAWN)['biomes']

    def apply_overrides(self):
        """x4dump 是改配置之前导出的：补上改过的属性数值。KubeJS 战力上限按绝对值；
        Mek 工具 toml 按「包里版本 − 测试服现用版本」的差（重导 x4dump 后两边一致，差为 0）。"""
        for it, want in jload(CFG / 'liandong_power_caps.json')['items'].items():
            for x in self.attrs.get(it, []):
                if x['attribute'] in want and x.get('operation') == 'ADD_VALUE':
                    x['amount'] = want[x['attribute']]
        old, new = mek_toml(MEK_TOML_TEST), mek_toml(MEK_TOML_PACK)
        tools = ('sword', 'shovel', 'axe', 'pickaxe', 'hoe', 'paxel')
        slots = {'Boot': 'boots', 'Legging': 'leggings', 'Chestplate': 'chestplate', 'Helmet': 'helmet'}
        dmg, spd = 'minecraft:generic.attack_damage', 'minecraft:generic.attack_speed'
        for (mat, key), v in new.items():
            dv = v - old.get((mat, key), v)
            if not dv:
                continue
            if key == 'AttackDamage':
                tg = [(f'{mat}_{t}', dmg) for t in tools]
            elif key.endswith('Damage') and key[:-6].lower() in tools:
                tg = [(f'{mat}_{key[:-6].lower()}', dmg)]
            elif key.endswith('AtkSpeed') and key[:-8].lower() in tools:
                tg = [(f'{mat}_{key[:-8].lower()}', spd)]
            elif key == 'Toughness':
                tg = [(f'{mat}_{s}', 'minecraft:generic.armor_toughness') for s in slots.values()]
            elif key.endswith('Armor') and key[:-5] in slots:
                tg = [(f'{mat}_{slots[key[:-5]]}', 'minecraft:generic.armor')]
            else:
                continue
            for item, attr in tg:
                for x in self.attrs.get('mekanismtools:' + item, []):
                    if x['attribute'] == attr and x.get('operation') == 'ADD_VALUE':
                        x['amount'] += dv

    def expand(self, names):
        out = set()
        for n in names:
            out |= self.tags.get(n[1:], set()) if n.startswith('#') else {n}
        return out & self.items

    def load_recipes(self, dump):
        ingredients = [set(x.split()) & self.items for x in dump['ingredients']]
        catalog = jload(CFG / 'liandong_recipes.json')
        drop = set(catalog['removed']) | set(catalog['recipes'])
        out = []
        parser = reachability.Parser(self.items, self.tags)
        static = registry_static.load_resources(['recipe'])['recipe']
        self.unparsed = collections.Counter()

        def assembly_slots(obj):
            """序列组装的过渡物只在每步内部流转；原料与每步机器仍须可达。"""
            if not isinstance(obj, dict) or obj.get('type') != 'create:sequenced_assembly':
                return None
            transition = parser.alternatives(obj.get('transitional_item'))
            base = parser.alternatives(obj.get('ingredient'))
            steps = obj.get('sequence')
            if not transition or len(transition) != 1 or base is None or not isinstance(steps, list) or not steps:
                return None
            slots = [base]
            for step in steps:
                if not isinstance(step, dict):
                    return None
                step_slots, _ = parser.recipe(step)
                # 仅消除明确等于声明中间件的一格，其他同名原料及替代槽仍需来源。
                if transition not in step_slots:
                    return None
                step_slots.remove(transition)
                slots.extend(step_slots)
                machine = MACHINE.get(step.get('type'))
                if machine:
                    slots.append({machine})
            return slots

        for row in dump['recipes']:
            if row['id'] in drop or row['o'] not in self.items:
                continue
            slots = [ingredients[int(i)] for i in row['i'] if ingredients[int(i)]]
            assembly = assembly_slots(static.get(row['id']))
            if assembly is not None:
                slots = assembly
            if not row['i'] and assembly is None:  # 导出器读不出配料：读 jar 里的配方原文
                obj = static.get(row['id'])
                if isinstance(obj, dict):
                    slots = [x for x in parser.recipe(obj)[0] if x]
                if not slots:
                    self.unparsed[row['ty']] += 1
            out.append((row['id'], row['ty'], slots, {row['o']}))
        for rid, obj in catalog['recipes'].items():
            slots, outs = parser.recipe(obj)
            slots = [s for s in slots if s]
            assembly = assembly_slots(obj)
            if assembly is not None:
                slots = assembly
            if outs:
                out.append((rid, obj.get('type', ''), slots, outs))
        self.mech_loot, self.mech_out = set(), set()
        for m in self.anchors.get('mechanics', {}).get('list', []):
            slots = [{x for x in s if x in self.items or x.startswith('~')} for s in m['in']]
            if m.get('loot'):
                self.mech_loot.add(m['loot'])
                outs = set()
                reachability.loot_names(self.res['loot_table'].get(m['loot'], {}), outs)
                outs = self.expand(outs)
            else:
                outs = set(m['out'])
            outs = {x for x in outs if x in self.items or x.startswith('~')}
            out.append((m['id'], '机制', slots, outs))
            self.mech_out |= outs
        out = self.add_fluids(out, static, catalog['recipes'], parser, drop)

        def heat(rid, slots):  # Create 加热/超级加热配方要烈焰人燃烧室（里头得装一只烈焰人）
            obj = catalog['recipes'].get(rid) or static.get(rid)
            if isinstance(obj, dict) and obj.get('heat_requirement') in ('heated', 'superheated'):
                return list(slots) + [{'create:blaze_burner'}]
            return slots
        return [(rid, ty, heat(rid, slots), outs, MACHINE.get(ty) if MACHINE.get(ty) in self.items else None)
                for rid, ty, slots, outs in out]

    def add_fluids(self, out, static, extra, parser, drop):
        """流体和 Mek 化学品都当伪物品「~fluid:ID」：配方的流体配料并成一格、流体产物并进产物；水/岩浆是世界自带，桶＝流体。
        只约束「有已知产出」的流体（蜂蜜、牛奶这类代码里产出的不卡，避免误判不可得）。风扇加工的催化流体见锚点 catalysts。"""
        ftags = collections.defaultdict(set)
        for _, inner, reader in registry_static.iter_files(('data/',)):
            parts = inner.split('/')
            if len(parts) > 4 and parts[2:4] == ['tags', 'fluid'] and inner.endswith('.json'):
                obj = registry_static.parse_json(reader()) or {}
                ftags[parts[1] + ':' + '/'.join(parts[4:])[:-5]] |= {
                    v if isinstance(v, str) else v.get('id', '') for v in obj.get('values', [])}

        def tagx(t, seen=()):
            r = set()
            for v in ftags.get(t, ()):
                r |= tagx(v[1:], seen + (t,)) if v.startswith('#') and v[1:] not in seen else {v}
            return r

        def fluids_in(o):
            if isinstance(o, dict):
                f = o.get('fluid') or o.get('chemical')
                if isinstance(f, str) and f != 'minecraft:empty':
                    yield {f}
                    return
                ft = o.get('fluid_tag') or (o.get('tag') if 'amount' in o and 'fluid' in str(o.get('type', '')) else None)
                if isinstance(ft, str):
                    yield tagx(ft) or {'#' + ft}
                    return
                for k, v in o.items():
                    if not (k.endswith('output') or k in ('results', 'result', 'neoforge:conditions')):
                        yield from fluids_in(v)
            elif isinstance(o, list):
                for v in o:
                    yield from fluids_in(v)

        def fluids_out(o):
            if not isinstance(o, dict):
                return
            rs = list(o.get('results') or [])
            rs += [v for k, v in o.items() if k.endswith('output') and isinstance(v, dict)]
            for r in rs:
                if isinstance(r, dict) and 'amount' in r and (r.get('id') or r.get('fluid')) not in self.items:
                    yield r.get('id') or r.get('fluid')

        F = lambda f: '~fluid:' + f
        have = {r[0] for r in out}
        mods = {i.split(':')[0] for i in self.items}

        def cond_ok(obj):
            for c in obj.get('neoforge:conditions', []) or []:
                if isinstance(c, dict) and c.get('type') == 'neoforge:mod_loaded' and c.get('modid') not in mods:
                    return False
            return True

        for rid, obj in static.items():  # 导出器漏收的配方：只产流体/化学品的，和 Mek 的 item_output 类（如 HDPE 颗粒、钋颗粒）
            if rid in have or rid in drop or not isinstance(obj, dict) or not cond_ok(obj):
                continue
            fo = [f for f in fluids_out(obj) if f]
            io = [v for k, v in obj.items() if k.endswith('output') and isinstance(v, dict) and v.get('id') in self.items]
            if fo or (io and str(obj.get('type', '')).startswith('mekanism')):
                try:
                    slots, iouts = parser.recipe(obj)
                    slots = [x for x in slots if x]
                except Exception:
                    slots, iouts = [], set()
                for k, v in obj.items():  # Mek 的 item_output / main_output 等
                    if k.endswith('output') and isinstance(v, dict) and v.get('id') in self.items:
                        iouts = set(iouts) | {v['id']}
                out.append((rid, obj.get('type', ''), slots, set(iouts) | {F(f) for f in fo}))
        rows, produced = [], set()
        self.bucket_out = set()
        for rid, ty, slots, outs in out:
            obj = extra.get(rid) or static.get(rid)
            fin = list(fluids_in(obj)) if isinstance(obj, dict) and ty != '机制' else []
            fout = set(fluids_out(obj)) if isinstance(obj, dict) else set()
            produced |= fout | {x[7:] for x in outs if x.startswith('~fluid:')}
            rows.append((rid, ty, slots, set(outs) | {F(f) for f in fout if f}, fin))
        world = {'minecraft:water', 'minecraft:lava', 'minecraft:flowing_water', 'minecraft:flowing_lava'}
        for it in self.items:  # 桶：X_bucket → 流体 X
            if it.endswith('_bucket') and it != 'minecraft:bucket':
                f = it[:-7]
                produced.add(f)
                rows.append(('桶倒出 ' + it, '桶', [{it}], {F(f)}, []))
                rows.append(('装桶 ' + it, '桶', [{'minecraft:bucket'}, {F(f)}], {it}, []))
                self.bucket_out.add(it)
        self.fluid_free = collections.Counter()
        res = []
        for rid, ty, slots, outs, fin in rows:
            slots = list(slots)
            cat = self.anchors.get('catalysts', {}).get(ty)
            if cat:
                fin = fin + [{cat}]
            for fs in fin:
                fs = {f for f in fs if not f.startswith('#')}
                if fs & world:
                    continue
                if not fs & produced:
                    self.fluid_free.update(fs)
                    continue
                slots.append({F(f) for f in fs & produced})
            res.append((rid, ty, slots, outs))
        self.fluids = {F(f) for f in produced} | {F(f) for f in world}
        return res

    # ---------- 维度 ----------
    def biome_dim(self, biome):
        def in_tag(tag, seen=None):
            seen = seen or set()
            if tag in seen:
                return False
            seen.add(tag)
            for v in self.biome_tags.get(tag, ()):
                if v == biome or (v.startswith('#') and in_tag(v[1:], seen)):
                    return True
            return False
        ns = biome.split(':')[0]
        if ns == 'twilightforest':
            return 'twilight'
        if ns == 'undergarden':
            return 'undergarden'
        if in_tag('minecraft:is_nether') or in_tag('c:is_nether'):
            return 'nether'
        if in_tag('minecraft:is_end') or in_tag('c:is_end'):
            return 'end'
        return 'overworld'

    def biome_set(self, spec):
        """biome_modifier 的 biomes 字段 → 群系集合（标签展开）。"""
        allb = set(self.res['worldgen/biome']) | set(self.spawn)
        if isinstance(spec, dict):
            spec = spec.get('biomes', spec.get('values', []))
        if isinstance(spec, str):
            spec = [spec]
        out = set()
        for s in spec or []:
            if not isinstance(s, str):
                continue
            if s.startswith('#'):
                t0 = s[1:] if ':' in s else 'minecraft:' + s[1:]
                stack, seen = [t0], set()
                while stack:
                    t = stack.pop()
                    if t in seen:
                        continue
                    seen.add(t)
                    for v in self.biome_tags.get(t, ()):
                        (stack.append(v[1:]) if v.startswith('#') else out.add(v))
            else:
                out.add(s)
        return out & allb if out & allb else out


def stage_of_level(stages, level):
    return max((i for i, t in enumerate(stages) if level >= t), default=0)


def code_sources():
    """V5 底账里的代码获取路：精确行带 阶段+物品 的（正常）才算来源。
    规则行与未给阶段的行不参与阶段求解，避免把未核路径当已确认获取路。"""
    try:
        data = json.loads(LEDGER.read_text())
    except (OSError, ValueError):
        return []
    out = []
    for row in data.get('行', []):
        if str(row.get('来源', '')).endswith('*') or row.get('结论') != '正常':
            continue
        stage = row.get('阶段')
        if not isinstance(stage, int):
            continue
        for item in row.get('物品', []):
            iid = item.get('id') if isinstance(item, dict) else item
            if iid:
                out.append((iid, stage, row.get('理由', '')[:70]))
    return out


class Sources:
    """非配方来源：{物品: [(阶, 渠道, 说明)]}。"""

    def __init__(self, d):
        self.d = d
        self.src = collections.defaultdict(list)
        self.dims = d.anchors['dimensions']
        self.fish_stage = {}
        self.pending_entity = []
        self.world()
        self.tide()
        self.mobs_and_chests()
        boss = {b['id']: b.get('source_stage', b['stage']) for b in d.level['bosses']}
        for it, ent, why in self.pending_entity:
            st, ewhy = self.entity_stage(ent, boss)
            self.add({it} & d.items, st, '世界', f'{why}（装进 {ewhy}）')
        self.config()
        for item, st, why in code_sources():
            self.add({item} & d.items, st, '代码', why)

    def add(self, items, stage, channel, why):
        for it in items:
            self.src[it].append((stage, channel, why))

    def world(self):
        d, dims = self.d, self.dims
        res = d.res
        blocks_all = d.blocks
        # 已放置特征 → 群系最低阶
        pf_stage = {}
        for bid, b in res['worldgen/biome'].items():
            st = dims[d.biome_dim(bid)]
            for step in b.get('features', []):
                for pf in (step if isinstance(step, list) else [step]):
                    if isinstance(pf, str):
                        pf_stage[pf] = min(pf_stage.get(pf, INF), st)
        for mod in res['neoforge/biome_modifier'].values():
            if not isinstance(mod, dict) or 'features' not in mod:
                continue
            biomes = d.biome_set(mod.get('biomes', []))
            st = min((dims[d.biome_dim(b)] for b in biomes), default=0)
            feats = mod['features']
            for pf in ([feats] if isinstance(feats, str) else feats if isinstance(feats, list) else []):
                if isinstance(pf, str):
                    pf_stage[pf] = min(pf_stage.get(pf, INF), st)
        # 已放置特征 → 配置特征；配置特征里引用的已放置特征（随机选择器）继承阶
        cf_stage = {}
        changed = True
        while changed:
            changed = False
            for pid, pf in res['worldgen/placed_feature'].items():
                st = pf_stage.get(pid)
                if st is None:
                    continue
                f = pf.get('feature') if isinstance(pf, dict) else None
                if isinstance(f, str) and st < cf_stage.get(f, INF):
                    cf_stage[f] = st
                    changed = True
            for cid, cf in res['worldgen/configured_feature'].items():
                st = cf_stage.get(cid)
                if st is None:
                    continue
                for s in reachability.strings(cf):
                    if s in res['worldgen/placed_feature'] and st < pf_stage.get(s, INF):
                        pf_stage[s] = st
                        changed = True
                    if s in res['worldgen/configured_feature'] and st < cf_stage.get(s, INF):
                        cf_stage[s] = st
                        changed = True
        block_stage = {}
        in_struct = self.by_structure(set(res['worldgen/configured_feature']) | set(res['worldgen/placed_feature']))
        for pid, pf in res['worldgen/placed_feature'].items():
            f = pf.get('feature') if isinstance(pf, dict) else None
            if pid in in_struct and isinstance(f, str) and in_struct[pid][0] < in_struct.get(f, (INF,))[0]:
                in_struct[f] = in_struct[pid]
        for cid, cf in res['worldgen/configured_feature'].items():
            if cid not in cf_stage and cid in in_struct:  # 结构模板池里放的地物（如末地城堡的紫颂）
                cf_stage[cid] = in_struct[cid][0]
            st = cf_stage.get(cid)
            why = cid
            if st is None:  # 没找到放置处（树苗/代码放置）：按 ID 猜维度
                ns = cid.split(':')[0]
                st = 2 if 'nether' in cid or 'crimson' in cid or 'warped' in cid else 4 if 'end' in cid.split(':')[1].split('_') \
                    else d.anchors['namespace_default'].get(ns, 0)
                why = cid + '（未找到放置群系，按 ID 猜）'
            for s in reachability.strings(cf):
                if ':' in s and (s in d.items or s.endswith('_ore') or s in blocks_all):
                    if st < block_stage.get(s, (INF,))[0]:
                        block_stage[s] = (st, why)
        for dim, names in d.anchors['surface'].items():
            if dim.startswith('_'):
                continue
            for n in names.split():
                s = 'minecraft:' + n
                if dims[dim] < block_stage.get(s, (INF,))[0]:
                    block_stage[s] = (dims[dim], '地表 ' + dim)
        cs = d.anchors.get('code_sources', {})
        for why, names in reachability.CODE_SOURCES.items():
            for n in names.split():
                st = cs.get(n, cs.get(n.split(':')[0] + ':*', 0))
                if isinstance(st, str):  # entity:<生物>：等生物阶算出来再加（见 __init__）
                    self.pending_entity.append((n, st.split(':', 1)[1], why))
                    continue
                block_stage.setdefault(n, (st, why if not st else f'{why}（锚点 code_sources 阶{st}）'))
        drops = {}
        for name, table in res['loot_table'].items():
            path = name.split(':', 1)[1]
            if path.startswith('blocks/'):
                found = set()
                reachability.loot_names(table, found)
                drops[name.split(':')[0] + ':' + path[7:]] = d.expand(found)
        self.block_drops = drops
        for blk, (st, why) in block_stage.items():
            self.add({blk} & d.items, st, '世界', why)
            self.add(drops.get(blk, set()) - {blk}, st, '世界', '挖 ' + blk + '（' + why + '）')

    def entity_stage(self, ent, boss):
        if ent in boss:
            return boss[ent], '首领 ' + ent
        best = None
        for b, cats in self.d.spawn.items():
            for rows in cats.values():
                if any(r[0] == ent for r in rows):
                    st = self.dims[self.d.biome_dim(b)]
                    if best is None or st < best[0]:
                        best = (st, f'{ent} 自然刷新于 {b}')
        if best:
            return best
        if ent in self.fish_stage:
            return self.fish_stage[ent], f'{ent}（Tide 钓鱼维度）'
        se = self.struct_entities().get(ent)
        if se:
            return se
        ov = self.d.anchors['entities']
        if ent in ov:
            return ov[ent], f'{ent}（结构专属，锚点表）'
        ns = ent.split(':')[0]
        return self.d.anchors['namespace_default'].get(ns, 0), f'{ent}（无自然刷新记录，按命名空间）'

    def struct_entities(self):
        """结构里摆着/刷怪笼刷的生物 → (最低阶, 结构)。结构阶＝max(所在维度阶, 箱子规则按结构 ID 匹配的阶)。
        比锚点表优先：锚点只在结构数据里找不到时兜底（11-08 烈焰人：锚点写阶2，Nova 主世界战斗神殿就有烈焰人房间）。"""
        if getattr(self, '_se', None) is not None:
            return self._se
        d, out = self.d, {}
        ents = {e for e in d.anchors['entities'] if not e.startswith('_')}
        for rows in d.spawn.values():
            for cat in rows.values():
                ents |= {r[0] for r in cat}
        for sid, (bio, found) in structmap.loot_by_structure(ents).items():
            bs = d.biome_set(bio) if bio else set()
            st = min((self.dims[d.biome_dim(b)] for b in bs), default=None)
            if st is None:
                continue
            st = max(st, next((t for pat, t in d.anchors['chests']['rules'] if re.search(pat, sid)), 0))
            for e in found:
                if st < out.get(e, (INF,))[0]:
                    out[e] = (st, f'{e} 在结构 {sid} 里（刷怪笼/摆放）')
        self._se = out
        return out

    def by_structure(self, names):
        """{名字（战利品表/地物）: (所在结构最低维度阶, 结构)}，走结构→模板池→处理器→nbt。"""
        d, out = self.d, {}
        for sid, (bio, found) in structmap.loot_by_structure(names).items():
            bs = d.biome_set(bio) if bio else set()
            st = min((self.dims[d.biome_dim(b)] for b in bs), default=None)
            if st is None:
                continue
            for t in found:
                if st < out.get(t, (INF,))[0]:
                    out[t] = (st, sid)
        return out

    def mobs_and_chests(self):
        d = self.d
        boss = {b['id']: b.get('source_stage', b['stage']) for b in d.level['bosses']}
        rules = [(re.compile(p), s) for p, s in d.anchors['chests']['rules']]
        # 结构 → 群系 → 维度：表在哪些结构里生成，取最低维度阶
        struct_st = self.by_structure(set(d.res['loot_table']))
        for name, table in d.res['loot_table'].items():
            ns, path = name.split(':', 1)
            if name in d.mech_loot:
                continue
            found = set()
            reachability.loot_names(table, found)
            found = d.expand(found)
            if not found:
                continue
            if ns == 'liandong' and path.startswith('boss/'):
                ent = next((b for b in boss if b.split(':')[1] == path[5:]), None)
                if ent:
                    self.add(found, boss[ent], '掉落', '首领 ' + ent + '（' + name + '）')
                    continue
            if path.startswith('entities/'):
                ent = ns + ':' + path[9:].split('/')[0]
                st, why = self.entity_stage(ent, boss)
                self.add(found, st, '掉落', why)
            elif path.startswith('blocks/'):
                continue
            elif any(k in path for k in ('chest', 'archaeology', 'gameplay', 'fishing', 'dungeon', 'loot', 'boss/', 'quench/', 'pages/')):
                if 'gameplay/' in path and 'fishing' not in path and 'hero_of_the_village' not in path \
                        and 'cat_morning' not in path and 'sniffer' not in path and 'piglin' not in path:
                    continue
                st, why = next((s for p, s in rules if p.search(name)), None), name
                if st is None and name in struct_st:
                    st, sid = struct_st[name]
                    why = f'{name}（结构 {sid}）'
                if st is None:
                    st = 2 if 'piglin' in path else d.anchors['namespace_default'].get(ns, 0)
                self.add(found, st, '箱子', why)
        for ent, items in d.anchors.get('code_drops', {}).items():
            if not ent.startswith('_'):
                st, why = self.entity_stage(ent, boss)
                self.add(set(items) & d.items, st, '掉落', why + '（代码掉落）')
        # 门关：奖励阶＝波次里最难的生物
        for gid, g in d.res['gateways'].items():
            ents = [e.get('entity') for w in g.get('waves', []) for e in w.get('entities', []) if e.get('entity')]
            st = max((self.entity_stage(e, boss)[0] for e in ents), default=0)
            st = max([st] + [s for pat, s in d.anchors.get('gateways', {}).get('rules', []) if re.search(pat, gid)])
            found = set()
            for r in g.get('rewards', []):
                for key in ('stack', 'item'):
                    v = r.get(key)
                    if isinstance(v, dict) and v.get('id'):
                        found.add(v['id'])
                    elif isinstance(v, str):
                        found.add(v)
            self.add(found & d.items, st, '门关', gid)

    def tide(self):
        """Tide 自己的钓鱼表（不走战利品表）：鱼和钓上来的箱子按维度条件定阶。"""
        import zipfile
        d, dims, ids = self.d, self.dims, self.d.anchors['dim_ids']
        jars = sorted((ROOT / 'test-server/mods').glob('tide-*.jar'))
        if not jars:
            return
        with zipfile.ZipFile(jars[-1]) as z:
            for n in z.namelist():
                if not (n.startswith('data/tide/fishing/') and n.endswith('.json')):
                    continue
                obj = registry_static.parse_json(z.read(n)) or {}
                st = 0
                for c in obj.get('conditions', []):
                    if c.get('type') == 'tide:dimension':
                        st = min((dims.get(ids.get(x, ''), 0) for x in c.get('dimensions', [])), default=0)
                why = 'Tide 钓鱼 ' + n.split('fishing/')[1][:-5]
                if obj.get('fish'):
                    self.add({obj['fish'], obj.get('bucket', '')} & d.items, st, '钓鱼', why)
                    self.fish_stage[obj['fish']] = st
                if obj.get('loot_table'):
                    found = set()
                    reachability.loot_names(d.res['loot_table'].get(obj['loot_table'], {}), found)
                    self.add(d.expand(found), st, '钓鱼', why)

    def config(self):
        d = self.d
        eco = jload(CFG / 'liandong_economy.json')
        for key, e in eco.get('goods', {}).items():
            self.add({e.get('item')} & d.items, 0, '商店', f'商店 goods.{key}')
        for key, e in eco.get('system', {}).get('buy', {}).items():
            self.add({e.get('item')} & d.items, 0, '商店', f'system.buy.{key}')
        for isl, data in eco.get('island', {}).items():
            for key, e in data.get('goods', {}).items():
                self.add({e.get('item')} & d.items, 0, '商店', f'岛专卖 {isl}.{key}')
        for r in d.level.get('rewards', []):
            # 等级与文明阶独立，安身玩家也能持续积累等级；领取等级奖励不要求晋升。
            self.add({x['id'] for x in r.get('items', [])} & d.items, 0, '等级奖励', f"等级 {r['level']} 奖励（等级不授阶）")
        col = jload(CFG / 'liandong_collections.json')
        for i, r in enumerate(col.get('tier_rewards', [])):
            self.add({x['id'] for x in r.get('items', [])} & d.items, 1 if i < 3 else 2, '收藏奖励', f'收藏 {i + 1} 档')
        self.col = col

    def milestones(self, best):
        """收藏里程碑阶＝凑够该点数最早在第几阶：每条收藏满档 tiers 个点，收藏阶＝其目标里最容易那件/那种生物的阶。"""
        d, col = self.d, self.col
        boss = {b['id']: b.get('source_stage', b['stage']) for b in d.level['bosses']}
        cst = []
        for c in col.get('collections', []):
            if c['kind'] == 'killed':
                st = min(self.entity_stage(e, boss)[0] for e in c['targets'])
            elif c['kind'] in ('custom', 'harvest'):
                st = 0
            else:
                st = min((best[t][0] for t in c['targets'] if t in best), default=INF)
            cst.append((st, len(c.get('tiers', []))))
        # 阶数按该存档的有效阶段配置算（十阶即为 0–9），不写死 8 阶
        stages = len(d.level.get('stages', []))
        for r in col.get('milestones', []):
            need = r.get('points', 0)
            st = next((s for s in range(stages) if sum(n for a, n in cst if a <= s) >= need), None)
            if st is None:
                # 当前阶段配置里凑不够点数：不产生任何档次来源，避免虚报可获取
                continue
            self.add({x['id'] for x in r.get('items', [])} & d.items, st, '收藏奖励',
                     f"收藏 {need} 点里程碑（凑够点数最早阶{st}）")


def solve(d, src, skip_channels=(), extra_block=None):
    """不动点：{物品: (阶, 说明, 路线)}。路线＝('src', 渠道) 或 ('recipe', rid, [选中的配料], 机器)。"""
    best = {}
    for it, rows in src.src.items():
        for st, ch, why in rows:
            if ch in skip_channels or (extra_block and extra_block(it, ch, why, st)):
                continue
            if st < best.get(it, (INF,))[0]:
                best[it] = (st, f'{ch}：{why}', ('src', ch))
    # 台账说明只供审计；可达来源须由上面的显式阶段证据或下游配方证明。
    changed = True
    while changed:
        changed = False
        for rid, ty, slots, outs, machine in d.recipes:
            gate, pick = 0, []
            if machine:
                if machine not in best:
                    continue
                gate = best[machine][0]
            ok = True
            for slot in slots:
                cand = min(((best[i][0], i) for i in slot if i in best), default=None)
                if cand is None:
                    ok = False
                    break
                gate = max(gate, cand[0])
                pick.append(cand[1])
            if not ok:
                continue
            for o in outs:
                if gate < best.get(o, (INF,))[0]:
                    best[o] = (gate, f'配方 {rid}（{ty}）', ('recipe', rid, pick, machine))
                    changed = True
        # 放置后掉落（方块拆了掉别的）
        for blk, drops in src.block_drops.items():
            if blk in best:
                for it in drops:
                    if best[blk][0] < best.get(it, (INF,))[0]:
                        best[it] = (best[blk][0], f'拆 {blk}', ('src', '拆方块'))
                        changed = True
    return best


def route(best, item, depth=0, seen=None, limit=6):
    """最短路线：沿每一步里阶段最高的那件配料往回走，直到来源。"""
    seen = seen or set()
    if item not in best or item in seen or depth > limit:
        return []
    seen.add(item)
    st, why, r = best[item]
    line = [f'{item}［阶{st}］← {why}']
    if r[0] == 'recipe':
        nxt = sorted(r[2] + ([r[3]] if r[3] else []), key=lambda i: -best.get(i, (0,))[0])
        if nxt and best.get(nxt[0], (0,))[0] == st and st > 0:
            line += route(best, nxt[0], depth + 1, seen, limit)
        elif nxt:
            line += route(best, nxt[0], depth + 1, seen, limit)
    return line


def dps(dmg, spd):
    return (1 + dmg) * max(0.1, 4 + (spd if spd is not None else -2.4))


def design(d, it, canon):
    """设计阶与依据列表。"""
    a = d.anchors
    out = []
    for pat, st, why in a['items']['rules']:
        if re.search(pat, it):
            out.append((st, '锚点 ' + why))
    attrs = d.attrs.get(it, [])
    if re.search(a['flight']['ids'], it) or any(x['attribute'] == 'apothic_attributes:elytra_flight' and x['amount'] > 0
                                                for x in attrs):
        out.append((a['flight']['stage'], '能飞（§5.1 阶3 飞机）'))
    armor = collections.defaultdict(float)
    dmg = spd = None
    for x in attrs:
        if x.get('operation') != 'ADD_VALUE':
            continue
        if x['attribute'] in ('minecraft:generic.armor', 'minecraft:generic.armor_toughness'):
            armor[x.get('slot', '')] += x['amount']
        if x.get('slot') == 'MAINHAND' and x['attribute'] == 'minecraft:generic.attack_damage':
            dmg = (dmg or 0) + x['amount']
        if x.get('slot') == 'MAINHAND' and x['attribute'] == 'minecraft:generic.attack_speed':
            spd = (spd or 0) + x['amount']
    for slot, v in armor.items():
        if slot in DIAMOND:
            delta = v - DIAMOND[slot]
            st = next(s for lim, s in a['power']['armor_delta'] if delta <= lim)
            if st:
                out.append((st, f'护甲 {slot} {v:g}（钻石 {DIAMOND[slot]}，多 {delta:g}）'))
    if dmg:
        ratio = dps(dmg, spd) / dps(DIAMOND_SWORD, -2.4)
        st = next(s for lim, s in a['power']['weapon_dps_ratio'] if ratio <= lim)
        if st:
            out.append((st, f'每秒伤害 {dps(dmg, spd):.1f}（钻石剑 11.2 的 {ratio:.2f} 倍）'))
    c = canon.get(it)
    if c and c[0] > 0:
        out.append((c[0], '正当渠道阶（不算商店/等级奖励/收藏奖励）'))
    return out


def load_known():
    if not KNOWN.exists():
        return {}
    return {k: v for k, v in jload(KNOWN).items() if not k.startswith('_')}


def analyse(d=None, quiet=False):
    d = d or Data()
    src = Sources(d)
    src.milestones(solve(d, src))
    full = solve(d, src)
    canon = solve(d, src, skip_channels=OFFCHAIN)
    gap = d.anchors['rules']['gap']
    issues = []
    for it in sorted(d.items):
        if it not in full or it.startswith('~'):
            continue
        reasons = design(d, it, canon)
        if not reasons:
            continue
        des, why = max(reasons)
        act = full[it][0]
        pw = [r for r in reasons if r[1].startswith(('护甲 ', '每秒伤害 '))]
        if pw and max(pw)[0] - act >= d.anchors['rules']['power_gap'] and des - act < gap:
            des, why = max(pw)
        if des - act >= gap or (why.startswith(('护甲 ', '每秒伤害 ')) and des - act >= d.anchors['rules']['power_gap']):
            kind = '买/领来的捷径' if why.startswith('正当渠道') else '跳阶'
            issues.append({'物品': it, '设计阶': des, '实际最早阶': act, '差': des - act, '类': kind,
                           '设计依据': why, '路线': route(full, it)})
    # 同一根因只修一次：按路线最底层来源聚合
    issues.sort(key=lambda r: (-r['差'], -r['设计阶'], r['物品']))
    known = load_known()
    unrec = [r for r in issues if r['物品'] not in known]
    # 钻空子报告：每阶能拿到的最强穿戴/武器/飞行/里程碑；以及「不打首领、不进下界」能拿到的
    def power(it):
        v = 0
        for x in d.attrs.get(it, []):
            if x.get('operation') == 'ADD_VALUE' and x['attribute'] in (
                    'minecraft:generic.armor', 'minecraft:generic.armor_toughness'):
                v += x['amount']
        return v

    def dmg(it):
        at = {}
        for x in d.attrs.get(it, []):
            if x.get('slot') == 'MAINHAND' and x.get('operation') == 'ADD_VALUE':
                at[x['attribute']] = at.get(x['attribute'], 0) + x['amount']
        v = at.get('minecraft:generic.attack_damage')
        return round(dps(v, at.get('minecraft:generic.attack_speed')), 1) if v else 0

    def top(best, upto, key, n=5):
        rows = [(key(i), i) for i, v in best.items() if v[0] <= upto and not i.startswith('~') and key(i) > 0]
        return [f'{i}（{k:g}，阶{best[i][0]}）' for k, i in sorted(rows, reverse=True)[:n]]

    def flies(i):
        return 1 if any(r[1].startswith('能飞') for r in design(d, i, {})) else 0

    def mile(i):
        return 1 if any(r[1].startswith('锚点') for r in design(d, i, {})) else 0

    # 只用阶0–1 的来源（不进下界/地下花园/末地、不打阶2以上首领、不靠燃烧室这类代码来源）：配方照算
    nether_boss = solve(d, src, extra_block=lambda it, ch, why, st: st >= 2)
    exploit = {}
    for s in range(len(d.level['stages'])):
        exploit[f'阶{s}'] = {'最强护甲件': top(full, s, power), '最强武器': top(full, s, dmg),
                            '能飞': top(full, s, flies, 8), '里程碑': top(full, s, mile, 12)}
    exploit['只用阶0–1来源'] = {'最强护甲件': top(nether_boss, 2, power), '最强武器': top(nether_boss, 2, dmg),
                                    '能飞': top(nether_boss, 2, flies, 8), '里程碑': top(nether_boss, 2, mile, 12)}
    real = {k: v for k, v in full.items() if not k.startswith('~')}
    dist = collections.Counter(v[0] for v in real.values())
    report = {'口径': __doc__.split('\n\n')[1], '物品数': len([i for i in d.items if not i.startswith('~')]), '有阶段': len(real),
              '阶段分布': {str(k): dist[k] for k in sorted(dist)}, '跳阶': issues, '未记录': [r['物品'] for r in unrec],
              '钻空子': exploit,
              '阶段': {it: {'阶': v[0], '依据': v[1]} for it, v in sorted(full.items()) if not it.startswith('~')}}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps(report, ensure_ascii=False, indent=0), encoding='utf-8')
    return d, full, canon, issues, unrec, exploit


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--item', nargs='*', default=[])
    ap.add_argument('--quiet', action='store_true')
    ap.add_argument('--exploit', action='store_true')
    a = ap.parse_args()
    d, full, canon, issues, unrec, exploit = analyse()
    if a.item:
        for it in a.item:
            print('\n'.join(route(full, it, limit=12)) or f'{it} 拿不到')
            print('  设计：', design(d, it, canon))
        return 0
    nreal = [i for i in d.items if not i.startswith('~')]
    print(f'阶段体检：{sum(1 for i in nreal if i in full)}/{len(nreal)} 件有阶段；跳阶 {len(issues)} 条，已记录 {len(issues) - len(unrec)}，未记录 {len(unrec)}')
    if a.exploit:
        print(json.dumps(exploit, ensure_ascii=False, indent=1))
    if not a.quiet:
        for r in [x for x in issues if x['物品'] in set(y['物品'] for y in unrec)][:40]:
            print(f"  {r['物品']} 设计{r['设计阶']}/实际{r['实际最早阶']}（{r['类']}：{r['设计依据']}）")
            for line in r['路线'][:4]:
                print('      ' + line)
    return 1 if unrec else 0


if __name__ == '__main__':
    sys.exit(main())
