#!/usr/bin/env python3
"""G3 经验预算重算（只读，不依赖测试服）

输入：pack/kubejs/config/liandong_{collections,skills,level}.json、
      pack/kubejs/data/liandong/recipe/gateways/*.json、test-server/mods/*.jar
输出：tools/reports/g3/预算.json、tools/reports/g3/来源表.md

口径来源：05 §4.1/§4.2（每级 100 经验、方向＝战/魔/工/农/探）、§5.1/§5.2（模组首见阶）、
§8.3（27 首领）、§9.3（图鉴 240 条名额）。
阶段归属、方向归属、单价都是设计判断，写在下面常量里，改这里不用改计算。
"""
import json, os, re, sys, zipfile, glob
from collections import defaultdict, Counter

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..'))
DIRS = ['战', '魔', '工', '农', '探']
STAGES = list(range(7))

# ---------------------------------------------------------------- 归属表
# 模组首见阶：05 §5.2 原文。没列到的命名空间默认 0，并在报告里列出来让人核。
MOD_STAGE = {
    'minecraft': 0, 'farmersdelight': 0, 'culturaldelights': 0, 'oceansdelight': 0,
    'butchery': 0, 'naturalist': 0, 'sereneseasons': 0, 'cold_sweat': 0,
    'solonion': 0, 'enhancedcelestials': 0, 'tide': 0, 'sophisticatedbackpacks': 0,
    'supplementaries': 0, 'lightmanscurrency': 0, 'corpse': 0, 'lootr': 0,
    'friendsandfoes': 0, 'born_in_chaos_v1': 0, 'curios': 0,
    'ftbchunks': 0, 'ftbteams': 0, 'ftbessentials': 0, 'ftbultimine': 0,
    'handcrafted': 0, 'another_furniture': 0, 'copycats': 0, 'createdeco': 0,
    'cookingforblockheads': 0, 'tectonic': 0, 'terralith': 0, 'lithostitched': 0,
    'dungeons_arise': 0, 'nova_structures': 0, 'dungeonsandtaverns': 0,
    'bettermineshafts': 0, 'betterdungeons': 0, 'betterstrongholds': 0,
    'betterdeserttemples': 0, 'betterjungletemples': 0, 'betteroceanmonuments': 0,
    'betterwitchhuts': 0, 'yungsapi': 0, 'yungsextras': 0, 'yungscavebiomes': 0,
    'mcwtrpdoors': 0, 'mcwbridges': 0, 'mcwfences': 0, 'mcwroofs': 0,
    'mcwwindows': 0, 'mcwdoors': 0, 'mcwstairs': 0, 'mcwpaths': 0, 'mcwlights': 0,
    'create': 1, 'create_connected': 1, 'createaddition': 1,
    'vinery': 1, 'herbalbrews': 1, 'brewinandchewin': 1, 'touhou_little_maid': 1,
    'waystones': 1, 'irons_spellbooks': 1, 'ars_nouveau': 1, 'artifacts': 1,
    'relics': 1, 'mowziesmobs': 1, 'twilightforest': 1, 'gateways': 1,
    'explorerscompass': 1, 'naturescompass': 1,
    'createdieselgenerators': 2, 'create_dragons_plus': 2, 'createcentralkitchen': 2,
    'sliceanddice': 2, 'createoreexcavation': 2,
    'mekanism': 2, 'mekanismtools': 2, 'mekanismgenerators': 2,
    'productivebees': 2, 'undergarden': 2, 'mutantmonsters': 2, 'ars_additions': 2,
    'apotheosis': 2, 'apothic_enchanting': 2, 'apothic_attributes': 0,
    'ae2': 3, 'create_enchantment_industry': 3, 'ars_creo': 3,
    'immersive_aircraft': 3, 'appliedmekanistics': 3, 'cataclysm': 3,
    'ae2wtlib': 4, 'fluxnetworks': 4, 'apothic_spawners': 4,
}

