// PHASES: setup,wait:3,run,wait:3,finish
// W8 隔离短测（全真实交互）：Shift 快捷存取、满槽防复制、空炉升级、真实潜行空手/扳手右键空炉回收、
// pendingPacked 失败不污染新放 1 级助手、灌溉登记落盘。
var W8WaveB = {p:null, carrier:null, base:null, spot:null, newSpot:null, tank:null, tankPos:null};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, w = server.overworld(), checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Dir = Java.loadClass('net.minecraft.core.Direction');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var ItemStack = Java.loadClass('net.minecraft.world.item.ItemStack');
      var Empty = ItemStack.EMPTY;
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var UUID = Java.loadClass('java.util.UUID');
      var FTBChunksAPI = Java.loadClass('dev.ftb.mods.ftbchunks.api.FTBChunksAPI');
      var FTBTeamsAPI = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI');
      var ChunkDimPos = Java.loadClass('dev.ftb.mods.ftblibrary.math.ChunkDimPos');
      var MenuClass = Java.loadClass('cn.xinhuo.region.WorkshopAssistantMenu');
      var FluidStack = Java.loadClass('net.neoforged.neoforge.fluids.FluidStack');
      var Fluids = Java.loadClass('net.minecraft.world.level.material.Fluids');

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
      function useAt(p, pos, item, shift) {
        p.setShiftKeyDown(!!shift);
        p.setItemInHand(Hand.MAIN_HAND, item || Empty);
        return String(p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND,
          new Hit(new Vec3(pos.x + 0.5, pos.y + 0.5, pos.z + 0.5), Dir.UP, pos, false)));
      }
      function itemCount(p, id) {
        var n = 0;
        for (var i = 0; i < 36; i++) { var s = p.getInventory().getItem(i); if (!s.isEmpty() && String(s.id) === id) n += Number(s.getCount()); }
        return n;
      }
      function menuSlot(menu, id, start) {
        for (var i = start || 0; i < menu.slots.size(); i++) {
          var s = menu.slots.get(i).getItem();
          if (!s.isEmpty() && String(s.id) === id) return i;
        }
        return -1;
      }
      function tankWater(tank) { return tank.getTankInventory().getFluid().getAmount(); }

      try {
        if (phase === 'setup') {
          var bx = 280, by = 80, bz = 280;
          w.setChunkForced(bx >> 4, bz >> 4, true);
          for (var fx = bx - 2; fx <= bx + 8; fx++) for (var fz = bz - 2; fz <= bz + 3; fz++) {
            w.setBlockAndUpdate(new Pos(fx, by - 1, fz), Java.loadClass('net.minecraft.world.level.block.Blocks').STONE.defaultBlockState());
            for (var fy = by; fy <= by + 2; fy++) w.setBlockAndUpdate(new Pos(fx, fy, fz), Java.loadClass('net.minecraft.world.level.block.Blocks').AIR.defaultBlockState());
          }
          var carrier = LDTest.online(server, {stayInWorld:true, tickConnection:true});
          var conn = carrier.connection.getConnection();
          server.getPlayerList().remove(carrier);
          var profile = new GP(UUID.fromString('f0b0d3a1-7d8a-4b3e-9e21-3d4b2d6c3f01'), 'W8WaveB');
          var p = LDTest.player(server, 'W8WaveB', profile);
          p.persistentData.putBoolean('ld_hub_seen', true);
          server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(profile, false));
          p.persistentData.putBoolean('ld_hub_seen', true);
          p.setGameMode(GameType.SURVIVAL);
          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](w, bx + 0.5, by, bz + 0.5, 0, 0);
          stage(p, 9, 250);
          var team = FTBTeamsAPI.api().getManager().getPlayerTeamForPlayerID(p.uuid).orElse(null);
          if (!team) throw Error('未取得 W8 FTB 个人队伍');
          var teamData = FTBChunksAPI.api().getManager().getOrCreateData(team);
          var claim = String(teamData.claim(p.createCommandSourceStack(), new ChunkDimPos(w, new Pos(bx, by, bz)), false));
          W8WaveB.p = p; W8WaveB.carrier = carrier; W8WaveB.base = new Pos(bx, by, bz);
          notes.claim = claim;
          notes.playerStage = Number(LDLevel.stage(p));
          req('W8 隔离玩家与领地就绪', Number(LDLevel.stage(p)) === 9);
        } else if (phase === 'run') {
          var p = W8WaveB.p, base = W8WaveB.base;
          var spot = base.offset(1, 0, 0), floor = base.offset(1, -1, 0);
          p.getInventory().clearContent(); p.setShiftKeyDown(false);
          p.setItemInHand(Hand.MAIN_HAND, Item.of('xinhuo_region:workshop_assistant', 1));
          useAt(p, floor, p.getMainHandItem(), false);
          var be = w.getBlockEntity(spot);
          W8WaveB.spot = spot;
          req('W8 真实放置工坊助手', String(w.getBlock(spot.x, spot.y, spot.z).id) === 'xinhuo_region:workshop_assistant' && !!be);

          p.getInventory().add(Item.of('minecraft:blaze_powder', 2));
          p.getInventory().selected = 8; p.setItemInHand(Hand.MAIN_HAND, Empty);
          useAt(p, spot, Empty, false);
          var menu = p.containerMenu;
          req('W8 真实打开工坊菜单', menu instanceof MenuClass);

          var source = menuSlot(menu, 'minecraft:blaze_powder', 9);
          req('W8 找到背包燃料快捷源', source >= 0);
          menu.clicked(source, 0, Click.QUICK_MOVE, p);
          req('W8 Shift 把燃料送入助手输入槽', Number(be.getItem(0).getCount()) === 2 && itemCount(p, 'minecraft:blaze_powder') === 0);

          be.setItem(2, Item.of('minecraft:cobblestone', 3));
          menu.broadcastChanges();
          menu.clicked(2, 0, Click.QUICK_MOVE, p);
          req('W8 Shift 把成品送回背包', be.getItem(2).isEmpty() && itemCount(p, 'minecraft:cobblestone') === 3);

          be.setItem(0, Item.of('minecraft:blaze_powder', 64));
          p.getInventory().add(Item.of('minecraft:blaze_powder', 1));
          menu.broadcastChanges();
          source = menuSlot(menu, 'minecraft:blaze_powder', 9);
          var beforeFuel = Number(be.getItem(0).getCount());
          menu.clicked(source, 0, Click.QUICK_MOVE, p);
          req('W8 燃料槽满时 Shift 不复制不吞物', Number(be.getItem(0).getCount()) === beforeFuel && itemCount(p, 'minecraft:blaze_powder') === 1);
          p.doCloseContainer();

          for (var i = 0; i < 9; i++) be.setItem(i, Empty);
          be.setItem(1, Item.of('minecraft:copper_ingot', 2));
          useAt(p, spot, Empty, true);
          req('W8 空炉 Shift 升级保留等级', Number(be.assistantLevel()) === 2);

          // 1. 铁镐非潜行右键空炉不静默丢反馈，且不破坏方块
          useAt(p, spot, Item.of('minecraft:iron_pickaxe', 1), false);
          req('W8 铁镐右键空炉保留现场', String(w.getBlock(spot.x, spot.y, spot.z).id) === 'xinhuo_region:workshop_assistant');

          // 2. 真实潜行空手右键空炉回收（非直调 Move.reclaim）
          p.getInventory().clearContent();
          p.getInventory().selected = 0;
          useAt(p, spot, Empty, true);
          var packed = p.getInventory().getItem(0);
          req('W8 真实潜行空手右键空炉回收并生成打包物品', String(w.getBlock(spot.x, spot.y, spot.z).id) === 'minecraft:air' &&
            String(packed.id) === 'xinhuo_region:workshop_assistant' &&
            packed.get(Java.loadClass('net.minecraft.core.component.DataComponents').CUSTOM_DATA) !== null);
          notes.packed = String(packed.save(server.registryAccess()));

          // 3. 回归防复制：先在未领地（chunk 18）近距失败放置 Lv2 打包物品，再回到领地（chunk 17）放置普通全新 1 级助手，确认等级仍为 1
          var outsideFloor = new Pos(289, base.y - 1, base.z);
          w.setBlockAndUpdate(outsideFloor, Java.loadClass('net.minecraft.world.level.block.Blocks').STONE.defaultBlockState());
          w.setBlockAndUpdate(outsideFloor.above(), Java.loadClass('net.minecraft.world.level.block.Blocks').AIR.defaultBlockState());
          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](w, 287.5, base.y, base.z + 0.5, 0, 0);
          var failPlace = useAt(p, outsideFloor, packed.copy(), false);
          req('W8 越界放置打包助手被拒', failPlace.indexOf('FAIL') >= 0 &&
            String(w.getBlock(outsideFloor.x, outsideFloor.y + 1, outsideFloor.z).id) === 'minecraft:air');

          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](w, base.x + 0.5, base.y, base.z + 0.5, 0, 0);
          var fresh = Item.of('xinhuo_region:workshop_assistant', 1);
          useAt(p, floor, fresh, false);
          var freshBe = w.getBlockEntity(spot);
          req('W8 失败放置后普通 1 级助手不被 pendingPacked 污染升级', !!freshBe && Number(freshBe.assistantLevel()) === 1);

          // 4. 真实潜行扳手右键空炉回收刚放的 1 级助手
          p.getInventory().clearContent();
          p.getInventory().selected = 1;
          useAt(p, spot, Item.of('create:wrench', 1), true);
          var wrenchPacked = p.getInventory().getItem(0);
          req('W8 真实潜行扳手右键空炉回收', String(w.getBlock(spot.x, spot.y, spot.z).id) === 'minecraft:air' &&
            String(wrenchPacked.id) === 'xinhuo_region:workshop_assistant');

          // 5. 重放 Lv2 打包助手并保留等级供跨 JVM 验证
          var newSpot = base.offset(2, 0, 0), newFloor = base.offset(2, -1, 0);
          p.setItemInHand(Hand.MAIN_HAND, packed);
          useAt(p, newFloor, packed, false);
          var restored = w.getBlockEntity(newSpot);
          W8WaveB.newSpot = newSpot;
          req('W8 重放助手并恢复等级', String(w.getBlock(newSpot.x, newSpot.y, newSpot.z).id) === 'xinhuo_region:workshop_assistant' &&
            !!restored && Number(restored.assistantLevel()) === 2);

          // 6. 灌溉绑定落盘
          var tankPos = base.offset(5, 0, 0), cauldronPos = base.offset(5, -1, 0);
          var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
          w.setBlockAndUpdate(cauldronPos, Blocks.CAULDRON.defaultBlockState());
          var tankBlock = Java.loadClass('com.simibubi.create.AllBlocks').FLUID_TANK.get();
          w.setBlockAndUpdate(tankPos, tankBlock.defaultBlockState());
          var tank = w.getBlockEntity(tankPos);
          if (tank) tank.getTankInventory().setFluid(new FluidStack(Fluids.WATER, 1000));
          w.setBlockAndUpdate(tankPos.east(), Blocks.REDSTONE_BLOCK.defaultBlockState());
          p.getInventory().clearContent();
          p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](w, tankPos.x + 0.5, tankPos.y, tankPos.z + 2.5, 0, 0);
          useAt(p, tankPos, Item.of('minecraft:wooden_hoe'), true);
          var sites = Java.loadClass('cn.xinhuo.compat.FieldWaterIrrigation').siteCount();
          req('W8 灌溉绑定登记并即时落盘', Number(sites) === 1);
          W8WaveB.tankPos = tankPos; W8WaveB.tank = tank;
          notes.water = tank ? tankWater(tank) : -1;
        } else if (phase === 'finish') {
          if (W8WaveB.p && W8WaveB.p.containerMenu !== W8WaveB.p.inventoryMenu) W8WaveB.p.doCloseContainer();
          notes.cleanup = LDTest.cleanup(server);
          req('W8 场景清理完成', notes.cleanup.length === 0);
        }
      } catch (err) {
        error = String(err) + '\n' + String(err.stack || '');
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks:checks, notes:notes, error:error});
      return 1;
    }))));
