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
      p.tell(Text.yellow(cfg.messages.respawn));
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
    p.setStatusMessage(Text.yellow(cfg.messages.caught));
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
    ensurePlotLabels(server);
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
      ' {Tags:["' + SIGN_TAG + '"],billboard:"fixed",alignment:"center",Rotation:[0f,0f],background:0,shadow:0b,line_width:400,' +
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
  // ---------- H6 分房开铺：12 栋楼的领/回/逛/退与楼内保护 ----------
  // 楼的范围、落脚点、原建筑位图都在 config；房主记在存档 data（pack 每次更新会被覆盖，不能放 config）。
  var PLOTS = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hub_plots.json'))).plots;
  var PLOTMASK = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hub_plot_mask.json'))).plots;
  var PLOT_LABEL = 'ld_hub_plot_label', B64CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
  var b64rev = {}, maskCache = {};
  for (var b64i = 0; b64i < B64CHARS.length; b64i++) b64rev[B64CHARS.charAt(b64i)] = b64i;
  // 位图是 base64，KubeJS 类过滤会拦一批 Java 类（docs/踩坑.md 搜「类过滤」），这里纯 JS 解，不赌 java.util.Base64。
  function b64bytes(s) {
    var out = [], acc = 0, bits = 0;
    for (var i = 0; i < s.length; i++) {
      var v = b64rev[s.charAt(i)];
      if (v === undefined) break;
      acc = (acc << 6) | v; bits += 6;
      if (bits >= 8) { bits -= 8; out.push((acc >> bits) & 255); }
    }
    return out;
  }
  function plotById(id) {
    for (var i = 0; i < PLOTS.length; i++) if (PLOTS[i].id === id) return PLOTS[i];
    return null;
  }
  function plotAt(x, y, z) {
    for (var i = 0; i < PLOTS.length; i++) {
      var b = PLOTS[i].box;
      if (x >= b[0] && x <= b[3] && y >= b[1] && y <= b[4] && z >= b[2] && z <= b[5]) return PLOTS[i];
    }
    return null;
  }
  function maskOf(plot) {
    if (!(plot.id in maskCache)) {
      var row = PLOTMASK[plot.id];
      maskCache[plot.id] = row ? {box: row.box, bytes: b64bytes(String(row.bits))} : null;
    }
    return maskCache[plot.id];
  }
  // 位序见 tools/scripts/hub_plot_mask.py 文档串：1 = 建城时就在的原建筑（房主拆不动），0 = 空气或房主后放的。
  function isOriginal(plot, x, y, z) {
    var m = maskOf(plot);
    if (!m) return true;
    var b = m.box, dx = b[3] - b[0] + 1, dz = b[5] - b[2] + 1;
    var i = ((y - b[1]) * dz + (z - b[2])) * dx + (x - b[0]);
    var byte = m.bytes[i >> 3];
    return byte === undefined ? true : ((byte >> (i & 7)) & 1) === 1;
  }
  function ownerKey(id, field) { return 'ld_plot_' + id + '_' + field; }
  function ownerOf(server, id) {
    var name = String(server.persistentData.getString(ownerKey(id, 'name')));
    if (!name) return null;
    return {name: name, uuid: String(server.persistentData.getString(ownerKey(id, 'uuid')))};
  }
  function owns(p, plot) {
    var o = ownerOf(p.server, plot.id);
    return !!o && o.uuid === String(p.uuid);
  }
  function plotOf(p) {
    for (var i = 0; i < PLOTS.length; i++) if (owns(p, PLOTS[i])) return PLOTS[i];
    return null;
  }
  function shops(server) {
    var out = [];
    PLOTS.forEach(function (plot) {
      var o = ownerOf(server, plot.id);
      if (o) out.push({id: plot.id, name: plot.name, isle: plot.isle, owner: o.name});
    });
    return out;
  }
  // 退房前数「位为 0 又不是空气」的格子：这些就是房主后放的东西，必须拆干净。
  function leftover(lv, plot) {
    var b = plot.box, n = 0;
    for (var y = b[1]; y <= b[4]; y++) for (var z = b[2]; z <= b[5]; z++) for (var x = b[0]; x <= b[3]; x++) {
      if (isOriginal(plot, x, y, z)) continue;
      var id = String(lv.getBlock(x, y, z).id);
      var i = ((y - b[1]) * (b[5] - b[2] + 1) + (z - b[2])) * (b[3] - b[0] + 1) + (x - b[0]);
      var natural = PLOTMASK[plot.id].replaceable || {};
      if (id !== 'minecraft:air' && id !== natural[String(i)]) n++;
    }
    return n;
  }
  function summonPlotLabel(server, plot, owner) {
    var pos = [plot.stand[0] + 0.5, plot.stand[1] + 3, plot.stand[2] + 0.5]
      .map(function (v) { return Number(v).toFixed(3); }).join(' ');
    var text = JSON.stringify([{text: owner + ' 的铺子', color: 'gold', bold: true},
      {text: '\n' + plot.name, color: 'white', bold: false}])
      .replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    server.runCommandSilent('execute in ' + HUB + ' run summon minecraft:text_display ' + pos +
      ' {Tags:["' + PLOT_LABEL + '_' + plot.id + '"],billboard:"center",alignment:"center",view_range:4.0f,background:1073741824,shadow:1b,line_width:300,' +
      'brightness:{sky:15,block:15},transformation:{left_rotation:[0f,0f,0f,1f],right_rotation:[0f,0f,0f,1f],' +
      'translation:[0f,0f,0f],scale:[2f,2f,2f]},text:\'' + text + '\'}');
    tel('plot_label', plot.id, owner);
  }
  // 门牌跟 NPC 一样只生成一次（区块还没加载就留到下次补），标记在存档 data 里。
  function ensurePlotLabel(server, plot) {
    var lv = level(server), key = PLOT_LABEL + '_' + plot.id;
    if (!lv || server.persistentData.getBoolean(key)) return false;
    if (!lv.getChunkSource().hasChunk(plot.stand[0] >> 4, plot.stand[2] >> 4)) return false;
    var o = ownerOf(server, plot.id);
    if (!o) return false;
    summonPlotLabel(server, plot, o.name);
    server.persistentData.putBoolean(key, true);
    return true;
  }
  function ensurePlotLabels(server) {
    PLOTS.forEach(function (plot) { try { ensurePlotLabel(server, plot); } catch (err) { console.warn('[主城] 门牌补位失败 ' + err); } });
  }
  function killPlotLabel(server, plot) {
    server.runCommandSilent('execute in ' + HUB + ' run kill @e[type=minecraft:text_display,tag=' + PLOT_LABEL + '_' + plot.id + ']');
    server.persistentData.remove(PLOT_LABEL + '_' + plot.id);
  }
  function claimPlot(p, id) {
    if (!isHub(p)) return '只有在主城里才能领楼';
    var plot = plotById(id);
    if (!plot) return '没有这栋楼';
    var mine = plotOf(p);
    if (mine) return '你已经领了「' + mine.name + '」：每人只能领一栋';
    var other = ownerOf(p.server, id);
    if (other) return '「' + plot.name + '」已经有人了：' + other.name;
    var data = p.server.persistentData;
    data.putString(ownerKey(id, 'name'), nameOf(p));
    data.putString(ownerKey(id, 'uuid'), String(p.uuid));
    data.putBoolean(ownerKey(id, 'placed'), false);
    ensurePlotLabel(p.server, plot);
    tel('plot_claim', nameOf(p), id + ' ' + plot.name);
    return '领到了「' + plot.name + '」：菜单「传送 · 我的铺子」直接过去，摆上售货机就开张';
  }
  function releasePlot(p, id) {
    var plot = plotById(id);
    if (!plot) return '没有这栋楼';
    if (!owns(p, plot)) return '这栋楼不是你的';
    var lv = level(p.server);
    if (!lv) return '主城维度暂时加载不了';
    var left = leftover(lv, plot);
    if (left) return '楼里还有 ' + left + ' 格你放的方块：拆干净才能退房';
    var data = p.server.persistentData;
    ['name', 'uuid', 'placed'].forEach(function (k) { data.remove(ownerKey(id, k)); });
    killPlotLabel(p.server, plot);
    tel('plot_retire', nameOf(p), id + ' ' + plot.name);
    return '退了「' + plot.name + '」，别人可以领了';
  }
  function plotBack(p) {
    var plot = plotOf(p);
    if (!plot) return '你还没有铺子：中央广场的房管那里领一栋';
    var lv = level(p.server);
    if (!lv) return '主城维度暂时加载不了';
    if (!isHub(p)) recordPrev(p);
    teleport(p, lv, plot.stand[0] + 0.5, plot.stand[1], plot.stand[2] + 0.5, 0, 0);
    ensureSoon(p.server);
    tel('plot_back', nameOf(p), plot.id);
    return '回到你的铺子：' + plot.name;
  }
  function plotVisit(p, id) {
    var plot = plotById(id);
    if (!plot) return '没有这栋楼';
    var o = ownerOf(p.server, id);
    if (!o) return '「' + plot.name + '」还没开张';
    var lv = level(p.server);
    if (!lv) return '主城维度暂时加载不了';
    if (!isHub(p)) recordPrev(p);
    teleport(p, lv, plot.stand[0] + 0.5, plot.stand[1], plot.stand[2] + 0.5, 0, 0);
    ensureSoon(p.server);
    tel('plot_visit', nameOf(p), id + ' ' + o.name);
    return '到了' + o.name + '的「' + plot.name + '」';
  }
  // 箱子类方块＝有容器（原版 Container 的 getContainerSize/getItem）；不认 Java 类，免得多加载一个可能被类过滤拦的类。
  function isContainerBlock(b) {
    try {
      var be = b.entity;
      if (!be) return false;
      return typeof be.getContainerSize === 'function' && typeof be.getItem === 'function';
    } catch (err) { return false; }
  }
  // 别人楼里的箱子开不了；莱特曼（Lightman's Currency）的售货机、收银台得让客人用，那是开店的全部意义。
  function onPlotUse(e) {
    if (String(e.level.dimension) !== HUB) return false;
    var p = e.player;
    if (!p || !p.isPlayer() || isAdmin(p)) return false;
    if (String(e.hand) !== 'MAIN_HAND') return false;
    var b = e.block, x = Number(b.x), y = Number(b.y), z = Number(b.z);
    var plot = plotAt(x, y, z);
    if (!plot || owns(p, plot) || !isContainerBlock(b)) return false;
    var id = String(b.id);
    if (id.indexOf('lightmanscurrency:') === 0) return false;
    tel('protect', nameOf(p), 'plot_open ' + plot.id);
    return true;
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
        ' {Tags:["ld_hub_label"],billboard:"center",alignment:"center",view_range:4.0f,background:1073741824,shadow:1b,line_width:300,' +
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
      b.x + ' ' + b.y + ' ' + b.z + ' {Tags:["' + BOARD_TAG + '"],billboard:"center",alignment:"center",line_width:200,text:\'""\'}');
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
    var b = e.block, x = Number(b.x), y = Number(b.y), z = Number(b.z);
    var plot = plotAt(x, y, z);
    if (plot) {
      if (owns(p, plot)) {
        if (!isOriginal(plot, x, y, z)) return false;   // 房主拆自己后放的方块
        tel('protect', nameOf(p), 'plot_original');
        p.setStatusMessage(Text.yellow(cfg.messages.protected));
        return true;
      }
      tel('protect', nameOf(p), 'plot_break');
      p.setStatusMessage(Text.yellow(cfg.messages.protected));
      return true;
    }
    tel('protect', nameOf(p), 'break');
    p.setStatusMessage(Text.yellow(cfg.messages.protected));
    return true;
  }
  function onPlace(e) {
    if (String(e.getLevel().dimension) !== HUB) return false;
    var en = e.getEntity();
    if (!en || !en.isPlayer() || isAdmin(en)) return false;
    var b = e.block, x = Number(b.x), y = Number(b.y), z = Number(b.z);
    var plot = plotAt(x, y, z);
    if (plot) {
      if (owns(en, plot)) {
        // 放置事件发生在改格之后；取消会由原生流程还原方块和手中物品，含叠放。
        if (isOriginal(plot, x, y, z)) {
          tel('protect', nameOf(en), 'plot_original');
          en.setStatusMessage(Text.yellow(cfg.messages.protected));
          return true;
        }
        if (!en.server.persistentData.getBoolean(ownerKey(plot.id, 'placed'))) {
          en.server.persistentData.putBoolean(ownerKey(plot.id, 'placed'), true);
          tel('plot_place', nameOf(en), plot.id + ' ' + plot.name);
        }
        return false;
      }
      tel('protect', nameOf(en), 'plot_place');
      en.setStatusMessage(Text.yellow(cfg.messages.protected));
      return true;
    }
    tel('protect', nameOf(en), 'place');
    en.setStatusMessage(Text.yellow(cfg.messages.protected));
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
    p.setStatusMessage(Text.yellow(cfg.messages.protected));
    return true;
  }
  function onBoom(e) {
    var who = '?';
    try { var ex = e.getExploder(); if (ex && ex.isPlayer()) who = nameOf(ex); } catch (err) {}
    tel('protect', who, 'explosion');
    return true;
  }

  return {cfg: cfg, tel: tel, warp: warp, ensureLabels: ensureLabels, telLog: telLog, level: level, isHub: isHub, isAdmin: isAdmin, isNew: isNew,
    onLogin: onLogin, onRespawn: onRespawn, respawnedAtHome: respawnedAtHome, ensureSign: ensureSign, toHub: toHub, fromHub: fromHub, backTarget: backTarget, prevOf: prevOf,
    catchVoid: catchVoid, ensureNpcs: ensureNpcs, npcPage: npcPage, npcCommand: npcCommand, npcInteract: npcInteract,
    noteLevel: noteLevel, boardLines: boardLines, refreshBoard: refreshBoard,
    onHurt: onHurt, onBreak: onBreak, onPlace: onPlace, onBucket: onBucket, onBoom: onBoom,
    onNpcClick: onNpcClick,
    plots: PLOTS, plotById: plotById, plotAt: plotAt, isOriginal: isOriginal, leftover: leftover,
    plotOf: plotOf, plotOwner: ownerOf, shops: shops, claimPlot: claimPlot, releasePlot: releasePlot,
    plotBack: plotBack, plotVisit: plotVisit, ensurePlotLabels: ensurePlotLabels, onPlotUse: onPlotUse};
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
    try { LDHub.refreshBoard(server); LDHub.ensureSign(server); LDHub.ensurePlotLabels(server); } catch (err) { console.warn('[主城] 看板刷新失败 ' + err); }
  });
});
EntityEvents.beforeHurt('minecraft:player', e => tryCancel(e, LDHub.onHurt));
BlockEvents.broken(e => tryCancel(e, LDHub.onBreak));
BlockEvents.placed(e => tryCancel(e, LDHub.onPlace));
LevelEvents.beforeExplosion('liandong:hub', e => tryCancel(e, LDHub.onBoom));
BlockEvents.rightClicked(e => tryCancel(e, LDHub.onBucket));
BlockEvents.rightClicked(e => tryCancel(e, LDHub.onPlotUse));
ItemEvents.rightClicked(e => tryCancel(e, LDHub.onBucket));
ItemEvents.entityInteracted(e => tryCancel(e, LDHub.onNpcClick));
