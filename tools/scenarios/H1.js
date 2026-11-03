// PHASES: run,wait:120,check
// 真正的两段等待由服务端各数 100 tick；墙钟等待仅给异步阶段留出运行时间。
// 只操作 scenario.py 的临时世界；不用假玩家、java.io.File 或文本序列化比较。
var LDH1 = {checks: {}, notes: {}, error: '', done: false, active: false, origin: null, source: null,
  commandErrors: [], harmless: 0, treeSkipped: 0, currentFunction: ''};

function h1Command(server, name) {
  var p = LDH1.origin;
  LDH1.currentFunction = name;
  server.getCommands().performPrefixedCommand(LDH1.source,
    'execute in minecraft:overworld positioned ' + p.x + ' ' + p.y + ' ' + p.z + ' run function hub:' + name);
}

function h1Tps(server) {
  var nanos = Number(server.getAverageTickTimeNanos());
  return {平均tick毫秒: nanos / 1000000, TPS: nanos > 0 ? Math.min(20, 1000000000 / nanos) : null,
    口径: 'MinecraftServer最近100tick平均耗时折算，上限20'};
}

function h1Unload(server) {
  if (LDH1.active) {
    try { h1Command(server, 'unload'); }
    catch (err) { LDH1.error += ' 卸载失败：' + String(err); }
    LDH1.active = false;
  }
}

