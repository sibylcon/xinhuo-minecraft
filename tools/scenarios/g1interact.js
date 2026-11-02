// PHASES: setup
// G1 无阶段玩家穿戴、方块放置与共享方块交互。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      try {
        var p = LDTest.online(server), level = server.overworld();
        p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
        notes['玩家模式和阶段'] = {mode: String(p.gameMode.getGameModeForPlayer()), has: p.stages.has('liandong:ld_stage_1')};
        var Hand = Java.loadClass('net.minecraft.world.InteractionHand'), Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
        var BHR = Java.loadClass('net.minecraft.world.phys.BlockHitResult'), Vec = Java.loadClass('net.minecraft.world.phys.Vec3'), Pos = Java.loadClass('net.minecraft.core.BlockPos'), Dir = Java.loadClass('net.minecraft.core.Direction');
        var spawn = level.getSharedSpawnPos(), x = spawn.x + 20, y = 180, z = spawn.z + 20;
        p.teleportTo(x + 0.5, y + 1, z + 3.5);
        p.getInventory().clearContent();
        p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:netherite_chestplate'));
        var use = p.gameMode.useItem(p, level, p.getMainHandItem(), Hand.MAIN_HAND);
        notes['a7使用结果'] = String(use);
        notes['a7胸甲槽与手持'] = {equipped: String(p.getItemBySlot(Slot.CHEST).id), held: String(p.getMainHandItem().id), count: p.getMainHandItem().getCount()};
        checks['a7胸甲不可穿且保留'] = String(p.getItemBySlot(Slot.CHEST).id) !== 'minecraft:netherite_chestplate' && String(p.getMainHandItem().id) === 'minecraft:netherite_chestplate' && p.getMainHandItem().getCount() === 1;
        var place = function(item, dx) {
          level.getBlock(x + dx, y, z).set('minecraft:stone');
          level.getBlock(x + dx, y + 1, z).set('minecraft:air');
          p.setItemInHand(Hand.MAIN_HAND, Item.of(item));
          var hit = new BHR(new Vec(x + dx + .5, y + 1, z + .5), Dir.UP, new Pos(x + dx, y, z), false);
          var result = p.gameMode.useItemOn(p, level, p.getMainHandItem(), Hand.MAIN_HAND, hit);
          return {result: String(result), block: String(level.getBlock(x + dx, y + 1, z).id)};
        };
        var locked = place('create:mechanical_crafter', 0), normal = place('minecraft:oak_planks', 2);
        notes['a8放置结果'] = {locked: locked, normal: normal};
        checks['a8锁定方块不可放置'] = locked.block !== 'create:mechanical_crafter';
        checks['a8普通方块正常放置'] = normal.block === 'minecraft:oak_planks';
      } catch (err) { error = String(err); }
      finally { LDTest.cleanup(server); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    }))));
