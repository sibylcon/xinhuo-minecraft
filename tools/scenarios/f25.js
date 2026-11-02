// PHASES: after_2_1,wait:1,after_2_2,wait:1,after_2_3,wait:1,after_3_1,wait:1,after_3_2,wait:1,after_3_3,wait:1,after_4_1,wait:1,after_4_2,wait:1,after_4_3,summary
// F25：每个命令只抽一次，间隔至少一秒；未运行，交调度器主机验证。
// 旧参数100/true已由上一轮主机实测，不重复触发旧配置的长时间定位。
// 11-02 Claude第三次改定：档2标签移除ruin_town，半径16；9个不同位置各抽一次，每次上限2000毫秒。
var F25 = {after: {}, radius: null};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var checks = {}, notes = {}, error = '';
    try {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, level = server.overworld();
      if (phase === 'summary') {
        notes['旧参数证据'] = '/Users/tirn/Documents/minecraft/tools/reports/ai/F25/1-场景.json；本轮不重复旧参数定位。';
        notes['新参数抽样'] = F25.after;
        notes['计时范围'] = '仅计原生战利品表 getRandomItems；包含结构定位与地图生成，不含解码和结果检查。';
        notes['对照限制'] = '按改定在出生点偏移的9个不同位置各抽一次，不主动加载原点区块、不预热；仍共用同一临时世界和进程，不能据此保证搜索覆盖区完全无缓存或所有位置最坏耗时。';
        var limit = 2000, origins = [];
        checks['三张表统一使用半径16'] = F25.radius === 16;
        notes['验收参数'] = {search_radius: F25.radius, skip_existing_chunks: false, 单次上限毫秒: limit};
        var passed = true;
        [2, 3, 4].forEach(function(tier) {
          var after = F25.after[tier] || [];
          var maximum = after.reduce(function(value, sample) { return Math.max(value, Number(sample['耗时毫秒'])); }, 0);
          var filled = after.filter(function(sample) { return sample['已填充地图']; }).length;
          var located = after.filter(function(sample) { return sample['有存档和红X']; }).length;
          after.forEach(function(sample) { origins.push(sample['原点']); });
          checks['档' + tier + '当前配置抽3次'] = after.length === 3;
          checks['档' + tier + '单次最大耗时不超过' + limit + '毫秒'] = after.length === 3 && maximum <= limit;
          checks['档' + tier + '3次全部产出已填充地图'] = filled === 3;
          checks['档' + tier + '3次地图都有存档和红X'] = located === 3;
          notes['档' + tier + '新参数汇总'] = {最大耗时毫秒: maximum, 已填充次数: filled, 定位有效次数: located};
        });
        checks['9次抽样原点互不相同'] = origins.length === 9 && origins.every(function(origin, index) {
          return origin != null && origins.slice(0, index).every(function(previous) {
            return previous != null && (Number(origin.x) !== Number(previous.x) || Number(origin.z) !== Number(previous.z));
          });
        });
        Object.keys(checks).forEach(function(name) { if (!checks[name]) passed = false; });
        notes['处置'] = passed ? '当前源参数通过本场景；仍需g7b、g7c回归。' :
          '需总监：保留9个位置的耗时和定位证据；本轮未通过第三次改定，不自行换标签或调整半径，不宣称验证成功。';
      } else {
        var match = /^after_([234])_([123])$/.exec(phase);
        if (!match) throw Error('未知阶段：' + phase);
        var tier = Number(match[1]), round = Number(match[2]);
        var samples = F25.after[tier] || (F25.after[tier] = []);
        if (samples.length !== round - 1) throw Error('抽样顺序错误：' + phase);
        var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
        var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
        var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
        var LootTable = Java.loadClass('net.minecraft.world.level.storage.loot.LootTable');
        var Params = Java.loadClass('net.minecraft.world.level.storage.loot.LootParams$Builder');
        var LCP = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParams');
        var LCS = Java.loadClass('net.minecraft.world.level.storage.loot.parameters.LootContextParamSets');
        var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
        var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
        var id = 'liandong:tier/map_tier_' + tier;
        var source = JSON.parse(String(JsonIO.readString('kubejs/data/liandong/loot_table/tier/map_tier_' + tier + '.json')));
        var fn = source.pools[0].entries[0].functions[0];
        var radius = Number(fn.search_radius);
        if (String(fn.function) !== 'minecraft:exploration_map' || String(fn.destination) !== 'liandong:map_tier_' + tier ||
            radius !== 16 || fn.skip_existing_chunks !== false) throw Error('地图表参数不符：' + id);
        if (F25.radius != null && F25.radius !== radius) throw Error('三张表搜索半径不一致：' + id);
        F25.radius = radius;
        var table = server.reloadableRegistries().getLootTable(RK.create(Registries.LOOT_TABLE, RL.parse(id)));
        if (table === LootTable.EMPTY) throw Error('地图表未加载：' + id);
        var spawn = level.getSharedSpawnPos();
        var distance = 4000 * tier;
        var offsetX = round === 1 ? distance : (round === 3 ? -distance : 0);
        var offsetZ = round === 2 ? distance : (round === 3 ? -distance : 0);
        var origin = {x: Number(spawn.x) + offsetX + 0.5, y: Number(spawn.y), z: Number(spawn.z) + offsetZ + 0.5};
        var params = new Params(level).withParameter(LCP.ORIGIN, new Vec(origin.x, origin.y, origin.z)).create(LCS.CHEST);
        var started = Date.now();
        var items = table.getRandomItems(params);
        var elapsed = Date.now() - started;
        var output = [], filled = false, located = false, mapStacks = 0, iterator = items.iterator();
        while (iterator.hasNext()) {
          var stack = iterator.next(), itemId = String(stack.id), count = Number(stack.getCount());
          var mapId = stack.get(Components.MAP_ID), marks = stack.get(Components.MAP_DECORATIONS);
          var targets = [], redX = false;
          if (marks != null) {
            var decorations = marks.decorations().values().iterator();
            while (decorations.hasNext()) {
              var mark = decorations.next(), type = String(mark.type().unwrapKey().get().location());
              targets.push({类型: type, x: Number(mark.x()), z: Number(mark.z())});
              if (type === 'minecraft:red_x') redX = true;
            }
          }
          var saved = mapId != null && level.getMapData(mapId) != null;
          output.push({物品: itemId, 数量: count, 地图ID: mapId == null ? null : String(mapId), 有存档: saved, 目标: targets});
          if (itemId === 'minecraft:filled_map' || itemId === 'minecraft:map') mapStacks++;
          if (itemId === 'minecraft:filled_map' && count === 1) {
            filled = true;
            located = saved && redX;
          }
        }
        // 全局战利品修改器可额外附赠物品；只核地图自身，不要求总产物恰好一件。
        filled = filled && mapStacks === 1;
        located = located && filled;
        var sample = {原点: origin, 出生点偏移: {x: offsetX, z: offsetZ}, 耗时毫秒: elapsed, 已填充地图: filled, 有存档和红X: located, 产物: output};
        samples.push(sample);
        checks['本阶段完成一次原生地图表抽样'] = true;
        notes['表'] = id;
        notes['参数'] = {destination: String(fn.destination), search_radius: radius, skip_existing_chunks: false};
        notes['本次抽样'] = sample;
      }
    } catch (err) { error = String(err); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
