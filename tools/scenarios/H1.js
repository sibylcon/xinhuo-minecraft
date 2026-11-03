// PHASES: run,wait:120,check
// 真正的两段等待由服务端各数 100 tick；墙钟等待仅给异步阶段留出运行时间。
// 只操作 scenario.py 的临时世界；不用假玩家、java.io.File 或文本序列化比较。
var LDH1 = {checks: {}, notes: {}, error: '', done: false, active: false, origin: null, source: null,
  commandErrors: [], harmless: 0, treeSkipped: 0, currentFunction: ''};

// JsonIO.read 返回 Java Map/List；逐层转成 JS 对象，数字统一成 JS number。
function h1Js(v) {
  if (v === null || v === undefined) return v;
  if (typeof v.keySet === 'function') {
    var o = {}, it = v.keySet().iterator();
    while (it.hasNext()) { var k = it.next(); o[String(k)] = h1Js(v.get(k)); }
    return o;
  }
  if (typeof v.size === 'function' && typeof v.get === 'function') {
    var a = [];
    for (var i = 0; i < v.size(); i++) a.push(h1Js(v.get(i)));
    return a;
  }
  if (typeof v === 'string' || typeof v.length === 'function') return String(v);
  var n = Number(v);
  return isNaN(n) ? String(v) : n;
}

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
  var world = server.overworld(), L = LDH1.layout;
  var BP = Java.loadClass('net.minecraft.core.BlockPos');
  var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var Box = Java.loadClass('net.minecraft.world.phys.AABB');
  var Villager = Java.loadClass('net.minecraft.world.entity.npc.Villager');
  var Bat = Java.loadClass('net.minecraft.world.entity.ambient.Bat');
  var HM = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
  function block(x, y, z) {
    return String(Reg.BLOCK.getKey(world.getBlockState(new BP(x, y, z)).getBlock()));
  }
  function occupied(id) {
    return id !== 'minecraft:air' && id !== 'minecraft:cave_air' && id !== 'minecraft:void_air';
  }
  var c = L['广场中心'];
  var plaza = block(c[0], c[1], c[2]);
  LDH1.notes['广场中心方块'] = plaza;
  LDH1.checks['广场中心非空气'] = occupied(plaza);
  // 11-03 贴地布局：每栋楼按实测地形落在各自高度，核中心有建筑、站立层贴着当地地形。
  L['建筑'].forEach(function (b) {
    var x = b.x + Math.floor(b['宽']/2), z = b.z + Math.floor(b['深']/2), y0 = b['站立y'], found = [];
    for (var y = y0; y <= y0 + 10; y++) {
      var id = block(x, y, z);
      if (occupied(id)) found.push({y: y, 方块: id});
    }
    LDH1.notes[b['名'] + '中心'] = {x: x, z: z, 站立y: y0, 原地形中位: b['原地形中位'], 命中: found.slice(0, 3)};
    LDH1.checks[b['名'] + '站立层离原地形中位不超过4格'] = Math.abs(y0 - 1 - b['原地形中位']) <= 4;
    if (b['名'] === '讨伐场') {
      var roof = block(x, y0 + 34, z);
      LDH1.checks['讨伐场中心y0加34为玻璃顶'] = roof === 'minecraft:light_gray_stained_glass';
      return;
    }
    LDH1.checks[b['名'] + '中心y0至y0加10有建筑'] = found.length > 0;
  });
  var a = L['斗兽场中心'];
  LDH1.checks['斗兽场中央为平滑石'] = block(a[0], a[1], a[2]) === 'minecraft:smooth_stone';
  var f = L['农田作物'];
  LDH1.notes['农田作物'] = block(f[0], f[1], f[2]);
  LDH1.checks['农田有作物'] = LDH1.notes['农田作物'] === 'minecraft:wheat';
  // 路：抽样点地表应为土路或木桥。
  var bad = [], total = 0;
  Object.keys(L['路']).forEach(function (k) {
    L['路'][k].forEach(function (p) {
      total++;
      var top = Number(world.getHeight(HM.MOTION_BLOCKING_NO_LEAVES, p[0], p[1])) - 1;
      var id = block(p[0], top, p[1]);
      if (id !== 'minecraft:dirt_path' && id !== 'minecraft:spruce_planks') bad.push([k, p[0], top, p[1], id]);
    });
  });
  LDH1.notes['路抽样'] = {总数: total, 不是路面: bad.slice(0, 8)};
  LDH1.checks['路抽样全是土路或木桥'] = bad.length === 0;
  var bb = L['范围外框'];
  var box = new Box(bb[0], -64, bb[1], bb[2]+1, 320, bb[3]+1);
  var villagers = Number(world.getEntitiesOfClass(Villager, box).size());
  var bats = Number(world.getEntitiesOfClass(Bat, box).size());
  LDH1.notes['城内实体'] = {村民: villagers, 蝙蝠: bats};
  LDH1.checks['城内村民为零'] = villagers === 0;
  LDH1.checks['城内蝙蝠为零'] = bats === 0;
  // 防刷怪：按原版条件（脚下方块允许僵尸生成、所在格无碰撞无液体）找方块光为 0 的点。
  var LightLayer = Java.loadClass('net.minecraft.world.level.LightLayer');
  var EntityType = Java.loadClass('net.minecraft.world.entity.EntityType');
  function dark(x, y, z) {
    var pos = new BP(x, y, z), below = pos.below();
    var cur = world.getBlockState(pos);
    if (!cur.getCollisionShape(world, pos).isEmpty() || !cur.getFluidState().isEmpty()) return false;
    if (!world.getBlockState(pos.above()).getCollisionShape(world, pos.above()).isEmpty()) return false;
    if (!world.getBlockState(below).isValidSpawn(world, below, EntityType.ZOMBIE)) return false;
    return Number(world.getBrightness(LightLayer.BLOCK, pos)) === 0;
  }
  var surface = [], inside = [], cols = 0;
  L['主城范围'].forEach(function (r) {
    for (var x = r[1]; x <= r[2]; x++) {
      cols++;
      var top = Number(world.getHeight(HM.MOTION_BLOCKING_NO_LEAVES, x, r[0]));
      if (dark(x, top, r[0])) surface.push([x, top, r[0]]);
    }
  });
  L['建筑'].forEach(function (b) {
    for (var bx = b.x; bx < b.x + b['宽']; bx++)
      for (var bz = b.z; bz < b.z + b['深']; bz++)
        for (var by = b['站立y'] - 6; by <= b['站立y'] + 40; by++)
          if (dark(bx, by, bz)) inside.push([b['名'], bx, by, bz]);
  });
  LDH1.notes['主城范围列数'] = cols;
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
        // 数据包坐标是绝对的（按实测地形生成）；布局由生成器写在数据包根目录。
        LDH1.layout = h1Js(JsonIO.read('scenario-tmp/datapacks/datapack/hub_layout.json'));
        if (!LDH1.layout) throw Error('读不到 hub_layout.json');
        LDH1.origin = {x: 0, y: 0, z: 0};
        LDH1.notes['广场中心'] = LDH1.layout['广场中心'];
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
        var parts = [];
        for (var i = 1; i <= Number(LDH1.layout['分段']); i++) parts.push('build_' + i);
        ['load', 'unload'].concat(parts).forEach(function (name) {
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
            parts.forEach(function (name) { h1Command(server, name); });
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
