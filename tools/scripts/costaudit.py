#!/usr/bin/env python3
"""成本与联动审计（只读，不起服）：把全部配方（含模组自带）展开到原料，回答 reachability 不管的「够不够肝、接没接上」。

结论写 tools/reports/costaudit/report.json；python3 tools/scripts/costaudit.py 打印摘要。
成本单位是粗略权重，只用来排序找异常，不是真实工时：世界方块 1、普通掉落 4、箱子 30、首领 300、蜜脾 3。
流体/化学品当免费，带概率的产出按必出算，所以成本偏低：列出来的只会比实际更便宜。
蜜蜂只按离心概率折价，不算获得这只蜂的难度。
物品全集来自静态扫描，混有贴图变体，只看配方路径和成本排序；全包物品数和无用途清单以 fullaudit.py 为准。
"""
import collections
import json
import re
import sys
from pathlib import Path

import reachability as R
import registry_static

ROOT = Path(__file__).resolve().parents[2]
OUT = ROOT / 'tools/reports/costaudit/report.json'
BOSS = re.compile(r'entities/(wither|ender_dragon|elder_guardian|warden|ferrous_wroughtnaut|frostmaw|barakoa|naga|lich|hydra|'
                  r'ur_ghast|alpha_yeti|snow_queen|knight_phantom|minoshroom|ignis|netherite_monstrosity|'
                  r'the_harbinger|the_leviathan|maledictus|ancient_remnant|scylla|the_dead_king)$|liandong:boss/|^追加')
# 打怪/探索才有、不能靠机器量产的材料：按固定权重计入，最便宜路线也绕不过它们
HARD = {'minecraft:nether_star': 300, 'minecraft:echo_shard': 60, 'minecraft:heart_of_the_sea': 100, 'minecraft:dragon_egg': 3000,
        'minecraft:dragon_breath': 30, 'minecraft:elytra': 300, 'minecraft:totem_of_undying': 60, 'minecraft:wither_skeleton_skull': 30,
        'minecraft:shulker_shell': 20, 'minecraft:nautilus_shell': 20, 'minecraft:netherite_upgrade_smithing_template': 60,
        'minecraft:trident': 60, 'minecraft:ominous_trial_key': 60, 'minecraft:heavy_core': 300, 'minecraft:sniffer_egg': 60}
ALIAS = {'borninchaos': 'born_in_chaos_v1', 'irons_lib': 'irons_spellbooks', 'irons_patreon_lib': 'irons_spellbooks',
         'sophisticatedcore': 'sophisticatedbackpacks', 'guideme': 'ae2', 'ftblibrary': 'ftbquests'}
NOT_MOD = {'armor', 'boiler', 'dnt', 'modifiers', 'minecraft', 'neoforge', 'c', 'liandong', 'kubejs', 'moonlight', 'vslab_compat'}
SKIP_TYPE = re.compile(r'productivebees:(centrifuge|advanced_beehive|bee_|block_conversion|item_conversion)|recycl|'
                       r'^mekanism:(sawing)|alchemistry')


def count_of(node):
    if isinstance(node, dict):
        for key in ('count', 'amount'):
            if isinstance(node.get(key), int):
                return node[key]
    return 1


class Quant(R.Parser):
    def walk(self, node, key, found):
        if isinstance(node, list):
            if key in ('ingredient', 'input', 'item_input', 'catalyst'):
                alt = self.alternatives(node)
                if alt is not None:
                    found.append((alt, 1))
                return
            for value in node:
                alt = self.alternatives(value)
                if alt is not None:
                    found.append((alt, count_of(value)))
                else:
                    self.walk(value, key, found)
        elif isinstance(node, dict):
            alt = self.alternatives(node)
            if alt is not None:
                found.append((alt, count_of(node)))
                return
            for sub, value in node.items():
                if sub not in R.OUTPUT_KEYS and sub not in R.SKIP_KEYS and 'output' not in sub.lower():
                    self.walk(value, sub, found)

    def sequenced(self, obj):
        """序列组装：底料 1 份，每步材料乘 loops；keep_held 的手持件不消耗，是催化不是原料。"""
        slots, outs = [], set()
        alt = self.alternatives(obj.get('ingredient'))
        if alt is not None:
            slots.append((alt, 1))
        loops = obj.get('loops', 1)
        for step in obj.get('sequence', []):
            if step.get('keep_held_item'):
                continue
            for extra in step.get('ingredients', [])[1:]:
                alt = self.alternatives(extra)
                if alt is not None:
                    slots.append((alt, count_of(extra) * loops))
        results = sorted(obj.get('results', []), key=lambda r: -r.get('chance', 1))
        self.outputs(results[:1], outs)
        return slots, outs, 1

    def quant(self, obj):
        if obj.get('type') == 'create:sequenced_assembly':
            return self.sequenced(obj)
        outs, slots = set(), []
        made = 1
        for key, value in obj.items():
            if key in R.OUTPUT_KEYS or 'output' in key.lower():
                self.outputs(value, outs)
                first = value[0] if isinstance(value, list) and value else value
                made = max(made, count_of(first))
            elif key == 'key' and isinstance(value, dict):
                text = ''.join(obj.get('pattern', []))
                for char, slot in value.items():
                    alt = self.alternatives(slot)
                    if alt is not None:
                        slots.append((alt, max(text.count(char), 1)))
            elif key not in R.SKIP_KEYS:
                self.walk(value, key, slots)
        return slots, outs, made


