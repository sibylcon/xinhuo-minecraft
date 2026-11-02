"""全量台账的人工判定（Claude 读模组后写）。DIRECTION 覆盖全部模组 ID，脚本发现缺的就停。"""
import re

CORE = ('科技', '魔法', '战斗', '农业')
_D = {
    '科技': '''create create_connected createaddition createdieselgenerators createoreexcavation create_dragons_plus create_enchantment_industry
copycats sliceanddice mekanism mekanismgenerators mekanismtools ae2 ae2wtlib appmek fluxnetworks immersive_aircraft productivebeesgenesis''',
    '魔法': 'ars_nouveau ars_additions ars_creo ars_elemental irons_spellbooks irons_apothic irons_lib irons_patreon_lib apotheosis apothic_enchanting apothic_spawners apothic_attributes relics artifacts',
    '战斗': 'cataclysm born_in_chaos_v1 mowziesmobs mutantmonsters friendsandfoes gateways dungeons_arise',
    '农业': '''farmersdelight culturaldelights oceansdelight brewinandchewin vinery herbalbrews butchery cookingforblockheads naturalist
productivebees productivelib tide touhou_little_maid solonion sereneseasons appleskin create_central_kitchen''',
    '探索': '''twilightforest undergarden explorerscompass naturescompass waystones lootr enhancedcelestials betterdeserttemples betterdungeons
betterendisland betterjungletemples bettermineshafts betterfortresses betteroceanmonuments betterstrongholds betterwitchhuts yungsbridges yungsextras tectonic terralith nova_structures''',
    '装饰': 'mcwbridges mcwdoors mcwfurnitures mcwlights mcwfences mcwpaths mcwstairs mcwwindows mcwroofs mcwtrpdoors handcrafted another_furniture createdeco',
    '机能': '''sophisticatedbackpacks sophisticatedstorage sophisticatedcore cold_sweat lightmanscurrency supplementaries patchouli ftbchunks ftbessentials ftbranks ftbteams
ftbultimine ftbxmodcompat ftblibrary corpse jade jei almanac grieflogger puffish_skills liandong kubejs guideme curios letmedespawn polymorph polyeng''',
}
DIRECTION = {'minecraft': '原版', 'neoforge': '库'}
for _k, _v in _D.items():
    for _m in _v.split():
        DIRECTION[_m] = _k
LIB = '''architectury balm chunky clumps cloth_config corgilib creativecore dataanchor ferritecore geckolib glitchcore kotlinforforge
leavesbegone lionfishapi lithium lithostitched modernfix moonlight octolib placebo playeranimator puzzleslib resourcefullib rhino
scalablelux servercore spark supermartijn642configlib yungsapi almostunified ae2wtlib_api apollib atmosphere betteradvancedtooltips
codecui conditional_mixin dungeonconfig flywheel greenhouseconfig greenhouseconfig_toml infiniverse kuma_api lambdynlights_api mezz_config
nuggets ponder sablecompanion sauce'''
for _m in LIB.split():
    DIRECTION.setdefault(_m, '库')


GROWN = re.compile(r'crop|bush|vine|stem|fruit|wild|upper|lower|budding|tree|cocoa|plant|panicle')
PLANTABLE = re.compile(r'seed|sapling|bean|kernel|cob|rice|tomato|cabbage|onion|grape|cucumber|eggplant|corn|chili|garlic|tea|root|cane|stalk|spore|mushroom|berry|nut')


def role_guess(item):
    return '材料'


