// PHASES: setup,wait:1,client,wait:1,resume,wait:1,start,wait:1,finish
// XH12 B-6 只读审计：列出同 UUID 主档的成长、里程碑、首作、收藏、委托与当前背包。
// 不移动、不破坏、不给物、不打开菜单、不写交易或等级记录。
var XH12B6Audit = {sequence: 0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var UUID = Java.loadClass('java.util.UUID');
      var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');

      function count(p, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty() && String(v.id) === id) n += Number(v.getCount());
        }
        return n;
      }
      function inventory(p) {
        var out = [];
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty()) out.push([i, String(v.id), Number(v.getCount())]);
        }
        return out;
      }
      function snapshot(p) {
        return {
          uuid: String(p.uuid), pos: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
          health: Number(p.getHealth()), max_health: Number(p.getMaxHealth()),
          food: Number(p.getFoodData().getFoodLevel()),
          level: Number(LDLevel.level(p)), xp: Number(LDLevel.xp(p)),
          next_level_xp: Number(LDLevel.requiredXp(Number(LDLevel.level(p)) + 1)),
          balance: Number(LDShop.balance(LDShop.snapshot(p))),
          stage: Number(LDLevel.stage(p)), inventory: inventory(p),
          tick: Number(server.tickCount), ms: Date.now()
        };
      }
      function cleanup() {
        var p = XH12B6Audit.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); }
        catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }
      XH12B6Audit.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12B6Audit.sequence, state: state,
          failure: XH12B6Audit.firstFailure || null
        });
      };
      if (!XH12B6Audit.firstFailure) XH12B6Audit.signal(XH12B6Audit.done ? 'completed' : 'running');
      XH12B6Audit.fail = function (err) {
        if (XH12B6Audit.firstFailure) return;
        XH12B6Audit.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12B6Audit.firstFailure, notes: notes};
        try { if (XH12B6Audit.p) f.player = snapshot(XH12B6Audit.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12B6Audit.signal('failed');
      };
      try {
        if (phase === 'setup') {
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12B6Audit.conn = carrier.connection.getConnection();
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          XH12B6Audit.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12B6Audit.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          notes['初始'] = snapshot(fresh);
          checks['续档加载成功'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
          checks['仍是 b5-ok 进度与留料'] = notes['初始'].level === 2 && notes['初始'].xp === 313 &&
            notes['初始'].balance === 39 && count(fresh, 'minecraft:torch') === 43 &&
            count(fresh, 'minecraft:stone_pickaxe') === 9;
        } else if (phase === 'client') {
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12B6Audit.hb = {active: true, seen: {}, positions: {}, received: 0, replied: 0, positionReplies: 0, error: null};
          XH12B6Audit.scan = function () {
            var h = XH12B6Audit.hb;
            if (!h || !h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) {
                  var id = String(packet.getId());
                  if (!h.seen[id]) {
                    h.seen[id] = true; h.received++;
                    XH12B6Audit.p.connection.handleKeepAlive(new In(packet.getId()));
                    h.replied++;
                  }
                } else if (packet instanceof Bundle) {
                  var ps = packet.subPackets().iterator();
                  while (ps.hasNext()) inspect(ps.next());
                }
              };
              var it = XH12B6Audit.conn.channel().outboundMessages().iterator();
              while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12B6Audit.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
                h.positionReplies++;
              }
              XH12B6Audit.signal(XH12B6Audit.done ? 'completed' : 'running');
            } catch (err) {
              h.error = String(err); h.active = false; XH12B6Audit.fail('心跳异常: ' + err);
            }
          };
          XH12B6Audit.pulse = function () {
            if (XH12B6Audit.hb && XH12B6Audit.hb.active) {
              XH12B6Audit.scan();
              if (XH12B6Audit.hb.active) server.scheduleInTicks(20, XH12B6Audit.pulse);
            }
          };
          server.scheduleInTicks(20, XH12B6Audit.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          XH12B6Audit.scan();
          var p = XH12B6Audit.p;
          p.connection.handleMovePlayer(new Move(p.getX(), p.getY(), p.getZ(), true));
          checks['玩家在线生存'] = server.getPlayerList().getPlayers().contains(p) &&
            XH12B6Audit.conn.isConnected() && !p.isCreative() && !p.isSpectator();
        } else if (phase === 'start') {
          var p = XH12B6Audit.p;
          XH12B6Audit.scan();
          var once = p.persistentData.getCompound('ld_level_awards');
          var awardsDone = [], awardsPending = [];
          Object.keys(LDLevel.cfg.awards).forEach(function (id) {
            if (once.getBoolean(id)) awardsDone.push(id);
            else awardsPending.push(id);
          });
          var journeyDone = [], journeyPending = [];
          LDLevel.journey.advancements.forEach(function (row) {
            var adv = server.getAdvancements().get(RL.parse(row.id));
            var done = !!adv && p.getAdvancements().getOrStartProgress(adv).isDone();
            var out = {id: row.id, name: row.name, source: row.source, stage: row.stage, xp: row.xp, direction: row.direction};
            if (done) journeyDone.push(out);
            else journeyPending.push(out);
          });
          var craftDone = [], craftPending = [];
          var craftRow = function (row, group) {
            var done = !!LDCraftDiscovery.done(p, row.id);
            var out = {id: row.id, name: row.name, group: group, suggested_stage: row.suggested_stage};
            if (done) craftDone.push(out); else craftPending.push(out);
          };
          LDCraftDiscovery.cfg.targets.forEach(function (row) { craftRow(row, 'exploration'); });
          LDCraftDiscovery.cfg.specializations.forEach(function (route) {
            route.targets.forEach(function (row) { craftRow(row, route.name); });
          });
          var skills = LDSkills.CATS.map(function (cat) { return LDSkills.info(p, cat); });
          var collections = LDCollections.info(p);
          if (!LDShop.getLedger()) LDShop.load(server);
          var ledger = LDShop.getLedger();
          var record = ledger && ledger.players[String(p.uuid)];
          var orderKeys = LDShop.todayOrders(p);
          var orders = orderKeys.map(function (key) {
            var o = LDShop.cfg.orders[key];
            return {
              key: key, name: o.name, item: o.item, count: Number(o.count), pay: Number(o.pay),
              skill: o.skill, used: record && record.day === LDShop.today() ? Number(record.used[key] || 0) : 0,
              have: count(p, o.item)
            };
          });
          var promo = XHPromotion.progress(p);
          notes['快照'] = snapshot(p);
          notes['成长拆分'] = LDLevel.parts(p);
          notes['等级门槛'] = {
            level: Number(LDLevel.level(p)), xp: Number(LDLevel.xp(p)),
            level10: Number(LDLevel.requiredXp(10)), remaining: Number(LDLevel.requiredXp(10) - LDLevel.xp(p))
          };
          notes['一次性奖励'] = {done: awardsDone, pending: awardsPending};
          notes['里程碑与探索'] = {done: journeyDone, pending: journeyPending};
          notes['工艺首作'] = {done: craftDone, pending: craftPending, progress: LDCraftDiscovery.progress(p)};
          notes['技能'] = skills;
          notes['收藏'] = collections;
          notes['今日委托'] = {
            date: LDShop.today(), quota: LDShop.quota(p), record: record || null, rows: orders,
            weekly: LDShop.weeklyView(p)
          };
          notes['晋升进度'] = promo;
          checks['审计只读读取完成'] = !!notes['快照'] && !!notes['成长拆分'] &&
            journeyDone.length + journeyPending.length === LDLevel.journey.advancements.length &&
            craftDone.length + craftPending.length === LDCraftDiscovery.progress(p).total;
          XH12B6Audit.done = true;
          XH12B6Audit.signal('completed');
        } else if (phase === 'finish') {
          if (XH12B6Audit.hb) XH12B6Audit.hb.active = false;
          notes['最终'] = snapshot(XH12B6Audit.p);
          notes['心跳'] = XH12B6Audit.hb ? {
            received: XH12B6Audit.hb.received, replied: XH12B6Audit.hb.replied,
            positionReplies: XH12B6Audit.hb.positionReplies, error: XH12B6Audit.hb.error
          } : null;
          notes['边界'] = '只读审计；未移动、未破坏、未给物、未打开菜单、未执行交易。';
          notes['清理'] = cleanup();
          checks['审计完成'] = !!XH12B6Audit.done && !XH12B6Audit.firstFailure;
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12B6Audit.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
