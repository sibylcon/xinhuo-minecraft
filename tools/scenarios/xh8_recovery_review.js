// PHASES: setup,wait:3,run,finish
// 独立复核：原生命令、真实玩家存档和保存故障；断电只用磁盘重载模拟。
var XH8RR = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
      var Size = Java.loadClass('net.minecraft.nbt.NbtAccounter');
      var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
      var source = server.createCommandSourceStack().withPermission(4), p = XH8RR.player;
      function path() { return String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat'; }
      function save(q) { IO.writeCompressed(q.saveWithoutId(new NBT()), path()); }
      function disk() { return IO.readCompressed(path(), Size.unlimitedHeap()); }
      function diskReceipt() { return JSON.parse(String(disk().getCompound('KubeJSPersistentData').getString('liandong_service_receipt'))); }
      function reloaded() {
        var q = LDTest.player(server, 'XH8DiskReview', p.getGameProfile());
        q.initInventoryMenu(); q.load(disk());
        return q;
      }
      function balance(q) { return Number(LDShop.balance(LDShop.snapshot(q || p))); }
      function receipt(q) { return LDServices.receipt(q || p); }
      function move(x, z) { p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](world, x, 221, z, 0, 0); }
      function rejected(fn) { try { fn(); return false; } catch (err) { return true; } }
      function cmd(action, token, reason, authority) {
        return server.getCommands().getDispatcher().execute('ld-travel resolve ' + p.getGameProfile().getName() +
          ' ' + token + ' ' + action + ' ' + reason, authority || source);
      }
      function run(name, fn) { try { fn(); } catch (err) { checks[name] = false; notes[name] = String(err); } }
      function paid() {
        LDServices.cfg.services.rr.enabled = true;
        p.getInventory().clearContent(); var inv = LDShop.snapshot(p); LDShop.money(inv, 200); LDShop.apply(p, inv);
        var d = LDServices.cfg.services.rr.destination; move(d.x + 7.5, d.z + 0.5);
        var q = LDServices.quote(p, 'rr'); LDShop.transact(server, p, 'service', q.id, null, save);
        if (balance() !== 160 || receipt().state !== 'paid') throw Error('准备已付款行程失败');
        return q;
      }
      function travelling() {
        var q = paid();
        if (!rejected(() => LDServices.confirm(p, q.id, player => { save(player); throw Error('dispatch-after-save'); })) || receipt().state !== 'travelling')
          throw Error('准备已派发行程失败');
        return q;
      }
      try {
        if (phase === 'setup') {
          XH8RR.previous = LDServices.cfg.services.rr;
          XH8RR.player = LDTest.online(server, {stayInWorld: true}); XH8RR.player.initInventoryMenu();
          var spawn = world.getSharedSpawnPos(), x = spawn.getX() + 36, z = spawn.getZ() + 36;
          for (var dx = -1; dx <= 9; dx++) for (var dz = -1; dz <= 1; dz++) {
            world.getBlock(x + dx, 220, z + dz).set('minecraft:stone');
            world.getBlock(x + dx, 221, z + dz).set('minecraft:air');
            world.getBlock(x + dx, 222, z + dz).set('minecraft:air');
          }
          LDServices.cfg.services.rr = {name: '独立复核路线', icon: 'minecraft:compass', base: 40, stage: 0,
            enabled: true, destination: {type:'fixed', dim:'minecraft:overworld', x:x, y:221, z:z}};
          checks['在线玩家与隔离安全落点'] = server.getPlayerList().getPlayers().contains(XH8RR.player);
        } else if (phase === 'run') {
          run('未派发边界及权限', () => {
            var q = paid();
            checks['paid不可人工收尾且费用不变'] = cmd('close', q.id, 'ordinary proof 7') === 0 && receipt().state === 'paid' && balance() === 160;
            checks['无权限无法查看或维护'] = rejected(() => server.getCommands().getDispatcher().execute('ld-travel inspect ' + p.getGameProfile().getName(), source.withPermission(0))) &&
              rejected(() => cmd('resume', q.id, 'plain reason', source.withPermission(0))) && receipt().state === 'paid';
            checks['权限二能查看凭证'] = server.getCommands().getDispatcher().execute('ld-travel inspect ' + p.getGameProfile().getName(), source.withPermission(2)) === 1;
            checks['控制字符理由拒绝'] = rejected(() => LDServices.maintain(source, p, q.id, 'resume', 'proof\nreason', save)) && receipt().state === 'paid';
            checks['paid原价退款及重放'] = !!LDServices.refund(p, q.id, save) && balance() === 200 && !!LDServices.refund(p, q.id, save) && balance() === 200;
          });
          run('续行与旧令牌', () => {
            var q = travelling();
            checks['错令牌与未到达完成均拒绝'] = cmd('close', 'old-token', '证据') === 0 && cmd('complete', q.id, '证据') === 0 && receipt().id === q.id && balance() === 160;
            checks['英文数字理由续行至原落点'] = cmd('resume', q.id, 'proof 7') === 1 && receipt().state === 'delivered' &&
              receipt().id === q.id && receipt().cost === q.cost && receipt().maintenance.reason === 'proof 7' && balance() === 160;
            var before = JSON.stringify(receipt());
            checks['完成后重放和退款不改变凭证余额'] = cmd('close', q.id, 'replay') === 1 && rejected(() => LDServices.refund(p, q.id, save)) &&
              JSON.stringify(receipt()) === before && balance() === 160;
            p = LDTest.relogin(server, p); XH8RR.player = p;
            checks['真实正常重登保留完成与费用'] = JSON.stringify(receipt()) === before && balance() === 160;
          });
          run('写前失败与磁盘重载', () => {
            var q = travelling(); LDServices.cfg.services.rr.enabled = false;
            checks['失效旧路续行及退款拒绝'] = cmd('resume', q.id, 'route lost') === 0 && rejected(() => LDServices.refund(p, q.id, save)) && balance() === 160;
            var failed = rejected(() => LDServices.maintain(source, p, q.id, 'close', 'fault before', () => { throw Error('before'); }));
            LDServices.cfg.services.rr.enabled = true;
            checks['收尾写前异常保留内存占用'] = failed && receipt().state === 'travelling' && rejected(() => LDServices.quote(p, 'rr'));
            LDServices.cfg.services.rr.enabled = false;
            var re = reloaded();
            checks['实际磁盘重载仍是原派发和原金额'] = receipt(re).state === 'travelling' && receipt(re).id === q.id && balance(re) === 160;
            checks['路线失效有核据收尾'] = cmd('close', q.id, 'manual proof 7') === 1 && receipt().state === 'closed' && receipt().maintenance.reason === 'manual proof 7' && balance() === 160;
            LDServices.cfg.services.rr.enabled = true;
            checks['收尾可新报价且同令牌重放不增费'] = !!LDServices.quote(p, 'rr').id && cmd('close', q.id, 'again') === 1 && balance() === 160;
          });
          run('完成写后不确定与磁盘重载', () => {
            var q = travelling(); move(q.destination.x + 0.2, q.destination.z + 0.2);
            LDServices.cfg.services.rr.enabled = false;
            var failed = rejected(() => LDServices.maintain(source, p, q.id, 'complete', 'proof after 7', player => { save(player); throw Error('after'); }));
            move(q.destination.x + 7, q.destination.z); LDServices.cfg.services.rr.enabled = true;
            checks['写后异常内存继续锁定报价'] = failed && receipt().state === 'travelling' && rejected(() => LDServices.quote(p, 'rr')) && balance() === 160;
            LDServices.cfg.services.rr.enabled = false; move(q.destination.x + 0.2, q.destination.z + 0.2);
            var re = reloaded(), saved = diskReceipt();
            checks['实际磁盘已完成并保留核据金额'] = receipt(re).state === 'delivered' && saved.id === q.id && saved.cost === q.cost &&
              saved.maintenance.reason === 'proof after 7' && balance(re) === 160;
            checks['旧落点补完成不依赖已失效路线'] = cmd('complete', q.id, 'proof retry 7') === 1 && receipt().state === 'delivered' && balance() === 160;
            checks['完成后原生存档凭证一致'] = JSON.stringify(diskReceipt()) === JSON.stringify(receipt());
            p = LDTest.relogin(server, p); XH8RR.player = p;
            checks['完成正常重登后重放不重复扣费'] = cmd('complete', q.id, 'repeat') === 1 && receipt().state === 'delivered' && balance() === 160;
          });
          notes['说明'] = '保存后异常分支直接加载实际.dat到独立玩家对象；正常重登走原生下线登录，不模拟断电。';
        } else if (phase === 'finish') {
          if (XH8RR.previous) LDServices.cfg.services.rr = XH8RR.previous; else delete LDServices.cfg.services.rr;
          notes['清理'] = LDTest.cleanup(server); checks['清理'] = true;
        }
      } catch (err) { error = String(err); notes['堆栈'] = String(err.stack); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    })
)));
