// PHASES: setup,wait:3,run,wait:2,finish
// 原料/金币/阶位和隔离落点为准备；交货与首个行程均走真实菜单点击。
var XH8 = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {};
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      function run(name, fn) {
        try { fn(); }
        catch (err) { checks[name] = false; notes[name] = String(err); }
      }
      function balance(p) { return Number(LDShop.balance(LDShop.snapshot(p))); }
      function move(p, x, y, z) {
        p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](world, x, y, z, 0, 0);
      }
      function away(p) { move(p, XH8.point.x + 5.5, XH8.point.y, XH8.point.z + 0.5); }
      function at(p) {
        return String(p.serverLevel().dimension) === 'minecraft:overworld' &&
          Math.abs(p.getX() - XH8.point.x - 0.5) < 0.01 && Math.abs(p.getZ() - XH8.point.z - 0.5) < 0.01;
      }
      function fund(p, amount) {
        var inventory = LDShop.snapshot(p); LDShop.money(inventory, amount); LDShop.apply(p, inventory);
      }
      function click(p, x, y) { p.containerMenu.clicked(y * 9 + x, 0, Click.PICKUP, p); }
      function count(p, item) {
        return LDShop.snapshot(p).reduce((sum, stack) => sum + (String(stack.id) === item ? stack.getCount() : 0), 0);
      }
      function blocked(fn) {
        try { fn(); return false; } catch (err) { notes['最近拒绝'] = String(err); return true; }
      }
      try {
        if (phase === 'setup') {
          XH8.config = JSON.parse(JSON.stringify(LDServices.cfg));
          XH8.player = LDTest.online(server, {stayInWorld: true});
          XH8.player.initInventoryMenu();
          var spawn = world.getSharedSpawnPos();
          XH8.point = {type: 'fixed', dim: 'minecraft:overworld', x: spawn.getX() + 24, y: 221, z: spawn.getZ() + 24};
          for (var x = -1; x <= 6; x++) for (var z = -1; z <= 1; z++) {
            world.getBlock(XH8.point.x + x, 220, XH8.point.z + z).set('minecraft:stone');
            world.getBlock(XH8.point.x + x, 221, XH8.point.z + z).set('minecraft:air');
            world.getBlock(XH8.point.x + x, 222, XH8.point.z + z).set('minecraft:air');
          }
          LDServices.cfg.services.public_spawn.destination = XH8.point;
          checks['原生在线玩家加入并准备隔离落点'] = server.getPlayerList().getPlayers().contains(XH8.player);
        } else if (phase === 'run') {
          var p = XH8.player;
          p.getInventory().clearContent(); LDLevel.refresh(p); LDSkillFeedback.check(p); away(p);
          run('新手两条自给订单', () => {
            var daily = LDShop.todayOrders(p);
            checks['新手每日稳定包含生活和建设入口'] = daily.indexOf('grain') >= 0 && daily.indexOf('building') >= 0;
            ['grain', 'building'].forEach(key => {
              var order = LDShop.cfg.orders[key], before = balance(p);
              p.give(Item.of(order.item, order.count));
              LDGui.open(p, 'orders');
              var index = LDShop.todayOrders(p).indexOf(key);
              click(p, 1 + index % 7, 1 + Math.floor(index / 7));
              p.doCloseContainer();
              checks['原生菜单交付' + key + '按报价收款并消耗货物'] = balance(p) === before + order.pay && count(p, order.item) === 0;
              var settled = balance(p);
              checks['重复提交' + key + '不复制钱物'] = blocked(() => LDShop.transact(server, p, 'sell', key)) && balance(p) === settled;
            });
          });
          run('原生行程菜单', () => {
            var before = balance(p), ledger = JSON.stringify(LDShop.getLedger());
            LDGui.open(p, 'services'); click(p, 2, 1);
            checks['打开报价页不扣钱不修改账本'] = balance(p) === before && JSON.stringify(LDShop.getLedger()) === ledger;
            click(p, 2, 3);
            var receipt = LDServices.receipt(p);
            checks['真实确认点击扣20铜并到隔离目的地'] = at(p) && before - balance(p) === 20 && receipt.state === 'delivered';
            var settled = balance(p);
            LDServices.confirm(p, receipt.id);
            checks['同令牌重复确认不重扣'] = balance(p) === settled && at(p);
            XH8.completed = receipt.id;
          });
          run('余额不足和免费退路', () => {
            away(p); p.getInventory().clearContent();
            var request = LDServices.quote(p, 'public_spawn');
            checks['余额不足拒绝付款且不传送'] = blocked(() => LDServices.confirm(p, request.id)) && balance(p) === 0 && !at(p);
            var oldX = p.getX(); LDHub.toHub(p); var inHub = String(p.serverLevel().dimension) === 'liandong:hub';
            LDHub.fromHub(p);
            checks['零余额主城与野外免费往返'] = inHub && String(p.serverLevel().dimension) === 'minecraft:overworld' && Math.abs(p.getX() - oldX) < 1 && balance(p) === 0;
          });
          run('重连后继续已付款行程', () => {
            away(p); fund(p, 200);
            var request = LDServices.quote(p, 'public_spawn');
            LDShop.transact(server, p, 'service', request.id);
            var paidBalance = balance(p);
            p = LDTest.relogin(server, p); XH8.player = p;
            checks['真实重登保留已付款凭证及已扣余额'] = LDServices.receipt(p).state === 'paid' && balance(p) === paidBalance;
            LDServices.confirm(p, request.id);
            checks['重登续行不重扣且真实到达'] = at(p) && balance(p) === paidBalance && LDServices.receipt(p).state === 'delivered';
            away(p);
            checks['更早已消费令牌不能再次付款或传送'] = blocked(() => LDServices.confirm(p, XH8.completed)) && !at(p) && balance(p) === paidBalance;
          });
          run('无效目的地与原价退款', () => {
            away(p); var request = LDServices.quote(p, 'public_spawn'), before = balance(p);
            world.getBlock(XH8.point.x, XH8.point.y, XH8.point.z).set('minecraft:stone');
            checks['落点不安全付款前拒绝且余额不变'] = blocked(() => LDServices.confirm(p, request.id)) && balance(p) === before;
            world.getBlock(XH8.point.x, XH8.point.y, XH8.point.z).set('minecraft:air');
            request = LDServices.quote(p, 'public_spawn');
            LDShop.transact(server, p, 'service', request.id);
            LDServices.cfg.services.public_spawn.enabled = false;
            checks['已付未派发行程失效后不能传送'] = blocked(() => LDServices.confirm(p, request.id)) && !at(p);
            LDServices.refund(p, request.id);
            LDServices.refund(p, request.id);
            checks['失效行程原价退款且重复退款不增币'] = balance(p) === before && LDServices.receipt(p).state === 'refunded';
            LDServices.cfg.services.public_spawn.enabled = true;
          });
          run('折扣及建设中路线', () => {
            checks['低中高等级折扣含六折封顶'] = LDServices.cost(1000, 1) === 999 && LDServices.cost(1000, 100) === 850 && LDServices.cost(1000, 300) === 600;
            checks['猎场正式入口建设中不收钱'] = !LDServices.preview(p, 'hunting_1').available && !LDServices.preview(p, 'hunting_2').available && blocked(() => LDServices.quote(p, 'hunting_1'));
            LDServices.cfg.quote_seconds = 1; away(p); LDSkillFeedback.check(p);
            XH8.expiring = LDServices.quote(p, 'public_spawn'); XH8.expiringBalance = balance(p);
          });
          notes['本轮边界'] = '原料/资金/隔离落点为准备，交付与首趟服务为原生菜单点击；其余为事务与故障边界，不是自然路线实录。';
        } else if (phase === 'finish') {
          var p = XH8.player;
          checks['过期报价拒绝且不扣费不传送'] = blocked(() => LDServices.confirm(p, XH8.expiring.id)) && balance(p) === XH8.expiringBalance && !at(p);
          checks['没有遗留待恢复账房事务'] = !LDShop.getLedger().pending[String(p.uuid)];
        }
      } catch (err) { checks['场景异常'] = false; notes['异常'] = String(err); }
      finally {
        if (phase === 'finish' || checks['场景异常'] === false) {
          if (XH8.config) Object.assign(LDServices.cfg, XH8.config);
          notes['清理'] = LDTest.cleanup(server);
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: ''}); return 1;
    })
)));