# 模组方向：05 §5.1 各方向在每阶段做什么 + §12 联动网。判断依据写在注释里。
MOD_DIR = {
    # 科技/工程
    'minecraft': '工', 'create': '工', 'create_connected': '工', 'createaddition': '工',
    'createdieselgenerators': '工', 'create_dragons_plus': '工', 'createcentralkitchen': '工',
    'sliceanddice': '工', 'createoreexcavation': '工', 'mekanism': '工', 'mekanismtools': '工',
    'mekanismgenerators': '工', 'ae2': '工', 'appliedmekanistics': '工',
    'create_enchantment_industry': '工', 'ars_creo': '工', 'immersive_aircraft': '工',
    'fluxnetworks': '工', 'ae2wtlib': '工', 'lightmanscurrency': '工',
    'sophisticatedbackpacks': '工', 'supplementaries': '工', 'handcrafted': '工',
    'another_furniture': '工', 'copycats': '工', 'createdeco': '工',
    'mcwtrpdoors': '工', 'mcwbridges': '工', 'mcwfences': '工', 'mcwroofs': '工',
    'mcwwindows': '工', 'mcwdoors': '工', 'mcwstairs': '工', 'mcwpaths': '工',
    'mcwlights': '工', 'ftbchunks': '工', 'ftbteams': '工', 'ftbessentials': '工',
    'ftbultimine': '工', 'curios': '工', 'corpse': '工',
    # 魔法（05 §5.1 魔法列；铁魔法卷轴、Ars 字形进典藏）
    'ars_nouveau': '魔', 'ars_additions': '魔', 'irons_spellbooks': '魔',
    'apothic_enchanting': '魔',
    # 农业（食物、作物、蜂、女仆、体温、季节）
    'farmersdelight': '农', 'culturaldelights': '农', 'oceansdelight': '农',
    'butchery': '农', 'naturalist': '农', 'sereneseasons': '农', 'cold_sweat': '农',
    'solonion': '农', 'enhancedcelestials': '农', 'tide': '农', 'vinery': '农',
    'herbalbrews': '农', 'brewinandchewin': '农', 'touhou_little_maid': '农',
    'productivebees': '农', 'cookingforblockheads': '农',
    # 战斗（05 §8.1 六层敌人、§8.3 首领）
    'cataclysm': '战', 'twilightforest': '战', 'mowziesmobs': '战',
    'born_in_chaos_v1': '战', 'friendsandfoes': '战', 'mutantmonsters': '战',
    'apotheosis': '战', 'apothic_spawners': '战', 'gateways': '战',
    # 探索（地形、结构、图鉴、地图）
    'terralith': '探', 'tectonic': '探', 'lithostitched': '探',
    'dungeons_arise': '探', 'nova_structures': '探', 'dungeonsandtaverns': '探',
    'bettermineshafts': '探', 'betterdungeons': '探', 'betterstrongholds': '探',
    'betterdeserttemples': '探', 'betterjungletemples': '探',
    'betteroceanmonuments': '探', 'betterwitchhuts': '探', 'yungsapi': '探',
    'yungsextras': '探', 'yungscavebiomes': '探', 'waystones': '探', 'lootr': '探',
    'explorerscompass': '探', 'naturescompass': '探', 'artifacts': '探',
    'relics': '探', 'undergarden': '探',
}

# 单一物品的阶覆盖：配方树里"材料早、成品晚"的例外，逐条写理由。
ITEM_STAGE = {
    'create:brass_ingot': (2, '05 §5.1 阶 2「黄铜、精密构件」；加热搅拌要烈焰人炉（下界料）'),
    'create:precision_mechanism': (2, '05 §5.1 阶 2；装配线做，原生路线已恢复（F20）'),
    'create:electron_tube': (1, '磨机/压片/搅拌盆的零件，05 §5.1 阶 1'),
    'create:sturdy_sheet': (2, '压片+序列装配，05 §5.1 阶 2 精密构件同段'),
    'create:mechanical_arm': (2, '黄铜件，05 §5.1 阶 2'),
    'mekanism:ingot_refined_obsidian': (2, '05 §5.1 阶 2「Mek 基础」冶金灌注'),
    'mekanism:ingot_steel': (2, '同上，富集铁+灌注'),
    'mekanism:ingot_osmium': (2, '锇矿在 05 §5.1 阶 2 矿脉段'),
    'mekanism:alloy_reinforced': (2, '强化合金＝Mek 基础段'),
    'irons_spellbooks:arcane_essence': (2, '05 §5.1 阶 2「铁魔法成体系」；G0 必改第 4 项定奥术料阶 2–3'),
    'irons_spellbooks:arcane_ingot': (3, 'G0 必改第 2 项：奥术锭移阶 3（升级珠在阶 3 要它）'),
    'ae2:certus_quartz_crystal': (3, '05 §5.1 阶 3「AE2 陨石」，赛特斯石英来自陨石'),
    'ae2:fluix_crystal': (3, '同上，AE2 阶 3'),
    'irons_spellbooks:mithril_ore': (3, 'G0 ★1：秘银矿要下界合金工具＝阶 3'),
    'irons_spellbooks:mithril_ingot': (3, '同上'),
    'minecraft:ancient_debris': (2, '下界矿，05 §5 阶 2 开下界'),
    'minecraft:nether_quartz_ore': (2, '下界矿'),
    'minecraft:netherite_ingot': (3, '下界合金线在 05 §5.1 阶 3'),
    'minecraft:ender_eye': (2, '末影之眼＝末影珍珠+烈焰粉，烈焰棒在下界（阶 2）'),
    'minecraft:blaze_rod': (2, '下界要塞'),
    'minecraft:elytra': (4, '末地，05 §5 阶 4'),
    'create:andesite_alloy': (1, '05 §4.3：Lv5 入口件，阶 0 末到阶 1'),
    'cataclysm:ignitium_ingot': (3, '05 §8.3 伊格尼斯阶 3'),
    'cataclysm:lava_power_cell': (3, '05 §8.3 巨兽阶 3'),
    'cataclysm:witherite_block': (3, '05 §8.3 遗忘守卫阶 3'),
    'cataclysm:cursium_ingot': (4, '05 §8.3 马雷迪克图斯阶 4'),
    'cataclysm:ancient_metal_block': (4, '05 §8.3 远古遗骸阶 4'),
}

