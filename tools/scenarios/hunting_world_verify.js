// PHASES: setup,wait:12,finish
// 猎场世界自然地形、多群系、6座前哨营地与动态落点短测（严禁主线程同步批量生成区块）。
var HuntingWorldVerify = {checks: {}, notes: {}, errors: []};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(src => src.hasPermission(2)).executes(ctx => {
      var s = HuntingWorldVerify, server = ctx.source.server;
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String'))), error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Direction = Java.loadClass('net.minecraft.core.Direction');
      var Height = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
      function ok(k, v, note) { s.checks[k] = !!v; if (note !== undefined) s.notes[k] = note; }
      function findHunting() {
        var found = null;
        server.getAllLevels().forEach(lv => { if (String(lv.dimension) === 'liandong:hunting') found = lv; });
        return found;
      }
      try {
        if (phase === 'setup') {
          var hunting = findHunting();
          ok('猎场维度已加载', !!hunting);
          if (!hunting) throw Error('猎场维度未加载');
          ok('高度范围匹配noise', Number(hunting.getMinBuildHeight()) === -64 && Number(hunting.getHeight()) === 384,
            {minY: Number(hunting.getMinBuildHeight()), height: Number(hunting.getHeight())});
          XHHunting.warmAllCamps(server);
        } else if (phase === 'finish') {
          var hunting = findHunting();
          if (!hunting) throw Error('猎场维度未加载');
          XHHunting.warmAllCamps(server);
          var regions = ['hunting_1', 'hunting_2', 'hunting_3', 'hunting_4', 'hunting_5', 'hunting_6'];
          var camps = {}, campOk = true, campYs = [], biomeSet = {};
          regions.forEach(id => {
            var home = XHHunting.landing(id);
            var y = XHHunting.ensureCamp(hunting, id);
            if (y === null) { campOk = false; camps[id] = {ready: false}; return; }
            campYs.push(y);
            var cx = Number(home.x), cz = Number(home.z);
            var floor = new Pos(cx, y - 1, cz), feet = new Pos(cx, y, cz);
            var floorId = String(hunting.getBlockState(floor).getBlock().getId());
            var campfireId = String(hunting.getBlockState(new Pos(cx + 2, y, cz + 2)).getBlock().getId());
            var lanternId = String(hunting.getBlockState(new Pos(cx + 4, y + 3, cz + 4)).getBlock().getId());
            var sturdy = !!hunting.getBlockState(floor).isFaceSturdy(hunting, floor, Direction.UP);
            var clear = !!hunting.getBlockState(feet).isAir() && !!hunting.getBlockState(feet.above()).isAir();
            var good = sturdy && clear && floorId === 'minecraft:mossy_stone_bricks' &&
              campfireId === 'minecraft:campfire' && lanternId === 'minecraft:lantern';
            if (!good) campOk = false;
            var bk = String(hunting.getBiome(new Pos(cx, y, cz)).unwrapKey().get().location());
            biomeSet[bk] = (biomeSet[bk] || 0) + 1;
            // 在营地外围已加载区块采样自然地表高度（不触发新区块生成）
            var localHeights = [];
            for (var ox = -12; ox <= 12; ox += 6) {
              for (var oz = -12; oz <= 12; oz += 6) {
                if (Math.abs(ox) <= 5 && Math.abs(oz) <= 5) continue;
                var sx = cx + ox, sz = cz + oz;
                if (!hunting.getChunkSource().getChunkNow(sx >> 4, sz >> 4)) continue;
                localHeights.push(Number(hunting.getHeight(Height.MOTION_BLOCKING_NO_LEAVES, sx, sz)));
              }
            }
            camps[id] = {ready: true, x: cx, y: y, z: cz, biome: bk, floor: floorId, campfire: campfireId, lantern: lanternId,
              sturdy: sturdy, clear: clear, localSpan: localHeights.length ? (Math.max.apply(null, localHeights) - Math.min.apply(null, localHeights)) : 0};
          });
          ok('六座前哨营地全部就绪', campOk, camps);

          var minY = campYs.length ? Math.min.apply(null, campYs) : 0;
          var maxY = campYs.length ? Math.max.apply(null, campYs) : 0;
          var anyLocalSpan = Object.keys(camps).some(id => camps[id].localSpan >= 2);
          ok('自然地形有起伏非超平坦', (maxY - minY) >= 2 || anyLocalSpan, {campYs: campYs, minY: minY, maxY: maxY});

          var biomeNames = Object.keys(biomeSet);
          ok('猎场群系全部在liandong命名空间', biomeNames.length >= 1 && biomeNames.every(b => b.indexOf('liandong:hunting') === 0), biomeSet);

          // 验证 LDServices 动态落点与营地一致
          var p = LDTest.player(server, 'HuntingWorldProbe');
          var dest1 = LDServices.checkedDestination(p, 'hunting_1');
          ok('旅行服务返回动态营地落点', !!dest1 && dest1.dim === 'liandong:hunting' && Number(dest1.y) === camps.hunting_1.y, dest1);
          var cl = LDTest.cleanup(server);
          if (cl.length) s.errors.push('cleanup:' + cl.join(';'));
        }
      } catch (err) {
        error = String(err);
        s.errors.push(phase + ':' + error);
      }
      var out = {checks: s.checks, notes: s.notes, error: error};
      if (s.errors.length) out.notes['错误列表'] = s.errors;
      JsonIO.write('kubejs/exported/scenario.json', out);
      return 1;
    }))));
