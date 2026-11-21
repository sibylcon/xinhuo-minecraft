// H2 主城脚本：liandong:hub 的进出、掉落接住、保护、功能点 NPC 与遥测。
// 数据在 kubejs/config/liandong_hub.json，设计见 docs/改造/09-驿站主城规划.md 第4节。
var LDHub = (() => {
  var cfg = JSON.parse(String(JsonIO.readString('kubejs/config/liandong_hub.json')));
  var DamageTypes = Java.loadClass('net.minecraft.world.damagesource.DamageTypes');
  var BedBlock = Java.loadClass('net.minecraft.world.level.block.BedBlock');
  var BlockPos = Java.loadClass('net.minecraft.core.BlockPos');
  var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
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
  function recordDeath(p) {
    if (!p || !p.isPlayer() || isHub(p)) return;
    try {
      var tag = p.persistentData.getCompound('ld_last_death');
      tag.putString('dim', String(p.serverLevel().dimension));
      tag.putDouble('x', Number(p.getX()));
      tag.putDouble('y', Number(p.getY()));
      tag.putDouble('z', Number(p.getZ()));
      tag.putBoolean('free_ready', true);
      p.persistentData.put('ld_last_death', tag);
    } catch (err) {}
  }
  function backToDeath(p) {
    if (!p || !p.persistentData || !p.persistentData.contains('ld_last_death')) {
      throw Error('当前没有可返回的遗体坐标记录');
    }
    var tag = p.persistentData.getCompound('ld_last_death');
    if (!tag.getBoolean('free_ready')) throw Error('本次免费回尸点已使用过');
    var dim = String(tag.getString('dim'));
    var x = Number(tag.getDouble('x')), y = Number(tag.getDouble('y')), z = Number(tag.getDouble('z'));
    var found = null;
    p.server.getAllLevels().forEach(l => { if (!found && String(l.dimension) === dim) found = l; });
    if (!found) throw Error('目标维度暂不可达');
    tag.putBoolean('free_ready', false);
    p.persistentData.put('ld_last_death', tag);
    teleport(p, found, x, y + 0.2, z, p.getYRot(), p.getXRot());
    if (typeof LDSpawnSafety !== 'undefined' && LDSpawnSafety.grant) LDSpawnSafety.grant(p, 8, 4);
    else p.server.runCommandSilent('effect give ' + nameOf(p) + ' minecraft:resistance 8 4 true');
    return '已免费送回最近遗体附近，附短暂无伤缓冲';
  }
  function onRespawn(p, endConquered) {
    if (endConquered || isHub(p) || respawnedAtHome(p)) return false;
    // 无床回城清掉旧的进城前坐标，但完整保留 ld_last_death 供玩家免费回去捡装备！
    p.persistentData.remove(PREV);
    p.server.scheduleInTicks(1, function () {
      var msg = cfg.messages.respawn;
      if (p.persistentData.contains('ld_last_death')) {
        var d = p.persistentData.getCompound('ld_last_death');
        if (d.getBoolean('free_ready')) {
          msg = '你已平安回到主城整备；「薪火仪 → 行旅星图」可免费回返遗体附近一次（' +
            Math.round(d.getDouble('x')) + ', ' + Math.round(d.getDouble('y')) + ', ' + Math.round(d.getDouble('z')) + '）';
        }
      }
      if (typeof XHUiBus !== 'undefined') XHUiBus.chat(p, 'travel', '§e' + msg);
      else p.tell(Text.yellow(msg));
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
    if (prev && prev.dim !== 'liandong:hunting' && prev.dim !== 'liandong:resource') return {kind: 'prev', dim: prev.dim, x: prev.x, y: prev.y, z: prev.z,
      yaw: prev.yRot, pitch: prev.xRot};
    var bp = p.getRespawnPosition();  // 1.21.1 直接给坐标，没设过床为 null
    if (bp && String(p.getRespawnDimension().location()) !== 'liandong:hunting' && String(p.getRespawnDimension().location()) !== 'liandong:resource') {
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
    if (e.getSource().is(DamageTypes.FELL_OUT_OF_WORLD)) catchVoid(p);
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
      if (npc.old_x !== undefined && !lv.getChunkSource().hasChunk(npc.old_x >> 4, npc.old_z >> 4)) return;
      var existing = npcAt(lv, npc);
      var oldKey = npc.legacy_name ? 'ld_hub_npc_' + npc.legacy_name + (npc.legacy_rev ? '#' + npc.legacy_rev : '') : null;
      // 旧实体区块可能还在异步载入；旧标记存在时等待它，避免生成第二个 NPC。
      if (!existing && oldKey && data.getBoolean(oldKey)) return;
      if (!existing) { spawnNpc(lv, npc); added++; }
      else {
        existing.setCustomName(Text.of(String(npc.name)));
        existing.setPos(Number(npc.x) + 0.5, Number(npc.y), Number(npc.z) + 0.5);
      }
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
        try { ensureNpcs(server); ensureWildGate(server); } catch (err) { console.warn('[主城] NPC 补位失败 ' + err); }
      });
    });
  }
  function ensureWildGate(server) {
    var lv = level(server), data = server.persistentData, key = 'ld_hub_w5_wild_gate_ready';
    if (!lv || data.getBoolean(key) || !lv.getChunkSource().hasChunk(0, -1)) return;
    var frame = [];
    for (var y = 100; y <= 103; y++) { frame.push(new BlockPos(5,y,-1)); frame.push(new BlockPos(7,y,-1)); }
    frame.push(new BlockPos(6,103,-1));
    // 所有新框架位置必须为空，避免动到城建与玩家物件。
    if (!frame.every(function (pos) { return lv.getBlockState(pos).isAir(); }) ||
        !lv.getBlockState(new BlockPos(6,99,-1)).isSolid() || !lv.getBlockState(new BlockPos(6,100,-1)).isAir()) return;
    frame.forEach(function (pos) { lv.setBlock(pos, Blocks.OBSIDIAN.defaultBlockState(), 3); });
    var caption = JSON.stringify({text:'§b▶ 踏入生存原野（免费）'}).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
    server.runCommandSilent('execute in ' + HUB + ' run summon minecraft:text_display 6.5 104.4 -0.5 {Tags:["ld_wild_gate"],billboard:"center",alignment:"center",text:\'' + caption + '\'}');
    data.putBoolean(key, true);
  }
  var expeditionGates = [
    {id:'resource', x:34, y:75, z:196, page:'travel', label:'§b资源界之门'},
    {id:'hunting', x:50, y:74, z:198, page:'hunting', label:'§c荒原猎场总门'}
  ];
  var altarSpots = [[40,75,200],[37,75,199],[43,75,200],[39,75,203],[34,75,199],
    [42,75,203],[47,74,198],[30,75,197],[35,75,202],[46,75,201]];
  function ensureForge(server) {
    var lv = level(server); if (!lv) return;
    var registry = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').BLOCK;
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var stations = [
      {key:'smith',x:-209,y:83,z:-47,id:'minecraft:smithing_table'},
      {key:'reforge',x:-207,y:83,z:-48,id:'apotheosis:reforging_table'},
      {key:'books',x:-204,y:83,z:-48,id:'minecraft:bookshelf'},
      {key:'enchant',x:-202,y:83,z:-44,id:'minecraft:enchanting_table'}
    ];
    stations.forEach(function (s) {
      var key = 'ld_hub_forge_' + s.key;
      if (server.persistentData.getBoolean(key) || !lv.getChunkSource().hasChunk(s.x >> 4,s.z >> 4)) return;
      var pos = new BlockPos(s.x,s.y,s.z), current = lv.getBlockState(pos);
      if (String(current.getBlock().getId()) === s.id) { server.persistentData.putBoolean(key,true); return; }
      if (!current.isAir() || !lv.getBlockState(pos.below()).isSolid()) return;
      var id = RL.parse(s.id);
      if (!registry.containsKey(id)) return;
      lv.setBlock(pos,registry.get(id).defaultBlockState(),3);
      if (String(lv.getBlockState(pos).getBlock().getId()) === s.id) server.persistentData.putBoolean(key,true);
    });
  }
  function ensureAltars(p) {
    if (Math.abs(Number(p.getX()) - 40) > 48 || Math.abs(Number(p.getZ()) - 197) > 48) return;
    var lv = p.serverLevel(), data = p.server.persistentData;
    if (!altarSpots.every(function (a) { return lv.getChunkSource().hasChunk(a[0] >> 4,a[2] >> 4); })) return;
    var key = 'ld_hub_stage_altars_v1', stage = Math.max(0, Math.min(9, Number(LDLevel.stage(p))));
    p.server.getPlayerList().getPlayers().forEach(function (q) { stage = Math.max(stage, Math.min(9, Number(LDLevel.stage(q)))); });
    if (!data.contains('ld_hub_highest_stage') || stage > data.getInt('ld_hub_highest_stage')) data.putInt('ld_hub_highest_stage',stage);
    var highest = Number(data.getInt('ld_hub_highest_stage'));
    if (!data.getBoolean(key)) {
      if (!altarSpots.every(function (a) { return lv.getBlockState(new BlockPos(a[0],a[1],a[2])).isAir() &&
        lv.getBlockState(new BlockPos(a[0],a[1]-1,a[2])).isSolid(); })) return;
      data.putBoolean(key,true);
    } else if (data.contains(key + '_stage') && Number(data.getInt(key + '_stage')) === highest) return;
    altarSpots.forEach(function (a,i) {
      var pos = new BlockPos(a[0],a[1],a[2]), block = lv.getBlockState(pos).getBlock();
      var id = String(block.getId());
      if (!lv.getBlockState(pos).isAir() && id !== 'minecraft:soul_torch' && id !== 'minecraft:redstone_torch') return;
      var torch = i <= highest ? 'minecraft:soul_torch' : 'minecraft:redstone_torch[lit=false]';
      p.server.runCommandSilent('execute in ' + HUB + ' run setblock ' + a[0] + ' ' + a[1] + ' ' + a[2] + ' ' + torch);
    });
    data.putInt(key + '_stage',highest);
  }
  function ensureExpeditionGates(server) {
    var lv = level(server); if (!lv) return;
    expeditionGates.forEach(function (g) {
      var key = 'ld_hub_expedition_gate_' + g.id;
      if (server.persistentData.getBoolean(key) || !lv.getChunkSource().hasChunk(g.x >> 4, g.z >> 4)) return;
      var frame = [], floor = [];
      for (var y = g.y; y < g.y + 4; y++) { frame.push(new BlockPos(g.x-1,y,g.z)); frame.push(new BlockPos(g.x+1,y,g.z)); }
      frame.push(new BlockPos(g.x,g.y+3,g.z));
      [-1,0,1].forEach(function (dx) { floor.push(new BlockPos(g.x+dx,g.y-1,g.z)); });
      if (!frame.every(function (pos) { return lv.getBlockState(pos).isAir(); }) ||
          !floor.every(function (pos) { return lv.getBlockState(pos).isSolid(); })) return;
      frame.forEach(function (pos) { lv.setBlock(pos,Blocks.POLISHED_DEEPSLATE.defaultBlockState(),3); });
      var caption = JSON.stringify({text:g.label}).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
      server.runCommandSilent('execute in ' + HUB + ' run summon minecraft:text_display ' + (g.x+0.5) + ' ' + (g.y+4.3) + ' ' + (g.z+0.5) +
        ' {billboard:"center",alignment:"center",Tags:["ld_expedition_gate_' + g.id + '"],text:\'' + caption + '\'}');
      server.persistentData.putBoolean(key,true);
    });
  }
  var gateCooldown = {}, dummyHits = {}, dummyCritical = {};
  function fromWildGate(p) {
    var target = backTarget(p);
    if (target.dim !== 'minecraft:overworld') {
      var pos = p.getRespawnPosition();
      if (pos && String(p.getRespawnDimension().location()) === 'minecraft:overworld') {
        target = {dim:'minecraft:overworld',x:pos.getX(),y:pos.getY(),z:pos.getZ(),yaw:p.getRespawnAngle(),pitch:0};
      } else {
        pos = p.server.overworld().getSharedSpawnPos();
        target = {dim:'minecraft:overworld',x:pos.getX(),y:pos.getY(),z:pos.getZ(),yaw:0,pitch:0};
      }
    }
    teleport(p,p.server.overworld(),target.x+0.5,target.y,target.z+0.5,target.yaw,target.pitch);
  }
  function gateTick(p) {
    if (!p || !p.isPlayer() || !isHub(p)) return;
    p.getFoodData().setExhaustion(0);
    if (Number(p.server.tickCount) % 5 !== 0) return;
    ensureWildGate(p.server);
    ensureExpeditionGates(p.server);
    if (Math.abs(Number(p.getX()) + 206) < 48 && Math.abs(Number(p.getZ()) + 43) < 48) ensureForge(p.server);
    if (Number(p.server.tickCount) % 100 === 0) ensureAltars(p);
    var uid = String(p.uuid), now = Date.now();
    if (!gateCooldown[uid] || now >= gateCooldown[uid]) expeditionGates.forEach(function (g) {
      if (!p.server.persistentData.getBoolean('ld_hub_expedition_gate_' + g.id)) return;
      if (Math.abs(Number(p.getX()) - g.x - 0.5) > 0.65 || Math.abs(Number(p.getZ()) - g.z - 0.5) > 0.65 || Math.abs(Number(p.getY()) - g.y) > 2) return;
      gateCooldown[uid] = now + 5000;
      LDGui.open(p,g.page);
    });
    if (!p.server.persistentData.getBoolean('ld_hub_w5_wild_gate_ready')) return;
    if (Number(p.server.tickCount) % 20 === 0 && Math.abs(Number(p.getX()) - 6.5) < 20 && Math.abs(Number(p.getZ()) + 0.5) < 20) {
      p.server.runCommandSilent('execute in ' + HUB + ' run particle minecraft:portal 6.5 101.5 -0.5 0.3 0.7 0.1 0.02 4 force');
      p.server.runCommandSilent('execute in ' + HUB + ' run particle minecraft:end_rod 6.5 101.5 -0.5 0.3 0.7 0.1 0.01 1 force');
    }
    if (Math.abs(Number(p.getX()) - 6.5) > 0.65 || Math.abs(Number(p.getZ()) + 0.5) > 0.65 || Math.abs(Number(p.getY()) - 100) > 2) return;
    fromWildGate(p);
    if (!isHub(p)) {
      p.server.runCommandSilent('execute as ' + nameOf(p) + ' at @s run playsound minecraft:entity.allay.ambient_with_item player @s ~ ~ ~ 0.5 1.2');
      p.tell(Text.of('§b[行旅] 风从原野吹来，愿你一路平安。'));
    }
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
    try { greet(p, page, npcCommand(target)); }
    catch (err) { console.warn('[主城] 问候未能送达 ' + err); }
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
  var greetings = {
    hub_warp: '§b[行旅] 阿川解开缆绳：「风向正好，报个岛名，这就送你过去。」',
    hub_plot: '§e[工坊] 沈墨翻开地契簿：「雅摊、中铺、大阁各有门面，挑间合眼缘的，在云海扎下你的招牌。」',
    orders: '§e[工坊] 秦歌拍了拍悬赏木牌：「今日新贴的货单都还热乎，顺手接两张，路费就回来了。」',
    atlas: '§7[低语] 温书轻扶镜框：「世间奇物散落四方，若捡着稀罕物件，不妨带来馆里留个名。」',
    shop: '§e[工坊] 钱满仓拨响算盘：「铜钱流水才生财，今天是来置办货料，还是来兑铜换金？」',
    bosses: '§6[薪火] 萧烈按剑而立：「想见识真正的大敌？拿好讨伐图录，去叫那些霸主听听你的名号！」',
    isle_fishing: '§7[低语] 老沧收起竹竿：「潮起时鱼最肥，拿把新拌的饵去试试手气。」',
    isle_farming: '§7[低语] 麦香擦了擦手心泥土：「地不亏人，多尝几味鲜菜，身子骨自然硬朗。」',
    isle_husbandry: '§7[低语] 阿古笑着扬鞭：「羊群见了魔源暖光可欢实着呢，带点草料去照看它们吧。」',
    isle_mining: '§e[工坊] 石刚敲了敲矿镐：「好矿藏在深处，镐头利、火把足，下井才踏实。」',
    isle_engineering: '§e[工坊] 公输抹了把机油：「齿轮咬对了齿，水轮一转就能替你省下十倍力气。」',
    isle_arcana: '§7[低语] 白薇指尖跃起紫火：「魔源如水，顺其势而引之，卷轴与法杖自会回应你。」'
    ,promotion: '§6[薪火] 祝融轻敲铜钟：「十阶长阶就在眼前，你今日是为证道而来，还是赴远征之约？」'
    ,isle_nw_project: '§e[工坊] 鲁衡展平一卷蓝图：「好器物不怕晚，攒够铜钱或备齐捐料，林间秘宝随时为你开库。」'
    ,quench: '§e[工坊] 铁山拎起铁钳指着炉口：「趁火旺，把趁手的家伙拿上来淬两锤，出门左转还有木桩试刀！」'
  };
  var guideGreetings = [
    '§7[低语] 季明拂去炉边微灰：「初来云海不必慌张，穿过右手星门，去原野安下你的第一座营火吧。」',
    '§7[低语] 季明微笑颔首：「风里带着铁锈与草药的香气，看来你已在诸界闯出名堂。」',
    '§7[低语] 季明目露赞许：「星网与远征皆入你手，主城的灯火因你而更亮了几分。」',
    '§7[低语] 季明拱手致敬：「薪火传至今日，已该由你为后来者照亮前路了。」'
  ];
  var greetingAt = {};
  function greet(p, page, command) {
    // 新手原句指向星门；地标尚未落地时先不发送，避免误导新玩家。
    if (page === 'next' && LDLevel.stage(p) < 2 && !p.server.persistentData.getBoolean('ld_hub_w5_wild_gate_ready')) return;
    var line = page === 'next' ? guideGreetings[LDLevel.stage(p) < 2 ? 0 : LDLevel.stage(p) < 5 ? 1 : LDLevel.stage(p) < 8 ? 2 : 3] :
      command === 'market' ? '§e[工坊] 柳千金折扇轻摇：「稀世神装与奇珍全在拍台之上，眼力到了，捡漏只在弹指间。」' : greetings[page];
    if (!line) return;
    var id = String(p.uuid), now = Date.now();
    if (greetingAt[id] && now - greetingAt[id] < 3000) return;
    greetingAt[id] = now;
    p.tell(Text.of(line));
    p.server.runCommandSilent('execute as ' + nameOf(p) + ' at @s run playsound minecraft:entity.villager.ambient player @s ~ ~ ~ 0.3 1.2');
  }
  function forgetGreeting(p) { var id = String(p.uuid); delete greetingAt[id]; delete gateCooldown[id]; delete dummyHits[id]; delete dummyCritical[id]; }
  function noteDummyCritical(e) {
    var target = e.getTarget(), p = e.getEntity();
    if (!target || !p || !target.getTags().contains('ld_dummy_sanctum')) return;
    dummyCritical[String(p.uuid)] = {time:Date.now(), critical:!!e.isCriticalHit()};
  }
  function showDummyDamage(e) {
    var target = e.entity, p = e.source.player;
    if (!target || !p || !target.getTags().contains('ld_dummy_sanctum')) return;
    var id = String(p.uuid), now = Date.now(), hit = Number(e.damage);
    if (!Number.isFinite(hit) || hit < 0) return;
    var rows = (dummyHits[id] || []).filter(function (v) { return now - v.time <= 5000; });
    rows.push({time:now, damage:hit}); dummyHits[id] = rows;
    var total = rows.reduce(function (n, v) { return n + v.damage; }, 0);
    var critical = dummyCritical[id] && now - dummyCritical[id].time < 1000 && dummyCritical[id].critical;
    delete dummyCritical[id];
    var magic = '—';
    try {
      var R = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries'), RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var holder = R.ATTRIBUTE.getHolder(RL.parse('irons_spellbooks:spell_power'));
      if (holder.isPresent() && p.getAttribute(holder.get()) !== null) magic = String(Math.round(Number(p.getAttributeValue(holder.get())) * 100) / 100);
    } catch (err) {}
    p.setStatusMessage(Text.of('§e这一击 ' + Math.round(hit * 10) / 10 + (critical ? ' §6暴击' : '') +
      ' §7｜近5秒 ' + Math.round(total * 2) / 10 + '/秒 §d｜法强 ' + magic));
  }
  function onBed(e) {
    if (String(e.level.dimension) !== HUB || !e.player) return false;
    if (!(e.level.getBlockState(e.block.pos).getBlock() instanceof BedBlock)) return false;
    e.player.setStatusMessage(Text.of('§7主城的灯火守着你，安家歇息还请回到原野。'));
    return true;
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
  var PlotChunkPos = Java.loadClass('net.minecraft.world.level.ChunkPos');
  var PlotTicket = Java.loadClass('net.minecraft.server.level.TicketType');
  var releaseChecks = {};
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
    if (name) return {name: name, uuid: String(server.persistentData.getString(ownerKey(id, 'uuid'))), legacy:true, paid:0};
    var ledger = typeof LDShop !== 'undefined' ? LDShop.getLedger() : null;
    if (!ledger || !ledger.players || !ledger.pending) return null;
    var ids = Object.keys(ledger.players);
    for (var i = 0; i < ids.length; i++) {
      var uid = ids[i], row = ledger.players[uid], pending = ledger.pending[uid];
      var hold = row && row.hub_plot;
      // 退款尚未确认前，旧产权仍视为占用；恢复时按账本原规则判定提交。
      if ((!hold || hold.id !== id) && pending && pending.before) hold = pending.before.hub_plot;
      if (hold && hold.id === id) return {name:String(hold.name),uuid:uid,legacy:false,paid:Number(hold.paid)};
    }
    return null;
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
  function preparePlot(lv, plot) {
    var b = plot.box, ready = true, source = lv.getChunkSource();
    for (var cx = b[0] >> 4; cx <= (b[3] >> 4); cx++) for (var cz = b[2] >> 4; cz <= (b[5] >> 4); cz++) {
      if (source.getChunkNow(cx,cz)) continue;
      ready = false;
      // 使用带自然过期时间的区域票，不取消或覆盖其他窗口的强制加载票。
      var pos = new PlotChunkPos(cx,cz), ticketId = new BlockPos(cx * 16, b[1], cz * 16);
      source.addRegionTicket(PlotTicket.PORTAL,pos,1,ticketId);
    }
    return ready;
  }
  function leftover(lv, plot) {
    if (!preparePlot(lv,plot)) return -1;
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
    PLOTS.forEach(function (plot) { try {
      if (!ownerOf(server, plot.id) && server.persistentData.getBoolean(PLOT_LABEL + '_' + plot.id)) killPlotLabel(server, plot);
      else ensurePlotLabel(server, plot);
    } catch (err) { console.warn('[主城] 门牌补位失败 ' + err); } });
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
    if (!LDShop.getLedger()) throw Error('商铺账册暂时不可用');
    var result = LDShop.transact(p.server, p, 'hub_plot_claim', id);
    ensurePlotLabel(p.server, plot);
    tel('plot_claim', nameOf(p), id + ' ' + plot.name);
    return result;
  }
  function releasePlot(p, id) {
    var plot = plotById(id);
    if (!plot) return '没有这栋楼';
    if (!owns(p, plot)) return '这栋楼不是你的';
    var lv = level(p.server);
    if (!lv) return '主城维度暂时加载不了';
    var left = leftover(lv, plot);
    if (left < 0) return '铺子正在准备，请稍候再确认退铺。';
    if (left) return '楼里还有 ' + left + ' 格你放的方块：拆干净才能退房';
    var owner = ownerOf(p.server, id), result;
    if (owner.legacy) {
      var data = p.server.persistentData;
      ['name', 'uuid', 'placed'].forEach(function (k) { data.remove(ownerKey(id, k)); });
      result = '已退还「' + plot.name + '」，原有免费产权无购置款可退。';
    } else {
      var uid = String(p.uuid); releaseChecks[uid] = id;
      try { result = LDShop.transact(p.server, p, 'hub_plot_release', id); }
      finally { delete releaseChecks[uid]; }
    }
    killPlotLabel(p.server, plot);
    tel('plot_retire', nameOf(p), id + ' ' + plot.name);
    return result;
  }
  function registerPlotTransactions() {
    LDShop.registerKind('hub_plot_claim', function (ctx) {
      var p = ctx.player, plot = plotById(ctx.key);
      if (!plot || !isHub(p) || plotOf(p) || ownerOf(p.server, plot.id)) throw Error('这间铺子已有归处');
      if (Number(LDLevel.stage(p)) < Number(plot.stage)) throw Error('点燃所需阶位后再来选铺吧');
      if (!Number.isSafeInteger(Number(plot.price)) || Number(plot.price) < 0) throw Error('铺子价格暂时不可用');
      ctx.money(-Number(plot.price));
      ctx.next.hub_plot = {id:plot.id, name:nameOf(p), paid:Number(plot.price)};
      return {delta:-Number(plot.price), message:'已领下「' + plot.name + '」，愿你的招牌在云海长明。'};
    });
    LDShop.registerKind('hub_plot_release', function (ctx) {
      var p = ctx.player, plot = plotById(ctx.key), held = ctx.before && ctx.before.hub_plot;
      if (!plot || !held || held.id !== plot.id || !owns(p,plot)) throw Error('这间铺子不在你的名下');
      if (releaseChecks[String(p.uuid)] !== plot.id) throw Error('请从铺子页面确认退铺');
      var paid = Number(held.paid);
      if (!Number.isSafeInteger(paid) || paid < 0 || paid > 1000000) throw Error('铺子购置记录暂时不可用');
      var refund = Math.floor(paid * 0.7);
      delete ctx.next.hub_plot; ctx.money(refund);
      return {delta:refund, message:'已退还「' + plot.name + '」，取回 ' + ctx.formatCoins(refund) + '。'};
    });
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
    onNpcClick: onNpcClick, onBed: onBed, forgetGreeting: forgetGreeting, gateTick: gateTick, noteDummyCritical:noteDummyCritical, showDummyDamage:showDummyDamage,
    plots: PLOTS, plotById: plotById, plotAt: plotAt, isOriginal: isOriginal, leftover: leftover, preparePlot:preparePlot, registerPlotTransactions:registerPlotTransactions,
    plotOf: plotOf, plotOwner: ownerOf, shops: shops, claimPlot: claimPlot, releasePlot: releasePlot,
    plotBack: plotBack, plotVisit: plotVisit, ensurePlotLabels: ensurePlotLabels, onPlotUse: onPlotUse,
    recordDeath: recordDeath, backToDeath: backToDeath};
})();
EntityEvents.death('minecraft:player', e => { try { LDHub.recordDeath(e.entity); } catch (err) {} });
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
  LDHub.registerPlotTransactions();
  if (typeof LDDummy !== 'undefined' && LDDummy.cfg && !LDDummy.cfg.dummies.some(d => d.id === 'sanctum')) {
    LDDummy.cfg.dummies.push({id:'sanctum',name:'淬火秘阁 · 试伤木桩',x:-208,y:83,z:-48,yaw:0,armor:0,toughness:0});
    var existingAfter = LDDummy.onAfter;
    LDDummy.onAfter = function (event) { existingAfter(event); LDHub.showDummyDamage(event); };
  }
  server.scheduleRepeatingInTicks(LDHub.cfg.board.refresh_ticks, function () {
    try { LDHub.refreshBoard(server); LDHub.ensureSign(server); LDHub.ensurePlotLabels(server); } catch (err) { console.warn('[主城] 看板刷新失败 ' + err); }
  });
});
EntityEvents.beforeHurt('minecraft:player', e => tryCancel(e, LDHub.onHurt));
BlockEvents.broken(e => tryCancel(e, LDHub.onBreak));
BlockEvents.placed(e => tryCancel(e, LDHub.onPlace));
LevelEvents.beforeExplosion('liandong:hub', e => tryCancel(e, LDHub.onBoom));
BlockEvents.rightClicked(e => tryCancel(e, LDHub.onBucket));
BlockEvents.rightClicked(e => tryCancel(e, LDHub.onBed));
BlockEvents.rightClicked(e => tryCancel(e, LDHub.onPlotUse));
ItemEvents.rightClicked(e => tryCancel(e, LDHub.onBucket));
ItemEvents.entityInteracted(e => tryCancel(e, LDHub.onNpcClick));
PlayerEvents.loggedOut(e => LDHub.forgetGreeting(e.player));
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.tick.PlayerTickEvent$Post'), e => LDHub.gateTick(e.getEntity()));
NativeEvents.onEvent(Java.loadClass('net.neoforged.bus.api.EventPriority').LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.player.CriticalHitEvent'), e => LDHub.noteDummyCritical(e));
