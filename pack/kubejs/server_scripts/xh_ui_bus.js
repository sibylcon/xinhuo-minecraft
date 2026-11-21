// 薪火 · UI 仲裁总线与每玩家私有侧边栏 HUD（xh_ui_bus.js）
// 1. 3 级 ActionBar 优先级仲裁（P0 门禁警告 / P1 玩法反馈 / P2 技能经验条）+ 防刷屏节流
// 2. 4 色频道聊天与全服播报（自动尊重玩家静音偏好，支持未来扩展自定义频道）
// 3. 每玩家私有发包 5 行无红字侧边栏 HUD（使用 MC 1.21.1 BlankFormat.INSTANCE，增量 0 冗余发包）
// 4. 自动接入 XHCore.hudTrackers 注册表与事件总线，未来新系统无需改本文件即可接入 HUD

var XHUiBus = (function () {
  var Optional = Java.loadClass('java.util.Optional');
  var Scoreboard = Java.loadClass('net.minecraft.world.scores.Scoreboard');
  var Objective = Java.loadClass('net.minecraft.world.scores.Objective');
  var ObjectiveCriteria = Java.loadClass('net.minecraft.world.scores.criteria.ObjectiveCriteria');
  var RenderType = Java.loadClass('net.minecraft.world.scores.criteria.ObjectiveCriteria$RenderType');
  var DisplaySlot = Java.loadClass('net.minecraft.world.scores.DisplaySlot');
  var BlankFormat = Java.loadClass('net.minecraft.network.chat.numbers.BlankFormat');
  var PacketSetObjective = Java.loadClass('net.minecraft.network.protocol.game.ClientboundSetObjectivePacket');
  var PacketSetDisplay = Java.loadClass('net.minecraft.network.protocol.game.ClientboundSetDisplayObjectivePacket');
  var PacketSetScore = Java.loadClass('net.minecraft.network.protocol.game.ClientboundSetScorePacket');
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');

  var HUD_OBJ_NAME = 'xh_hud';
  var HUD_TITLE = Text.of('§6§l═ 薪 火 ═');
  var dummyBoard = new Scoreboard();
  var hudObjective = new Objective(
    dummyBoard,
    HUD_OBJ_NAME,
    ObjectiveCriteria.DUMMY,
    HUD_TITLE,
    RenderType.INTEGER,
    false,
    BlankFormat.INSTANCE
  );

  // 频道注册表（可由未来新玩法扩展 registerChannel）
  var channels = {
    xinhuo: '§6[薪火] §r',
    travel: '§b[行旅] §r',
    workshop: '§e[工坊] §r',
    whisper: '§7[低语] §r'
  };

  // 每位在线玩家内存态（登出立即释放，零内存泄漏）
  var barState = {};       // uuid -> { priority, untilTick }
  var throttleState = {};  // uuid -> { key: nextAllowedTick }
  var hudState = {};       // uuid -> { active: bool, lines: [str x5] }

  function nowTick(p) {
    try {
      if (p && p.server) return Number(p.server.tickCount || 0);
      if (p && p.level && p.level.getGameTime) return Number(p.level.getGameTime() || 0);
    } catch (err) {}
    return 0;
  }

  function uuidOf(p) {
    return p ? String(p.uuid) : '';
  }

  function isRealPlayer(p) {
    if (!p) return false;
    try {
      return (p instanceof ServerPlayer) && !(p instanceof FakePlayer);
    } catch (err) {
      return !!p.isPlayer && p.isPlayer();
    }
  }

  function canSendPacket(p) {
    try {
      return isRealPlayer(p) && !!p.connection && typeof p.connection.send === 'function';
    } catch (err) {
      return false;
    }
  }

  function toComponent(msg) {
    if (msg === null || msg === undefined) return Text.of('');
    if (typeof msg === 'string') return Text.of(msg);
    return msg;
  }

  // -------------------- 1. 3 级 ActionBar 仲裁与防刷屏 --------------------
  // priority: 0 = P0 门禁/警告(默认40t), 1 = P1 玩法反馈(默认30t), 2 = P2 技能经验条(默认0t)
  function action(p, priority, ttlTicks, component) {
    if (!p || !p.setStatusMessage) return false;
    var prio = Number(priority);
    if (isNaN(prio)) prio = 1;
    var ttl = ttlTicks !== undefined && ttlTicks !== null ? Math.max(0, Number(ttlTicks) || 0) : (prio === 0 ? 40 : prio === 1 ? 30 : 0);
    var uid = uuidOf(p);
    var now = nowTick(p);
    var cur = barState[uid];
    if (cur && now < cur.untilTick && prio > cur.priority) {
      return false;
    }
    barState[uid] = { priority: prio, untilTick: now + ttl };
    try {
      p.setStatusMessage(toComponent(component));
      return true;
    } catch (err) {
      return false;
    }
  }

  function actionThrottled(p, throttleKey, cooldownTicks, priority, ttlTicks, component) {
    if (!p) return false;
    var uid = uuidOf(p);
    var key = String(throttleKey || 'default');
    var cd = Math.max(1, Number(cooldownTicks) || 30);
    var now = nowTick(p);
    if (!throttleState[uid]) throttleState[uid] = {};
    var nextAt = throttleState[uid][key] || 0;
    if (now < nextAt) return false;
    var sent = action(p, priority, ttlTicks, component);
    if (sent) throttleState[uid][key] = now + cd;
    return sent;
  }

  function checkThrottle(p, throttleKey, cooldownTicks) {
    if (!p) return false;
    var uid = uuidOf(p);
    var key = String(throttleKey || 'default');
    var cd = Math.max(1, Number(cooldownTicks) || 30);
    var now = nowTick(p);
    if (!throttleState[uid]) throttleState[uid] = {};
    if (now < (throttleState[uid][key] || 0)) return false;
    throttleState[uid][key] = now + cd;
    return true;
  }

  // -------------------- 2. 统一 4 色频道聊天与全服播报 --------------------
  function registerChannel(name, prefix) {
    if (!name) return;
    channels[String(name)] = String(prefix || '');
  }

  function buildChannelComponent(channel, component) {
    var prefix = channels[String(channel)] !== undefined ? channels[String(channel)] : channels.xinhuo;
    var body = toComponent(component);
    if (!prefix) return body;
    return Text.of(prefix).append(body);
  }

  function chat(p, channel, component) {
    if (!p || !p.tell) return false;
    try {
      p.tell(buildChannelComponent(channel, component));
      return true;
    } catch (err) {
      return false;
    }
  }

  function chatThrottled(p, throttleKey, cooldownTicks, channel, component) {
    if (!checkThrottle(p, 'chat:' + throttleKey, cooldownTicks)) return false;
    return chat(p, channel, component);
  }

  function broadcast(server, channel, component, opts) {
    if (!server || !server.players) return 0;
    var force = !!(opts && opts.force);
    var msg = buildChannelComponent(channel, component);
    var count = 0;
    server.players.forEach(function (pl) {
      if (!force && typeof XHCore !== 'undefined' && XHCore.prefs.getBool(pl, 'xh_mute_broadcast', false)) {
        return;
      }
      try {
        pl.tell(msg);
        count++;
      } catch (err) {}
    });
    return count;
  }

  // -------------------- 3. 每玩家私有 5 行无红字侧边栏 HUD --------------------
  var DIM_NAMES = {
    'minecraft:overworld': '主世界',
    'minecraft:the_nether': '下界',
    'minecraft:the_end': '末地',
    'liandong:hub': '薪火主城',
    'liandong:hunting': '荒原猎场',
    'liandong:resource': '资源世界',
    'twilightforest:twilight_forest': '暮色森林',
    'undergarden:undergarden': '幽暗花园'
  };

  function resolvePlaceLabel(p) {
    try {
      var dim = String(p.level.dimension);
      if (dim === 'liandong:hunting' && typeof XHHunting !== 'undefined') {
        if (typeof XHHunting.zoneNameAt === 'function') {
          var zn = XHHunting.zoneNameAt(p);
          if (zn) return zn;
        }
        if (typeof XHHunting.zoneAt === 'function') {
          var z = XHHunting.zoneAt(p.x, p.z);
          if (z && z.name) return z.name;
        }
      }
      if (DIM_NAMES[dim]) return DIM_NAMES[dim];
      var shortId = dim.indexOf(':') >= 0 ? dim.split(':')[1] : dim;
      return shortId;
    } catch (err) {
      return '主世界';
    }
  }

  function resolveStageLabel(p) {
    try {
      if (typeof LDLevel !== 'undefined') {
        var st = Number(LDLevel.stage(p) || 0);
        var names = (LDLevel.cfg && LDLevel.cfg.stage_names) || [];
        var raw = names[st] || ('第' + (st + 1) + '阶');
        return String(raw);
      }
    } catch (err) {}
    return '一阶 · 安身';
  }

  function resolveLevelLine(p) {
    try {
      if (typeof LDLevel !== 'undefined') {
        var lv = Number(LDLevel.level(p) || 0);
        var pct = '';
        if (typeof LDLevel.progress === 'function') {
          var pr = LDLevel.progress(p);
          if (pr && pr.need > 0) {
            pct = ' §7(' + Math.min(99, Math.floor((pr.cur * 100) / pr.need)) + '%)';
          }
        }
        return '§7等级：§aLv.' + lv + pct;
      }
    } catch (err) {}
    return '§7等级：§aLv.0';
  }

  function resolveCoinLine(p) {
    var bal = 0;
    try {
      if (typeof LDShop !== 'undefined') {
        bal = typeof LDShop.totalBalance === 'function' ? LDShop.totalBalance(p) : LDShop.balance(LDShop.snapshot(p));
      }
    } catch (err) {}
    var formatted = typeof XHCore !== 'undefined' ? XHCore.text.formatCoins(bal) : (bal + ' 铜');
    return '§7资产：§6' + formatted;
  }

  function buildHudLines(p) {
    var l5 = '§7阶位：§e' + resolveStageLabel(p);
    var l4 = resolveLevelLine(p);
    var l3 = resolveCoinLine(p);
    var l2 = '§7所在：§f' + resolvePlaceLabel(p);
    var l1 = typeof XHCore !== 'undefined' ? XHCore.hudTrackers.resolve(p) : '§7▶ 探索原野与薪火录';
    return [l5, l4, l3, l2, l1];
  }

  function clearHud(p) {
    var uid = uuidOf(p);
    var st = hudState[uid];
    if (st && st.active && canSendPacket(p)) {
      try {
        p.connection.send(new PacketSetObjective(hudObjective, 1)); // METHOD_REMOVE
      } catch (err) {}
    }
    hudState[uid] = { active: false, lines: ['', '', '', '', ''] };
  }

  function syncHud(p, force) {
    if (!canSendPacket(p)) return false;
    var enabled = typeof XHCore !== 'undefined' ? XHCore.prefs.getBool(p, 'xh_hud_enabled', true) : true;
    if (!enabled) {
      clearHud(p);
      return false;
    }
    var uid = uuidOf(p);
    var st = hudState[uid];
    var needInit = !st || !st.active || !!force;
    if (needInit) {
      try {
        if (st && st.active) {
          p.connection.send(new PacketSetObjective(hudObjective, 1));
        }
        p.connection.send(new PacketSetObjective(hudObjective, 0)); // METHOD_ADD
        p.connection.send(new PacketSetDisplay(DisplaySlot.SIDEBAR, hudObjective));
      } catch (err) {
        return false;
      }
      st = { active: true, lines: ['', '', '', '', ''] };
      hudState[uid] = st;
    }
    var nextLines = buildHudLines(p);
    var sentAny = false;
    for (var i = 0; i < 5; i++) {
      var textStr = nextLines[i];
      if (needInit || st.lines[i] !== textStr) {
        var score = 5 - i;
        var owner = 'xh_l' + score;
        try {
          p.connection.send(new PacketSetScore(
            owner,
            HUD_OBJ_NAME,
            score,
            Optional.of(Text.of(textStr)),
            Optional.of(BlankFormat.INSTANCE)
          ));
          st.lines[i] = textStr;
          sentAny = true;
        } catch (err) {}
      }
    }
    return sentAny;
  }

  function forget(p) {
    var uid = uuidOf(p);
    if (!uid) return;
    delete barState[uid];
    delete throttleState[uid];
    delete hudState[uid];
  }

  // -------------------- 4. 注册默认 5 级 HUD 动态追踪源 --------------------
  if (typeof XHCore !== 'undefined') {
    // 优先级 10：进行中的个人试炼
    XHCore.hudTrackers.register('trial', 10, function (p) {
      if (typeof XHTrial === 'undefined' || typeof XHTrial.status !== 'function') return null;
      var st = XHTrial.status(p);
      if (!st || st.done || !st.name) return null;
      var req = typeof st.targetCount === 'number' ? st.targetCount : st.target;
      if (typeof st.progress === 'number' && typeof req === 'number' && req > 0) {
        return '§b▶ 试炼：' + st.name + ' ' + st.progress + '/' + req;
      }
      return '§b▶ 试炼：' + st.name;
    });

    // 优先级 20：当前阶位未完成的工艺研究
    XHCore.hudTrackers.register('research', 20, function (p) {
      if (typeof XHPromotion === 'undefined' || typeof XHPromotion.preview !== 'function') return null;
      var pv = XHPromotion.preview(p);
      if (!pv || pv.maxed) return null;
      if (pv.research && !pv.research.done && pv.research.name) {
        return '§b▶ 研究：' + pv.research.name;
      }
      return null;
    });

    // 优先级 30：四项齐备，可点燃晋升
    XHCore.hudTrackers.register('promotion_ready', 30, function (p) {
      if (typeof XHPromotion === 'undefined' || typeof XHPromotion.preview !== 'function') return null;
      var pv = XHPromotion.preview(p);
      if (pv && !pv.maxed && pv.ready) {
        return '§a▶ 四项齐备！可点燃晋升';
      }
      return null;
    });

    // 优先级 40：每日委托进度
    XHCore.hudTrackers.register('daily_orders', 40, function (p) {
      if (typeof LDShop === 'undefined' || typeof LDShop.quota !== 'function') return null;
      var ledger = LDShop.getLedger ? LDShop.getLedger() : null;
      if (!ledger || !ledger.players) return null;
      var q = LDShop.quota(p);
      var row = ledger.players[uuidOf(p)];
      var today = LDShop.today ? LDShop.today() : '';
      var done = (row && row.day === today) ? Number(row.orders || 0) : 0;
      if (q && q.daily_orders > 0 && done < q.daily_orders) {
        return '§b▶ 今日委托：' + done + '/' + q.daily_orders + ' 单';
      }
      return null;
    });

    // 优先级 50：本周首领悬赏
    XHCore.hudTrackers.register('weekly_bounty', 50, function (p) {
      if (typeof LDShop === 'undefined' || typeof LDShop.bounties !== 'function') return null;
      var list = LDShop.bounties();
      if (!list || !list.length) return null;
      for (var i = 0; i < list.length; i++) {
        var b = list[i];
        var state = LDShop.bountyState(p, b.id);
        if (state === '可领取') return '§a▶ 悬赏可领：' + b.name;
        if (state !== '已领取') return '§b▶ 悬赏：' + b.name;
      }
      return null;
    });

    // 监听核心事件，实时无延迟刷新 HUD
    XHCore.events.on('trade.completed', function (ev) {
      if (ev && ev.player) syncHud(ev.player, false);
    }, 'hud_trade');

    XHCore.events.on('promotion.completed', function (ev) {
      if (ev && ev.player) syncHud(ev.player, false);
    }, 'hud_promo');

    XHCore.events.on('hud.invalidate', function (ev) {
      if (ev && ev.player) syncHud(ev.player, !!ev.force);
    }, 'hud_invalidate');

    XHCore.events.on('player.settings_changed', function (ev) {
      if (!ev || !ev.player) return;
      if (ev.key === 'xh_hud_enabled') {
        if (ev.value) syncHud(ev.player, true);
        else clearHud(ev.player);
      }
    }, 'hud_settings');

    XHCore.modules.register('xh_ui_bus', { name: 'UI 仲裁总线与私有 HUD', version: '2.0' });
  }

  return {
    action: action,
    actionThrottled: actionThrottled,
    checkThrottle: checkThrottle,
    chat: chat,
    chatThrottled: chatThrottled,
    broadcast: broadcast,
    registerChannel: registerChannel,
    syncHud: syncHud,
    clearHud: clearHud,
    forget: forget
  };
})();

PlayerEvents.loggedIn(function (e) {
  if (!e || !e.player || !e.player.server) return;
  var uid = e.player.getGameProfile().getId();
  var server = e.player.server;
  server.scheduleInTicks(10, function () {
    var pl = server.getPlayerList().getPlayer(uid);
    if (pl) XHUiBus.syncHud(pl, true);
  });
});

PlayerEvents.loggedOut(function (e) {
  if (e && e.player) XHUiBus.forget(e.player);
});

PlayerEvents.respawned(function (e) {
  if (!e || !e.player || !e.player.server) return;
  var uid = e.player.getGameProfile().getId();
  var server = e.player.server;
  server.scheduleInTicks(5, function () {
    var pl = server.getPlayerList().getPlayer(uid);
    if (pl) XHUiBus.syncHud(pl, true);
  });
});
