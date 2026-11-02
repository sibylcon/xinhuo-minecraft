// PHASES: setup,wait:20,check,chamber,wait:10,shaft
// 隔离世界中驱动原生 ServerPlayer.doTick；业务函数仅在原有 PlayerEvents.tick 中触发。
var LDT4a = {active: false, events: 0, station: 0, chamber: 0, tickErrors: []};
PlayerEvents.tick(e => { if (LDT4a.player && String(e.player.uuid) === String(LDT4a.player.uuid)) LDT4a.events++; });
ServerEvents.tick(e => {
  if (!LDT4a.active) return;
  e.server.overworld().resetEmptyTime();
  try { LDT4a.player.doTick(); } catch (err) {
    LDT4a.tickErrors.push(String(err));
    LDT4a.active = false;
  }
});
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var server = ctx.source.server, level = server.overworld(), checks = {}, notes = {}, error = '';
    try {
      if (phase === 'setup') {
        var UUID = Java.loadClass('java.util.UUID'), GP = Java.loadClass('com.mojang.authlib.GameProfile');
        var FP = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
        var SP = Java.loadClass('net.minecraft.server.level.ServerPlayer');
        var CI = Java.loadClass('net.minecraft.server.level.ClientInformation');
        var fp = FP.get(level, new GP(UUID.randomUUID(), 'LDT4aConn'));
        var p = new SP(server, level, new GP(UUID.randomUUID(), 'LDT4aTick'), CI.createDefault());
        p.connection = fp.connection;
        var sp = level.getSharedSpawnPos(), x = sp.x + 4, y = sp.y + 2, z = sp.z + 4;
        level.getBlock(x, y - 1, z).set('minecraft:stone');
        level.getBlock(x, y, z).set('supplementaries:fire_pit', {lit: 'true'});
        LDStation.register(server, level, level.getBlock(x, y, z));
        p.setPos(x + 2.5, y + 1, z + 0.5);
        p.getInventory().clearContent();
        var zombie = level.createEntity('minecraft:zombie');
        zombie.setPos(sp.x + 0.5, sp.y + 1, sp.z + 0.5);
        level.addFreshEntity(zombie);
        var originalVisit = LDStation.visit, originalChamber = LDBlackPine.checkChamber;
        LDStation.visit = function (player) { LDT4a.station++; return originalVisit(player); };
        LDBlackPine.checkChamber = function (player) { LDT4a.chamber++; return originalChamber(player); };
        LDT4a.player = p; LDT4a.zombie = zombie; LDT4a.startTime = Number(level.getLevelData().getGameTime());
        LDT4a.stationKey = x + ',' + y + ',' + z;
        LDT4a.active = true;
        checks.setup = true;
      } else if (phase === 'chamber') {
        var TagKey = Java.loadClass('net.minecraft.tags.TagKey');
        var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
        var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
        var BlockPos = Java.loadClass('net.minecraft.core.BlockPos');
        var sp = level.getSharedSpawnPos();
        var near = level.findNearestMapStructure(TagKey.create(Registries.STRUCTURE, RL.parse('liandong:layer_1_boss')), new BlockPos(sp.x, 64, sp.z), 100, false);
        if (!near) throw '找不到黑松岭石屋';
        level.getChunk(near.x >> 4, near.z >> 4);
        var box = LDBlackPine.chamberBox(level, near.x, near.z, 'mowziesmobs:wrought_chamber');
        if (!box) throw '石屋结构引用不存在';
        var x = box.minX() + 2, z = box.minZ() + 3;
        var top = level.getHeight(Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types').WORLD_SURFACE, x, z);
        LDT4a.box = box; LDT4a.top = top; LDT4a.beforeChamber = LDT4a.chamber;
        LDT4a.player.setPos(near.x + 0.5, top + 1, near.z + 0.5);
        LDT4a.active = true;
        checks.chamber_found = true;
      } else if (phase === 'shaft') {
        LDT4a.active = false;
        var box = LDT4a.box, top = LDT4a.top, x = box.minX() + 2, z = box.minZ() + 3, ladders = 0;
        for (var y = box.minY() + 1; y < top; y++) if (String(level.getBlock(x, y, z).id) === 'minecraft:ladder') ladders++;
        checks.chamber_tick_at_structure = LDT4a.chamber > LDT4a.beforeChamber;
        checks.shaft_ladder_to_surface = top - 1 > box.maxY() && ladders === top - box.minY() - 1;
        checks.shaft_recorded = String(server.persistentData.getString('liandong_shafts')).indexOf(box.minX() + ',' + box.minY() + ',' + box.minZ()) >= 0;
        checks.shaft_tick_no_exception = LDT4a.tickErrors.length === 0;
        notes.shaft = {surface: top, roof: box.maxY(), ladders: ladders, events: LDT4a.events, errors: LDT4a.tickErrors};
      } else {
        LDT4a.active = false;
        var p = LDT4a.player, data = p.getPersistentData();
        var elapsed = Number(level.getLevelData().getGameTime()) - LDT4a.startTime;
        checks.native_player_events = LDT4a.events >= 120;
        checks.maximum_period_crossed = elapsed >= 120;
        checks.player_tick_no_exception = LDT4a.tickErrors.length === 0;
        checks.intro_delivered = data.getBoolean('liandong_station_intro') && String(p.getInventory().getItem(0).id) === 'supplementaries:fire_pit' && String(p.getInventory().getItem(1).id) === 'minecraft:paper';
        checks.night_protection_recorded = Number(data.getLong('liandong_night_protect_until')) > Number(level.getDayTime());
        checks.night_period_executed = LDNightLast >= LDT4a.startTime;
        checks.night_monster_removed = LDT4a.zombie.isRemoved();
        checks.station_period_executed = LDT4a.station > 0;
        checks.station_visit_recorded = String(data.getString('liandong_rest_at')) === LDT4a.stationKey;
        checks.chamber_period_executed = LDT4a.chamber > 0;
        notes.counts = {events: LDT4a.events, elapsed: elapsed, station: LDT4a.station, chamber: LDT4a.chamber, errors: LDT4a.tickErrors};
      }
    } catch (err) { error = String(err); LDT4a.active = false; }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
