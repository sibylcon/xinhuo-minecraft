// PHASES: setup,wait:3,run
// K4：仅隔离临时世界。真实 ServerPlayer 借假玩家空连接，沿原生破坏、死亡重生和生产登录函数顺序测试（不验证网络握手）测试。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var BP = Java.loadClass('net.minecraft.core.BlockPos');
    var AABB = Java.loadClass('net.minecraft.world.phys.AABB');
    var IE = Java.loadClass('net.minecraft.world.entity.item.ItemEntity');
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
    var FP = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
    var GP = Java.loadClass('com.mojang.authlib.GameProfile');
    var UUID = Java.loadClass('java.util.UUID');
    var SP = Java.loadClass('net.minecraft.server.level.ServerPlayer');
    var CI = Java.loadClass('net.minecraft.server.level.ClientInformation');
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    checks['场景执行完成'] = false;
    var tracked = [], online = null, mockChannel = null, mockSync = null, eventBus = null;
    var near = (a, b) => Math.abs(Number(a) - b) < 0.000001;
    var cat = id => API.getCategory(RL.parse('liandong:' + id)).get();
    var xp = id => cat(id).getExperience().get();
    var balance = p => LDShop.balance(LDShop.snapshot(p));
    var run = function(name, fn) {
      console.info('[场景K4] 开始 ' + name);
      try { fn(); } catch (err) { checks[name] = false; notes[name + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    };
    var fresh = function(name, profile) {
      var conn = FP.get(world, new GP(UUID.randomUUID(), 'LDK4Connection'));
      var p = new SP(server, world, profile || new GP(UUID.randomUUID(), name), CI.createDefault());
      p.connection = conn.connection;
      LDSkills.CATS.forEach(id => cat(id).unlock(p));
      tracked.push(p);
      return p;
    };
    // 与 20/24/25 的登录回调同序；假连接不能广播全模组网络登录事件。
    var login = function(p) { LDShop.recover(p); LDSkills.migrate(p); LDSkills.apply(p); LDSkillFeedback.check(p); };
    var rejoin = function(p) {
      var saved = p.saveWithoutId(new NBT());
      LDSkillFeedback.forget(p);
      var q = fresh('LDK4Rejoin', p.getGameProfile());
      q.load(saved);
      login(q);
      return q;
    };
    var modifier = function(p, attr, id) {
      var inst = p.getAttribute(Reg.ATTRIBUTE.getHolder(RL.parse(attr)).get());
      var m = inst.getModifier(RL.parse(id));
      return {amount: m ? Number(m.amount()) : null,
        count: Number(inst.getModifiers().stream().filter(v => String(v.id()) === id).count())};
    };
    try {
      var sp = world.getSharedSpawnPos(), x = sp.x + 320, y = 220, z = sp.z + 320;
      for (var cx = (x - 16) >> 4; cx <= (x + 16) >> 4; cx++)
        for (var cz = (z - 16) >> 4; cz <= (z + 16) >> 4; cz++) world.setChunkForced(cx, cz, true);
      if (phase === 'setup') {
        world.getBlock(x, y - 1, z).set('minecraft:stone');
        JsonIO.write('kubejs/exported/scenario.json', {checks: {'隔离区块已加载': true}, notes: {}, error: ''});
        return 1;
      }
      var box = new AABB(x - 8, y - 3, z - 8, x + 9, y + 5, z + 9);
      var drops = function() {
        var counts = {}, found = world.getEntitiesOfClass(IE, box);
        found.forEach(en => { var s = en.getItem(), id = String(s.id); counts[id] = (counts[id] || 0) + s.getCount(); en.discard(); });
        return counts;
      };
      var dig = function(p, block, count, tool) {
        var n = 0;
        for (var i = 0; i < count; i++) {
          world.getBlock(x, y - 1, z).set('minecraft:farmland');
          if (block.indexOf('[') >= 0) world.getBlock(x, y, z).set('minecraft:wheat', {age: block.indexOf('age=7') >= 0 ? '7' : '3'});
          else world.getBlock(x, y, z).set(block);
          p.setPos(x + 0.5, y + 1, z + 2.5);
          p.setItemInHand(Hand.MAIN_HAND, tool.copy());
          if (p.gameMode.destroyBlock(new BP(x, y, z))) n++;
        }
        return n;
      };
      run('迁移', function() {
        var p = fresh('LDK4Migration');
        cat('mining').addPoints(p, RL.parse('liandong:practice'), 3);
        cat('mining').addPoints(p, RL.parse('liandong:study'), 2);
        login(p);
        checks['登录清旧点数'] = cat('mining').getPoints(p, RL.parse('liandong:practice')) === 0 && cat('mining').getPoints(p, RL.parse('liandong:study')) === 0;
        checks['登录写迁移标记'] = p.persistentData.getBoolean('liandong_skills_v1');
      });
      run('属性与重进', function() {
        var p = fresh('LDK4Attributes'); login(p); p.getInventory().clearContent();
        xp('mining').setLevel(p, 10);
        var before = balance(p), reward = LDSkills.onLevel(p, 'mining', 0, 10);
        var speed = modifier(p, 'apothic_attributes:mining_speed', 'liandong:skill_mining_l0');
        var armor = modifier(p, 'minecraft:generic.armor', 'liandong:skill_mining_f0');
        checks['采矿10级挖速20%'] = near(speed.amount, 0.2) && speed.count === 1;
        checks['采矿10级护甲2'] = near(armor.amount, 2) && armor.count === 1;
        checks['连升10级实得110铜'] = balance(p) - before === 110;
        xp('farming').setLevel(p, 10); LDSkills.apply(p);
        checks['农耕10级最大生命25'] = near(p.getMaxHealth(), 25);
        LDSkills.apply(p); LDSkills.apply(p);
        checks['重复应用不叠加'] = modifier(p, 'apothic_attributes:mining_speed', 'liandong:skill_mining_l0').count === 1 && near(p.getMaxHealth(), 25);
        p = rejoin(p);
        var again = modifier(p, 'apothic_attributes:mining_speed', 'liandong:skill_mining_l0');
        checks['存档重进修饰唯一且铜币不重发'] = near(again.amount, 0.2) && again.count === 1 && balance(p) === 110 && near(p.getMaxHealth(), 25);
        notes['属性奖励'] = {speed: speed, armor: armor, reward: reward, copper: balance(p), maxHealth: Number(p.getMaxHealth())};
        // 原版工厂建立完整内存连接；不执行网络握手或启动 GameTest 执行器。
        var TF = Java.loadClass('net.minecraft.gametest.framework.TestFunction');
        var GI = Java.loadClass('net.minecraft.gametest.framework.GameTestInfo');
        var GH = Java.loadClass('net.minecraft.gametest.framework.GameTestHelper');
        var Rotation = Java.loadClass('net.minecraft.world.level.block.Rotation');
        var Retry = Java.loadClass('net.minecraft.gametest.framework.RetryOptions');
        var fn = new TF('k4', 'k4_respawn', 'empty', 100, 0, true, h => {});
        // 原版工厂不协商模组网络；在首次数据同步前声明 NeoForge 的原生模拟能力。
        // 仅测试期间启用，正常发送全部模组数据包，不屏蔽事件或错误。
        eventBus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
        var Priority = Java.loadClass('net.neoforged.bus.api.EventPriority');
        var SyncEvent = Java.loadClass('net.neoforged.neoforge.event.OnDatapackSyncEvent');
        var Consumer = Java.loadClass('java.util.function.Consumer');
        var Network = Java.loadClass('net.neoforged.neoforge.network.registration.NetworkRegistry');
        mockSync = new Consumer({accept: function(ev) {
          var target = ev.getPlayer();
          if (target && String(target.getGameProfile().getName()) === 'test-mock-player') {
            online = target;
            mockChannel = target.connection.getConnection().channel();
            Network.configureMockConnection(target.connection.getConnection());
          }
        }});
        eventBus.addListener(Priority.HIGHEST, SyncEvent, mockSync);
        try {
          online = new GH(new GI(fn, Rotation.NONE, world, Retry.noRetries())).makeMockServerPlayerInLevel();
        } finally {
          eventBus.unregister(mockSync); mockSync = null;
        }
        tracked.push(online);
        mockChannel = online.connection.getConnection().channel();
        LDSkills.CATS.forEach(id => cat(id).unlock(online));
        xp('mining').setLevel(online, 10);
        xp('farming').setLevel(online, 10);
        LDSkills.apply(online);
        online.setHealth(0);
        online.die(world.damageSources().genericKill());
        checks['原生死亡'] = online.isDeadOrDying();
        online = server.getPlayerList().respawn(online, false, Java.loadClass('net.minecraft.world.entity.Entity$RemovalReason').KILLED);
        tracked.push(online);
        var after = modifier(online, 'apothic_attributes:mining_speed', 'liandong:skill_mining_l0');
        checks['原生重生自动恢复属性且不叠加'] = near(after.amount, 0.2) && after.count === 1 && near(online.getMaxHealth(), 25);
        notes['重生'] = after;
        server.getPlayerList().remove(online); online = null;
      });
      run('丰收', function() {
        var p = fresh('LDK4Harvest'); xp('mining').setLevel(p, 20); xp('farming').setLevel(p, 20);
        drops();
        var mined = dig(p, 'minecraft:iron_ore', 50, Item.of('minecraft:iron_pickaxe'));
        var ore = drops()['minecraft:raw_iron'] || 0;
        checks['50块矿石全部真实挖出'] = mined === 50;
        checks['矿石丰收65至95份'] = ore >= 65 && ore <= 95;
        var EH = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
        var Mutable = Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
        var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
        var Key = Java.loadClass('net.minecraft.resources.ResourceKey');
        var pick = Item.of('minecraft:iron_pickaxe'), enchants = new Mutable(pick.getEnchantments());
        enchants.set(server.registryAccess().registryOrThrow(Registries.ENCHANTMENT)
          .getHolderOrThrow(Key.create(Registries.ENCHANTMENT, RL.parse('minecraft:silk_touch'))), 1);
        EH.setEnchantments(pick, enchants.toImmutable());
        dig(p, 'minecraft:iron_ore', 20, pick);
        var silk = drops();
        checks['精准采集20块无丰收'] = silk['minecraft:iron_ore'] === 20 && !silk['minecraft:raw_iron'];
        dig(p, 'minecraft:wheat[age=7]', 30, Item.of('minecraft:iron_hoe'));
        var mature = drops()['minecraft:wheat'] || 0;
        checks['30株成熟小麦有丰收'] = mature > 30 && mature <= 60;
        dig(p, 'minecraft:wheat[age=3]', 10, Item.of('minecraft:iron_hoe'));
        var young = drops();
        checks['10株未熟小麦无额外产出'] = !young['minecraft:wheat'] && young['minecraft:wheat_seeds'] === 10;
        notes['真实掉落'] = {ore: ore, silk: silk, matureWheat: mature, young: young};
      });
      run('订单经验', function() {
        var p = fresh('LDK4Orders'); login(p); p.getInventory().clearContent();
        // X1：同张单只能交一次；寻找同一天两张同系委托，保留「每天每系只奖一次」断言。
        var date = Java.loadClass('java.time.LocalDate').parse(LDShop.today()), pair = null, orderDate = '';
        for (var offset = 0; offset < 60 && !pair; offset++) {
          orderDate = String(date.plusDays(offset));
          var daily = LDShop.todayOrders(p, orderDate);
          for (var i = 0; i < daily.length && !pair; i++) for (var j = i + 1; j < daily.length; j++)
            if (LDShop.cfg.orders[daily[i]].skill === LDShop.cfg.orders[daily[j]].skill) { pair = [daily[i],daily[j]]; break; }
        }
        if (!pair) throw Error('60天内未找到两张同系委托');
        var skill = LDShop.cfg.orders[pair[0]].skill;
        pair.forEach((key, i) => { var o = LDShop.cfg.orders[key]; p.getInventory().setItem(i, Item.of(o.item, o.count)); });
        var NativeIo = Java.loadClass('net.minecraft.nbt.NbtIo');
        var LevelRes = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
        // 和既有经济场景一样，非在线测试玩家显式保存真实玩家 NBT，交易/落盘核验仍走生产路径。
        var save = pl => NativeIo.writeCompressed(pl.saveWithoutId(new NBT()), String(server.getWorldPath(LevelRes.PLAYER_DATA_DIR)) + '/' + pl.uuid + '.dat');
        var first = LDShop.transact(server, p, 'sell', pair[0], orderDate, save), a = xp(skill).getTotal(p);
        var second = LDShop.transact(server, p, 'sell', pair[1], orderDate, save), b = xp(skill).getTotal(p);
        checks['每日首单对应技能经验50'] = a === 50 && first.indexOf(LDShop.cfg.skill_names[skill] + '经验 +50') >= 0;
        checks['同日同系第二单不加经验'] = b === a && second.indexOf('经验') < 0;
        var guild = server.getCommands().getDispatcher().getRoot().getChild('guild');
        checks['研习与重置命令已移除'] = guild.getChild('study') === null && guild.getChild('reset') === null;
        notes['订单'] = {first: first, second: second, xp: [a, b], keys: pair, skill: skill, day: orderDate};
      });
      run('升级反馈', function() {
        var p = fresh('LDK4Feedback'); login(p); p.getInventory().clearContent();
        xp('mining').setTotal(p, xp('mining').getRequiredTotal(p, 0) - 1);
        LDSkillFeedback.check(p);
        dig(p, 'minecraft:stone', 1, Item.of('minecraft:iron_pickaxe'));
        LDSkillFeedback.check(p);
        var line = LDSkillFeedback.lastLine(p);
        checks['挖石升级提示带奖励无加点'] = line.indexOf('升到 1 级') >= 0 && line.indexOf('铜') >= 0 && line.indexOf('加点') < 0;
        checks['升级实际到账2铜'] = balance(p) === 2;
        notes['升级动作栏'] = line;
      });
      run('满背包补发', function() {
        var p = fresh('LDK4Full'); login(p);
        for (var slot = 0; slot < 36; slot++) p.getInventory().setItem(slot, Item.of('minecraft:cobblestone', 64));
        xp('mining').setLevel(p, 1);
        LDSkillFeedback.check(p); var line = LDSkillFeedback.lastLine(p);
        checks['满背包属性立即生效铜币暂存'] = near(modifier(p, 'apothic_attributes:mining_speed', 'liandong:skill_mining_l0').amount, 0.02) && Number(p.persistentData.getLong('liandong_skill_copper')) === 2 && balance(p) === 0 && line.indexOf('整理背包') >= 0;
        LDSkillFeedback.check(p);
        checks['满背包扫描不中断且保留待发'] = Number(p.persistentData.getLong('liandong_skill_copper')) === 2;
        p.getInventory().setItem(1, Item.empty); LDSkillFeedback.check(p);
        checks['空一槽足额补发清零'] = balance(p) === 2 && Number(p.persistentData.getLong('liandong_skill_copper')) === 0;
        LDSkillFeedback.check(p);
        checks['再次扫描不重发'] = balance(p) === 2;
        for (var j = 0; j < 36; j++) p.getInventory().setItem(j, Item.of('minecraft:cobblestone', 64));
        xp('mining').setLevel(p, 2); LDSkillFeedback.check(p);
        p = rejoin(p);
        checks['满背包重进保留4铜待发'] = Number(p.persistentData.getLong('liandong_skill_copper')) === 4 && balance(p) === 0;
        p.getInventory().setItem(1, Item.empty); LDSkillFeedback.check(p); LDSkillFeedback.check(p);
        checks['重进后足额补发且不重发'] = balance(p) === 4 && Number(p.persistentData.getLong('liandong_skill_copper')) === 0;
      });
      run('审计', function() {
        server.runCommandSilent('guild-audit');
        var audit = JsonIO.read('kubejs/exported/liandong-economy-audit.json');
        checks['公会审计零失败'] = audit.failed.length === 0;
        notes['审计'] = {total: Object.keys(audit.checks).length, failed: audit.failed};
      });
    } catch (err) { error = String(err); }
    finally {
      if (mockSync && eventBus) eventBus.unregister(mockSync);
      if (online) { try { server.getPlayerList().remove(online); } catch (err) { notes['清理异常'] = String(err); } }
      if (mockChannel) { try { mockChannel.finishAndReleaseAll(); } catch (err) { notes['通道清理异常'] = String(err); } }
      tracked.forEach(p => LDSkillFeedback.forget(p));
    }
    checks['场景执行完成'] = true;
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
