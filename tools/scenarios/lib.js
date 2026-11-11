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

      // relogin：同一玩家下线保存后走原版 placeNewPlayer 重新入服，供 F39 这类「放好物品再重登」的场景用。
      var a = LDTest.online(server, {stayInWorld: true});
      var a2 = LDTest.relogin(server, a);
      checks['relogin 重新入服'] = server.getPlayerList().getPlayers().contains(a2);
      checks['relogin 仍在原世界'] = a2.level === world;
    } catch (err) { error = String(err); }
    finally {
      var left = LDTest.cleanup(server);
      if (left.length) notes['清理'] = left;
    }
    checks['场景执行完成'] = true;
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
