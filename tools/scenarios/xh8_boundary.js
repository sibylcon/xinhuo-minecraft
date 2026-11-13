// PHASES: run
// 仅复核本批变化。给予钱物、预设等级/阶位及移动为准备，交货走原生菜单。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, p = null;
      var original = JSON.parse(JSON.stringify(LDServices.cfg));
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var spawn = world.getSharedSpawnPos(), x = spawn.getX() + 4, y = 220, z = spawn.getZ() + 4;
      function run(label, fn) {
        try { fn(); }
        catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      }
      function level(value) {
        p.persistentData.putLong('ld_growth_retained_xp', LDLevel.requiredXp(value));
      }
      function stage(value) {
        var data = new NBT();
        data.putInt('version', LDLevel.cfg.civilization.version);
        data.putInt('stage', value); data.putInt('verified_max', 1);
        p.persistentData.put('ld_civilization', data);
      }
      function balance() { return Number(LDShop.balance(LDShop.snapshot(p))); }
      function inventory(id) {
        return LDShop.snapshot(p).reduce((total, stack) => total + (String(stack.id) === id ? Number(stack.getCount()) : 0), 0);
      }
      function move(dx, dy, dz) {
        p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](
          world, x + 0.5 + dx, y + dy, z + 0.5 + dz, 0, 0);
      }
      function exact() {
        return Math.abs(p.getX() - x - 0.5) < 0.01 && Math.abs(p.getY() - y) < 0.01 && Math.abs(p.getZ() - z - 0.5) < 0.01;
      }
      try {
        p = LDTest.online(server, {stayInWorld: true});
        p.initInventoryMenu(); p.persistentData.putBoolean('ld_hub_seen', true);
        LDLevel.refresh(p); LDSkillFeedback.check(p); p.getInventory().clearContent();
        stage(0);
        run('晋升前稳定收入边界', () => {
          var samples = [1, 9, 10, 25, 235].map(value => {
            level(value);
            var orders = LDShop.todayOrders(p);
            return {level: LDLevel.level(p), stage: LDLevel.stage(p), orders: orders,
              valid: orders.indexOf('grain') >= 0 && orders.indexOf('building') >= 0 &&
                orders.length === LDShop.quota(p).daily_orders && orders.every((key, index) => orders.indexOf(key) === index)};
          });
          checks['等级1到235未晋升均保留双兜底且不超额度不重单'] = samples.every(row => row.valid);
          notes['未晋升轮值'] = samples;
        });
        level(10);
        run('Lv10真实交单', () => {
          ['grain', 'building'].forEach(key => {
            var order = LDShop.cfg.orders[key], before = balance();
            p.give(Item.of(order.item, order.count * 2));
            LDGui.open(p, 'orders');
            var index = LDShop.todayOrders(p).indexOf(key);
            var slot = (1 + Math.floor(index / 7)) * 9 + 1 + index % 7;
            p.containerMenu.clicked(slot, 0, Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP, p);
            p.doCloseContainer();
            checks['Lv10安身真实交付' + key] = LDLevel.stage(p) === 0 && balance() === before + order.pay &&
              inventory(order.item) === order.count && LDShop.getLedger().players[String(p.uuid)].used[key] === 1;
            var once = balance(), rejected = false;
            try { LDShop.transact(server, p, 'sell', key); } catch (err) { rejected = true; }
            checks['Lv10重复' + key + '保留钱物'] = rejected && balance() === once && inventory(order.item) === order.count;
          });
        });
        run('晋升与失权后的兜底边界', () => {
          stage(1);
          var rotated = [];
          for (var day = 13; day <= 19; day++) rotated.push(LDShop.todayOrders(p, '2026-11-' + day));
          checks['开拓退出固定双单转回原轮值'] = LDLevel.stage(p) === 1 &&
            rotated.some(rows => rows.indexOf('grain') < 0 || rows.indexOf('building') < 0);
          stage(0);
          var restored = LDShop.todayOrders(p);
          checks['有效阶位恢复安身时恢复兜底且旧领取记录保留'] = restored.indexOf('grain') >= 0 && restored.indexOf('building') >= 0 &&
            LDShop.getLedger().players[String(p.uuid)].used.grain === 1 && LDShop.getLedger().players[String(p.uuid)].used.building === 1;
          notes['边界准备'] = '阶位由隔离夹具预设，只验轮值读取口，不代表真实晋升已实现。';
        });
        level(1);
        for (var dx = -1; dx <= 7; dx++) for (var dz = -1; dz <= 1; dz++) {
          world.getBlock(x + dx, y - 1, z + dz).set('minecraft:stone');
          world.getBlock(x + dx, y, z + dz).set('minecraft:air');
          world.getBlock(x + dx, y + 1, z + dz).set('minecraft:air');
        }
        LDServices.cfg.services.boundary = {name: '边界隔离落点', icon: 'minecraft:compass', base: 20, stage: 0,
          enabled: true, destination: {type: 'fixed', dim: 'minecraft:overworld', x: x, y: y, z: z}};
        var money = LDShop.snapshot(p); LDShop.money(money, 200 - balance()); LDShop.apply(p, money);
        [[0.2, 0, 0], [0.6, 0.6, 0], [0.999, 0, 0], [1, 0, 0]].forEach((offset, index) => {
          run('旅行容差样本' + index, () => {
            move(5, 0, 0);
            var request = LDServices.quote(p, 'boundary'), before = balance();
            LDShop.transact(server, p, 'service', request.id);
            var paid = balance();
            move(offset[0], offset[1], offset[2]);
            var message = LDServices.confirm(p, request.id);
            var expectedX = index === 3 ? x + 0.5 : x + 0.5 + offset[0];
            checks['偏移样本' + index + '首次确认成功且只扣一次'] = String(message).indexOf('已到达') === 0 &&
              LDServices.receipt(p).state === 'delivered' && before - paid === 20 && balance() === paid &&
              Math.abs(p.getX() - expectedX) < 0.0001;
            if (index === 3) checks['距离恰好一格须实际传送到中心'] = exact();
            p = LDTest.relogin(server, p);
            LDServices.confirm(p, request.id);
            checks['偏移样本' + index + '真实重登后无重复扣费'] = balance() === paid &&
              LDServices.receipt(p).state === 'delivered' && Math.abs(p.getX() - expectedX) < 0.0001;
          });
        });
        notes['验证范围'] = '本批容差及订单边界，对级原生菜单/存读；自然收入、真实晋升、正式猎场、多人/断电未测。';
        notes['最终余额'] = balance();
      } catch (err) { checks['场景准备与清理前执行'] = false; notes['异常'] = String(err); }
      finally {
        Object.assign(LDServices.cfg, original);
        if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p);
        notes['清理'] = LDTest.cleanup(server);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes});
      return 1;
    })
)));
