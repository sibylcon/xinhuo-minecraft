// PHASES: run
// G7b：五档奖励、原生结构标签与条件；世界内箱子效果按 1a 记静，交发布卡冒烟。本轮未运行。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, level = server.overworld();
    var checks = {}, notes = {}, error = '';
    try {
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var TagKey = Java.loadClass('net.minecraft.tags.TagKey');
      var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Params = Java.loadClass('net.minecraft.world.level.storage.loot.LootParams$Builder');
      var LCP = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParams');
      var LCS = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParamSets');
      var Context = Java.loadClass('net.minecraft.world.level.storage.loot.LootContext$Builder');
      var Condition = Java.loadClass('net.minecraft.world.level.storage.loot.predicates.LootItemCondition');
      var LootTable = Java.loadClass('net.minecraft.world.level.storage.loot.LootTable');
      var RegistryOps = Java.loadClass('net.minecraft.resources.RegistryOps');
      var JsonOps = Java.loadClass('com.mojang.serialization.JsonOps');
      var Parser = Java.loadClass('com.google.gson.JsonParser');
      var Optional = Java.loadClass('java.util.Optional');
      var registry = server.registryAccess().registryOrThrow(Registries.STRUCTURE);
      var ops = RegistryOps.create(JsonOps.INSTANCE, server.registryAccess());
      var spawn = level.getSharedSpawnPos(), origin = new Vec(spawn.x + 0.5, spawn.y, spawn.z + 0.5);
      level.getChunk(spawn.x >> 4, spawn.z >> 4);
      var seenIds = {};
      // Rhino 不保证提升 try 块内的函数声明；首次读取前显式初始化。
      var read = function(path) { return JSON.parse(String(JsonIO.readString(path))); };
      var globalList = read('kubejs/data/neoforge/loot_modifiers/global_loot_modifiers.json').entries;

      var key = function(id) { return RK.create(Registries.LOOT_TABLE, RL.parse(id)); };
      var params = function(at) { return new Params(level).withParameter(LCP.ORIGIN, at).create(LCS.CHEST); };
      var context = function(id, at) {
        return new Context(params(at)).withQueriedLootTableId(RL.parse(id)).create(Optional.empty());
      };
      var decode = function(value) {
        var result = Condition.DIRECT_CODEC.parse(ops, Parser.parseString(JSON.stringify(value)));
        if (!result.result().isPresent()) throw Error('原生条件解析失败：' + result.error());
        return result.result().get();
      };
      var counts = function(list) {
        var out = {}, it = list.iterator();
        while (it.hasNext()) {
          var stack = it.next(), id = String(stack.id);
          out[id] = (out[id] || 0) + Number(stack.getCount());
        }
        return out;
      };
      var rewards = [
        {'apotheosis:mysterious_scrap_metal': [1, 3]},
        {'minecraft:enchanted_book': [1, 1]},
        {'irons_spellbooks:arcane_essence': [4, 8], 'apotheosis:gem_dust': [4, 8]},
        {'irons_spellbooks:magic_cloth': [1, 2], 'create:precision_mechanism': [1, 1]},
        {'minecraft:netherite_upgrade_smithing_template': [1, 1], 'mekanism:alloy_reinforced': [2, 4]}
      ];
      for (var tier = 0; tier < 5; tier++) {
        var tagId = 'liandong:tier_' + tier;
        var sourceTag = read('kubejs/data/liandong/tags/worldgen/structure/tier_' + tier + '.json');
        var tag = TagKey.create(Registries.STRUCTURE, RL.parse(tagId));
        var holders = registry.getTag(tag);
        checks['档' + tier + '结构标签已加载'] = holders.isPresent();
        var resolved = [], iterator = holders.isPresent() ? holders.get().iterator() : null;
        while (iterator && iterator.hasNext()) resolved.push(String(iterator.next().unwrapKey().get().location()));
        var expected = sourceTag.values.filter(v => registry.containsKey(RL.parse(v.id))).map(v => v.id).sort();
        resolved.sort();
        checks['档' + tier + '标签无遗漏且排除暮色'] = resolved.length > 0 &&
          resolved.length === expected.length &&
          resolved.every((id, index) => String(id) === String(expected[index])) &&
          resolved.every(id => id.indexOf('twilightforest:') !== 0 && !seenIds[id]);
        resolved.forEach(id => { seenIds[id] = true; });
        notes['档' + tier + '结构数'] = resolved.length;

        var table = server.reloadableRegistries().getLootTable(key('liandong:tier/tier_' + tier));
        checks['档' + tier + '奖励表原生加载'] = table !== LootTable.EMPTY;
        var totals = {}, validCounts = true;
        for (var roll = 1; roll <= 48; roll++) {
          // 连续小种子的 LegacyRandomSource 首个 nextFloat 全落在 0.73 附近，概率池永远抽不中，种子要打散。
          var rolled = counts(table.getRandomItems(params(origin), roll * 2654435761));
          Object.keys(rolled).forEach(id => {
            totals[id] = (totals[id] || 0) + rolled[id];
            var range = rewards[tier][id];
            if (range && (rolled[id] < range[0] || rolled[id] > range[1])) validCounts = false;
          });
        }
        checks['档' + tier + '奖励可产出且数量正确'] = validCounts && Object.keys(rewards[tier]).every(id => totals[id] > 0);
        notes['档' + tier + '48次表抽样'] = totals;

        var modifier = read('kubejs/data/liandong/loot_modifiers/tier_' + tier + '.json');
        var conditions = modifier.conditions.map(decode);
        checks['档' + tier + '修改器注册一次且指向本档'] = globalList.filter(id => id === tagId).length === 1 &&
          modifier.type === 'neoforge:add_table' && modifier.table === 'liandong:tier/tier_' + tier;
        // 单独核白名单，避免「位置不对」把错误的表筛选掩盖掉。
        var chestFilter = conditions[0];
        checks['档' + tier + '箱子表通过筛选'] = ['minecraft:chests/spawn_bonus_chest',
          'betterdungeons:skeleton_dungeon/chests/common'].every(id => chestFilter.test(context(id, origin)));
        checks['档' + tier + '非箱子暮色与奖励子表不追加'] = ['minecraft:blocks/chest',
          'minecraft:entities/zombie', 'twilightforest:chests/useless', 'liandong:tier/tier_' + tier,
          'apotheosis:chests/spawner_brutal', 'artifacts:inject/chests/abandoned_mineshaft']
          .every(id => !chestFilter.test(context(id, origin)));
      }
      var legacy = read('kubejs/data/liandong/loot_modifiers/layer_1_scrap.json');
      legacy.conditions.map(decode);
      checks['旧废金属注入保留原8个箱子表并设避让'] = globalList.indexOf('liandong:layer_1_scrap') >= 0 &&
        legacy.table === 'liandong:quench/layer_1_chest' && legacy.conditions[0].terms.length === 8 &&
        legacy.conditions[1].condition === 'minecraft:inverted';

      // Claude 11-02 按 AGENTS 1a 降级：不再运行世界内箱子夹具。
      notes['箱子证据'] = {等级: '静', 原因: '场景4轮卡在脚本运行环境；世界内箱子效果未验证，交1.0.14发布卡冒烟；数据由structure_tiers.py与datacheck.py把关'};
      notes['边界'] = '源已移除旧层页，1档为40%早期附魔书；暮色原生链、Lootr图形体验、长期收益和好玩未验证。';
    } catch (err) { error = String(err); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
