// PHASES: setup,wait:3,run,finish
// 原生维护命令与真实玩家存档，异常派发由保存故障准备。
var XH8Recovery = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
      var Size = Java.loadClass('net.minecraft.nbt.NbtAccounter');
      var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
      var source = server.createCommandSourceStack().withPermission(4);
      var p = XH8Recovery.player;
      function balance() { return Number(LDShop.balance(LDShop.snapshot(p))); }
      function path() { return String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat'; }
      function save(player) { IO.writeCompressed(player.saveWithoutId(new NBT()), path()); }
      function move(x, z) { p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](world, x, 221, z, 0, 0); }
      function receipt() { return LDServices.receipt(p); }
      function rejected(fn) { try { fn(); return false; } catch (err) { notes['最近拒绝'] = String(err); return true; } }
      function command(action, token, reason, commandSource) {
        return server.getCommands().getDispatcher().execute('ld-travel resolve ' + p.getGameProfile().getName() +
          ' ' + token + ' ' + action + ' ' + reason, commandSource || source);
      }
      function run(name, fn) {
        try { fn(); } catch (err) { checks[name] = false; notes[name] = String(err); }
      }
      function prepare() {
        var row = LDServices.cfg.services.recovery;
        row.enabled = true;
        p.getInventory().clearContent();
        var inv = LDShop.snapshot(p); LDShop.money(inv, 200); LDShop.apply(p, inv);
        move(row.destination.x + 5.5, row.destination.z + 0.5);
        var quote = LDServices.quote(p, 'recovery');
        LDShop.transact(server, p, 'service', quote.id);
        var failed = rejected(() => LDServices.confirm(p, quote.id, player => {
          save(player); throw Error('隔离派发前保存后故障');
        }));
        if (!failed || receipt().state !== 'travelling' || balance() !== 150) throw Error('异常行程准备失败');
        return quote;
      }
      try {
        if (phase === 'setup') {
          XH8Recovery.prior = LDServices.cfg.services.recovery;
          XH8Recovery.player = LDTest.online(server, {stayInWorld: true});
          XH8Recovery.player.initInventoryMenu();
          var spawn = world.getSharedSpawnPos();
          var x = spawn.getX() + 18, z = spawn.getZ() + 18;
          for (var dx = -2; dx <= 8; dx++) for (var dz = -2; dz <= 2; dz++) {
            world.getBlock(x + dx, 220, z + dz).set('minecraft:stone');
            world.getBlock(x + dx, 221, z + dz).set('minecraft:air');
            world.getBlock(x + dx, 222, z + dz).set('minecraft:air');
          }
          LDServices.cfg.services.recovery = {name: '隔离恢复路线', icon: 'minecraft:compass', base: 50,
            stage: 0, enabled: true, destination: {type: 'fixed', dim: 'minecraft:overworld', x: x, y: 221, z: z}};
          checks['原生在线玩家准备'] = server.getPlayerList().getPlayers().contains(XH8Recovery.player);
        } else if (phase === 'run') {
          run('原目标续行', () => {
            var quote = prepare();
            checks['未到达complete拒绝且保留费用凭证'] = command('complete', quote.id, '未到达反证') === 0 &&
              receipt().state === 'travelling' && balance() === 150;
            checks['普通权限拒绝维护命令'] = rejected(() => command('close', quote.id, '权限反证', source.withPermission(0))) &&
              receipt().state === 'travelling';
            checks['错误令牌拒绝'] = command('close', 'wrong-token', '令牌反证') === 0 && receipt().id === quote.id;
            checks['空核据理由拒绝'] = rejected(() => LDServices.maintain(source, p, quote.id, 'close', '  ')) &&
              receipt().state === 'travelling';
            checks['控制字符核据理由拒绝'] = rejected(() => LDServices.maintain(source, p, quote.id, 'close', 'line\nbreak')) &&
              receipt().state === 'travelling';
            checks['原目标合法时命令续行实际到达'] = command('resume', quote.id, 'proof-7 原路线可用继续') === 1 &&
              receipt().state === 'delivered' && Math.abs(p.getX() - quote.destination.x) < 0.01 && balance() === 150;
            var before = JSON.stringify(receipt());
            checks['已完成令牌维护重放保持单次结算'] = command('resume', quote.id, '重复反证') === 1 &&
              JSON.stringify(receipt()) === before && balance() === 150;
          });
          run('不可用路线核据收尾', () => {
            var quote = prepare(); LDServices.cfg.services.recovery.enabled = false;
            checks['已派发失效路线续行与退款拒绝'] = rejected(() => LDServices.confirm(p, quote.id)) &&
              rejected(() => LDServices.refund(p, quote.id)) && balance() === 150;
            checks['收尾保存前故障保留占用'] = rejected(() => LDServices.maintain(source, p, quote.id, 'close', '路线失效核据', () => {
              throw Error('隔离收尾保存前故障');
            })) && receipt().state === 'travelling' && rejected(() => LDServices.quote(p, 'public_spawn'));
            checks['核据收尾保留原金额并落审计'] = command('close', quote.id, '原路线失效人工核据') === 1 &&
              receipt().state === 'closed' && receipt().maintenance.action === 'close' &&
              receipt().maintenance.reason === '原路线失效人工核据' && !!receipt().maintenance.actor && balance() === 150;
            var before = JSON.stringify(receipt());
            LDServices.confirm(p, quote.id);
            checks['已收尾确认与退款均无额外执行'] = command('close', quote.id, '重放反证') === 1 &&
              rejected(() => LDServices.refund(p, quote.id)) && JSON.stringify(receipt()) === before && balance() === 150;
            p = LDTest.relogin(server, p); XH8Recovery.player = p;
            checks['原生重登保留收尾审计费用并可新报价'] = receipt().state === 'closed' &&
              receipt().maintenance.reason === '原路线失效人工核据' && balance() === 150 && !!LDServices.quote(p, 'public_spawn').id;
          });
          run('旧落点补完成', () => {
            var quote = prepare(); LDServices.cfg.services.recovery.enabled = false;
            move(quote.destination.x + 0.3, quote.destination.z + 0.4);
            checks['已到达旧落点沿统一容差补完成'] = command('complete', quote.id, '旧落点位置核据') === 1 &&
              receipt().state === 'delivered' && balance() === 150 && Math.abs(p.getX() - quote.destination.x - 0.3) < 0.01;
            checks['旧落点补完成审计落盘'] = receipt().maintenance.action === 'complete' &&
              String(IO.readCompressed(path(), Size.unlimitedHeap()).getCompound('KubeJSPersistentData').getString('liandong_service_receipt')) === JSON.stringify(receipt());
          });
          run('到达边界', () => {
            var quote = prepare(); move(quote.destination.x + 1, quote.destination.z);
            checks['恰好一格不能补完成或重复退款'] = command('complete', quote.id, '一格边界') === 0 &&
              receipt().state === 'travelling' && balance() === 150;
            checks['边界后安全续行一次'] = command('resume', quote.id, '恢复原落点') === 1 && receipt().state === 'delivered' && balance() === 150;
          });
          run('收尾保存后故障', () => {
            var quote = prepare();
            checks['收尾保存后抛错仍限制内存新报价'] = rejected(() => LDServices.maintain(source, p, quote.id, 'close', '保存后故障核据', player => {
              save(player); throw Error('隔离收尾保存后故障');
            })) && receipt().state === 'travelling' && rejected(() => LDServices.quote(p, 'public_spawn'));
            var diskPlayer = LDTest.player(server, 'LDXH8Disk', p.getGameProfile());
            diskPlayer.load(IO.readCompressed(path(), Size.unlimitedHeap()));
            checks['原生磁盘快照终态防重且释放报价'] = LDServices.receipt(diskPlayer).state === 'closed' &&
              Number(LDShop.balance(LDShop.snapshot(diskPlayer))) === 150 &&
              !!LDServices.maintain(source, diskPlayer, quote.id, 'close', '磁盘快照重放') && !!LDServices.quote(diskPlayer, 'public_spawn').id;
            checks['失败内存仍能按原令牌重试收尾'] = command('close', quote.id, '内存重试核据') === 1 && receipt().state === 'closed' && balance() === 150;
            p = LDTest.relogin(server, p); XH8Recovery.player = p;
            checks['正常重登保持最终收尾'] = receipt().state === 'closed' && balance() === 150 && !!LDServices.quote(p, 'public_spawn').id;
          });
          run('普通完成保存故障回归', () => {
            LDServices.cfg.services.recovery.enabled = true;
            p.getInventory().clearContent(); var inv = LDShop.snapshot(p); LDShop.money(inv, 200); LDShop.apply(p, inv);
            var point = LDServices.cfg.services.recovery.destination;
            move(point.x + 5.5, point.z + 0.5);
            var quote = LDServices.quote(p, 'recovery'); LDShop.transact(server, p, 'service', quote.id);
            var saves = 0;
            checks['普通派发完成写盘失败保留travelling占用'] = rejected(() => LDServices.confirm(p, quote.id, player => {
              saves++; if (saves === 2) throw Error('隔离完成保存前故障'); save(player);
            })) && receipt().state === 'travelling' && rejected(() => LDServices.quote(p, 'public_spawn')) && balance() === 150;
            move(quote.destination.x + 0.3, quote.destination.z + 0.4);
            LDServices.confirm(p, quote.id);
            checks['普通重试只补完成保持容差和一次扣费'] = receipt().state === 'delivered' && balance() === 150 &&
              Math.abs(p.getX() - quote.destination.x - 0.3) < 0.01;
          });
          notes['最终凭证'] = receipt(); notes['最终余额'] = balance();
        } else if (phase === 'finish') {
          if (XH8Recovery.prior) LDServices.cfg.services.recovery = XH8Recovery.prior;
          else delete LDServices.cfg.services.recovery;
          notes['清理'] = LDTest.cleanup(server); checks['场景清理'] = true;
        }
      } catch (err) { error = String(err); notes['堆栈'] = String(err.stack); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    })
)));