# 计划新增的 24 种收藏（05 §4.2 的未知数“收藏新增 24 种的归类”）：现状 71 种不够撑 Lv300 去战，
# 24 种定向补魔/农/探。全部目标 ID 已对 tools/reports/costaudit/full.json 核过；G8 实现，本卡只算预算。
WITH_NEW_COLLECTIONS = os.environ.get('G3_NO_NEW_COLLECTIONS') != '1'
NEW_COLLECTIONS = [
    # 魔 9
    {'id': 'sourceberry', 'name': '魔源浆果', 'skill': 'engineering', 'kind': 'mined',
     'targets': ['ars_nouveau:sourceberry_bush'], 'tiers': [16, 64, 160, 400, 1000]},
    {'id': 'archwood', 'name': '魔艺木', 'skill': 'engineering', 'kind': 'mined',
     'targets': ['ars_nouveau:red_archwood_log', 'ars_nouveau:purple_archwood_log',
                 'ars_nouveau:blue_archwood_log', 'ars_nouveau:green_archwood_log'],
     'tiers': [32, 128, 400, 1000, 2500]},
    {'id': 'starbuncle', 'name': '星宝石兽碎片', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['ars_nouveau:starbuncle_shards'], 'tiers': [4, 16, 48, 128, 320]},
    {'id': 'spell_scroll', 'name': '法术卷轴', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['irons_spellbooks:scroll'], 'tiers': [4, 12, 32, 80, 200]},
    {'id': 'arcane_ingot', 'name': '奥术锭', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['irons_spellbooks:arcane_ingot'], 'tiers': [4, 16, 48, 128, 320]},
    {'id': 'affix_gem', 'name': '词缀宝石', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['apotheosis:gem'], 'tiers': [4, 12, 32, 80, 200]},
    {'id': 'wilden_tribute', 'name': '野生供给', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['ars_nouveau:wilden_tribute'], 'tiers': [2, 6, 16, 40, 100]},
    {'id': 'enchant_shelf', 'name': '附魔书架', 'skill': 'engineering', 'kind': 'mined',
     'targets': ['apothic_enchanting:seashelf', 'apothic_enchanting:hellshelf',
                 'apothic_enchanting:deepshelf', 'apothic_enchanting:endshelf'],
     'tiers': [8, 32, 96, 256, 640]},
    {'id': 'magebloom', 'name': '魔艺花', 'skill': 'engineering', 'kind': 'mined',
     'targets': ['ars_nouveau:magebloom_crop'], 'tiers': [16, 64, 160, 400, 1000]},
    # 农 8
    {'id': 'red_grape', 'name': '红葡萄', 'skill': 'farming', 'kind': 'deposit',
     'targets': ['vinery:red_grape'], 'tiers': [16, 64, 160, 400, 1000]},
    {'id': 'white_grape', 'name': '白葡萄', 'skill': 'farming', 'kind': 'deposit',
     'targets': ['vinery:white_grape'], 'tiers': [16, 64, 160, 400, 1000]},
    {'id': 'tea_leaf', 'name': '茶叶', 'skill': 'farming', 'kind': 'deposit',
     'targets': ['herbalbrews:green_tea_leaf', 'herbalbrews:green_tea', 'herbalbrews:black_tea',
                 'herbalbrews:oolong_tea'], 'tiers': [16, 64, 160, 400, 1000]},
    {'id': 'cheese', 'name': '干酪', 'skill': 'farming', 'kind': 'deposit',
     'targets': ['brewinandchewin:flaxen_cheese_wheel'], 'tiers': [4, 16, 48, 128, 320]},
    {'id': 'egg', 'name': '蛋', 'skill': 'husbandry', 'kind': 'deposit',
     'targets': ['minecraft:egg'], 'tiers': [16, 64, 160, 400, 1000]},
    {'id': 'leather', 'name': '皮革', 'skill': 'husbandry', 'kind': 'deposit',
     'targets': ['minecraft:leather'], 'tiers': [32, 128, 400, 1000, 2500]},
    {'id': 'wool', 'name': '羊毛', 'skill': 'husbandry', 'kind': 'deposit',
     'targets': ['minecraft:white_wool'], 'tiers': [32, 128, 400, 1000, 2500]},
    {'id': 'milk', 'name': '牛奶', 'skill': 'husbandry', 'kind': 'deposit',
     'targets': ['minecraft:milk_bucket'], 'tiers': [8, 32, 96, 256, 640]},
    # 探 7
    {'id': 'artifacts', 'name': '遗物', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['artifacts:umbrella', 'artifacts:cross_necklace', 'artifacts:shock_pendant',
                 'artifacts:cloud_in_a_bottle', 'artifacts:crystal_heart', 'artifacts:digging_claws',
                 'artifacts:running_shoes', 'artifacts:night_vision_goggles'],
     'tiers': [2, 6, 16, 40, 100]},
    {'id': 'relics', 'name': '圣物', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['relics:relic_experience_bottle', 'relics:reflection_necklace',
                 'relics:magma_walker', 'relics:aqua_walker', 'relics:midnight_robe',
                 'relics:solid_snowball'], 'tiers': [2, 6, 16, 40, 100]},
    {'id': 'warp_scroll', 'name': '传送卷轴', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['waystones:warp_scroll'], 'tiers': [4, 16, 48, 128, 320]},
    {'id': 'antique_ink', 'name': '古墨', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['supplementaries:antique_ink'], 'tiers': [2, 6, 16, 40, 100]},
    {'id': 'maps', 'name': '地图', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['minecraft:map', 'minecraft:filled_map', 'twilightforest:magic_map'],
     'tiers': [2, 6, 16, 40, 100]},
    {'id': 'lootr_trophy', 'name': '战利品杯', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['lootr:trophy'], 'tiers': [1, 4, 12, 32, 80]},
    {'id': 'goat_fur', 'name': '山羊绒', 'skill': 'engineering', 'kind': 'deposit',
     'targets': ['cold_sweat:goat_fur'], 'tiers': [8, 32, 96, 256, 640]},
]
NEW_COLLECTION_STAGE = {  # 首见阶：按 05 §5.1/§5.2 该模组首次有用的阶段
    'sourceberry': 1, 'archwood': 1, 'starbuncle': 1, 'spell_scroll': 2, 'arcane_ingot': 3,
    'affix_gem': 2, 'wilden_tribute': 3, 'enchant_shelf': 2, 'magebloom': 1,
    'red_grape': 1, 'white_grape': 1, 'tea_leaf': 1, 'cheese': 1, 'egg': 0, 'leather': 0,
    'wool': 0, 'milk': 0,
    'artifacts': 1, 'relics': 1, 'warp_scroll': 1, 'antique_ink': 0, 'maps': 1,
    'lootr_trophy': 0, 'goat_fur': 0,
}

