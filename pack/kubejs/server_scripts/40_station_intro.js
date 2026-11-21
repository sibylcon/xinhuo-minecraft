// 薪火 · 新手开场与出城发礼（40_station_intro.js）
// 严格对齐 23b §2.1：
// 1. 首次进服落位主城时，不发不可放的火盆和床，只播温和晨钟与唯一大标题「薪火 / 云海初静，薪火为你而燃」；
// 2. 玩家首次踏入生存主世界（穿过原野星门或返野）瞬间，才发放「行旅火盆 + 白色睡床 + 4 个烤面包」与暖心引导。
var LDStationIntro = (() => {
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  function isFake(p) { return !p || !p.isPlayer() || p instanceof FakePlayer; }

  function givePit() {
    return Item.of('supplementaries:fire_pit')
      .withCustomName(Text.of('§6行旅火盆'))
      .withLore([
        Text.of('§7放下点亮，夜色再深也不冷'),
        Text.of('§7在火旁铺好睡床，醒来便在此处')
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

  function grantWildKit(p) {
    if (isFake(p)) return false;
    var data = p.getPersistentData();
    if (data.getBoolean('xh_wild_kit_given')) return false;
    if (String(p.level.dimension) !== 'minecraft:overworld') return false;
    data.putBoolean('xh_wild_kit_given', true);
    p.give(givePit());
    p.give(Item.of('minecraft:white_bed'));
    p.give(Item.of('minecraft:bread', 4));
    if (typeof XHUiBus !== 'undefined') {
      XHUiBus.action(p, 1, 60, '§a行囊已备妥火盆、睡床与热面包，找处合心意之地安营吧！');
      XHUiBus.chat(p, 'xinhuo', '§e已为你备好行旅火盆、睡床与 4 个面包；右键快捷栏第 9 格「薪火仪」随时查看十阶前路！');
    } else {
      p.tell('§e行囊已备妥火盆、睡床与 4 个面包，找处合心意之地安营吧！');
    }
    if (typeof XHFx !== 'undefined') XHFx.sound(p, 'minecraft:block.bell.resonate', 0.55, 1.25);
    return true;
  }

  function deliver(p, server) {
    if (isFake(p)) return null;
    var data = p.getPersistentData();
    if (data.getBoolean('liandong_station_intro')) {
      // 老玩家若已离城且未领过出城礼，视情况补发
      return null;
    }
    data.putBoolean('liandong_station_intro', true);
    var name = String(p.getGameProfile().getName());
    var others = onlineNames(server, name);

    // 60 秒首登保护登记：在主城先冻结，踏入生存野外自动开始计时
    if (typeof LDSpawnSafety !== 'undefined' && LDSpawnSafety.grant) LDSpawnSafety.grant(p, 60, 4);
    else server.runCommandSilent('effect give ' + name + ' minecraft:resistance 60 4 true');

    var subText = others.length
      ? ('§e云海初静，此刻已有 ' + (others.length + 1) + ' 位旅人与你同行')
      : '§e云海初静，薪火为你而燃';
    if (typeof XHFx !== 'undefined') {
      XHFx.sound(p, 'minecraft:block.bell.resonate', 0.6, 1.0);
      XHFx.title(p, '§6§l薪  火', subText, 12, 90, 20);
    } else {
      server.runCommandSilent('title ' + name + ' times 12 90 20');
      server.runCommandSilent('title ' + name + ' subtitle {"text":"云海初静，薪火为你而燃","color":"yellow"}');
      server.runCommandSilent('title ' + name + ' title {"text":"薪 火","color":"gold"}');
    }

    if (typeof XHUiBus !== 'undefined') {
      XHUiBus.broadcast(server, 'xinhuo', '§e' + name + ' §f初临薪火云城，一段新的旅途启程了！', { force: true });
    } else {
      server.tell(Text.gold(name + ' 初临薪火云城，一段新的旅途启程了！'));
    }
    if (others.length) p.tell(Text.gray('当前同行旅人：' + others.join('、')));

    // 若非主城开局（例如直接生在主世界），当场发野外行囊
    if (String(p.level.dimension) === 'minecraft:overworld') grantWildKit(p);
  }

  return { deliver: deliver, grantWildKit: grantWildKit, isFake: isFake };
})();

PlayerEvents.loggedIn(e => LDStationIntro.deliver(e.player, e.server || e.player.server));
// 首次进入生存主世界（穿过主城星门或返野）瞬间发放火盆、睡床与烤面包
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerEvent$PlayerChangedDimensionEvent'), e => {
  try {
    if (e && e.getEntity && String(e.getTo().location()) === 'minecraft:overworld') {
      LDStationIntro.grantWildKit(e.getEntity());
    }
  } catch (err) {}
});
