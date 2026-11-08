// PHASES: p0,p1,p2,p3,p4,p5,p6,p7
// 叠加体检：导出每个群系「应用全部 biome_modifier 之后」的最终刷怪表（含模组代码里加的，如 Mowzie、灾变、Cold Sweat）。
// 只读，产物 kubejs/exported/spawndump.json，跑完拷到 tools/reports/costaudit/spawndump.json，由 tools/scripts/overlaycheck.py 读。
// 加删模组、改 biome_modifier 后重跑：python3 tools/scripts/scenario.py spawndump
// WeightedRandomList.unwrap() 与 Rhino 撞名（K21 踩坑），改为固定种子抽样，每抽到一个条目就记下它的精确权重；
// 每类抽 8000 次（占比 ≥0.1% 的条目漏抽概率 <0.1%）；一次全跑会超 60 秒看门狗（11-08 首跑崩），按群系序号分 8 段。
var SPAWN_DUMP = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '';
    var phase = Number(String(ctx.getArgument('phase', Java.loadClass('java.lang.String'))).slice(1));
    try {
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var MobCategory = Java.loadClass('net.minecraft.world.entity.MobCategory');
      var RandomSource = Java.loadClass('net.minecraft.util.RandomSource');
      var ENT = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ENTITY_TYPE;
      var biomes = server.registryAccess().registryOrThrow(Registries.BIOME);
      var cats = ['MONSTER', 'CREATURE'];
      var out = SPAWN_DUMP, N = 8000, nb = 0, idx = 0;
      biomes.keySet().forEach(key => {
        if ((idx++) % 8 !== phase) return;
        var id = String(key), biome = biomes.get(key), row = {};
        nb++;
        cats.forEach(c => {
          var list = biome.getMobSettings().getMobs(MobCategory[c]);
          if (list.isEmpty()) return;
          var rnd = RandomSource.create(1), seen = {};
          for (var i = 0; i < N; i++) {
            var o = list.getRandom(rnd);
            if (!o.isPresent()) continue;
            var d = o.get(), k = String(ENT.getKey(d.type)) + '|' + d.minCount + '|' + d.maxCount + '|' + d.getWeight().asInt();
            seen[k] = (seen[k] || 0) + 1;
          }
          row[c] = Object.keys(seen).map(k => { var p = k.split('|'); return [p[0], Number(p[3]), Number(p[1]), Number(p[2]), seen[k]]; });
        });
        out[id] = row;
      });
      notes['段' + phase] = nb;
      if (phase === 7) {
        JsonIO.write('kubejs/exported/spawndump.json', {samples: N, biomes: out});
        checks['群系导出'] = Object.keys(out).length > 50;
        checks['平原有怪物表'] = !!(out['minecraft:plains'] && out['minecraft:plains'].MONSTER);
        notes.biomes = Object.keys(out).length;
      } else checks['段' + phase] = nb > 0;
    } catch (err) { error = String(err) + ' ' + (err.stack || ''); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