# 首领建议阶：05 §8.3；实体 ID 能核的写，核不到的留给 G6。
BOSSES = [
    # 05 §8.3：2/6/9/7/3 共 27 个；实体 ID 能在 jar 里核到的写全，其余标 todo 交 G6
    ('twilightforest:naga', '娜迦', 1), ('mowziesmobs:ferrous_wroughtnaut', '钢铁战魂', 1),
    ('twilightforest:lich', '巫妖', 2), ('twilightforest:minoshroom', '米诺陶', 2),
    ('mowziesmobs:frostmaw', '霜颚', 2), ('mowziesmobs:umvuthi', '太阳祭司', 2),
    ('mowziesmobs:sculptor', '雕刻家', 2), ('minecraft:elder_guardian', '远古守卫', 2),
    ('twilightforest:hydra', '九头蛇', 3), ('twilightforest:knight_phantom', '鬼骑士', 3),
    ('twilightforest:yeti', '雪怪王', 3), ('minecraft:wither', '凋灵', 3),
    ('cataclysm:the_monstrosity', '巨兽', 3), ('cataclysm:ignis', '伊格尼斯', 3),
    ('irons_spellbooks:dead_king', '亡者之王', 3), ('cataclysm:netherite_monstrosity', '火焰王', 3),
    ('cataclysm:the_harbinger', '遗忘守卫', 3),
    ('cataclysm:ancient_remnant', '远古遗骸', 4), ('cataclysm:maledictus', '马雷迪克图斯', 4),
    ('cataclysm:the_prowler', '先驱者', 4), ('minecraft:warden', '监守者', 4),
    ('twilightforest:snow_queen', '雪后', 4), ('twilightforest:ur_ghast', '乌尔恶魂', 4),
    ('minecraft:ender_dragon', '末影龙', 4),
    ('cataclysm:ender_golem', '末影守卫', 5), ('cataclysm:the_leviathan', '利维坦', 5),
    ('cataclysm:scylla', '斯库拉', 5),
]

BOSS_PRICE = {1: 40, 2: 80, 3: 120, 4: 200, 5: 400}

# 讨伐单价（G0 必改第 4 项：由门数实算）
GATE_PRICE = {'tier': 100, 'boss': 150, 'deep': 60}
# 图鉴：05 §9.3 约 240 条名额，按阶分配；单价 25
BESTIARY_QUOTA = {0: 20, 1: 32, 2: 48, 3: 56, 4: 52, 5: 32}
# 图鉴首见阶：05 §9.1 结构五档（按危险度，不按模组首见阶——地形模组的结构全在阶 0 注册，
# 但玩家实际是按"低危→高危"一档档走过去）。G7 定具体条目，这里只算供给够不够名额。
BESTIARY_STAGE = {
    'minecraft': 0, 'terralith': 0, 'tectonic': 0, 'lithostitched': 0,
    'dungeonsandtaverns': 0, 'born_in_chaos_v1': 0, 'lootr': 0,
    'nova_structures': 1, 'bettermineshafts': 1, 'betterdungeons': 1,
    'betterstrongholds': 1, 'betterwitchhuts': 1, 'yungsapi': 1, 'yungsextras': 1,
    'yungscavebiomes': 1, 'twilightforest': 1, 'ars_additions': 1, 'ars_nouveau': 1,
    'create': 1, 'create_connected': 1, 'mekanism': 2, 'undergarden': 2,
    'irons_spellbooks': 2, 'dungeons_arise': 2, 'betterdeserttemples': 2,
    'betterjungletemples': 2, 'apotheosis': 3, 'ae2': 3, 'betteroceanmonuments': 3,
    'cataclysm': 4,
}
BESTIARY_PRICE = 38
# 里程碑：名额与单价（阶 6 是五件源器，各 1000）
MILESTONE_QUOTA = {0: 30, 1: 60, 2: 70, 3: 60, 4: 50, 5: 40}
MILESTONE_PRICE = {0: 25, 1: 35, 2: 45, 3: 60, 4: 70, 5: 70}
RELIC_PRICE = 1000
# 世界等级：Apotheosis 五档 4 次升档（Frontier 阶 1、Ascent 阶 3、Summit 阶 4、Pinnacle 阶 5）
WORLD_TIER = {1: 400, 3: 400, 4: 400, 5: 400}
# 技能分阶名额（05 §4.2 初值）：阶 0–5 共 140 级
SKILL_LEVELS = {0: 36, 1: 30, 2: 28, 3: 22, 4: 21, 5: 3}
SKILL_PRICE = 30
# 典藏：阶 3 起计（G8），沿用 05 初值
TREASURE = {3: 800, 4: 1000, 5: 2000}
# 收藏档位单价
COL_TIER_PRICE = [10, 14, 22, 34, 46]
# 收藏档位节奏（设计假设，非实测）：Ⅰ Ⅱ 在首见阶、Ⅲ +1、Ⅳ +2、Ⅴ +3，封顶阶 6
COL_TIER_OFFSET = [0, 0, 1, 2, 3]


