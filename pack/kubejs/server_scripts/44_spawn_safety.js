// F8 出生点安全区：出生点 radius 格内不自然刷敌对怪；每次重生给几秒抗性，免得刚复活就被围死。
// 只拦 cancel_spawn_types 里的生成方式（自然/区块生成/巡逻/僵尸增援）；指令、刷怪蛋、刷怪笼、讨伐门、首领召唤都不受影响。
// 原版和模组都没有「出生点不刷怪」的数据开关，只能挂 NeoForge FinalizeSpawn（KubeJS checkSpawn）。enabled=false 即整段停用。
// Y19 重生取尸：保护在安全维度（主城）里不流逝——进去时按剩余收起、离开时按剩余加回，
// 防止「主城醒来翻菜单十分钟，回野外取遗体时 10 秒早过了」。离开主城加回的总时长有配置上限（deferred_max_seconds）。
var LDSpawnSafety = (() => {
  var cfg = JsonIO.read('kubejs/config/liandong_spawn_safety.json');
  var MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
  var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
  // 只在当前运行期记连死；重生换玩家对象，仍按 UUID 续上，不写玩家存档。
  var chains = {};
  // Y19：tracked＝我们刚给出去的抗性还剩多少 tick（用来认出是我们加的效果）；pending＝在主城里收起来的剩余。
  // 玩家自己喝抗性药水把剩余变长时不接盘，交给原版照常走。
  var tracked = {}, pending = {};
  var checkEvery = Math.max(1, Number(cfg.defer_check_ticks || 5));

  // safe_dimensions 整个维度都不自然刷怪：主城群系的 spawners 虽为空，Born in Chaos 用 neoforge:any 给所有群系（含主城）都加了怪。
  var safeDims = cfg.safe_dimensions || [];

  function protectedAt(level, x, z) {
    var dim = String(level.dimension);
    if (safeDims.indexOf(dim) >= 0) return true;
    if (dim !== 'minecraft:overworld') return false;
    var sp = level.getSharedSpawnPos(), r = Number(cfg.radius);
    var dx = x - sp.x, dz = z - sp.z;
    return dx * dx + dz * dz < r * r;
  }

  function safeLevel(level) {
    return safeDims.indexOf(String(level.dimension)) >= 0;
  }
  // 离开主城能恢复的保护上限；防止反复进出主城把保护刷成无限。
  function maxTicks() {
    return Math.max(0, Math.round(Number(cfg.deferred_max_seconds || 60) * 20));
  }
  // 只走这一个入口加抗性，顺手记下我们自己给的剩余 tick。返回真实加的 tick 数。
  function addResistance(p, ticks, amp) {
    var t = Math.min(Math.max(0, Math.round(Number(ticks))), maxTicks());
    if (t <= 0) return 0;
    var give = function () { p.addEffect(new MobEffectInstance(MobEffects.DAMAGE_RESISTANCE, t, Number(amp), false, true)); };
    // 54_effect_guard（F43）把玩家抗性封顶 IV；这是我们自己的短时保护，经它的 exempt 放行。
    if (typeof LDF43 !== 'undefined') LDF43.exempt(give); else give();
    tracked[String(p.uuid)] = {ticks: t, amp: Number(amp)};
    return t;
  }
  // 供首登（40_station_intro）等入口登记保护：进主城后同样由 tick 收进 pending。
  function grant(p, seconds, amp) {
    if (!cfg.enabled) return 0;
    return addResistance(p, Number(seconds) * 20, amp);
  }
  // 每 checkEvery tick 看一次在线玩家：在安全维度就收起我们给的抗性，离开就按剩余加回。
  function tick(server) {
    if (!cfg.enabled || server.tickCount % checkEvery !== 0) return;
    server.players.forEach(function (p) {
      try {
        if (!p || p.isRemoved()) return;
        var key = String(p.uuid), tr = tracked[key], pnd = pending[key];
        var inSafe = safeLevel(p.level);
        var eff = p.getEffect(MobEffects.DAMAGE_RESISTANCE);
        if (inSafe) {
          if (tr && eff) {
            var dur = Number(eff.getDuration());
            // 剩余比我们上次记的多，说明玩家自己续了抗性，不接盘。
            if (dur > Number(tr.ticks) + checkEvery) { delete tracked[key]; return; }
            p.removeEffect(MobEffects.DAMAGE_RESISTANCE);
            pending[key] = {ticks: Math.min(dur, maxTicks()), amp: Number(eff.getAmplifier())};
            delete tracked[key];
          } else if (tr && !eff) {
            // 我们给的效果被清掉（牛奶等）：按记下的剩余收货，玩家在主城白拿一段。
            pending[key] = {ticks: Math.min(Number(tr.ticks), maxTicks()), amp: Number(tr.amp)};
            delete tracked[key];
          }
        } else if (pnd) {
          addResistance(p, pnd.ticks, pnd.amp);
          delete pending[key];
        } else if (tr) {
          if (eff) tracked[key] = {ticks: Number(eff.getDuration()), amp: Number(eff.getAmplifier())};
          else delete tracked[key];
        }
      } catch (err) {
        console.warn('[重生保护] tick 检查失败 ' + err);
      }
    });
  }

  function checkSpawn(e) {
    if (!cfg.enabled || !e.entity.monster) return;
    if (cfg.cancel_spawn_types.indexOf(String(e.type)) < 0) return;
    if (protectedAt(e.level, e.entity.x, e.entity.z)) e.cancel();
  }

  function died(p) {
    if (!cfg.enabled) return;
    var key = String(p.uuid), now = Date.now(), prev = chains[key];
    var n = prev && now - prev.at <= Number(cfg.chain_window_seconds) * 1000 ? prev.n : 0;
    chains[key] = {n: n + 1, at: now};
  }

  function respawned(p) {
    if (!cfg.enabled) return;
    var key = String(p.uuid);
    var chain = chains[key];
    var extended = chain && chain.n >= Number(cfg.chain_start);
    var seconds = extended ? cfg.chain_resistance_seconds : cfg.respawn_resistance_seconds;
    var message = extended ? String(cfg.chain_message).replace(/%n/g, String(chain.n)) : cfg.respawn_message;
    // 重开一段保护：旧的收起记录作废，免得和这次重生叠加。
    delete pending[key];
    delete tracked[key];
    // 直接加效果，不走 effect 命令：命令按名字/UUID 找人，刚重生的新玩家对象可能还查不到。
    // 重生点本身就在主城（安全维度）时先不发效果，记成 pending，离开主城时再给。
    // f24 会用只带 addEffect/setStatusMessage 的假对象直调这里，读不到 level 就当野外立即给。
    var amp = Number(cfg.respawn_resistance_amplifier), lv = null;
    try { lv = p.level; } catch (err) {}
    if (lv && safeLevel(lv)) {
      pending[key] = {ticks: Math.min(Math.round(Number(seconds) * 20), maxTicks()), amp: amp};
    } else {
      addResistance(p, Number(seconds) * 20, amp);
    }
    p.setStatusMessage(Text.green(message));
    p.tell(Text.green(message));
  }

  // F31 死亡取数：每次玩家死亡只打一行 [ldtel] death，回答谁、哪一维哪个位置、死因凶手、
  // 体温与冷热防护、穿什么、是不是短时间又倒。只读事件与玩家状态；不加效果、不动掉落、不写文件、不存 NBT。
  // 取不到的字段写 -，不因取不到少打整行；本运行期只留每人上次死亡点，用来算「同一带又死」。
  var deathSpots = {};
  var lastDeathLine = '';
  var coldApi = null;  // null 未取；false 取不到（缺模组也不影响整行）
  var ES = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
  var GEAR_SLOTS = ['HEAD', 'CHEST', 'LEGS', 'FEET'];

  function text(v) {
    if (v === null || v === undefined) return '-';
    var s = String(v);
    return s.length ? s : '-';
  }
  function one(v) {
    return v === null || v === undefined || isNaN(Number(v)) ? '-' : String(Math.round(Number(v) * 10) / 10);
  }
  function gearText(p) {
    var out = [];
    for (var i = 0; i < GEAR_SLOTS.length; i++) {
      try {
        var s = p.getItemBySlot(ES[GEAR_SLOTS[i]]);
        out.push(s && !s.isEmpty() ? String(s.id) : '-');
      } catch (err) { out.push('-'); }
    }
    try { var m = p.getMainHandItem(); out.push(m && !m.isEmpty() ? String(m.id) : '-'); } catch (err) { out.push('-'); }
    try { var o = p.getOffhandItem(); out.push(o && !o.isEmpty() ? String(o.id) : '-'); } catch (err) { out.push('-'); }
    return out.join(',');
  }
  // Cold Sweat 把体温存在 capability；装备与护甲值合成一个 ArmorInsulationTempModifier 挂在 RATE 上，
  // 每 20 tick 重挂一次（ProcessEquipmentInsulation），所以死亡这一刻读到的就是当时防护。
  function coldState(p) {
    if (coldApi === null) {
      try {
        coldApi = {temp: Java.loadClass('com.momosoftworks.coldsweat.api.util.Temperature'),
          trait: Java.loadClass('com.momosoftworks.coldsweat.api.util.Temperature$Trait'),
          ins: Java.loadClass('com.momosoftworks.coldsweat.api.temperature.modifier.ArmorInsulationTempModifier')};
      } catch (err) { coldApi = false; }
    }
    if (!coldApi) return null;
    var out = {body: coldApi.temp.get(p, coldApi.trait.BODY), world: coldApi.temp.get(p, coldApi.trait.WORLD), cold: 0, heat: 0};
    var list = coldApi.temp.getModifiers(p, coldApi.trait.RATE);
    for (var i = 0; i < list.size(); i++) {
      var m = list.get(i);
      if (m instanceof coldApi.ins) {
        var nbt = m.getNBT();
        out.cold += Number(nbt.getDouble('cold'));
        out.heat += Number(nbt.getDouble('hot'));
      }
    }
    return out;
  }

  function deathFields(e) {
    var p = e.entity, src = e.source || null, name = '?';
    try { name = String(p.getGameProfile().getName()).replace(/\s+/g, '_'); } catch (err) {}
    var dim = '-', px = null, py = null, pz = null;
    try { dim = String(p.level.dimension); } catch (err) {}
    try { px = Number(p.getX()); py = Number(p.getY()); pz = Number(p.getZ()); } catch (err) {}
    var cause = '-', killer = '-', by = '-';
    // KubeJS 把 getMsgId 重映射成 getType（.type 拿到的是 type() 方法本身）；旧写法兜底。
    try { cause = text(src.getType()); } catch (err) { try { cause = text(src.msgId); } catch (err2) {} }
    try {
      var actual = src.actual;  // getEntity 重映射成 actual
      if (actual) {
        killer = text(actual.type);
        if (actual.isPlayer()) by = text(actual.username);
      }
    } catch (err) {}
    var cold = null;
    try { cold = coldState(p); } catch (err) { cold = null; }
    var now = Date.now(), uuid = String(p.uuid), prev = deathSpots[uuid];
    var windowMs = Number(cfg.chain_window_seconds) * 1000;
    var chain = prev && now - prev.at <= windowMs ? Number(prev.n) + 1 : 1;
    var gap = prev ? Math.round((now - prev.at) / 100) / 10 : -1;
    var dist = '-';
    if (prev && chain > 1 && prev.dim === dim && px !== null && prev.x !== null && prev.x !== undefined) {
      var dx = px - prev.x, dy = py - prev.y, dz = pz - prev.z;
      dist = one(Math.sqrt(dx * dx + dy * dy + dz * dz));
    }
    deathSpots[uuid] = {at: now, n: chain, dim: dim, x: px, y: py, z: pz};
    return '[ldtel] death ' + name +
      ' dim=' + dim + ' x=' + one(px) + ' y=' + one(py) + ' z=' + one(pz) +
      ' cause=' + cause + ' killer=' + killer + ' by=' + by +
      ' body=' + (cold ? one(cold.body) : '-') + ' world=' + (cold ? one(cold.world) : '-') +
      ' cold=' + (cold ? one(cold.cold) : '-') + ' heat=' + (cold ? one(cold.heat) : '-') +
      ' gear=' + gearText(p) + ' chain=' + chain + ' gap=' + one(gap) + ' dist=' + dist;
  }

  function deathLog(e) {
    var line;
    try { line = deathFields(e); } catch (err) { line = '[ldtel] death ? error=' + text(err.message || err).replace(/\s+/g, '_'); }
    lastDeathLine = line;
    console.info(line);
  }

  return {cfg: cfg, chains: chains, tracked: tracked, pending: pending, protectedAt: protectedAt, checkSpawn: checkSpawn,
    grant: grant, tick: tick, died: died, respawned: respawned,
    deathLog: deathLog, deathSpots: deathSpots, lastDeathLine: function () { return lastDeathLine; }};
})();
EntityEvents.checkSpawn(e => LDSpawnSafety.checkSpawn(e));
PlayerEvents.respawned(e => LDSpawnSafety.respawned(e.player));
// 安全区（主城）里冻结保护、出城恢复；每 5 tick 看一次在线玩家，不做逐 tick 全量。
ServerEvents.tick(e => LDSpawnSafety.tick(e.server));
EntityEvents.death('minecraft:player', e => LDSpawnSafety.died(e.entity));
EntityEvents.death('minecraft:player', e => LDSpawnSafety.deathLog(e));
