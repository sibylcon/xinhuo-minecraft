// PHASES: setup,wait:1,client,wait:1,resume,wait:1,open,wait:2,buy,wait:4,verify,finish
// XH12 B-6：同 UUID 主档真实右键联动菜单，进入系统商店并只买一份 8 面包。
// 保留晋升料；不使用命令、菜单桥直调交易或任何直接给物。
var XH12B6Food = {sequence: 0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var UUID = Java.loadClass('java.util.UUID');
      var Profile = Java.loadClass('com.mojang.authlib.GameProfile');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');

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
          balance: Number(LDShop.balance(LDShop.snapshot(p))),
          stage: Number(LDLevel.stage(p)), inventory: inventory(p),
          tick: Number(server.tickCount), ms: Date.now()
        };
      }
      function cleanup() {
        var p = XH12B6Food.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); }
        catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }
      XH12B6Food.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12B6Food.sequence, state: state,
          failure: XH12B6Food.firstFailure || null
        });
      };
      if (!XH12B6Food.firstFailure) XH12B6Food.signal(XH12B6Food.done ? 'completed' : 'running');
      XH12B6Food.fail = function (err) {
        if (XH12B6Food.firstFailure) return;
        XH12B6Food.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12B6Food.firstFailure, notes: notes};
        try { if (XH12B6Food.p) f.player = snapshot(XH12B6Food.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12B6Food.signal('failed');
      };
      try {
        if (phase === 'setup') {
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12B6Food.conn = carrier.connection.getConnection();
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          XH12B6Food.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12B6Food.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          XH12B6Food.before = snapshot(fresh);
          notes['初始'] = XH12B6Food.before;
          checks['续档加载成功'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
          checks['b5-ok 基线连续'] = XH12B6Food.before.level === 2 && XH12B6Food.before.xp === 313 &&
            XH12B6Food.before.balance === 39 && XH12B6Food.before.stage === 0 &&
            count(fresh, 'minecraft:torch') === 43 && count(fresh, 'minecraft:stone_pickaxe') === 9;
        } else if (phase === 'client') {
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12B6Food.hb = {active: true, seen: {}, positions: {}, received: 0, replied: 0, positionReplies: 0, error: null};
          XH12B6Food.scan = function () {
            var h = XH12B6Food.hb;
            if (!h || !h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) {
                  var id = String(packet.getId());
                  if (!h.seen[id]) {
                    h.seen[id] = true; h.received++;
                    XH12B6Food.p.connection.handleKeepAlive(new In(packet.getId()));
                    h.replied++;
                  }
                } else if (packet instanceof Bundle) {
                  var ps = packet.subPackets().iterator();
                  while (ps.hasNext()) inspect(ps.next());
                }
              };
              var it = XH12B6Food.conn.channel().outboundMessages().iterator();
              while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12B6Food.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
                h.positionReplies++;
              }
              XH12B6Food.signal(XH12B6Food.done ? 'completed' : 'running');
            } catch (err) {
              h.error = String(err); h.active = false; XH12B6Food.fail('心跳异常: ' + err);
            }
          };
          XH12B6Food.pulse = function () {
            if (XH12B6Food.hb && XH12B6Food.hb.active) {
              XH12B6Food.scan();
              if (XH12B6Food.hb.active) server.scheduleInTicks(20, XH12B6Food.pulse);
            }
          };
          server.scheduleInTicks(20, XH12B6Food.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          XH12B6Food.scan();
          var p = XH12B6Food.p;
          p.connection.handleMovePlayer(new Move(p.getX(), p.getY(), p.getZ(), true));
          checks['玩家在线生存'] = server.getPlayerList().getPlayers().contains(p) &&
            XH12B6Food.conn.isConnected() && !p.isCreative() && !p.isSpectator();
        } else if (phase === 'open') {
          var p = XH12B6Food.p;
          XH12B6Food.scan();
          p.getInventory().selected = 8;
          var stack = p.getMainHandItem();
          checks['手持联动菜单'] = !stack.isEmpty() && String(stack.id) === 'kubejs:server_menu';
          var result = p.gameMode.useItem(p, p.serverLevel(), stack, Hand.MAIN_HAND);
          notes['右键结果'] = String(result);
          server.scheduleInTicks(1, function () {
            try {
              XH12B6Food.scan();
              notes['菜单槽数'] = Number(Menus.slotCount(XH12B6Food.p));
              checks['右键打开联动菜单'] = Menus.containerId(XH12B6Food.p) !== XH12B6Food.p.inventoryMenu.containerId;
              var slot = Menus.slotItem(XH12B6Food.p, 30);
              notes['主菜单商店格'] = [30, String(slot.id), String(slot.getHoverName().getString())];
            } catch (err) { XH12B6Food.fail(err); }
          });
        } else if (phase === 'buy') {
          var p = XH12B6Food.p;
          XH12B6Food.scan();
          notes['购买前菜单槽数'] = Number(Menus.slotCount(p));
          if (Menus.containerId(p) === p.inventoryMenu.containerId) throw Error('主菜单未打开');
          Menus.click(p, 30, 0, Click.PICKUP);
          server.scheduleInTicks(2, function () {
            try {
              XH12B6Food.scan();
              var product = Menus.slotItem(XH12B6Food.p, 21);
              notes['商店面包格'] = [21, String(product.id), String(product.getHoverName().getString())];
              checks['系统商店面包格正确'] = !product.isEmpty() && String(product.id) === 'minecraft:bread';
              Menus.click(XH12B6Food.p, 21, 0, Click.PICKUP);
            } catch (err) { XH12B6Food.fail(err); }
          });
        } else if (phase === 'verify') {
          var p = XH12B6Food.p;
          XH12B6Food.scan();
          XH12B6Food.after = snapshot(p);
          notes['购买后'] = XH12B6Food.after;
          notes['面包获得'] = count(p, 'minecraft:bread');
          checks['只买得 8 面包'] = count(p, 'minecraft:bread') === 8;
          checks['余额 39→31'] = XH12B6Food.before.balance === 39 && XH12B6Food.after.balance === 31;
          checks['位置未变'] = XH12B6Food.after.pos[0] === XH12B6Food.before.pos[0] &&
            XH12B6Food.after.pos[1] === XH12B6Food.before.pos[1] &&
            XH12B6Food.after.pos[2] === XH12B6Food.before.pos[2];
          checks['晋升留料未消耗'] = count(p, 'minecraft:iron_ingot') === 0 &&
            count(p, 'minecraft:copper_ingot') === 0 && count(p, 'create:andesite_alloy') === 0 &&
            count(p, 'ars_nouveau:source_gem') === 0 &&
            count(p, 'minecraft:torch') === 43 && count(p, 'minecraft:stone_pickaxe') === 9;
          checks['面包里程碑入账'] = XH12B6Food.after.xp >= 316;
          var rl = Java.loadClass('net.minecraft.resources.ResourceLocation');
          var adv = server.getAdvancements().get(rl.parse('liandong:journey/bread'));
          checks['原生面包进度完成'] = !!adv && p.getAdvancements().getOrStartProgress(adv).isDone();
          XH12B6Food.done = true;
          XH12B6Food.signal('completed');
        } else if (phase === 'finish') {
          if (XH12B6Food.hb) XH12B6Food.hb.active = false;
          notes['最终'] = snapshot(XH12B6Food.p);
          notes['心跳'] = XH12B6Food.hb ? {
            received: XH12B6Food.hb.received, replied: XH12B6Food.hb.replied,
            positionReplies: XH12B6Food.hb.positionReplies, error: XH12B6Food.hb.error
          } : null;
          notes['边界'] = '真实右键菜单与商店点击；只购买一次 8 面包，无命令给物、无直调交易。';
          notes['清理'] = cleanup();
          checks['B-6 完成'] = !!XH12B6Food.done && !XH12B6Food.firstFailure;
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12B6Food.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
