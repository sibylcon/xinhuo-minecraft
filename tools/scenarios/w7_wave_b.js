// PHASES: setup,wait:2,run,wait:3,finish
// W7/W6 隔离短测（全真实交互）：盔甲槽真实穿戴拦截与强穿脱甲、右键地面开 Boss Rush 门拦截/放行、
// 全阶图书管理员附魔书洗书拦截、主城百货绿宝石双向兑换、/ec 与非橡木蜂巢拦截、真喝茶抗毒、寒域内衬与批量配方核验。
var W7WaveB = {p:null, carrier:null, hunt:null, floor:null};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var UUID = Java.loadClass('java.util.UUID');
      var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var ES = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
      var AABB = Java.loadClass('net.minecraft.world.phys.AABB');
      var GatewayEntity = Java.loadClass('dev.shadowsoffire.gateways.entity.GatewayEntity');
      var EquipmentAccess = Java.loadClass('cn.xinhuo.compat.EquipmentAccess');

      function req(name, ok) { checks[name] = !!ok; if (!ok) throw Error('断言失败: ' + name); }
      function stage(p, value, level) {
        p.persistentData.putInt('ld_growth_version', LDLevel.cfg.growth.version);
        p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
        p.persistentData.putLong('ld_growth_retained_xp', LDLevel.requiredXp(level));
        var civ = p.persistentData.getCompound('ld_civilization');
        civ.putInt('version', LDLevel.cfg.civilization.version);
        civ.putInt('stage', value); civ.putInt('verified_max', value);
        p.persistentData.put('ld_civilization', civ);
        LDLevel.refresh(p);
      }
      function world(id) { var out = null; server.getAllLevels().forEach(lv => { if (String(lv.dimension) === id) out = lv; }); return out; }
      function useAt(p, level, pos, item) {
        p.setItemInHand(Hand.MAIN_HAND, item || Item.empty);
        return String(p.gameMode.useItemOn(p, level, p.getMainHandItem(), Hand.MAIN_HAND,
          new Hit(new Vec3(pos.x + 0.5, pos.y + 0.5, pos.z + 0.5), Dir.UP, pos, false)));
      }
      function findChestSlot(p) {
        for (var i = 0; i < p.inventoryMenu.slots.size(); i++) {
          var s = p.inventoryMenu.slots.get(i);
          if (s.mayPlace(Item.of('minecraft:iron_chestplate')) && !s.mayPlace(Item.of('minecraft:stick'))) return s;
        }
        return null;
      }

      try {
        if (phase === 'setup') {
          var carrier = LDTest.online(server, {stayInWorld:true, tickConnection:true});
          var conn = carrier.connection.getConnection(); server.getPlayerList().remove(carrier);
          var profile = new GP(UUID.fromString('f0b0d3a1-7d8a-4b3e-9e21-3d4b2d6c3f02'), 'W7WaveB');
          var p = LDTest.player(server, 'W7WaveB', profile);
          p.persistentData.putBoolean('ld_hub_seen', true);
          server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(profile, false));
          p.persistentData.putBoolean('ld_hub_seen', true);
          p.setGameMode(GameType.SURVIVAL);
          stage(p, 9, 250);
          var hunt = world('liandong:hunting');
          if (!hunt) throw Error('猎场维度未加载');
          hunt.setChunkForced(-7, 6, true);
          hunt.setChunkForced(-6, 6, true);
          for (var px = -102; px <= -94; px++) for (var pz = 96; pz <= 104; pz++) {
            hunt.setBlockAndUpdate(new Pos(px, 80, pz), Blocks.STONE.defaultBlockState());
            for (var py = 81; py <= 90; py++) hunt.setBlockAndUpdate(new Pos(px, py, pz), Blocks.AIR.defaultBlockState());
          }
          var floor = new Pos(-98, 80, 100);
          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](hunt, -100.5, 81, 100.5, 0, 0);
          W7WaveB.p = p; W7WaveB.carrier = carrier; W7WaveB.hunt = hunt; W7WaveB.floor = floor;
          req('W7 隔离玩家与猎场场地就绪', Number(LDLevel.stage(p)) === 9 && String(p.serverLevel().dimension) === 'liandong:hunting');
        } else if (phase === 'run') {
          var p = W7WaveB.p, hunt = W7WaveB.hunt, floor = W7WaveB.floor;
          req('W7 脚本入口全部加载', typeof XHWorldRules === 'object' && typeof XHAntidote === 'object' &&
            typeof XHMaid === 'object' && typeof XHEpochRush === 'object');

          // 1. 真实 ArmorSlot 穿戴拦截 + 强行穿戴自动脱下退包
          var chestSlot = findChestSlot(p);
          req('W7 定位原生胸甲 ArmorSlot', !!chestSlot);
          stage(p, 0, 1);
          req('W7 零阶锇甲 ArmorSlot 真实拒穿', !chestSlot.mayPlace(Item.of('mekanismtools:osmium_chestplate')));
          req('W7 零阶元素法袍 ArmorSlot 真实拒穿', !chestSlot.mayPlace(Item.of('ars_elemental:fire_robes')));
          req('W7 零阶能源甲 ArmorSlot 真实拒穿', !chestSlot.mayPlace(Item.of('mekanism:mekasuit_bodyarmor')));
          p.getInventory().clearContent();
          p.setItemSlot(ES.CHEST, Item.of('mekanismtools:osmium_chestplate'));
          EquipmentAccess.reconcile(p);
          req('W7 零阶强穿锇甲自动脱下并退回背包', p.getItemBySlot(ES.CHEST).isEmpty() &&
            String(p.getInventory().getItem(0).id) === 'mekanismtools:osmium_chestplate');
          p.getInventory().clearContent();

          stage(p, 2, 20);
          req('W7 三阶锇甲 ArmorSlot 真实放行', chestSlot.mayPlace(Item.of('mekanismtools:osmium_chestplate')));
          stage(p, 3, 40);
          req('W7 四阶元素法袍 ArmorSlot 真实放行', chestSlot.mayPlace(Item.of('ars_elemental:fire_robes')));
          stage(p, 8, 180);
          req('W7 九阶能源甲 ArmorSlot 真实放行', chestSlot.mayPlace(Item.of('mekanism:mekasuit_bodyarmor')));

          // 2. 猎场放石碑 & /rtp & /ec & 蜂巢 & 原木未误锁
          var NeoForgeBus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
          var CommandEvent = Java.loadClass('net.neoforged.neoforge.event.CommandEvent');
          var dispatcher = server.getCommands().getDispatcher();

          stage(p, 0, 1);
          p.doCloseContainer();
          var parse0 = dispatcher.parse('enderchest', p.createCommandSourceStack());
          var ev0 = new CommandEvent(parse0);
          NeoForgeBus.post(ev0);
          var parseEc0 = dispatcher.parse('ec', p.createCommandSourceStack());
          var evEc0 = new CommandEvent(parseEc0);
          NeoForgeBus.post(evEc0);
          server.getCommands().performPrefixedCommand(p.createCommandSourceStack(), 'enderchest');
          var menu0 = p.containerMenu === p.inventoryMenu;
          notes.ec0 = {canceled: !!ev0.isCanceled(), canceledEc: !!evEc0.isCanceled(), menuClosed: menu0};
          req('W7 零阶 /enderchest 与 /ec 被拦未打开末影箱', ev0.isCanceled() && evEc0.isCanceled() && menu0);

          stage(p, 2, 20);
          var parse2 = dispatcher.parse('enderchest', p.createCommandSourceStack());
          var ev2 = new CommandEvent(parse2);
          NeoForgeBus.post(ev2);
          var exec2 = -1, execErr = '';
          try { exec2 = Number(dispatcher.execute(parse2)); } catch (err2) { execErr = String(err2); }
          var menu2 = p.containerMenu !== p.inventoryMenu;
          var menuStr = String(p.containerMenu);
          p.doCloseContainer();
          server.getCommands().performPrefixedCommand(p.createCommandSourceStack(), 'enderchest');
          var perf2Menu = p.containerMenu !== p.inventoryMenu;
          notes.ec2 = {
            hasCmd: !!dispatcher.getRoot().getChild('enderchest'),
            stageNow: Number(LDLevel.stage(p)),
            allowed2: !!LDAccess.allowed(p, 2),
            canceled2: !!ev2.isCanceled(),
            exec2: exec2,
            execErr: execErr,
            menuOpened: menu2,
            perf2Menu: perf2Menu,
            menuClass: menuStr
          };
          req('W7 三阶 /enderchest 放行且真实打开末影箱', !ev2.isCanceled() && exec2 === 1 && menu2);
          p.doCloseContainer();

          stage(p, 0, 1);
          useAt(p, hunt, floor, Item.of('productivebees:advanced_birch_beehive', 1));
          req('W7 零阶非橡木高级蜂巢真实右键放不出来', String(hunt.getBlock(floor.x, floor.y + 1, floor.z).id) === 'minecraft:air');
          useAt(p, hunt, floor, Item.of('ars_nouveau:green_archwood_log', 1));
          req('W7 野外绿苍穹原木零阶可正常放置', String(hunt.getBlock(floor.x, floor.y + 1, floor.z).id) === 'ars_nouveau:green_archwood_log');
          hunt.setBlockAndUpdate(floor.above(), Blocks.AIR.defaultBlockState());

          stage(p, 9, 250);
          var before = String(p.blockPosition());
          p.getInventory().setItem(0, Item.of('waystones:waystone', 1));
          useAt(p, hunt, floor, p.getInventory().getItem(0));
          req('W7 猎场放置石碑被拦截', String(hunt.getBlock(floor.x, floor.y + 1, floor.z).id) === 'minecraft:air' &&
            String(p.blockPosition()) === before);
          var rtpBefore = String(p.blockPosition());
          server.getCommands().performPrefixedCommand(p.createCommandSourceStack(), 'rtp');
          req('W7 猎场 /rtp 被拦且玩家未跳走', String(p.blockPosition()) === rtpBefore);

          // 3. Boss Rush 珍珠真实右键地面方块开门拦截与十阶放行
          var Registry = Java.loadClass('dev.shadowsoffire.gateways.gate.GatewayRegistry').INSTANCE;
          var Pearl = Java.loadClass('dev.shadowsoffire.gateways.item.GatePearlItem');
          var pearl = Item.of('gateways:gate_pearl');
          Pearl.setGate(pearl, Registry.holder(RL.parse('liandong:epoch_rush_normal')));
          var area = new AABB(floor.x - 16, floor.y - 8, floor.z - 16, floor.x + 16, floor.y + 16, floor.z + 16);

          stage(p, 0, 1);
          useAt(p, hunt, floor, pearl);
          var g0 = hunt.getEntitiesOfClass(GatewayEntity, area);
          req('W7 零阶右键地面开启 Boss Rush 被真拦截', g0.size() === 0);

          stage(p, 8, 180);
          useAt(p, hunt, floor, pearl);
          var g8 = hunt.getEntitiesOfClass(GatewayEntity, area);
          req('W7 九阶右键地面开启 Boss Rush 仍被拦截', g8.size() === 0);

          stage(p, 9, 250);
          useAt(p, hunt, floor, pearl);
          var g9 = hunt.getEntitiesOfClass(GatewayEntity, area);
          notes.epochGatesSpawned = g9.size();
          var gateNamed = g9.size() === 1 && String(g9.get(0).getCustomName() ? g9.get(0).getCustomName().getString() : '') === '初纪 · 烬火余响';
          g9.forEach(gw => gw.discard());
          req('W7 十阶右键地面真实开启 Boss Rush 并命名', gateNamed);

          // 4. 村民全阶附魔书治理 + 主城百货绿宝石双向兑换
          var VillagerProf = Java.loadClass('net.minecraft.world.entity.npc.VillagerProfession');
          var EnchantHelper = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
          var EnchantTags = Java.loadClass('net.minecraft.tags.EnchantmentTags');
          var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
          var enchReg = server.registryAccess().registryOrThrow(Registries.ENCHANTMENT);
          var treasureSet = enchReg.getTag(EnchantTags.TREASURE).orElse(null);
          var doubleSet = enchReg.getTag(EnchantTags.DOUBLE_TRADE_PRICE).orElse(null);
          var lv1Bad = 0, lv1Books = 0, lv4Books = 0, lv4Over = 0;
          for (var r1 = 0; r1 < 25; r1++) {
            var v1 = hunt.createEntity('minecraft:villager');
            v1.setVillagerData(v1.getVillagerData().setProfession(VillagerProf.LIBRARIAN).setLevel(1));
            var offers1 = v1.getOffers();
            for (var oi = 0; oi < offers1.size(); oi++) {
              var res1 = offers1.get(oi).getResult();
              var ench1 = EnchantHelper.getEnchantmentsForCrafting(res1);
              if (ench1.isEmpty()) continue;
              lv1Books++;
              var ks1 = ench1.keySet().iterator();
              while (ks1.hasNext()) {
                var h1 = ks1.next();
                var lv = Number(ench1.getLevel(h1));
                var tr = !!treasureSet && treasureSet.contains(h1);
                var dp = !!doubleSet && doubleSet.contains(h1);
                if (lv > 1 || tr || dp) lv1Bad++;
              }
            }
          }
          for (var r4 = 0; r4 < 25; r4++) {
            var v4 = hunt.createEntity('minecraft:villager');
            v4.setVillagerData(v4.getVillagerData().setProfession(VillagerProf.LIBRARIAN).setLevel(4));
            var offers4 = v4.getOffers();
            for (var oj = 0; oj < offers4.size(); oj++) {
              var res4 = offers4.get(oj).getResult();
              var ench4 = EnchantHelper.getEnchantmentsForCrafting(res4);
              if (ench4.isEmpty()) continue;
              lv4Books++;
              var ks4 = ench4.keySet().iterator();
              while (ks4.hasNext()) {
                var h4 = ks4.next();
                if (Number(ench4.getLevel(h4)) > 4) lv4Over++;
              }
            }
          }
          notes.villager = {lv1Books:lv1Books, lv1Bad:lv1Bad, lv4Books:lv4Books, lv4Over:lv4Over};
          req('W7 图书管理员 1 级绝不出宝藏或 Lv2+ 附魔书', lv1Books > 0 && lv1Bad === 0);
          req('W7 图书管理员 4 级封顶不超过 Lv4', lv4Books > 0 && lv4Over === 0);

          p.getInventory().clearContent();
          p.getInventory().add(Item.of('lightmanscurrency:coin_copper', 20));
          LDShop.transact(server, p, 'sysbuy', 'emerald');
          var boughtEm = p.getInventory().countItem(Item.of('minecraft:emerald').getItem());
          p.getInventory().clearContent();
          p.getInventory().add(Item.of('minecraft:emerald', 4));
          LDShop.transact(server, p, 'syssell', 'emerald');
          var soldCopper = p.getInventory().countItem(Item.of('lightmanscurrency:coin_copper').getItem());
          req('W7 主城百货铜币↔绿宝石双向兑换成交', boughtEm === 1 && soldCopper >= 4);

          // 5. W6 真喝茶触发抗毒（run 右键起饮，交由真实服务端 wait:3 自然 tick 饮毕，finish 核验）+ 寒域内衬 + 批量配方核验
          var Effects = Java.loadClass('net.minecraft.world.effect.MobEffects');
          var Effect = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
          p.removeAllEffects();
          p.getFoodData().setFoodLevel(10);
          p.addEffect(new Effect(Effects.POISON, 400, 1, false, false, false));
          var tea = Item.of('herbalbrews:green_tea', 1);
          p.setItemInHand(Hand.MAIN_HAND, tea);
          var useRes = String(p.gameMode.useItem(p, hunt, p.getMainHandItem(), Hand.MAIN_HAND));
          var started = p.isUsingItem();
          notes.teaStart = {useRes:useRes, started:started, tickBefore:Number(p.tickCount), remainBefore:Number(p.getUseItemRemainingTicks())};
          req('W6 真实右键绿茶开始饮用动作', started && useRes === 'CONSUME');

          var CS = Java.loadClass('com.momosoftworks.coldsweat.config.ConfigSettings');
          var frostItem = Item.of('kubejs:frost_lining');
          req('W6 寒域内衬登记为真实 ColdSweat 耐暑内衬', !frostItem.isEmpty() && CS.INSULATION_ITEMS.get().containsKey(frostItem.getItem()));

          var rm = server.getRecipeManager();
          var steelRec = rm.byKey(RL.parse('liandong:bulk/steel_block')).orElse(null);
          var redRec = rm.byKey(RL.parse('liandong:bulk/redstone')).orElse(null);
          var diaRec = rm.byKey(RL.parse('liandong:bulk/diamond')).orElse(null);
          var obsRec = rm.byKey(RL.parse('liandong:bulk/obsidian_dust')).orElse(null);
          var regAccess = server.registryAccess();
          var Regs = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
          req('W6 批量配方产物与 Mekanism 1000mB 槽上限核验',
            !!steelRec && !!redRec && !!diaRec && !!obsRec &&
            String(steelRec.value().getResultItem(regAccess).id) === 'mekanism:block_steel' &&
            String(redRec.value().getResultItem(regAccess).id) === 'mekanism:enriched_redstone' &&
            Number(redRec.value().getResultItem(regAccess).getCount()) === 9 &&
            String(diaRec.value().getResultItem(regAccess).id) === 'mekanism:enriched_diamond' &&
            Number(diaRec.value().getResultItem(regAccess).getCount()) === 9 &&
            String(Regs.RECIPE_TYPE.getKey(obsRec.value().getType())) === 'mekanism:crushing');
        } else if (phase === 'finish') {
          var p = W7WaveB.p;
          var Effects = Java.loadClass('net.minecraft.world.effect.MobEffects');
          var anti = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').MOB_EFFECT.getHolder(RL.parse('naturalist:antivenom')).orElse(null);
          var hasPoison = !!p && p.hasEffect(Effects.POISON);
          var hasAnti = !!p && !!anti && !!p.getEffect(anti);
          notes.teaFinish = {
            tickAfter: p ? Number(p.tickCount) : -1,
            isUsing: p ? p.isUsingItem() : false,
            remainAfter: p ? Number(p.getUseItemRemainingTicks()) : -1,
            hasPoison: hasPoison,
            hasAnti: hasAnti,
            mainHandAfter: p ? String(p.getMainHandItem().id) : ''
          };
          req('W6 自然 tick 饮毕绿茶清毒并获得解毒效果', !!p && !p.isUsingItem() && !hasPoison && hasAnti);
          if (W7WaveB.p) { W7WaveB.p.doCloseContainer(); }
          notes.cleanup = LDTest.cleanup(server);
          req('W7 场景清理完成', notes.cleanup.length === 0);
        }
      } catch (err) {
        try { error = String(err); } catch (e2) { error = 'err-to-string-failed'; }
        try { if (err && err.stack) error += '\n' + String(err.stack); } catch (e3) {}
        console.error('[W7WaveB] ' + error);
      }
      try {
        JsonIO.write('kubejs/exported/scenario.json', {checks:checks, notes:notes, error:error});
      } catch (werr) {
        console.error('[W7WaveB JsonIO.write] ' + String(werr));
        try { JsonIO.write('kubejs/exported/scenario.json', {checks:checks, error:error + ' | jsonWriteErr=' + String(werr)}); } catch (werr2) {}
      }
      return 1;
    }))));
