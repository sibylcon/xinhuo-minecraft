// PHASES: setup,wait:3,run,wait:2,menu,wait:2,place,wait:2,finish
// Terra独立复核：预设阶位，使用真实服务端右键入口；不代表客户端逐帧或真实晋升。
var XH11IR = {forced: false};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos'), Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult'), Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Dir = Java.loadClass('net.minecraft.core.Direction'), Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
      var BlockEvent = Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock');
      var Consumer = Java.loadClass('java.util.function.Consumer');
      var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
      var sp = world.getSharedSpawnPos(), x = sp.x + 40, y = 220, z = sp.z + 40, pos = new Pos(x, y, z);
      var p = XH11IR.player || null, carrier = XH11IR.carrier || null, observer = null, monster = null, watched = [];
      var records = [];
      function handName(hand) { return hand === Hand.MAIN_HAND ? '主手' : '副手'; }
      function stage(n) {
        p.persistentData.putLong('ld_growth_retained_xp', LDLevel.requiredXp(10));
        p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        var civ = new NBT(); civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', n); civ.putInt('verified_max', 1); p.persistentData.put('ld_civilization', civ);
      }
      function count(hand) { return Number(p.getItemInHand(hand).getCount()); }
      function use(hand, target) {
        watched = [];
        var result = p.gameMode.useItemOn(p, world, p.getItemInHand(hand), hand,
          new Hit(new Vec(target.x + 0.5, target.y + 1, target.z + 0.5), Dir.UP, target, false));
        return {result: String(result), events: watched};
      }
      function closeMenu() { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); }
      function flush() {
        var conn = carrier.connection.getConnection(), ch = conn.channel();
        conn.tick(); ch.runPendingTasks(); ch.flush(); ch.runPendingTasks();
      }
      function drain() {
        var out = [], ch = carrier.connection.getConnection().channel();
        var charset = Java.loadClass('com.google.common.base.Charsets').UTF_8;
        for (var i = 0; i < 4000; i++) {
          var v = ch.readOutbound(); if (v === null || v === undefined) break;
          var buf = false; try { buf = Number(v.readableBytes()) >= 0; } catch (ignored) {}
          if (buf) { try { out.push(String(v.toString(charset))); } finally { v.release(); } }
          else {
            var line = String(v);
            if (line.indexOf('ClientboundSystemChatPacket') === 0) out.push(String(v.content().getString()));
            else if (line.indexOf('ClientboundBundlePacket') === 0) {
              var it = v.packets().iterator();
              while (it.hasNext()) { var q = it.next(); if (String(q).indexOf('ClientboundSystemChatPacket') === 0) out.push(String(q.content().getString())); }
            }
          }
        }
        return out.join('\n');
      }
      function run(label, f) { try { f(); } catch (err) { checks[label + '无异常'] = false; notes[label + '异常'] = String(err); } }
      try {
        if (phase === 'setup') {
          world.setChunkForced(x >> 4, z >> 4, true); XH11IR.forced = true;
          world.getBlock(x, y - 1, z).set('minecraft:stone');
          world.getBlock(x, y, z).set('minecraft:air');
          checks['隔离测试区准备'] = true;
        } else if (phase === 'run') {
          carrier = LDTest.online(server, {stayInWorld: true});
          p = LDTest.player(server, 'LDXH11IR'); p.connection = carrier.connection;
          p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
          p.setPos(x + 2.5, y, z + 0.5); world.addNewPlayer(p);
          observer = new Consumer({accept: function(ev) {
            if (String(ev.getEntity().getGameProfile().getName()) !== 'LDXH11IR') return;
            watched.push({hand: String(ev.getHand()), canceled: Boolean(ev.isCanceled()),
              useItem: String(ev.getUseItem()), useBlock: String(ev.getUseBlock())});
          }});
          bus.addListener(Priority.LOWEST, true, BlockEvent, observer);
          ['minecraft:chest', 'minecraft:crafting_table'].forEach(target => {
            [Hand.MAIN_HAND, Hand.OFF_HAND].forEach(hand => {
              run(target + handName(hand), function() {
                stage(0); p.setShiftKeyDown(false); closeMenu();
                world.getBlock(x, y, z).set(target);
                p.setItemInHand(Hand.MAIN_HAND, Item.empty); p.setItemInHand(Hand.OFF_HAND, Item.empty);
                p.setItemInHand(hand, Item.of('create:mechanical_press', 2));
                var seen = use(hand, pos), opened = p.containerMenu !== p.inventoryMenu;
                var name = '安身' + handName(hand) + '持受限压机操作' + target;
                checks[name + '物品与方块无损'] = count(hand) === 2 && String(world.getBlock(x, y, z).id) === target;
                checks[name + '只禁止手持物'] = seen.events.length === 1 && !seen.events[0].canceled && seen.events[0].useItem === 'FALSE' && seen.events[0].useBlock !== 'FALSE';
                if (hand === Hand.MAIN_HAND) {
                  checks[name + '保留菜单'] = opened;
                } else {
                  // 同一副手直接入口先与开拓阶位基线比较；还需独立证明主手入口可打开菜单。
                  closeMenu(); stage(1); var baseline = use(hand, pos), baselineOpened = p.containerMenu !== p.inventoryMenu;
                  // 合法受限物会调用自己的 useOn，不应与空手 PASS 相等；记录其结果与场地。
                  var baselineAbove = String(world.getBlock(x, y + 1, z).id);
                  world.getBlock(x, y + 1, z).set('minecraft:air');
                  checks[name + '低阶副手不打开且返回PASS'] = !opened && seen.result === 'PASS';
                  closeMenu(); stage(0); p.setItemInHand(Hand.OFF_HAND, Item.empty);
                  var emptyBaseline = use(Hand.OFF_HAND, pos), emptyOpened = p.containerMenu !== p.inventoryMenu;
                  closeMenu(); p.setItemInHand(Hand.OFF_HAND, Item.of('minecraft:iron_ingot'));
                  var freeBaseline = use(Hand.OFF_HAND, pos), freeOpened = p.containerMenu !== p.inventoryMenu;
                  checks[name + '空手与普通物副手同为原生PASS'] = !emptyOpened && !freeOpened && emptyBaseline.result === 'PASS' && freeBaseline.result === 'PASS';
                  closeMenu(); p.setItemInHand(Hand.OFF_HAND, Item.of('create:mechanical_press', 2));
                  var mainFirst = use(Hand.MAIN_HAND, pos);
                  checks[name + '主手入口仍可开菜单'] = p.containerMenu !== p.inventoryMenu && mainFirst.result === 'CONSUME' && count(Hand.OFF_HAND) === 2;
                  records.push({name: name + '合法对照与主手入口', baseline: baseline, baselineOpened: baselineOpened, baselineAbove: baselineAbove, empty: emptyBaseline, free: freeBaseline, mainFirst: mainFirst});
                }
                records.push({name: name, actual: seen, opened: opened}); closeMenu();
              });
            });
          });
          [Hand.MAIN_HAND, Hand.OFF_HAND].forEach(hand => {
            run('潜行放置' + handName(hand), function() {
              stage(0); closeMenu(); p.setShiftKeyDown(true); world.getBlock(x, y, z).set('minecraft:air');
              p.setItemInHand(Hand.MAIN_HAND, Item.empty); p.setItemInHand(Hand.OFF_HAND, Item.empty);
              p.setItemInHand(hand, Item.of('create:mechanical_press', 2));
              var seen = use(hand, pos.below());
              var label = '安身潜行' + handName(hand) + '受限压机';
              checks[label + '不放置且不吞物'] = String(world.getBlock(x, y, z).id) === 'minecraft:air' && count(hand) === 2;
              checks[label + '事件保留方块使用'] = seen.events.length === 1 && !seen.events[0].canceled && seen.events[0].useItem === 'FALSE' && seen.events[0].useBlock !== 'FALSE';
              records.push({name: label, actual: seen});
              stage(1); var allowed = use(hand, pos.below());
              checks['开拓潜行' + handName(hand) + '恢复放置且扣一件'] = String(world.getBlock(x, y, z).id) === 'create:mechanical_press' && count(hand) === 1;
              records.push({name:'开拓潜行'+handName(hand), actual:allowed}); world.getBlock(x, y, z).set('minecraft:air');
            });
          });
          run('受限目标', function() {
            stage(0); p.setShiftKeyDown(false); p.setItemInHand(Hand.MAIN_HAND, Item.empty);
            world.getBlock(x, y, z).set('create:mechanical_press');
            flush(); drain(); var seen = use(Hand.MAIN_HAND, pos); flush(); var messages = drain();
            checks['低阶操作受限方块整事件取消'] = seen.events.length === 1 && seen.events[0].canceled;
            checks['受限目标取消给出阶位提示'] = messages.indexOf('需要文明') >= 0 && messages.indexOf(String(LDLevel.cfg.stage_names[1])) >= 0;
            records.push({name:'受限目标', actual:seen, messages:messages});
          });
          run('双手回退', function() {
            stage(0); p.setShiftKeyDown(true); world.getBlock(x, y, z).set('minecraft:air');
            p.setItemInHand(Hand.MAIN_HAND, Item.empty); p.setItemInHand(Hand.OFF_HAND, Item.of('create:mechanical_press', 2));
            var main = use(Hand.MAIN_HAND, pos.below()), off = use(Hand.OFF_HAND, pos.below());
            checks['手工顺序回退到副手仍封锁受限物'] = String(world.getBlock(x, y, z).id) === 'minecraft:air' && count(Hand.OFF_HAND) === 2 && off.events.length === 1 && off.events[0].useItem === 'FALSE';
            p.setItemInHand(Hand.OFF_HAND, Item.of('minecraft:oak_planks', 2));
            var free = use(Hand.OFF_HAND, pos.below());
            checks['相同副手入口基础材料可正常放置'] = String(world.getBlock(x, y, z).id) === 'minecraft:oak_planks' && count(Hand.OFF_HAND) === 1;
            records.push({name:'手工主副手顺序', main:main, off:off, free:free});
          });
          run('穿戴与攻击', function() {
            stage(0); p.setShiftKeyDown(false); p.setItemSlot(Slot.CHEST, Item.empty);
            p.setItemInHand(Hand.OFF_HAND, Item.of('minecraft:diamond_chestplate'));
            p.gameMode.useItem(p, world, p.getOffhandItem(), Hand.OFF_HAND);
            checks['低阶副手受限护甲不可穿且保留'] = p.getItemBySlot(Slot.CHEST).isEmpty() && count(Hand.OFF_HAND) === 1;
            stage(1); p.gameMode.useItem(p, world, p.getOffhandItem(), Hand.OFF_HAND);
            checks['开拓副手同护甲可穿'] = String(p.getItemBySlot(Slot.CHEST).id) === 'minecraft:diamond_chestplate' && p.getOffhandItem().isEmpty();
            monster = world.createEntity('minecraft:zombie'); monster.setPos(x + 1, y, z); monster.setNoAi(true); monster.setNoGravity(true); world.addFreshEntity(monster);
            p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_sword')); stage(0);
            var hp = Number(monster.health); p.attack(monster);
            checks['低阶受限剑攻击不扣血'] = Number(monster.health) === hp;
            stage(1); p.attack(monster);
            checks['开拓同剑攻击造成伤害'] = Number(monster.health) < hp;
          });
          XH11IR.player = p; XH11IR.carrier = carrier;
          notes['原生观测'] = records;
          notes['边界'] = '服务端真实 useItemOn/useItem/attack，资格与物品预设；双手回退是人为按顺序调用服务端入口，不证明真实客户端按键、发包、预测或副手回退。菜单判断为服务端对象，非图形端。';
        } else if (phase === 'menu') {
          flush(); drain(); closeMenu(); stage(0); p.setShiftKeyDown(false);
          world.getBlock(x, y, z).set('minecraft:chest');
          p.setItemInHand(Hand.MAIN_HAND, Item.of('create:mechanical_press'));
          use(Hand.MAIN_HAND, pos);
          checks['异步提示实验前箱子菜单打开'] = p.containerMenu !== p.inventoryMenu;
        } else if (phase === 'place') {
          flush(); var menuMessages = drain();
          checks['箱子菜单保持打开时无物品拒绝提示'] = menuMessages.indexOf('手持物品需要文明') < 0;
          notes['箱子延迟消息'] = menuMessages;
          closeMenu(); p.setShiftKeyDown(true); world.getBlock(x, y, z).set('minecraft:air');
          p.setItemInHand(Hand.MAIN_HAND, Item.of('create:mechanical_press'));
          use(Hand.MAIN_HAND, pos.below());
          checks['异步提示实验前受限物未放置且保留'] = String(world.getBlock(x, y, z).id) === 'minecraft:air' && count(Hand.MAIN_HAND) === 1;
        } else if (phase === 'finish') {
          flush(); var placeMessages = drain();
          checks['潜行受限物延迟说明所需文明'] = placeMessages.indexOf('手持物品需要文明') >= 0 && placeMessages.indexOf(String(LDLevel.cfg.stage_names[1])) >= 0;
          notes['放置延迟消息'] = placeMessages;
        }
      } catch (err) { error = String(err); checks['场景总流程无异常'] = false; }
      finally {
        var cleanupErrors = [];
        try { if (observer) bus.unregister(observer); } catch (err) { cleanupErrors.push('观察器: ' + err); }
        try { if (monster) monster.discard(); } catch (err) { cleanupErrors.push('怪物: ' + err); }
        var failed = Object.keys(checks).some(k => checks[k] !== true);
        if (phase === 'finish' || error || failed) {
          try { if (p) { p.setShiftKeyDown(false); closeMenu(); world.removePlayerImmediately(p, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED); } } catch (err) { cleanupErrors.push('玩家: ' + err); }
          try { notes['夹具清理'] = LDTest.cleanup(server); } catch (err) { cleanupErrors.push('夹具: ' + err); }
          try { world.getBlock(x, y, z).set('minecraft:air'); world.getBlock(x, y - 1, z).set('minecraft:air'); } catch (err) { cleanupErrors.push('方块: ' + err); }
          try { if (XH11IR.forced) world.setChunkForced(x >> 4, z >> 4, false); } catch (err) { cleanupErrors.push('强载: ' + err); }
        }
        if (cleanupErrors.length) { notes['清理异常'] = cleanupErrors; checks['清理无异常'] = false; }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    })
)));
