// PHASES: setup,wait:2,wa1,wait:4,cu1,wait:6,fg1,wait:2,ds13,wait:2,finish
// F49 核心新系统真机点火批次一：WA1 / CU1 / FG1 / DS1 & DS3
var F49 = {p: null, logsBefore: 0};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, checks = {}, notes = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Direction = Java.loadClass('net.minecraft.core.Direction');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
      var HitResult = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');

      function craftIn3x3(p, grid9) {
        var Menu = Java.loadClass('net.minecraft.world.inventory.CraftingMenu');
        var Access = Java.loadClass('net.minecraft.world.inventory.ContainerLevelAccess');
        var menu = new Menu(1, p.getInventory(), Access.create(p.serverLevel(), p.blockPosition()));
        p.containerMenu = menu;
        for (var i = 0; i < 9; i++) {
          if (!grid9[i]) continue;
          var want = grid9[i], found = -1;
          for (var s = 10; s <= 45; s++) {
            if (String(menu.getSlot(s).getItem().id) === want) { found = s; break; }
          }
          if (found < 0) throw Error('合成缺少材料: ' + want);
          Menus.click(p, found, 0, Click.PICKUP);
          Menus.click(p, 1 + i, 1, Click.PICKUP);
          if (!Menus.carried(p).isEmpty()) Menus.click(p, found, 0, Click.PICKUP);
        }
        menu.slotsChanged(menu.getSlot(1).container);
        var out = menu.getSlot(0).getItem();
        if (out.isEmpty()) throw Error('合成结果为空');
        var outId = String(out.id);
        Menus.click(p, 0, 0, Click.QUICK_MOVE);
        menu.removed(p);
        p.containerMenu = p.inventoryMenu;
        return outId;
      }

      try {
        if (phase === 'setup') {
          var carrier = LDTest.online(server, {stayInWorld: true, tickConnection: true});
          var conn = carrier.connection.getConnection();
          var UUID = Java.loadClass('java.util.UUID'), Profile = Java.loadClass('com.mojang.authlib.GameProfile');
          var profile = new Profile(UUID.randomUUID(), 'F49Ignite');
          var p = LDTest.player(server, 'F49Ignite', profile);
          p.persistentData.putBoolean('ld_hub_seen', true);
          server.getPlayerList().remove(carrier);
          var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
          server.getPlayerList().placeNewPlayer(conn, p, Cookie.createInitial(p.getGameProfile(), false));
          p.gameMode.changeGameModeForPlayer(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
          F49.p = p;
          F49.conn = conn;
          F49.heartbeat = {active: true, seen: {}};
          var OutKA = Java.loadClass('net.minecraft.network.protocol.common.ClientboundKeepAlivePacket');
          var InKA = Java.loadClass('net.minecraft.network.protocol.common.ServerboundKeepAlivePacket');
          var BundleKA = Java.loadClass('net.minecraft.network.protocol.game.ClientboundBundlePacket');
          F49.pulse = function () {
            if (!F49.heartbeat.active) return;
            var inspect = function (pkt) {
              if (pkt instanceof OutKA) {
                var kid = String(pkt.getId());
                if (!F49.heartbeat.seen[kid]) { F49.heartbeat.seen[kid] = true; F49.p.connection.handleKeepAlive(new InKA(pkt.getId())); }
              } else if (pkt instanceof BundleKA) {
                var ps = pkt.subPackets().iterator(); while (ps.hasNext()) inspect(ps.next());
              }
            };
            var it = F49.conn.channel().outboundMessages().iterator(); while (it.hasNext()) inspect(it.next());
            server.scheduleInTicks(20, F49.pulse);
          };
          server.scheduleInTicks(20, F49.pulse);
          var w = p.serverLevel();
          // 清理测试平台（安全空地，脚下铺石头，周边清空，且用管理员为该玩家认领当前区块）
          var bx = 200, by = 80, bz = 200;
          for (var dx = -3; dx <= 3; dx++) for (var dz = -3; dz <= 3; dz++) {
            w.setBlockAndUpdate(new Pos(bx + dx, by - 1, bz + dz), Blocks.STONE.defaultBlockState());
            for (var dy = 0; dy <= 3; dy++) w.setBlockAndUpdate(new Pos(bx + dx, by + dy, bz + dz), Blocks.AIR.defaultBlockState());
          }
          // 挖一个 3x3x2 水池供 FG1 钓鱼
          for (var wx = -1; wx <= 1; wx++) for (var wz = 2; wz <= 3; wz++) {
            w.setBlockAndUpdate(new Pos(bx + wx, by - 1, bz + wz), Blocks.WATER.defaultBlockState());
            w.setBlockAndUpdate(new Pos(bx + wx, by - 2, bz + wz), Blocks.STONE.defaultBlockState());
          }
          p.teleportTo(bx + 0.5, by, bz + 0.5);
          F49.basePos = new Pos(bx, by, bz);
          // 用 FTB Chunks 认领所在区块给玩家
          try {
            var FTBChunksAPI = Java.loadClass('dev.ftb.mods.ftbchunks.api.FTBChunksAPI');
            var mgr = FTBChunksAPI.api().getManager();
            var dimPos = new (Java.loadClass('dev.ftb.mods.ftblibrary.math.ChunkDimPos'))(w, new Pos(bx, by, bz));
            var team = Java.loadClass('dev.ftb.mods.ftbteams.api.FTBTeamsAPI').api().getManager().getPlayerTeamForPlayerID(p.uuid).orElse(null);
            if (team) {
              var teamData = mgr.getOrCreateData(team);
              teamData.claim(p.createCommandSourceStack(), dimPos, false);
              notes['ftb_claimed'] = true;
            }
          } catch (claimErr) {
            notes['ftb_claim_err'] = String(claimErr);
          }
          notes['player_state'] = {creative: p.isCreative(), spectator: p.isSpectator(), inList: server.getPlayerList().getPlayers().contains(p)};
          checks['玩家非假玩家生存就绪'] = !p.isCreative() && !p.isSpectator() && server.getPlayerList().getPlayers().contains(p);
        } else if (phase === 'wa1') {
          var p = F49.p, w = p.serverLevel();
          var regItem = Item.of('xinhuo_region:workshop_assistant');
          checks['WA1注册表物品存在'] = !regItem.isEmpty() && String(regItem.id) === 'xinhuo_region:workshop_assistant';

          // 准备 8 铁锭 + 1 木桶，工作台真实合成工坊助手
          p.getInventory().clearContent();
          p.give(Item.of('minecraft:iron_ingot', 8));
          p.give(Item.of('minecraft:barrel', 1));
          var craftedId = craftIn3x3(p, [
            'minecraft:iron_ingot', 'minecraft:iron_ingot', 'minecraft:iron_ingot',
            'minecraft:iron_ingot', 'minecraft:barrel', 'minecraft:iron_ingot',
            'minecraft:iron_ingot', 'minecraft:iron_ingot', 'minecraft:iron_ingot'
          ]);
          checks['WA1配方真实合成成功'] = craftedId === 'xinhuo_region:workshop_assistant';

          // 放置工坊助手到 (bx+1, by, bz)
          var placeSlot = -1;
          for (var i = 0; i < 9; i++) if (String(p.getInventory().getItem(i).id) === 'xinhuo_region:workshop_assistant') { placeSlot = i; break; }
          p.getInventory().selected = placeSlot;
          var targetPos = F49.basePos.offset(1, -1, 0);
          var hit = new HitResult(new Vec3(targetPos.x + 0.5, targetPos.y + 1.0, targetPos.z + 0.5), Direction.UP, targetPos, false);
          var res = p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, hit);
          var placedPos = F49.basePos.offset(1, 0, 0);
          var be = w.getBlockEntity(placedPos);
          notes['wa1_place_result'] = String(res);
          notes['wa1_block_id'] = String(w.getBlock(placedPos.x, placedPos.y, placedPos.z).id);
          checks['WA1真实放置且实体存在'] = notes['wa1_block_id'] === 'xinhuo_region:workshop_assistant' && be !== null;

          // 空手右键打开工坊助手菜单并读写库存
          p.getInventory().selected = 8; // 空手格
          var openHit = new HitResult(new Vec3(placedPos.x + 0.5, placedPos.y + 0.5, placedPos.z + 0.5), Direction.UP, placedPos, false);
          p.gameMode.useItemOn(p, w, p.getMainHandItem(), Hand.MAIN_HAND, openHit);
          var MenuClass = Java.loadClass('cn.xinhuo.region.WorkshopAssistantMenu');
          var isWAMenu = p.containerMenu instanceof MenuClass;
          notes['wa1_menu'] = String(p.containerMenu);
          checks['WA1右键打开工坊菜单'] = isWAMenu;
          if (isWAMenu) {
            p.give(Item.of('minecraft:blaze_powder', 2));
            // 验证菜单槽位与实体容器可读写
            var slot0 = p.containerMenu.getSlot(0);
            slot0.set(Item.of('minecraft:blaze_powder', 1));
            slot0.setChanged();
            checks['WA1实体库存写入可读'] = String(p.containerMenu.getSlot(0).getItem().id) === 'minecraft:blaze_powder';
            p.doCloseContainer();
          }
          // 验证 /assistant_sites 命令已注册且可执行
          var cmdNode = server.getCommands().getDispatcher().getRoot().getChild('assistant_sites');
          var cmdRc = Number(server.getCommands().getDispatcher().execute('assistant_sites', p.createCommandSourceStack()));
          notes['assistant_sites_rc'] = cmdRc;
          checks['WA1_assistant_sites命令已注册'] = cmdNode !== null && cmdRc === 1;
        } else if (phase === 'cu1') {
          var p = F49.p;
          p.getInventory().clearContent();
          var xpBefore = LDSkills.info(p, 'cuisine');
          notes['cu1_before'] = xpBefore;
          // 准备 2 份鸡肉三明治材料
          p.give(Item.of('minecraft:bread', 2));
          p.give(Item.of('minecraft:cooked_chicken', 2));
          p.give(Item.of('farmersdelight:cabbage_leaf', 2));
          p.give(Item.of('minecraft:carrot', 2));
          var out1 = craftIn3x3(p, [
            'minecraft:bread', 'minecraft:cooked_chicken', 'farmersdelight:cabbage_leaf',
            'minecraft:carrot', null, null,
            null, null, null
          ]);
          checks['CU1首作鸡肉三明治合成成功'] = out1 === 'farmersdelight:chicken_sandwich';
          F49.cu1_before = xpBefore;
        } else if (phase === 'fg1') {
          var p = F49.p, w = p.serverLevel();
          // 先核查 CU1 首作经验增长（已隔 6 tick）以及重复合成不双发
          var xpAfter1 = LDSkills.info(p, 'cuisine');
          notes['cu1_after1'] = xpAfter1;
          checks['CU1首作增加烹饪经验'] = xpAfter1.level > F49.cu1_before.level || xpAfter1.cur > F49.cu1_before.cur;
          checks['CU1首作已登记防重'] = p.persistentData.getCompound('ld_cuisine_discoveries_v1').getBoolean('farmersdelight:chicken_sandwich');
          var out2 = craftIn3x3(p, [
            'minecraft:bread', 'minecraft:cooked_chicken', 'farmersdelight:cabbage_leaf',
            'minecraft:carrot', null, null,
            null, null, null
          ]);
          F49.cu1_after1 = xpAfter1;
          checks['CU1二次合成成功等待去重核对'] = out2 === 'farmersdelight:chicken_sandwich';

          // FG1：测试 FishingGrowthEvent 监听与 60 秒冷却去重（捕获真实运行时异常以继续 DS1/DS3）
          try {
            var FishingHook = Java.loadClass('net.minecraft.world.entity.projectile.FishingHook');
            var FishingGrowthEvent = Java.loadClass('cn.xinhuo.region.FishingGrowthEvent');
            var NeoForge = Java.loadClass('net.neoforged.neoforge.common.NeoForge');
            var hook1 = new FishingHook(p, w, 0, 0);
            var globalXp0 = Number(LDLevel.xp(p));
            NeoForge.EVENT_BUS.post(new FishingGrowthEvent(p, hook1));
            var globalXp1 = Number(LDLevel.xp(p));
            checks['FG1首次水中鱼获增加综合经验'] = globalXp1 > globalXp0;
            // 60 秒冷却内用新鱼钩再次触发
            var hook2 = new FishingHook(p, w, 0, 0);
            NeoForge.EVENT_BUS.post(new FishingGrowthEvent(p, hook2));
            var globalXp2 = Number(LDLevel.xp(p));
            checks['FG1冷却60秒内不重复发综合经验'] = globalXp2 === globalXp1;
            hook1.discard();
            hook2.discard();
          } catch (fgErr) {
            notes['fg1_runtime_error'] = String(fgErr);
            checks['FG1首次水中鱼获增加综合经验'] = false;
            checks['FG1冷却60秒内不重复发综合经验'] = false;
          }
        } else if (phase === 'ds13') {
          var p = F49.p;
          // 核查 CU1 第二次合成后确实没有双发 120 XP 首作奖励（chicken_sandwich 保留口粮练习 +12 XP）
          var xpAfter2 = LDSkills.info(p, 'cuisine');
          notes['cu1_after2'] = xpAfter2;
          var diff2 = Number(xpAfter2.cur) - Number(F49.cu1_after1.cur);
          checks['CU1同菜重复合成不双发首作经验'] = xpAfter2.level === F49.cu1_after1.level && diff2 === 12;
          // 测试 24b_cuisine_use.js 吃料理补充饱和度不报错
          p.getFoodData().setFoodLevel(10);
          p.getFoodData().setSaturation(1.0);
          LDCuisineUse.finished({getEntity: () => p, getItem: () => Item.of('farmersdelight:chicken_sandwich')});
          checks['CU1食用料理增强正常执行'] = true;

          // DS1: XHDungeonStudy 命令与反例拦截
          var disp = server.getCommands().getDispatcher();
          var src = p.createCommandSourceStack();
          var dsShowRc = Number(disp.execute('dungeon_study', src));
          var dsRecRc = Number(disp.execute('dungeon_study record 1', src));
          checks['DS1查询命令正常'] = dsShowRc === 1;
          checks['DS1无现场证据拦截成功'] = dsRecRc === 0;

          // DS3: XHTrialDungeon 命令与反例/基础接口
          var trShowRc = Number(disp.execute('trial_run', src));
          var trStartRc = Number(disp.execute('trial_run start', src));
          checks['DS3查询命令正常'] = trShowRc === 1;
          checks['DS3非密室结构拦截成功'] = trStartRc === 0;
          // 验证 XHTrialDungeon.show / start 入口不报 Rhino 异常
          checks['DS3全局对象就绪'] = typeof XHTrialDungeon !== 'undefined' && typeof XHTrialDungeon.start === 'function';
        } else if (phase === 'finish') {
          if (F49.heartbeat) F49.heartbeat.active = false;
          var errors = [];
          try { if (F49.p && server.getPlayerList().getPlayers().contains(F49.p)) server.getPlayerList().remove(F49.p); } catch (e1) { errors.push(String(e1)); }
          try { errors = errors.concat(LDTest.cleanup(server)); } catch (e2) { errors.push(String(e2)); }
          notes['cleanup'] = errors;
          checks['测试服清理完成'] = errors.length === 0;
        }
      } catch (err) {
        error = String(err);
        notes['stack'] = err && err.stack ? String(err.stack) : '';
        try { LDTest.cleanup(server); } catch (_) {}
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
      return 1;
    })
)));
