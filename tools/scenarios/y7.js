// PHASES: run
// Y7：提示冷却只拦标题和声音、聊天行每条都发（60 级两条不再吞一条）；重生提醒同时进动作栏和聊天栏。
// 聊天包抓不到（夹具限制），用 fire() 返回值区分「弹了标题」与「只发聊天」：'chat' 只有在 p.tell 正常返回后才可能拿到，抛错会被 safe() 变成 false。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', level = server.overworld();
    var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
    checks['场景执行完成'] = false;
    var write = function () { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); };
    var run = function (label, fn) {
      try { fn(); }
      catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      write();
    };
    var byId = function (id) { return LDHints.cfg.hints.filter(function (h) { return String(h.id) === id; })[0]; };
    var has = function (who, id) { return LDHints.shown(who).indexOf(id) >= 0; };
    var reset = function (who) { who.persistentData.putString('ld_hints', ''); };
    var online = function () { var p = LDTest.online(server); reset(p); return p; };
    try {
      var a = byId('hint_lv60_museum'), b = byId('hint_lv60_hearth');
      notes['两条60级提示'] = [!!a, !!b];
      run('冷却只拦标题', function () {
        var p = online();
        var r1 = LDHints.fire(p, a), r2 = LDHints.fire(p, b);
        notes['返回值'] = [String(r1), String(r2)];
        checks['第一条弹标题'] = r1 === 'title';
        checks['冷却内第二条只发聊天'] = r2 === 'chat';
        checks['两条都记账'] = has(p, a.id) && has(p, b.id);
        checks['再触发返回 false'] = LDHints.fire(p, b) === false;
        notes['记录'] = LDHints.shown(p).map(function (id) { return String(id); });
      });
      run('升60走真实路径', function () {
        var q = online();
        LDHints.onLevel(q, 59, 60);
        checks['升60两条都记账'] = has(q, 'hint_lv60_museum') && has(q, 'hint_lv60_hearth');
        notes['升60记录'] = LDHints.shown(q).map(function (id) { return String(id); });
      });
      run('重生提醒', function () {
        var p = online();
        p.removeAllEffects();
        p.setHealth(0);
        p.die(level.damageSources().generic());
        var q = LDTest.respawn(server, p);
        LDSpawnSafety.respawned(q);
        checks['重生提醒不抛错'] = true;
        var eff = q.getEffect(MobEffects.DAMAGE_RESISTANCE);
        notes['重生抗性'] = eff ? eff.getAmplifier() + '/' + eff.getDuration() : '无';
      });
      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally { notes['夹具清理'] = LDTest.cleanup(server).join(';'); }
    write();
    return 1;
  }))));
