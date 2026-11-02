// PHASES: run
// S1 技能经验即时反馈：假玩家真实砍原木/挖石头，核对动作栏文字与升级提示；只用于临时世界。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '';
    try {
      var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var BP = Java.loadClass('net.minecraft.core.BlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var FP = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var UUID = Java.loadClass('java.util.UUID');
      var level = server.overworld();
      // Pufferfish 不给 FakePlayer 记经验：照 K1 用真 ServerPlayer，借 FakePlayer 的空连接。
      var SP = Java.loadClass('net.minecraft.server.level.ServerPlayer');
      var CI = Java.loadClass('net.minecraft.server.level.ClientInformation');
      var conn = FP.get(level, new GP(UUID.randomUUID(), 'LDS1Connection'));
      var p = new SP(server, level, new GP(UUID.randomUUID(), 'LDScenarioS1'), CI.createDefault());
      p.connection = conn.connection;
      var sp = level.getSharedSpawnPos(), x = sp.x + 200, y = 200, z = sp.z + 200;
      level.setChunkForced(x >> 4, z >> 4, true);
      for (var i = -1; i <= 3; i++) level.getBlock(x + i, y - 1, z).set('minecraft:stone');
      var eng = API.getCategory(RL.parse('liandong:engineering')).get(), engXp = eng.getExperience().get();
      var min = API.getCategory(RL.parse('liandong:mining')).get(), minXp = min.getExperience().get();
      eng.unlock(p); min.unlock(p);
      LDSkillFeedback.check(p);
      checks['首次扫描不提示'] = LDSkillFeedback.lastLine(p) === '';
      var chop = function(dx, block, tool) {
        var pos = new BP(x + dx, y, z);
        p.setPos(pos.x + 0.5, pos.y + 1, pos.z + 2.5);
        level.getBlock(pos.x, pos.y, pos.z).set(block);
        p.setItemInHand(Hand.MAIN_HAND, Item.of(tool));
        var ok = p.gameMode.destroyBlock(pos);
        LDSkillFeedback.check(p);
        return ok;
      };
      var b0 = engXp.getTotal(p);
      checks['砍原木成功'] = chop(0, 'minecraft:oak_log', 'minecraft:iron_axe');
      var line = LDSkillFeedback.lastLine(p);
      notes['砍原木'] = {before: b0, after: engXp.getTotal(p), line: line};
      checks['原木给2经验'] = engXp.getTotal(p) - b0 === 2;
      checks['动作栏显示+2工程'] = line.indexOf('+2 工程') === 0 && line.indexOf('0级') > 0 && line.indexOf('2/' + engXp.getRequired(p, 0)) > 0;
      checks['不再提示加点'] = line.indexOf('加点') < 0;
      engXp.setTotal(p, engXp.getRequiredTotal(p, 0) - 1);
      LDSkillFeedback.check(p);
      chop(1, 'minecraft:oak_log', 'minecraft:iron_axe');
      line = LDSkillFeedback.lastLine(p);
      notes['升级'] = {level: engXp.getLevel(p), line: line};
      checks['升级提示'] = engXp.getLevel(p) === 1 && line.indexOf('工程 升到 1 级') === 0;
      var m0 = minXp.getTotal(p);
      chop(2, 'minecraft:stone', 'minecraft:iron_pickaxe');
      line = LDSkillFeedback.lastLine(p);
      notes['挖石头'] = {gain: minXp.getTotal(p) - m0, line: line};
      checks['挖石头显示+1采矿'] = minXp.getTotal(p) - m0 === 1 && line.indexOf('+1 采矿') === 0;
      LDSkillFeedback.check(p);
      checks['无新经验不重复提示'] = LDSkillFeedback.lastLine(p) === line;
      LDSkillFeedback.forget(p);
    } catch (err) {
      error = String(err);
      console.error('[场景S1] ' + err);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