function h1Inspect(server) {
  var world = server.overworld(), p = LDH1.origin;
  var BP = Java.loadClass('net.minecraft.core.BlockPos');
  var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var Box = Java.loadClass('net.minecraft.world.phys.AABB');
  var Villager = Java.loadClass('net.minecraft.world.entity.npc.Villager');
  var Bat = Java.loadClass('net.minecraft.world.entity.ambient.Bat');
  function block(x, y, z) {
    return String(Reg.BLOCK.getKey(world.getBlockState(new BP(p.x+x, p.y+y, p.z+z)).getBlock()));
  }
  function occupied(id) {
    return id !== 'minecraft:air' && id !== 'minecraft:cave_air' && id !== 'minecraft:void_air';
  }
  var plaza = block(65, -1, 63);
  LDH1.notes['广场中心方块'] = plaza;
  LDH1.checks['广场中心非空气'] = occupied(plaza);
  var buildings = [
    {name: '委托所', x: 53, z: 6, w: 23, d: 23},
    {name: '中央广场商铺', x: 43, z: 39, w: 44, d: 50},
    {name: '典藏馆', x: 6, z: 34, w: 27, d: 27},
    {name: '东站', x: 97, z: 26, w: 27, d: 35},
    {name: '集市大楼', x: 97, z: 72, w: 25, d: 21},
    {name: '讨伐场', x: 19, z: 99, w: 92, d: 92}
  ];
  buildings.forEach(function (b) {
    var x = b.x + Math.floor(b.w/2), z = b.z + Math.floor(b.d/2), found = [];
    for (var y = 0; y <= 10; y++) {
      var id = block(x, y, z);
      if (occupied(id)) found.push({y: y, 方块: id});
    }
    // 讨伐场中心是露天内场（地板在 y0-1，玻璃顶在 y0+34），改核屋顶。
    if (b.name === '讨伐场') {
      var roof = block(x, 34, z);
      LDH1.checks['讨伐场中心y0加34为玻璃顶'] = roof === 'minecraft:light_gray_stained_glass';
      LDH1.notes[b.name + '中心'] = {x: x, z: z, 屋顶: roof};
      return;
    }
    LDH1.checks[b.name + '中心y0至y0加10有建筑'] = found.length > 0;
    LDH1.notes[b.name + '中心'] = {x: x, z: z, 命中: found};
  });
  var arena = block(65, -1, 145);
  LDH1.notes['讨伐门位中心方块'] = arena;
  LDH1.notes['斗兽场中心屋顶y0加34'] = block(65, 34, 145);
  LDH1.checks['斗兽场中央为平滑石'] = arena === 'minecraft:smooth_stone';
  var box = new Box(p.x, p.y-5, p.z, p.x+130, p.y+46, p.z+197);
  var villagers = Number(world.getEntitiesOfClass(Villager, box).size());
  var bats = Number(world.getEntitiesOfClass(Bat, box).size());
  LDH1.notes['城内实体'] = {村民: villagers, 蝙蝠: bats};
  LDH1.checks['城内村民为零'] = villagers === 0;
  LDH1.checks['城内蝙蝠为零'] = bats === 0;
  // 11-03 改为无外墙、外沿坡接野外、东南农田。
  var edge = [block(0, 2, 30), block(30, 2, 0), block(129, 2, 30), block(30, 2, 196)];
  LDH1.notes['原城墙位置y0加2'] = edge;
  LDH1.checks['无外城墙'] = edge.every(function (id) { return id !== 'minecraft:stone_bricks'; });
  var crop = block(114, 0, 100);
  LDH1.notes['农田作物'] = crop;
  LDH1.checks['东南农田有作物'] = crop === 'minecraft:wheat';
  // 防刷怪：按原版条件（脚下方块允许僵尸生成、所在格无碰撞无液体）找方块光为 0 的点。
  var LightLayer = Java.loadClass('net.minecraft.world.level.LightLayer');
  var HM = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
  var EntityType = Java.loadClass('net.minecraft.world.entity.EntityType');
  function dark(x, y, z) {
    var pos = new BP(x, y, z), below = pos.below();
    var cur = world.getBlockState(pos);
    if (!cur.getCollisionShape(world, pos).isEmpty() || !cur.getFluidState().isEmpty()) return false;
    if (!world.getBlockState(pos.above()).getCollisionShape(world, pos.above()).isEmpty()) return false;
    if (!world.getBlockState(below).isValidSpawn(world, below, EntityType.ZOMBIE)) return false;
    return Number(world.getBrightness(LightLayer.BLOCK, pos)) === 0;
  }
  var surface = [], inside = [];
  for (var sx = -12; sx <= 141; sx++) {
    for (var sz = -12; sz <= 208; sz++) {
      // 与 hub_city.py 同口径：离城矩形欧氏距离向上取整不超过 12 格才算主城范围。
      var ex = Math.max(0, -sx, sx-129), ez = Math.max(0, -sz, sz-196);
      if (Math.ceil(Math.sqrt(ex*ex + ez*ez)) > 12) continue;
      var top = Number(world.getHeight(HM.MOTION_BLOCKING_NO_LEAVES, p.x+sx, p.z+sz));
      if (dark(p.x+sx, top, p.z+sz)) surface.push([sx, top-p.y, sz]);
    }
  }
  buildings.forEach(function (b) {
    for (var bx = b.x; bx < b.x+b.w; bx++)
      for (var bz = b.z; bz < b.z+b.d; bz++)
        for (var by = -6; by <= 40; by++)
          if (dark(p.x+bx, p.y+by, p.z+bz)) inside.push([b.name, bx, by, bz]);
  });
  LDH1.notes['地表暗处可刷怪点'] = {数量: surface.length, 例: surface.slice(0, 8)};
  LDH1.notes['建筑内暗处可刷怪点'] = {数量: inside.length, 例: inside.slice(0, 8)};
  LDH1.checks['主城范围地表无暗处可刷怪点'] = surface.length === 0;
  LDH1.checks['建筑内无暗处可刷怪点'] = inside.length === 0;
  LDH1.notes['建城后TPS'] = h1Tps(server);
}

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server;
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    try {
      if (phase === 'run') {
        var world = server.overworld();
        var HM = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
        var y = 100;
        try {
          y = Number(world.getHeight(HM.MOTION_BLOCKING_NO_LEAVES, 1000, 1000));
          if (!isFinite(y) || y <= Number(world.getMinBuildHeight())) y = 100;
        } catch (heightError) {
          LDH1.notes['地表高度兜底'] = String(heightError);
        }
        LDH1.origin = {x: 1000, y: y, z: 1000};
        LDH1.notes['城原点'] = LDH1.origin;
        var Source = Java.loadClass('net.minecraft.commands.CommandSource');
        // 只收失败，避免数百条 fill 成功消息淹没摘要；真实失败单独落入结果。
        var sink = new Source({
          acceptsSuccess: function () { return false; },
          acceptsFailure: function () { return true; },
          shouldInformAdmins: function () { return false; },
          sendSystemMessage: function (component) {
            var key = '';
            try { key = String(component.getContents().getKey()); } catch (ignored) {}
            // 清空已有空气、同一方块重复覆盖会返回“没有改变”，属于幂等操作。
            // 树种不下（被建筑或别的树挡住）就跳过，单独计数，不算报错。
            if (key === 'commands.place.feature.failed') {
              LDH1.treeSkipped++;
              return;
            }
            if (key === 'commands.fill.failed' || key === 'commands.setblock.failed') {
              LDH1.harmless++;
              return;
            }
            var message = 'hub:' + LDH1.currentFunction + '：' + String(component.getString());
            LDH1.commandErrors.push(message);
            console.error('H1 ' + message);
          }
        });
        LDH1.source = server.createCommandSourceStack().withSource(sink);
        // 查询函数已加载，避免未安装数据包时把原世界方块当成生成成功。
        var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
        ['load', 'build', 'unload'].forEach(function (name) {
          LDH1.checks['函数hub:' + name + '已加载'] = !!server.getFunctions().get(RL.parse('hub:' + name)).isPresent();
        });
        if (Object.keys(LDH1.checks).some(function (k) { return !LDH1.checks[k]; }))
          throw Error('H1 数据包函数未加载');
        LDH1.active = true;
        h1Command(server, 'load');
        var loadTick = Number(server.getTickCount());
        server.scheduleInTicks(100, function () {
          if (!LDH1.active) return;
          try {
            LDH1.notes['加载后等待tick'] = Number(server.getTickCount()) - loadTick;
            LDH1.notes['建城前TPS'] = h1Tps(server);
            h1Command(server, 'build');
            var buildTick = Number(server.getTickCount());
            server.scheduleInTicks(100, function () {
              if (!LDH1.active) return;
              try {
                LDH1.notes['建城后等待tick'] = Number(server.getTickCount()) - buildTick;
                h1Inspect(server);
              } catch (err) { LDH1.error = String(err); }
              finally { h1Unload(server); LDH1.done = true; }
            });
          } catch (err) {
            LDH1.error = String(err);
            h1Unload(server);
            LDH1.done = true;
          }
        });
        JsonIO.write('kubejs/exported/scenario.json', {
          checks: LDH1.checks, notes: {状态: '已加载，等待服务端100tick后建城'}, error: ''});
        return 1;
      }
      if (phase !== 'check') throw Error('未知阶段：' + phase);
      LDH1.checks['两段100tick回调已完成'] = LDH1.done === true;
      if (!LDH1.done) LDH1.error = 'H1 异步阶段未在墙钟等待内完成，服务端运行情况需核实';
    } catch (err) {
      LDH1.error = String(err);
    }
    finally {
      if (phase !== 'run' || LDH1.error) h1Unload(server);
    }
    LDH1.checks['hub命令无执行报错'] = LDH1.commandErrors.length === 0;
    LDH1.notes['hub命令报错'] = LDH1.commandErrors;
    LDH1.notes['无须改变的填充设块次数'] = LDH1.harmless;
    LDH1.notes['种不下跳过的树'] = LDH1.treeSkipped;
    JsonIO.write('kubejs/exported/scenario.json', {checks: LDH1.checks, notes: LDH1.notes, error: LDH1.error});
    return 1;
  }))));