# 判定：拿不到的根物品各自怎么来。第一列是来源标签，「不可得·」开头表示设计上玩家本就不该拿到。
SOURCES = [
    ('不可得·创造调试(刷怪蛋)', r'_spawn_egg$|^spawn_egg_'),
    ('机制·装桶(流体或水生生物)', r'_bucket$|^bucket_of_'),
    ('不可得·创造调试', r'creative|debug|command_block|knowledge_book|missing_content|bounding_block|admin_configurator|_boss_spawner$|boss_summoner|^mob_remover|invisible_redstone|^adv_breed|^monster_list$|^change_|^model_switcher|^favorability_tool|^all_netherite_equipment|^owner_conversion|^grant_suns|^command_trader'),
    ('不可得·内部物品(图标/半成品/实体载体)', r'icon|^logo$|^ai$|^hats$|^guide$|^placeable_item$|^incomplete_|^unprocessed_|_placeable$|_contraption$|^cable_bus$|^wrapped_generic_stack$|^lootr_|^suspicious_(sand|gravel)$|^decorated_pot$|^kill_|^maid_100|^spawn_structure|^bomb_projectile|^matrix_frame$|^magic_fire$|^portal$|^mage_block$|^photo$|^film$|^smart_slab_has_maid|^garage_kit$'),
]
# 按模组判定：(名字正则, 判定)，判定依据写在 docs/全量台账.md；「不可得」开头的不算缺口，「缺口」开头的要处理
BY_MOD = {
    'minecraft': [(r'_shulker_box$', '配方·特殊染色'), (r'^filled_map$', '交互·使用空地图'), (r'pottery_sherd$', '世界·试炼密室陶罐')],
    'ars_additions': [(r'^ancient_codex_entry$', '不可得·配置关闭(默认无来源)'), (r'^lost_codex_entry$', '代码战利品·地牢箱子'), (r'^imbued_spell_parchment$', '机制·灌注卷轴'),
                      (r'^nexus_warp_scroll$', '世界·附加结构放置'), (r'^enchanting_wixie_cauldron$', '交互·威克西符咒转换'), (r'^ritual_chunk_loading$', '不可得·配置关闭(ritual_enabled)'),
                      (r'^memory_crystal$', '不可得·未实装(仅注册，无配方/掉落/结构/代码来源)')],
    'productivebees': [(r'^petrified_honey$', '机制·琥珀蜂转化蜂蜜块'), (r'^gene$', '机制·离心得基因'), (r'^gene_bottle$', '机制·装瓶机取基因'),
                       (r'^sugarbag_nest$', '世界·蜂巢'), (r'^wither_skull_chip$', '配方·离心(c:fragments/wither_skull 标签产出)')],
    'productivelib': [(r'^upgrade_pollen_sieve$', '不可得·未实装(仅注册，无配方/掉落/结构/代码来源)')],
    'productivebeesgenesis': [(r'^infinitycreation_', '不可得·配置关闭(F16 关万象蜂)')],
    'createaddition': [(r'^digital_adapter$', '不可得·兼容空壳(依赖未装)')],
    'create_enchantment_industry': [(r'^(blazes_enchanting_handbook|classic_blaze_enchanter)$', '不可得·配置关闭(经典烈焰附魔器特性默认关)'), (r'_affix_template$', '不可得·未实装(仅注册，无配方/掉落/结构/代码来源)'), (r'^grindstone_drain$', '交互·磨石接物品排液口')],
    'mutantmonsters': [(r'^creeper_shard$', '交互·破坏幼崽蛋'), (r'^endersoul_hand$', '生物产出·变异末影人')],
    # K12：本版jar配方/作者内置手册；不开新玩法，只补真实注册物品的来源。
    'sophisticatedstorage': [(r'^(advanced_)?pump_upgrade$|^xp_pump_upgrade$', '不可得·无配方(本版仓储未开放流体泵)'),
                             (r'^infinity_upgrade$', '不可得·管理员专用'),
                             (r'^survival_infinity_upgrade$', '不可得·无配方(终局件未开放)'),
                             (r'^inaccessible_slot$', '不可得·内部物品(界面占位)')],
    'sauce': [(r'^source_jar_(frame|valve|core)$', '不可得·无配方(内嵌库注册构件)')],
    'ars_elemental': [(r'^glyph_nullify_defense$', '不可得·配置关闭(frame_skip_recipe=false)'),
                      (r'^(firenando|flashjack|siren)_familiar$', '机制·使魔绑定仪式'),
                      (r'^siren_shards$', '交互·海泡菜喂野生塞壬'),
                      (r'^flashjack_shards$', '交互·闪电菠萝喂野生闪电鸦'),
                      (r'^mermaid_rock$', '交互·塞壬护符转化海晶石'),
                      (r'^yellow_archwood_(leaves|log)$', '种植·闪耀至高木树苗'),
                      (r'^stripped_yellow_archwood_log$', '交互·斧子去皮'),
                      (r'^rainbow_prism_lens$', '不可得·无配方(本版未开放)'),
                      (r'^(fire|water|air|earth|anima|manipulation)_caster_tome$', '配方·元素法术书模板(ars_nouveau:caster_tome)')],
    'sophisticatedbackpacks': [(r'^infinity_upgrade$', '不可得·管理员专用'), (r'^survival_infinity_upgrade$', '不可得·无配方(终局件未开放)')],
    'tide': [(r'^honeycomb_fishing_rod$', '交互·蜂巢(BeehiveBlockMixin)'), (r'^village_fishing_rod$', '机制·村庄事件')],
    'cookingforblockheads': [(r'^cow_jar$', '交互·牛入奶罐')],
    'touhou_little_maid': [(r'^substitute_jizo$', '不可得·创造调试')],
    'cataclysm': [(r'^(enderite_ingot|enderite_block|obsidian_fence|void_crystal|belt_of_monstrosity|chain_of_soul_binding)$', '不可得·未实装(仅注册，无配方/掉落/结构/代码来源)'),
                  (r'^(blazing_bone|lionfish_spike|urchin_spike|void_shard)$', '不可得·内部(投射物实体)'), (r'^boss_respawner$', '不可得·结构不可破坏'),
                  (r'^(coral_bardiche|coral_spear|khopesh|blood_clot|aptrgangr_head)$', '生物产出·灾变怪物')],
    'born_in_chaos_v1': [(r'^(all_charm|stop_hammer|supreme_measure|staffof_blindness)$', '不可得·未实装(仅注册，无配方/掉落/结构/代码来源)'), (r'_n$|^cursed_scarlet_ornate_glass_pane$', '世界·暗塔结构'),
                         (r'^(fused_bone|bone_heart|chaos_component)$', '生物或结构·墓碑'), (r'^(elixir_|elixirof_|potion_of_rampage$|bottle_of_magical_energy$)', '配方·酿造(代码注册)'),
                         (r'^creepy_gift$', '机制·事件掉落'), (r'^(empty_fel_lamp|lord_pumpkinheads_empty_lamp)$', '交互·灯用尽'),
                         (r'^(magicskull|puddle|dark_ice|fel_soil_destructible|fragile_scorched_boards|closed_hound_trap|evil_carved_pumpkin)', '不可得·内部(机制方块/投射物)')],
    'irons_spellbooks': [(r'^(gold_crown|lurker_ring|legendary_spell_book|staff_of_the_nines|tarnished_helmet|furled_map_ancient)$', '不可得·未实装(仅注册，无配方/掉落/结构/代码来源)'), (r'^claymore$', '不可得·内部(法术召唤物)'),
                         (r'^lightning_rod$', '机制·充能核心被雷击'), (r'^wimpy_spell_book$', '不可得·管理命令'), (r'^hither_thither_wand$', '机制·流浪商人交易'),
                         (r'^villager_spell_book$', '机制·牧师交易与结构'), (r'^misery$', '生物产出·邪教徒'), (r'^music_disc_whispers_of_ice$', '生物产出·寒霜法师'),
                         (r'^(magehunter|unchained_book|archevoker_logbook_)', '世界·铁魔法结构放置')],
    'butchery': [(r'^(blood_puddle|ravager|repaired_irongolem|sand)$', '不可得·内部(机制方块)'), (r'^salt_formation_', '世界·盐矿结构'), (r'^(broken|magic)_wishbone$', '机制·拔鸡胸骨与酿造'),
                 (r'^bottle_of_', '配方·酿造(代码注册)'), (r'^bloody_butchers_apron', '交互·围裙染血'), (r'^coin$', '世界·屠夫小屋'),
                 (r'_frog_balloon$', '交互·青蛙吹气'), (r'sausages$', '机制·挂钩放置'), (r'^(evoker_robes|vindicatorarmor)_helmet$', '机制·屠宰切头'),
                 (r'(_carcass|_corpse|_carcass_block)$|^drained_|^enderman$|^zombie_villager$', '机制·屠宰(杀生物得尸体，上架放血切割)'),
                 (r'^dragon_|^iron_golem|^wither|_skin$|_skeleton$|_head$|_fur$|_pelt$', '机制·屠宰(切割产物)')],
    'herbalbrews': [(r'^dried_out_|_leaf_block$', '机制·茶叶方块放置晾干')],
    'create': [(r'(exposed|weathered|oxidized)_copper_', '机制·铜氧化'), (r'_toolbox$', '配方·特殊染色'), (r'^cardboard_package_|^rare_.*_package$', '机制·物流打包'), (r'^schematic$', '交互·蓝图桌'),
               (r'^shopping_list$', '交互·店铺'), (r'^elevator_contact$', '机制·电梯转换'), (r'_encased_large_cogwheel$', '交互·套壳'),
               (r'^crushed_raw_(aluminum|nickel|platinum|quicksilver|silver)$', '不可得·兼容空壳(包内无此矿)'),
               (r'^(chromatic_compound|refined_radiance|shadow_steel|refined_radiance_casing|shadow_steel_casing)$', '不可得·遗留空壳'),
               (r'^handheld_worldshaper$', '不可得·创造调试')],
    'create_dragons_plus': [(r'^blaze_upgrade_smithing_template$', '代码战利品·箱子注入'), (r'^rare_.*_package$', '机制·物流打包')],
    'create_connected': [(r'^copycat_', '不可得·让位给 Copycats+'), (r'^fan_.*_catalyst$', '机制·风扇催化剂充能'), (r'_encased_cross_connector$', '交互·套壳'),
                         (r'^charged_kinetic_battery$', '机制·动力电池充能')],
    'supplementaries': [(r'^sconce_green$', '不可得·兼容空壳(依赖未装)'), (r'^music_disc_heave_ho$', '不可得·未实装(仅注册，无配方/掉落/结构/代码来源)'), (r'cannon_boat_mangrove$', '配方·炮船木材变体(同名配方被暮色占用)'), (r'present_', '配方·特殊染色'), (r'^bubble_block$', '机制·吹泡器'), (r'^raked_gravel$', '交互·锄地'), (r'(^|/)way_sign_', '配方·路牌木材变体'),
                        (r'^(enderman|spider)_head$', '交互·高压苦力怕炸死')],
    'mowziesmobs': [(r'^captured_grottol$', '机制·捕捉岩背怪'), (r'^red_raked_sand$', '交互·锄地')],
    'relics': [(r'.', '代码战利品·遗物注入箱子')],
    'ae2': [(r'^mysterious_cube$', '世界·陨石(代码放置)'), (r'^(matter_ball|singularity)$', '机制·物质凝聚器'), (r'_quartz_bud$|^quartz_cluster$|^flawless_budding_quartz$', '机制·陨石与赛特斯石英生长'),
            (r'_p2p_tunnel$', '交互·调谐 P2P'), (r'^(crafting|processing|smithing_table|stonecutting)_pattern$', '机制·样板编码'), (r'^facade$', '配方·特殊外观板'),
            (r'^name_press$', '机制·压印器铭牌'), (r'^paint$', '机制·涂料枪')],
    'appmek': [(r'_p2p_tunnel$', '交互·调谐 P2P')],
    'ars_nouveau': [(r'^(bookwyrm|amethyst_golem)_charm$', '机制·觉醒仪式'), (r'^scryer_scroll$', '机制·抄写台'), (r'^blank_glyph$', '不可得·内部(显示用)'),
                    (r'^planarium_projector$', '不可得·内部(位面结构)'), (r'^(music_disc_|alakarkinos_hat|drygmy_stone|starby_gift)', '不可得·未实装(仅注册，无配方/掉落/结构/代码来源)'),
                    (r'_se$', '不可得·创造调试(刷怪蛋)'), (r'^starbuncle_shards$', '交互·金粒喂野生星光兽'), (r'^whirlisprig_shards$', '交互·野生精灵旁长树'),
                    (r'^drygmy_shard$', '交互·荒野掉落喂野生干尸'), (r'^alakarkinos_token$', '交互·海滩丢陶片'), (r'^wilden_tribute$', '生物产出·荒野奇美拉首领'),
                    (r'^familiar_', '机制·缚灵仪式'), (r'^spell_parchment$', '机制·抄写台'), (r'^experience_gem$', '机制·干尸与分解仪式'),
                    (r'^caster_tome$', '代码战利品·箱子注入'), (r'^(wixie_cauldron|whirlisprig_flower)$', '不可得·内部(符咒放置转换)')],
    'lightmanscurrency': [(r'^atm_card$', '不可得·配置关闭(canCraftATMCard=false)'), (r'^coin_ancient$', '世界·远古城市遗迹考古'), (r'^coin_chocolate_', '机制·村民交易(下雪替换)'),
                          (r'^gacha_ball$', '机制·扭蛋交易者'), (r'ticket_stub$', '机制·票据使用'), (r'^prepaid_card$', '不可得·管理命令'), (r'^void_upgrade$', '不可得·未实装(仅注册，无配方/掉落/结构/代码来源)'),
                          (r'^(coin|coinpile|coinblock)_(diamond|netherite)$', '机制·ATM 兑换')],
    'apotheosis': [(r'^gem$|^gem_dust$|^sigil_of_', '代码战利品·神化宝石与打磨'), (r'^godforged_pearl$', '代码战利品·神化'), (r'^spawner_chain$', '机制·炸毁刷怪笼')],
    'friendsandfoes': [(r'copper_|lightning_rod', '机制·铜氧化'), (r'_egg$', '生物产出·下蛋')],
    'naturalist': [(r'^(ant|bee|butterfly|caterpillar|crab|dragonfly|endermite|firefly|hedgehog|rat|scorpion|silverfish|snail)$', '机制·捕虫网抓取'), (r'_egg|_eggs$', '生物产出·下蛋'), (r'^ant_hill$|^queen_ant$', '世界·蚁丘'), (r'_starfish$|^chrysalis$', '生物产出')],
    'vinery': [(r'^(red|white)_grape$|_grapes_(red|white)$', '机制·葡萄藤收获'), (r'^dirt_path_slab$', '交互·铲半砖成土径'), (r'grapejuice$', '机制·榨汁机(带产地组件)'), (r'^rotten_cherry$', '机制·樱桃腐烂')],
    'farmersdelight': [(r'.', '交互·整桌菜分盛')],
    'oceansdelight': [(r'.', '代码战利品·全局修改器')],
    'brewinandchewin': [(r'.', '交互·整桌菜分盛')],
    'culturaldelights': [(r'^beanstalk(_leaf)?$', '机制·种魔豆长豆茎'), (r'^stripped_beanstalk$', '交互·斧子去皮'), (r'^salt_spike$', '世界·盐矿脉'), (r'on_a_stick$', '交互·篝火烤棉花糖'), (r'^(beer|mead|vodka|bloody_mary)$', '不可得·兼容空壳(依赖未装)')],
    'twilightforest': [(r'^four_leaf_clover$', '不可得·未实装(仅注册，模组在 JEI 隐藏)'), (r'^moonworm$', '代码战利品·暮色箱子'), (r'_force_field$|miniature_structure$|^trophy_pedestal$|^antibuilder$|^ghast_trap$', '不可得·暮色结构不可破坏或展示件'),
                       (r'^filled_.*_map$', '交互·使用空地图'), (r'.', '世界·暮色结构与地形(代码放置)')],
    'undergarden': [(r'.', '世界·地下花园(代码放置)')],
    'waystones': [(r'.', '交互·路标石')],
}
# 这些模组的中间状态方块没有对应物品，方块掉落表在机制走到时全部可达
# 判定：材料类没有配方用途时它怎么用。第一列是用途标签；「半成品·」开头是制作出来确实没去处，只有主动做才会拿到，不算掉落死料。
USES = [
    ('使用·法术符文仪式线', r'^ars_(nouveau|additions):(glyph_|ritual_|thread_)'),
    ('使用·使魔与召唤', r'^ars_nouveau:(familiar_|\w+_charm$)|^ars_nouveau:(wixie_hat|starbuncle_shades)$'),
    ('使用·法杖法术书', r'^(ars_nouveau:\w+|mowziesmobs:bluff_rod|irons_spellbooks:(\w+_staff|artificer_cane|graybeard_staff|cinderous_soulcaller|chronicle|dead_king_phylactery|eldritch_manuscript|chained_book|unchained_book|scroll|hither_thither_wand|wayward_compass|energized_core|lightning_rod|archevoker_logbook_\w+)|ars_additions:\w+)$'),
    ('消耗·药水卷轴钥匙', r'^(irons_spellbooks:(\w+_key|fire_ale|\w+_tincture|tincture_of_forgetfulness|furled_map\w*|lesser_spell_slot_upgrade)|minecraft:\w*trial_key|twilightforest:(tower_key|\w+_potion_flask|transformation_powder|ice_bomb)|waystones:\w+|gateways:gate_pearl|undergarden:catalyst|cataclysm:(strange_key|\w+_eye|abyssal_sacrifice|burning_ashes|netherite_effigy|remnant_skull)|born_in_chaos_v1:\w+|supplementaries:(bomb\w*|pignata|slice_map|bubble_blower)|mutantmonsters:\w+|lightmanscurrency:gacha_ball|tide:fishy_note|farmersdelight:\w+|create_enchantment_industry:experience_cake_slice|create:blaze_cake|irons_spellbooks:\w+_upgrade_orb|mowziesmobs:dart|butchery:(enderman_heart|\w*bone_?meal|magic_wishbone|coin))$'),
    ('使用·酿造原料(模组代码注册，JEI 可查)', r'^(butchery:(bat_wing|bee_wings|pufferfish_spike)|friendsandfoes:penguin_feather)$'),
    ('使用·上架晾制出皮革', r'^butchery:(fox_skin|snow_fox_skin|zoglin_skin)$'),
    ('使用·发酵原料(按汁类/空瓶字段)', r'^(vinery:(\w+_grapejuice|wine_bottle)|herbalbrews:(flask|herbal_infusion))$'),
    ('使用·屠宰流程', r'^butchery:(enderman|drained_enderman|ravager_carcass|rag|butchers_papers|cash_register|\w+_frog_balloon)$'),
    ('装入·机器卡与升级', r'^(ae2:\w+_card|ae2wtlib:\w+_card|mekanism:(module_|upgrade_|\w+_tier_installer)\w*|mekanismgenerators:module_\w+|sophisticated(backpacks|core):\w+|lightmanscurrency:\w+_upgrade\w*|productivelib:upgrade_\w+|productivebeesgenesis:\w+|createdieselgenerators:engine_\w+|cookingforblockheads:\w+|touhou_little_maid:(\w+_backpack\w*|maid_backpack_\w+|\w+_bauble|smart_slab_\w+|power_point|wireless_io|servant_bell)|apotheosis:sigil_\w+|apothic_enchanting:prismatic_web|create_enchantment_industry:enchanting_template)$'),
    ('装入·钓具', r'^tide:'),
    ('装入·飞机零件', r'^immersive_aircraft:'),
    ('使用·存储模板', r'^(ae2:(\w+_pattern|\w+_storage_cell_\w+|spatial_storage_cell_\w+|blank_pattern|quantum_entangled_singularity|\w+_press|\w+_p2p_tunnel|facade|view_cell)|appmek:\w+|mekanism:(crafting_formula|qio_drive_supermassive|configuration_card)|create:(cardboard_package_\w+|rare_\w+_package|shopping_list|schematic|schematic_and_quill|crafting_blueprint|schedule|\w*filter)|create_dragons_plus:rare_\w+|create_connected:\w+|createaddition:\w+_spool|mekanismgenerators:(hohlraum|turbine_blade))$'),
    ('装饰收藏', r'_banner_pattern$|^(minecraft:written_book|twilightforest:magic_painting|handcrafted:fancy_painting|lightmanscurrency:coin_ancient|touhou_little_maid:\w+_board_state|touhou_little_maid:(chair|chair_show|entity_placeholder))$'),
    ('工具器具', r'^(ae2|mekanism|create|createaddition|createdieselgenerators|createoreexcavation|touhou_little_maid|cold_sweat|twilightforest|naturalist|relics|artifacts|minecraft|mcw\w+|handcrafted|lightmanscurrency|fluxnetworks|patchouli|solonion|naturescompass|explorerscompass|productivebees|supplementaries|cataclysm|undergarden):'),
]
USE_UNFINISHED = {'butchery:bottle_of_sulfuric_acid': '半成品·模组写明暂无用途(WIP)', 'mekanism:hdpe_stick': '半成品·只有自身配方', 'createaddition:brass_rod': '半成品·只有辊压产出'}
_USES = [(a, re.compile(b)) for a, b in USES]


