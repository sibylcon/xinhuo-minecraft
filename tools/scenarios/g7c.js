// PHASES: run
// G7c：由调度器调用原生场景。仅做地图战利品表解析、进度加载及结构条件 ID 解析。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '';
    try {
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var RK = Java.loadClass('net.minecraft.resources.ResourceKey');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var TagKey = Java.loadClass('net.minecraft.tags.TagKey');
      var LootTable = Java.loadClass('net.minecraft.world.level.storage.loot.LootTable');
      var registry = server.registryAccess().registryOrThrow(Registries.STRUCTURE);
      for (var tier = 0; tier < 5; tier++) {
        var id = 'liandong:journey/explore_tier_' + tier;
        checks['档' + tier + '进度已加载'] = server.getAdvancements().get(RL.parse(id)) != null;
        var tag = TagKey.create(Registries.STRUCTURE, RL.parse('liandong:tier_' + tier));
        checks['档' + tier + '结构条件标签已解析'] = registry.getTag(tag).isPresent();
      }
      for (var tier = 2; tier < 5; tier++) {
        var key = RK.create(Registries.LOOT_TABLE, RL.parse('liandong:tier/map_tier_' + tier));
        var table = server.reloadableRegistries().getLootTable(key);
        checks['档' + tier + '地图表已加载'] = table !== LootTable.EMPTY;
      }
      notes['地图定位'] = '地图表由原生探索地图函数按档位标签定位；地图实体生成与实际结构可定位性未验证。';
      notes['范围'] = '场景未生成随机结构地图；仅核对表和进度加载、结构标签解析。';
    } catch (err) { error = String(err); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
