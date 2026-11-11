// PHASES: run
// 公用夹具 _lib.js 自测：两种玩家都能建、在线玩家能原生死亡重生。改 _lib.js 后跑一次。
// 10-29 两轮：execute as 开 enderchest/trashcan/crafting/lcbank/lcterminal 界面均未生效（lib-1029-1003），按 AGENTS 夹具降级停手，不再测。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
    checks['场景执行完成'] = false;
    try {
      var p = LDTest.player(server, 'LDLibPlayer');
      checks['player 是原生玩家不是假玩家'] = !(p instanceof FakePlayer);
      LDSkills.apply(p);
      checks['player 可应用技能属性'] = true;

      var o = LDTest.online(server);
      checks['online 在玩家列表'] = server.getPlayerList().getPlayers().contains(o);
      o.setHealth(0);
      o.die(world.damageSources().genericKill());
      checks['online 原生死亡'] = o.isDeadOrDying();
      var q = LDTest.respawn(server, o);
      checks['online 原生重生'] = q !== o && !q.isDeadOrDying();

      // onlineAs：指定 profile 的真实登录，供 F39 这类「放好物品再重登」的场景用。
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var UUID = Java.loadClass('java.util.UUID');
      var prof = new GP(UUID.randomUUID(), 'test-mock-player');
      var a = LDTest.onlineAs(server, prof, {stayInWorld: true});
      checks['onlineAs 在玩家列表'] = server.getPlayerList().getPlayers().contains(a);
      checks['onlineAs 用指定 profile'] = String(a.getGameProfile().getId()) === String(prof.getId());
      server.getPlayerList().remove(a);
      var b = LDTest.onlineAs(server, prof, {stayInWorld: true});
      checks['onlineAs 同 profile 能重登'] = b !== a && String(b.uuid) === String(prof.getId())
        && server.getPlayerList().getPlayers().contains(b);
    } catch (err) { error = String(err); }
    finally {
      var left = LDTest.cleanup(server);
      if (left.length) notes['清理'] = left;
    }
    checks['场景执行完成'] = true;
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
