// PHASES: setup,wait:6,run,wait:54,finish
// STATUS_PROTOCOL: 1
// F51 阶段1A：在真实自然主档 f51-natural-1118-terra-hunt1 上完成：
// 1) 猎场 I 安全落点保护验证（100 tick 免伤、防贴脸围殴）
// 2) 自然步行出安全区拿探索凭证 + 本人石剑真实击杀 3 只自然僵尸拿试炼凭证 + 自然达 Lv10+
// 3) 本人 /home home 回基地 + 真右键箱子取回自有晋升底料 + 真菜单点击正式晋升二阶「开拓」+ 防重复扣费
var F51Stage1APromote = {
  uuid: '57f26225-4ce0-4331-9dfa-1208fc496ad3',
  name: 'XH12Natural',
  checks: {}, notes: {}, error: '', seq: 0,
  active: false, done: false, safeHits: 0,
  steps: 0, attacks: [], kills: [],
  p: null, conn: null, seen: {}, posSeen: {},
  startTick: 0, dmgListener: null
};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, S = F51Stage1APromote, checks = S.checks, notes = S.notes;
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Box = Java.loadClass('net.minecraft.world.phys.AABB');
      var Mob = Java.loadClass('net.minecraft.world.entity.Mob');
      var Monster = Java.loadClass('net.minecraft.world.entity.monster.Monster');
      var Regions = Java.loadClass('cn.xinhuo.region.RegionRules');
      var UUID = Java.loadClass('java.util.UUID');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var KeepOut = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
      var KeepIn = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
      var PosOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
      var PosIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
      var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
      var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Clip = Java.loadClass('net.minecraft.world.level.ClipContext');
      var HitType = Java.loadClass('net.minecraft.world.phys.HitResult$Type');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
      var pid = UUID.fromString(S.uuid);

      function curPlayer() { return server.getPlayerList().getPlayer(pid) || S.p; }
      function signal(st) {
        if (typeof LDScenarioRun !== 'undefined' && LDScenarioRun.id) {
          JsonIO.write('kubejs/exported/scenario-status.json', {
            version: 1, run_id: LDScenarioRun.id, sequence: ++S.seq, state: st,
            failure: S.error ? {message: S.error} : null
          });
        }
      }
      function countItem(p, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var st = p.getInventory().getItem(i);
          if (!st.isEmpty() && String(st.id) === id) n += Number(st.getCount());
        }
        return n;
      }
      function snap(p) {
        return {
          tick: Number(server.tickCount),
          dim: String(p.serverLevel().dimension),
          pos: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
          health: Number(p.getHealth()),
          food: Number(p.getFoodData().getFoodLevel()),
          level: Number(LDLevel.level(p)),
          xp: Number(LDLevel.xp(p)),
          stage: Number(LDLevel.stage(p)),
          balance: Number(LDShop.balance(LDShop.snapshot(p))),
          iron: countItem(p, 'minecraft:iron_ingot'),
          copper: countItem(p, 'minecraft:copper_ingot'),
          alloy: countItem(p, 'create:andesite_alloy'),
          gems: countItem(p, 'ars_nouveau:source_gem'),
          trial: XHTrial.progress(p, 1),
          pending: LDShop.hasPending(p)
        };
      }
      function cleanup() {
        var a = [];
        try { var p = curPlayer(); if (p && Menus.containerId(p) !== 0) p.doCloseContainer(); } catch (err) { a.push(String(err)); }
        try { var p = curPlayer(); if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); } catch (err) { a.push(String(err)); }
        try { a = a.concat(LDTest.cleanup(server)); } catch (err) { a.push(String(err)); }
        return a;
      }
      function fail(err) {
        if (S.error) return;
        S.error = String(err) + '\n' + String(err.stack || '');
        S.active = false;
        notes.failState = (function () { try { return snap(curPlayer()); } catch (e) { return String(e); } })();
        if (typeof LDScenarioRun !== 'undefined' && LDScenarioRun.id) {
          JsonIO.write('kubejs/exported/scenario-failure.json', {
            version: 1, run_id: LDScenarioRun.id, failure: {message: S.error}, notes: notes
          });
        }
        signal('failed');
      }
      function scanConn() {
        var p = curPlayer();
        if (!p || !p.connection) return;
        var conn = p.connection.getConnection();
        var inspect = function (q) {
          if (q instanceof KeepOut) {
            var k = String(q.getId());
            if (!S.seen[k]) { S.seen[k] = true; p.connection.handleKeepAlive(new KeepIn(q.getId())); }
          } else if (q instanceof PosOut) {
            var k = String(q.getId());
            if (!S.posSeen[k]) { S.posSeen[k] = true; p.connection.handleAcceptTeleportPacket(new PosIn(q.getId())); }
          } else if (q instanceof Bundle) {
            var it = q.subPackets().iterator();
            while (it.hasNext()) inspect(it.next());
          }
        };
        var it = conn.channel().outboundMessages().iterator();
        while (it.hasNext()) inspect(it.next());
      }
      function dist(p, m) {
        return Math.hypot(Number(m.getX()) - Number(p.getX()), Number(m.getY()) - Number(p.getY()), Number(m.getZ()) - Number(p.getZ()));
      }
      function qualifiedZombie(m) {
        if (!m || !m.isAlive() || m.isRemoved() || String(m.type) !== 'minecraft:zombie') return false;
        var t = Regions.source(m);
        if (!t || Number(t.getInt('version')) <= 0) return false;
        var r = String(t.getString('spawn_reason'));
        return String(t.getString('dimension')) === 'liandong:hunting' &&
          String(t.getString('region')) === 'hunting_1' &&
          (r === 'NATURAL' || r === 'CHUNK_GENERATION');
      }
      function nearbyZombies(p, radius) {
        var w = p.serverLevel(), x = Number(p.getX()), y = Number(p.getY()), z = Number(p.getZ()), out = [];
        w.getEntitiesOfClass(Mob, new Box(x - radius, y - 10, z - radius, x + radius, y + 10, z + radius)).forEach(function (m) {
          if (qualifiedZombie(m)) out.push(m);
        });
        out.sort(function (a, b) { return dist(p, a) - dist(p, b); });
        return out;
      }
      function groundAt(w, bx, bz, nearY) {
        var y = Math.floor(nearY);
        var tries = 0;
        while (y < nearY + 4 && tries < 6 && (
          !w.getBlockState(new Pos(bx, y, bz)).getCollisionShape(w, new Pos(bx, y, bz)).isEmpty() ||
          !w.getBlockState(new Pos(bx, y + 1, bz)).getCollisionShape(w, new Pos(bx, y + 1, bz)).isEmpty())) { y++; tries++; }
        tries = 0;
        while (y > nearY - 4 && tries < 6 &&
          w.getBlockState(new Pos(bx, y - 1, bz)).getCollisionShape(w, new Pos(bx, y - 1, bz)).isEmpty()) { y--; tries++; }
        var below = new Pos(bx, y - 1, bz);
        if (w.getBlockState(below).getCollisionShape(w, below).isEmpty()) return null;
        if (!w.getBlockState(new Pos(bx, y, bz)).getCollisionShape(w, new Pos(bx, y, bz)).isEmpty()) return null;
        if (!w.getBlockState(new Pos(bx, y + 1, bz)).getCollisionShape(w, new Pos(bx, y + 1, bz)).isEmpty()) return null;
        if (!w.getFluidState(new Pos(bx, y, bz)).isEmpty() || !w.getFluidState(below).isEmpty()) return null;
        return y;
      }
      function stepToward(p, dx, dz, stepLen) {
        var w = p.serverLevel(), x = Number(p.getX()), y = Number(p.getY()), z = Number(p.getZ());
        var len = Math.hypot(dx, dz);
        if (len < 0.01) return false;
        var baseAng = Math.atan2(dz, dx);
        var offsets = [0, 0.4, -0.4, 0.85, -0.85, 1.35, -1.35, 2.0, -2.0];
        for (var i = 0; i < offsets.length; i++) {
          var ang = baseAng + offsets[i];
          var nx = x + Math.cos(ang) * stepLen, nz = z + Math.sin(ang) * stepLen;
          var gy = groundAt(w, Math.floor(nx), Math.floor(nz), y);
          if (gy === null || Math.abs(gy - y) > 1.05) continue;
          var bbox = p.getBoundingBox().move(nx - x, gy - y, nz - z);
          if (!w.noCollision(p, bbox)) continue;
          p.connection.handleMovePlayer(new Move(nx, gy, nz, true));
          S.steps++;
          return true;
        }
        return false;
      }
      function selectSword(p) {
        for (var i = 0; i < 9; i++) {
          if (String(p.getInventory().getItem(i).id) === 'minecraft:stone_sword') { p.getInventory().selected = i; return true; }
        }
        return false;
      }
      function doHomeAndPromote() {
        var p = curPlayer();
        notes.beforeHome = snap(p);
        checks['猎场自然探索与三杀完成'] = notes.beforeHome.trial.completed && notes.beforeHome.trial.kills >= 3 && notes.beforeHome.trial.exploration;
        if (!checks['猎场自然探索与三杀完成']) throw Error('试炼未完成: ' + JSON.stringify(notes.beforeHome.trial));
        LDLevel.refresh(p);
        notes.afterTrialRefresh = snap(p);
        checks['自然成长达到Lv10以上'] = notes.afterTrialRefresh.level >= 10;
        if (!checks['自然成长达到Lv10以上']) throw Error('自然等级不足Lv10: Lv' + notes.afterTrialRefresh.level + ' xp=' + notes.afterTrialRefresh.xp);

        server.getCommands().performPrefixedCommand(p.createCommandSourceStack(), 'home home');
        p = curPlayer(); S.p = p;
        scanConn();
        notes.afterHome = snap(p);
        checks['本人原生回家到达基地'] = notes.afterHome.dim === 'minecraft:overworld' &&
          Math.hypot(notes.afterHome.pos[0] + 878.5, notes.afterHome.pos[2] - 191.5) < 2.5;
        if (!checks['本人原生回家到达基地']) throw Error('回家位置不符: ' + JSON.stringify(notes.afterHome.pos));

        // 真右键打开基地箱子 (-878, 83, 190)，腾出空格并取回自有晋升底料
        var w = p.serverLevel(), chestPos = new Pos(-878, 83, 190);
        var offs = [[.5,.5,.5],[.5,.8,.5],[.5,.5,.95],[.5,.2,.5],[.2,.5,.5],[.8,.5,.5]];
        var hit = null;
        for (var i = 0; i < offs.length; i++) {
          var o = offs[i], r = w.clip(new Clip(p.getEyePosition(), new Vec(-878 + o[0], 83 + o[1], 190 + o[2]), Clip.Block.OUTLINE, Clip.Fluid.NONE, p));
          if (r.getType() === HitType.BLOCK && r.getBlockPos().equals(chestPos)) { hit = r; break; }
        }
        if (!hit) throw Error('基地箱无视线');
        p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, hit);
        var slots = Number(Menus.slotCount(p));
        checks['真右键打开基地箱子'] = slots === 63;
        if (!checks['真右键打开基地箱子']) throw Error('箱子菜单槽数异常: ' + slots);

        var keepIds = ['minecraft:iron_ingot','minecraft:copper_ingot','create:andesite_alloy','ars_nouveau:source_gem',
          'lightmanscurrency:coin_copper','lightmanscurrency:coin_iron','lightmanscurrency:coin_gold','minecraft:stone_sword'];
        var freed = 0;
        for (var ps = 27; ps < 63 && freed < 5; ps++) {
          var st = Menus.slotItem(p, ps);
          if (!st.isEmpty() && keepIds.indexOf(String(st.id)) < 0) {
            Menus.click(p, ps, 0, Click.QUICK_MOVE);
            if (Menus.slotItem(p, ps).isEmpty()) freed++;
          }
        }
        var wantIds = ['minecraft:iron_ingot','minecraft:copper_ingot','create:andesite_alloy'];
        for (var cs = 0; cs < 27; cs++) {
          var cst = Menus.slotItem(p, cs);
          if (!cst.isEmpty() && wantIds.indexOf(String(cst.id)) >= 0) {
            Menus.click(p, cs, 0, Click.QUICK_MOVE);
          }
        }
        p.doCloseContainer();

        notes.beforePromote = snap(p);
        checks['自有晋升材料与铜币齐备'] = notes.beforePromote.iron >= 16 && notes.beforePromote.copper >= 16 &&
          notes.beforePromote.alloy >= 8 && notes.beforePromote.gems >= 4 && notes.beforePromote.balance >= 100 &&
          XHPromotion.progress(p).ready;
        if (!checks['自有晋升材料与铜币齐备']) throw Error('晋升条件不足: ' + JSON.stringify(notes.beforePromote));

        LDGui.open(p, 'promotion');
        var btn = Menus.slotItem(p, 29);
        checks['打开真晋升菜单且槽29为确认按钮'] = String(btn.id) === 'minecraft:lime_dye';
        if (!checks['打开真晋升菜单且槽29为确认按钮']) throw Error('晋升确认按钮异常: ' + String(btn.id));
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();

        notes.afterPromote = snap(p);
        checks['正式晋升二阶开拓成功'] = notes.afterPromote.stage === 1 && LDLevel.validStageEvidence(p, 1);
        checks['材料与100铜精确扣除'] =
          notes.afterPromote.balance === notes.beforePromote.balance - 100 &&
          notes.afterPromote.iron === notes.beforePromote.iron - 16 &&
          notes.afterPromote.copper === notes.beforePromote.copper - 16 &&
          notes.afterPromote.alloy === notes.beforePromote.alloy - 8 &&
          notes.afterPromote.gems === notes.beforePromote.gems - 4 &&
          !notes.afterPromote.pending;

        // 幂等防重复扣费复点
        LDGui.open(p, 'promotion');
        Menus.click(p, 29, 0, Click.PICKUP);
        p.doCloseContainer();
        notes.afterDuplicate = snap(p);
        checks['重复点击不重复扣费'] = notes.afterDuplicate.stage === 1 &&
          notes.afterDuplicate.balance === notes.afterPromote.balance &&
          notes.afterDuplicate.gems === notes.afterPromote.gems;

        if (!checks['正式晋升二阶开拓成功'] || !checks['材料与100铜精确扣除'] || !checks['重复点击不重复扣费']) {
          throw Error('晋升断言失败');
        }
        S.done = true;
        S.active = false;
        notes.earlyCleanup = cleanup();
        checks['清理连接干净'] = notes.earlyCleanup.length === 0;
        signal('completed');
      }

      function tickLoop() {
        if (!S.active || S.done) return;
        try {
          var p = curPlayer();
          if (!p || !p.isAlive() || !S.conn.isConnected()) throw Error('玩家死亡或断线');
          scanConn();
          if (Number(p.getHealth()) <= 6) throw Error('生命降至6以下，安全止损');
          if (S.steps > 900) throw Error('超出短测步数上限');

          var prog = XHTrial.progress(p, 1);
          if (prog.completed) {
            doHomeAndPromote();
            return;
          }

          var region = XHHunting.position(p);
          var inSafe = !!region && XHHunting.safe(p.level, p.blockPosition(), region);
          var zombies = nearbyZombies(p, 48);

          // 生命偏低且附近怪多时退向安全区规避围攻
          if (Number(p.getHealth()) <= 8.5 && !inSafe) {
            stepToward(p, -127.5 - Number(p.getX()), 0.5 - Number(p.getZ()), 0.3);
            server.scheduleInTicks(1, tickLoop);
            return;
          }

          // 还没完成探索：先稳步向东离开安全区并累积 2400cm + 距落点 >= 20格
          if (!prog.exploration) {
            // 如果路上有贴脸僵尸且已在安全区外，顺手满冷却击退打掉
            var closeZ = (!inSafe && zombies.length && dist(p, zombies[0]) <= 2.7) ? zombies[0] : null;
            if (closeZ && Number(p.getAttackStrengthScale(0.5)) >= 0.9 && p.hasLineOfSight(closeZ)) {
              selectSword(p);
              var preHp = Number(closeZ.getHealth());
              p.attack(closeZ);
              var postHp = Number(closeZ.getHealth());
              S.attacks.push({tick: Number(server.tickCount), pre: preHp, post: postHp, id: String(closeZ.uuid)});
              if (!closeZ.isAlive()) S.kills.push(String(closeZ.uuid));
            } else {
              // 走出安全区后沿东/东南平缓行走至探索完成
              var goalX = Number(p.getX()) < -92 ? -80 : -106;
              var goalZ = Number(p.getX()) < -92 ? 0.5 : 22;
              if (!stepToward(p, goalX - Number(p.getX()), goalZ - Number(p.getZ()), 0.28)) {
                stepToward(p, 0, 1, 0.25);
              }
            }
            server.scheduleInTicks(1, tickLoop);
            return;
          }

          // 探索已完成，开始逐只击杀自然僵尸（确保玩家在安全区外）
          if (inSafe) {
            stepToward(p, 1, 0, 0.28);
            server.scheduleInTicks(1, tickLoop);
            return;
          }
          var outZ = zombies.filter(function (z) {
            var zr = XHHunting.position(z);
            return !zr || !XHHunting.safe(z.level, z.blockPosition(), zr);
          });
          if (!outZ.length) {
            stepToward(p, 1, 0.3, 0.25);
            server.scheduleInTicks(2, tickLoop);
            return;
          }
          var target = outZ[0], d = dist(p, target);
          if (d <= 2.95 && p.hasLineOfSight(target)) {
            if (Number(p.getAttackStrengthScale(0.5)) >= 0.9) {
              selectSword(p);
              var pre = Number(target.getHealth());
              p.attack(target);
              var post = Number(target.getHealth());
              S.attacks.push({tick: Number(server.tickCount), pre: pre, post: post, id: String(target.uuid)});
              if (!target.isAlive()) S.kills.push(String(target.uuid));
            }
            if (d < 2.45) {
              stepToward(p, Number(p.getX()) - Number(target.getX()), Number(p.getZ()) - Number(target.getZ()), 0.28);
            }
            server.scheduleInTicks(1, tickLoop);
          } else {
            stepToward(p, Number(target.getX()) - Number(p.getX()), Number(target.getZ()) - Number(p.getZ()), 0.28);
            server.scheduleInTicks(1, tickLoop);
          }
        } catch (err) {
          fail(err);
        }
      }

      try {
        if (phase === 'setup') {
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          S.conn = carrier.connection.getConnection();
          server.getPlayerList().remove(carrier);
          var gp = new GP(pid, S.name);
          S.p = LDTest.player(server, S.name, gp);
          server.getPlayerList().placeNewPlayer(S.conn, S.p, Cookie.createInitial(gp, false));
          S.startTick = Number(server.tickCount);
          S.safeHits = 0;
          selectSword(S.p);

          // 记录安全区内的所有实际受击
          if (!S.dmgListener) {
            S.dmgListener = true;
            NativeEvents.onEvent(Priority.LOWEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingDamageEvent$Post'), function (ev) {
              var ent = ev.getEntity();
              if (!ent || String(ent.uuid) !== S.uuid) return;
              var reg = XHHunting.position(ent);
              if (reg && XHHunting.safe(ent.level, ent.blockPosition(), reg) && Number(ev.getNewDamage()) > 0) {
                S.safeHits++;
              }
            });
          }

          notes.initial = snap(S.p);
          var r0 = XHHunting.position(S.p);
          notes.initialInSafe = !!r0 && XHHunting.safe(S.p.level, S.p.blockPosition(), r0);
          checks['自然猎场起点就绪'] = notes.initial.dim === 'liandong:hunting' && notes.initialInSafe &&
            notes.initial.balance === 103 && notes.initial.stage === 0 && notes.initial.health >= 20 &&
            String(S.p.getMainHandItem().id) === 'minecraft:stone_sword';
          if (!checks['自然猎场起点就绪']) throw Error('自然起点异常: ' + JSON.stringify(notes.initial));
          S.active = true;
          var hb = function () {
            if (!S.active || S.done) return;
            try { scanConn(); signal('running'); server.scheduleInTicks(20, hb); } catch (e) { fail(e); }
          };
          hb();
        } else if (phase === 'run') {
          if (S.error) throw Error(S.error);
          var p = curPlayer();
          notes.afterSafeWait = snap(p);
          var waited = Number(server.tickCount) - S.startTick;
          notes.safeWaitTicks = waited;
          notes.safeHits = S.safeHits;
          checks['猎场安全落点持续免伤生效'] = waited >= 66 && S.safeHits === 0 && notes.afterSafeWait.health >= notes.initial.health;
          if (!checks['猎场安全落点持续免伤生效']) throw Error('安全落点免伤未生效: waited=' + waited + ' hits=' + S.safeHits + ' hp=' + notes.afterSafeWait.health);
          server.scheduleInTicks(1, tickLoop);
        } else if (phase === 'finish') {
          S.active = false;
          notes.steps = S.steps;
          notes.attackCount = S.attacks.length;
          notes.killIds = S.kills;
          if (!S.done) {
            notes.final = snap(curPlayer());
            notes.cleanup = cleanup();
            if (!S.error) fail(Error('阶段1A未在时间窗口内完成晋升'));
          }
        }
      } catch (err) {
        fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: S.error});
      return 1;
    }))));
