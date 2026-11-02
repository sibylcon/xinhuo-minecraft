#!/usr/bin/env python3
"""可达性审计（只读，不起服）：从世界生成、掉落、系统商店出发，把全部配方推到不动点，列拿不到的物品。

结论写 tools/reports/reachability/report.json；python3 tools/scripts/reachability.py 打印摘要。
偏乐观：流体/化学品当免费，所有首领都算打得过，结构 nbt 里的方块和村民交易不算来源（后者会有假阳性，要人工筛）。
用途是找卡死的硬锁；「够不够用」不在这里算。
物品全集来自静态扫描，混有贴图变体，全包物品数和不可得清单以 fullaudit.py 为准。
"""
import collections
import json
import re
import sys
from pathlib import Path

import registry_static

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/reachability/report.json'
ID = re.compile(r'^[a-z0-9_.-]+:[a-z0-9_./-]+$')
OUTPUT_KEYS = {'result', 'results', 'output', 'outputs', 'output_item', 'output_items', 'mainOutput', 'secondaryOutput',
               'itemOutput', 'item_output', 'itemOutputs', 'byproduct', 'byproducts', 'extraOutput', 'chemicalOutput',
               'fluidOutput', 'gasOutput', 'keepHeldItem'}
SKIP_KEYS = {'type', 'neoforge:conditions', 'conditions', 'group', 'category', 'pattern', 'show_notification', 'components',
             'processingTime', 'processing_time', 'cookingtime', 'experience', 'count', 'amount', 'chance', 'duration'}
# 世界地表一定有、但不走 configured_feature 的方块
SURFACE = '''stone deepslate dirt grass_block sand red_sand gravel clay netherrack soul_sand soul_soil basalt blackstone
end_stone water_bucket ice snow_block snowball sandstone tuff calcite terracotta obsidian bedrock mycelium podzol'''.split()


# 代码写的来源，读不出 JSON，逐条注明由哪种机制产出（10-31 Claude 读模组机制）
CODE_SOURCES = {
    'AE2 陨石结构': 'ae2:calculation_processor_press ae2:engineering_processor_press ae2:logic_processor_press ae2:silicon_press ae2:sky_stone_block',
    'AE2 物质聚合/石英芽生长': 'ae2:matter_ball ae2:singularity ae2:small_quartz_bud ae2:quartz_cluster',
    '新生魔艺世界树': 'ars_nouveau:blue_archwood_log ars_nouveau:purple_archwood_log ars_nouveau:green_archwood_log ars_nouveau:red_archwood_log',
    '新生魔艺使魔': 'ars_nouveau:whirlisprig_shards ars_nouveau:wixie_shards ars_nouveau:drygmy_shard ars_nouveau:starbuncle_shards',
    '神化宝石粉碎/词缀掉落': 'apotheosis:gem_dust apotheosis:gem',
    '原版交互': 'minecraft:dragon_head minecraft:firework_star create:blaze_burner',
    '暮色结构': 'twilightforest:castle_brick twilightforest:etched_nagastone twilightforest:mazestone twilightforest:underbrick',
    '屠宰系统（代码切分）': '',
}


def resolve_tags(raw):
    memo = {}

    def expand(tag, stack=()):
        if tag in memo:
            return memo[tag]
        found = set()
        for member in raw.get(tag, []):
            if not isinstance(member, str):
                continue
            if member.startswith('#'):
                if member[1:] not in stack:
                    found |= expand(member[1:], stack + (tag,))
            else:
                found.add(member)
        memo[tag] = found
        return found

    return {tag: expand(tag) for tag in raw}


