// PHASES: run
// T6 淬炼：原生物品与附魔、固定骰值失败分支、假玩家真实锻造台右键；只用于临时世界。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '';
    try {
      var EH = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
      var Mutable = Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
      var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
      var Key = Java.loadClass('net.minecraft.resources.ResourceKey');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var level = server.overworld();
      var setLevel = function(stack, id, n) {
        var holder = server.registryAccess().registryOrThrow(Registries.ENCHANTMENT)
          .getHolderOrThrow(Key.create(Registries.ENCHANTMENT, RL.parse(id)));
        var m = new Mutable(stack.getEnchantments());
        m.set(holder, n);
        EH.setEnchantments(stack, m.toImmutable());
      };
      var lv = function(stack) { return LDQuench.level(server, stack); };
      var sword = Item.of('minecraft:diamond_sword');
      var scrap = Item.of('apotheosis:mysterious_scrap_metal', 3);
      var out;
      for (var i = 1; i <= 3; i++) {
        out = LDQuench.attempt(server, sword, scrap, 0);
        checks['低阶必成' + i] = out.result === 'up' && lv(sword) === i && scrap.getCount() === 3 - i;
      }
      checks['空副手不改等级'] = LDQuench.attempt(server, sword, scrap, 0).result === 'wrong' && lv(sword) === 3;
      var fabric = Item.of('apotheosis:timeworn_fabric', 2);
      setLevel(sword, 'liandong:quench_weapon', 5);
      out = LDQuench.attempt(server, sword, fabric, 0.99);
      checks['冲六失败退一级耗一料'] = out.result === 'down' && lv(sword) === 4 && fabric.getCount() === 1;
      var shard = Item.of('apotheosis:luminous_crystal_shard', 3);
      setLevel(sword, 'liandong:quench_weapon', 8);
      var beforeDamage = sword.getDamageValue(), max = sword.getMaxDamage();
      out = LDQuench.attempt(server, sword, shard, 0.99);
      checks['冲九失败退级崩口耗料'] = out.result === 'crack' && lv(sword) === 7 && shard.getCount() === 2
        && sword.getDamageValue() - beforeDamage === Math.floor(max * 0.25);
      notes['崩口耐久'] = {max: max, lost: sword.getDamageValue() - beforeDamage};
      setLevel(sword, 'liandong:quench_weapon', 8);
      sword.setDamageValue(max - 2);
      out = LDQuench.attempt(server, sword, shard, 0.99);
      checks['濒碎失败保留一耐久'] = out.result === 'crack' && lv(sword) === 7 && !sword.isEmpty()
        && sword.getCount() === 1 && max - sword.getDamageValue() === 1 && shard.getCount() === 1;
      setLevel(sword, 'liandong:quench_weapon', 10);
      var sands = Item.of('apotheosis:arcane_sands', 2);
      checks['满级不耗料'] = LDQuench.attempt(server, sword, sands, 0).result === 'max' && lv(sword) === 10 && sands.getCount() === 2;
      var armor = Item.of('minecraft:iron_chestplate'), armorMat = Item.of('apotheosis:mysterious_scrap_metal');
      checks['胸甲淬炼一级'] = LDQuench.attempt(server, armor, armorMat, 0).result === 'up' && lv(armor) === 1 && armorMat.isEmpty();
      checks['非装备不耗料'] = LDQuench.attempt(server, Item.of('minecraft:stone'), sands, 0).result === 'skip' && sands.getCount() === 2;

      var FP = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var UUID = Java.loadClass('java.util.UUID');
      var p = LDTest.player(server, 'LDScenarioT6');
      var sp = level.getSharedSpawnPos(), x = sp.x + 200, y = 200, z = sp.z + 200;
      level.getBlock(x, y - 1, z).set('minecraft:stone');
      level.getBlock(x, y, z).set('minecraft:smithing_table');
      p.setPos(x + 0.5, y, z + 2.5);
      p.getInventory().clearContent();
      p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_sword'));
      p.setItemInHand(Hand.OFF_HAND, Item.of('apotheosis:mysterious_scrap_metal', 2));
      p.getInventory().setItem(5, Item.of('lightmanscurrency:coin_copper', 10));
      LDQuench.announce(p, true);
      p.setShiftKeyDown(true);
      var BHR = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var BP = Java.loadClass('net.minecraft.core.BlockPos');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var hit = new BHR(new Vec3(x + 0.5, y + 1, z + 0.5), Dir.UP, new BP(x, y, z), false);
      notes['真实右键返回'] = String(p.gameMode.useItemOn(p, level, p.getMainHandItem(), Hand.MAIN_HAND, hit));
      p.setShiftKeyDown(false);
      checks['真实右键强化耗料'] = lv(p.getMainHandItem()) === 1 && p.getOffHandItem().getCount() === 1;
      checks['真实右键不打开容器'] = p.containerMenu === p.inventoryMenu;
      try {
        var ET = Java.loadClass('net.minecraft.world.entity.EntityType');
        var zombie = ET.ZOMBIE.create(level), baseSword = Item.of('minecraft:diamond_sword');
        var source = level.damageSources().playerAttack(p);
        var d0 = EH.modifyDamage(level, baseSword, zombie, source, 7);
        var d1 = EH.modifyDamage(level, p.getMainHandItem(), zombie, source, 7);
        notes['伤害实测'] = {before: d0, after: d1, delta: d1 - d0};
        // T9 起 factor 外面包了 clamped（带上限），一级倍率在 factor.value.base。
        var f = JsonIO.read('kubejs/data/liandong/enchantment/quench_weapon.json').effects['minecraft:damage'][0].effect.factor;
        var factor = f.value ? f.value.base : f.base;
        notes['淬炼一级期望倍率'] = factor;
        checks['淬炼一级按比例增伤'] = Math.abs(d1 - d0 * factor) < 0.0001;
      } catch (damageError) {
        checks['淬炼一级按比例增伤'] = false;
        notes['伤害未测'] = String(damageError);
      }
      p.getInventory().clearContent();
    } catch (err) {
      error = String(err);
      console.error('[场景T6] ' + err);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
