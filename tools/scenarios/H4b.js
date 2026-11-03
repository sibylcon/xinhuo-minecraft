// PHASES: load,wait:15,chunky,wait:480,check
// H4b：《璃花镜3》放进 liandong:hub 后能加载、Chunky 把全部区块载一遍（顺带完成 1.20.1→1.21.1 升级）、
// 方块与导入前一致、群系已换、不刷怪，并核 H2 用的六个功能点落脚坐标。
// 运行：python3 tools/scripts/scenario.py H4b --dim ops/hub/lihuajing3/import --keep-dim ops/hub/lihuajing3/dimension-1.21.1
var H4B = {p: null};

function h4bLevel(server) {
  // getLevel 有 KubeJS 重载，Rhino 传 ResourceKey 会报歧义；遍历按 ID 找。
  var found = null;
  server.getAllLevels().forEach(l => {
    if (String(l.dimension) === 'liandong:hub') found = l;  // KubeJS 把 dimension 包成属性（ResourceLocation）
  });
  return found;
}

// 六个功能点的落脚坐标由升级后区块离线算出（每处取面积最大的那层地面，排除屋顶、玻璃板、栅栏、睡莲），
// 见 ops/hub/lihuajing3/footings.json；这里只核脚下是实心方块、头顶两格是空气。
var H4B_SPOTS = {南岛大殿: [-2, 75, 173], 中央塔岛: [2, 100, -1], 北面主殿: [0, 126, -73],
  西岛: [-96, 92, -22], 东岛: [92, 117, 17], 西北圆台: [-58, 115, -152]};

function h4bFooting(level, x, y, z) {
  var BlockPos = Java.loadClass('net.minecraft.core.BlockPos');
  var feet = level.getBlockState(new BlockPos(x, y - 1, z));
  var ok = !feet.isAir() && feet.isSolid() &&
    level.getBlockState(new BlockPos(x, y, z)).isAir() && level.getBlockState(new BlockPos(x, y + 1, z)).isAir();
  return {ok: ok, 脚下: String(feet.getBlock().builtInRegistryHolder().key().location())};
}

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server;
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var checks = {}, notes = {}, error = '';
    try {
      var level = h4bLevel(server);
      if (phase === 'load') {
        checks['主城维度已加载'] = level != null;
        if (level) {
          var fixed = level.dimensionType().fixedTime();
          notes['固定时间'] = fixed.isPresent() ? Number(fixed.getAsLong()) : null;
          checks['固定正午6000'] = fixed.isPresent() && Number(fixed.getAsLong()) === 6000;
          checks['不下雨'] = !level.isRaining();
        }
      } else if (phase === 'chunky') {
        ['chunky world liandong:hub', 'chunky shape square', 'chunky center 0 -8', 'chunky radius 264', 'chunky start']
          .forEach(c => server.runCommandSilent(c));
        var p = LDTest.online(server);
        H4B.p = p;
        p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](level, 0.5, 200, 175.5, 0, 0);  // 有 ResourceLocation 重载，显式选签名
        checks['夹具玩家进主城'] = String(p.serverLevel().dimension) === 'liandong:hub';
      } else if (phase === 'check') {
        var samples = JSON.parse(String(JsonIO.readString('kubejs/exported/h4b-samples.json')));
        var same = 0, diffs = [];
        for (var i = 0; i < samples.length; i++) {
          var s = samples[i], got = String(level.getBlock(s.x, s.y, s.z).id);
          if (got === String(s.block)) same++;
          else diffs.push(s.x + ',' + s.y + ',' + s.z + ' 应 ' + s.block + ' 实 ' + got);
        }
        notes['样本一致'] = same + '/' + samples.length;
        if (diffs.length) notes['样本不一致'] = diffs.slice(0, 10);
        checks['样本至少62/64一致'] = samples.length === 64 && same >= 62;

        var BlockPos = Java.loadClass('net.minecraft.core.BlockPos');
        var biomes = {};
        for (var j = 0; j < 8; j++) {
          var b = String(level.getBiome(new BlockPos(samples[j].x, samples[j].y, samples[j].z)).unwrapKey().get().location());
          biomes[b] = (biomes[b] || 0) + 1;
        }
        notes['样本群系'] = biomes;
        checks['群系全是liandong:hub'] = Object.keys(biomes).length === 1 && biomes['liandong:hub'] === 8;

        var mobs = {};
        level.getAllEntities().forEach(en => {
          if (en.isPlayer()) return;
          var id = String(en.getType().builtInRegistryHolder().key().location());
          mobs[id] = (mobs[id] || 0) + 1;
        });
        notes['非玩家实体'] = mobs;
        checks['主城无任何生物'] = Object.keys(mobs).length === 0;

        var found = {}, all = true;
        Object.keys(H4B_SPOTS).forEach(k => {
          var c = H4B_SPOTS[k], f = h4bFooting(level, c[0], c[1], c[2]);
          found[k] = c.join(',') + ' 脚下 ' + f.脚下 + (f.ok ? '' : ' ✗');
          all = all && f.ok;
        });
        notes['落脚点'] = found;
        checks['六个功能点都有落脚点'] = all;
        notes['时间'] = Number(level.getDayTime());
      } else {
        throw Error('未知阶段：' + phase);
      }
    } catch (err) {
      error = String(err);
    }
    if (phase === 'check' || error) notes['夹具清理'] = LDTest.cleanup(server);
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