class Parser:
    def __init__(self, items, tags):
        self.items, self.tags = items, tags

    def outputs(self, node, found):
        if isinstance(node, str):
            if node in self.items:
                found.add(node)
        elif isinstance(node, list):
            for value in node:
                self.outputs(value, found)
        elif isinstance(node, dict):
            for key in ('item', 'id', 'name'):
                if isinstance(node.get(key), str) and node[key] in self.items:
                    found.add(node[key])
            for key, value in node.items():
                if key in ('item', 'id', 'name') and isinstance(value, dict):
                    self.outputs(value, found)
            if 'stacks' in node:
                self.outputs(node['stacks'], found)

    def alternatives(self, node):
        """一个格子能填什么；返回集合，或 None 表示这不是物品格子。"""
        if isinstance(node, str):
            if node in self.items:
                return {node}
            return None
        if isinstance(node, list):
            merged = set()
            hit = False
            for value in node:
                alt = self.alternatives(value)
                if alt is not None:
                    merged |= alt
                    hit = True
            return merged if hit else None
        if isinstance(node, dict):
            if 'fluid' in node or 'chemical' in node or 'gas' in node or 'infuse_type' in node:
                return None
            if isinstance(node.get('tag'), str):
                return self.tags.get(node['tag']) if node['tag'] in self.tags else None
            for key in ('item', 'id', 'items'):
                if key in node:
                    if isinstance(node[key], str) and node[key] not in self.items:
                        return set()  # 指向不存在的物品：这条配方载入不了
                    return self.alternatives(node[key])
            for key in ('children', 'ingredient', 'value', 'base'):
                if key in node:
                    return self.alternatives(node[key])
        return None

    def slots(self, node, key, found):
        if isinstance(node, list):
            if key in ('ingredient', 'input', 'item_input', 'catalyst'):
                alt = self.alternatives(node)
                if alt is not None:
                    found.append(alt)
                return
            for value in node:
                alt = self.alternatives(value)
                if alt is not None:
                    found.append(alt)
                else:
                    self.slots(value, key, found)
            return
        if isinstance(node, dict):
            alt = self.alternatives(node)
            if alt is not None:
                found.append(alt)
                return
            for sub, value in node.items():
                if sub not in OUTPUT_KEYS and sub not in SKIP_KEYS and 'output' not in sub.lower():
                    self.slots(value, sub, found)

    def recipe(self, obj):
        outs, slots = set(), []
        for key, value in obj.items():
            if key in OUTPUT_KEYS or 'output' in key.lower():  # chemical_output 这类不是原料
                self.outputs(value, outs)
            elif key == 'key' and isinstance(value, dict):
                for slot in value.values():
                    alt = self.alternatives(slot)
                    if alt is not None:
                        slots.append(alt)
            elif key not in SKIP_KEYS:
                self.slots(value, key, slots)
        return slots, outs


def condition_state(cond, loaded):
    """True/False 能判定；None 是看不懂的模组自定义条件，取反后仍是 None，不能因此把配方判死。"""
    kind = cond.get('type', cond.get('condition', ''))
    if kind in ('neoforge:mod_loaded', 'mekanism:mod_version_loaded'):
        return cond.get('modid') in loaded
    if kind == 'neoforge:not':
        state = condition_state(cond.get('value', {}), loaded)
        return None if state is None else not state
    if kind in ('neoforge:and', 'neoforge:or'):
        states = [condition_state(c, loaded) for c in cond.get('values', [])]
        decided = False if kind == 'neoforge:and' else True
        if decided in states:
            return decided
        return None if None in states else not decided
    return None


def condition_ok(cond, loaded):
    return condition_state(cond, loaded) is not False


def loot_names(node, found):
    if isinstance(node, dict):
        if node.get('type') in ('minecraft:item', 'item') and isinstance(node.get('name'), str):
            if node.get('weight', 1) > 0:
                found.add(node['name'])
        if node.get('type') in ('minecraft:tag', 'tag') and isinstance(node.get('name'), str):
            found.add('#' + node['name'])
        for value in node.values():
            loot_names(value, found)
    elif isinstance(node, list):
        for value in node:
            loot_names(value, found)


def strings(node):
    if isinstance(node, str):
        yield node
    elif isinstance(node, dict):
        for value in node.values():
            yield from strings(value)
    elif isinstance(node, list):
        for value in node:
            yield from strings(value)


