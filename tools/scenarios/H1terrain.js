// PHASES: gen,wait:150,check
// 只生成主城候选区的原始地形，配合 --keep-world 留给 hub_city.py 读区块文件选址；不放任何方块。
// 预览用：按群系噪声在 (1000,1000) 周围 ±3000 粗扫，挑 320×320 内全是陆地平缓群系的点，以它为中心生成。
// 线上选址（K20）读线上世界，不用本场景。
var LDHT = null, LDHTsaid = '';

function hubLocate(server) {
  var world = server.overworld();
  var good = /plains|meadow|forest|grove|savanna|field|prairie|steppe|orchard|valley|lavender|shrubland/;
  var bad = /ocean|river|beach|shore|swamp|marsh|frozen|ice|snow|peak|mountain|desert|badlands|jungle|mushroom|cave|deep|lake/;
  var best = null;
  function name(x, z) {
    return String(world.getUncachedNoiseBiome(x >> 2, 18, z >> 2).unwrapKey().get().location());
  }
  for (var cx = -2000; cx <= 4000; cx += 320) {
    for (var cz = -2000; cz <= 4000; cz += 320) {
      var score = 0, seen = {};
      for (var dx = -160; dx <= 160; dx += 40) {
        for (var dz = -160; dz <= 160; dz += 40) {
          var b = name(cx + dx, cz + dz);
          seen[b] = (seen[b] || 0) + 1;
          if (bad.test(b)) score -= 3; else if (good.test(b)) score += 1;
        }
      }
      var d = Math.hypot(cx - 1000, cz - 1000);
      if (!best || score > best.score || (score === best.score && d < best.d))
        best = {x: cx, z: cz, score: score, d: Math.round(d), 群系: seen};
    }
  }
  LDHTsaid = JSON.stringify(best);
  return best ? {x: best.x, z: best.z, 原文: best} : null;
}

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server;
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var checks = {}, notes = {}, error = '';
    if (!LDHT) {
      var at = hubLocate(server) || {x: 1000, z: 1000, 原文: '未找到平原，用 (1000,1000)：' + LDHTsaid};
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