def read_json(p):
    with open(os.path.join(ROOT, p), encoding='utf-8') as f:
        return json.load(f)


def ns_of(item):
    return item.split(':')[0]


def item_stage(item):
    if item in ITEM_STAGE:
        return ITEM_STAGE[item][0]
    ns = ns_of(item)
    if ns == 'minecraft':
        # 原版：下界料阶 2、末地料阶 4（05 §5 硬门）
        for k, s in (('ancient_debris', 2), ('quartz', 2), ('blaze', 2), ('nether_wart', 2),
                     ('wither_skeleton', 2), ('netherite', 3), ('chorus', 4),
                     ('end_stone', 4), ('end_crystal', 4), ('dragon', 4)):
            if k in item:
                return s
        return 0
    if ns not in MOD_STAGE:
        return None
    return MOD_STAGE[ns]


def scope_dir(ns):
    return MOD_DIR.get(ns)


# ---------------------------------------------------------------- 来源：收藏
def build_collections():
    cfg = read_json('pack/kubejs/config/liandong_collections.json')
    cols = cfg['collections']
    skill_dir = {'combat': '战', 'mining': '工', 'farming': '农', 'fishing': '农',
                 'husbandry': '农', 'engineering': '工'}
    unknown, rows = [], []
    for c in cols:
        stages = []
        for t in c['targets']:
            s = item_stage(t)
            if s is None:
                unknown.append(t)
                continue
            stages.append(s)
        if c['kind'] == 'killed':
            boss_stage = {b[0]: b[2] for b in BOSSES}
            cand = [boss_stage[t] for t in c['targets'] if t in boss_stage]
            first = max(cand) if cand else (max(stages) if stages else 0)
        else:
            first = max(stages) if stages else 0
        # 方向：魔法模组产物归魔，其余按收藏的 skill 字段
        ns_dirs = [scope_dir(ns_of(t)) for t in c['targets']]
        magic = [d for d in ns_dirs if d == '魔']
        direction = '魔' if magic and len(magic) * 2 >= len(ns_dirs) else skill_dir.get(c['skill'], '工')
        tiers = []
        for i, price in enumerate(COL_TIER_PRICE):
            stage = min(6, first + COL_TIER_OFFSET[i])
            tiers.append({'tier': i + 1, 'stage': stage, 'xp': price})
        rows.append({'id': c['id'], 'name': c['name'], 'skill': c['skill'],
                     'kind': c['kind'], 'first_stage': first, 'direction': direction,
                     'tiers': tiers})
    if not WITH_NEW_COLLECTIONS:
        return cols, rows, unknown
    for c in NEW_COLLECTIONS:
        first = NEW_COLLECTION_STAGE[c['id']]
        direction = '魔' if c['id'] in ('sourceberry', 'archwood', 'starbuncle', 'spell_scroll',
                                        'arcane_ingot', 'affix_gem', 'wilden_tribute',
                                        'enchant_shelf', 'magebloom') else (
            '农' if c['id'] in ('red_grape', 'white_grape', 'tea_leaf', 'cheese', 'egg',
                                'leather', 'wool', 'milk') else '探')
        rows.append({'id': c['id'], 'name': c['name'], 'skill': c['skill'], 'kind': c['kind'],
                     'first_stage': first, 'direction': direction, 'planned': True,
                     'targets': c['targets'],
                     'tiers': [{'tier': i + 1, 'stage': min(6, first + COL_TIER_OFFSET[i]),
                                'xp': price} for i, price in enumerate(COL_TIER_PRICE)]})
    return cols, rows, unknown


# ---------------------------------------------------------------- 来源：门
def build_gates(g9a=True):
    files = sorted(glob.glob(os.path.join(ROOT, 'pack/kubejs/data/liandong/recipe/gateways/*.json')))
    gates = []
    need_g9a = []
    for f in files:
        d = read_json(os.path.relpath(f, ROOT))
        gid = os.path.basename(f)[:-5]
        keys = d.get('key') or {}
        mats, unknown, stages = [], [], []
        for k, v in keys.items():
            item = v.get('item') if isinstance(v, dict) else None
            if not item:
                continue
            mats.append(item)
            s = item_stage(item)
            if s is None:
                unknown.append(item)
            else:
                stages.append(s)
        stage = max(stages) if stages else 0
        if gid.startswith('boss_'):
            kind = 'boss'
        elif gid == 'deep':
            kind = 'deep'
        else:
            kind = 'tier'
        if gid == 'bone_1':
            need_g9a.append('bone_1 原生配方要赛特斯石英（阶 3）；G9a 紫水晶替代配方上线后阶 1 可开')
            if g9a:
                stage = 1
        gates.append({'id': gid, 'kind': kind, 'materials': mats, 'stage': stage,
                      'xp': GATE_PRICE[kind], 'unknown': unknown, 'note': need_g9a if gid == 'bone_1' else ''})
    # 深层里程碑：05 §8.2 deep_10..50（5 条），阶随 deep 门
    deep_stage = next((g['stage'] for g in gates if g['id'] == 'deep'), 3)
    deep = [{'id': f'deep_{n}', 'kind': 'deep', 'stage': deep_stage, 'xp': GATE_PRICE['deep']}
            for n in (10, 20, 30, 40, 50)]
    return gates, deep


