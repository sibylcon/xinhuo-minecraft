// PHASES: setup,wait:5,check
// F31：主世界被怪打死、下界环境死各打一行 [ldtel] death；字段对、日志文件里有这行、死亡不动库存；
// 同一人短时间再死要带连死次数与距离。埋点只读，不改消息/效果/掉落（f24 另跑回归）。
var F31 = {checks: {}, notes: {}, error: ''};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var checks = F31.checks, notes = F31.notes;
    var ES = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
    var GT = Java.loadClass('net.minecraft.world.level.GameType');
    var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
    var BP = Java.loadClass('net.minecraft.core.BlockPos');
    // 日志一行 → {键: 值}；前缀 [ldtel] death <名> 没有 =，自然跳过。
    // KubeJS 的 getLevel 有重载，Rhino 传 ResourceKey 报歧义；按维度 id 在 getAllLevels 里找（H4b 同坑）。
    var levelOf = function (server, id) {
      var it = server.getAllLevels().iterator();
      while (it.hasNext()) {
        var l = it.next();
        if (String(l.dimension) === id) return l;
      }
      return null;
    };
    var kvOf = function (line) {
      var out = {};
      String(line).split(' ').forEach(function (t) { var i = t.indexOf('='); if (i > 0) out[t.slice(0, i)] = t.slice(i + 1); });
      return out;
    };
    var kill = function (p, src) {
      var hurt = p.attack(src, 100);
      var died = p.isDeadOrDying();
      if (!died) { p.setHealth(0); p.die(src); died = p.isDeadOrDying(); }
      return 'hurt=' + hurt + '，死=' + died;
    };
    // 背包里的木棍数：keepInventory 下死亡应原样留着，证明埋点没动库存。
    var sticks = function (p) {
      var n = 0, inv = p.getInventory();
      for (var i = 0; i < inv.getContainerSize(); i++) {
        var s = inv.getItem(i);
        if (String(s.id) === 'minecraft:stick') n += Number(s.getCount());
      }
      return n;
    };
    var write = function () { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: F31.error}); };
    try {
      if (phase === 'setup') {
        server.runCommandSilent('gamerule keepInventory true');
        var ow = server.overworld();
        // 一号：主世界，穿三件并带一根木棍，用来核「穿了什么」和「死亡不动库存」。
        var p1 = LDTest.online(server, {stayInWorld: true});
        F31.p1 = p1;
        p1.setGameMode(GT.SURVIVAL);
        p1.setItemSlot(ES.HEAD, Item.of('minecraft:iron_helmet'));
        p1.setItemSlot(ES.CHEST, Item.of('minecraft:iron_chestplate'));
        p1.setItemSlot(ES.MAINHAND, Item.of('minecraft:iron_sword'));
        p1.give(Item.of('minecraft:stick', 7));
        // 二号：下界 0,120 先铺一层石头平台，避免落在岩浆海里；留存维度用来核 dim 与坐标。
        var nether = levelOf(server, 'minecraft:the_nether');
        for (var dx = -2; dx <= 2; dx++) for (var dz = -2; dz <= 2; dz++) {
          nether.setBlockAndUpdate(new BP(dx, 119, dz), Blocks.STONE.defaultBlockState());
          nether.setBlockAndUpdate(new BP(dx, 120, dz), Blocks.AIR.defaultBlockState());
          nether.setBlockAndUpdate(new BP(dx, 121, dz), Blocks.AIR.defaultBlockState());
        }
        var p2 = LDTest.online(server, {stayInWorld: true});
        F31.p2 = p2;
        p2['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](nether, 0.5, 120, 0.5, 0, 0);
        p2.setGameMode(GT.SURVIVAL);
        p2.setItemSlot(ES.CHEST, Item.of('minecraft:leather_chestplate'));
        notes['平台'] = '下界 0,120 已铺 5x5';
        notes['一号模式'] = p1.isCreative() ? '创造（改生存没生效）' : '生存';
        notes['二号维度'] = String(p2.serverLevel().dimension);
      } else if (phase === 'check') {
        var ow = server.overworld(), nether = levelOf(server, 'minecraft:the_nether'), p1 = F31.p1, p2 = F31.p2;
        p2.hasChangedDimension();
        // 一号：主世界，真僵尸作伤害来源。
        var zombie = ow.createEntity('minecraft:zombie');
        var zx = p1.getX(), zy = p1.getY(), zz = p1.getZ();
        zombie.setPos(zx, zy, zz);
        zombie.setNoAi(true);
        ow.addFreshEntity(zombie);
        F31.zombie = zombie;
        var px1 = p1.getX(), py1 = p1.getY(), pz1 = p1.getZ();
        notes['主世界击杀'] = kill(p1, ow.damageSources().mobAttack(zombie));
        var line1 = String(LDSpawnSafety.lastDeathLine()), kv1 = kvOf(line1), head1 = line1.split(' ');
        F31.line1 = line1;
        checks['主世界死亡有行'] = head1[0] === '[ldtel]' && head1[1] === 'death';
        checks['一号谁'] = head1[2] === 'test-mock-player';
        checks['一号维度'] = kv1.dim === 'minecraft:overworld';
        checks['一号位置'] = Math.abs(Number(kv1.x) - px1) < 0.6 && Math.abs(Number(kv1.y) - py1) < 0.6 &&
          Math.abs(Number(kv1.z) - pz1) < 0.6;
        checks['一号死因是怪'] = kv1.cause !== '-' && kv1.cause.indexOf('mob') >= 0;
        checks['一号凶手是僵尸'] = kv1.killer === 'minecraft:zombie';
        checks['一号穿戴'] = kv1.gear === 'minecraft:iron_helmet,minecraft:iron_chestplate,-,-,minecraft:iron_sword,-';
        checks['一号体温与防护字段齐全'] = kv1.body !== undefined && kv1.world !== undefined &&
          kv1.cold !== undefined && kv1.heat !== undefined;
        checks['一号首倒不算连死'] = kv1.chain === '1' && kv1.dist === '-' && Number(kv1.gap) === -1;
        checks['死亡不动库存'] = String(p1.getItemBySlot(ES.CHEST).id) === 'minecraft:iron_chestplate' &&
          sticks(p1) >= 7;
        // 二号：下界岩浆（环境伤害，无凶手实体）。
        notes['下界击杀'] = kill(p2, nether.damageSources().lava());
        var line2 = String(LDSpawnSafety.lastDeathLine()), kv2 = kvOf(line2), head2 = line2.split(' ');
        F31.line2 = line2;
        checks['下界死亡有行'] = head2[0] === '[ldtel]' && head2[1] === 'death';
        checks['二号维度'] = kv2.dim === 'minecraft:the_nether';
        checks['二号死因是环境'] = kv2.cause !== '-' && kv2.cause.indexOf('lava') >= 0;
        checks['二号无凶手'] = kv2.killer === '-';
        checks['二号位置在下界平台'] = Math.abs(Number(kv2.x) - 0.5) < 2 && Math.abs(Number(kv2.z) - 0.5) < 2 &&
          Number(kv2.y) >= 118 && Number(kv2.y) <= 122;
        var g2 = String(kv2.gear).split(',');
        checks['二号穿戴'] = g2.length === 6 && g2[1] === 'minecraft:leather_chestplate';
        // 日志是否真落盘：KubeJS 类过滤禁 java.nio.file，场景内读不了；停服后 grep latest.log 取证（见本卡记录）。
        // 同一人短时间同一带再死：重生夹具可用才核 chain/dist，不可用只记笔记，不在夹具上降断言。
        try {
          var q = LDTest.respawn(server, p1);
          if (q && !q.isDeadOrDying()) {
            q.setGameMode(GT.SURVIVAL);
            notes['二次击杀'] = kill(q, ow.damageSources().generic());
            var line3 = String(LDSpawnSafety.lastDeathLine()), kv3 = kvOf(line3);
            F31.line3 = line3;
            checks['连死记第二次'] = kv3.chain === '2';
            var dx = Number(kv3.x) - Number(kv1.x), dy = Number(kv3.y) - Number(kv1.y), dz = Number(kv3.z) - Number(kv1.z);
            var expect = Math.sqrt(dx * dx + dy * dy + dz * dz);
            checks['连死距离与死点对得上'] = Math.abs(Number(kv3.dist) - expect) < 0.3 && Number(kv3.gap) >= 0;
          } else notes['连死核查'] = '重生夹具未返回活玩家，连死只由首倒 chain=1 证明；见 f24 同一限制';
        } catch (err) { notes['连死核查'] = '重生异常：' + String(err); }
        server.runCommandSilent('gamerule keepInventory false');
      }
    } catch (err) {
      F31.error = String(err) + (err && err.stack ? '\n' + err.stack : '');
    } finally {
      if (phase === 'check' || F31.error) {
        try { LDTest.cleanup(server); } catch (err) { notes['清理'] = String(err); }
        try { server.runCommandSilent('gamerule keepInventory false'); } catch (err) {}
        if (F31.zombie) { try { F31.zombie.discard(); } catch (err) {} }
      }
      write();
    }
    return 1;
  }))));
