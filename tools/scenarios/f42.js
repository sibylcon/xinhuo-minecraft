// PHASES: setup,wait:3,hit1,wait:2,hit2,wait:2,big,wait:13,check,remove,wait:8,check2
// F42 擂台训练假人：主城擂台岛两个假人（无甲/重甲），真攻击打出「这一刀」，显示值＝假人真掉的血；
// 一轮打一行 [假人] 日志；不死、不掉落、不进任何击杀账；推不走；删了自动补回。
var F42 = {checks: {}, notes: {}, error: '', p: null, hub: null, snap0: null, pos0: null, plainDmg: null};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = F42.checks, notes = F42.notes, phase = '';
    var output = function () { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: F42.error}); };
    try {
      phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var hubOf = function () {
        var found = null;
        server.getAllLevels().forEach(function (l) { if (String(l.dimension) === 'liandong:hub') found = l; });
        return found;
      };
      var Stats = Java.loadClass('net.minecraft.stats.Stats');
      var BP = Java.loadClass('net.minecraft.core.BlockPos');
      var AABB = Java.loadClass('net.minecraft.world.phys.AABB');
      var cfg = LDDummy.cfg, dp = cfg.dummies[0], da = cfg.dummies[1];
      var findDummy = function (id) {
        var out = [];
        F42.hub.getAllEntities().forEach(function (en) { if (LDDummy.isDummy(en) && String(en.getTags()).indexOf('ld_dummy_' + id) >= 0) out.push(en); });
        return out;
      };
      var tp = function (p, x, y, z) {
        p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](F42.hub, x, y, z, 90, 0);
      };
      // 击杀类账本快照：玩家存档、击杀统计、记分板里这名玩家的全部分数。
      var snap = function (p) {
        var s = [String(p.persistentData), 'kills=' + Number(p.getStats().get(Stats.CUSTOM.get(Stats.MOB_KILLS)))];
        var sb = server.getScoreboard(), name = String(p.getGameProfile().getName());
        sb.getObjectives().forEach(function (o) {
          var sc = sb.getPlayerScoreInfo(Java.loadClass('net.minecraft.world.scores.ScoreHolder').forNameOnly(name), o);
          if (sc) s.push(String(o.getName()) + '=' + Number(sc.value()));
        });
        return s.join('|');
      };
      var near = function (en) {
        var box = new AABB(en.getX() - 6, en.getY() - 3, en.getZ() - 6, en.getX() + 6, en.getY() + 6, en.getZ() + 6), n = 0;
        F42.hub.getAllEntities().forEach(function (o) {
          var t = String(o.getType());
          if ((t === 'minecraft:item' || t === 'minecraft:experience_orb') && box.contains(o.getX(), o.getY(), o.getZ())) n++;
        });
        return n;
      };
      var hit = function (p, en) {
        var hp0 = Number(en.getHealth());
        p.attack(en);
        var r = LDDummy.rounds[String(p.uuid) + '|' + (en === F42.plainEn ? 'plain' : 'armored')];
        return {hp0: hp0, hp1: Number(en.getHealth()), shown: r ? Number(r.lastDmg) : -1, r: r};
      };
      var weapon = function (p) { p.setItemSlot(Java.loadClass('net.minecraft.world.entity.EquipmentSlot').MAINHAND, Item.of('minecraft:iron_sword')); };

      if (phase === 'setup') {
        server.runCommandSilent('execute in liandong:hub run forceload add -62 -147');
        server.runCommandSilent('execute in liandong:hub run forceload add -62 -155');
        F42.hub = hubOf();
        checks['主城维度已加载'] = F42.hub != null;
        var GT = Java.loadClass('net.minecraft.world.level.GameType');
        var p = LDTest.online(server, {stayInWorld: true});
        F42.p = p;
        tp(p, dp.x + 1.5, dp.y, dp.z + 0.5);
        p.setGameMode(GT.SURVIVAL);
        weapon(p);
        // 地形探针：两个假人脚下和脚下往下的方块，核位置合不合适。
        [dp, da].forEach(function (d) {
          var col = [];
          for (var y = d.y + 2; y >= d.y - 3; y--) col.push(y + ':' + String(F42.hub.getBlock(d.x, y, d.z).id));
          notes['地形' + d.id] = col.join(' ');
          notes['玩家站位' + d.id] = String(F42.hub.getBlock(d.x + 2, d.y - 1, d.z).id) + '/' + String(F42.hub.getBlock(d.x + 2, d.y, d.z).id);
        });
      } else if (phase === 'hit1') {
        // keep 补回需要主城有人：玩家已在主城，直接跑一次维护。
        LDDummy.keep(server, Date.now());
        notes['hit1 开始'] = 'keep 已跑';
      } else if (phase === 'hit2') {
        var plain = findDummy('plain'), armored = findDummy('armored');
        checks['开服补出无甲假人（一只）'] = plain.length === 1;
        checks['开服补出重甲假人（一只）'] = armored.length === 1;
        F42.plainEn = plain[0]; F42.armoredEn = armored[0];
        var p = F42.p;
        F42.snap0 = snap(p);
        F42.pos0 = [F42.plainEn.getX(), F42.plainEn.getY(), F42.plainEn.getZ()];
        notes['血量上限'] = Number(F42.plainEn.getMaxHealth()) + '/' + Number(F42.armoredEn.getMaxHealth());
        notes['护甲'] = Number(F42.plainEn.getArmorValue()) + '/' + Number(F42.armoredEn.getArmorValue());
        var h = hit(p, F42.plainEn);
        F42.plainDmg = h.shown;
        notes['无甲一刀'] = JSON.stringify({hp0: h.hp0, hp1: h.hp1, shown: h.shown});
        checks['无甲：显示值＝真掉的血（≤0.5）'] = h.shown > 0 && Math.abs((h.hp0 - h.hp1) - h.shown) <= 0.5;
        checks['无甲：有一次伤害'] = h.shown > 0;
        tp(p, da.x + 1.5, da.y, da.z + 0.5);
      } else if (phase === 'big') {
        var p = F42.p;
        var h = hit(p, F42.armoredEn);
        notes['重甲一刀'] = JSON.stringify({hp0: h.hp0, hp1: h.hp1, shown: h.shown});
        checks['重甲：显示值＝真掉的血（≤0.5）'] = h.shown > 0 && Math.abs((h.hp0 - h.hp1) - h.shown) <= 0.5;
        checks['重甲：同一把剑伤害明显更低'] = h.shown > 0 && F42.plainDmg > 0 && h.shown < F42.plainDmg * 0.8;
        // 超过上限的一刀：不死、回满、无掉落无经验。
        var big = F42.plainEn;
        var okAttack = big.attack(F42.hub.damageSources().playerAttack(p), 1000000);
        checks['超限一刀：假人不死'] = big.isAlive() && !big.isDeadOrDying();
        checks['超限一刀：回满血'] = Number(big.getHealth()) >= Number(big.getMaxHealth()) - 0.01;
        checks['超限一刀：地上无掉落无经验'] = near(big) === 0;
        notes['超限一刀'] = 'attack 返回 ' + okAttack + '，血 ' + Number(big.getHealth());
        // 非玩家伤害不理。
        var hpA = Number(big.getHealth());
        big.attack(F42.hub.damageSources().generic(), 50);
        big.attack(F42.hub.damageSources().explosion(null, null), 50);
        checks['怪/环境/爆炸伤害不理'] = Number(big.getHealth()) === hpA;
        // 击退剑 20 下：位置偏移 ≤0.5，玩家不掉血。
        tp(p, dp.x + 1.5, dp.y, dp.z + 0.5);
        p.setItemSlot(Java.loadClass('net.minecraft.world.entity.EquipmentSlot').MAINHAND,
          Item.of('minecraft:iron_sword[enchantments={levels:{"minecraft:knockback":2}}]'));
        var php = Number(p.getHealth());
        for (var i = 0; i < 20; i++) { p.attack(F42.plainEn); p.resetAttackStrengthTicker(); }
        var dx = F42.plainEn.getX() - F42.pos0[0], dy = F42.plainEn.getY() - F42.pos0[1], dz = F42.plainEn.getZ() - F42.pos0[2];
        notes['20 刀后偏移'] = dx.toFixed(2) + ',' + dy.toFixed(2) + ',' + dz.toFixed(2);
        checks['击退 20 下：偏移 ≤0.5 格'] = Math.sqrt(dx * dx + dy * dy + dz * dz) <= 0.5;
        checks['击退 20 下：玩家没掉血'] = Number(p.getHealth()) >= php;
        notes['玩家站位后偏移'] = '见上';
      } else if (phase === 'check') {
        var p = F42.p, lines = LDDummy.lines.slice();
        notes['日志行'] = lines.join(' ⏎ ');
        var plainLine = lines.filter(function (l) { return String(l).indexOf('假人=plain') >= 0; }).pop();
        var armLine = lines.filter(function (l) { return String(l).indexOf('假人=armored') >= 0; }).pop();
        var fields = ['[假人]', '玩家=', '物品=', '总伤害=', '最高=', '每秒=', '次数=', '假人='];
        checks['停手 10 秒后无甲轮日志有一行且字段齐全'] = plainLine != null && fields.every(function (f) { return String(plainLine).indexOf(f) >= 0; });
        checks['重甲轮日志有一行'] = armLine != null;
        checks['日志含玩家名与主手物品'] = plainLine != null && String(plainLine).indexOf('test-mock-player') >= 0 && String(plainLine).indexOf('minecraft:iron_sword') >= 0;
        checks['一轮只一行（无甲）'] = lines.filter(function (l) { return String(l).indexOf('假人=plain') >= 0; }).length === 1;
        var after = snap(p);
        notes['击杀账前'] = F42.snap0; notes['击杀账后'] = after;
        checks['击杀类账本打前后一致'] = after === F42.snap0;
        checks['无甲血量已回满'] = Number(F42.plainEn.getHealth()) >= Number(F42.plainEn.getMaxHealth()) - 0.01;
      } else if (phase === 'remove') {
        F42.plainEn.discard();
        checks['已删无甲假人'] = findDummy('plain').length === 0;
        // 造一只重复的重甲假人：维护应清掉多余的、只留一只。
        server.runCommandSilent('execute in liandong:hub run summon minecraft:husk ' + (da.x + 0.5) + ' ' + da.y + ' ' + (da.z + 0.5) +
          ' {NoAI:1b,Tags:["ld_dummy","ld_dummy_armored"]}');
        notes['重复前重甲数'] = findDummy('armored').length;
        server.runCommandSilent('execute in liandong:hub run summon minecraft:husk ' + (da.x + 0.5) + ' ' + da.y + ' ' + (da.z + 0.5) + ' {NoAI:1b,Tags:["ld_dummy","ld_dummy_armored"]}');
      } else if (phase === 'check2') {
        var np = findDummy('plain'), na = findDummy('armored');
        checks['删后自动补回无甲（一只）'] = np.length === 1;
        if (np.length === 1) {
          var d0 = Math.abs(np[0].getX() - (dp.x + 0.5)) + Math.abs(np[0].getY() - dp.y) + Math.abs(np[0].getZ() - (dp.z + 0.5));
          checks['补回在原位'] = d0 < 0.1;
          checks['补回后属性正确'] = Number(np[0].getMaxHealth()) === cfg.max_health && Number(np[0].getArmorValue()) === 0;
        }
        checks['重复的重甲只留一只（且确实清掉过重复）'] = na.length === 1 && LDDummy.dups() >= 1;
        notes['清重复次数'] = LDDummy.dups();
        if (na.length === 1) checks['重甲护甲值仍是配置值'] = Number(na[0].getArmorValue()) === da.armor;
      }
    } catch (err) {
      F42.error = String(err) + (err && err.stack ? '\n' + err.stack : '');
    } finally {
      if (phase === 'check2' || F42.error) {
        try { notes['清理'] = String(LDTest.cleanup(server)); } catch (err) {}
      }
      output();
    }
    return 1;
  }))));
