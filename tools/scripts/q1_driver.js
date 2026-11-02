// Q1 客户端驱动器（仅装入隔离测试客户端 tools/client-test，不进 pack、不影响线上）
// 用途：按 tools/reports/q1/cmd.txt 追加的命令，模拟玩家按键/转视角/点击物品栏，
//       只读取游戏状态写日志。不使用 /give、/tp、/gamemode、/time 等改状态命令。
// 与玩家操作的差别只在“谁按的键”，移动/挖掘/合成/开关界面都走原版客户端逻辑。
var Q1_CMD = 'q1-cmd.json';
var Q1_RES = 'q1-res.json';
var Q1_STATE = 'q1-state.json';
var Q1 = { t: 0, job: null, queue: [], seq: -1, ready: false, errT: -999, res: null, state: null, dirty: false, stateDirty: false };

function q1Load(n) { return Java.loadClass(n); }
// KubeJS 客户端禁用了 java.io.FileWriter；用 KubeJS 自带 JsonIO 读指令、写日志。
function q1File(name) { return name; }
function q1Now() {
  try { return String(Java.loadClass('java.time.LocalTime').now()).substring(0, 8); } catch (e) { return '-'; }
}
function q1res(s) {
  try {
    if (Q1.res == null) Q1.res = new (Java.loadClass('java.util.ArrayList'))();
    Q1.res.add('[' + q1Now() + ' t' + Q1.t + '] ' + s);
    if (Q1.res.size() > 800) Q1.res.remove(0);
    Q1.dirty = true;
  } catch (e) { console.error('[Q1] res 失败 ' + e); }
}
function q1Flush() {
  try {
    if (Q1.dirty && Q1.res != null) { JsonIO.write(Q1_RES, Q1.res); Q1.dirty = false; }
    if (Q1.stateDirty && Q1.state != null) { JsonIO.write(Q1_STATE, Q1.state); Q1.stateDirty = false; }
  } catch (e) { console.error('[Q1] flush 失败 ' + e); }
}
function q1ReadCmd() {
  // 指令文件：{"seq":N,"script":"cmd;cmd"}；兼容 JsonObject（.get）与 JS 对象（.seq）
  try {
    var d = JsonIO.read(Q1_CMD);
    if (d == null) return null;
    var seq = null, script = null;
    try { seq = d.get('seq'); script = d.get('script'); } catch (e) {}
    if (seq == null || script == null) { try { seq = d.seq; script = d.script; } catch (e) {} }
    if (seq == null || script == null) { q1res('CMDFILE 结构不符'); return null; }
    return String(seq).replace(/[\s\"]/g, '') + '|' + String(script);
  } catch (e) { q1res('ERR 读指令 ' + e); return null; }
}
function q1ItemId(stack) {
  // 不用 BuiltInRegistries（KubeJS 类过滤器会拦）；改读 Item 的 descriptionId，形如 item.minecraft.oak_log
  try {
    if (stack.isEmpty()) return 'air';
    return String(stack.getItem().getDescriptionId());
  } catch (e) { return '?'; }
}
function q1ItemName(stack) {
  try { return stack.getHoverName().getString(); } catch (e) { return '?'; }
}
function q1BlockName(state) {
  try { return state.getBlock().getName().getString(); } catch (e) { return '?'; }
}
function q1RelPos(client, x, y, z) {
  var p = client.player;
  var ax = Math.floor(p.getX()), ay = Math.floor(p.getY()), az = Math.floor(p.getZ());
  return p.blockPosition().offset(x - ax, y - ay, z - az);
}
function q1BlockState(client, x, y, z) {
  try { return client.level.getBlockState(q1RelPos(client, x, y, z)); }
  catch (e) { return null; }
}
function q1BlockId(client, x, y, z) {
  var st = q1BlockState(client, x, y, z);
  if (st == null) return '?';
  try { return String(st.getBlock().getDescriptionId()); } catch (e) { return '?'; }
}
function q1SlotCode(slot) { return 'slot' + slot.index + '=' + q1ItemId(slot.getItem()) + 'x' + slot.getItem().getCount(); }

function q1SetRot(client, yaw, pitch) {
  var p = client.player, note = 'ok';
  try { p.yRot = yaw; p.xRot = pitch; p.yRotO = yaw; p.xRotO = pitch; }
  catch (e) { note = 'field ERR:' + e; }
  return note;
}

function q1Face(client, x, y, z) {
  var p = client.player;
  var dx = x + 0.5 - p.getX(), dy = y + 0.5 - (p.getY() + 1.62), dz = z + 0.5 - p.getZ();
  var yaw = Math.toDegrees ? Math.toDegrees(Math.atan2(-dx, dz)) : Math.atan2(-dx, dz) * 180 / Math.PI;
  var pitch = Math.toDegrees ? Math.toDegrees(Math.atan2(-dy, Math.sqrt(dx * dx + dz * dz))) : Math.atan2(-dy, Math.sqrt(dx * dx + dz * dz)) * 180 / Math.PI;
  q1SetRot(client, yaw, pitch);
  return [yaw, pitch];
}

function q1Try(fn, dflt) { try { var v = fn(); return v; } catch (e) { return dflt; } }

function q1State(client) {
  var p = client.player;
  var parts = [];
  parts.push('t' + Q1.t);
  parts.push('day=' + q1Try(function () { return String(client.level.getDayTime()); }, '?'));
  parts.push('game=' + q1Try(function () { return String(client.level.getGameTime()); }, '?'));
  parts.push('tod=' + q1Try(function () { return String(client.level.getTimeOfDay(0.0).toFixed(3)); }, '?'));
  parts.push('pos=' + q1Try(function () { return p.getX().toFixed(2) + ',' + p.getY().toFixed(2) + ',' + p.getZ().toFixed(2); }, '?'));
  parts.push('rot=' + q1Try(function () { return p.getYRot().toFixed(0) + ',' + p.getXRot().toFixed(0); }, q1Try(function () { return String(p.yRot); }, '?')));
  parts.push('hp=' + q1Try(function () { return p.getHealth().toFixed(0); }, '?'));
  parts.push('food=' + q1Try(function () { return String(p.getFoodData().getFoodLevel()); }, '?'));
  parts.push('dim=' + q1Try(function () { return String(client.level.dimension); }, '?'));
  parts.push('screen=' + q1Try(function () { return client.screen == null ? '-' : String(client.screen).split('.').pop(); }, '?'));
  parts.push('held=' + q1Try(function () { var h = p.getMainHandItem(); return q1ItemId(h) + '(' + q1ItemName(h) + ')x' + h.getCount(); }, '?'));
  parts.push('below=' + q1Try(function () { return q1BlockId(client, Math.floor(p.getX()), Math.floor(p.getY()) - 1, Math.floor(p.getZ())); }, '?'));
  return parts.join(' ');
}

function q1Inv(client) {
  var inv = client.player.getInventory();
  var out = [];
  for (var i = 0; i < inv.getContainerSize(); i++) {
    var s = inv.getItem(i);
    if (!s.isEmpty()) out.push(i + ':' + q1ItemId(s).replace('item.minecraft.', '') + '(' + q1ItemName(s) + ')x' + s.getCount());
  }
  return out.join(' ');
}

function q1Scan(client, r) {
  var p = client.player;
  var cx = Math.floor(p.getX()), cy = Math.floor(p.getY()), cz = Math.floor(p.getZ());
  var counts = {}, logs = [], villages = [];
  var interest = { bell: 1, composter: 1, hay_block: 1, chest: 1, crafting_table: 1, furnace: 1, torch: 1, lantern: 1, door: 1, farmland: 1, wheat: 1, carrots: 1, potatoes: 1, beetroots: 1, bed: 1, stonecutter: 1, smithing_table: 1, barrel: 1, cauldron: 1, campfire: 1, path: 1, gravel: 1 };
  for (var dx = -r; dx <= r; dx++) for (var dz = -r; dz <= r; dz++) for (var dy = -4; dy <= 3; dy++) {
    var st = q1BlockState(client, cx + dx, cy + dy, cz + dz);
    if (st == null) continue;
    var id = ''; try { id = String(st.getBlock().getDescriptionId()); } catch (e) { continue; }
    var shortId = id.indexOf('.') >= 0 ? id.substring(id.lastIndexOf('.') + 1) : id;
    if (shortId === 'air' || shortId === 'cave_air' || shortId === 'water' || shortId === 'short_grass' || shortId === 'tall_grass') continue;
    counts[shortId] = (counts[shortId] || 0) + 1;
    if (shortId.indexOf('log') >= 0 || shortId.indexOf('wood') >= 0) logs.push((cx + dx) + ',' + (cy + dy) + ',' + (cz + dz) + '=' + shortId);
    if (interest[shortId]) villages.push((cx + dx) + ',' + (cy + dy) + ',' + (cz + dz) + '=' + shortId);
  }
  var top = [];
  for (var k in counts) top.push([k, counts[k]]);
  top.sort(function (a, b) { return b[1] - a[1]; });
  var topS = top.slice(0, 14).map(function (e) { return e[0] + 'x' + e[1]; }).join(' ');
  q1res('SCAN r' + r + ' ' + topS);
  q1res('LOG ' + logs.slice(0, 12).join(' '));
  if (villages.length) q1res('VILLAGE ' + villages.slice(0, 24).join(' '));
  q1res('INV ' + q1Inv(client));
}

function q1ScreenDump(client) {
  var scr = client.screen;
  if (scr == null) { q1res('SCREEN none'); return; }
  q1res('SCREEN ' + String(scr));
  try {
    var menu = scr.getMenu();
    var out = [];
    for (var i = 0; i < menu.slots.size(); i++) {
      var sl = menu.slots.get(i);
      if (!sl.getItem().isEmpty()) out.push(i + '=' + q1ItemId(sl.getItem()).replace('item.minecraft.', '') + '(' + q1ItemName(sl.getItem()) + ')x' + sl.getItem().getCount());
    }
    q1res('MENU ' + menu.containerId + ' ' + out.join(' '));
  } catch (e) { q1res('MENU 读取失败 ' + e); }
}

function q1Dir(name) {
  var D;
  try { D = q1Load('net.minecraft.core.Direction'); } catch (e) { D = null; }
  if (D == null) return null;
  if (name === 'up') return D.UP; if (name === 'down') return D.DOWN;
  if (name === 'north') return D.NORTH; if (name === 'south') return D.SOUTH;
  if (name === 'east') return D.EAST; if (name === 'west') return D.WEST;
  return D.UP;
}

function q1UseOn(client, bx, by, bz, face) {
  var Vec3 = q1Load('net.minecraft.world.phys.Vec3');
  var BHR = q1Load('net.minecraft.world.phys.BlockHitResult');
  var dir = q1Dir(face);
  if (dir == null) dir = client.player.getDirection();
  var pos = q1RelPos(client, bx, by, bz);
  var loc = new Vec3(bx + 0.5 + dir.getStepX() * 0.5, by + 0.5 + dir.getStepY() * 0.5, bz + 0.5 + dir.getStepZ() * 0.5);
  var hit = new BHR(loc, dir, pos, false);
  q1Face(client, bx, by, bz);
  var res = client.gameMode.useItemOn(client.player, q1Load('net.minecraft.world.InteractionHand').MAIN_HAND, hit);
  return String(res);
}

// ---- 命令执行 ----
function q1Start(client, line) {
  var raw = String(line).trim();
  if (raw === '' || raw.charAt(0) === '#') { q1res('SKIP ' + raw); return; }
  q1res('CMD ' + raw);
  var a = raw.split(/\s+/);
  var c = a[0];
  try {
    if (c === 'wait') { Q1.job = { kind: 'wait', left: parseInt(a[1] || '20') }; }
    else if (c === 'look') {
      var note = q1SetRot(client, parseFloat(a[1]), parseFloat(a[2] || '0'));
      q1res('OK look ' + a[1] + ',' + (a[2] || '0') + ' ' + note + ' now=' + q1Try(function () { return client.player.yRot + ',' + client.player.xRot; }, '?'));
    }
    else if (c === 'probe') {
      var out = [];
      ['net.minecraft.core.BlockPos', 'net.minecraft.world.phys.Vec3', 'net.minecraft.world.phys.BlockHitResult', 'net.minecraft.world.inventory.ClickType', 'net.minecraft.world.InteractionHand', 'net.minecraft.core.Direction', 'java.util.ArrayList', 'net.minecraft.client.gui.screens.inventory.InventoryScreen'].forEach(function (n) {
        try { q1Load(n); out.push(n + '=ok'); } catch (e) { out.push(n + '=' + e); }
      });
      q1res('PROBE ' + out.join(' | '));
    }
    else if (c === 'face') { var r = q1Face(client, parseInt(a[1]), parseInt(a[2]), parseInt(a[3])); q1res('OK face ' + r[0].toFixed(1) + ',' + r[1].toFixed(1)); }
    else if (c === 'walk') { Q1.job = { kind: 'key', keys: ['keyUp'], left: parseInt(a[1] || '20') }; }
    else if (c === 'back') { Q1.job = { kind: 'key', keys: ['keyDown'], left: parseInt(a[1] || '20') }; }
    else if (c === 'strafe') { Q1.job = { kind: 'key', keys: [a[1] === 'left' ? 'keyLeft' : 'keyRight'], left: parseInt(a[2] || '20') }; }
    else if (c === 'jump') { Q1.job = { kind: 'key', keys: ['keyJump'], left: parseInt(a[1] || '10') }; }
    else if (c === 'sneak') { Q1.job = { kind: 'key', keys: ['keyShift'], left: parseInt(a[1] || '10') }; }
    else if (c === 'walkto') { Q1.job = { kind: 'walkto', x: parseFloat(a[1]), z: parseFloat(a[2]), left: parseInt(a[3] || '200'), stuck: 0, lastDist: 9999 }; }
    else if (c === 'mine') { Q1.job = { kind: 'mine', x: parseInt(a[1]), y: parseInt(a[2]), z: parseInt(a[3]), left: 240, sent: 0 }; }
    else if (c === 'useon') { q1res('OK useon ' + q1UseOn(client, parseInt(a[1]), parseInt(a[2]), parseInt(a[3]), a[4] || 'up')); }
    else if (c === 'use') {
      var H = q1Load('net.minecraft.world.InteractionHand').MAIN_HAND;
      q1res('OK use ' + String(client.gameMode.useItem(client.player, H)));
    }
    else if (c === 'usehold') { Q1.job = { kind: 'key', keys: ['keyUse'], left: parseInt(a[1] || '40') }; }
    else if (c === 'attack') { Q1.job = { kind: 'key', keys: ['keyAttack'], left: parseInt(a[1] || '10') }; }
    else if (c === 'slot') {
      var n = parseInt(a[1]);
      Q1.job = { kind: 'key', keys: ['key' + (n + 1)], left: 3 };
      q1res('OK slot键 ' + (n + 1));
    }
    else if (c === 'listkids') {
      var scr0 = client.screen;
      if (scr0 == null) q1res('KIDS none');
      else scr0.children().forEach(function (ch) {
        var lab = ''; try { lab = String(ch.getMessage().getString()); } catch (e) {}
        q1res('KID ' + String(ch) + ' @' + parseInt(ch.getX()) + ',' + parseInt(ch.getY()) + ' [' + lab + ']');
      });
    }
    else if (c === 'clicklabel') {
      var want = raw.substring(11);
      var hit = null;
      client.screen.children().forEach(function (ch) {
        if (hit != null) return;
        var lab = ''; try { lab = String(ch.getMessage().getString()); } catch (e) {}
        if (lab.indexOf(want) >= 0) hit = ch;
      });
      if (hit == null) q1res('ERR 未找到按钮 ' + want);
      else {
        q1res('OK clicklabel ' + want + ' @' + parseInt(hit.getX()) + ',' + parseInt(hit.getY()));
        hit.mouseClicked(hit.getX() + hit.getWidth() / 2, hit.getY() + hit.getHeight() / 2, 0);
      }
    }
    else if (c === 'clickquest') {
      var btn = null;
      client.screen.children().forEach(function (ch) {
        if (btn != null) return;
        var cn = String(ch);
        if (cn.toLowerCase().indexOf('quest') >= 0) btn = ch;
      });
      if (btn == null) q1res('ERR 未找到任务书按钮');
      else {
        q1res('OK clickquest ' + String(btn));
        btn.mouseClicked(btn.getX() + btn.getWidth() / 2, btn.getY() + btn.getHeight() / 2, 0);
      }
    }
    else if (c === 'clickpx') {
      var scr = client.screen;
      if (scr == null) { q1res('ERR clickpx 无界面'); }
      else {
        var w = client.getWindow().getGuiScaledWidth(), h = client.getWindow().getGuiScaledHeight();
        var rows = 3;
        try { rows = Math.floor((scr.getMenu().slots.size() - 36) / 9); } catch (e) {}
        var imgH = 114 + rows * 18;
        var lx = Math.floor((w - 176) / 2), ty = Math.floor((h - imgH) / 2);
        var sl2 = scr.getMenu().getSlot(parseInt(a[1]));
        var px = lx + sl2.x + 8, py = ty + sl2.y + 8;
        scr.mouseClicked(px, py, parseInt(a[2] || '0'));
        q1res('OK clickpx slot' + a[1] + ' @' + px + ',' + py + ' btn' + (a[2] || '0'));
      }
    }
    else if (c === 'clickat') {
      if (client.screen == null) q1res('ERR clickat 无界面');
      else {
        client.screen.mouseClicked(parseFloat(a[1]), parseFloat(a[2]), parseInt(a[3] || '0'));
        q1res('OK clickat ' + a[1] + ',' + a[2]);
      }
    }
    else if (c === 'click2') {
      var CT2 = q1Load('net.minecraft.world.inventory.ClickType');
      var t2 = a[3] === 'quick' ? CT2.QUICK_MOVE : CT2.PICKUP;
      client.screen.getMenu().clicked(parseInt(a[1]), parseInt(a[2] || '0'), t2, client.player);
      q1res('OK click2 ' + a[1] + '/' + (a[2] || '0') + '/' + (a[3] || 'pickup'));
    }
    else if (c === 'respawn') {
      client.player.respawn();
      q1res('OK respawn');
    }
    else if (c === 'click') {
      var CT = q1Load('net.minecraft.world.inventory.ClickType');
      var type = a[3] === 'quick' ? CT.QUICK_MOVE : CT.PICKUP;
      client.screen.getMenu().clicked(parseInt(a[1]), parseInt(a[2] || '0'), type);
      q1res('OK click ' + a[1] + '/' + (a[2] || '0') + '/' + (a[3] || 'pickup'));
    }
    else if (c === 'chat') {
      var text = raw.substring(5);
      if (text.charAt(0) === '/') client.player.connection.sendCommand(text.substring(1));
      else client.player.connection.sendChat(text);
      q1res('OK chat ' + text);
    }
    else if (c === 'release') {
      ['keyUp', 'keyDown', 'keyLeft', 'keyRight', 'keyJump', 'keyShift', 'keyAttack', 'keyUse'].forEach(function (k) { client.options[k].setDown(false); });
      q1res('OK release 全部按键抬起');
    }
    else if (c === 'snap') {
      q1res('SNAP ' + q1State(client)); q1res('INV ' + q1Inv(client));
    }
    else if (c === 'inv') { q1res('INV ' + q1Inv(client)); }
    else if (c === 'scan') { q1Scan(client, parseInt(a[1] || '8')); }
    else if (c === 'screen') { q1ScreenDump(client); }
    else if (c === 'close') {
      try { client.player.closeContainer(); q1res('OK close'); }
      catch (e) { client.setScreen(null); q1res('OK close(setScreen)'); }
    }
    else if (c === 'openscreen') {
      if (a[1] === 'inv') { client.setScreen(new (q1Load('net.minecraft.client.gui.screens.inventory.InventoryScreen'))(client.player)); q1res('OK openscreen inv'); }
      else q1res('ERR unknown screen');
    }
    else if (c === 'drop') {
      client.player.drop(true); q1res('OK drop');
    }
    else if (c === 'report') { q1res('NOTE ' + raw.substring(7)); }
    else if (c === 'selftest') { q1SelfTest(client); }
    else if (c === 'diag') {
      var out = [];
      out.push('state=' + q1State(client));
      out.push('blockStr=' + q1Try(function () { return String(q1BlockState(client, Math.floor(client.player.getX()), Math.floor(client.player.getY()) - 1, Math.floor(client.player.getZ()))); }, '?'));
      out.push('itemStr=' + q1Try(function () { return String(client.player.getMainHandItem()); }, '?'));
      out.push('yrot=' + q1Try(function () { return String(client.player.getYRot()); }, '?'));
      out.push('dim=' + q1Try(function () { return String(client.level.dimension); }, '?'));
      out.push('screen=' + (client.screen == null ? 'noscreen' : String(client.screen.children().size())));
      out.push('inv0=' + q1Try(function () { return q1ItemId(client.player.getInventory().getItem(0)) + '/' + q1ItemName(client.player.getInventory().getItem(0)); }, '?'));
      q1res('DIAG ' + out.join(' | '));
    }
    else { q1res('ERR 未知命令 ' + c); }
  } catch (e) {
    q1res('ERR ' + c + ' ' + e);
    Q1.job = null;
  }
}

function q1SelfTestStr(client) {
  var out = [];
  try { out.push('player=1'); } catch (e) { out.push('player ERR ' + e); }
  try { out.push('keys=' + (client.options.keyUp != null)); } catch (e) { out.push('keys ERR ' + e); }
  try { out.push('pos=' + client.player.getX().toFixed(1) + ',' + client.player.getY().toFixed(1) + ',' + client.player.getZ().toFixed(1)); } catch (e) { out.push('pos ERR ' + e); }
  try { out.push('below=' + q1BlockId(client, Math.floor(client.player.getX()), Math.floor(client.player.getY()) - 1, Math.floor(client.player.getZ()))); } catch (e) { out.push('block ERR ' + e); }
  try { out.push('gm=' + client.gameMode); } catch (e) { out.push('gm ERR ' + e); }
  try { out.push('menu=' + (client.player.containerMenu != null)); } catch (e) { out.push('menu ERR ' + e); }
  try { out.push('dim=' + String(client.level.dimension().location())); } catch (e) { out.push('dim ERR ' + e); }
  return out.join(' | ');
}
function q1SelfTest(client) {
  var out = [];
  try { out.push('player=' + (client.player != null)); } catch (e) { out.push('player ERR ' + e); }
  try { client.player.getInventory().selected = 0; out.push('selected=ok'); } catch (e) { out.push('selected ERR ' + e); }
  try { client.options.keyUp.setDown(true); client.options.keyUp.setDown(false); out.push('keys=ok'); } catch (e) { out.push('keys ERR ' + e); }
  try { out.push('pos=' + client.player.getX().toFixed(1) + ',' + client.player.getY().toFixed(1) + ',' + client.player.getZ().toFixed(1)); } catch (e) { out.push('pos ERR ' + e); }
  try { out.push('below=' + q1BlockId(client, Math.floor(client.player.getX()), Math.floor(client.player.getY()) - 1, Math.floor(client.player.getZ()))); } catch (e) { out.push('block ERR ' + e); }
  try { out.push('gm=' + client.gameMode); } catch (e) { out.push('gm ERR ' + e); }
  try { out.push('menu=' + (client.player.containerMenu != null)); } catch (e) { out.push('menu ERR ' + e); }
  q1res('SELFTEST ' + out.join(' | '));
}

function q1StepJob(client) {
  var j = Q1.job, p = client.player;
  if (j.kind === 'wait') {
    j.left--;
    if (j.left <= 0) { q1res('OK wait'); Q1.job = null; }
    return;
  }
  if (j.kind === 'key') {
    if (j.left === j.total) { }
    j.keys.forEach(function (k) { client.options[k].setDown(true); });
    j.left--;
    if (j.left <= 0) {
      j.keys.forEach(function (k) { client.options[k].setDown(false); });
      q1res('OK key ' + j.keys.join(','));
      Q1.job = null;
    }
    return;
  }
  if (j.kind === 'walkto') {
    var dx = j.x - p.getX(), dz = j.z - p.getZ();
    var dist = Math.sqrt(dx * dx + dz * dz);
    if (dist < 1.3 || j.left <= 0) {
      client.options.keyUp.setDown(false); client.options.keyJump.setDown(false);
      q1res('OK walkto dist=' + dist.toFixed(1) + ' pos=' + p.getX().toFixed(1) + ',' + p.getZ().toFixed(1) + ' left=' + j.left);
      Q1.job = null; return;
    }
    var yaw = Math.atan2(-dx, dz) * 180 / Math.PI;
    q1SetRot(client, yaw, 0);
    client.options.keyUp.setDown(true);
    if (dist < j.lastDist - 0.3) { j.lastDist = dist; j.stuck = 0; } else { j.stuck++; }
    if (j.stuck > 8) { client.options.keyJump.setDown(true); } else { client.options.keyJump.setDown(false); }
    j.left--;
    return;
  }
  if (j.kind === 'mine') {
    var pos = q1RelPos(client, j.x, j.y, j.z);
    if (j.left <= 0) {
      client.options.keyAttack.setDown(false);
      q1res('TIMEOUT mine ' + j.x + ',' + j.y + ',' + j.z + ' now=' + q1BlockId(client, j.x, j.y, j.z));
      Q1.job = null; return;
    }
    j.left--;
    var st = client.level.getBlockState(pos);
    if (st.isAir()) {
      if (j.sent > 0) client.options.keyAttack.setDown(false);
      q1res('OK mine ' + j.x + ',' + j.y + ',' + j.z);
      Q1.job = null; return;
    }
    q1Face(client, j.x, j.y, j.z);
    client.options.keyAttack.setDown(true);   // 与玩家按住左键等价，挖掘由原版客户端完成
    j.sent = 1;
    return;
  }
  q1res('ERR job 未知 ' + j.kind);
  Q1.job = null;
}

ClientEvents.tick(function (event) {
  var client = event.client;
  Q1.t++;
  try {
    if (client.player == null || client.level == null) return;
    if (!Q1.ready) {
      Q1.ready = true;
      Q1.state = new (Java.loadClass('java.util.ArrayList'))();
      q1res('READY ' + q1State(client));
      q1res('INV ' + q1Inv(client));
      q1res('SELFTEST ' + q1SelfTestStr(client));
    }
    if (Q1.t % 100 === 0 && Q1.state != null) {
      Q1.state.add(q1State(client));
      if (Q1.state.size() > 500) Q1.state.remove(0);
      Q1.stateDirty = true;
    }
    if (Q1.job) q1StepJob(client);
    else if (Q1.queue.length > 0) q1Start(client, Q1.queue.shift());
    else if (Q1.t % 5 === 0) {
      var txt = q1ReadCmd();
      if (txt != null) {
        var bar = txt.indexOf('|');
        var seq = parseInt(txt.substring(0, bar));
        if (Q1.seq < 0) { Q1.seq = seq; q1res('CMDFILE 初读 seq=' + seq); }
        else if (seq > Q1.seq) {
          Q1.seq = seq;
          var parts = txt.substring(bar + 1).split(';');
          for (var i = 0; i < parts.length; i++) { var t2 = parts[i].trim(); if (t2 !== '') Q1.queue.push(t2); }
          q1res('NEWSEQ ' + seq + ' n=' + Q1.queue.length);
        }
      }
    }
    if (Q1.t % 10 === 0) q1Flush();
  } catch (e) {
    if (Q1.t - Q1.errT > 100) { Q1.errT = Q1.t; q1res('ERR tick ' + e); q1Flush(); }
  }
});
