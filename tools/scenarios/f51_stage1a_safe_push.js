// PHASES: setup,wait:6,run,wait:6,finish
// F51 阶段1A机制探针（预设隔离，仅证推离不再崩连接，不作自然证据）：
// 安全区内僵尸锁定玩家并贴住，玩家 tick 后应清仇恨、被推离且连接不断。
var F51SafePush = {
  uuid: '57f26225-4ce0-4331-9dfa-1208fc496ad3',
  name: 'XH12Natural',
  checks: {}, notes: {}, error: '', p: null, conn: null, mob: null, startTick: 0
};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, S = F51SafePush, checks = S.checks, notes = S.notes;
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var Type = Java.loadClass('net.minecraft.world.entity.EntityType');
      var Spawn = Java.loadClass('net.minecraft.world.entity.MobSpawnType');
      var pid = UUID.fromString(S.uuid);

      function freeSpot(w, y0) {
        var offs = [[4, 4], [4, 0], [0, 4], [-4, 0], [0, -4], [4, -4], [-4, 4], [-4, -4], [2, 2], [6, 2]];
        for (var i = 0; i < offs.length; i++) {
          var bx = Math.floor(Number(S.p.getX())) + offs[i][0], bz = Math.floor(Number(S.p.getZ())) + offs[i][1];
          for (var dy = 2; dy >= -2; dy--) {
            var y = Math.floor(y0) + dy;
            var feet = new Pos(bx, y, bz), head = new Pos(bx, y + 1, bz), below = new Pos(bx, y - 1, bz);
            if (!w.getBlockState(feet).getCollisionShape(w, feet).isEmpty()) continue;
            if (!w.getBlockState(head).getCollisionShape(w, head).isEmpty()) continue;
            if (w.getBlockState(below).getCollisionShape(w, below).isEmpty()) continue;
            if (!w.getFluidState(feet).isEmpty()) continue;
            return {x: bx + 0.5, y: y, z: bz + 0.5};
          }
        }
        return null;
      }
      function snap(m) {
        if (!m) return null;
        return {
          hp: Number(S.p ? S.p.getHealth() : 0),
          mobX: Number(m.getX()), mobY: Number(m.getY()), mobZ: Number(m.getZ()),
          target: m.getTarget() ? String(m.getTarget().uuid) : null,
          alive: m.isAlive() && !m.isRemoved(),
          homeDist: Math.hypot(Number(m.getX()) + 127.5, Number(m.getZ()) - 0.5),
          inSafe: !!XHHunting.position(m) && XHHunting.safe(m.level, m.blockPosition(), XHHunting.position(m))
        };
      }
      function cleanup() {
        var a = [];
        try { if (S.p && S.p.isAlive()) server.getPlayerList().remove(S.p); } catch (err) { a.push(String(err)); }
        try { if (S.mob && S.mob.isAlive()) S.mob.discard(); } catch (err) { a.push(String(err)); }
        try { a = a.concat(LDTest.cleanup(server)); } catch (err) { a.push(String(err)); }
        return a;
      }
      function fail(err) {
        if (S.error) return;
        S.error = String(err) + '\n' + String(err.stack || '');
        notes.failState = (function () { try { return snap(S.mob); } catch (e) { return String(e); } })();
        JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: S.error});
      }

      try {
        if (phase === 'setup') {
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          S.conn = carrier.connection.getConnection();
          server.getPlayerList().remove(carrier);
          var gp = new GP(pid, S.name);
          S.p = LDTest.player(server, S.name, gp);
          server.getPlayerList().placeNewPlayer(S.conn, S.p, Cookie.createInitial(gp, false));
          var world = S.p.serverLevel();
          checks['自然档载入猎场安全落点'] = String(world.dimension) === 'liandong:hunting' &&
            !!XHHunting.position(S.p) && XHHunting.safe(world, S.p.blockPosition(), XHHunting.position(S.p));
          if (!checks['自然档载入猎场安全落点']) throw Error('起点不在猎场安全区: ' + String(world.dimension) + ' ' + S.p.blockPosition());

          var mob = Type.ZOMBIE.spawn(world, new Pos(-100, 100, 0), Spawn.COMMAND);
          var spot = mob ? freeSpot(world, S.p.getY()) : null;
          if (spot) mob.setPos(spot.x, spot.y, spot.z);
          checks['僵尸在安全区内落脚'] = !!mob && !!spot && !!XHHunting.position(mob) &&
            XHHunting.safe(world, mob.blockPosition(), XHHunting.position(mob));
          if (!checks['僵尸在安全区内落脚']) throw Error('僵尸生成失败或无安全区内落脚点');
          mob.setTarget(S.p);
          S.mob = mob;
          S.startTick = Number(server.tickCount);
          notes.before = snap(mob);
        } else if (phase === 'run') {
          if (S.error) throw Error(S.error);
          var probe = function () {
            try {
              if (S.error) throw Error(S.error);
              var p = server.getPlayerList().getPlayer(pid) || S.p;
              var waited = Number(server.tickCount) - S.startTick;
              if (waited < 30) { server.scheduleInTicks(Math.min(10, 30 - waited), probe); return; }
              S.p = p;
              notes.after = snap(S.mob);
              checks['玩家连接存活'] = !!p && p.isAlive() && S.conn.isConnected();
              checks['安全区内僵尸仍存活'] = !!S.mob && S.mob.isAlive() && !S.mob.isRemoved();
              checks['僵尸仇恨已清'] = !S.mob.getTarget();
              checks['僵尸已被推离落点'] = notes.after.homeDist > notes.before.homeDist + 0.2 || !notes.after.inSafe;
              notes.cleanup = cleanup();
              checks['清理干净'] = notes.cleanup.length === 0;
            } catch (err) { fail(err); }
          };
          probe();
        } else if (phase === 'finish') {
          if (!checks['玩家连接存活']) fail(Error('安全区推离探针未在窗口内完成：' + JSON.stringify(checks)));
        }
      } catch (err) {
        fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: S.error});
      return 1;
    }))));
