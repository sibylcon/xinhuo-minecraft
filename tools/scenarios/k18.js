// PHASES: run
// K18（F26）：宝库展示只传 ORIGIN，不得抽到探路图；真解锁/开箱带 THIS_ENTITY 照常放行。
// 条件判定走原生 LootItemCondition，展示抽样走原生 getRandomItems（含全局修改器）。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, level = server.overworld();
    var checks = {}, notes = {}, error = '';
    try {
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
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
      var ops = RegistryOps.create(JsonOps.INSTANCE, server.registryAccess());
      var spawn = level.getSharedSpawnPos(), origin = new Vec(spawn.x + 0.5, spawn.y, spawn.z + 0.5);
      var p = LDTest.player(server, 'LDK18');
      p.setPos(origin.x, origin.y, origin.z);
      var display = function() { return new Params(level).withParameter(LCP.ORIGIN, origin).create(LCS.VAULT); };
      var unlock = function() { return new Params(level).withParameter(LCP.ORIGIN, origin).withParameter(LCP.THIS_ENTITY, p).create(LCS.VAULT); };
      var isMap = function(id) { return id === 'minecraft:filled_map' || id === 'minecraft:map'; };
      var tables = [
        ['liandong:tier/tier_1', 'kubejs/data/liandong/loot_table/tier/tier_1.json', false],
        ['liandong:tier/tier_2', 'kubejs/data/liandong/loot_table/tier/tier_2.json', false],
        ['liandong:tier/tier_3', 'kubejs/data/liandong/loot_table/tier/tier_3.json', false],
        ['nova_structures:chests/end_lighthouse/vault_lighthouse', 'kubejs/data/nova_structures/loot_table/chests/end_lighthouse/vault_lighthouse.json', true],
        ['nova_structures:chests/piglin_outstation/vault_piglin_outstation', 'kubejs/data/nova_structures/loot_table/chests/piglin_outstation/vault_piglin_outstation.json', true]
      ];
      tables.forEach(function(row) {
        var id = row[0], src = JSON.parse(String(JsonIO.readString(row[1]))), always = row[2];
        var table = server.reloadableRegistries().getLootTable(RK.create(Registries.LOOT_TABLE, RL.parse(id)));
        checks[id + ' 已加载'] = table !== LootTable.EMPTY;
        var mapPools = src.pools.filter(function(pool) {
          return JSON.stringify(pool.entries).indexOf('exploration_map') >= 0 || JSON.stringify(pool.entries).indexOf('map_tier_') >= 0;
        });
        var cond = null;
        mapPools.forEach(function(pool) {
          (pool.conditions || []).forEach(function(c) { if (c.condition === 'minecraft:entity_properties' && c.entity === 'this') cond = c; });
        });
        checks[id + ' 地图池带玩家条件'] = mapPools.length === 1 && cond != null;
        if (cond != null) {
          var parsed = Condition.DIRECT_CODEC.parse(ops, Parser.parseString(JSON.stringify(cond))).getOrThrow();
          checks[id + ' 展示上下文判否'] = !parsed.test(new Context(display()).create(Optional.empty()));
          checks[id + ' 解锁上下文判是'] = !!parsed.test(new Context(unlock()).create(Optional.empty()));
        }
        var maps = 0, worst = 0;
        for (var i = 0; i < 40; i++) {
          var t0 = Date.now(), it = table.getRandomItems(display()).iterator();
          worst = Math.max(worst, Date.now() - t0);
          while (it.hasNext()) if (isMap(String(it.next().id))) maps++;
        }
        checks[id + ' 展示40次无地图'] = maps === 0;
        notes[id] = {展示单次最慢毫秒: worst};
        if (always) {
          var got = 0, t1 = Date.now(), it2 = table.getRandomItems(unlock()).iterator();
          while (it2.hasNext()) if (isMap(String(it2.next().id))) got++;
          checks[id + ' 解锁仍给地图'] = got === 1;
          notes[id]['解锁一次毫秒'] = Date.now() - t1;
        }
      });
      LDTest.cleanup(server);
    } catch (err) { error = String(err); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
