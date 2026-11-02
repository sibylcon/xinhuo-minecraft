// PHASES: setup,wait:2,run
// 诊断：Pufferfish 经验是否自动换算等级（线上四名玩家经验上千但等级 0）。
// 只用 LDTest.player 空连接，走真实挖方块路径；不是玩法验收，结论入工具报告。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var BP = Java.loadClass('net.minecraft.core.BlockPos');
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
    checks['场景执行完成'] = false;
    var cat = id => API.getCategory(RL.parse('liandong:' + id)).get();
    var xp = id => cat(id).getExperience().get();
    var snap = function(p, tag) {
      var x = xp('mining'), c = cat('mining');
      notes[tag] = {level: x.getLevel(p), cur: x.getCurrent(p), total: x.getTotal(p),
        need: x.getRequired(p, x.getLevel(p)), points: c.getPoints(p, RL.parse('puffish_skills:experience'))};
    };
    try {
      var sp = world.getSharedSpawnPos(), x = sp.x - 320, y = 200, z = sp.z - 320;
      for (var cx = (x - 16) >> 4; cx <= (x + 16) >> 4; cx++)
        for (var cz = (z - 16) >> 4; cz <= (z + 16) >> 4; cz++) world.setChunkForced(cx, cz, true);
      if (phase === 'setup') {
        checks['setup'] = true; checks['场景执行完成'] = true;
        return JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      }
      var p = LDTest.player(server, 'LDProbe');
      LDSkills.CATS.forEach(id => cat(id).unlock(p));
      LDSkills.migrate(p); LDSkills.apply(p); LDSkillFeedback.check(p);
      snap(p, '新玩家0经验');
      xp('mining').addTotal(p, 2000);
      snap(p, 'addTotal2000后');
      var exported = new (Java.loadClass('net.minecraft.nbt.CompoundTag'))();
      API.exportPlayerData(p, exported);
      notes['导出NBT'] = String(exported);
      LDSkillFeedback.check(p);
      snap(p, 'check后');
      world.getBlock(x, y, z).set('minecraft:stone');
      p.setPos(x + 0.5, y + 1, z + 2.5);
      p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_pickaxe'));
      p.gameMode.destroyBlock(new BP(x, y, z));
      snap(p, '挖1石后');
      checks['addTotal后等级自动涨'] = notes['addTotal2000后'].level > 0;
      checks['挖石后等级自动涨'] = notes['挖1石后'].level > 0;
      checks['点源有累计'] = notes['挖1石后'].points > 0;
      checks['场景执行完成'] = true;
    } catch (err) {
      notes['异常'] = String(err); notes['栈'] = String(err.stack || '');
      checks['场景执行完成'] = false;
    } finally {
      try { LDTest.cleanup(server); } catch (err2) { notes['清理异常'] = String(err2); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    }
  }))));
