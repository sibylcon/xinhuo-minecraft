// PHASES: run
// G6a：仅供获准起服后的临时世界验证。本轮未运行，不视为「对」级证据。
// 公用 LDTest.player；真实实体受玩家伤害致死，不直接调用掉落表或注入印记。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var spawned = [], dropped = [], player;
      try {
        var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
        var Registries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
        var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
        var EntityType = Java.loadClass('net.minecraft.world.entity.EntityType');
        var ItemEntity = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
        var AABB = Java.loadClass('net.minecraft.world.phys.AABB');
        var level = server.overworld(), manager = server.getRecipeManager();
        player = LDTest.player(server, 'LDG6a');
        player.moveTo(0, 310, 0, 0, 0);
        level.getChunk(0, 0);
        var area = new AABB(-8, 302, -8, 8, 318, 8);
        var families = [
          {id: 'bone', mob: EntityType.SKELETON, output: 'apotheosis:sigil_of_socketing', count: 1},
          {id: 'rot', mob: EntityType.ZOMBIE, output: 'relics:relic_experience_bottle', count: 4},
          {id: 'void', mob: EntityType.SHULKER, output: 'apotheosis:timeworn_fabric', count: 4}
        ];
        var globalList = JSON.parse(String(JsonIO.readString('kubejs/data/neoforge/loot_modifiers/global_loot_modifiers.json'))).entries;

        function recipe(id, expected) {
          var found = manager.byKey(RL.parse(id));
          checks[id + '已加载'] = found.isPresent();
          if (found.isPresent()) {
            var result = found.get().value().getResultItem(server.registryAccess());
            checks[id + '产物与组件正确'] = Stack.isSameItemSameComponents(result, expected) && result.getCount() === expected.getCount();
          }
        }

        // 只统计本次击杀新出现的实体掉落；不触碰现场原有掉落。
        function kill(type, byPlayer) {
          var before = {}, it = level.getEntitiesOfClass(ItemEntity, area).iterator();
          while (it.hasNext()) before[String(it.next().getUUID())] = true;
          var mob = type.create(level);
          if (!mob) throw Error('无法创建场景怪物');
          spawned.push(mob);
          mob.setNoAi(true);
          mob.setNoGravity(true);
          mob.moveTo(0, 310, 0, 0, 0);
          if (!level.addFreshEntity(mob)) throw Error('场景怪物未加入世界');
          var accepted = mob.hurt(byPlayer ? level.damageSources().playerAttack(player) : level.damageSources().generic(), 10000);
          if (!accepted || mob.isAlive()) throw Error('真实伤害未杀死场景怪物');
          var counts = {};
          it = level.getEntitiesOfClass(ItemEntity, area).iterator();
          while (it.hasNext()) {
            var entity = it.next();
            if (before[String(entity.getUUID())]) continue;
            dropped.push(entity);
            var stack = entity.getItem(), id = String(stack.id);
            counts[id] = (counts[id] || 0) + Number(stack.getCount());
            entity.discard();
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
          var mark = 'kubejs:mark_' + family.id, total = 0, rounds = 0;
          // 每轮16次，最多两轮；仍无掉落记失败，不把随机未命中写成通过。
          while (rounds < 2 && total === 0) {
            rounds++;
            for (var i = 0; i < 16; i++) total += kill(family.mob, true)[mark] || 0;
          }
          checks[family.id + '玩家真实击杀产生印记'] = total > 0;
          notes[family.id + '掉落'] = {轮数: rounds, 击杀数: rounds * 16, 印记数: total};
          var natural = kill(family.mob, false);
          checks[family.id + '非玩家击杀不掉印记'] = !(natural[mark] > 0);
        });
        notes['边界'] = '概率抽样只证明掉落路径，不证明掉率；本场景不验证门通关、JEI呈现或好玩。两轮失败须区分源问题与夹具问题，不能自动降级为通过。';
      } catch (err) { error = String(err); }
      finally {
        spawned.forEach(function (entity) { try { entity.discard(); } catch (ignored) {} });
        dropped.forEach(function (entity) { try { entity.discard(); } catch (ignored) {} });
        notes['清理'] = LDTest.cleanup(server);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
