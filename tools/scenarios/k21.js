// PHASES: check
// K21：①末影人 biome_modifier 真进了群系刷怪表；②主城整维度拦自然刷敌对怪，其它生成方式和野外不受影响。
// 运行：python3 tools/scripts/scenario.py k21 --dim /Users/tirn/Documents/minecraft/ops/hub/lihuajing3/dimension-1.21.1
// checkSpawn 用构造的事件对象直接调 LDSpawnSafety.checkSpawn（挂钩只有 50 行那一句 EntityEvents.checkSpawn）。
var K21 = {checks: {}, notes: {}, error: ''};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = K21.checks;
    try {
      // ① 群系刷怪表：NeoForge 的 Biome.getMobSettings() 返回的是应用了 biome_modifier 之后的表。
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var MobCategory = Java.loadClass('net.minecraft.world.entity.MobCategory');
      var biomes = server.registryAccess().registryOrThrow(Registries.BIOME);
      // WeightedRandomList.unwrap() 与 Rhino 的 Wrapper.unwrap 撞名拿不到列表，改为固定种子抽样 2 万次统计末影人占比。
      var RandomSource = Java.loadClass('net.minecraft.util.RandomSource');
      var ENT = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ENTITY_TYPE;
      var N = 20000;
      var monsters = function (id) {
        var biome = biomes.get(RL.parse(id));
        if (!biome) return null;
        var list = biome.getMobSettings().getMobs(MobCategory.MONSTER), rnd = RandomSource.create(1), ender = 0, hit = 0;
        for (var i = 0; i < N; i++) {
          var o = list.getRandom(rnd);
          if (!o.isPresent()) continue;
          hit++;
          if (String(ENT.getKey(o.get().type)) === 'minecraft:enderman') ender++;
        }
        return {hit: hit, ratio: hit ? ender / hit : 0};
      };
      // 预期：plains 25/1035≈2.4%（不加约1%）、诡异森林 101/606≈17%（不加约0.2%）、末地 510/1015≈50%（不加约2%）
      [['minecraft:plains', 0.017], ['minecraft:warped_forest', 0.10], ['minecraft:the_end', 0.35]].forEach(function (c) {
        var m = monsters(c[0]);
        K21.notes[c[0]] = m ? '末影人抽样占比 ' + (m.ratio * 100).toFixed(2) + '%（' + m.hit + '/' + N + ' 次有怪）' : '群系不存在';
        checks[c[0] + ' 末影人占比 >' + (c[1] * 100) + '%'] = !!m && m.ratio > c[1];
      });
      var hm = monsters('liandong:hub');
      K21.notes['liandong:hub'] = hm ? '刷怪表抽样有怪 ' + hm.hit + '/' + N + '（BiC 的 neoforge:any 加的，靠 44 脚本整维度拦）' : '群系不存在';

      // ② 主城整维度拦截
      var hub = null;
      server.getAllLevels().forEach(function (l) { if (String(l.dimension) === 'liandong:hub') hub = l; });
      checks['主城维度已加载'] = hub != null;
      checks['配置含 safe_dimensions liandong:hub'] = (LDSpawnSafety.cfg.safe_dimensions || []).indexOf('liandong:hub') >= 0;
      var trySpawn = function (level, type, monster, x, z) {
        var cancelled = false;
        LDSpawnSafety.checkSpawn({level: level, type: type, entity: {monster: monster, x: x, z: z},
          cancel: function () { cancelled = true; }});
        return cancelled;
      }
      if (hub) {
        checks['主城中心 NATURAL 敌对怪被拦'] = trySpawn(hub, 'NATURAL', true, 0, 175) === true;
        checks['主城远处 NATURAL 敌对怪也被拦'] = trySpawn(hub, 'NATURAL', true, 3000, -3000) === true;
        checks['主城 CHUNK_GENERATION 被拦'] = trySpawn(hub, 'CHUNK_GENERATION', true, 0, 0) === true;
        checks['主城刷怪蛋/命令不拦'] = trySpawn(hub, 'SPAWN_EGG', true, 0, 0) === false && trySpawn(hub, 'COMMAND', true, 0, 0) === false;
        checks['主城非敌对生物不拦'] = trySpawn(hub, 'NATURAL', false, 0, 0) === false;
      }
      var ow = server.overworld(), sp = ow.getSharedSpawnPos();
      checks['主世界出生点附近仍拦（F8 不回退）'] = trySpawn(ow, 'NATURAL', true, sp.x + 5, sp.z + 5) === true;
      checks['主世界野外不拦'] = trySpawn(ow, 'NATURAL', true, sp.x + 2000, sp.z + 2000) === false;
      var nether = null;
      server.getAllLevels().forEach(function (l) { if (String(l.dimension) === 'minecraft:the_nether') nether = l; });
      if (nether) checks['下界不拦'] = trySpawn(nether, 'NATURAL', true, 0, 0) === false;
    } catch (err) {
      K21.error = String(err) + (err && err.stack ? '\n' + err.stack : '');
    }
    JsonIO.write('kubejs/exported/scenario.json', K21);
    return 1;
  }))));
