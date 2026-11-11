// PHASES: setup,wait:3,hub1,wait:12,out1,wait:1,check1,setup2,wait:1,check2,first,wait:3,first_hub,wait:62,first_out,wait:1,check3,msg
// Y19：重生/首登保护在主城不流逝，出主城按剩余恢复且不超配置上限；提示说清遗体右键与回程；
// 禁建提示指到中央广场房管。原生连接玩家走真实死亡、重生与菜单回城/回野外，不直接调计时函数。
var LY19 = {p1: null, p2: null, p3: null, deathAt: null, pendingBefore: 0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var checks = {}, notes = {}, error = '';
    var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
    var BP = Java.loadClass('net.minecraft.core.BlockPos');
    var OW = Java.loadClass('net.minecraft.world.level.Level').OVERWORLD;
    var hubOf = function () {
      var found = null;
      server.getAllLevels().forEach(function (l) { if (String(l.dimension) === 'liandong:hub') found = l; });
      return found;
    };
    var dim = function (p) { return String(p.serverLevel().dimension); };
    var effect = function (p) {
      var eff = p.getEffect(MobEffects.DAMAGE_RESISTANCE);
      return eff ? {ticks: Number(eff.getDuration()), amp: Number(eff.getAmplifier())} : {ticks: 0, amp: -1};
    };
    // 真实死亡 + 原生重生，不直调 LDSpawnSafety.respawned。
    var kill = function (p) {
      p.setHealth(0);
      p.die(p.level.damageSources().generic());
      return LDTest.respawn(server, p);
    };
    var U = function (p) { return String(p.uuid); };
    var cfg = LDSpawnSafety.cfg;
    try {
      if (phase === 'setup') {
        // P1：没有床、死在野外 → 50_hub 一 tick 后送主城。先清掉首登 60 秒，只测重生这段。
        var p = LDTest.online(server, {stayInWorld: true});
        p.removeAllEffects();
        LY19.deathAt = {x: Number(p.getX()), y: Number(p.getY()), z: Number(p.getZ()), dim: dim(p)};
        p = kill(p);
        LY19.p1 = p;
        notes['P1死亡点'] = LY19.deathAt.dim + ' ' + [LY19.deathAt.x, LY19.deathAt.y, LY19.deathAt.z].join(',');
      } else if (phase === 'hub1') {
        var p = LY19.p1;
        checks['没床死亡后真实进城'] = dim(p) === 'liandong:hub';
        checks['主城内保护已收起'] = !p.getEffect(MobEffects.DAMAGE_RESISTANCE);
        var pnd = LDSpawnSafety.pending[U(p)];
        checks['收起的是重生保护剩余'] = !!pnd && Number(pnd.ticks) > 0 && Number(pnd.ticks) <= 200 && Number(pnd.amp) === 4;
        LY19.pendingBefore = pnd ? Number(pnd.ticks) : 0;
        notes['主城收起剩余tick'] = LY19.pendingBefore;
      } else if (phase === 'out1') {
        var p = LY19.p1;
        checks['出城前仍在主城'] = dim(p) === 'liandong:hub';
        var pnd = LDSpawnSafety.pending[U(p)];
        checks['停留12秒未耗保护'] = !!pnd && Number(pnd.ticks) === LY19.pendingBefore;
        notes['菜单回野外返回'] = String(LDHub.fromHub(p));
        checks['菜单回野外已出城'] = dim(p) !== 'liandong:hub';
      } else if (phase === 'check1') {
        var p = LY19.p1, e1 = effect(p);
        checks['出城后仍有保护'] = e1.ticks > 0 && e1.amp === 4;
        checks['保护总时长不超配置上限'] = e1.ticks <= Number(cfg.deferred_max_seconds) * 20;
        checks['保护接近重生设定10秒'] = e1.ticks > 100 && e1.ticks <= 200;
        notes['出城保护剩余tick'] = e1.ticks;
      } else if (phase === 'setup2') {
        // P2：床放在野外脚下；死三次，核保护照常与连倒延长（f24 另跑同一套直接断言）。
        var p = LDTest.online(server, {stayInWorld: true});
        p.removeAllEffects();
        var ow = server.overworld(), Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
        var at = p.blockPosition(), bed = new BP(at.getX(), at.getY(), at.getZ());
        ow.setBlockAndUpdate(bed, Blocks.WHITE_BED.defaultBlockState());
        p.setRespawnPosition(OW, bed, 0, true, false);
        notes['床方块'] = String(ow.getBlock(bed).id);
        checks['床重生点被认出'] = String(ow.getBlock(bed).id) === 'minecraft:white_bed' && LDHub.respawnedAtHome(p) === true;
        var rows = [];
        for (var n = 1; n <= 3; n++) {
          p = kill(p);
          var e2 = effect(p);
          rows.push(n + ':' + e2.ticks + '/' + e2.amp + '/' + dim(p) + '/床判' + LDHub.respawnedAtHome(p));
          if (n === 1) checks['有床第1次重生保护照常10秒'] = e2.ticks === 200 && e2.amp === 4;
          if (n === 2) checks['有床第2次重生保护照常10秒'] = e2.ticks === 200 && e2.amp === 4;
          if (n === 3) checks['连倒第3次延长30秒'] = e2.ticks === 600 && e2.amp === 4;
        }
        LY19.p2 = p;
        checks['有床死亡在野外重生'] = dim(p) === 'minecraft:overworld' && LDHub.respawnedAtHome(p) === true;
        notes['P2三次重生'] = rows.join('；');
      } else if (phase === 'check2') {
        var p = LY19.p2, e2 = effect(p);
        checks['连倒保护在野外仍有效'] = e2.ticks > 0 && e2.ticks <= 600 && e2.amp === 4;
        checks['连倒期间仍留在野外'] = dim(p) === 'minecraft:overworld';
        notes['连倒1秒后剩余tick'] = e2.ticks;
      } else if (phase === 'first') {
        // P3：全新玩家首登；一 tick 后由 50_hub 送主城，60 秒首登保护应被收起。
        var p = LDTest.online(server);
        LY19.p3 = p;
        notes['首登保护登记'] = !!LDSpawnSafety.tracked[U(p)];
      } else if (phase === 'first_hub') {
        var p = LY19.p3;
        checks['首登真实进城'] = dim(p) === 'liandong:hub';
        checks['首登保护已收起'] = !p.getEffect(MobEffects.DAMAGE_RESISTANCE);
        var pnd = LDSpawnSafety.pending[U(p)];
        checks['首登收起约60秒'] = !!pnd && Number(pnd.ticks) > 1100 && Number(pnd.amp) === 4;
        LY19.pendingBefore = pnd ? Number(pnd.ticks) : 0;
        notes['首登收起剩余tick'] = LY19.pendingBefore;
      } else if (phase === 'first_out') {
        var p = LY19.p3;
        checks['逛满60秒仍在主城'] = dim(p) === 'liandong:hub';
        var pnd = LDSpawnSafety.pending[U(p)];
        checks['逛满60秒保护未耗'] = !!pnd && Number(pnd.ticks) === LY19.pendingBefore;
        notes['菜单回野外返回'] = String(LDHub.fromHub(p));
      } else if (phase === 'check3') {
        var p = LY19.p3, e3 = effect(p);
        checks['首登下野外仍有60秒保护'] = e3.ticks > 1100 && e3.ticks <= 1200 && e3.amp === 4;
        checks['首登保护不超配置上限'] = e3.ticks <= Number(cfg.deferred_max_seconds) * 20;
        notes['首登出城剩余tick'] = e3.ticks;
      } else if (phase === 'msg') {
        // 两条重生提示都要说清「遗体旁右键取回」和菜单回程；禁建提示指到中央广场房管。
        var rmsg = String(cfg.respawn_message), cmsg = String(cfg.chain_message).replace(/%n/g, '3');
        var pmsg = String(LDHub.cfg.messages.protected);
        checks['重生提示含遗体右键取回'] = rmsg.indexOf('遗体') >= 0 && rmsg.indexOf('右键') >= 0;
        checks['重生提示含菜单回程'] = rmsg.indexOf('菜单') >= 0 && rmsg.indexOf('回到上一个位置') >= 0;
        checks['连倒提示含遗体右键取回'] = cmsg.indexOf('遗体') >= 0 && cmsg.indexOf('右键') >= 0;
        checks['连倒提示含菜单回程'] = cmsg.indexOf('菜单') >= 0 && cmsg.indexOf('回到上一个位置') >= 0;
        checks['禁建提示指到中央广场房管'] = pmsg.indexOf('中央广场') >= 0 && pmsg.indexOf('房管') >= 0;
        notes['重生提示'] = rmsg;
        notes['连倒提示'] = cmsg;
        notes['禁建提示'] = pmsg;
        // 真实在主城破坏一格：非管理员应被 BlockEvents 拦下，方块还在、遥测有 protect。
        // 主城地形靠 --dim 提供，固定坐标不能假定有方块；在广场边放一块石头再破坏。
        var hub = hubOf(), s = LDHub.cfg.spawn, Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
        LDHub.toHub(LY19.p1);
        checks['回主城成功'] = dim(LY19.p1) === 'liandong:hub';
        var pos = new BP(s.x + 2, s.y, s.z + 2);
        checks['测试方块不在楼内'] = !LDHub.plotAt(Number(pos.getX()), Number(pos.getY()), Number(pos.getZ()));
        hub.setBlockAndUpdate(pos, Blocks.STONE.defaultBlockState());
        var before = String(hub.getBlock(pos).id);
        try { LY19.p1.gameMode.destroyBlock(pos); } catch (err) { notes['破坏调用'] = String(err); }
        var after = String(hub.getBlock(pos).id);
        checks['主城破坏被拦下方块未变'] = before === 'minecraft:stone' && before === after;
        notes['方块'] = before + '→' + after;
        checks['遥测有保护拦截'] = LDHub.telLog.some(function (line) { return String(line).indexOf('protect test-mock-player break') === 0; });
      } else {
        throw Error('未知阶段：' + phase);
      }
    } catch (err) {
      error = String(err) + (err && err.stack ? '\n' + err.stack : '');
    }
    if (error || phase === 'msg') notes['清理'] = LDTest.cleanup(server).join(';');
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
