// PHASES: run
// W3v：W3a 发现掉落。仅由调度器在隔离临时世界运行；返修后待主机复跑。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, level = server.overworld();
    var checks = {}, notes = {}, error = '', p = null, pos = null, floor = null;
    var original = null, originalFloor = null, box = null;
    var run = function(label, fn) {
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
    };
    try {
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
      var BP = Java.loadClass('net.minecraft.core.BlockPos');
      var Box = Java.loadClass('net.minecraft.world.phys.AABB');
      var IE = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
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
      var List = Java.loadClass('java.util.ArrayList');
      var Consumer = Java.loadClass('java.util.function.Consumer');
      var Spells = Java.loadClass('io.redspace.ironsspellbooks.api.spells.ISpellContainer');
      var SpellComponents = Java.loadClass('io.redspace.ironsspellbooks.registries.ComponentRegistry');
      var Gates = Java.loadClass('dev.shadowsoffire.gateways.GatewayObjects');
      var Pearl = Java.loadClass('dev.shadowsoffire.gateways.item.GatePearlItem');
      var expected = {
        ore: ['create:andesite_alloy', 'create:shaft', 'create:cogwheel', 'mekanism:ingot_osmium',
          'create:water_wheel', 'irons_spellbooks:scroll', 'ars_nouveau:source_gem', 'apotheosis:gem_dust',
          'create:millstone', 'mekanism:basic_control_circuit'],
        log: ['farmersdelight:cabbage_seeds', 'farmersdelight:tomato_seeds', 'ars_nouveau:sourceberry_bush',
          'ars_nouveau:blue_archwood_sapling', 'productivebees:bee_cage', 'productivebees:honey_treat', 'vinery:red_grape_seeds'],
        crop: ['farmersdelight:onion', 'farmersdelight:rice', 'culturaldelights:corn_kernels', 'vinery:red_grape_seeds',
          'productivebees:bee_cage', 'productivebees:honey_treat', 'ars_nouveau:sourceberry_bush'],
        mob: ['irons_spellbooks:arcane_essence', 'irons_spellbooks:scroll', 'apotheosis:gem_dust',
          'ars_nouveau:source_gem', 'create:andesite_alloy', 'mekanism:basic_control_circuit'],
        chest_0: ['create:water_wheel', 'create:millstone', 'create:hand_crank', 'irons_spellbooks:scroll',
          'irons_spellbooks:arcane_essence', 'ars_nouveau:source_gem', 'apotheosis:gem_dust', 'create:andesite_alloy'],
        chest_2: ['gateways:gate_pearl', 'create:mechanical_press', 'mekanism:steel_casing', 'irons_spellbooks:scroll',
          'ars_nouveau:novice_spell_book', 'create:precision_mechanism', 'mekanismgenerators:heat_generator',
          'mekanism:basic_control_circuit']
      };
      expected.chest_1 = expected.chest_0.concat(['gateways:gate_pearl', 'create:mechanical_press', 'mekanism:steel_casing']);
      var loreText = {
        'create:water_wheel': '放进流水里，它自己转。',
        'create:millstone': '接上水车，放东西进去自己磨。',
        'create:hand_crank': '右键按住摇，先用它试转。',
        'irons_spellbooks:scroll': '右键念出来。念完就没了。',
        'productivebees:bee_cage': '右键蜜蜂装进去，换地方放出来。',
        'gateways:gate_pearl': '找块空地对着方块右键，打完几波拿装备。带够吃的。',
        'create:mechanical_press': '放到东西上方，接上动力，它就往下压。',
        'mekanismgenerators:heat_generator': '塞煤就发电，接上导线才送得出去。'
      };
      var gateIds = ['liandong:bone_1', 'liandong:rot_1', 'liandong:void_1'];
      var sp = level.getSharedSpawnPos(), x = Number(sp.x) + 320, y = 220, z = Number(sp.z) + 320;
      level.getChunk(x >> 4, z >> 4);
      var origin = new Vec(x + 0.5, y, z + 0.5);
      var params = new Params(level).withParameter(LCP.ORIGIN, origin).create(LCS.CHEST);
      var lore = function(stack) {
        var value = stack.get(Components.LORE), lines = [];
        if (value) {
          var it = value.lines().iterator();
          while (it.hasNext()) lines.push(String(it.next().getString()));
        }
        return lines;
      };

      // 只核档位表已加载，不滚表；档1/2含探路图池，定位耗时由F25处理。
      [0, 1, 2].forEach(function(tier) {
        run('档' + tier + '奖励表加载', function() {
          var id = 'liandong:tier/tier_' + tier;
          var table = server.reloadableRegistries().getLootTable(RK.create(Registries.LOOT_TABLE, RL.parse(id)));
          checks['档' + tier + '奖励表原生加载'] = table !== LootTable.EMPTY;
        });
      });

      ['ore', 'log', 'crop', 'mob', 'chest_0', 'chest_1', 'chest_2'].forEach(function(name) {
        run(name + '滚表', function() {
          var id = 'liandong:discover/' + name;
          var table = server.reloadableRegistries().getLootTable(RK.create(Registries.LOOT_TABLE, RL.parse(id)));
          checks[name + '表原生加载'] = table !== LootTable.EMPTY;
          if (table === LootTable.EMPTY) throw Error('运行时缺掉落表：' + id);
          var totals = {}, spellIds = {}, gates = {}, loreSeen = {};
          var nonempty = true, known = true, spellsOK = true, gatesOK = true, loreOK = true, essenceOK = true;
          var scrolls = 0, pearls = 0, essences = 0;
          var items = new List();
          var rawCollector = new Consumer({accept: function(stack) { items.add(stack); }});
          for (var roll = 1; roll <= 300; roll++) {
            // 原生子表产物单独核白名单；getRandomItems 会再执行女仆等模组的全局追加。
            // 全局掉落链由下方原生玩家挖矿验证。Raw 仍执行本表各池和组件函数。
            items.clear();
            table.getRandomItemsRaw(new Context(params).withOptionalRandomSeed(roll).create(Optional.empty()), rawCollector);
            var it = items.iterator(), count = 0;
            while (it.hasNext()) {
              var stack = it.next();
              if (stack.isEmpty()) continue;
              var itemId = String(stack.id), n = Number(stack.getCount()), lines = lore(stack);
              count += n;
              totals[itemId] = (totals[itemId] || 0) + n;
              if (expected[name].indexOf(itemId) < 0) known = false;
              if (loreText[itemId]) {
                loreSeen[itemId] = (loreSeen[itemId] || 0) + n;
                if (!lines.some(line => line.indexOf(loreText[itemId]) >= 0)) loreOK = false;
              } else if (lines.length !== 0) loreOK = false;
              if (itemId === 'irons_spellbooks:arcane_essence') {
                essences += n;
                // COMMON_ITEM_COMPONENTS 默认含 ItemLore.EMPTY；无说明应核行数。
                if (lines.length !== 0) essenceOK = false;
              }
              if (itemId === 'irons_spellbooks:scroll') {
                scrolls += n;
                var container = Spells.get(stack);
                if (!stack.has(SpellComponents.SPELL_CONTAINER.get()) || !container || container.isEmpty() ||
                    Number(container.getActiveSpellCount()) < 1) spellsOK = false;
                else {
                  var spell = container.getSpellAtIndex(0), spellId = String(spell.getSpell().getSpellId());
                  if (Number(spell.getLevel()) < 1 || spellId === 'irons_spellbooks:none' || spellId.length === 0) spellsOK = false;
                  spellIds[spellId] = (spellIds[spellId] || 0) + n;
                }
              }
              if (itemId === 'gateways:gate_pearl') {
                pearls += n;
                var gate = Pearl.getGate(stack), gateId = String(gate.getId());
                if (!stack.has(Gates.GATEWAY_COMPONENT) || !gate.isBound() || gateIds.indexOf(gateId) < 0) gatesOK = false;
                gates[gateId] = (gates[gateId] || 0) + n;
              }
            }
            if (count === 0) nonempty = false;
          }
          checks[name + '300次均非空且物品符合W3a'] = nonempty && known;
          checks[name + '入口说明含原文且材料不加说明'] = loreOK && expected[name]
            .filter(itemId => !!loreText[itemId]).every(itemId => Number(loreSeen[itemId] || 0) > 0);
          if (expected[name].indexOf('irons_spellbooks:scroll') >= 0)
            checks[name + '卷轴均带有效法术'] = scrolls > 0 && spellsOK;
          if (expected[name].indexOf('irons_spellbooks:arcane_essence') >= 0)
            checks[name + '奥术精华无lore文字'] = essences > 0 && essenceOK;
          if (name === 'chest_1' || name === 'chest_2')
            checks[name + '三种门珍珠组件有效且门已加载'] = pearls > 0 && gatesOK && gateIds.every(gateId => Number(gates[gateId] || 0) > 0);
          else checks[name + '不出门珍珠'] = pearls === 0;
          notes[name + '300次抽样'] = {物品数量: totals, 法术数量: spellIds, 门珍珠数量: gates, 说明覆盖: loreSeen};
        });
      });

      pos = new BP(x, y, z); floor = new BP(x, y - 1, z);
      original = level.getBlockState(pos); originalFloor = level.getBlockState(floor);
      level.getBlock(x, y - 1, z).set('minecraft:stone');
      box = new Box(x - 2, y - 2, z - 2, x + 3, y + 3, z + 3);
      // 每次破坏后立即收集本次实体，避免两条路径混算；没有重滚子表或命令发奖励。
      var collect = function(receiver, totals) {
        var entities = level.getEntitiesOfClass(IE, box).iterator();
        while (entities.hasNext()) {
          var entity = entities.next(), stack = entity.getItem().copy(), itemId = String(stack.id);
          totals[itemId] = (totals[itemId] || 0) + Number(stack.getCount());
          if (receiver && !receiver.getInventory().add(stack)) throw Error('夹具背包装不下：' + itemId);
          entity.discard();
        }
      };
      collect(null, {});
      run('原生玩家挖矿', function() {
        p = LDTest.player(server, 'LDW3vMiner');
        p.gameMode.changeGameModeForPlayer(GameType.SURVIVAL);
        p.setPos(x + 0.5, y, z + 2.5);
        p.getInventory().clearContent();
        p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:netherite_pickaxe'));
        var destroyed = 0, drops = {};
        for (var i = 0; i < 400; i++) {
          level.getBlock(x, y, z).set('minecraft:coal_ore');
          if (p.gameMode.destroyBlock(pos)) destroyed++;
          collect(p, drops);
        }
        var inventory = {}, inv = p.getInventory();
        for (var slot = 0; slot < Number(inv.getContainerSize()); slot++) {
          var stack = inv.getItem(slot), itemId = String(stack.id);
          if (!stack.isEmpty()) inventory[itemId] = (inventory[itemId] || 0) + Number(stack.getCount());
        }
        var received = 0;
        expected.ore.forEach(itemId => { received += Number(inventory[itemId] || 0); });
        checks['原生生存玩家成功挖400煤矿并收到原版掉落'] = !p.isCreative() && destroyed === 400 && Number(inventory['minecraft:coal'] || 0) >= 400;
        checks['挖400煤矿背包收到至少一件发现奖励'] = received > 0;
        notes['原生挖矿'] = {成功破坏: destroyed, 掉落实体数量: drops, 背包数量: inventory, 发现奖励数量: received,
          收集方式: '原生destroyBlock产出实体后移入同一玩家背包；未验证自动拾取动画'};
      });

      run('无实体玩家条件', function() {
        var ops = RegistryOps.create(JsonOps.INSTANCE, server.registryAccess());
        level.getBlock(x, y, z).set('minecraft:coal_ore');
        var blockParams = new Params(level).withParameter(LCP.ORIGIN, origin)
          .withParameter(LCP.BLOCK_STATE, level.getBlockState(pos))
          .withParameter(LCP.TOOL, Item.of('minecraft:netherite_pickaxe')).create(LCS.BLOCK);
        var context = new Context(blockParams).withQueriedLootTableId(RL.parse('minecraft:blocks/coal_ore')).create(Optional.empty());
        ['ore', 'log', 'crop'].forEach(function(name) {
          var data = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/loot_modifiers/discover_' + name + '.json')));
          var players = data.conditions.filter(c => c.condition === 'minecraft:entity_properties' && c.entity === 'this' &&
            c.predicate && c.predicate.type === 'minecraft:player');
          checks[name + '修改器含唯一玩家条件'] = players.length === 1;
          if (players.length !== 1) throw Error(name + '缺少唯一玩家条件');
          // JSON.stringify 仅用于原生 Codec 输入，断言逐字段转为 JS 字符串/数字，不比较序列化文本。
          var decoded = Condition.DIRECT_CODEC.parse(ops, Parser.parseString(JSON.stringify(players[0])));
          if (!decoded.result().isPresent()) throw Error('玩家条件解析失败：' + decoded.error());
          checks[name + '原生玩家条件拒绝无实体上下文'] = !decoded.result().get().test(context);
          notes[name + '无实体条件原文'] = players[0];
        });
      });
      run('无实体破坏', function() {
        collect(null, {});
        var destroyed = 0, drops = {}, rewards = 0;
        for (var i = 0; i < 400; i++) {
          level.getBlock(x, y, z).set('minecraft:coal_ore');
          if (level.destroyBlock(pos, true)) destroyed++;
          collect(null, drops);
        }
        expected.ore.forEach(itemId => { rewards += Number(drops[itemId] || 0); });
        checks['无实体带掉落破坏400煤矿成功'] = destroyed === 400 && Number(drops['minecraft:coal'] || 0) >= 400;
        checks['无实体破坏不触发发现奖励'] = rewards === 0;
        notes['无实体破坏'] = {成功破坏: destroyed, 掉落数量: drops, 发现奖励数量: rewards};
      });
      notes['边界'] = '仅滚W3a的7张discover表并验证组件、说明和两条挖矿掉落路径；tier_0/1/2仅核不为LootTable.EMPTY，不滚表。g7b已从W3v校验移除，探路图定位由F25处理；法术施放、门波次、机器运转及长期体验未验证。';
    } catch (err) { error = String(err); }
    finally {
      try {
        if (original) level.setBlock(pos, original, 3);
        if (originalFloor) level.setBlock(floor, originalFloor, 3);
        if (p) p.getInventory().clearContent();
      } catch (err) { checks['现场清理'] = false; notes['现场清理异常'] = String(err); }
      notes['夹具清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