# ---------------------------------------------------------------- jar 扫描
def scan_jars():
    advs, structs, biomes = [], Counter(), Counter()
    demo = set()
    for f in sorted(glob.glob(os.path.join(ROOT, 'test-server/mods/*.jar'))):
        try:
            z = zipfile.ZipFile(f)
        except Exception:
            continue
        for name in z.namelist():
            if not name.startswith('data/') or not name.endswith('.json'):
                continue
            parts = name.split('/')
            if len(parts) > 3 and parts[2] == 'worldgen':
                if len(parts) > 4 and parts[3] == 'structure' and parts[-2] != 'tags':
                    structs[parts[1]] += 1
                elif len(parts) > 4 and parts[3] == 'biome' and parts[-2] != 'tags':
                    biomes[parts[1]] += 1
                continue
            if '/advancement/' not in name or '/advancement/recipes/' in name:
                continue
            try:
                d = json.loads(z.read(name))
            except Exception:
                continue
            if 'display' not in d:
                continue
            kinds = {v.get('trigger', '') for v in (d.get('criteria') or {}).values() if isinstance(v, dict)}
            if not kinds or kinds <= {'minecraft:inventory_changed', 'minecraft:recipe_unlocked',
                                      'minecraft:impossible'}:
                continue
            ns = parts[1]
            advs.append({'ns': ns, 'path': name, 'stage': MOD_STAGE.get(ns),
                         'direction': MOD_DIR.get(ns)})
    return advs, structs, biomes


# ---------------------------------------------------------------- 汇总
def empty_totals():
    return {s: {d: 0 for d in DIRS} for s in STAGES}


def add(tot, stage, direction, xp):
    if direction not in DIRS:
        raise SystemExit(f'未知方向 {direction}')
    tot[stage][direction] += xp


