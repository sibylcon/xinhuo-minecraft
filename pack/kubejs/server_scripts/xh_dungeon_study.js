// 地牢遗迹自动发现（W2 无感版）：
// 每 40 tick 仅对身处暮色森林的在线生存玩家做低开销结构轻检，首次踏入娜迦庭院 / 巫妖塔 / 黑暗高塔自动记入 +120 地牢经验。
var XHDungeonStudy = (() => {
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var types = ['twilightforest:naga_courtyard', 'twilightforest:lich_tower', 'twilightforest:dark_tower'];
  var names = ['娜迦庭院', '巫妖塔', '黑暗高塔'], xp = 120, maxPerType = 20;

  function same(a, b) { if (!a || !b) return false; var m = new Identity(); m.put(a, true); return m.containsKey(b); }
  function real(p) { return p instanceof Player && !(p instanceof Fake) && p.isAlive() && !p.isCreative() && !p.isSpectator() && p.server && same(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()), p); }
  function integer(n) { return Number.isInteger(n) && Math.abs(n) <= 1875001; }

  function records(row) {
    if (row === undefined) return [];
    if (!row || typeof row !== 'object' || Array.isArray(row)) throw Error('探索账本异常，原数据保留');
    var list = row.xh_dungeon_study_v1;
    if (list === undefined) return [];
    if (!Array.isArray(list) || list.length > 60) throw Error('探索记录异常，原数据保留');
    var keys = {}, counts = {};
    list.forEach(r => {
      if (!r || typeof r !== 'object' || Array.isArray(r) || Object.keys(r).sort().join(',') !== 'type,x,z' || types.indexOf(r.type) < 0 || !integer(r.x) || !integer(r.z))
        throw Error('探索记录异常，原数据保留');
      var k = r.type + '|' + r.x + '|' + r.z;
      if (keys[k]) throw Error('探索记录重复，原数据保留');
      keys[k] = true;
      counts[r.type] = (counts[r.type] || 0) + 1;
      if (counts[r.type] > maxPerType) throw Error('探索记录超限，原数据保留');
    });
    return list;
  }

  function progress(p) {
    if (!real(p)) throw Error('只有在线生存玩家可查看');
    var l = LDShop.getLedger(), id = String(p.uuid);
    if (!l || l.pending[id]) throw Error('交易待恢复');
    var rows = records(l.players[id]);
    return { count: rows.length, max: 60, names: names.slice(), counts: types.map(t => rows.filter(r => r.type === t).length) };
  }

  function record(p, n, silent) {
    if (!real(p) || !Number.isInteger(n) || n < 1 || n > types.length) {
      if (!silent) throw Error('请选择有效的暮色遗迹');
      return false;
    }
    var type = types[n - 1], proof;
    try { proof = XHFieldAtlas.dungeonProof(p, type); }
    catch (err) { if (!silent) throw err; return false; }
    if (!real(p) || !proof || proof.type !== type || !integer(proof.startX) || !integer(proof.startZ)) {
      if (!silent) throw Error('当前未处于该遗迹范围内');
      return false;
    }
    LDSkills.migrate(p);
    var l = LDShop.getLedger(), id = String(p.uuid);
    if (!l || l.pending[id]) { if (!silent) throw Error('交易待恢复'); return false; }
    var prior = l.players[id];
    if (prior !== undefined && (!prior || typeof prior !== 'object' || Array.isArray(prior))) {
      if (!silent) throw Error('玩家账本异常');
      return false;
    }
    var before = JSON.parse(JSON.stringify(prior === undefined ? { day: '', earned: 0, orders: 0, used: {}, trained: {} } : prior));
    var next = JSON.parse(JSON.stringify(before)), rows = records(next);
    if (rows.some(r => r.type === type && r.x === proof.startX && r.z === proof.startZ)) {
      if (!silent) throw Error('这处遗迹已经发现过了');
      return false;
    }
    if (rows.filter(r => r.type === type).length >= maxPerType) {
      if (!silent) throw Error('这一类遗迹已发现满 20 处');
      return false;
    }
    rows.push({ type: type, x: proof.startX, z: proof.startZ });
    next.xh_dungeon_study_v1 = rows;
    var reward = LDShop.skillReward(p, 'dungeoneering', xp);
    var tx = String(Java.loadClass('java.util.UUID').randomUUID());
    if (!reward) { if (!silent) throw Error('技能经验暂不可登记'); return false; }
    l.players[id] = next;
    l.pending[id] = { version: 2, tx: tx, before: before, kind: 'dungeon_study', key: type, skillReward: reward };
    LDShop.persist();
    p.persistentData.putString('liandong_shop_tx', tx);
    LDShop.savePlayer(p.server, p);
    LDShop.completeReward(p, l.pending[id]);
    LDSkillFeedback.later(p);
    if (typeof XHFx !== 'undefined') {
      XHFx.play(p, 'research', { name: '踏足 · ' + names[n - 1], xp: xp });
    } else if (typeof XHUiBus !== 'undefined') {
      XHUiBus.chat(p, 'xinhuo', '§e发现暮色遗迹「' + names[n - 1] + '」，地牢探索经验 §a+' + xp + '§e！');
    } else {
      p.tell('§a发现暮色遗迹「' + names[n - 1] + '」，地牢探索经验 +' + xp + '！');
    }
    return true;
  }

  // 每 40 tick 仅对身处暮色森林的玩家自动发现新遗迹
  function scanTwilight(server) {
    if (!server || typeof XHFieldAtlas === 'undefined') return;
    server.players.forEach(p => {
      if (!real(p)) return;
      if (String(p.level.dimension) !== 'twilightforest:twilight_forest') return;
      for (var i = 1; i <= types.length; i++) {
        if (record(p, i, true)) break;
      }
    });
  }

  function show(p) {
    if (typeof LDGui !== 'undefined' && LDGui && LDGui.open) {
      LDGui.open(p, 'dungeon');
      return;
    }
    var x = progress(p);
    p.tell('§6暮色遗迹发现 ' + x.count + '/60（踏入娜迦庭院、巫妖塔、黑暗高塔自动记入，每处 +120 经验）：');
    names.forEach((name, i) => p.tell('§e· ' + name + '：' + x.counts[i] + '/20'));
  }

  return { record: record, progress: progress, show: show, scanTwilight: scanTwilight, names: names };
})();

ServerEvents.tick(e => {
  if (e.server.tickCount % 40 === 0) {
    try { XHDungeonStudy.scanTwilight(e.server); } catch (err) {}
  }
});

ServerEvents.commandRegistry(e => {
  var IntArg = Java.loadClass('com.mojang.brigadier.arguments.IntegerArgumentType');
  function run(c, fn) { var p = c.source.getPlayerOrException(); try { fn(p); return 1; } catch (err) { p.tell('§c' + String(err.message || err)); return 0; } }
  var root = e.commands.literal('dungeon_study').executes(c => run(c, p => XHDungeonStudy.show(p)));
  root.then(e.commands.literal('record').then(e.commands.argument('number', IntArg.integer(1, 3)).executes(c => run(c, p => XHDungeonStudy.record(p, IntArg.getInteger(c, 'number'), false)))));
  e.register(root);
});
