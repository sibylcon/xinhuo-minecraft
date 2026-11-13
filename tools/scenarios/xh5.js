// PHASES: setup,wait:3,cast,wait:8,check,wait:2,finish
// 隔离准备原料与旧档，真实取合成结果、破坏、右键卷轴、Ars服务端收包。
var LDXH5 = {checks: {}, notes: {}, listeners: [], worldPlayers: []};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, world = server.overworld(), checks = LDXH5.checks, notes = LDXH5.notes;
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag'), Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Pos = Java.loadClass('net.minecraft.core.BlockPos'), Mode = Java.loadClass('net.minecraft.world.level.GameType');
      var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
      function run(name, fn) { try { fn(); } catch (err) { checks[name] = false; notes[name] = String(err); } }
      function xp(p, cat) { return Number(LDSkills.experience(cat).getTotal(p)); }
      function balance(p) { return LDShop.balance(LDShop.snapshot(p)); }
      function fresh(name) {
        var p = LDTest.player(server, name); p.setGameMode(Mode.SURVIVAL); p.initInventoryMenu();
        LDLevel.refresh(p); LDSkillFeedback.check(p); return p;
      }
      function attr(p, attribute, id) {
        var inst = p.getAttribute(Reg.ATTRIBUTE.getHolder(RL.parse(attribute)).get());
        var mod = inst.getModifier(RL.parse(id)); return mod ? Number(mod.amount()) : 0;
      }
      function lore(stack) {
        var out = [], v = stack.get(Java.loadClass('net.minecraft.core.component.DataComponents').LORE);
        if (v) v.lines().forEach(line => out.push(String(line.getString()))); return out;
      }
      function arsPacket(p) {
        var buf = p.connection.getConnection().channel().alloc().buffer();
        var data = new (Java.loadClass('net.minecraft.network.RegistryFriendlyByteBuf'))(buf, server.registryAccess());
        data.writeInt(0); data.writeFloat(0); data.writeFloat(0); data.writeEnum(Hand.MAIN_HAND); data.writeBoolean(false);
        try { new (Java.loadClass('com.hollingsworth.arsnouveau.common.network.PacketCastSpell'))(data).onServerReceived(server, p); }
        finally { buf.release(); }
      }
      try {
        if (phase === 'setup') {
          run('真实双次重登迁移', () => {
            var p = LDTest.online(server, {stayInWorld: true}); p.initInventoryMenu();
            p.persistentData.remove('liandong_skill_version'); p.persistentData.remove('liandong_skill_split');
            p.persistentData.remove('liandong_skill_reward_levels');
            LDSkills.experience('arcane').setTotal(p, 1255); LDSkills.experience('sorcery').setTotal(p, 11); LDSkills.experience('spellcraft').setTotal(p, 13);
            var Mod = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier');
            var Op = Java.loadClass('net.minecraft.world.entity.ai.attributes.AttributeModifier$Operation');
            LDSkills.cfg.arcane_migration.modifiers.forEach(row => {
              p.getAttribute(Reg.ATTRIBUTE.getHolder(RL.parse(row.attr)).get()).addOrReplacePermanentModifier(new Mod(RL.parse(row.id), 1, Op.ADD_VALUE));
            });
            var before = balance(p); p = LDTest.relogin(server, p); var first = xp(p, 'sorcery') + xp(p, 'spellcraft');
            p = LDTest.relogin(server, p); LDXH5.carrier = p;
            checks['旧奇数经验及已存双系经验总额守恒'] = first === 1279 && xp(p, 'sorcery') === 638 && xp(p, 'spellcraft') === 641 && xp(p, 'arcane') === 0;
            checks['两次真实重登无重复经验或铜币'] = xp(p, 'sorcery') + xp(p, 'spellcraft') === 1279 && balance(p) === before;
            checks['旧奥术两项属性无残留'] = LDSkills.cfg.arcane_migration.modifiers.every(row => attr(p, row.attr, row.id) === 0);
            var price = LDLevel.cfg.sources.skills.levels;
            var oldLevel = p.persistentData.getCompound('liandong_skill_split').getInt('old_level');
            checks['拆分前后综合技能贡献守恒'] = LDLevel.directions(p).magic.xp === price.slice(0, oldLevel).reduce((a, b) => a + b, 0);
            var retained = xp(p, 'sorcery') + xp(p, 'spellcraft'), plan = p.persistentData.getCompound('liandong_skill_split');
            p.persistentData.remove('liandong_skill_version'); plan.putBoolean('completed', false); p.persistentData.put('liandong_skill_split', plan);
            LDSkills.experience('sorcery').setTotal(p, 1); LDSkills.migrate(p);
            checks['中断重入使用绝对目标不重复分配'] = xp(p, 'sorcery') + xp(p, 'spellcraft') === retained && balance(p) === before;
            notes['迁移'] = {old: 1255, preexisting: 24, sorcery: xp(p, 'sorcery'), spellcraft: xp(p, 'spellcraft'), credit: LDSkills.splitCredit(p, price)};
          });
          run('真实手工生产', () => {
            var p = fresh('LDXH5Craft'), sp = world.getSharedSpawnPos(), pos = new Pos(sp.x + 5, 220, sp.z + 5);
            world.getBlock(pos.x, pos.y, pos.z).set('minecraft:crafting_table');
            var Menu = Java.loadClass('net.minecraft.world.inventory.CraftingMenu');
            var Access = Java.loadClass('net.minecraft.world.inventory.ContainerLevelAccess');
            p.containerMenu = new Menu(37, p.getInventory(), Access.create(world, pos));
            p.containerMenu.getSlot(1).set(Item.of('create:shaft'));
            p.containerMenu.getSlot(2).set(Item.of('minecraft:oak_planks'));
            p.containerMenu.getSlot(3).set(Item.of('minecraft:oak_planks'));
            var result = String(p.containerMenu.getSlot(0).getItem().id), before = xp(p, 'engineering');
            p.containerMenu.clicked(0, 0, Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP, p);
            checks['真实取合成结果得大齿轮并加工程经验'] = result === 'create:large_cogwheel' && String(p.containerMenu.getCarried().id) === result && xp(p, 'engineering') === before + 6;
            p.doCloseContainer();
            notes['生产'] = {result: result, xp: xp(p, 'engineering') - before, boundary: '给予原料仅准备，原生合成菜单真实取走产物；不签发研究凭证'};
          });
          run('真实采矿', () => {
            var p = fresh('LDXH5Mine'), sp = world.getSharedSpawnPos(), pos = new Pos(sp.x + 7, 220, sp.z + 5);
            p.teleportTo(pos.x + 0.5, pos.y, pos.z + 2.5); p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_pickaxe'));
            world.getBlock(pos.x, pos.y, pos.z).set('minecraft:iron_ore'); var before = xp(p, 'mining');
            checks['真实破坏天然矿石加本系经验'] = p.gameMode.destroyBlock(pos) && xp(p, 'mining') === before + 10;
          });
          run('订单分类与技能上限', () => {
            checks['旧法术订单键保留且交易端识别新两系'] = String(LDShop.category('spellcraft').getId()) === 'liandong:spellcraft' && String(LDShop.category('sorcery').getId()) === 'liandong:sorcery' && LDShop.cfg.orders.bulk_magiccloth.skill === 'spellcraft';
            var p = fresh('LDXH5Caps'); LDSkills.experience('mining').setLevel(p, 60); LDSkillFeedback.check(p);
            checks['采矿60上限一阶收益仅10级'] = LDSkills.info(p, 'mining').max && LDSkills.effectiveLevel(p, 'mining') === 10 && Math.abs(attr(p, 'apothic_attributes:mining_speed', 'liandong:skill_mining_l0') - 0.2) < 0.000001;
            var civ = p.persistentData.getCompound('ld_civilization'); civ.putInt('stage', 1); civ.putInt('verified_max', 1); p.persistentData.put('ld_civilization', civ);
            LDSkillFeedback.check(p);
            checks['预设有效二阶收益升至20且不超预算'] = LDLevel.stage(p) === 1 && LDSkills.effectiveLevel(p, 'mining') === 20 && Math.abs(attr(p, 'apothic_attributes:mining_speed', 'liandong:skill_mining_l0') - 0.4) < 0.000001;
            var money = balance(p); civ.putInt('stage', 0); p.persistentData.put('ld_civilization', civ); LDSkillFeedback.check(p);
            civ.putInt('stage', 1); p.persistentData.put('ld_civilization', civ); LDSkillFeedback.check(p);
            checks['降阶恢复同档奖励不重发'] = balance(p) === money;
            checks['两系各有自身属性及五级里程碑'] = ['sorcery', 'spellcraft'].every(cat => LDSkills.bonus(cat, 5).every(b => b.value > 0)) && LDSkills.info(p, 'fishing').limit === 50;
          });
          run('真实卷轴取消准备', () => {
            var p = fresh('LDXH5Spell'); p.connection = LDXH5.carrier.connection; world.addNewPlayer(p); LDXH5.worldPlayers.push(p);
            var data = Java.loadClass('io.redspace.ironsspellbooks.api.magic.MagicData').getPlayerMagicData(p);
            data.setMana(100); p.setHealth(1); var scroll = Item.of('irons_spellbooks:scroll');
            Java.loadClass('io.redspace.ironsspellbooks.api.spells.ISpellContainer').createScrollContainer(Java.loadClass('io.redspace.ironsspellbooks.api.registry.SpellRegistry').getSpell('irons_spellbooks:heal'), 1, scroll);
            p.setItemInHand(Hand.MAIN_HAND, scroll); LDXH5.iron = p; LDXH5.ironData = data; LDXH5.cancel = true;
            var listener = new (Java.loadClass('java.util.function.Consumer'))({accept: function(ev) { if (ev.getEntity() === p && LDXH5.cancel) ev.setCanceled(true); }});
            bus.addListener(Java.loadClass('net.neoforged.bus.api.EventPriority').HIGHEST, Java.loadClass('io.redspace.ironsspellbooks.api.events.SpellPreCastEvent'), listener); LDXH5.listeners.push(listener);
            p.gameMode.useItem(p, world, p.getMainHandItem(), Hand.MAIN_HAND);
          });
        } else if (phase === 'cast') {
          run('卷轴跨tick取消与放行', () => {
            var p = LDXH5.iron;
            checks['铁魔法取消后无效果资源变化或经验'] = p.getHealth() === 1 && LDXH5.ironData.getMana() === 100 && p.getMainHandItem().getCount() === 1 && xp(p, 'spellcraft') === 0 && xp(p, 'sorcery') === 0;
            LDXH5.cancel = false; p.gameMode.useItem(p, world, p.getMainHandItem(), Hand.MAIN_HAND);
          });
        } else if (phase === 'check') {
          run('铁魔法原生完成', () => {
            var p = LDXH5.iron;
            checks['铁魔法真实治疗消耗卷轴只加法术4'] = p.getHealth() > 1 && p.getMainHandItem().isEmpty() && xp(p, 'spellcraft') === 4 && xp(p, 'sorcery') === 0;
            notes['铁魔法'] = {health: p.getHealth(), spellcraft: xp(p, 'spellcraft'), sorcery: xp(p, 'sorcery')};
          });
          run('Ars原生收包施法', () => {
            var p = LDXH5.iron; p.setHealth(1);
            var list = new (Java.loadClass('java.util.ArrayList'))(); list.add(Java.loadClass('com.hollingsworth.arsnouveau.common.spell.method.MethodSelf').INSTANCE); list.add(Java.loadClass('com.hollingsworth.arsnouveau.common.spell.effect.EffectHeal').INSTANCE);
            var spell = new (Java.loadClass('com.hollingsworth.arsnouveau.api.spell.Spell'))().setRecipe(list);
            var book = Item.of('ars_nouveau:novice_spell_book'); book.getItem().getSpellCaster(book).setSpell(spell).saveToStack(book); p.setItemInHand(Hand.MAIN_HAND, book);
            var mana = Java.loadClass('com.hollingsworth.arsnouveau.setup.registry.CapabilityRegistry').getMana(p); mana.setMaxMana(1000); mana.setMana(1000);
            arsPacket(p); LDXH5.arsMana = mana;
            checks['魔艺收包自我治疗真实生效并耗蓝'] = p.getHealth() > 1 && mana.getCurrentMana() === 940;
            // 两系同tick入口只验证冷却分账，不冒称额外真实施法。
            checks['两系冷却独立且同系重复被挡'] = LDArcane.gain(p, 'spellcraft') === 4 && LDArcane.gain(p, 'spellcraft') === 0;
          });
          run('菜单真实槽位', () => {
            var p = LDXH5.carrier; LDGui.open(p, 'skills'); var names = [];
            for (var y = 0; y < 6; y++) for (var x = 0; x < 9; x++) names.push(String(p.containerMenu.data.getSlot(x, y).getItem().getHoverName().getString()));
            checks['八技能各占可见槽位且旧奥术退出'] = Object.keys(LDSkills.cfg.cats).every(cat => names.some(name => name.indexOf(LDSkills.cfg.cats[cat].name + ' Lv.') >= 0)) && !names.some(name => name.indexOf('奥术') >= 0); p.doCloseContainer();
            p.persistentData.putLong('ld_growth_xp', LDLevel.maxXp()); LDGui.open(p, 'profile'); var text = lore(p.containerMenu.data.getSlot(4, 1).getItem()).join('\n'); p.doCloseContainer();
            checks['满级菜单准确且无内部卡号'] = text.indexOf('等级奖励已全部解锁') >= 0 && text.indexOf('后续等级继续') < 0 && text.indexOf('XH7') < 0;
            notes['菜单'] = text;
          });
        } else if (phase === 'finish') {
          run('两系跨tick记账与清理', () => {
            var p = LDXH5.iron; checks['魔艺跨tick只加本系4经验'] = xp(p, 'sorcery') === 4 && xp(p, 'spellcraft') === 8;
            var fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').getMinecraft(world);
            checks['假玩家两系经验入口均拒绝'] = LDArcane.gain(fake, 'sorcery') === 0 && LDArcane.gain(fake, 'spellcraft') === 0;
          });
          LDXH5.listeners.forEach(listener => bus.unregister(listener)); LDXH5.worldPlayers.forEach(p => world.removePlayerImmediately(p, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').DISCARDED));
          notes['清理'] = LDTest.cleanup(server);
        }
      } catch (err) { checks['场景流程'] = false; notes['场景异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: ''}); return 1;
    })
)));
