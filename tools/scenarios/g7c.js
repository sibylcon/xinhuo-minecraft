// PHASES: run
// G7c：原生加载、条件 ID 解析和一次真实地图生成；不代替玩家完成探索进度。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld();
    var checks = {}, notes = {}, error = '';
    function output() {
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    }
    function run(label, fn) {
      try { checks[label] = fn() === true; }
      catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      output();
    }
    try {
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var TagKey = Java.loadClass('net.minecraft.tags.TagKey');
      var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var registry = server.registryAccess().registryOrThrow(Registries.STRUCTURE);
      var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_journey.json')));
      var rows = cfg.advancements.filter(r => r.id.indexOf('liandong:journey/explore_tier_') === 0);
      var counts = [0, 0, 0, 0, 0], xp = 0;
      run('新增结构模组与档位分组为36条且不超过40', function() {
        return rows.length === 36 && rows.length <= 40;
      });
      run('旅程登记的进度全部加载', function() {
        var missing = cfg.advancements.filter(r => server.getAdvancements().get(RL.parse(r.id)) == null);
        notes['未加载进度'] = missing.map(r => r.id);
        return missing.length === 0;
      });
      rows.forEach(function(row) {
        run(row.name + '：条件ID与分档经验', function() {
          var adv = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/advancement/' + row.id.split(':')[1] + '.json')));
          var names = Object.keys(adv.criteria), valid = names.length > 0;
          var match = /^liandong:journey\/explore_tier_([0-4])_/.exec(row.id);
          if (!match) return false;
          var tier = Number(match[1]);
          counts[tier]++; xp += row.xp;
          valid = valid && row.stage === Math.min(tier, 2) && row.source === 'exploration' && row.direction === 'exploration' && row.xp === 38;
          var tag = TagKey.create(Registries.STRUCTURE, RL.parse('liandong:tier_' + tier));
          var members = registry.getTag(tag);
          if (!members.isPresent() || members.get().size() === 0) return false;
          names.forEach(function(name) {
            var criterion = adv.criteria[name];
            if (criterion.trigger !== 'minecraft:location') { valid = false; return; }
            var predicates = criterion.conditions.player;
            if (!predicates || predicates.length !== 1) { valid = false; return; }
            var predicate = predicates[0];
            var id = predicate.predicate.location.structures;
            if (typeof id !== 'string' || id.charAt(0) === '#' || !registry.containsKey(RL.parse(id))) { valid = false; return; }
            var holder = registry.getHolderOrThrow(RK.create(Registries.STRUCTURE, RL.parse(id)));
            if (!members.get().contains(holder)) valid = false;
            var mod = id.split(':')[0];
            var prefix = 'liandong:journey/explore_tier_' + tier + '_' + mod;
            if (row.id !== prefix && row.id !== prefix + '_part_2') valid = false;
          });
          var requirements = adv.requirements;
          return valid && requirements != null && requirements.length === 1 &&
            requirements[0].length === names.length &&
            names.every((name, index) => String(requirements[0][index]) === String(name)) &&
            adv.display.title === row.name && adv.display.description.indexOf('+' + row.xp + ' 角色经验') >= 0 && !adv.rewards;
        });
      });
      notes['新增图鉴预算'] = {分档条数: counts, 总经验: xp};
      run('新增图鉴总经验1368且保留既有100条首达', function() {
        return xp === 1368 && counts.length === 5 &&
          counts.every((count, index) => Number(count) === [8, 12, 9, 4, 3][index]) &&
          cfg.advancements.filter(r => r.source === 'exploration' && r.id.indexOf('liandong:journey/explore_tier_') !== 0).length === 100;
      });
      [2, 3, 4].forEach(function(tier) {
        run('档' + tier + '地图表与结构标签已加载', function() {
          var key = RK.create(Registries.LOOT_TABLE, RL.parse('liandong:tier/map_tier_' + tier));
          var tag = TagKey.create(Registries.STRUCTURE, RL.parse('liandong:map_tier_' + tier));
          var members = registry.getTag(tag);
          return server.reloadableRegistries().get().registryOrThrow(Registries.LOOT_TABLE).getHolderOrThrow(key).value() != null &&
            members.isPresent() && members.get().size() > 0;
        });
      });
      var generated = null, maps = null, located = false;
      run('档2地图表实际生成一件地图', function() {
        generated = LDTierMaps.generate(world, Vec3.atCenterOf(world.getSharedSpawnPos()), 2);
        notes['地图表生成结果'] = generated.map(function(stack) {
          return {物品: String(stack.id), 数量: Number(stack.getCount()), 地图ID: String(stack.get(Components.MAP_ID)),
            标记: String(stack.get(Components.MAP_DECORATIONS))};
        });
        // 全局战利品修改器可能附赠物品；地图自身仍须恰好一件。
        maps = generated.filter(function(stack) {
          var id = String(stack.id);
          return id === 'minecraft:filled_map' || id === 'minecraft:map';
        });
        if (maps.length !== 1 || Number(maps[0].getCount()) !== 1) {
          throw Error('档2地图表应生成一件地图，实际结果见地图表生成结果');
        }
        var stack = maps[0];
        located = LDTierMaps.located(stack);
        if (located) {
          var saved = world.getMapData(stack.get(Components.MAP_ID));
          if (saved == null) throw Error('已填充地图没有存档数据');
          notes['地图定位'] = '已由原生地图表生成，有地图ID、存档数据和红X目标。';
          var it = stack.get(Components.MAP_DECORATIONS).decorations().values().iterator(), marks = [];
          while (it.hasNext()) {
            var mark = it.next();
            marks.push({x: mark.x(), z: mark.z(), 类型: String(mark.type())});
          }
          notes['地图目标'] = marks;
          return true;
        }
        if (String(stack.id) !== 'minecraft:map') throw Error('地图缺少地图ID或红X，且不是原生未定位时返回的普通地图');
        notes['地图定位降级'] = '原生函数在当前配置搜索半径内未找到可用目标，返回普通地图；实际定位未验证。制图师不得出售它。';
        return true;
      });
      run('制图师档2交易只收定位图且同一村民只加一次', function() {
        if (maps == null || maps.length !== 1 || Number(maps[0].getCount()) !== 1) throw Error('未取得单件地图生成结果，先查看地图表检查');
        var Professions = Java.loadClass('net.minecraft.world.entity.npc.VillagerProfession');
        var Offers = Java.loadClass('net.minecraft.world.item.trading.MerchantOffers');
        var villager = world.createEntity('minecraft:villager');
        villager.setPos(Vec3.atCenterOf(world.getSharedSpawnPos()));
        villager.setVillagerData(villager.getVillagerData().setProfession(Professions.CARTOGRAPHER).setLevel(2));
        villager.setOffers(new Offers());
        if (LDTierMaps.addCartographer(villager) || villager.getOffers().size() !== 0) return false;
        villager.setVillagerData(villager.getVillagerData().setLevel(3));
        var original = LDTierMaps.generate;
        var plain = [Item.of('minecraft:map')];
        var usePlain = true;
        // 复用刚从真实表生成的物品，避免为交易校验再次执行结构搜索。
        LDTierMaps.generate = function(level, origin, tier) {
          if (tier !== 2 || String(level.dimension) !== String(world.dimension)) {
            throw Error('交易地图来源或档位错误');
          }
          return usePlain ? plain : generated;
        };
        try {
          if (LDTierMaps.addCartographer(villager) || villager.getOffers().size() !== 0 ||
              villager.tags.contains('liandong_tier_2_map')) return false;
          usePlain = false;
          var added = LDTierMaps.addCartographer(villager);
          if (!located) {
            notes['真实定位图交易'] = '未验证；已核原生普通地图不会上架，不写成功标记。';
            return !added && villager.getOffers().size() === 0 && !villager.tags.contains('liandong_tier_2_map');
          }
          if (!added || villager.getOffers().size() !== 1) return false;
          var offer = villager.getOffers().get(0);
          var valid = String(offer.getBaseCostA().id) === 'minecraft:emerald' && offer.getBaseCostA().getCount() === 14 &&
            String(offer.getCostB().id) === 'minecraft:compass' && offer.getCostB().getCount() === 1 && LDTierMaps.located(offer.getResult());
          return valid && !LDTierMaps.addCartographer(villager) && villager.getOffers().size() === 1;
        } finally { LDTierMaps.generate = original; }
      });
      notes['范围'] = '只核原生加载与条件ID，不授予进度、不模拟到达判定；档3/4实图生成、图形显示和好玩未验证。';
    } catch (err) { error = String(err); }
    output();
    return 1;
  }))));