def use_of(item):
    if item in USE_UNFINISHED:
        return USE_UNFINISHED[item]
    for label, rx in _USES:
        if rx.search(item):
            return label
    return ''


INTERMEDIATE_DROPS = {'butchery': '机制·屠宰(切割产物)'}
_COMPILED = [(a, re.compile(b)) for a, b in SOURCES]
_BY_MOD = {k: [(re.compile(a), b) for a, b in v] for k, v in BY_MOD.items()}


def source(item, gated=False):
    ns, name = item.split(':')
    for rx, why in _BY_MOD.get(ns, ()):
        if rx.pattern == '.' and gated:
            continue
        if rx.search(name):
            return why
    for why, rx in _COMPILED:
        if rx.search(name):
            return why
    return None


# 台账文档里人工写的部分，写在这里，重新生成不丢。
DOC_HEAD = [
    '## 怎么用', '',
    '- 改配方、加玩法、删模组之前先查：`python3 tools/scripts/auditq.py <物品ID或正则>` 看来源、用途、谁产出、谁在吃；`--mod <模组>` 看一个模组的材料和跨模组用途。',
    '- 想知道机制怎么用，先查模组官方文档和 wiki，再用 `jarscan.py`（数据、结构、字段）和 `coderefs.py`（代码字符串）对证据。',
    '- 新判定写进 `fullaudit_rules.py`，跑 `cd tools/scripts && python3 fullaudit.py`；未判定必须是 0，打印基线过期警告就先重导注册表。',
    '- 算够不够用看各卡的成本表和 `costaudit.py` 的配方路径；`costaudit.py`、`reachability.py` 的「全集」数字被贴图变体污染，不要引用。', '',
]
DOC_TAIL = [
    '## 判定依据与未核实项', '',
    '- 证据优先级：配方和战利品闭包 > 结构 NBT > 代码引用 > 模组文档 > 推定。「无配方用途」不等于死料，先查酿造、自定义字段和代码。',
    '- 导出的配方里，Mek 等自定义配料类型取不到配料，台账用 jar 和 pack 的配方文本补；标签产出（如离心 `c:fragments/wither_skull`）同样靠文本。',
    '- 文档依据：铁魔法 https://iron.wiki/items/ 、https://iron.wiki/curios/ ；Productive Bees https://productive-bees.readthedocs.io/ ；文化美食、机械动力附魔工业的 CurseForge 页面。',
    '- 推定未核实（都不影响主线）：`supplementaries:cannon_boat_mangrove`（同名配方被暮色占用）；`tide:honeycomb_fishing_rod`、`tide:village_fishing_rod` 的机制细节；`twilightforest:magic_painting` 记世界来源，但模组把它从 JEI 隐藏了。',
    '- 台账不含：产能和用时、手感与强度、村民交易的完整表、好不好玩。', '',
]
