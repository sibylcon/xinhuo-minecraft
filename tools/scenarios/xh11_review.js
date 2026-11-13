// PHASES: setup,wait:3,run
// 独立复核：真实服务端右键，测试预设等级、阶位与物品；并非真实晋升或图形客户端。
var LDXH11Review = {forced: false};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos'), Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult'), Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Dir = Java.loadClass('net.minecraft.core.Direction'), Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
      var sp = world.getSharedSpawnPos(), x = sp.x + 8, y = 220, z = sp.z + 8, pos = new Pos(x, y, z);
      if (phase === 'setup') {
        world.setChunkForced(x >> 4, z >> 4, true); LDXH11Review.forced = true;
        world.getBlock(x, y - 1, z).set('minecraft:stone');
        world.getBlock(x, y, z).set('minecraft:air');
        JsonIO.write('kubejs/exported/scenario.json', {checks: {'测试区已准备': true}, notes: {}, error: ''}); return 1;
      }
      try {
        var keys = Object.keys(LDAccess.cfg.ars_parts).sort();
        var healKey = String(Java.loadClass('com.hollingsworth.arsnouveau.common.spell.effect.EffectHeal').INSTANCE.getRegistryName());
        checks['配置全部Ars部件匹配已查治疗原生键'] = keys.length === 1 && keys[0] === healKey;
        notes['Ars配置与原生键'] = {configured: keys, nativeHeal: healKey};
        var p = LDTest.player(server, 'LDXH11Review');
        p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
        p.setPos(x + 2.5, y, z + 0.5);
        p.persistentData.putLong('ld_growth_xp', LDLevel.requiredXp(LDLevel.cfg.stages[1]));
        var civ = p.persistentData.getCompound('ld_civilization');
        civ.putInt('version', LDLevel.cfg.civilization.version); civ.putInt('verified_max', 1);
        var stage = function(n) { civ.putInt('stage', n); p.persistentData.put('ld_civilization', civ); return LDLevel.stage(p); };
        var place = function(hand) {
          return String(p.gameMode.useItemOn(p, world, p.getItemInHand(hand), hand,
            new Hit(new Vec(x + 0.5, y, z + 0.5), Dir.UP, pos.below(), false)));
        };
        var wear = function(hand) { return String(p.gameMode.useItem(p, world, p.getItemInHand(hand), hand)); };
        var block = function() { return String(world.getBlock(x, y, z).id); };
        var count = function(hand) { return Number(p.getItemInHand(hand).getCount()); };
        var results = [];
        p.getInventory().setItem(5, Item.of('minecraft:iron_ingot', 8));
        p.setItemInHand(Hand.MAIN_HAND, Item.of('create:mechanical_press', 3));
        stage(0); var before = count(Hand.MAIN_HAND), result = place(Hand.MAIN_HAND);
        results.push({stage: LDLevel.stage(p), action: '低阶放置', result: result, block: block(), count: count(Hand.MAIN_HAND)});
        checks['低阶真实右键压板拒绝且保留物品'] = LDLevel.stage(p) === 0 && block() === 'minecraft:air' && count(Hand.MAIN_HAND) === before;
        stage(1); result = place(Hand.MAIN_HAND);
        results.push({stage: LDLevel.stage(p), action: '允许放置', result: result, block: block(), count: count(Hand.MAIN_HAND)});
        checks['预设二阶真实右键压板成功且扣一件'] = LDLevel.stage(p) === 1 && block() === 'create:mechanical_press' && count(Hand.MAIN_HAND) === before - 1;
        world.getBlock(x, y, z).set('minecraft:air');
        stage(0); result = place(Hand.MAIN_HAND);
        checks['降阶再次拒绝且余量不变'] = LDLevel.stage(p) === 0 && block() === 'minecraft:air' && count(Hand.MAIN_HAND) === before - 1;
        stage(1); result = place(Hand.MAIN_HAND);
        checks['恢复阶位后再次真实放置且扣一件'] = LDLevel.stage(p) === 1 && block() === 'create:mechanical_press' && count(Hand.MAIN_HAND) === before - 2;
        world.getBlock(x, y, z).set('minecraft:air');
        p.setItemInHand(Hand.MAIN_HAND, Item.empty);
        p.setItemInHand(Hand.OFF_HAND, Item.of('minecraft:diamond_chestplate'));
        p.setItemSlot(Slot.CHEST, Item.empty);
        stage(0); result = wear(Hand.OFF_HAND);
        checks['低阶换副手真实右键拒绝穿戴且胸甲保留'] = LDLevel.stage(p) === 0 && p.getItemBySlot(Slot.CHEST).isEmpty() && String(p.getOffhandItem().id) === 'minecraft:diamond_chestplate';
        stage(1); result = wear(Hand.OFF_HAND);
        checks['恢复阶位同副手真实右键穿戴'] = LDLevel.stage(p) === 1 && String(p.getItemBySlot(Slot.CHEST).id) === 'minecraft:diamond_chestplate' && p.getOffhandItem().isEmpty();
        checks['测试前后无关铁锭无损'] = String(p.getInventory().getItem(5).id) === 'minecraft:iron_ingot' && Number(p.getInventory().getItem(5).getCount()) === 8;
        notes['实际观测'] = results;
        notes['边界'] = '服务器玩家 gameMode.useItemOn/useItem 真实动作；等级及新版已证阶上限仅夹具预设。换手为副手入口，不代表背包拖装、自动化、机器持续运转、施法或整卡通过。压板成功后清理为测试场地行为。';
      } catch (err) { error = String(err); checks['场景执行无异常'] = false; }
      finally { world.getBlock(x, y, z).set('minecraft:air'); world.getBlock(x, y - 1, z).set('minecraft:air'); if (LDXH11Review.forced) world.setChunkForced(x >> 4, z >> 4, false); LDTest.cleanup(server); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
    })
)));
