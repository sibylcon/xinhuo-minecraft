// PHASES: setup,wait:3,run,wait:2,finish
// 独立补修复核：经验、阶位记录和位置仅作隔离准备；交货走原生菜单。
var XH8BR = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      function balance(p) { return Number(LDShop.balance(LDShop.snapshot(p))); }
      function move(p, x, y, z) { p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](world, x, y, z, 0, 0); }
      function stage(p, s, verified) {
        var tag = new (Java.loadClass('net.minecraft.nbt.CompoundTag'))();
        tag.putInt('version', LDLevel.cfg.civilization.version); tag.putInt('stage', s); tag.putInt('verified_max', verified);
        p.persistentData.put('ld_civilization', tag);
      }
      function attempt(fn) { try { fn(); return false; } catch (err) { notes['拒绝原因'] = String(err); return true; } }
      function run(name, fn) { try { fn(); } catch (err) { checks[name] = false; notes[name + '异常'] = String(err); } }
      try {
        if (phase === 'setup') {
          XH8BR.original = JSON.parse(JSON.stringify(LDServices.cfg));
          XH8BR.player = LDTest.online(server, {stayInWorld: true}); XH8BR.player.initInventoryMenu();
          var spawn = world.getSharedSpawnPos();
          XH8BR.point = {type: 'fixed', dim: 'minecraft:overworld', x: spawn.getX() + 24, y: 221, z: spawn.getZ() + 24};
          for (var x = -1; x <= 6; x++) for (var z = -1; z <= 1; z++) {
            world.getBlock(XH8BR.point.x + x, 220, XH8BR.point.z + z).set('minecraft:stone');
            world.getBlock(XH8BR.point.x + x, 221, XH8BR.point.z + z).set('minecraft:air');
            world.getBlock(XH8BR.point.x + x, 222, XH8BR.point.z + z).set('minecraft:air');
          }
          LDServices.cfg.services.public_spawn.destination = XH8BR.point;
          checks['隔离在线玩家与落点准备'] = server.getPlayerList().getPlayers().contains(XH8BR.player);
        } else if (phase === 'run') {
          var p = XH8BR.player; p.getInventory().clearContent();
          p.persistentData.putLong('ld_growth_retained_xp', LDLevel.requiredXp(10));
          stage(p, 0, 0); LDSkillFeedback.check(p);
          run('未晋升固定订单真实交货', () => {
            var orders = LDShop.todayOrders(p), q = LDShop.quota(p);
            checks['Lv10无晋升记录有效阶0且两固定单可见'] = LDLevel.level(p) === 10 && LDLevel.stage(p) === 0 && orders.indexOf('grain') >= 0 && orders.indexOf('building') >= 0 && orders.length <= q.daily_orders;
            ['grain', 'building'].forEach(key => {
              var order = LDShop.cfg.orders[key], before = balance(p), beforeLedger = LDShop.getLedger().players[String(p.uuid)];
              var oldOrders = beforeLedger ? beforeLedger.orders : 0;
              p.give(Item.of(order.item, order.count * 2));
              LDGui.open(p, 'orders'); var index = LDShop.todayOrders(p).indexOf(key);
              p.containerMenu.clicked((1 + Math.floor(index / 7)) * 9 + 1 + index % 7, 0, Click.PICKUP, p); p.doCloseContainer();
              var after = balance(p), record = LDShop.getLedger().players[String(p.uuid)];
              checks['菜单交单' + key + '收入及额度各一次'] = after === before + order.pay && record.orders === oldOrders + 1 && record.used[key] === 1 && record.earned <= q.daily_copper;
              LDGui.open(p, 'orders'); index = LDShop.todayOrders(p).indexOf(key);
              p.containerMenu.clicked((1 + Math.floor(index / 7)) * 9 + 1 + index % 7, 0, Click.PICKUP, p); p.doCloseContainer();
              checks['菜单重复' + key + '不增币不增额度'] = balance(p) === after && LDShop.getLedger().players[String(p.uuid)].orders === oldOrders + 1 && LDShop.getLedger().players[String(p.uuid)].used[key] === 1;
            });
          });
          run('晋升降阶轮值边界', () => {
            var dates = ['2026-01-01','2026-01-02','2026-01-03','2026-01-04','2026-01-05','2026-01-06','2026-01-07','2026-01-08','2026-01-09','2026-01-10','2026-01-11','2026-01-12','2026-01-13','2026-01-14'];
            stage(p, 1, 1); var effective = LDLevel.stage(p), promoted = dates.map(d => LDShop.todayOrders(p, d));
            stage(p, 0, 1); var lowered = dates.map(d => LDShop.todayOrders(p, d));
            checks['有效开拓阶退出固定兜底并继续轮值'] = effective === 1 && promoted.some(a => a.indexOf('grain') < 0 || a.indexOf('building') < 0) && promoted.every(a => a.length <= LDShop.quota(p).daily_orders);
            checks['有效降回安身阶固定两单恢复'] = LDLevel.stage(p) === 0 && lowered.every(a => a.indexOf('grain') >= 0 && a.indexOf('building') >= 0 && a.length <= LDShop.quota(p).daily_orders);
            stage(p, 1, 0);
            checks['无有效晋升上限时仍按安身固定'] = LDLevel.stage(p) === 0 && LDShop.todayOrders(p).indexOf('grain') >= 0 && LDShop.todayOrders(p).indexOf('building') >= 0;
            notes['轮值样本'] = {promoted: promoted, lowered: lowered};
          });
          run('小偏移续行与重登', () => {
            p.getInventory().clearContent(); var inv = LDShop.snapshot(p); LDShop.money(inv, 100); LDShop.apply(p, inv);
            var point = XH8BR.point; move(p, point.x + 5.5, point.y, point.z + 0.5);
            var quote = LDServices.quote(p, 'public_spawn'); LDShop.transact(server, p, 'service', quote.id);
            var paid = balance(p); move(p, quote.destination.x + 0.3, quote.destination.y, quote.destination.z + 0.4);
            checks['小偏移paid退款被拒且无增币'] = attempt(() => LDServices.refund(p, quote.id)) && balance(p) === paid && LDServices.receipt(p).state === 'paid';
            LDServices.confirm(p, quote.id);
            checks['小偏移paid续行落盘完成无增扣'] = balance(p) === paid && LDServices.receipt(p).state === 'delivered' && Math.abs(p.getX() - quote.destination.x - 0.3) < 0.01;
            p = LDTest.relogin(server, p); XH8BR.player = p;
            checks['真实重登保持小偏移完成凭证和余额'] = balance(p) === paid && LDServices.receipt(p).state === 'delivered' && Math.abs(p.getX() - quote.destination.x - 0.3) < 0.01;
            LDServices.confirm(p, quote.id); LDServices.confirm(p, quote.id);
            checks['重登后重复确认不增扣'] = balance(p) === paid && LDServices.receipt(p).state === 'delivered' && !LDShop.getLedger().pending[String(p.uuid)];
            notes['旅行余额与凭证'] = {paid: paid, after: balance(p), receipt: LDServices.receipt(p)};
            move(p, point.x + 5.5, point.y, point.z + 0.5);
            var edge = LDServices.quote(p, 'public_spawn'), beforeEdge = balance(p);
            LDShop.transact(server, p, 'service', edge.id);
            move(p, edge.destination.x + 1, edge.destination.y, edge.destination.z);
            LDServices.refund(p, edge.id); var refunded = balance(p);
            LDServices.refund(p, edge.id);
            checks['恰好一格未到达可退款且重复不增币'] = refunded === beforeEdge && balance(p) === refunded && LDServices.receipt(p).state === 'refunded';
          });
        } else if (phase === 'finish') {
          Object.assign(LDServices.cfg, XH8BR.original); notes['清理'] = LDTest.cleanup(server);
          checks['场景清理'] = true;
        }
      } catch (err) { error = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    })
)));
