// PHASES: gen,wait:150,check
// 只生成主城候选区的原始地形，配合 --keep-world 留给 hub_city.py 读区块文件选址；不放任何方块。
// 预览用：从 (1000,1000) 找最近的平原，以它为中心生成 320×320。线上选址（K20）读线上世界，不用本场景。
var LDHT = null, LDHTsaid = '';

function hubLocate(server, biomes) {
  var world = server.overworld();
  var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
  var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var BP = Java.loadClass('net.minecraft.core.BlockPos');
  var keys = biomes.map(function (b) { return RK.create(Registries.BIOME, RL.parse(b)); });
  var found = world.findClosestBiome3d(function (h) {
    return keys.some(function (k) { return h.is(k); });
  }, new BP(1000, 100, 1000), 6400, 32, 64);
  if (!found) return null;
  var pos = found.getFirst();
  LDHTsaid = String(found.getSecond().unwrapKey().get().location());
  return {x: Number(pos.getX()), z: Number(pos.getZ()), 原文: LDHTsaid};
}

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server;
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var checks = {}, notes = {}, error = '';
    if (!LDHT) {
      var at = hubLocate(server, ['minecraft:plains', 'minecraft:meadow', 'minecraft:forest', 'minecraft:flower_forest', 'minecraft:birch_forest']) || {x: 1000, z: 1000, 原文: '未找到平原，用 (1000,1000)：' + LDHTsaid};
      LDHT = {x0: at.x - 160, z0: at.z - 160, x1: at.x + 159, z1: at.z + 159, 定位: at};
    }
    var a = LDHT, mid = Math.floor((a.x0 + a.x1) / 2);
    notes['候选区'] = LDHT;
    // forceload 每条最多 256 区块，按 x 拆成两半。
    var halves = [[a.x0, mid], [mid + 1, a.x1]];
    function each(verb) {
      halves.forEach(function (h) {
        server.runCommandSilent('execute in minecraft:overworld run forceload ' + verb + ' ' +
          h[0] + ' ' + a.z0 + ' ' + h[1] + ' ' + a.z1);
      });
    }
    try {
      if (phase === 'gen') {
        each('add');
        notes['状态'] = '已强制加载 ' + a.x0 + '..' + a.x1 + ' × ' + a.z0 + '..' + a.z1;
      } else if (phase === 'check') {
        var world = server.overworld();
        var HM = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
        var missing = 0, total = 0;
        for (var cx = a.x0 >> 4; cx <= a.x1 >> 4; cx++) {
          for (var cz = a.z0 >> 4; cz <= a.z1 >> 4; cz++) {
            total++;
            if (!world.hasChunk(cx, cz)) missing++;
          }
        }
        notes['区块'] = {总数: total, 未就绪: missing};
        notes['中心地表高'] = Number(world.getHeight(HM.MOTION_BLOCKING_NO_LEAVES, 1000, 1000));
        checks['候选区区块全部生成'] = missing === 0;
        each('remove');
      } else {
        throw Error('未知阶段：' + phase);
      }
    } catch (err) {
      error = String(err);
      each('remove');
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
