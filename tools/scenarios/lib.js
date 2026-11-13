// PHASES: run,wait:2,tickcheck
// 公用夹具 _lib.js 自测：两种玩家都能建、在线玩家能原生死亡重生。改 _lib.js 后跑一次。
// 10-29 两轮：execute as 开 enderchest/trashcan/crafting/lcbank/lcterminal 界面均未生效（lib-1029-1003），按 AGENTS 夹具降级停手，不再测。
var LDLibState = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var Objects = Java.loadClass('java.util.Objects');
    function identical(first, second) {
      var references = new (Java.loadClass('java.util.IdentityHashMap'))();
      references.put(first, true);
      return references.containsKey(second);
    }
    var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
    var connections = server.getConnection().getConnections(), optedConnection = null;
    checks['场景执行完成'] = false;
    try {
      if (phase === 'tickcheck') {
        var current = LDLibState.current, previous = LDLibState.previous;
        checks['重生监听器指向新实体'] = identical(current.connection.player, current);
        checks['重生新实体由服务器连接继续tick'] = Number(current.tickCount) > LDLibState.currentTick;
        checks['重生旧实体不再被连接推进'] = Number(previous.tickCount) === LDLibState.previousTick;
        notes['重生tick'] = {oldBefore: LDLibState.previousTick, oldNow: Number(previous.tickCount),
          newBefore: LDLibState.currentTick, newNow: Number(current.tickCount)};
      } else {
      var p = LDTest.player(server, 'LDLibPlayer');
      checks['player 是原生玩家不是假玩家'] = !(p instanceof FakePlayer);
      LDSkills.apply(p);
      checks['player 可应用技能属性'] = true;

      var o = LDTest.online(server);
      checks['online 在玩家列表'] = server.getPlayerList().getPlayers().contains(o);
      checks['默认online不注册连接tick'] = !connections.contains(o.connection.getConnection());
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

      var b = LDTest.online(server, {stayInWorld: true, tickConnection: true});
      optedConnection = b.connection.getConnection();
      var Collections = Java.loadClass('java.util.Collections');
      checks['显式连接已打开并恰好注册一次'] = optedConnection.isConnected() &&
        connections.contains(optedConnection) && Collections.frequency(connections, optedConnection) === 1;
      var b2 = LDTest.relogin(server, b);
      checks['显式连接重登复用且恰好注册一次'] = Objects.equals(optedConnection, b2.connection.getConnection()) &&
        connections.contains(optedConnection) && Collections.frequency(connections, optedConnection) === 1;
      b2.setHealth(0);
      b2.die(world.damageSources().genericKill());
      var b3 = LDTest.respawn(server, b2);
      checks['显式连接重生仍指向新玩家且只注册一次'] = identical(b3.connection.player, b3) &&
        connections.contains(optedConnection) && Collections.frequency(connections, optedConnection) === 1;
      LDLibState = {current: b3, previous: b2, currentTick: Number(b3.tickCount), previousTick: Number(b2.tickCount), connection: optedConnection};
      }
    } catch (err) { error = String(err); }
    finally {
      if (phase === 'tickcheck' || error || Object.keys(checks).some(k => checks[k] !== true && k !== '场景执行完成')) {
      if (!optedConnection) optedConnection = LDLibState.connection;
      var left = LDTest.cleanup(server);
      if (left.length) notes['清理'] = left;
      if (optedConnection) checks['清理移除本夹具注册'] = !connections.contains(optedConnection);
      }
    }
    checks['场景执行完成'] = true;
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