def load():
    snap = json.load(open(ROOT / 'tools/reports/registry/snapshot.json'))
    items = set(snap['registries']['items'])
    tags = R.resolve_tags(snap['tags']['items'])
    loaded = {i.split(':')[0] for i in items} | {'minecraft', 'neoforge'}
    res = registry_static.load_resources(['recipe'])
    catalog = json.load(open(ROOT / 'pack/kubejs/config/liandong_recipes.json'))
    base = ROOT / 'pack/kubejs/data'
    for path in base.rglob('*.json'):
        parts = path.relative_to(base).parts
        kind, sub = registry_static.data_kind('/'.join(parts[1:]))
        if kind == 'recipe':
            obj = registry_static.parse_json(path.read_bytes())
            if obj is not None:
                res[kind][parts[0] + ':' + sub[:-5]] = obj
    recipes = dict(res['recipe'])
    recipes.update(catalog['recipes'])
    for rid in catalog['removed']:
        recipes.pop(rid, None)
    parser = Quant(items, tags)
    parsed = []
    for rid, obj in recipes.items():
        if not isinstance(obj, dict) or SKIP_TYPE.search(str(obj.get('type', ''))) or SKIP_TYPE.search(rid):
            continue
        if not all(R.condition_ok(c, loaded) for c in obj.get('neoforge:conditions', [])):
            continue
        slots, outs, made = parser.quant(obj)
        if outs:
            parsed.append((rid, slots, outs, made))
    return items, parsed


def rank(src):
    if src.startswith('掉落'):
        return 300 if BOSS.search(src) else 4
    if src.startswith(('箱子', '追加')):
        return 300 if BOSS.search(src) else 30
    if src == '系统商店/经济配置':
        return 20
    return 1


def base_price(report):
    """一个物品有多个来源时取最容易的那个，否则沙子会因为箱子里也有而被算成箱子货。"""
    price, why = {}, {}
    for item, found in report['sources'].items():
        src = min(found, key=rank)
        price[item], why[item] = rank(src), src
    for item, value in HARD.items():
        price[item], why[item] = value, '门槛材料'
    return price, why


def bee_price(price, why):
    """蜂产物：一个蜜脾按 3 算，概率折进去。蜂的获取难度不算在内。"""
    res = registry_static.load_resources(['recipe'])['recipe']
    for rid, obj in res.items():
        if not isinstance(obj, dict) or obj.get('type') != 'productivebees:centrifuge':
            continue
        for out in obj.get('outputs', []):
            item = out.get('item', {}).get('item')
            chance = out.get('chance', 1)
            if isinstance(item, str) and item != 'productivebees:wax' and chance:
                value = 3 / chance
                if value < price.get(item, float('inf')):
                    price[item], why[item] = value, '蜜蜂 ' + rid


def relax(parsed, price):
    cost = dict(price)
    best = {}
    for _ in range(40):
        changed = False
        for rid, slots, outs, made in parsed:
            total = 0
            for alt, n in slots:
                known = [cost[i] for i in alt if i in cost]
                if not known:
                    total = None
                    break
                total += min(known) * n
            if total is None:
                continue
            each = max(total / made, 0.01)
            for out in outs:
                if each < cost.get(out, float('inf')) - 1e-6:
                    cost[out], best[out] = each, rid
                    changed = True
        if not changed:
            break
    return cost, best


