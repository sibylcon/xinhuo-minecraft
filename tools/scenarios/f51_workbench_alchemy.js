// PHASES: setup,wait:2,short_window,wait:23,unrelated,wait:23,wrong_stand,wait:23,replaced_stand,wait:23,finish
// 冷 JVM 菜单回归。预设药材，使用原版交互开关容器，等待原版酿造完整计时。
var F51WorkbenchAlchemy = {players: [], positions: [], wave: [], notes: {}};

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(source => source.hasPermission(2)).executes(ctx => {
      var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
      var server = ctx.source.server, world = server.overworld(), S = F51WorkbenchAlchemy;
      var checks = {}, error = '';
      var Pos = Java.loadClass('net.minecraft.core.BlockPos');
      var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
      var Direction = Java.loadClass('net.minecraft.core.Direction');
      var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Blocks = Java.loadClass('net.minecraft.world.level.block.Blocks');
      var Items = Java.loadClass('net.minecraft.world.item.Items');
      var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');
      var Potions = Java.loadClass('net.minecraft.world.item.alchemy.Potions');
      var PotionContents = Java.loadClass('net.minecraft.world.item.alchemy.PotionContents');
      var Menus = Java.loadClass('cn.xinhuo.compat.ServerMenus');
      var GameType = Java.loadClass('net.minecraft.world.level.GameType');
      var Anchor = Java.loadClass('net.minecraft.commands.arguments.EntityAnchorArgument$Anchor');
      var Close = Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerContainerEvent$Close');
      var Bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
      var reward = XHAlchemyStudy.cfg.xp;

      function check(name, ok) {
        checks[name] = !!ok;
        if (!ok) throw Error(name);
      }
      function join(name) {
        // 内存端没有保活应答。保留原生玩家列表和交互，不让连接在第二轮酿造时超时。
        var carrier = LDTest.online(server, {stayInWorld: true});
        var connection = carrier.connection.getConnection();
        server.getPlayerList().remove(carrier);
        var p = LDTest.player(server, name);
        S.players.push(p);
        p.persistentData.putBoolean('ld_hub_seen', true);
        var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
        server.getPlayerList().placeNewPlayer(connection, p, Cookie.createInitial(p.getGameProfile(), false));
        p.setGameMode(GameType.SURVIVAL);
        p.setItemInHand(Hand.MAIN_HAND, Stack.EMPTY);
        p.setItemInHand(Hand.OFF_HAND, Stack.EMPTY);
        return p;
      }
      function aim(p, pos) {
        p['teleportTo(net.minecraft.server.level.ServerLevel,double,double,double,float,float)'](
          world, pos.x + 0.5, pos.y, pos.z + 2.5, 180, 0);
        // 直接瞄准酿造台中央的立柱。
        p.lookAt(Anchor.EYES, new Vec(pos.x + 0.5, pos.y + 0.35, pos.z + 0.5));
        // /alchemy_study 用 partialTick=0，在同一 tick 里也要用传送后的视线。
        p.setOldPosAndRot();
      }
      function study(p) {
        return Number(server.getCommands().getDispatcher().execute('alchemy_study', p.createCommandSourceStack()));
      }
      function arm(p, pos) {
        aim(p, pos);
        var hit = p.pick(5, 0, false);
        var point = hit.getBlockPos();
        var matched = Number(point.getX()) === Number(pos.getX()) &&
          Number(point.getY()) === Number(pos.getY()) && Number(point.getZ()) === Number(pos.getZ());
        if (!matched) S.notes.aim = {expected: String(pos), hit: String(point), type: String(hit.getType()),
          eye: String(p.getEyePosition(0)), direction: String(p.getViewVector(0))};
        check('研究视线命中 ' + p.getGameProfile().getName(), matched);
        return study(p);
      }
      function open(p, pos, slots, label) {
        var hit = new Hit(new Vec(pos.x + 0.5, pos.y + 0.9, pos.z + 0.5), Direction.UP, pos, false);
        p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit);
        check(label, Number(Menus.slotCount(p)) === slots);
      }
      function close(p) { p.doCloseContainer(); }
      function brewMenu(p, pos, label) {
        open(p, pos, 41, label);
        var menu = Menus.capture(p);
        check(label + '绑定对应实体', menu.isBrewingStandFor(world.getBlockEntity(pos)) && menu.isValidFor(p));
        return menu;
      }
      function potion(holder) { return PotionContents.createItemStack(Items.POTION, holder); }
      function read(p, family) {
        var id = String(p.uuid), ledger = LDShop.getLedger(), row = ledger.players[id];
        return {
          receipt: !!(row && row.xh_alchemy_study_v1 && row.xh_alchemy_study_v1[family]),
          xp: Number(LDSkills.experience('alchemy').getTotal(p)),
          tx: String(p.persistentData.getString('liandong_shop_tx')),
          pending: !!ledger.pending[id]
        };
      }
      function brew(p, pos, family, ingredient, output, earns) {
        var stand = world.getBlockEntity(pos);
        var before = read(p, family);
        check('开炉时玩家在线 ' + family, server.getPlayerList().getPlayers().contains(p));
        check('开炉无待处理奖励 ' + family, !before.pending && (!earns || !before.receipt));
        stand.setItem(0, potion(Potions.AWKWARD));
        stand.setItem(3, new Stack(ingredient));
        stand.setItem(4, new Stack(Items.BLAZE_POWDER));
        var entry = {p: p, pos: pos, family: family, before: before, output: output, earns: earns};
        S.wave.push(entry);
        return entry;
      }
      function verifyWave() {
        S.notes[phase] = [];
        S.wave.forEach(entry => {
          var stand = world.getBlockEntity(entry.pos), after = read(entry.p, entry.family), before = entry.before;
          S.notes[phase].push({family: entry.family, before: before, after: after, earns: entry.earns});
          var online = server.getPlayerList().getPlayers().contains(entry.p);
          check('出炉时在线状态与计划相符 ' + entry.family, online === !entry.offline);
          check('原版产出并耗尽单份原料 ' + entry.family,
            Stack.isSameItemSameComponents(stand.getItem(0), potion(entry.output)) && stand.getItem(3).isEmpty());
          check('首证与XP ' + entry.family,
            after.receipt === (entry.earns || before.receipt) && after.xp - before.xp === (entry.earns ? reward : 0));
          check('交易标记与pending ' + entry.family, !after.pending && (after.tx !== before.tx) === entry.earns);
          if (online) close(entry.p);
        });
        S.wave = [];
      }
      function cleanup() {
        var errors = [];
        S.players.forEach(p => {
          try {
            if (server.getPlayerList().getPlayers().contains(p)) {
              close(p);
              server.getPlayerList().remove(p);
            }
            if (server.getPlayerList().getPlayers().contains(p)) throw Error('测试玩家仍在线');
          } catch (err) { errors.push(String(err)); }
        });
        S.positions.forEach(pos => {
          try { world.setBlockAndUpdate(pos, Blocks.AIR.defaultBlockState()); }
          catch (err) { errors.push(String(err)); }
        });
        if (S.chunkForced) world.setChunkForced(15, 15, false);
        return errors.concat(LDTest.cleanup(server));
      }
      try {
        console.info('[F51_WORKBENCH] ' + phase);
        if (phase === 'setup') {
          var y = 100;
          S.chunkForced = world.setChunkForced(15, 15, true);
          for (var x = 240; x <= 247; x++) for (var z = 240; z <= 244; z++) {
            world.setBlockAndUpdate(new Pos(x, y - 1, z), Blocks.STONE.defaultBlockState());
            for (var dy = 0; dy <= 2; dy++) world.setBlockAndUpdate(new Pos(x, y + dy, z), Blocks.AIR.defaultBlockState());
          }
          var blocks = [Blocks.BREWING_STAND, Blocks.BREWING_STAND, Blocks.BREWING_STAND,
            Blocks.CRAFTING_TABLE, Blocks.FURNACE, Blocks.CHEST];
          blocks.forEach((block, i) => {
            var pos = new Pos(241 + i, y, 240);
            S.positions.push(pos);
            world.setBlockAndUpdate(pos, block.defaultBlockState());
          });
          check('两位原生生存模拟玩家上线', !join('F51BrewA').isCreative() && !join('F51BrewB').isCreative()
            && S.players.every(p => server.getPlayerList().getPlayers().contains(p)));
        } else {
          var a = S.players[0], b = S.players[1];
          var left = S.positions[0], right = S.positions[1], other = S.positions[2];
          var bench = S.positions[3], furnace = S.positions[4], chest = S.positions[5];
          if (S.wave.length) verifyWave();
          if (phase === 'short_window') {
            aim(a, bench);
            open(a, bench, 46, '原生工作台');
            close(a);
            open(a, furnace, 39, '原生熔炉');
            close(a);
            open(a, chest, 63, '原生箱子');
            close(a);
            check('普通菜单关回背包', Menus.isInventoryMenuIdle(a));
            a.setGameMode(GameType.CREATIVE);
            check('创造模式无法发起研究', study(a) === 0);
            a.setGameMode(GameType.SPECTATOR);
            check('旁观模式无法发起研究', study(a) === 0);
            a.setGameMode(GameType.SURVIVAL);
            var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
            var fake = Fake.getMinecraft(world);
            check('FakePlayer 无法发起研究', study(fake) === 0);
            check('A 脚下方向正确并启用原版命令', arm(a, left) === 1);
            var aMenu = brewMenu(a, left, 'A 独占左台');
            aim(b, left);
            var tick = Number(server.tickCount);
            brewMenu(b, left, 'B 同台短开');
            check('两人同台可识别', !Menus.isSoleBrewingStandViewer(a, world.getBlockEntity(left)));
            close(b);
            check('短窗同 tick 关闭且 A 仍持有原菜单', Number(server.tickCount) === tick
              && aMenu.matches(a) && Menus.isSoleBrewingStandViewer(a, world.getBlockEntity(left)));
            brew(a, left, 'swiftness', Items.SUGAR, Potions.SWIFTNESS, false);

            aim(b, right);
            var old = brewMenu(b, right, 'B 原先打开右台');
            // 只合成延迟关闭事件，保留真实原版旧酿造菜单对象作为反例。
            var staleClose = new Close(b, b.containerMenu);
            close(b);
            check('B 重新对右台发起研究', arm(b, right) === 1);
            var current = brewMenu(b, right, 'B 右台新菜单');
            check('同台旧菜单与新菜单身份不同', !old.same(current) && current.matches(b));
            Bus.post(staleClose);
            brew(b, right, 'healing', Items.GLISTERING_MELON_SLICE, Potions.HEALING, true);
          } else if (phase === 'unrelated') {
            check('B 对右台发起第二种研究', arm(b, right) === 1);
            brewMenu(b, right, 'B 独占右台');
            check('A 再领左台令牌', arm(a, left) === 1);
            open(a, bench, 46, 'A 先开无关工作台');
            close(a);
            brewMenu(a, left, 'A 随后打开目标左台');
            brew(a, left, 'swiftness', Items.SUGAR, Potions.SWIFTNESS, false);
            brew(b, right, 'fire_resistance', Items.MAGMA_CREAM, Potions.FIRE_RESISTANCE, true);
          } else if (phase === 'wrong_stand') {
            check('A 再对左台发起研究', arm(a, left) === 1);
            var wrong = brewMenu(a, other, 'A 先开不同酿造台');
            check('异台实体身份可区分', !wrong.isBrewingStandFor(world.getBlockEntity(left)));
            close(a);
            brewMenu(a, left, 'A 回到目标左台');
            brew(a, left, 'swiftness', Items.SUGAR, Potions.SWIFTNESS, false);
            check('B 对已签家庭再次研究', arm(b, right) === 1);
            brewMenu(b, right, 'B 再开右台');
            brew(b, right, 'healing', Items.GLISTERING_MELON_SLICE, Potions.HEALING, false);
          } else if (phase === 'replaced_stand') {
            aim(a, left);
            var original = brewMenu(a, left, '替换前原台');
            close(a);
            check('A 向替换前的实体发起研究', arm(a, left) === 1);
            world.getBlockEntity(left).clearContent();
            world.setBlockAndUpdate(left, Blocks.AIR.defaultBlockState());
            world.setBlockAndUpdate(left, Blocks.BREWING_STAND.defaultBlockState());
            check('相同位置的新实体与旧菜单不匹配', !original.isBrewingStandFor(world.getBlockEntity(left)));
            brewMenu(a, left, 'A 打开原位置新台');
            brew(a, left, 'swiftness', Items.SUGAR, Potions.SWIFTNESS, false);
            check('B 对右台发起下线反例研究', arm(b, right) === 1);
            brewMenu(b, right, 'B 右台下线前正常绑定');
            var offline = brew(b, right, 'night_vision', Items.GOLDEN_CARROT, Potions.NIGHT_VISION, false);
            offline.offline = true;
            server.getPlayerList().remove(b);
          } else if (phase !== 'finish') {
            throw Error('未知阶段 ' + phase);
          }
        }
      } catch (err) { error = String(err) + '\n' + String(err.stack || ''); }
      if (phase === 'finish' || error) {
        try {
          S.notes.cleanup = cleanup();
          checks.cleanup = S.notes.cleanup.length === 0;
        } catch (err) { error += '\n清理: ' + String(err); }
      }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: S.notes, error: error});
      return 1;
    }))));