def main():
    collections_cfg, col_rows, col_unknown = build_collections()
    gates, deep = build_gates(True)
    gates_nog9a, _ = build_gates(False)
    advs, structs, biomes = scan_jars()

    totals = defaultdict(empty_totals)
    detail = {}

    # 收藏
    for r in col_rows:
        for t in r['tiers']:
            add(totals['收藏'], t['stage'], r['direction'], t['xp'])
    detail['收藏'] = col_rows

    # 技能：7 条线各 20 级（6 现成＋奥术 20 由 G4 建），按 05 分阶名额摊到方向
    for s_, n in SKILL_LEVELS.items():
        per = n * SKILL_PRICE
        war, mag = round(per / 7), round(per / 7)
        eng = round(per * 2 / 7)
        add(totals['技能'], s_, '战', war)
        add(totals['技能'], s_, '魔', mag)
        add(totals['技能'], s_, '工', eng)
        add(totals['技能'], s_, '农', per - war - mag - eng)
    detail['技能'] = {'levels': SKILL_LEVELS, 'price': SKILL_PRICE,
                     'reason': '6 系各 20 级＋奥术 20 级（G4 建）；分阶名额沿用 05 初值'}

    # 首杀
    for eid, name, s in BOSSES:
        add(totals['首杀'], s, '战', BOSS_PRICE[s])
    detail['首杀'] = {'count': len(BOSSES), 'by_stage': dict(Counter(b[2] for b in BOSSES)),
                     'price': BOSS_PRICE, 'list': BOSSES}

    # 讨伐
    for g in gates:
        add(totals['讨伐'], g['stage'], '战', g['xp'])
    for d in deep:
        add(totals['讨伐'], d['stage'], '战', d['xp'])
    def first_batch(gs):
        t = [g for g in gs if g['kind'] == 'tier' and g['stage'] <= 2]
        return {'gates': len(t), 'ids': [g['id'] for g in t],
                'xp': sum(g['xp'] for g in t)}
    detail['讨伐'] = {'gates': gates, 'deep': deep, 'price': GATE_PRICE,
                     '首批阶1-2六档门': {'有G9a': first_batch(gates),
                                     '无G9a': first_batch(gates_nog9a)},}

    # 世界等级
    for s, xp in WORLD_TIER.items():
        add(totals['世界等级'], s, '战', xp)
    detail['世界等级'] = {'tiers': ['Haven', 'Frontier', 'Ascent', 'Summit', 'Pinnacle'],
                       'xp': WORLD_TIER,
                       'reason': 'Apotheosis 五档，4 次升档；档位名从 jar lang 实读'}

    # 图鉴：结构与群系按模组阶，取名额
    pool = defaultdict(int)
    for ns, n in list(structs.items()) + list(biomes.items()):
        s = BESTIARY_STAGE.get(ns, MOD_STAGE.get(ns))
        if s is None:
            continue
        pool[s] += n
    best = {}
    for s, quota in BESTIARY_QUOTA.items():
        # 名额是玩家推进节奏（05 §9.3），不是供给上限：总供给 468 条 ≥ 240 名额，够用
        take = quota
        add(totals['图鉴'], s, '探', take * BESTIARY_PRICE)
        best[s] = {'available': pool[s], 'quota': quota, 'taken': take}
    detail['图鉴'] = {'quota': BESTIARY_QUOTA, 'price': BESTIARY_PRICE, 'pool': best,
                     'raw': {'structures': sum(structs.values()), 'biomes': sum(biomes.values())},
                     'unmapped': {k: v for k, v in list(structs.items()) + list(biomes.items())
                                  if k not in MOD_STAGE}}

    # 里程碑：名额 × 单价；阶 6 是五件源器
    cand = defaultdict(int)
    for a in advs:
        if a['stage'] is None:
            continue
        cand[a['stage']] += 1
    mil = {}
    for s, quota in MILESTONE_QUOTA.items():
        take = min(quota, cand[s])
        add(totals['里程碑'], s, '工', take * MILESTONE_PRICE[s])  # 占位，下面按方向重分
        mil[s] = {'available': cand.get(s, 0), 'quota': quota, 'taken': take,
                  'price': MILESTONE_PRICE[s]}
    # 按真实候选的方向重算里程碑，避免全塞工程
    by_stage_dir = defaultdict(Counter)
    for a in advs:
        if a['stage'] is None or a['direction'] is None:
            continue
        by_stage_dir[a['stage']][a['direction']] += 1
    totals['里程碑'] = empty_totals()
    for s, quota in MILESTONE_QUOTA.items():
        ratio = by_stage_dir[s]
        总 = sum(ratio.values()) or 1
        名额 = min(quota, cand[s])
        split = {d: int(名额 * ratio[d] / 总) for d in DIRS}
        split[max(DIRS, key=lambda d: ratio[d])] += 名额 - sum(split.values())
        for d in DIRS:
            add(totals['里程碑'], s, d, split[d] * MILESTONE_PRICE[s])
            mil.setdefault(s, {})[d] = split[d]
    add(totals['里程碑'], 6, '工', RELIC_PRICE)
    add(totals['里程碑'], 6, '魔', RELIC_PRICE)
    add(totals['里程碑'], 6, '农', RELIC_PRICE)
    add(totals['里程碑'], 6, '战', RELIC_PRICE)
    add(totals['里程碑'], 6, '探', RELIC_PRICE)
    detail['里程碑'] = {'quota': MILESTONE_QUOTA, 'price': MILESTONE_PRICE, 'by_stage': mil,
                     'candidates': dict(cand), 'relic': RELIC_PRICE,
                     'unmapped': sorted({a['ns'] for a in advs if a['stage'] is None})}

    # 典藏（阶 3 起，G8）
    for s, xp in TREASURE.items():
        per = xp / 5
        for d in DIRS:
            add(totals['典藏'], s, d, round(per))
    detail['典藏'] = {'xp': TREASURE, 'note': 'G8；第 4 批，不影响阶 0–2'}

    # 新收藏目标是否都在台账里
    try:
        known = {x['id'] for x in json.load(open(os.path.join(ROOT, 'tools/reports/costaudit/full.json'),
                                                 encoding='utf-8'))}
        missing = sorted(t for c in detail['收藏'] if c.get('planned') for t in c.get('targets', [])
                         if t not in known)
    except FileNotFoundError:
        missing = ['<full.json 不存在>']
    detail['新收藏缺物品'] = missing

    # 未归属物品
    detail['未归属'] = {'collections_targets': sorted(set(col_unknown)),
                     'gates': {g['id']: g['unknown'] for g in gates if g['unknown']}}

    # ------------------------------------------------------------ 门槛
    def cum(stage_max):
        """到该阶（含）前的可达经验，按方向与全部。"""
        by_dir = {d: 0 for d in DIRS}
        total = 0
        for s in range(stage_max + 1):
            for src, t in totals.items():
                for d in DIRS:
                    by_dir[d] += t[s][d]
                    total += t[s][d]
        return total, by_dir

    gates_th = [('Lv10', 1000, 0), ('Lv30', 3000, 1), ('Lv60', 6000, 2),
                ('Lv100', 10000, 3), ('Lv150', 15000, 4), ('Lv220', 22000, 5),
                ('Lv300', 30000, 6)]
    thresholds = []
    for name, need, smax in gates_th:
        total, by_dir = cum(smax)
        row = {'门槛': name, '需要': need, '阶上限': smax, '全部': total,
               '倍率': round(total / need, 2)}
        worst = None
        for d in DIRS:
            left = total - by_dir[d]
            row['去' + d] = left
            r = round(left / need, 2)
            row['去' + d + '倍率'] = r
            worst = r if worst is None else min(worst, r)
        row['最差去方向倍率'] = worst
        thresholds.append(row)

    # 来源合计（按来源）
    sums = {src: sum(totals[src][s][d] for s in STAGES for d in DIRS) for src in totals}

    out = {
        '说明': 'G3 重算（只读）。阶段/方向归属来自 05 §5.1/§5.2，单价是 G3 定的设计值；'
                '收藏档位节奏是设计假设，非实测。证据等级：静。',
        '输入指纹': {
            'collections': len(collections_cfg),
            'collections_tiers': sum(len(c['tiers']) for c in collections_cfg),
            'skill_levels': sum(SKILL_LEVELS.values()),
            'gates': len(gates),
            'bosses': len(BOSSES),
            'adv_candidates': len(advs),
            'structures': sum(structs.values()),
            'biomes': sum(biomes.values()),
        },
        '来源合计': sums,
        '来源按阶按方向': {k: {str(s): v for s, v in totals[k].items()} for k in totals},
        '门槛': thresholds,
        '明细': detail,
    }
    os.makedirs(os.path.join(ROOT, 'tools/reports/g3'), exist_ok=True)
    with open(os.path.join(ROOT, 'tools/reports/g3/预算.json'), 'w', encoding='utf-8') as f:
        json.dump(out, f, ensure_ascii=False, indent=1)

    write_md(out, totals)
    print_summary(out, sums, thresholds)


