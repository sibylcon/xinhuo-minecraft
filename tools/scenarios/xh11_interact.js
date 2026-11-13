// PHASES: setup,wait:2,run
// 仅使用预设资格与测试物品核使用端原生动作，不作为自然晋升证据。
var XH11Interact = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, world = server.overworld();
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var sp = world.getSharedSpawnPos(), x = sp.x + 24, y = 220, z = sp.z + 24;
      var pos = new Pos(x, y, z), empty = Item.empty;
      var p = null, carrier = null;
      function stage(value) {
        p.persistentData.putLong('ld_growth_retained_xp', LDLevel.requiredXp(10));
        p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        var civ = new NBT();
        civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', value); civ.putInt('verified_max', 1);
        p.persistentData.put('ld_civilization', civ);
      }
      function useAt(target) {
        return String(p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND,
          new Hit(new Vec(x + 0.5, target.y + 1, z + 0.5), Dir.UP, target, false)));
      }
      try {
        if (phase === 'setup') {
          world.setChunkForced(x >> 4, z >> 4, true);
          world.getBlock(x, y - 1, z).set('minecraft:stone');
          checks['隔离区准备'] = true;
        } else {
          carrier = LDTest.online(server, {stayInWorld: true});
          p = LDTest.player(server, 'LDXH11Interact');
          p.connection = carrier.connection;
          p.setPos(x + 2.5, y, z + 0.5); world.addNewPlayer(p);
          var observations = [];
          [0, 1].forEach(value => {
            stage(value);
            ['minecraft:chest', 'minecraft:crafting_table'].forEach(target => {
              world.getBlock(x, y, z).set(target);
              ['minecraft:diamond_sword', 'create:mechanical_press'].forEach(held => {
                p.doCloseContainer(); p.setShiftKeyDown(false);
                p.setItemInHand(Hand.MAIN_HAND, Item.of(held, 1));
                var result = useAt(pos);
                var opened = p.containerMenu !== p.inventoryMenu;
                var label = (value === 0 ? '安身' : '开拓') + '持' + held + '操作' + target;
                checks[label + '可开原生菜单'] = opened;
                checks[label + '不消耗手持物'] = Number(p.getMainHandItem().count) === 1;
                observations.push({stage: LDLevel.stage(p), held: held, target: target,
                  result: result, opened: opened, menuId: Number(p.containerMenu.containerId)});
                p.doCloseContainer();
              });
            });
          });
          stage(0); world.getBlock(x, y, z).set('minecraft:air');
          p.setItemInHand(Hand.MAIN_HAND, Item.of('create:mechanical_press'));
          useAt(pos.below());
          checks['安身受限压机仍不可放且不吞物'] = String(world.getBlock(x, y, z).id) === 'minecraft:air' && p.getMainHandItem().count === 1;
          p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_chestplate'));
          p.setItemSlot(Slot.CHEST, empty);
          p.gameMode.useItem(p, world, p.getMainHandItem(), Hand.MAIN_HAND);
          checks['安身受限胸甲仍不可穿且不吞物'] = p.getItemBySlot(Slot.CHEST).isEmpty() && p.getMainHandItem().count === 1;
          var mob = world.createEntity('minecraft:zombie');
          mob.setPos(x + 1, y, z); mob.setNoAi(true); mob.setNoGravity(true); world.addFreshEntity(mob);
          p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_sword'));
          var hp = Number(mob.health); p.attack(mob);
          checks['安身受限钻石剑仍不可造成伤害'] = Number(mob.health) === hp;
          mob.discard();
          world.getBlock(x, y, z).set('create:mechanical_press');
          p.setItemInHand(Hand.MAIN_HAND, empty); useAt(pos);
          checks['安身操作受限目标仍被拦'] = p.containerMenu === p.inventoryMenu;
          stage(1); world.getBlock(x, y, z).set('minecraft:air');
          p.setItemInHand(Hand.MAIN_HAND, Item.of('create:mechanical_press')); useAt(pos.below());
          checks['开拓受限物恢复可放且扣一件'] = String(world.getBlock(x, y, z).id) === 'create:mechanical_press' && p.getMainHandItem().isEmpty();
          notes['原生交互'] = observations;
          notes['边界'] = '原生服务端useItemOn/useItem/attack与真实菜单对象。资格和物品由夹具准备，图形客户端预测及副手回退未测。';
        }
      } catch (err) { error = String(err); }
      finally {
        if (phase !== 'setup' || error) {
          if (p) {
            try {
              if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
              world.removePlayerImmediately(p, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED);
            } catch (cleanupError) { error += ' 清理：' + String(cleanupError); }
          }
          LDTest.cleanup(server);
          world.getBlock(x, y, z).set('minecraft:air'); world.getBlock(x, y - 1, z).set('minecraft:air');
          world.setChunkForced(x >> 4, z >> 4, false);
        }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    })
)));