def tally(item, best, recipes, why, memo, stack=()):
    """按最便宜路线展开，统计首领/箱子这类不能自动化的门槛材料用量。"""
    if item in memo:
        return memo[item]
    if item in stack or item not in best:
        src = why.get(item, '')
        gated = item in HARD or rank(src) >= 30
        return collections.Counter({item: 1}) if gated else collections.Counter()
    rid = best[item]
    slots, made = recipes[rid]
    total = collections.Counter()
    for alt, n in slots:
        pick = min((i for i in alt), key=lambda i: COST.get(i, 1e12))
        sub = tally(pick, best, recipes, why, memo, stack + (item,))
        for key, value in sub.items():
            total[key] += value * n / made
    memo[item] = total
    return total


COST = {}


def main():
    report = json.load(open(ROOT / 'tools/reports/reachability/report.json'))
    items, parsed = load()
    price, why = base_price(report)
    bee_price(price, why)
    price = {i: v for i, v in price.items() if i in items}
    # 序列组装的半成品只是过程态，不是原料
    price.update({i: 0 for i in items if 'incomplete' in i})
    cost, best = relax(parsed, price)
    COST.update(cost)
    recipes = {rid: (slots, made) for rid, slots, _, made in parsed}
    memo = {}
    noisy = re.compile(r'spawn_egg|creative|debug|command_block|^mcw|^handcrafted|incomplete|unprocessed')
    made_items = [i for i in best if not noisy.search(i)]
    ranked = sorted(made_items, key=lambda i: -cost[i])

    # 模组联动：A 的配方吃 B 的物品。只数「跨模组」边，minecraft/c 不算
    edges = collections.Counter()
    sinks = collections.defaultdict(set)
    for rid, slots, outs, _ in parsed:
        owner = rid.split(':')[0]
        out_mods = {o.split(':')[0] for o in outs}
        for alt, _n in slots:
            for item in alt:
                sinks[item].add(rid)
            mods = {i.split(':')[0] for i in alt} - {'minecraft'}
            if len(mods) == 1:
                src = mods.pop()
                for dst in out_mods - {src, 'minecraft'}:
                    edges[(src, dst)] += 1
    catalog = set(json.load(open(ROOT / 'pack/kubejs/config/liandong_recipes.json'))['recipes'])
    inbound = collections.Counter()
    outbound = collections.Counter()
    for (src, dst), n in edges.items():
        outbound[src] += n
        inbound[dst] += n
    mods = sorted({ALIAS.get(i.split(':')[0], i.split(':')[0]) for i in items} - NOT_MOD)
    merged = collections.Counter()
    for mod, n in list(inbound.items()) + list(outbound.items()):
        merged[ALIAS.get(mod, mod)] += n
    island = [m for m in mods if merged[m] < 3]

    # 原料去处：世界/掉落得来的材料，在自己模组之外有多少配方用它
    raw_sinks = {}
    for item in price:
        if noisy.search(item) or item.startswith('minecraft:'):
            continue
        own = item.split(':')[0]
        outside = [r for r in sinks.get(item, ()) if r.split(':')[0] != own]
        raw_sinks[item] = (len(sinks.get(item, ())), len(outside))
    dead = sorted(i for i, (a, b) in raw_sinks.items() if a == 0)
    selfish = sorted(i for i, (a, b) in raw_sinks.items() if a and not b)

    top = []
    for item in ranked:
        gates = tally(item, best, recipes, why, memo)
        top.append({'item': item, 'cost': round(cost[item]), 'recipe': best[item],
                    'gates': {k: round(v, 1) for k, v in gates.most_common(6)}, 'gate_total': round(sum(gates.values()), 1)})
    top.sort(key=lambda r: -r['gate_total'])
    OUT.parent.mkdir(parents=True, exist_ok=True)
    json.dump({'recipes': len(parsed), 'priced': len(cost), 'top': top,
               'edges': [[a, b, n] for (a, b), n in edges.most_common()],
               'island': island, 'inbound': inbound.most_common(), 'outbound': outbound.most_common(),
               'raw_no_use': dead, 'raw_own_mod_only': selfish, 'catalog': len(catalog)},
              open(OUT, 'w'), ensure_ascii=False, indent=0)
    print('配方', len(parsed), '定价物品', len(cost), '模组', len(mods))
    print('孤岛模组', island)
    print('无用途原料', len(dead), '只在本模组用', len(selfish))
    seen = set()
    for row in top:
        key = re.sub(r'_?(chestplate|leggings|boots|helmet|block)$', '', row['item'])
        if key not in seen and len(seen) < 70:
            seen.add(key)
            print(row['gate_total'], row['cost'], row['item'], row['gates'])


if __name__ == '__main__':
    sys.exit(main())
