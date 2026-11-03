// PHASES: run
// T11 收藏：原生假玩家走真实统计/破坏/背包路径（LDTest.player 不记 FakePlayer 的排除规则）；只用于隔离临时世界。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var S = Java.loadClass('net.minecraft.stats.Stats');
    var BP = Java.loadClass('net.minecraft.core.BlockPos');
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var cat = id => API.getCategory(RL.parse('liandong:' + id)).get();
    var xp = id => cat(id).getExperience().get();
    var balance = p => LDShop.balance(LDShop.snapshot(p));
    var count = function (p, id) {
      var n = 0;
      for (var i = 0; i < 36; i++) { var s = p.getInventory().getItem(i); if (String(s.id) === id) n += s.getCount(); }
      return n;
    };
    var claimed = (p, id) => Number(p.persistentData.getCompound('liandong_col_claimed').getInt(id));
    var harvestN = (p, id) => Number(p.persistentData.getCompound('liandong_col_harvest').getInt(id));
    var digested = (p, id) => Number(p.persistentData.getCompound('liandong_col_deposit').getInt(id));
    var item = (g, x, y) => g.getSlot(x, y).getItem();
    var name = (g, x, y) => String(item(g, x, y).getHoverName().getString());
    var lore = function (g, x, y) {
      var v = item(g, x, y).get(Components.LORE), a = [];
      if (v) { var it = v.lines().iterator(); while (it.hasNext()) a.push(String(it.next().getString())); }
      return a.join('\n');
    };
    var open = function (p, page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page);
      if (!p.containerMenu.data) throw Error('没有生成真实 CustomChestMenu');
      return p.containerMenu.data;
    };
    var run = function (label, fn) {
      console.info('[场景T11] 开始 ' + label);
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    };
    var tracked = [];
    var fresh = function (label) {
      var p = LDTest.player(server, label);
      LDSkills.CATS.forEach(id => cat(id).unlock(p));
      tracked.push(p);
      return p;
    };
    var blockStat = function (p, block, n) { p.getStats().add(S.BLOCK_MINED.get(Reg.BLOCK.get(RL.parse(block))), n); };
    var prep = function (p, x, y, z) {
      for (var cx = (x - 16) >> 4; cx <= (x + 16) >> 4; cx++)
        for (var cz = (z - 16) >> 4; cz <= (z + 16) >> 4; cz++) world.setChunkForced(cx, cz, true);
      p.setPos(x + 0.5, y + 1, z + 2.5);
      p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_hoe'));
    };
    try {
      var sp = world.getSharedSpawnPos(), bx = sp.x + 380, by = 220, bz = sp.z + 380;

      run('统计门槛与发奖', function () {
        var p = fresh('LDT11Mining');
        p.getInventory().clearContent();
        var b0 = balance(p), x0 = xp('mining').getTotal(p);
        blockStat(p, 'minecraft:coal_ore', 130);
        LDCollections.check(p);
        notes['煤矿130'] = {claimed: claimed(p, 'coal'), coins: balance(p) - b0, xp: xp('mining').getTotal(p) - x0};
        checks['煤矿130到Ⅱ级'] = claimed(p, 'coal') === 2;
        checks['两级实发20铜'] = balance(p) - b0 === 20;
        checks['两级实发40采矿经验'] = xp('mining').getTotal(p) - x0 === 40;
        blockStat(p, 'minecraft:coal_ore', 270);
        LDCollections.check(p);
        notes['煤矿400'] = {claimed: claimed(p, 'coal'), relic: count(p, 'relics:relic_experience_bottle')};
        checks['Ⅲ级发遗物经验瓶'] = count(p, 'relics:relic_experience_bottle') === 1;
      });

      run('重复检查不重发', function () {
        var p = fresh('LDT11Repeat');
        p.getInventory().clearContent();
        blockStat(p, 'minecraft:iron_ore', 32);
        LDCollections.check(p);
        var b1 = balance(p), c1 = claimed(p, 'iron'), x1 = xp('mining').getTotal(p);
        LDCollections.check(p);
        checks['第二次不发钱'] = balance(p) === b1;
        checks['第二次不再记档'] = claimed(p, 'iron') === c1;
        checks['第二次不加经验'] = xp('mining').getTotal(p) === x1;
      });

      run('只数长熟的作物', function () {
        var p = fresh('LDT11Crop');
        p.getInventory().clearContent();
        prep(p, bx, by, bz);
        world.getBlock(bx, by - 1, bz).set('minecraft:farmland');
        world.getBlock(bx, by, bz).set('minecraft:wheat', {age: '3'});
        p.gameMode.destroyBlock(new BP(bx, by, bz));
        checks['青麦不加收藏'] = harvestN(p, 'wheat') === 0;
        world.getBlock(bx, by, bz).set('minecraft:wheat', {age: '7'});
        p.gameMode.destroyBlock(new BP(bx, by, bz));
        checks['熟麦加1'] = harvestN(p, 'wheat') === 1;
        notes['小麦'] = {harvest: harvestN(p, 'wheat'), claimed: claimed(p, 'wheat')};
      });

      run('背包满不吞奖励', function () {
        var p = fresh('LDT11Full');
        p.getInventory().clearContent();
        blockStat(p, 'minecraft:iron_ore', 32);
        for (var i = 0; i < 36; i++) p.getInventory().setItem(i, Item.of('minecraft:stone', 64));
        var b0 = balance(p);
        LDCollections.check(p);
        checks['满背包不发钱'] = balance(p) === b0;
        checks['满背包不记已领'] = claimed(p, 'iron') === 0;
        p.getInventory().setItem(0, Item.empty);
        LDCollections.check(p);
        checks['腾格后补发5铜'] = balance(p) - b0 === 5;
        checks['腾格后记Ⅰ级'] = claimed(p, 'iron') === 1;
      });

      run('收藏点里程碑只发一次', function () {
        var p = fresh('LDT11Points');
        p.getInventory().clearContent();
        var plan = [['minecraft:coal_ore', 130], ['minecraft:iron_ore', 32], ['minecraft:copper_ore', 32],
          ['minecraft:gold_ore', 16], ['minecraft:redstone_ore', 16], ['minecraft:lapis_ore', 16],
          ['minecraft:diamond_ore', 8], ['minecraft:nether_quartz_ore', 32], ['minecraft:obsidian', 8]];
        plan.forEach(r => blockStat(p, r[0], r[1]));
        LDCollections.check(p);
        var pts = LDCollections.points(p);
        checks['收藏点正好10'] = pts === 10;
        checks['10点发磁铁升级'] = count(p, 'sophisticatedbackpacks:magnet_upgrade') === 1;
        LDCollections.check(p);
        checks['再查不重发磁铁'] = count(p, 'sophisticatedbackpacks:magnet_upgrade') === 1;
        notes['里程碑'] = {points: pts, magnet: count(p, 'sophisticatedbackpacks:magnet_upgrade')};
      });

      run('上交机器产物', function () {
        var p = fresh('LDT11Deposit');
        p.getInventory().clearContent();
        p.getInventory().setItem(0, Item.of('create:brass_ingot', 40));
        p.getInventory().setItem(1, Item.of('minecraft:diamond', 1));
        var msg = LDCollections.deposit(p);
        notes['上交消息'] = msg;
        checks['黄铜被扣光'] = count(p, 'create:brass_ingot') === 0;
        checks['钻石还在'] = count(p, 'minecraft:diamond') === 1;
        checks['黄铜计40并到Ⅰ级'] = digested(p, 'brass') === 40 && claimed(p, 'brass') === 1;
        checks['没有可交的会提示'] = String(LDCollections.deposit(p)).indexOf('没有可上交') >= 0;
      });

      run('击杀统计与死亡事件', function () {
        var p = fresh('LDT11Kill');
        p.getInventory().clearContent();
        for (var cx = (bx - 16) >> 4; cx <= (bx + 16) >> 4; cx++)
          for (var cz = (bz - 16) >> 4; cz <= (bz + 16) >> 4; cz++) world.setChunkForced(cx, cz, true);
        var type = Reg.ENTITY_TYPE.get(RL.parse('minecraft:zombie'));
        // 统计写入与 K3 首领录同路（注册表实例，避免 StatType 的对象身份缓存）。
        p.getStats().add(S.ENTITY_KILLED.get(type), 25);
        checks['僵尸击杀统计25'] = Number(p.getStats().getKilled(type)) === 25;
        var row = LDCollections.info(p).filter(r => r.id === 'zombie')[0];
        notes['僵尸行'] = {count: row.count, tier: row.tier, next: row.next, claimedBefore: claimed(p, 'zombie')};
        LDCollections.check(p);
        checks['僵尸收藏到Ⅰ级'] = claimed(p, 'zombie') === 1;
        // 真实死亡路径：KubeJS 的实体包装没有 hurt，用 die 触发原生死亡事件；回调若抛错会被本 run 捕获。
        p.setPos(bx + 0.5, by + 1, bz + 0.5);
        var z = type.create(world);
        z.setPos(bx + 0.5, by + 1, bz + 0.5);
        world.addFreshEntity(z);
        z.die(world.damageSources().playerAttack(p));
        checks['死亡事件不报错'] = true;
      });

      run('鱼获与繁殖读自定义统计', function () {
        var p = fresh('LDT11Fish');
        p.getInventory().clearContent();
        // StatType 的缓存按对象身份取注册表键：必须传 CUSTOM_STAT 注册表里的实例，不能新 parse 一个。
        p.getStats().add(S.CUSTOM.get(Reg.CUSTOM_STAT.get(RL.parse('minecraft:fish_caught'))), 10);
        LDCollections.check(p);
        checks['鱼获10到Ⅰ级'] = claimed(p, 'fish') === 1;
        p.getStats().add(S.CUSTOM.get(Reg.CUSTOM_STAT.get(RL.parse('minecraft:animals_bred'))), 10);
        LDCollections.check(p);
        checks['繁殖10到Ⅰ级'] = claimed(p, 'breed') === 1;
      });

      run('模组矿与模组Boss', function () {
        var p = fresh('LDT11Mod');
        p.getInventory().clearContent();
        blockStat(p, 'create:zinc_ore', 32);
        LDCollections.check(p);
        checks['锌矿32到Ⅰ级'] = claimed(p, 'zinc') === 1;
        var b1 = balance(p);
        LDCollections.check(p);
        checks['锌再查不重发'] = balance(p) === b1;
        var naga = Reg.ENTITY_TYPE.get(RL.parse('twilightforest:naga'));
        p.getStats().add(S.ENTITY_KILLED.get(naga), 1);
        LDCollections.check(p);
        checks['娜迦1杀到Ⅰ级'] = claimed(p, 'naga') === 1;
        notes['模组矿与Boss'] = {zinc: claimed(p, 'zinc'), naga: claimed(p, 'naga')};
      });

      run('模组作物只数长熟的', function () {
        var p = fresh('LDT11ModCrop');
        p.getInventory().clearContent();
        prep(p, bx + 20, by, bz);
        world.getBlock(bx + 20, by - 1, bz).set('minecraft:farmland');
        world.getBlock(bx + 20, by, bz).set('farmersdelight:cabbages', {age: '6'});
        p.gameMode.destroyBlock(new BP(bx + 20, by, bz));
        checks['青卷心菜不加收藏'] = harvestN(p, 'cabbage') === 0;
        world.getBlock(bx + 20, by, bz).set('farmersdelight:cabbages', {age: '7'});
        p.gameMode.destroyBlock(new BP(bx + 20, by, bz));
        checks['熟卷心菜加1'] = harvestN(p, 'cabbage') === 1;
        world.getBlock(bx + 20, by, bz).set('farmersdelight:onions', {age: '7'});
        p.gameMode.destroyBlock(new BP(bx + 20, by, bz));
        checks['熟洋葱加1'] = harvestN(p, 'onion') === 1;
        notes['模组作物'] = {cabbage: harvestN(p, 'cabbage'), onion: harvestN(p, 'onion')};
      });

      run('上交机器产物与鱼', function () {
        var p = fresh('LDT11ModDeposit');
        p.getInventory().clearContent();
        p.getInventory().setItem(0, Item.of('create:electron_tube', 20));
        p.getInventory().setItem(1, Item.of('tide:bluegill', 3));
        p.getInventory().setItem(2, Item.of('minecraft:diamond', 1));
        var msg = LDCollections.deposit(p);
        notes['模组上交'] = msg;
        checks['电子管被扣光'] = count(p, 'create:electron_tube') === 0;
        checks['蓝鳃鱼被扣光'] = count(p, 'tide:bluegill') === 0;
        checks['模组上交钻石还在'] = count(p, 'minecraft:diamond') === 1;
        checks['电子管计20到Ⅰ级'] = digested(p, 'electron_tube') === 20 && claimed(p, 'electron_tube') === 1;
        checks['蓝鳃鱼计3'] = digested(p, 'bluegill') === 3;
      });

      run('收藏页能打开', function () {
        var p = fresh('LDT11Gui');
        p.getInventory().clearContent();
        var g = open(p, 'collections');
        notes['收藏页标题'] = name(g, 4, 0);
        checks['收藏页标题'] = name(g, 4, 0) === '收藏';
        checks['六系入口都在'] = [1, 2, 3, 4, 5, 6].every(x => !item(g, x, 1).isEmpty());
        checks['上交按钮在'] = String(item(g, 1, 2).id) === 'minecraft:hopper';
        var g2 = open(p, 'col_mining');
        checks['采矿页标题'] = name(g2, 4, 0) === '收藏 · 采矿';
        checks['采矿页七格进度'] = [1, 2, 3, 4, 5, 6, 7].every(x => !item(g2, x, 1).isEmpty());
        checks['采矿页17格含锌'] = !item(g2, 3, 3).isEmpty() && item(g2, 4, 3).isEmpty() && name(g2, 5, 2).indexOf('锌') >= 0;
        checks['进度条写在说明里'] = lore(g2, 1, 1).indexOf('▮') >= 0;
        notes['采矿页首格'] = {name: name(g2, 1, 1), lore: lore(g2, 1, 1)};
        var g3 = open(p, 'col_points');
        checks['收藏点页七档'] = [1, 2, 3, 4, 5, 6, 7].every(x => !item(g3, x, 1).isEmpty());
        checks['收藏点页10档'] = !item(g3, 3, 2).isEmpty() && item(g3, 4, 2).isEmpty();
        var g4 = open(p, 'atlas');
        checks['图鉴收藏入口在2,2'] = String(item(g4, 2, 2).id) === 'minecraft:item_frame' && lore(g4, 2, 2).indexOf('收藏点') >= 0;
        notes['图鉴收藏'] = lore(g4, 2, 2);
        p.doCloseContainer();
      });

      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally {
      tracked.forEach(p => {
        try { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); } catch (err) { notes['关屏清理'] = String(err); }
        try { LDSkillFeedback.forget(p); } catch (err) { notes['反馈清理'] = String(err); }
      });
      var left = LDTest.cleanup(server);
      if (left.length) notes['夹具清理'] = left;
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
