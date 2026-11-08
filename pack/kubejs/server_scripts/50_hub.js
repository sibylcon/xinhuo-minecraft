// H2 主城脚本：liandong:hub 的进出、掉落接住、保护、功能点 NPC 与遥测。
// 数据在 kubejs/config/liandong_hub.json，设计见 docs/改造/09-驿站主城规划.md 第4节。
var LDHub = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hub.json')));
  var DamageTypes = Java.loadClass('net.minecraft.world.damagesource.DamageTypes');
      var BucketItem = Java.loadClass('net.minecraft.world.item.BucketItem');
  var FTBPos = Java.loadClass('dev.ftb.mods.ftbessentials.util.TeleportPos');
  var HUB = 'liandong:hub', MARK = 'ld_hub_seen', PREV = 'ld_hub_prev',
    TAG = 'ld_hub_npc', PAGE_TAG = 'ld_hub_page_', CMD_TAG = 'ld_hub_cmd_', BOARD_TAG = 'ld_hub_board',
    SIGN_TAG = 'ld_hub_sign';
  var telLog = [], lastEnsure = 0;

  function nameOf(p) { return String(p.getGameProfile().getName()); }
  function tel(event, name, detail) {
    var line = event + ' ' + name + (detail ? ' ' + detail : '');
    telLog.push(line);
    if (telLog.length > 200) telLog.shift();
    console.info('[ldtel] hub ' + line);
  }
  function level(server) {
    var found = null;
    server.getAllLevels().forEach(function (l) { if (String(l.dimension) === HUB) found = l; });
    return found;
  }
  function isHub(p) { return String(p.serverLevel().dimension) === HUB; }
  // 管理员＝权限等级 2 及以上（原版 hasPermissions 是 protected，走命令源判断）。
  function isAdmin(p) { return p.createCommandSourceStack().hasPermission(2); }
  // 第一次上线＝本服在线时长还是 0；老玩家和已到过主城的人都不强拉。
  function isNew(p) { return Number(p.getStats().getPlayTime()) <= 0; }
  function teleport(p, lv, x, y, z, yaw, pitch) {
    p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](
      lv, x, y, z, yaw || 0, pitch || 0);
  }
  function recordPrev(p) { p.persistentData.put(PREV, new FTBPos(p).write()); }
  function prevOf(p) {
    var t = p.persistentData.getCompound(PREV);
    if (!t.contains('dim')) return null;
    return {dim: String(t.getString('dim')), x: Number(t.getInt('x')), y: Number(t.getInt('y')),
      z: Number(t.getInt('z')), xRot: Number(t.getFloat('xRot')), yRot: Number(t.getFloat('yRot'))};
  }
  function goSpawn(p) {
    var lv = level(p.server);
    if (!lv) throw Error('主城维度暂时加载不了');
    var s = cfg.spawn;
    teleport(p, lv, s.x + 0.5, s.y, s.z + 0.5, s.yaw || 0, 0);
    if (typeof LDHints !== 'undefined') LDHints.cfg.hints.filter(h => h.trigger.hub).forEach(h => LDHints.fire(p, h));
  }

  // 11-04 取消生存世界出生点：死亡后床/重生锚没起作用（没设过或被毁）就落到主城，不落野外出生点。
  // 从末地回来不算死亡，照原版走。
  function respawnedAtHome(p) {
    var bp = p.getRespawnPosition();
    if (!bp || String(p.getRespawnDimension().location()) !== String(p.serverLevel().dimension)) return false;
    var dx = p.getX() - bp.getX() - 0.5, dz = p.getZ() - bp.getZ() - 0.5;
    return dx * dx + dz * dz <= 9;
  }
  function onRespawn(p, endConquered) {
    if (endConquered || isHub(p) || respawnedAtHome(p)) return false;
    // 进城前记录是上次进城留下的，死后再用会把人送回很久以前的地方；清掉，回野外改走床或世界出生点。
    p.persistentData.remove(PREV);
    p.server.scheduleInTicks(1, function () {
      try { goSpawn(p); ensureSoon(p.server); tel('respawn', nameOf(p)); }
      catch (err) { console.warn('[主城] 重生进城失败 ' + err); }
    });
    return true;
  }

  function onLogin(p) {
    try {
      if (p.persistentData.getBoolean(MARK) || !isNew(p)) return;
      p.persistentData.putBoolean(MARK, true);
      recordPrev(p);
      tel('first_join', nameOf(p));
      p.server.scheduleInTicks(1, function () {
        try { goSpawn(p); ensureSoon(p.server); refreshBoard(p.server); ensureSign(p.server); }
        catch (err) { console.warn('[主城] 首次进城失败 ' + err); }
      });
    } catch (err) { console.warn('[主城] 登录检查失败 ' + err); }
  }
  function toHub(p) {
    if (isHub(p)) return '你已经在主城';
    var lv = level(p.server);
    if (!lv) return '主城维度暂时加载不了';
    recordPrev(p);
    var from = prevOf(p);
    goSpawn(p);
    ensureSoon(p.server);
    tel('to_hub', nameOf(p), from ? from.dim : '?');
    refreshBoard(p.server);
    ensureSign(p.server);
    return '欢迎来到主城';
  }
  // 回野外选目标：进城前的位置 > 床 > 世界出生点。
  function backTarget(p) {
    var prev = prevOf(p);
    if (prev) return {kind: 'prev', dim: prev.dim, x: prev.x, y: prev.y, z: prev.z,
      yaw: prev.yRot, pitch: prev.xRot};
    var bp = p.getRespawnPosition();  // 1.21.1 直接给坐标，没设过床为 null
    if (bp) {
      return {kind: 'bed', dim: String(p.getRespawnDimension().location()),
        x: bp.getX(), y: bp.getY(), z: bp.getZ(), yaw: p.getRespawnAngle(), pitch: 0};
    }
    var sp = p.server.overworld().getSharedSpawnPos();
    return {kind: 'spawn', dim: 'minecraft:overworld',
      x: sp.getX(), y: sp.getY(), z: sp.getZ(), yaw: 0, pitch: 0};
  }
  function findLevel(server, dim) {
    var found = null;
    server.getAllLevels().forEach(function (l) { if (String(l.dimension) === dim) found = l; });
    return found;
  }
  function fromHub(p) {
    if (!isHub(p)) return '你不在主城';
    var t = backTarget(p), lv = findLevel(p.server, t.dim);
    if (!lv) return t.dim + ' 暂时过不去';
    teleport(p, lv, t.x + 0.5, t.y, t.z + 0.5, t.yaw, t.pitch);
    tel('from_hub', nameOf(p), t.dim);
    return t.kind === 'prev' ? '回到进城前的地方' : t.kind === 'bed' ? '回到你的重生点' : '回到世界出生点';
  }
  function catchVoid(p) {
    try { goSpawn(p); tel('catch', nameOf(p)); }
    catch (err) { console.warn('[主城] 接住失败 ' + err); }
  }
  // 返回 true 表示要取消；e.cancel() 靠抛 EventExit 退出处理器，只能由注册处的 try 外调用。
  function onHurt(e) {
    var p = e.getEntity();
    if (String(p.serverLevel().dimension) !== HUB) return false;
    if (!e.getSource().is(DamageTypes.FELL_OUT_OF_WORLD)) return false;
    catchVoid(p);
    return true;
  }

  function npcAt(lv, npc) {
    var found = null;
    var featureTag = npc.command ? CMD_TAG + npc.command : PAGE_TAG + npc.page;
    lv.getAllEntities().forEach(function (en) {
      if (found || !en.getTags().contains(TAG)) return;
      // 商人和拍卖师只隔两格，不能把附近的另一种 NPC 当作自己。
      if (!en.getTags().contains(featureTag)) return;
      var dx = en.getX() - npc.x, dy = en.getY() - npc.y, dz = en.getZ() - npc.z;
      if (dx * dx + dy * dy + dz * dz < 24 * 24) found = en;
    });
    return found;
  }
  // 用原版 summon＋NBT 生成：Rhino 认不出 Entity.moveTo 5 参重载和 setYRot（场景 h2 23:04、23:24 实证），
  // 走命令就不用猜反射签名。
  function spawnNpc(lv, npc) {
    var featureTag = npc.command ? CMD_TAG + npc.command : PAGE_TAG + npc.page;
    var nbt = '{NoAI:1b,Invulnerable:1b,Silent:1b,PersistenceRequired:1b,CustomNameVisible:1b,' +
      "CustomName:'" + JSON.stringify({text: String(npc.name)}) + "'" +
      ',Tags:["' + TAG + '","' + featureTag + '"],Rotation:[' + Number(npc.yaw || 0) + 'f,0f]}';
    lv.server.runCommandSilent('execute in ' + HUB + ' run summon minecraft:villager ' +
      (npc.x + 0.5) + ' ' + npc.y + ' ' + (npc.z + 0.5) + ' ' + nbt);
    tel('npc_add', String(npc.name), npc.x + ',' + npc.y + ',' + npc.z);
  }
  // 每个 NPC 只生成一次（记在服务器数据里）：区块里的实体是另行异步读入的，只靠「附近找不到」判断会重复生成。
  // 要重放某个 NPC，管理员删掉它后清 ld_hub_npc_<名字> 标记即可。
  function ensureNpcs(server) {
    var lv = level(server), added = 0, data = server.persistentData;
    if (!lv) return 0;
    cfg.npcs.forEach(function (npc) {
      var key = 'ld_hub_npc_' + npc.name + (npc.rev ? '#' + npc.rev : '');
      if (data.getBoolean(key)) return;
      if (!lv.getChunkSource().hasChunk(npc.x >> 4, npc.z >> 4)) return;
      if (!npcAt(lv, npc)) { spawnNpc(lv, npc); added++; }
      data.putBoolean(key, true);
    });
    ensureLabels(server);
    return added;
  }
  // 玩家进主城后分几档补位；其余靠区块加载事件，不逐 tick 轮询。
  function ensureSoon(server) {
    var now = Date.now();
    if (now - lastEnsure < 4000) return;
    lastEnsure = now;
    [20, 100, 300].forEach(function (t) {
      server.scheduleInTicks(t, function () {
        try { ensureNpcs(server); } catch (err) { console.warn('[主城] NPC 补位失败 ' + err); }
      });
    });
  }
  function npcPage(target) {
    var tags = target.getTags().toArray(), page = null;
    for (var i = 0; i < tags.length; i++) {
      var s = String(tags[i]);
      if (s.indexOf(PAGE_TAG) === 0) page = s.substring(PAGE_TAG.length);
    }
    return page;
  }
  function npcCommand(target) {
    var tags = target.getTags().toArray(), cmd = null;
    for (var i = 0; i < tags.length; i++) {
      var s = String(tags[i]);
      if (s.indexOf(CMD_TAG) === 0) cmd = s.substring(CMD_TAG.length);
    }
    return cmd;
  }
  function npcInteract(p, target) {
    if (!isHub(p)) return null;
    var page = npcPage(target);
    if (!page) {
      var cmd = npcCommand(target);
      if (!cmd) return null;
      try { LDGui.run(p, cmd); }
      catch (err) { console.warn('[主城] NPC 执行命令失败 ' + err); return null; }
      tel('npc', nameOf(p), 'cmd:' + cmd);
      return 'cmd:' + cmd;
    }
    try { LDGui.open(p, page); }
    catch (err) { console.warn('[主城] NPC 打开菜单失败 ' + err); return null; }
    tel('npc', nameOf(p), page);
    return page;
  }
  function noteLevel(p) {
    var data = p.server.persistentData, levels = data.getCompound('ld_hub_levels');
    levels.putInt(nameOf(p), Number(LDLevel.level(p)));
    data.put('ld_hub_levels', levels);
  }
  function boardLines(server) {
    var levels = server.persistentData.getCompound('ld_hub_levels'), rows = [];
    var keys = levels.getAllKeys().toArray();
    for (var i = 0; i < keys.length; i++) {
      var name = String(keys[i]);
      rows.push({name: name, level: Number(levels.getInt(name))});
    }
    rows.sort(function (a, b) {
      return b.level - a.level || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0);
    });
    var lines = ['§6等级榜'];
    rows.slice(0, cfg.board.top).forEach(function (r, i) {
      lines.push('§f' + (i + 1) + '. ' + r.name + ' §7Lv' + r.level);
    });
    lines.push('', '§6纪元遗物首获');
    var owners = LDEpoch.owners(server).slice(0, 3);
    if (!owners.length) lines.push('§7还没有人拿到');
    else owners.forEach(function (r) { lines.push(String(r.name) + ' · ' + String(r.date)); });
    return lines;
  }
  // 北墙大字只生成一次（记在服务器数据里，理由同 NPC）；要重放，删掉实体后清 ld_hub_sign_<文字> 标记。
  function ensureSign(server) {
    var lv = level(server), sg = cfg.sign, data = server.persistentData;
    if (!lv || !sg) return false;
    var key = SIGN_TAG + '_' + sg.text;
    if (data.getBoolean(key) || !lv.getChunkSource().hasChunk(Math.floor(sg.x) >> 4, Math.floor(sg.z) >> 4)) return false;
    var text = JSON.stringify({text: String(sg.text), color: String(sg.color), bold: true})
      .replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    var k = Number(sg.scale) + 'f';
    // 坐标一律带小数：命令里整数 x/z 会被自动挪到方块中心（+0.5），字就偏了。
    var pos = [sg.x, sg.y, sg.z].map(function (v) { return Number(v).toFixed(3); }).join(' ');
    // Rotation 0 = 正面朝南，站在墙前往北看是正字；不加底色、不受明暗影响，像漆在墙上。
    server.runCommandSilent('execute in ' + HUB + ' run summon minecraft:text_display ' + pos +
      ' {Tags:["' + SIGN_TAG + '"],billboard:"fixed",Rotation:[0f,0f],background:0,shadow:0b,line_width:400,' +
      'brightness:{sky:15,block:15},transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],' +
      'translation:[0f,0f,0f],scale:[' + k + ',' + k + ',' + k + ']},text:\'' + text + '\'}');
    data.putBoolean(key, true);
    tel('sign_add', String(sg.text), sg.x + ',' + sg.y + ',' + sg.z);
    return true;
  }
  // H5：只在城内摆渡，岛名和功能来自同一份配置。
  function warp(p, id) {
    if (!isHub(p)) return '只有在主城里才能摆渡';
    var w = cfg.warps.filter(function (w) { return w.id === id; })[0];
    if (!w) return '没有这座岛';
    teleport(p, level(p.server), w.x + 0.5, w.y, w.z + 0.5, w.yaw, 0);
    ensureSoon(p.server);
    tel('warp', nameOf(p), id);
    p.server.runCommandSilent('title ' + nameOf(p) + ' subtitle ' + JSON.stringify({text: w.has, color: 'white'}));
    p.server.runCommandSilent('title ' + nameOf(p) + ' title ' + JSON.stringify({text: w.name, color: 'gold'}));
    return '到了：' + w.name;
  }
  function ensureLabels(server) {
    var lv = level(server), data = server.persistentData;
    if (!lv) return;
    cfg.warps.forEach(function (w) {
      var key = 'ld_hub_label_' + w.id;
      if (data.getBoolean(key) || !lv.getChunkSource().hasChunk(w.x >> 4, w.z >> 4)) return;
      var text = JSON.stringify([{text: w.name, color: 'gold', bold: true},
        {text: '\n' + w.has, color: 'white', bold: false}])
        .replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      var pos = [w.x + 0.5, w.y + 4, w.z + 0.5].map(function (v) { return Number(v).toFixed(3); }).join(' ');
      server.runCommandSilent('execute in ' + HUB + ' run summon minecraft:text_display ' + pos +
        ' {Tags:["ld_hub_label"],billboard:"center",view_range:4.0f,background:1073741824,shadow:1b,line_width:300,' +
        'brightness:{sky:15,block:15},transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],' +
        'translation:[0f,0f,0f],scale:[2.5f,2.5f,2.5f]},text:\'' + text + '\'}');
      data.putBoolean(key, true);
      tel('label_add', w.id, w.x + ',' + w.y + ',' + w.z);
    });
  }
  function refreshBoard(server) {
    var lv = level(server), b = cfg.board;
    if (!lv || !lv.getChunkSource().hasChunk(Math.floor(b.x) >> 4, Math.floor(b.z) >> 4)) return false;
    var found = false;
    lv.getAllEntities().forEach(function (en) {
      if (String(en.type) === 'minecraft:text_display' && en.getTags().contains(BOARD_TAG)) found = true;
    });
    if (!found) server.runCommandSilent('execute in ' + HUB + ' run summon minecraft:text_display ' +
      b.x + ' ' + b.y + ' ' + b.z + ' {Tags:["' + BOARD_TAG + '"],billboard:"center",line_width:200,text:\'""\'}');
    // JSON 作为 SNBT 单引号字符串传递，需要再转义反斜线与单引号。
    var text = JSON.stringify({text: boardLines(server).join('\n')}).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    server.runCommandSilent('execute in ' + HUB + ' run data modify entity @e[type=minecraft:text_display,tag=' +
      BOARD_TAG + ',limit=1] text set value \'' + text + '\'');
    return true;
  }
  // KubeJS ItemEvents.entityInteracted：返回 true 由 tryCancel 取消原交互（先开页、后取消）。
  function onNpcClick(e) {
    if (String(e.level.dimension) !== HUB) return false;
    if (String(e.hand) !== 'MAIN_HAND') return false;
    var t = e.target;
    if (!t.getTags().contains(TAG)) return false;
    npcInteract(e.player, t);
    return true;
  }
  function onBreak(e) {
    if (String(e.getLevel().dimension) !== HUB) return false;
    var p = e.getEntity();
    if (isAdmin(p)) return false;
    tel('protect', nameOf(p), 'break');
    return true;
  }
  function onPlace(e) {
    if (String(e.getLevel().dimension) !== HUB) return false;
    var en = e.getEntity();
    if (!en || !en.isPlayer() || isAdmin(en)) return false;
    tel('protect', nameOf(en), 'place');
    return true;
  }
  // 只拦能倒出方块的桶（原版 BucketItem 家族，含水/岩浆/雪桶和生物桶）；奶桶可以照常喝。
  // 右键方块和右键物品两条路都拦：真客户端对着方块倒桶时 useItemOn 返回 PASS，随后走 bucket.use()。
  function onBucket(e) {
    if (String(e.level.dimension) !== HUB) return false;
    var p = e.player;
    if (!p || isAdmin(p)) return false;
    if (!(e.item.getItem() instanceof BucketItem)) return false;
    tel('protect', nameOf(p), 'bucket');
    return true;
  }
  function onBoom(e) {
    var who = '?';
    try { var ex = e.getExploder(); if (ex && ex.isPlayer()) who = nameOf(ex); } catch (err) {}
    tel('protect', who, 'explosion');
    return true;
  }

  return {cfg: cfg, warp: warp, ensureLabels: ensureLabels, telLog: telLog, level: level, isHub: isHub, isAdmin: isAdmin, isNew: isNew,
    onLogin: onLogin, onRespawn: onRespawn, respawnedAtHome: respawnedAtHome, ensureSign: ensureSign, toHub: toHub, fromHub: fromHub, backTarget: backTarget, prevOf: prevOf,
    catchVoid: catchVoid, ensureNpcs: ensureNpcs, npcPage: npcPage, npcCommand: npcCommand, npcInteract: npcInteract,
    noteLevel: noteLevel, boardLines: boardLines, refreshBoard: refreshBoard,
    onHurt: onHurt, onBreak: onBreak, onPlace: onPlace, onBucket: onBucket, onBoom: onBoom,
    onNpcClick: onNpcClick};
})();
// KubeJS 7 的 e.cancel() 靠抛 EventExit 退出处理器（EventHandlerContainer 捕获后转取消结果），
// 所以取消判断放 try 里，e.cancel() 必须留在 try 外，否则被下面的 catch 吞掉、保护失效。
function tryCancel(e, fn) {
  var cancel = false;
  try { cancel = fn(e); } catch (err) { console.warn('[主城] 事件处理失败 ' + err); }
  if (cancel) e.cancel();
}
PlayerEvents.respawned(e => { try { LDHub.onRespawn(e.player, e.isEndConquered()); } catch (err) { console.warn('[主城] 重生检查失败 ' + err); } });
PlayerEvents.loggedIn(e => { try { LDHub.noteLevel(e.player); LDHub.onLogin(e.player); } catch (err) { console.warn('[主城] 登录检查失败 ' + err); } });
ServerEvents.loaded(e => {
  var server = e.server;
  server.scheduleRepeatingInTicks(LDHub.cfg.board.refresh_ticks, function () {
    try { LDHub.refreshBoard(server); LDHub.ensureSign(server); } catch (err) { console.warn('[主城] 看板刷新失败 ' + err); }
  });
});
EntityEvents.beforeHurt('minecraft:player', e => tryCancel(e, LDHub.onHurt));
BlockEvents.broken(e => tryCancel(e, LDHub.onBreak));
BlockEvents.placed(e => tryCancel(e, LDHub.onPlace));
LevelEvents.beforeExplosion('liandong:hub', e => tryCancel(e, LDHub.onBoom));
BlockEvents.rightClicked(e => tryCancel(e, LDHub.onBucket));
ItemEvents.rightClicked(e => tryCancel(e, LDHub.onBucket));
ItemEvents.entityInteracted(e => tryCancel(e, LDHub.onNpcClick));
