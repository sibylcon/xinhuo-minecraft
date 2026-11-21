// 薪火 · 统一声·光·景仪式感引擎（xh_fx.js）
// 严格对齐 23e §3 十大核心高光时刻参数表，全部选用 MC 1.21.1 原版音效与粒子，
// 零客户端额外 Mod、低带宽、尊重玩家静音偏好，并开放 XHFx.register(id, fn) 供未来无限扩展。

var XHFx = (function () {
  var PacketTitle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundSetTitleTextPacket');
  var PacketSubtitle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundSetSubtitleTextPacket');
  var PacketTitleAnim = Java.loadClass('net.minecraft.network.protocol.game.ClientboundSetTitlesAnimationPacket');
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var FakePlayer = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');

  var presets = {};

  function isRealPlayer(p) {
    if (!p) return false;
    try {
      return (p instanceof ServerPlayer) && !(p instanceof FakePlayer);
    } catch (err) {
      return false;
    }
  }

  function nameOf(p) {
    try {
      return p.getGameProfile ? String(p.getGameProfile().getName()) : String(p.username || '');
    } catch (err) {
      return '';
    }
  }

  function sendSound(p, soundId, volume, pitch, pos) {
    if (!p || !p.server || !soundId) return;
    var name = nameOf(p);
    if (!name) return;
    var x = pos && pos.x !== undefined ? Number(pos.x) : Number(p.x || 0);
    var y = pos && pos.y !== undefined ? Number(pos.y) : Number(p.y || 0);
    var z = pos && pos.z !== undefined ? Number(pos.z) : Number(p.z || 0);
    var vol = volume !== undefined ? Number(volume) : 0.8;
    var pit = pitch !== undefined ? Number(pitch) : 1.0;
    try {
      p.server.runCommandSilent(
        'playsound ' + soundId + ' player ' + name + ' ' +
        x.toFixed(2) + ' ' + y.toFixed(2) + ' ' + z.toFixed(2) + ' ' +
        vol.toFixed(2) + ' ' + pit.toFixed(2)
      );
    } catch (err) {}
  }

  function sendParticles(p, particleName, x, y, z, dx, dy, dz, speed, count) {
    if (!p || !p.level || !p.server || !particleName) return;
    var dim = String(p.level.dimension);
    var pid = String(particleName).indexOf(':') >= 0 ? String(particleName) : ('minecraft:' + String(particleName));
    try {
      p.server.runCommandSilent(
        'execute in ' + dim + ' run particle ' + pid + ' ' +
        Number(x).toFixed(2) + ' ' + Number(y).toFixed(2) + ' ' + Number(z).toFixed(2) + ' ' +
        Number(dx).toFixed(2) + ' ' + Number(dy).toFixed(2) + ' ' + Number(dz).toFixed(2) + ' ' +
        Number(speed).toFixed(3) + ' ' + Math.max(1, Math.floor(Number(count) || 1)) + ' normal'
      );
    } catch (err) {}
  }

  // 螺旋升起粒子（用于晋升等高光仪式）
  function sendSpiralParticles(p, particleId, count, radius, height) {
    if (!p || !p.level || !p.server) return;
    var n = Math.max(6, Math.floor(Number(count) || 18));
    var r = Number(radius) || 1.4;
    var h = Number(height) || 2.4;
    var bx = Number(p.x || 0), by = Number(p.y || 0), bz = Number(p.z || 0);
    // 为守住带宽红线，用 6 个采样点每点发小簇粒子即可呈现出漂亮螺旋，避免单次发几十条指令
    var clusters = 6;
    var per = Math.max(1, Math.floor(n / clusters));
    for (var i = 0; i < clusters; i++) {
      var t = i / clusters;
      var angle = t * Math.PI * 2;
      var px = bx + Math.cos(angle) * r;
      var py = by + 0.3 + t * h;
      var pz = bz + Math.sin(angle) * r;
      sendParticles(p, particleId, px, py, pz, 0.15, 0.2, 0.15, 0.02, per);
    }
  }

  function sendTitle(p, titleText, subtitleText, fadeIn, stay, fadeOut) {
    if (!isRealPlayer(p) || !p.connection) return;
    var fi = fadeIn !== undefined ? Math.floor(Number(fadeIn)) : 8;
    var st = stay !== undefined ? Math.floor(Number(stay)) : 45;
    var fo = fadeOut !== undefined ? Math.floor(Number(fadeOut)) : 12;
    try {
      p.connection.send(new PacketTitleAnim(fi, st, fo));
      if (titleText !== undefined && titleText !== null) {
        p.connection.send(new PacketTitle(typeof titleText === 'string' ? Text.of(titleText) : titleText));
      } else {
        p.connection.send(new PacketTitle(Text.of('')));
      }
      if (subtitleText !== undefined && subtitleText !== null) {
        p.connection.send(new PacketSubtitle(typeof subtitleText === 'string' ? Text.of(subtitleText) : subtitleText));
      }
    } catch (err) {}
  }

  function scheduleForPlayer(p, ticks, fn) {
    if (!p || !p.server) return;
    var server = p.server;
    var uid = p.getGameProfile ? p.getGameProfile().getId() : null;
    if (!uid) return;
    server.scheduleInTicks(Math.max(1, Math.floor(Number(ticks) || 1)), function () {
      var cur = server.getPlayerList().getPlayer(uid);
      if (cur) fn(cur);
    });
  }

  function register(id, handler) {
    if (!id || typeof handler !== 'function') return;
    presets[String(id)] = handler;
  }

  function play(p, presetId, opts) {
    var fn = presets[String(presetId)];
    if (!fn || !p) return false;
    try {
      fn(p, opts || {});
      return true;
    } catch (err) {
      console.error('[薪火声光] 预设执行异常 (' + presetId + '): ' + String(err));
      return false;
    }
  }

  // -------------------- 注册 23e §3 十大核心高光时刻 --------------------

  // #1 文明晋升（1→10 阶）
  register('promotion', function (p, opts) {
    var stageName = opts.stageName || '新阶';
    var subtitle = opts.subtitle || '§e新技艺与更广阔的天地为你敞开';
    sendSound(p, 'minecraft:ui.toast.challenge_complete', 0.9, 1.0);
    scheduleForPlayer(p, 8, function (cur) {
      sendSound(cur, 'minecraft:block.bell.resonate', 0.8, 1.1);
    });
    sendSpiralParticles(p, 'flame', 36, 1.4, 2.5);
    sendSpiralParticles(p, 'end_rod', 24, 1.4, 2.2);
    sendTitle(p, '§6§l【' + stageName + '】已燃', subtitle, 10, 60, 15);
    if (typeof XHUiBus !== 'undefined' && opts.broadcast !== false) {
      var pname = nameOf(p);
      XHUiBus.broadcast(p.server, 'xinhuo', '§e' + pname + ' §f点燃了 §6【' + stageName + '】§f，薪火愈炽！');
    }
  });

  // #2 工艺研究悟道
  register('research', function (p, opts) {
    var rName = opts.name || '工艺研习';
    sendSound(p, 'minecraft:block.amethyst_block.chime', 1.0, 1.15);
    sendSound(p, 'minecraft:entity.player.levelup', 0.5, 1.4);
    sendParticles(p, 'enchant', p.x, p.y + 1.2, p.z, 0.7, 0.7, 0.7, 0.4, 30);
    sendParticles(p, 'happy_villager', p.x, p.y + 1.0, p.z, 0.6, 0.5, 0.6, 0.05, 12);
    sendTitle(p, '', '§e✨ 研习顿悟 · §f' + rName, 6, 40, 10);
    if (typeof XHUiBus !== 'undefined' && opts.xp) {
      XHUiBus.chat(p, 'xinhuo', '§e研习顿悟「' + rName + '」，获得 §a+' + opts.xp + ' 经验§e！');
    }
  });

  // #3 猎场 / 维度试炼完成
  register('trial_complete', function (p, opts) {
    var area = opts.area || opts.name || '试炼之地';
    sendSound(p, 'minecraft:item.goat_horn.sound.1', 0.7, 1.05);
    sendParticles(p, 'firework', p.x, p.y + 2.0, p.z, 0.8, 0.5, 0.8, 0.08, 20);
    sendParticles(p, 'totem_of_undying', p.x, p.y + 1.3, p.z, 0.7, 0.6, 0.7, 0.15, 16);
    sendTitle(p, '§6§l试炼已证', '§e你已征服 ' + area + '，快去点燃新阶吧', 8, 55, 15);
  });

  // #4 试炼杀怪推进
  register('trial_progress', function (p, opts) {
    var tName = opts.name || '试炼';
    var cur = Number(opts.current || 0);
    var target = Number(opts.target || 0);
    sendSound(p, 'minecraft:entity.experience_orb.pickup', 0.45, 1.35);
    var pos = opts.pos || { x: p.x, y: p.y + 1.0, z: p.z };
    sendParticles(p, 'crit', pos.x, pos.y, pos.z, 0.4, 0.4, 0.4, 0.1, 8);
    if (typeof XHUiBus !== 'undefined') {
      XHUiBus.action(p, 1, 30, '§e' + tName + '：已击退 ' + cur + ' / ' + target);
    }
  });

  // #5 锻造台淬火成功
  register('quench_success', function (p, opts) {
    var level = Number(opts.level || 1);
    var pos = opts.pos || { x: p.x, y: p.y + 1.1, z: p.z };
    sendSound(p, 'minecraft:block.anvil.use', 0.7, 1.25, pos);
    if (level >= 7) {
      sendSound(p, 'minecraft:block.amethyst_block.resonate', 0.8, 1.2, pos);
    }
    sendParticles(p, 'lava', pos.x, pos.y, pos.z, 0.35, 0.25, 0.35, 0.05, 14);
    sendParticles(p, 'flame', pos.x, pos.y, pos.z, 0.45, 0.35, 0.45, 0.04, 18);
    if (typeof XHUiBus !== 'undefined') {
      var msg = Text.of('§a淬火成功！');
      if (opts.itemComponent) msg = msg.append(opts.itemComponent);
      else if (opts.itemName) msg = msg.append(Text.of('§f' + opts.itemName));
      msg = msg.append(Text.of(' §a升至 +' + level));
      XHUiBus.action(p, 1, 35, msg);
      if ((level === 7 || level >= 10) && opts.broadcast !== false) {
        var bMsg = Text.of('§e' + nameOf(p) + ' §f将 ');
        if (opts.itemComponent) bMsg = bMsg.append(opts.itemComponent);
        else bMsg = bMsg.append(Text.of('§6' + (opts.itemName || '神兵')));
        bMsg = bMsg.append(Text.of(' §f淬火至 §6§l+' + level + '§f，炉火冲霄！'));
        XHUiBus.broadcast(p.server, 'xinhuo', bMsg);
      }
    }
  });

  // #6 锻造台淬火失败（永不掉级不碎装）
  register('quench_fail', function (p, opts) {
    var pos = opts.pos || { x: p.x, y: p.y + 1.1, z: p.z };
    sendSound(p, 'minecraft:block.fire.extinguish', 0.55, 0.9, pos);
    sendParticles(p, 'smoke', pos.x, pos.y, pos.z, 0.35, 0.3, 0.35, 0.02, 16);
    if (typeof XHUiBus !== 'undefined') {
      var pityText = (opts.pity !== undefined && opts.pityMax)
        ? ' §e（保底积蓄 ' + opts.pity + '/' + opts.pityMax + '）'
        : '';
      XHUiBus.action(p, 1, 35, '§7火候稍欠，装备完好无损' + pityText);
    }
  });

  // #7 心火炉投火种
  register('hearth', function (p, opts) {
    var pos = opts.pos || { x: p.x, y: p.y + 1.0, z: p.z };
    sendSound(p, 'minecraft:item.firecharge.use', 0.65, 1.1, pos);
    sendParticles(p, 'soul_fire_flame', pos.x, pos.y, pos.z, 0.35, 0.45, 0.35, 0.03, 15);
    sendParticles(p, 'flame', pos.x, pos.y, pos.z, 0.3, 0.35, 0.3, 0.03, 10);
    if (typeof XHUiBus !== 'undefined' && opts.branch) {
      XHUiBus.action(p, 1, 30, '§6薪火微旺！§e' + opts.branch + ' §6升至 Lv.' + Number(opts.level || 1));
    }
  });

  // #8 跨维 / 猎场 / 摆渡传送
  register('teleport', function (p, opts) {
    sendSound(p, 'minecraft:block.amethyst_cluster.step', 0.6, 1.4);
    sendSound(p, 'minecraft:entity.enderman.teleport', 0.35, 1.2);
    sendParticles(p, 'portal', p.x, p.y + 1.0, p.z, 0.6, 0.8, 0.6, 0.2, 24);
    sendParticles(p, 'end_rod', p.x, p.y + 1.0, p.z, 0.5, 0.6, 0.5, 0.04, 10);
    if (opts.title) {
      sendTitle(p, '§b' + opts.title, opts.subtitle ? ('§7' + opts.subtitle) : '', 6, 38, 10);
    }
  });

  // #9 Boss 首杀 / 秘境 S 评
  register('boss_first_kill', function (p, opts) {
    var bossName = opts.name || '强大首领';
    sendSound(p, 'minecraft:item.goat_horn.sound.0', 0.8, 1.0);
    sendParticles(p, 'totem_of_undying', p.x, p.y + 1.2, p.z, 0.8, 0.8, 0.8, 0.2, 32);
    if (typeof XHUiBus !== 'undefined' && opts.broadcast !== false) {
      var line = opts.customBroadcast ||
        ('§e' + nameOf(p) + ' §f首次斩落了 §c' + bossName + '§f，威名传遍原野！');
      XHUiBus.broadcast(p.server, 'xinhuo', line);
    }
  });

  // #10 门禁拦截 / 禁区警告（内置 1.5s 防刷屏节流）
  register('denied', function (p, opts) {
    var tKey = 'fx_denied:' + String(opts.throttleKey || 'gate');
    var cd = Number(opts.cooldownTicks) || 30;
    if (typeof XHUiBus !== 'undefined') {
      if (!XHUiBus.checkThrottle(p, tKey, cd)) {
        // 仍在节流窗口内，仍可更新低频视觉但不连点爆音
        if (opts.message) XHUiBus.action(p, 0, 40, opts.message);
        return;
      }
      if (opts.message) XHUiBus.action(p, 0, 40, opts.message);
    }
    sendSound(p, 'minecraft:block.note_block.bass', 0.6, 0.75);
    var pType = opts.border ? 'flame' : 'smoke';
    sendParticles(p, pType, p.x, p.y + 1.2, p.z, 0.4, 0.3, 0.4, 0.02, 6);
  });

  // 辅助轻音：双态确认提示音（供 W2 菜单 confirmGate 调用）
  register('ui_confirm_prompt', function (p) {
    sendSound(p, 'minecraft:block.note_block.pling', 0.6, 1.0);
  });

  register('ui_click_ok', function (p) {
    sendSound(p, 'minecraft:entity.experience_orb.pickup', 0.35, 1.45);
  });

  if (typeof XHCore !== 'undefined') {
    XHCore.modules.register('xh_fx', { name: '声光景仪式感引擎', version: '2.0' });
  }

  return {
    play: play,
    register: register,
    sound: sendSound,
    particles: sendParticles,
    spiral: sendSpiralParticles,
    title: sendTitle
  };
})();
