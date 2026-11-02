// PHASES: run
// G7b：五档奖励、原生结构标签与条件；只在调度器临时世界运行。本轮未运行。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, level = server.overworld();
    var checks = {}, notes = {}, error = '', restore = null;
    try {
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var TagKey = Java.loadClass('net.minecraft.tags.TagKey');
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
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
      var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
      var registry = server.registryAccess().registryOrThrow(Registries.STRUCTURE);
      var ops = RegistryOps.create(JsonOps.INSTANCE, server.registryAccess());
      var spawn = level.getSharedSpawnPos(), origin = new Vec(spawn.x + 0.5, spawn.y, spawn.z + 0.5);
      level.getChunk(spawn.x >> 4, spawn.z >> 4);
      var nativeConditions = [], tags = [], seenIds = {};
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
      var accepts = function(conditions, id, at) {
        var lootContext = context(id, at);
        return conditions.every(c => c.test(lootContext));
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
        tags.push(tag);
        var holders = registry.getTag(tag);
        checks['档' + tier + '结构标签已加载'] = holders.isPresent();
        var resolved = [], iterator = holders.isPresent() ? holders.get().iterator() : null;
        while (iterator && iterator.hasNext()) resolved.push(String(iterator.next().unwrapKey().get().location()));
        var expected = sourceTag.values.filter(v => registry.containsKey(RL.parse(v.id))).map(v => v.id).sort();
        checks['档' + tier + '标签无遗漏且排除暮色'] = resolved.length > 0 &&
          JSON.stringify(resolved.sort()) === JSON.stringify(expected) &&
          resolved.every(id => id.indexOf('twilightforest:') !== 0 && !seenIds[id]);
        resolved.forEach(id => { seenIds[id] = true; });
        notes['档' + tier + '结构数'] = resolved.length;

        var table = server.reloadableRegistries().getLootTable(key('liandong:tier/tier_' + tier));
        checks['档' + tier + '奖励表原生加载'] = table !== LootTable.EMPTY;
        var totals = {}, validCounts = true;
        for (var roll = 1; roll <= 128; roll++) {
          var rolled = counts(table.getRandomItems(params(origin), roll));
          Object.keys(rolled).forEach(id => {
            totals[id] = (totals[id] || 0) + rolled[id];
            var range = rewards[tier][id];
            if (range && (rolled[id] < range[0] || rolled[id] > range[1])) validCounts = false;
          });
        }
        checks['档' + tier + '奖励可产出且数量正确'] = validCounts && Object.keys(rewards[tier]).every(id => totals[id] > 0);
        notes['档' + tier + '128次表抽样'] = totals;

        var modifier = read('kubejs/data/liandong/loot_modifiers/tier_' + tier + '.json');
        var conditions = modifier.conditions.map(decode);
        nativeConditions.push(conditions);
        checks['档' + tier + '修改器注册一次且指向本档'] = globalList.filter(id => id === tagId).length === 1 &&
          modifier.type === 'neoforge:add_table' && modifier.table === 'liandong:tier/tier_' + tier;
        // 单独核白名单，避免「位置不对」把错误的表筛选掩盖掉。
        var chestFilter = conditions[0];
        checks['档' + tier + '箱子表通过筛选'] = ['minecraft:chests/spawn_bonus_chest',
          'betterdungeons:skeleton_dungeon/chests/common'].every(id => chestFilter.test(context(id, origin)));
        checks['档' + tier + '非箱子暮色与奖励子表不追加'] = ['minecraft:blocks/chest',
          'minecraft:entities/zombie', 'twilightforest:chests/useless', 'liandong:tier/tier_' + tier]
          .every(id => !chestFilter.test(context(id, origin)));
      }
      var legacy = read('kubejs/data/liandong/loot_modifiers/layer_1_scrap.json');
      var legacyConditions = legacy.conditions.map(decode);
      checks['旧废金属注入保留原8个箱子表并设避让'] = globalList.indexOf('liandong:layer_1_scrap') >= 0 &&
        legacy.table === 'liandong:quench/layer_1_chest' && legacy.conditions[0].terms.length === 8 &&
        legacy.conditions[1].condition === 'minecraft:inverted';

      // 有限半径寻找真实生成的大牢；未找到可降级为静态，但解析/奖励失败不得降级。
      var near = null, fixture = null, locateNotes = [];
      try {
        near = level.findNearestMapStructure(tags[3], spawn, 4, false);
        if (near) {
          var starts = level.getChunk(near.x >> 4, near.z >> 4).getAllStarts().values().iterator();
          while (starts.hasNext() && !fixture) {
            var start = starts.next();
            if (!start.isValid() || !registry.wrapAsHolder(start.getStructure()).is(tags[3])) continue;
            var pieces = start.getPieces().iterator();
            while (pieces.hasNext() && !fixture) {
              var box = pieces.next().getBoundingBox(), p = box.getCenter();
              level.getChunk(p.x >> 4, p.z >> 4);
              if (!level.getBlockEntity(p) && accepts(nativeConditions[3], 'minecraft:chests/spawn_bonus_chest',
                  new Vec(p.x + 0.5, p.y + 0.5, p.z + 0.5))) fixture = p;
            }
          }
        }
      } catch (locateError) { locateNotes.push(String(locateError)); }
      notes['定位'] = {最近坐标: near ? String(near) : null, 异常: locateNotes};
      if (fixture) {
        var at = new Vec(fixture.x + 0.5, fixture.y + 0.5, fixture.z + 0.5);
        restore = {pos: fixture, state: level.getBlockState(fixture)};
        level.setBlock(fixture, Blocks.CHEST.defaultBlockState(), 3);
        var chest = level.getBlockEntity(fixture), player = LDTest.player(server, 'LDG7b');
        player.setPos(at.x, at.y, at.z);
        chest.setLootTable(key('minecraft:chests/spawn_bonus_chest'));
        chest.setLootTableSeed(73);
        // 原生容器解包会构建 CHEST 上下文并经过全局修改器，不直接把奖励塞进箱子。
        chest.unpackLootTable(player);
        checks['大牢坐标真实箱子完成战利品解包'] = chest.getLootTable() === null && !chest.isEmpty();
        checks['大牢坐标仅命中3档'] = nativeConditions.every((conditions, n) =>
          accepts(conditions, 'minecraft:chests/spawn_bonus_chest', at) === (n === 3));
        checks['大牢坐标旧废金属注入不重复'] = !accepts(legacyConditions, 'minecraft:chests/abandoned_mineshaft', at);
        var hits = {}, countValid = true;
        var base = server.reloadableRegistries().getLootTable(key('minecraft:chests/spawn_bonus_chest'));
        for (var sample = 1; sample <= 64; sample++) {
          var rolledBase = counts(base.getRandomItems(params(at), sample));
          Object.keys(rewards[3]).forEach(id => {
            hits[id] = (hits[id] || 0) + (rolledBase[id] || 0);
            if (rolledBase[id] && rolledBase[id] > rewards[3][id][1]) countValid = false;
          });
        }
        checks['真实箱子表经过全局修改器产出3档奖励'] = Object.keys(rewards[3]).every(id => hits[id] > 0);
        checks['真实大牢箱单次追加量无翻倍'] = countValid;
        notes['箱子证据'] = {等级: '对', 坐标: String(fixture), 抽样次数: 64, 追加奖励: hits};
      } else {
        notes['箱子证据'] = {等级: '静', 原因: '限定半径未找到可放箱且满足3档原生条件的结构坐标；箱内注入未验证'};
      }
      notes['边界'] = '源已移除旧层页，1档为40%早期附魔书；暮色原生链、Lootr图形体验、长期收益和好玩未验证。';
    } catch (err) { error = String(err); }
    finally {
      if (restore) {
        try { level.removeBlockEntity(restore.pos); level.setBlock(restore.pos, restore.state, 3); }
        catch (cleanupError) { checks['箱子位置还原'] = false; notes['还原异常'] = String(cleanupError); }
      }
      notes['夹具清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
