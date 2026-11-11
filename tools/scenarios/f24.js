// PHASES: check
// F24：直接核抗性和状态栏文本；原生死亡重生事件最多尝试两轮，夹具缺广播则记静态挂钩、交发布冒烟。
var F24 = {checks: {}, notes: {}, error: ''};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server;
    var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
    var cfg = LDSpawnSafety.cfg, keys = [], enabled = cfg.enabled;
    function remember(p) {
      var key = String(p.uuid);
      keys.push(key);
      return key;
    }
    // 用原生玩家收效果；只在出口截取状态栏组件，避免假连接不收消息。
    function respawn(p) {
      var message = '';
      p.removeAllEffects();
      LDSpawnSafety.respawned({
        uuid: p.uuid,
        addEffect: function (effect) { return p.addEffect(effect); },
        setStatusMessage: function (text) { message = String(text.getString()); },
        tell: function () {}  // 44_spawn_safety.respawned 会给真人发聊天；假玩家对象只用状态栏截取，这里吞掉
      });
      var effect = p.getEffect(MobEffects.DAMAGE_RESISTANCE);
      return {ticks: effect ? Number(effect.getDuration()) : 0,
        amplifier: effect ? Number(effect.getAmplifier()) : -1, message: message};
    }
    try {
      F24.checks['配置启用且阈值为180秒和3次'] = !!enabled && Number(cfg.chain_window_seconds) === 180 && Number(cfg.chain_start) === 3;
      var p = LDTest.player(server, 'F24Direct'), key = remember(p);
      var fresh = respawn(p);
      F24.checks['未死亡仍为10秒'] = fresh.ticks === 200 && fresh.message === String(cfg.respawn_message);
      for (var n = 1; n <= 4; n++) {
        LDSpawnSafety.died(p);
        // 第三次换为同一档案的新玩家对象，验证内存按UUID承接。
        if (n === 3) p = LDTest.player(server, 'F24Direct', p.getGameProfile());
        var result = respawn(p);
        F24.checks['第' + n + '次抗性时长和等级'] = result.ticks === (n < 3 ? 200 : 600) && result.amplifier === 4;
        F24.checks['第' + n + '次状态栏'] = result.message === (n < 3 ? String(cfg.respawn_message) : String(cfg.chain_message).replace(/%n/g, String(n)));
      }
      var other = LDTest.player(server, 'F24Other');
      remember(other);
      F24.checks['不同玩家不共享连死'] = respawn(other).ticks === 200;
      LDSpawnSafety.chains[key].at = Date.now() - Number(cfg.chain_window_seconds) * 1000 - 1000;
      LDSpawnSafety.died(p);
      var reset = respawn(p);
      F24.checks['超过窗口重新记为一次'] = Number(LDSpawnSafety.chains[key].n) === 1;
      F24.checks['超过窗口恢复10秒和原消息'] = reset.ticks === 200 && reset.message === String(cfg.respawn_message);
      cfg.enabled = false;
      LDSpawnSafety.died(p);
      var disabled = respawn(p);
      F24.checks['关闭开关不计数也不加保护'] = Number(LDSpawnSafety.chains[key].n) === 1 && disabled.ticks === 0 && disabled.message === '';
      cfg.enabled = enabled;

      var eventPassed = false, invalidEvents = false, fixtureNotes = [];
      for (var attempt = 1; attempt <= 2 && !eventPassed; attempt++) {
        var onlineKey;
        try {
          var q = LDTest.online(server);
          onlineKey = remember(q);
          delete LDSpawnSafety.chains[onlineKey];
          var allPassed = true;
          for (var death = 1; death <= 3; death++) {
            q.removeAllEffects();
            q.setHealth(0);
            q.die(q.level.damageSources().generic());
            q = LDTest.respawn(server, q);
            var chain = LDSpawnSafety.chains[onlineKey];
            var effect = q.getEffect(MobEffects.DAMAGE_RESISTANCE);
            var ticks = effect ? Number(effect.getDuration()) : 0;
            fixtureNotes.push('轮' + attempt + '/死亡' + death + '：计数' + (chain ? Number(chain.n) : 0) + '，抗性' + ticks);
            // 已收到事件但值不对是功能失败，不能降级成夹具问题。
            if (chain && Number(chain.n) !== death) {
              F24.checks['原生死亡计数无重复或遗漏'] = false;
              invalidEvents = true;
            }
            if (effect && ticks !== (death < 3 ? 200 : 600)) {
              F24.checks['原生重生效果时长正确'] = false;
              invalidEvents = true;
            }
            if (!chain || Number(chain.n) !== death || ticks !== (death < 3 ? 200 : 600)) {
              allPassed = false;
              break;
            }
          }
          eventPassed = allPassed;
        } finally {
          if (onlineKey) delete LDSpawnSafety.chains[onlineKey];
          fixtureNotes.push('清理：' + LDTest.cleanup(server).join(';'));
        }
      }
      F24.notes['原生事件尝试'] = fixtureNotes.join('；');
      if (eventPassed) F24.checks['原生死亡三次后重生保护30秒'] = true;
      else if (invalidEvents) F24.checks['原生事件链路'] = false;
      else F24.notes['事件证据等级'] = '静：两轮原生夹具未取得死亡或重生事件效果；EntityEvents.death(minecraft:player) 调 died，PlayerEvents.respawned 调 respawned。真实链路未验证，交发布冒烟；直接调用断言单列。';
    } catch (err) {
      F24.error = String(err) + (err && err.stack ? '\n' + err.stack : '');
    } finally {
      cfg.enabled = enabled;
      keys.forEach(key => { delete LDSpawnSafety.chains[key]; });
      F24.notes['最终清理'] = LDTest.cleanup(server).join(';');
    }
    JsonIO.write('kubejs/exported/scenario.json', F24);
    return 1;
  }))));
