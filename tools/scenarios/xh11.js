// PHASES: setup,wait:2,run,wait:8,allow,wait:8,verify
// 预设阶位、材料和血量仅为准备。使用走玩家原生右键/攻击/收包与自然施法tick。
var XH11 = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var server = ctx.source.server, world = server.overworld();
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var checks = {}, notes = {}, error = '';
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Slot = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
      var Empty = Java.loadClass('net.minecraft.world.item.ItemStack').EMPTY;
      var sp = world.getSharedSpawnPos(), x = sp.x + 8, y = 220, z = sp.z + 8;

      function stage(p, value) {
        p.persistentData.putLong('ld_growth_retained_xp', LDLevel.requiredXp(10));
        p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        var record = new NBT();
        record.putInt('version', LDLevel.cfg.civilization.version);
        record.putInt('stage', value); record.putInt('verified_max', 1);
        p.persistentData.put('ld_civilization', record);
      }
      function place(p, id, hand) {
        p.setItemInHand(hand, Item.of(id));
        var BP = Java.loadClass('net.minecraft.core.BlockPos');
        var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
        var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
        var Dir = Java.loadClass('net.minecraft.core.Direction');
        world.getBlock(x, y, z).set('minecraft:air');
        return String(p.gameMode.useItemOn(p, world, p.getItemInHand(hand), hand,
          new Hit(new Vec(x + 0.5, y, z + 0.5), Dir.UP, new BP(x, y - 1, z), false)));
      }
      function wear(p, hand) {
        p.setItemSlot(Slot.CHEST, Empty);
        p.setItemInHand(hand, Item.of('minecraft:diamond_chestplate'));
        return String(p.gameMode.useItem(p, world, p.getItemInHand(hand), hand));
      }
      function attack(p) {
        var mob = world.createEntity('minecraft:zombie');
        mob.setPos(x + 1, y, z); mob.setNoAi(true); mob.setNoGravity(true);
        world.addFreshEntity(mob);
        var before = Number(mob.getHealth());
        p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_sword'));
        p.resetAttackStrengthTicker(); p.attack(mob);
        var after = Number(mob.getHealth()); mob.discard();
        return {before: before, after: after};
      }
      function sendArs(p) {
        var buf = p.connection.getConnection().channel().alloc().buffer();
        var RegistryBuf = Java.loadClass('net.minecraft.network.RegistryFriendlyByteBuf');
        var rb = new RegistryBuf(buf, server.registryAccess());
        rb.writeInt(0); rb.writeFloat(0); rb.writeFloat(0); rb.writeEnum(Hand.MAIN_HAND); rb.writeBoolean(false);
        var Packet = Java.loadClass('com.hollingsworth.arsnouveau.common.network.PacketCastSpell');
        try { new Packet(rb).onServerReceived(server, p); } finally { buf.release(); }
      }
      function scroll(p) {
        var stack = Item.of('irons_spellbooks:scroll');
        var Registry = Java.loadClass('io.redspace.ironsspellbooks.api.registry.SpellRegistry');
        Java.loadClass('io.redspace.ironsspellbooks.api.spells.ISpellContainer')
          .createScrollContainer(Registry.getSpell('irons_spellbooks:heal'), 1, stack);
        p.setItemInHand(Hand.MAIN_HAND, stack);
        return String(p.gameMode.useItem(p, world, p.getMainHandItem(), Hand.MAIN_HAND));
      }
      try {
        if (phase === 'setup') {
          world.setChunkForced(x >> 4, z >> 4, true);
          world.getBlock(x, y - 1, z).set('minecraft:stone');
          checks['隔离场地准备'] = true;
        } else if (phase === 'run') {
          XH11.carrier = LDTest.online(server, {stayInWorld: true});
          var p = LDTest.player(server, 'LDXH11');
          p.connection = XH11.carrier.connection; p.setPos(x + 2.5, y, z + 0.5);
          world.addNewPlayer(p); XH11.p = p;
          stage(p, 0);
          checks['Lv10缺真实晋升仍为安身'] = LDLevel.stage(p) === 0;
          place(p, 'create:mechanical_press', Hand.MAIN_HAND);
          checks['安身主手放压板被拒且不吞物'] = String(world.getBlock(x, y, z).id) === 'minecraft:air' && p.getMainHandItem().getCount() === 1;
          p.setItemInHand(Hand.MAIN_HAND, Empty);
          place(p, 'create:mechanical_press', Hand.OFF_HAND);
          checks['安身副手放压板被拒且不吞物'] = String(world.getBlock(x, y, z).id) === 'minecraft:air' && p.getOffhandItem().getCount() === 1;
          wear(p, Hand.MAIN_HAND);
          checks['安身手持穿戴被拒且保留胸甲'] = p.getItemBySlot(Slot.CHEST).isEmpty() && p.getMainHandItem().getCount() === 1;
          var deniedAttack = attack(p);
          checks['安身钻石剑真实攻击无伤害'] = deniedAttack.after === deniedAttack.before;
          notes['安身攻击血量'] = deniedAttack;
          place(p, 'create:shaft', Hand.MAIN_HAND);
          checks['安身原料传动杆仍可真实放置'] = String(world.getBlock(x, y, z).id) === 'create:shaft';
          stage(p, 1); place(p, 'create:mechanical_press', Hand.MAIN_HAND);
          checks['开拓预设阶位同压板可放'] = String(world.getBlock(x, y, z).id) === 'create:mechanical_press';
          wear(p, Hand.MAIN_HAND);
          checks['开拓同胸甲可真实穿戴'] = String(p.getItemBySlot(Slot.CHEST).id) === 'minecraft:diamond_chestplate';
          var allowedAttack = attack(p);
          checks['开拓同钻石剑真实攻击有伤害'] = allowedAttack.after < allowedAttack.before;
          notes['开拓攻击血量'] = allowedAttack;
          p.setItemSlot(Slot.CHEST, Empty); stage(p, 0);
          var Spell = Java.loadClass('com.hollingsworth.arsnouveau.api.spell.Spell');
          var parts = new (Java.loadClass('java.util.ArrayList'))();
          parts.add(Java.loadClass('com.hollingsworth.arsnouveau.common.spell.method.MethodSelf').INSTANCE);
          parts.add(Java.loadClass('com.hollingsworth.arsnouveau.common.spell.effect.EffectHeal').INSTANCE);
          var spell = new Spell().setRecipe(parts), book = Item.of('ars_nouveau:archmage_spell_book');
          book.getItem().getSpellCaster(book).setSpell(spell).saveToStack(book);
          XH11.book = book;
          p.setItemInHand(Hand.MAIN_HAND, book); p.setHealth(1);
          XH11.arsMana = Java.loadClass('com.hollingsworth.arsnouveau.setup.registry.CapabilityRegistry').getMana(p);
          XH11.arsMana.setMaxMana(1000); XH11.arsMana.setMana(1000);
          sendArs(p);
          notes['Ars拒绝观测'] = {hp: Number(p.getHealth()), mana: Number(XH11.arsMana.getCurrentMana()),
            parts: String(spell.serializeRecipe())};
          checks['安身Ars收包治疗被拒且不扣魔力'] = p.getHealth() === 1 && XH11.arsMana.getCurrentMana() === 1000;
          XH11.ironMana = Java.loadClass('io.redspace.ironsspellbooks.api.magic.MagicData').getPlayerMagicData(p);
          XH11.ironMana.setMana(100);
          notes['安身卷轴右键'] = scroll(p);
        } else if (phase === 'allow') {
          var p = XH11.p;
          checks['安身卷轴跨tick无治疗不消耗'] = p.getHealth() === 1 && p.getMainHandItem().getCount() === 1 && !XH11.ironMana.isCasting();
          stage(p, 1); p.setItemInHand(Hand.MAIN_HAND, XH11.book);
          XH11.arsMana.setMana(1000); sendArs(p);
          checks['开拓Ars同收包治疗且扣魔力'] = p.getHealth() > 1 && XH11.arsMana.getCurrentMana() < 1000;
          p.setHealth(1); notes['开拓卷轴右键'] = scroll(p);
        } else if (phase === 'verify') {
          var p = XH11.p;
          checks['开拓同卷轴自然tick完成治疗和消耗'] = p.getHealth() > 1 && p.getMainHandItem().isEmpty() && !XH11.ironMana.isCasting();
          stage(p, 0); wear(p, Hand.OFF_HAND);
          checks['有效阶位降回安身副手穿戴再被拒'] = p.getItemBySlot(Slot.CHEST).isEmpty() && p.getOffhandItem().getCount() === 1;
          stage(p, 1); wear(p, Hand.OFF_HAND);
          checks['恢复开拓副手同物可穿'] = String(p.getItemBySlot(Slot.CHEST).id) === 'minecraft:diamond_chestplate';
          // 先移出借连接的生存夹具，再让真实登录玩家重连。
          world.removePlayerImmediately(p, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED);
          XH11.p = null;
          var q = XH11.carrier; stage(q, 0);
          q.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_chestplate'));
          q = LDTest.relogin(server, q); XH11.carrier = q;
          checks['真实重登保留未晋升阶位和持有胸甲'] = LDLevel.stage(q) === 0 && String(q.getMainHandItem().id) === 'minecraft:diamond_chestplate';
          wear(q, Hand.MAIN_HAND);
          checks['真实重登后手持穿戴仍受限'] = q.getItemBySlot(Slot.CHEST).isEmpty();
          notes['边界'] = '只证名单中这些使用端入口。背包换装、已穿效果、其他法术、共享持续生产、区域原生隔离及真实晋升均未测。';
        }
      } catch (err) { error = String(err); }
      if (phase === 'verify' || error) {
        if (XH11.p) world.removePlayerImmediately(XH11.p, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED);
        LDTest.cleanup(server);
        world.getBlock(x, y, z).set('minecraft:air');
        world.getBlock(x, y - 1, z).set('minecraft:air');
        world.setChunkForced(x >> 4, z >> 4, false);
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
