// 开场：第一次进服发火盆和床，全服报一声有新人，新人看到现在谁在线。不给操作提示（10-28 用户原话「不需要有提示」）。只在登录时跑一次，不挂逐 tick。
// K2（10-28 用户原话「开局的提示 给信 让去黑松岭 感觉就是单机游戏」）：去掉祁远的信和剧情大标题，换成多人服的开场。
// 背包满就落在脚边（新档第一次进服背包是空的）。开场一分钟抗性 V 代替原来的逐 tick 无敌。
var LDStationIntro = (() => {
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  function isFake(p) { return !p || !p.isPlayer() || p instanceof FakePlayer; }

  function givePit() {
    return Item.of('supplementaries:fire_pit')
      .withLore([
        Text.gray(Text.of('放下，点上，夜里就不冷了。')),
        Text.gray(Text.of('床铺在火边，醒来就在这儿。'))
      ]);
  }

  function onlineNames(server, self) {
    var out = [];
    var list = server.getPlayerList().getPlayers();
    for (var i = 0; i < list.size(); i++) {
      var n = String(list.get(i).getGameProfile().getName());
      if (n !== self) out.push(n);
    }
    return out;
  }

  function deliver(p, server) {
    // 机器/炮塔假玩家不领开场物品、不占首登标记、不播报。
    if (isFake(p)) return null;
    var data = p.getPersistentData();
    if (data.getBoolean('liandong_station_intro')) return;
    data.putBoolean('liandong_station_intro', true);
    p.give(givePit());
    p.give(Item.of('minecraft:white_bed'));

    var name = String(p.getGameProfile().getName());
    var others = onlineNames(server, name);
    // Y19：60 秒首登保护交给保护模块登记，玩家一 tick 后被送进主城时先冻结，下野外才真正计时。
    // 模块不可用时退回原命令（不会因为模块缺失就不给保护）。
    if (typeof LDSpawnSafety !== 'undefined' && LDSpawnSafety.grant) LDSpawnSafety.grant(p, 60, 4);
    else server.runCommandSilent('effect give ' + name + ' minecraft:resistance 60 4 true');
    server.runCommandSilent('title ' + name + ' times 10 160 20');
    server.runCommandSilent('title ' + name + ' subtitle {"text":"' +
      (others.length ? '现在在线 ' + (others.length + 1) + ' 人' : '现在就你一个') + '","color":"gray"}');
    server.runCommandSilent('title ' + name + ' title {"text":"薪火"}');

    server.tell(Text.gold(name + ' 第一次来到这片地，落脚在出生点。'));
    if (others.length) p.tell(Text.gray('在线：' + others.join('、')));
  }

  return {deliver: deliver, isFake: isFake};
})();

PlayerEvents.loggedIn(e => LDStationIntro.deliver(e.player, e.server || e.player.server));
