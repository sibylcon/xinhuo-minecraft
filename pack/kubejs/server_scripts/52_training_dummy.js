// F42 擂台训练假人：主城擂台岛两个不动、不死、不计击杀的靶子，打一下就在屏幕下方显示这一刀真扣的血量和近 10 秒每秒伤害。
// 实体＝原版 husk（NoAI，不会转化、不烧、不能被拴）加标签 ld_dummy；护甲/血量靠属性，所以护甲、破甲、穿透、词缀、暴击都由原版/神化自己结算，
// 显示的是 LivingDamageEvent.Post 的最终伤害。血量低于一半就回满，所以单次再大也死不了，death 事件不会触发（收藏/悬赏/委托/火候都挂在 death 上）。
// 日志：停手 round_idle_seconds 秒算一轮，一轮一行 `[假人] 玩家=… 物品=… 总伤害=… 最高=… 每秒=… 次数=… 假人=…`。
var LDDummy = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_dummy.json')));
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
  var TAG = 'ld_dummy', TAG_ID = 'ld_dummy_';
  var rounds = {}, lines = [], counter = 0, dups = 0;

  function level(server) {
    var found = null;
    server.getAllLevels().forEach(function (l) { if (String(l.dimension) === cfg.dimension) found = l; });
    return found;
  }
  function idOf(en) {
    var tags = en.getTags().toArray();
    for (var i = 0; i < tags.length; i++) {
      var s = String(tags[i]);
      if (s.indexOf(TAG_ID) === 0) return s.substring(TAG_ID.length);
    }
    return null;
  }
  function isDummy(en) { return en != null && en.getTags().contains(TAG); }
  function realPlayer(p) { return p != null && p.isPlayer() && !(p instanceof FakePlayer); }
  function round1(x) { return Math.round(x * 10) / 10; }

  function spawn(lv, d) {
    var nbt = '{NoAI:1b,Silent:1b,PersistenceRequired:1b,NoGravity:1b,CanPickUpLoot:0b,CustomNameVisible:1b,DeathLootTable:"minecraft:empty",' +
      "CustomName:'" + JSON.stringify({text: String(d.name)}) + "'" +
      ',Health:' + Number(cfg.max_health) + 'f,Tags:["' + TAG + '","' + TAG_ID + d.id + '"],Rotation:[' + Number(d.yaw || 0) + 'f,0f],' +
      'attributes:[{id:"minecraft:generic.max_health",base:' + Number(cfg.max_health) + '},' +
      '{id:"minecraft:generic.armor",base:' + Number(d.armor) + '},{id:"minecraft:generic.armor_toughness",base:' + Number(d.toughness) + '},' +
      '{id:"minecraft:generic.knockback_resistance",base:1}]}';
    lv.server.runCommandSilent('execute in ' + cfg.dimension + ' run summon minecraft:husk ' + (d.x + 0.5) + ' ' + d.y + ' ' + (d.z + 0.5) + ' ' + nbt);
    console.info('[假人] 补回 ' + d.id + ' ' + d.x + ',' + d.y + ',' + d.z);
  }

  // 补回缺的、清掉重复的、拉回被推走的、回满空闲的。实体区块是异步读入的，所以同 id 多只时只留一只。
  function keep(server, now) {
    var lv = level(server);
    if (!lv || lv.players.isEmpty()) return;
    var byId = {};
    lv.getAllEntities().forEach(function (en) {
      if (!isDummy(en)) return;
      var id = idOf(en);
      (byId[id] = byId[id] || []).push(en);
    });
    cfg.dummies.forEach(function (d) {
      var list = byId[d.id] || [];
      for (var i = 1; i < list.length; i++) { list[i].discard(); dups++; console.info('[假人] 清掉重复 ' + d.id); }
      if (list.length === 0) {
        if (lv.getChunkSource().hasChunk(d.x >> 4, d.z >> 4)) spawn(lv, d);
        return;
      }
      var en = list[0];
      var dx = en.getX() - (d.x + 0.5), dy = en.getY() - d.y, dz = en.getZ() - (d.z + 0.5);
      if (dx * dx + dy * dy + dz * dz > 0.01) {
        en.setPos(d.x + 0.5, d.y, d.z + 0.5);
        en.setDeltaMovement(new Vec(0, 0, 0));
        en.hurtMarked = true;
      }
      var idle = true;
      Object.keys(rounds).forEach(function (k) { if (rounds[k].dummy === d.id) idle = false; });
      if (idle && en.getHealth() < en.getMaxHealth()) en.setHealth(en.getMaxHealth());
    });
  }

  function flush(now, force) {
    Object.keys(rounds).forEach(function (k) {
      var r = rounds[k];
      if (!force && now - r.last < cfg.round_idle_seconds * 1000) return;
      var secs = Math.max(1, (r.last - r.first) / 1000);
      var line = '[假人] 玩家=' + r.name + ' 物品=' + r.item + ' 总伤害=' + round1(r.total) + ' 最高=' + round1(r.max) +
        ' 每秒=' + round1(r.total / secs) + ' 次数=' + r.hits + ' 假人=' + r.dummy;
      lines.push(line);
      if (lines.length > 100) lines.shift();
      console.info(line);
      delete rounds[k];
    });
  }

  // 非玩家伤害一律不理（怪、火、爆炸、摔落…），假人只开放给真人打；管理员 /kill 不走这里，由 keep 补回。
  function onBefore(e) {
    return !realPlayer(e.source.player);
  }
  function onAfter(e) {
    var en = e.entity, p = e.source.player;
    if (!isDummy(en) || !realPlayer(p)) return;
    var d = Number(e.damage), now = Date.now();
    var key = String(p.uuid) + '|' + idOf(en), r = rounds[key];
    if (!r || now - r.last >= cfg.round_idle_seconds * 1000) {
      if (r) flush(now, true);
      r = rounds[key] = {name: String(p.getGameProfile().getName()), item: String(p.getMainHandItem().id), dummy: idOf(en),
        total: 0, max: 0, hits: 0, first: now, last: now, win: []};
    }
    r.item = String(p.getMainHandItem().id);
    r.total += d; r.hits++; r.last = now;
    if (d > r.max) r.max = d;
    r.win.push([now, d]);
    var cut = now - cfg.window_seconds * 1000, sum = 0;
    r.win = r.win.filter(function (w) { return w[0] >= cut; });
    r.win.forEach(function (w) { sum += w[1]; });
    var span = Math.max(1, Math.min(cfg.window_seconds, (now - r.win[0][0]) / 1000));
    var dps = sum / span;
    r.lastDmg = d; r.lastDps = dps;
    p.setStatusMessage(Text.gold('这一刀 ').append(Text.white(String(round1(d)))).append(Text.gray('　｜　近' + cfg.window_seconds + '秒 '))
      .append(Text.yellow(String(round1(dps)))).append(Text.gray(' /秒')));
    // 不死：低于 heal_below 就回满，致死伤害也在这里被抹掉（Post 在原版判死之前）。
    if (en.getHealth() <= en.getMaxHealth() * cfg.heal_below) en.setHealth(en.getMaxHealth());
  }

  return {cfg: cfg, rounds: rounds, lines: lines, dups: function () { return dups; }, level: level, keep: keep, flush: flush, onBefore: onBefore, onAfter: onAfter, isDummy: isDummy,
    tick: function (server) {
      if (!cfg.enabled) return;
      counter++;
      var now = Date.now();
      flush(now, false);
      if (counter % 5 === 0) keep(server, now);
    }};
})();
ServerEvents.loaded(e => {
  var server = e.server;
  server.scheduleRepeatingInTicks(20, function () {
    try { LDDummy.tick(server); } catch (err) { console.warn('[假人] 维护失败 ' + err); }
  });
});
EntityEvents.beforeHurt('minecraft:husk', e => {
  var cancel = false;
  try { cancel = LDDummy.isDummy(e.entity) && LDDummy.onBefore(e); } catch (err) { console.warn('[假人] 过滤失败 ' + err); }
  if (cancel) e.cancel();
});
EntityEvents.afterHurt('minecraft:husk', e => { try { LDDummy.onAfter(e); } catch (err) { console.warn('[假人] 结算失败 ' + err); } });
