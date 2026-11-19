// PHASES: setup,wait:1,client,wait:1,resume,wait:1,start,wait:2,finish
// XH12 阶段 B-3a：本人基地箱整理、晋升保留料入库、取回床/种子/日志，并在工作台手工制作石镐/斧/铲/剑/火把。
var XH12Prep = {sequence: 0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var ClipContext = Java.loadClass('net.minecraft.world.level.ClipContext');
      var ClipBlock = Java.loadClass('net.minecraft.world.level.ClipContext$Block');
      var ClipFluid = Java.loadClass('net.minecraft.world.level.ClipContext$Fluid');
      var HitResult = Java.loadClass('net.minecraft.world.phys.HitResult$Type');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Move = Java.loadClass('net.minecraft.network.protocol.game.ServerboundMovePlayerPacket$Pos');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');

      function count(p, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty() && String(v.id) === id) n += Number(v.getCount());
        }
        return n;
      }
      function findItem(p, id) {
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty() && String(v.id) === id) return i;
        }
        return -1;
      }
      function invList(p) {
        var out = [];
        for (var i = 0; i < 36; i++) {
          var v = p.getInventory().getItem(i);
          if (!v.isEmpty()) out.push([i, String(v.id), Number(v.getCount())]);
        }
        return out;
      }
      function snapshot(p) {
        return {uuid: String(p.uuid), pos: [Number(p.getX()), Number(p.getY()), Number(p.getZ())],
          health: Number(p.getHealth()), food: Number(p.getFoodData().getFoodLevel()),
          level: Number(LDLevel.level(p)), xp: Number(LDLevel.xp(p)), balance: Number(LDShop.balance(LDShop.snapshot(p))),
          stage: Number(LDLevel.stage(p)), inventory: invList(p)};
      }
      function cleanup() {
        var p = XH12Prep.p, errors = [];
        try { if (p) p.doCloseContainer(); } catch (_) {}
        try { if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p); } catch (err) { errors.push(String(err)); }
        try { errors = errors.concat(LDTest.cleanup(server)); } catch (err) { errors.push(String(err)); }
        return errors;
      }
      XH12Prep.signal = function (state) {
        JsonIO.write('kubejs/exported/scenario-status.json', {
          version: 1, run_id: LDScenarioRun.id, sequence: ++XH12Prep.sequence, state: state,
          failure: XH12Prep.firstFailure || null
        });
      };
      if (!XH12Prep.firstFailure) XH12Prep.signal(XH12Prep.done ? 'completed' : 'running');
      XH12Prep.fail = function (err) {
        if (XH12Prep.firstFailure) return;
        XH12Prep.firstFailure = {message: String(err), tick: Number(server.tickCount), time: Date.now()};
        XH12Prep.error = String(err);
        var f = {version: 1, run_id: LDScenarioRun.id, failure: XH12Prep.firstFailure, status: XH12Prep.status, notes: notes};
        try { if (XH12Prep.p) f.player = snapshot(XH12Prep.p); } catch (_) {}
        f.cleanup = cleanup();
        JsonIO.write('kubejs/exported/scenario-failure.json', f);
        XH12Prep.signal('failed');
      };
      try {
        if (phase === 'setup') {
          XH12Prep.status = '初始化';
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          XH12Prep.conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.fromString('57f26225-4ce0-4331-9dfa-1208fc496ad3'), 'XH12Natural');
          var fresh = LDTest.player(server, 'XH12Natural', profile);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          XH12Prep.p = fresh;
          server.getPlayerList().placeNewPlayer(XH12Prep.conn, fresh, Cookie.createInitial(fresh.getGameProfile(), false));
          checks['续档加载'] = String(fresh.uuid) === '57f26225-4ce0-4331-9dfa-1208fc496ad3';
          notes['初始'] = snapshot(fresh);
        } else if (phase === 'client') {
          var Out = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var In = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var Bundle = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          var PositionOut = Java.loadClass('net.minecraft.network.protocol.game.ClientboundPlayerPositionPacket');
          var PositionIn = Java.loadClass('net.minecraft.network.protocol.game.ServerboundAcceptTeleportationPacket');
          XH12Prep.hb = {active: true, seen: {}, positions: {}};
          XH12Prep.scan = function () {
            var h = XH12Prep.hb; if (!h.active) return;
            try {
              var latest = null;
              var inspect = function (packet) {
                if (packet instanceof PositionOut) latest = Number(packet.getId());
                else if (packet instanceof Out) { var id = String(packet.getId()); if (!h.seen[id]) { h.seen[id] = true; XH12Prep.p.connection.handleKeepAlive(new In(packet.getId())); } }
                else if (packet instanceof Bundle) { var ps = packet.subPackets().iterator(); while (ps.hasNext()) inspect(ps.next()); }
              };
              var it = XH12Prep.conn.channel().outboundMessages().iterator(); while (it.hasNext()) inspect(it.next());
              if (latest !== null && !h.positions[String(latest)]) {
                h.positions[String(latest)] = true;
                XH12Prep.p.connection.handleAcceptTeleportPacket(new PositionIn(latest));
              }
              XH12Prep.signal(XH12Prep.done ? 'completed' : 'running');
            } catch (err) { h.active = false; XH12Prep.fail('心跳异常: ' + err); }
          };
          XH12Prep.pulse = function () { if (XH12Prep.hb.active) { XH12Prep.scan(); if (XH12Prep.hb.active) server.scheduleInTicks(20, XH12Prep.pulse); } };
          server.scheduleInTicks(20, XH12Prep.pulse);
          checks['心跳启动'] = true;
        } else if (phase === 'resume') {
          var p = XH12Prep.p;
          XH12Prep.scan();
          p.connection.handleMovePlayer(new Move(p.getX(), p.getY(), p.getZ(), true));
          checks['玩家在线'] = !!p.onGround() && !p.isCreative();
        } else if (phase === 'start') {
          var p = XH12Prep.p, w = p.serverLevel();
          var chestPos = new Pos(-878, 83, 190);
          var tablePos = new Pos(-878, 83, 191);
          if (String(w.getBlock(chestPos.getX(), chestPos.getY(), chestPos.getZ()).id) !== 'minecraft:chest') throw Error('基地箱不存在');
          if (String(w.getBlock(tablePos.getX(), tablePos.getY(), tablePos.getZ()).id) !== 'minecraft:crafting_table') throw Error('工作台不存在');
          XH12Prep.status = '整理基地箱';
          var chestHit = w.clip(new ClipContext(p.getEyePosition(), new Vec3(-877.5, 83.5, 190.5), ClipBlock.OUTLINE, ClipFluid.NONE, p));
          if (chestHit.getType() !== HitResult.BLOCK || !chestHit.getBlockPos().equals(chestPos)) throw Error('基地箱视线受阻 ' + String(chestHit.getBlockPos()));
          p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, chestHit);
          if (Number(Menus.slotCount(p)) !== 63) throw Error('未打开基地箱');
          var before = [];
          for (var s = 0; s < 27; s++) { var st = Menus.slotItem(p, s); if (!st.isEmpty()) before.push([s, String(st.id), Number(st.getCount())]); }
          notes['箱子整理前'] = before;
          // 取出床、笔记本、种子、2 原木、燧石
          [4, 5, 13, 15, 18].forEach(idx => Menus.click(p, idx, 0, Click.QUICK_MOVE));
          // 存入晋升保留料与暂不用的杂项
          var chestSlot = i => i < 9 ? 54 + i : 18 + i;
          var stash = ['minecraft:iron_ingot', 'minecraft:copper_ingot', 'create:andesite_alloy', 'apotheosis:gem_dust',
            'minecraft:smooth_basalt', 'minecraft:tuff', 'minecraft:gravel', 'minecraft:dirt',
            'create:large_cogwheel', 'create:shaft', 'create:cogwheel', 'minecraft:iron_nugget'];
          stash.forEach(id => {
            while (true) {
              var idx = findItem(p, id);
              if (idx < 0) break;
              Menus.click(p, chestSlot(idx), 0, Click.QUICK_MOVE);
            }
          });
          // 圆石只留 64，其余入箱
          var cobbleSlots = [];
          for (var ci = 0; ci < 36; ci++) if (String(p.getInventory().getItem(ci).id) === 'minecraft:cobblestone') cobbleSlots.push(ci);
          cobbleSlots.slice(1).forEach(idx => Menus.click(p, chestSlot(idx), 0, Click.QUICK_MOVE));
          p.doCloseContainer();
          notes['整理后背包'] = invList(p);
          checks['保留料已入箱'] = count(p, 'minecraft:iron_ingot') === 0 && count(p, 'minecraft:copper_ingot') === 0 && count(p, 'create:andesite_alloy') === 0;
          checks['床与种子已取出'] = count(p, 'minecraft:white_bed') === 1 && count(p, 'farmersdelight:cabbage_seeds') === 1 && count(p, 'minecraft:birch_log') === 2;

          XH12Prep.status = '工作台制作石具';
          p.getInventory().selected = 6;
          var tray = w.clip(new ClipContext(p.getEyePosition(), new Vec3(-877.5, 83.5, 191.5), ClipBlock.OUTLINE, ClipFluid.NONE, p));
          if (tray.getType() !== HitResult.BLOCK || !tray.getBlockPos().equals(tablePos)) throw Error('工作台视线受阻 ' + String(tray.getBlockPos()));
          p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, tray);
          if (Number(Menus.slotCount(p)) !== 46) throw Error('未打开工作台');
          var cslot = i => i < 9 ? 37 + i : i + 1;
          var putOne = function (id, gridSlot) {
            var idx = findItem(p, id);
            if (idx < 0) throw Error('合成缺少 ' + id);
            Menus.click(p, cslot(idx), 0, Click.PICKUP);
            Menus.click(p, gridSlot, 1, Click.PICKUP);
            if (!Menus.carried(p).isEmpty()) Menus.click(p, cslot(idx), 0, Click.PICKUP);
          };
          var takeResult = function (expected) {
            var out = Menus.slotItem(p, 0);
            if (String(out.id) !== expected) throw Error('产物不符 expected=' + expected + ' got=' + String(out.id));
            Menus.click(p, 0, 0, Click.QUICK_MOVE);
          };
          var crafts = [];
          // 2 原木 -> 8 木板
          for (var li = 0; li < 2; li++) { putOne('minecraft:birch_log', 1); takeResult('minecraft:birch_planks'); crafts.push('planks'); }
          // 8 木板 -> 16 木棍（分 4 次）
          for (var si = 0; si < 4; si++) { putOne('minecraft:birch_planks', 2); putOne('minecraft:birch_planks', 5); takeResult('minecraft:stick'); crafts.push('sticks'); }
          // 6 把石镐
          for (var pi = 0; pi < 6; pi++) {
            putOne('minecraft:cobblestone', 1); putOne('minecraft:cobblestone', 2); putOne('minecraft:cobblestone', 3);
            putOne('minecraft:stick', 5); putOne('minecraft:stick', 8);
            takeResult('minecraft:stone_pickaxe'); crafts.push('pick');
          }
          // 石斧
          putOne('minecraft:cobblestone', 1); putOne('minecraft:cobblestone', 2); putOne('minecraft:cobblestone', 4);
          putOne('minecraft:stick', 5); putOne('minecraft:stick', 8);
          takeResult('minecraft:stone_axe'); crafts.push('axe');
          // 石铲
          putOne('minecraft:cobblestone', 2); putOne('minecraft:stick', 5); putOne('minecraft:stick', 8);
          takeResult('minecraft:stone_shovel'); crafts.push('shovel');
          // 石剑
          putOne('minecraft:cobblestone', 2); putOne('minecraft:cobblestone', 5); putOne('minecraft:stick', 8);
          takeResult('minecraft:stone_sword'); crafts.push('sword');
          // 12 火把
          for (var ti = 0; ti < 3; ti++) { putOne('minecraft:coal', 2); putOne('minecraft:stick', 5); takeResult('minecraft:torch'); crafts.push('torch'); }
          p.doCloseContainer();
          notes['制作'] = crafts;
          notes['成品'] = {stone_pickaxe: count(p, 'minecraft:stone_pickaxe'), stone_axe: count(p, 'minecraft:stone_axe'),
            stone_shovel: count(p, 'minecraft:stone_shovel'), stone_sword: count(p, 'minecraft:stone_sword'),
            torch: count(p, 'minecraft:torch'), stick: count(p, 'minecraft:stick'), cobble: count(p, 'minecraft:cobblestone')};
          checks['石具与火把完成'] = count(p, 'minecraft:stone_pickaxe') >= 7 && count(p, 'minecraft:stone_axe') >= 1 &&
            count(p, 'minecraft:stone_shovel') >= 1 && count(p, 'minecraft:torch') >= 40;
          XH12Prep.done = true;
          XH12Prep.signal('completed');
        } else if (phase === 'finish') {
          XH12Prep.hb.active = false;
          var p = XH12Prep.p;
          notes['最终'] = snapshot(p);
          checks['整理完成'] = !!XH12Prep.done && !XH12Prep.error;
          notes['清理'] = cleanup();
          checks['清理完成'] = notes['清理'].length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        XH12Prep.fail(err);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
