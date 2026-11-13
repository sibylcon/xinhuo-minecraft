// 场景公用夹具：scenario.py 每次自动复制成 server_scripts/98_scenario_lib.js，场景里直接用 LDTest。
// 代码原样取自 k4 会话 D（k4-1029-0954 29/29），自测 tools/scenarios/lib.js（lib-1029-1004 6/6）。新坑先改这里，不在各场景各写一套。
//   LDTest.player(server, name[, profile, level])  原生 ServerPlayer＋借 FakePlayer 空连接：技能经验、真实挖掘、属性、NBT 存读。
//                                 不收聊天、不能发网络包、不能死亡重生、不能跨维度传送（要在别的维度就传 level）。
//   LDTest.online(server)         原版 GameTest 工厂的完整内存连接玩家（名字固定 test-mock-player，已在玩家列表）：
//                                 原生死亡/重生。execute as 它开模组界面不生效（lib-1029-1003），界面类按钮只核命令解析。
//                                 isCreative() 恒为 true，setGameMode 改不了；被测逻辑有创造放行时要先关放行（G1 验收）。
//   LDTest.online(server, {stayInWorld: true})  同上，但不走首登进主城（50_hub 在登录 1 tick 后把新玩家送进 liandong:hub，
//                                 要在主世界开门、打怪的场景必须用这个，否则人被拉走、门判附近无人停第 0 波，F32 复查）。
//   LDTest.online(server, {tickConnection: true})  将未注册的内存连接加入原生连接列表，由服务器推进连接及玩家完整 tick；
//                                 默认不注册。relogin 复用同一连接，cleanup 仅移除本夹具新增的注册，长时保活未测。
//   LDTest.cleanup(server)        finally 里调用：移出玩家列表、释放通道、注销监听。
var LDTest = (() => {
  var FP = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
  var GP = Java.loadClass('com.mojang.authlib.GameProfile');
  var UUID = Java.loadClass('java.util.UUID');
  var SP = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var CI = Java.loadClass('net.minecraft.server.level.ClientInformation');
  var onlines = [], channels = [], tickConnections = [];

  // level 可选：直接生在该维度（不入维度、不 tick）。无连接玩家跨维度 teleportTo 会让模组发包空指针（h2-1103-2319）。
  function player(server, name, profile, level) {
    var world = level || server.overworld();
    var conn = FP.get(world, new GP(UUID.randomUUID(), 'LDTestConnection'));
    var p = new SP(server, world, profile || new GP(UUID.randomUUID(), name), CI.createDefault());
    p.connection = conn.connection;
    return p;
  }

  function online(server, opts) {
    var world = server.overworld();
    var TF = Java.loadClass('net.minecraft.gametest.framework.TestFunction');
    var GI = Java.loadClass('net.minecraft.gametest.framework.GameTestInfo');
    var GH = Java.loadClass('net.minecraft.gametest.framework.GameTestHelper');
    var Rotation = Java.loadClass('net.minecraft.world.level.block.Rotation');
    var Retry = Java.loadClass('net.minecraft.gametest.framework.RetryOptions');
    var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
    var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
    var SyncEvent = Java.loadClass('net.neoforged.neoforge.event.OnDatapackSyncEvent');
    var Consumer = Java.loadClass('java.util.function.Consumer');
    var Network = Java.loadClass('net.neoforged.neoforge.network.registration.NetworkRegistry');
    var fn = new TF('ld', 'ld_online', 'empty', 100, 0, true, h => {});
    // 原版工厂不协商模组网络；只在建玩家这一刻声明 NeoForge 原生模拟能力，建完立即注销。
    var sync = new Consumer({accept: function(ev) {
      var t = ev.getPlayer();
      if (t && String(t.getGameProfile().getName()) === 'test-mock-player')
        Network.configureMockConnection(t.connection.getConnection());
    }});
    bus.addListener(Priority.HIGHEST, SyncEvent, sync);
    // stayInWorld：在 KubeJS loggedIn（50_hub.onLogin）之前打上主城已到过标记，键名与 50_hub.js 的 MARK 一致。
    var stay = null;
    if (opts && opts.stayInWorld) {
      stay = new Consumer({accept: function(ev) {
        var t = ev.getEntity();
        if (t && String(t.getGameProfile().getName()) === 'test-mock-player') t.persistentData.putBoolean('ld_hub_seen', true);
      }});
      bus.addListener(Priority.HIGHEST, Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerLoggedInEvent'), stay);
    }
    var p;
    try { p = new GH(new GI(fn, Rotation.NONE, world, Retry.noRetries())).makeMockServerPlayerInLevel(); }
    finally { bus.unregister(sync); if (stay) bus.unregister(stay); }
    onlines.push(p);
    var connection = p.connection.getConnection();
    channels.push(connection.channel());
    if (opts && opts.tickConnection) {
      var connections = server.getConnection().getConnections();
      if (!connection.isConnected()) throw Error('模拟连接未打开，不能注册原生tick');
      if (!connections.contains(connection)) {
        connections.add(connection);
        tickConnections.push({connections: connections, connection: connection});
      }
    }
    return p;
  }

  // 同一玩家重新登录（F39 用）：下线保存后建同 profile 的新 ServerPlayer，走原版 placeNewPlayer 入服。
  // 会重新读 playerdata、触发 PlayerLoggedInEvent；KubeJS 类过滤禁 io.netty，不另建 EmbeddedChannel，复用原连接。
  function relogin(server, p) {
    var world = p.serverLevel(), profile = p.getGameProfile(), conn = p.connection.getConnection();
    server.getPlayerList().remove(p);
    var q = new SP(server, world, profile, CI.createDefault());
    var Common = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
    server.getPlayerList().placeNewPlayer(conn, q, Common.createInitial(profile, false));
    onlines.push(q);
    return q;
  }

  // 死亡后原生重生，返回新玩家对象（旧对象作废）。
  function respawn(server, p) {
    var q = server.getPlayerList().respawn(p, false, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').KILLED);
    onlines.push(q);
    // 原生 handleClientCommand 在 respawn 返回后切换监听器的玩家，后续连接 tick 才会推进替身。
    q.connection.player = q;
    return q;
  }

  function cleanup(server) {
    var notes = [];
    tickConnections.forEach(entry => {
      try {
        if (entry.connections.contains(entry.connection)) entry.connections.remove(entry.connection);
        if (entry.connections.contains(entry.connection)) throw Error('连接仍在服务器列表');
      } catch (err) { notes.push(String(err)); }
    });
    // 未能移出列表时保留玩家、通道及认领记录，允许调用方再清理，不留下已关通道的注册。
    if (notes.length) return notes;
    onlines.forEach(p => {
      if (!server.getPlayerList().getPlayers().contains(p)) return;  // 场景里主动下线过的玩家不再二次移除
      try { server.getPlayerList().remove(p); } catch (err) { notes.push(String(err)); }
    });
    channels.forEach(c => { try { c.finishAndReleaseAll(); } catch (err) { notes.push(String(err)); } });
    onlines = []; channels = []; tickConnections = [];
    return notes;
  }

  return {player: player, online: online, relogin: relogin, respawn: respawn, cleanup: cleanup};
})();