def write_md(out, totals):
    L = []
    L.append('# G3 阶 0–2 来源表（脚本生成，勿手改）\n')
    L.append('> 生成：`python3 tools/scripts/g3_budget.py`。口径见 `docs/改造/05-角色等级主线总规划.md` §4.2；'
             '机器读版本 `tools/reports/g3/预算.json`。证据等级：静。\n')
    fp = out['输入指纹']
    L.append('## 输入指纹\n')
    L.append('| 项 | 实数 |\n|---|---:|\n')
    for k, v in fp.items():
        L.append(f'| {k} | {v} |\n')
    L.append('\n## 来源合计\n')
    L.append('| 来源 | 合计 |\n|---|---:|\n')
    for k, v in out['来源合计'].items():
        L.append(f'| {k} | {v} |\n')
    L.append('\n## 各阶各方向（最大可达）\n')
    L.append('| 阶 | 战 | 魔 | 工 | 农 | 探 | 小计 |\n|---:|---:|---:|---:|---:|---:|---:|\n')
    for s in STAGES:
        row = [totals[k][s][d] for k in totals for d in DIRS]
        # 重新按来源累加
        v = {d: sum(totals[k][s][d] for k in totals) for d in DIRS}
        L.append(f"| {s} | {v['战']} | {v['魔']} | {v['工']} | {v['农']} | {v['探']} | {sum(v.values())} |\n")
    L.append('\n## 门槛\n')
    L.append('| 门槛 | 需要 | 门前可达 | 倍率 | 去战 | 去魔 | 去工 | 去农 | 去探 | 最差倍率 |\n')
    L.append('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|\n')
    for t in out['门槛']:
        L.append(f"| {t['门槛']} | {t['需要']} | {t['全部']} | {t['倍率']} | {t['去战']} | {t['去魔']} | "
                 f"{t['去工']} | {t['去农']} | {t['去探']} | {t['最差去方向倍率']} |\n")
    d = out['明细']
    L.append('\n## 讨伐门实测阶\n')
    L.append('| 门 | 类型 | 材料 | 阶 | 经验 |\n|---|---|---|---:|---:|\n')
    for g in d['讨伐']['gates']:
        L.append(f"| {g['id']} | {g['kind']} | {', '.join(g['materials'])} | {g['stage']} | {g['xp']} |\n")
    L.append('\n## 收藏分阶（71 种）\n')
    L.append('| 收藏 | 首见阶 | 方向 | 档位阶（Ⅰ–Ⅴ） |\n|---|---:|---|---|\n')
    for c in d['收藏']:
        L.append(f"| {c['name']}（{c['id']}） | {c['first_stage']} | {c['direction']} | "
                 f"{'/'.join(str(t['stage']) for t in c['tiers'])} |\n")
    L.append('\n## 里程碑候选（真实进度计数）\n')
    L.append('| 阶 | 候选数 | 名额 | 单价 |\n|---:|---:|---:|---:|\n')
    for s, m in d['里程碑']['by_stage'].items():
        L.append(f"| {s} | {m['available']} | {m['taken']} | {m['price']} |\n")
    L.append('\n## 图鉴名额\n')
    L.append('| 阶 | 可用 | 名额 |\n|---:|---:|---:|\n')
    for s, b in d['图鉴']['pool'].items():
        L.append(f"| {s} | {b['available']} | {b['taken']} |\n")
    with open(os.path.join(ROOT, 'tools/reports/g3/来源表.md'), 'w', encoding='utf-8') as f:
        f.write(''.join(L))


def print_summary(out, sums, thresholds):
    print('== 来源合计')
    for k, v in sums.items():
        print(f'  {k}: {v}')
    print(f"  总计: {sum(sums.values())}")
    print('== 门槛')
    for t in thresholds:
        print(f"  {t['门槛']}: 需要 {t['需要']} 可达 {t['全部']} 倍率 {t['倍率']} 最差去方向 {t['最差去方向倍率']}")
    d = out['明细']
    print('== 门')
    for g in d['讨伐']['gates']:
        print(f"  {g['id']}: 阶 {g['stage']} {g['kind']} {g['materials']}")
    print('== 收藏首见阶分布', Counter_str(d['收藏'])),
    print('== 里程碑候选', d['里程碑']['candidates'])
    print('== 未归属', d['未归属'])


def Counter_str(rows):
    c = Counter(r['first_stage'] for r in rows)
    return dict(sorted(c.items()))


if __name__ == '__main__':
    main()