def main():
    snap = json.load(open(ROOT / 'tools/reports/registry/snapshot.json'))
    items = set(snap['registries']['items'])
    blocks = set(snap['registries'].get('blocks', []))
    tags = resolve_tags(snap['tags']['items'])
    loaded = {i.split(':')[0] for i in items} | {'minecraft', 'neoforge'}
    res = registry_static.load_resources(['recipe', 'loot_table', 'worldgen/configured_feature', 'loot_modifiers'])
    catalog = json.load(open(ROOT / 'pack/kubejs/config/liandong_recipes.json'))
    # pack/kubejs/data 不在 jar 里，和 jar 同样按路径归类后叠上去
    for path in (ROOT / 'pack/kubejs/data').rglob('*.json'):
        parts = path.relative_to(ROOT / 'pack/kubejs/data').parts
        kind, sub = registry_static.data_kind('/'.join(parts[1:]))
        if kind in res:
            obj = registry_static.parse_json(path.read_bytes())
            if obj is not None:
                res[kind][parts[0] + ':' + sub[:-5]] = obj
    recipes = dict(res['recipe'])
    recipes.update(catalog['recipes'])
    for rid in catalog['removed']:
        recipes.pop(rid, None)

    parser = Parser(items, tags)
    parsed = []
    for rid, obj in recipes.items():
        if not isinstance(obj, dict):
            continue
        if not all(condition_ok(c, loaded) for c in obj.get('neoforge:conditions', [])):
            continue
        slots, outs = parser.recipe(obj)
        if outs:
            parsed.append((rid, slots, outs))

    def expand(names):
        out = set()
        for name in names:
            if name.startswith('#'):
                out |= tags.get(name[1:], set())
            else:
                out.add(name)
        return out & items

    block_drops = {}
    seeds, origin, sources = set(), {}, collections.defaultdict(list)

    def seed(found, why):
        for item in found:
            sources[item].append(why)
            if item not in seeds:
                seeds.add(item)
                origin[item] = why

    for name, table in res['loot_table'].items():
        found = set()
        loot_names(table, found)
        found = expand(found)
        path = name.split(':', 1)[1]
        if path.startswith('blocks/'):
            block_drops[name.split(':')[0] + ':' + path[7:]] = found
        elif path.startswith('entities/'):
            seed(found, '掉落 ' + name)
        elif 'liandong:' in name and path.startswith(('boss/', 'quench/', 'pages/')):
            seed(found, '追加 ' + name)
        elif 'chest' in path or 'archaeology' in path or 'gameplay' in path or 'fishing' in path or 'loot' in path or 'dungeon' in path:
            seed(found, '箱子/钓鱼 ' + name)
    world_blocks = set()
    for cfg in res['worldgen/configured_feature'].values():
        world_blocks |= {s for s in strings(cfg) if s in blocks}
    world_blocks |= {'minecraft:' + s for s in SURFACE if 'minecraft:' + s in blocks}
    seed(world_blocks & items, '世界生成')
    for block in world_blocks:
        seed(block_drops.get(block, set()), '世界方块 ' + block)
    for why, names in CODE_SOURCES.items():
        seed(set(names.split()) & items, why)
    economy = json.load(open(ROOT / 'pack/kubejs/config/liandong_economy.json'))
    shop = {s for s in strings(economy) if s in items}
    seed(shop, '系统商店/经济配置')

    reached = set(seeds)
    via = {}
    changed = True
    while changed:
        changed = False
        for item in list(reached):
            for drop in block_drops.get(item, ()):
                if drop not in reached:
                    reached.add(drop)
                    via[drop] = '放置后掉落 ' + item
                    changed = True
        for rid, slots, outs in parsed:
            if outs <= reached:
                continue
            if all(slot & reached or all('incomplete' in i or 'unprocessed' in i for i in slot) for slot in slots):
                for out in outs - reached:
                    reached.add(out)
                    via[out] = rid
                changed = True

    missing = items - reached
    blockers = collections.Counter()
    producers = collections.defaultdict(list)
    for rid, slots, outs in parsed:
        for out in outs:
            producers[out].append((rid, slots))
    for item in missing:
        for rid, slots in producers[item]:
            for slot in slots:
                if not slot & reached:
                    blockers[min(slot) if slot else '(配方引用了不存在的物品)'] += 1
    noisy = re.compile(r'spawn_egg|creative|debug|command_block|structure_|jigsaw|barrier|^mcw|^handcrafted')
    real = sorted(i for i in missing if not noisy.search(i))
    by_mod = collections.Counter(i.split(':')[0] for i in real)
    roots = sorted(i for i in real if not producers[i])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    json.dump({'items': len(items), 'reached': len(reached), 'recipes': len(parsed), 'by_mod': by_mod.most_common(),
               'blockers': blockers.most_common(200), 'no_recipe_no_source': roots,
               'gated': {i: [[rid, [sorted(s)[:3] for s in slots if not s & reached]] for rid, slots in producers[i][:3]]
                         for i in real if producers[i]},
               'via': via, 'origin': origin, 'sources': sources}, open(OUT, 'w'), ensure_ascii=False, indent=0)
    print('物品', len(items), '可达', len(reached), '配方', len(parsed), '拿不到（去噪）', len(real))
    print('按模组', by_mod.most_common(30))
    print('卡住最多的原料', blockers.most_common(40))


if __name__ == '__main__':
    sys.exit(main())
