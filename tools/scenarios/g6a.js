// PHASES: run
// G6a：仅供获准起服后的临时世界验证。本轮未运行，不视为「对」级证据。
// 公用 LDTest.player；真实实体受玩家伤害致死，不直接调用掉落表或注入印记。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var spawned = [], player;
      try {
        var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
        var Registries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
        var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
        var EntityType = Java.loadClass('net.minecraft.world.entity.EntityType');
        var level = server.overworld(), manager = server.getRecipeManager();
        player = LDTest.player(server, 'LDG6a');
        player.setPos(0, 310, 0);
        level.getChunk(0, 0);
        var families = [
          {id: 'bone', mob: EntityType.SKELETON, output: 'apotheosis:sigil_of_socketing', count: 1, rate: 0.25},
          {id: 'rot', mob: EntityType.ZOMBIE, output: 'relics:relic_experience_bottle', count: 4, rate: 0.25},
          {id: 'void', mob: EntityType.SHULKER, output: 'apotheosis:timeworn_fabric', count: 4, rate: 0.5}
        ];
        var globalList = JSON.parse(String(JsonIO.readString('kubejs/data/neoforge/loot_modifiers/global_loot_modifiers.json'))).entries;

        var recipe = function (id, expected) {
          var found = manager.byKey(RL.parse(id));
          checks[id + '已加载'] = found.isPresent();
          if (found.isPresent()) {
            var result = found.get().value().getResultItem(server.registryAccess());
            checks[id + '产物与组件正确'] = Stack.isSameItemSameComponents(result, expected) && result.getCount() === expected.getCount();
          }
        }

        // 夹具里真实击杀拿不到任何掉落实体（含原版骨头），改走怪物自己的战利品表：
        // getRandomItems 经 NeoForge modifyLoot，覆盖全局修改器与全部条件，不靠落地时机。
        var Params = Java.loadClass('net.minecraft.world.level.storage.loot.LootParams$Builder');
        var LCP = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParams');
        var LCS = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParamSets');
        var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
        var roll = function (type, byPlayer, times) {
          var mob = type.create(level);
          if (!mob) throw Error('无法创建场景怪物');
          spawned.push(mob);
          mob.setPos(0, 310, 0);
          var table = server.reloadableRegistries().getLootTable(type.getDefaultLootTable());
          var counts = {};
          for (var i = 0; i < times; i++) {
            var source = byPlayer ? level.damageSources().playerAttack(player) : level.damageSources().generic();
            var b = new Params(level).withParameter(LCP.THIS_ENTITY, mob)
              .withParameter(LCP.ORIGIN, new Vec3(0, 310, 0)).withParameter(LCP.DAMAGE_SOURCE, source);
            if (byPlayer) b = b.withParameter(LCP.LAST_DAMAGE_PLAYER, player).withParameter(LCP.ATTACKING_ENTITY, player).withParameter(LCP.DIRECT_ATTACKING_ENTITY, player);
            var it = table.getRandomItems(b.create(LCS.ENTITY)).iterator();
            while (it.hasNext()) {
              var stack = it.next(), id = String(stack.id);
              counts[id] = (counts[id] || 0) + Number(stack.getCount());
            }
          }
          return counts;
        }

        families.forEach(function (family) {
          ['mark_', 'token_'].forEach(function (prefix) {
            var id = 'kubejs:' + prefix + family.id;
            checks[id + '已注册'] = Registries.ITEM.containsKey(RL.parse(id)) && !Item.of(id).isEmpty();
          });
          recipe('liandong:gateways/' + family.id + '_1_mark', Item.of('gateways:gate_pearl[gateways:gateway="liandong:' + family.id + '_1"]'));
          recipe('liandong:token/' + family.id, Item.of(family.output, family.count));
          checks[family.id + '全局修改器已列入'] = globalList.indexOf('liandong:mark_' + family.id) >= 0;
          checks[family.id + '修改器资源已加载'] = server.getResourceManager().getResource(RL.parse('liandong:loot_modifiers/mark_' + family.id + '.json')).isPresent();
          var mark = 'kubejs:mark_' + family.id;
          var counts = roll(family.mob, true, 200), natural = roll(family.mob, false, 200);
          var rate = (counts[mark] || 0) / 200;
          checks[family.id + '玩家击杀抽样产生印记'] = rate > 0;
          checks[family.id + '实测掉率接近设计'] = Math.abs(rate - family.rate) < 0.15;
          checks[family.id + '非玩家击杀不掉印记'] = !(natural[mark] > 0);
          notes[family.id + '掉落'] = {抽样: 200, 印记数: counts[mark] || 0, 掉落: counts, 设计掉率: family.rate};
        });
        notes['边界'] = '走战利品表+全局修改器抽样，未走实体死亡落地（夹具拿不到掉落实体）；本场景不验证门通关、JEI呈现或好玩。两轮失败须区分源问题与夹具问题，不能自动降级为通过。';
      } catch (err) { error = String(err); }
      finally {
        spawned.forEach(function (entity) { try { entity.discard(); } catch (ignored) {} });
        notes['清理'] = LDTest.cleanup(server);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
