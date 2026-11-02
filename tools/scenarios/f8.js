// PHASES: setup,wait:3,check
// F8：出生点 48 格内自然生成的敌对怪被拦下，指令召唤与 60 格外照常；重生给 10 秒抗性 V；enabled=false 时不拦。 白天会燃烧，存活检查用尸壳。
var F8 = {checks: {}, notes: {}, error: '', ids: {}};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var ET = Java.loadClass('net.minecraft.world.entity.EntityType');
    var MST = Java.loadClass('net.minecraft.world.entity.MobSpawnType');
    var BP = Java.loadClass('net.minecraft.core.BlockPos');
    var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
    var HM = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
    var write = function () { JsonIO.write('kubejs/exported/scenario.json', {checks: F8.checks, notes: F8.notes, error: F8.error}); };
    var level = server.overworld(), sp = level.getSharedSpawnPos();
    var at = function (dx, dz) {
      var x = sp.x + dx, z = sp.z + dz;
      level.getChunk(x >> 4, z >> 4);
      return new BP(x, level.getHeight(HM.MOTION_BLOCKING_NO_LEAVES, x, z), z);
    };
    var spawn = function (type, dx, dz, how) { var m = type.spawn(level, at(dx, dz), how); return m || null; };
    var alive = function (m) { return !!(m && m.isAlive() && !m.isRemoved()); };
    try {
      if (phase === 'setup') {
        F8.notes['出生点'] = sp.x + ',' + sp.y + ',' + sp.z;
        F8.ids.near = spawn(ET.ZOMBIE, 10, 6, MST.NATURAL);
        F8.ids.nearChunk = spawn(ET.SKELETON, -20, 15, MST.CHUNK_GENERATION);
        F8.ids.cmd = spawn(ET.HUSK, 8, -8, MST.COMMAND);
        F8.ids.egg = spawn(ET.SPIDER, -6, 4, MST.SPAWN_EGG);
        F8.ids.far = spawn(ET.HUSK, 60, 0, MST.NATURAL);
        F8.ids.cow = spawn(ET.COW, 5, 5, MST.NATURAL);
        LDSpawnSafety.cfg.enabled = false;
        try { F8.ids.off = spawn(ET.HUSK, 12, 0, MST.NATURAL); } finally { LDSpawnSafety.cfg.enabled = true; }

        var p = LDTest.online(server);
        p.removeAllEffects();
        p.setHealth(0); p.die(level.damageSources().generic());
        var q = LDTest.respawn(server, p);
        var viaEvent = q.getEffect(MobEffects.DAMAGE_RESISTANCE);
        F8.notes['事件路径抗性'] = viaEvent ? viaEvent.getAmplifier() + '/' + viaEvent.getDuration() : '无';
        // 夹具重生是否广播 PlayerEvents.respawned 不归本卡；事件挂钩只有一行，函数本身直接调一次核效果。
        if (!viaEvent) LDSpawnSafety.respawned(q);
        var eff = q.getEffect(MobEffects.DAMAGE_RESISTANCE);
        F8.checks['重生后有抗性'] = !!eff;
        F8.checks['抗性等级 V'] = !!eff && eff.getAmplifier() === 4;
        F8.checks['抗性 10 秒'] = !!eff && eff.getDuration() > 180 && eff.getDuration() <= 200;
        F8.notes['抗性'] = eff ? eff.getAmplifier() + '/' + eff.getDuration() : '无';
        F8.notes['清理'] = LDTest.cleanup(server).join(';');
      } else if (phase === 'check') {
        F8.checks['48格内自然刷僵尸被拦'] = !alive(F8.ids.near);
        F8.checks['48格内区块生成骷髅被拦'] = !alive(F8.ids.nearChunk);
        F8.checks['指令召唤的尸壳保留'] = alive(F8.ids.cmd);
        F8.checks['刷怪蛋蜘蛛保留'] = alive(F8.ids.egg);
        F8.checks['60格外自然尸壳保留'] = alive(F8.ids.far);
        F8.checks['出生点牛照常生成'] = alive(F8.ids.cow);
        F8.checks['关闭开关后不拦'] = alive(F8.ids.off);
        F8.notes['被拦（生成即返回空）'] = Object.keys(F8.ids).filter(k => !F8.ids[k]).join(',');
      }
    } catch (err) { F8.error = String(err) + (err && err.stack ? '\n' + err.stack : ''); }
    write();
    return 1;
  }))));
