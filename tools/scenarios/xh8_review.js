// PHASES: run
// XH8 独立复核：原生隔离存档故障注入，不代表断电或真人联网。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {};
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
      var Size = Java.loadClass('net.minecraft.nbt.NbtAccounter');
      var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
      var ledger = LDShop.getLedger(), cfg = LDServices.cfg, prior = cfg.services.review, tracked = [];
      var spawn = world.getSharedSpawnPos(), x = spawn.x + 4, y = 220, z = spawn.z + 4;
      function path(p) { return String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat'; }
      function save(p) { IO.writeCompressed(p.saveWithoutId(new NBT()), path(p)); }
      function balance(p) { return Number(LDShop.balance(LDShop.snapshot(p))); }
      function fresh(name, profile) {
        var p = LDTest.player(server, name, profile);
        tracked.push(p);
        p.initInventoryMenu();
        p.setPos(x + 0.5, y, z + 5.5);
        return p;
      }
      function rejoin(p) {
        var q = fresh('LDXH8Rejoin', p.getGameProfile());
        q.load(IO.readCompressed(path(p), Size.unlimitedHeap()));
        LDShop.recover(q);
        return q;
      }
      function setup(name) {
        var p = fresh(name);
        p.getInventory().setItem(1, Item.of('lightmanscurrency:coin_iron', 10));
        save(p);
        return p;
      }
      function run(name, fn) {
        try { fn(); }
        catch (err) {
          checks[name] = false;
          notes[name + '异常'] = String(err);
          var p = tracked[tracked.length - 1];
          if (p) {
            try {
              var disk = IO.readCompressed(path(p), Size.unlimitedHeap());
              notes[name + '存档诊断'] = {root: String(disk.getAllKeys()), neo: String(disk.getCompound('NeoForgeData')),
                kube: String(disk.getCompound('KubeJSPersistentData')), memoryNeo: String(p.getPersistentData()),
                memoryKube: String(p.persistentData)};
            } catch (readError) { notes[name + '诊断异常'] = String(readError); }
          }
        }
      }
      try {
        world.getBlock(x, y - 1, z).set('minecraft:stone');
        world.getBlock(x, y, z).set('minecraft:air');
        world.getBlock(x, y + 1, z).set('minecraft:air');
        cfg.services.review = {name: '隔离复核', icon: 'minecraft:compass', base: 75, stage: 0,
          enabled: true, destination: {type: 'fixed', dim: 'minecraft:overworld', x: x, y: y, z: z}};
        run('默认公共驿站', () => {
          var p = fresh('LDX8Default');
          var request = LDServices.quote(p, 'public_spawn');
          checks['默认spawn路线能解析安全落点并报价'] = request.key === 'public_spawn' && request.cost === 20 &&
            request.destination.dim === 'minecraft:overworld' && Number.isFinite(request.destination.y);
          notes['默认驿站'] = request;
        });
        run('折扣边界', () => {
          checks['低中高等级折扣向上取整和六折下限'] = LDServices.cost(75, 1) === 75 &&
            LDServices.cost(75, 100) === 64 && LDServices.cost(75, 300) === 45;
          var rejected = 0;
          [-1, NaN, Infinity].forEach(n => { try { LDServices.cost(n, 1); } catch (err) { rejected++; } });
          checks['非法基础价格拒绝'] = rejected === 3;
          var levels = [1, 100, 300], costs = [75, 64, 45];
          var actual = levels.map((level, index) => {
            var player = fresh('LDXH8Lv' + level);
            var n = level - 1, curve = LDLevel.cfg.xp_curve;
            player.persistentData.putLong('ld_growth_retained_xp', n * curve.first + curve.step * n * (n - 1) / 2);
            return {level: LDLevel.level(player), cost: LDServices.preview(player, 'review').cost, expected: costs[index]};
          });
          checks['报价实际读取低中高综合等级'] = actual.every((row, i) => row.level === levels[i] && row.cost === row.expected);
          notes['等级报价'] = actual;
        });
        run('未保存事务恢复', () => {
          var p = setup('LDXH8Before'), quote = LDServices.quote(p, 'review');
          var failure = false;
          try { LDShop.transact(server, p, 'service', quote.id, null, () => { throw Error('保存前故障'); }); }
          catch (err) { failure = String(err).indexOf('保存前故障') >= 0; }
          var pending = !!ledger.pending[String(p.uuid)], q = rejoin(p);
          checks['付款保存前异常重载后不扣钱无行程'] = failure && pending && balance(q) === 100 &&
            !LDServices.receipt(q) && !ledger.pending[String(q.uuid)];
        });
        run('保存后异常恢复', () => {
          var p = setup('LDXH8After'), quote = LDServices.quote(p, 'review');
          var failure = false;
          try { LDShop.transact(server, p, 'service', quote.id, null, player => { save(player); throw Error('保存后故障'); }); }
          catch (err) { failure = String(err).indexOf('保存后故障') >= 0; }
          var pending = !!ledger.pending[String(p.uuid)], q = rejoin(p), receipt = LDServices.receipt(q);
          checks['付款保存后异常重载保留一次扣费与paid'] = failure && pending && balance(q) === 25 &&
            receipt && receipt.id === quote.id && receipt.state === 'paid' && !ledger.pending[String(q.uuid)];
          var otherQuoteDenied = false;
          try { LDServices.quote(q, 'review'); } catch (err) { otherQuoteDenied = true; }
          checks['已付行程阻止新报价覆盖'] = otherQuoteDenied && balance(q) === 25;
          LDServices.refund(q, quote.id, save);
          var first = balance(q);
          LDServices.refund(q, quote.id, save);
          checks['退款同令牌重复不复制钱'] = first === 100 && balance(q) === 100 && LDServices.receipt(q).state === 'refunded';
        });
        run('普通订单旧调用', () => {
          var p = fresh('LDXH8Order');
          var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
          var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
          LDSkills.CATS.forEach(id => API.getCategory(RL.parse('liandong:' + id)).get().unlock(p));
          var key = LDShop.todayOrders(p)[0], order = LDShop.cfg.orders[key];
          p.getInventory().setItem(1, Item.of(order.item, order.count * 2));
          p.persistentData.putString('xh8_review_property', 'property');
          p.getPersistentData().putString('xh8_review_getter', 'getter');
          save(p);
          var message = LDShop.transact(server, p, 'sell', key, null, save);
          var saved = IO.readCompressed(path(p), Size.unlimitedHeap());
          checks['两个JS入口读写同一KubeJS容器并原生存盘'] =
            String(saved.getCompound('KubeJSPersistentData').getString('xh8_review_property')) === 'property' &&
            String(saved.getCompound('KubeJSPersistentData').getString('xh8_review_getter')) === 'getter' &&
            String(p.getPersistentData().getString('xh8_review_property')) === 'property' &&
            String(p.persistentData.getString('xh8_review_getter')) === 'getter';
          notes['存档容器键'] = String(saved.getAllKeys());
          var after = balance(p), denied = false;
          try { LDShop.transact(server, p, 'sell', key, null, save); } catch (err) { denied = true; }
          checks['原订单交付一次到账重复拒绝'] = after === order.pay && denied && balance(p) === after && String(message).indexOf('成交') >= 0;
          notes['订单'] = {key: key, pay: order.pay, balance: after};
        });
        run('旧令牌与跨玩家', () => {
          var p = setup('LDXH8Token'), other = setup('LDXH8Other');
          var original = LDServices.quote(p, 'review'), replacement = LDServices.quote(p, 'review');
          var oldDenied = false, otherDenied = false;
          try { LDShop.transact(server, p, 'service', original.id, null, save); } catch (err) { oldDenied = true; }
          try { LDShop.transact(server, other, 'service', replacement.id, null, save); } catch (err) { otherDenied = true; }
          checks['旧报价和跨玩家令牌拒绝且不扣钱'] = oldDenied && otherDenied && balance(p) === 100 && balance(other) === 100;
        });
        run('派发保存故障', () => {
          var p = setup('LDX8DispatchPre'), request = LDServices.quote(p, 'review');
          LDShop.transact(server, p, 'service', request.id, null, save);
          var beforeX = Number(p.getX()), threw = false;
          try { LDServices.confirm(p, request.id, () => { throw Error('派发保存前故障'); }); }
          catch (err) { threw = true; }
          var q = rejoin(p);
          checks['派发写前故障不传送重载保留paid'] = threw && Number(p.getX()) === beforeX &&
            LDServices.receipt(q).state === 'paid' && balance(q) === 25;
          LDServices.refund(q, request.id, save);
          checks['派发写前故障重载后可原价退款'] = balance(q) === 100;
          var p2 = setup('LDX8DispatchPost'), request2 = LDServices.quote(p2, 'review');
          LDShop.transact(server, p2, 'service', request2.id, null, save);
          var x2 = Number(p2.getX());
          try { LDServices.confirm(p2, request2.id, player => { save(player); throw Error('派发写后故障'); }); } catch (err) {}
          var q2 = rejoin(p2), denied = false;
          try { LDServices.refund(q2, request2.id, save); } catch (err) { denied = true; }
          checks['派发写后故障不传送重载travelling且禁止退款'] = Number(p2.getX()) === x2 &&
            LDServices.receipt(q2).state === 'travelling' && denied && balance(q2) === 25;
        });
        run('完成保存后异常', () => {
          var p = setup('LDXH8Finish'), quote = LDServices.quote(p, 'review');
          LDShop.transact(server, p, 'service', quote.id, null, save);
          p.setPos(quote.destination.x, quote.destination.y, quote.destination.z);
          try { LDServices.confirm(p, quote.id, player => { save(player); throw Error('完成写盘后故障'); }); }
          catch (err) { notes['完成保存异常'] = String(err); }
          p.setPos(x + 0.5, y, z + 5.5);
          var denied = false;
          try { LDServices.refund(p, quote.id, save); } catch (err) { denied = true; }
          checks['完成已写盘后异常离开落点也不能退款'] = denied && balance(p) === 25;
          var retry = LDServices.confirm(p, quote.id, save);
          var saved = IO.readCompressed(path(p), Size.unlimitedHeap());
          var diskReceipt = JSON.parse(String(saved.getCompound('KubeJSPersistentData').getString('liandong_service_receipt')));
          checks['完成重试不再扣费且存盘delivered'] = balance(p) === 25 && diskReceipt.state === 'delivered' && diskReceipt.id === quote.id;
          notes['完成保存异常后状态'] = LDServices.receipt(p);
          notes['完成重试'] = String(retry);
        });
        run('到达后退款', () => {
          var p = setup('LDXH8Arrived'), quote = LDServices.quote(p, 'review');
          LDShop.transact(server, p, 'service', quote.id, null, save);
          p.setPos(quote.destination.x, quote.destination.y, quote.destination.z);
          var denied = false;
          try { LDServices.refund(p, quote.id, save); } catch (err) { denied = true; }
          checks['已到达的paid不得退款'] = denied && balance(p) === 25 && LDServices.receipt(p).state === 'paid';
        });
      } catch (err) {
        checks['场景流程'] = false;
        notes['异常'] = String(err);
      } finally {
        if (prior) cfg.services.review = prior; else delete cfg.services.review;
        notes['清理'] = LDTest.cleanup(server);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: ''});
      return 1;
    })
)));
