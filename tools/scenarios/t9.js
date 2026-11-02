// PHASES: run
// T9 钱的去处：淬炼手续费（原生右键锻造台）、系统收购（T15 起随卖量浮动，价格公式由 t15 覆盖）、便利品购买、面板买/卖两页；只用于临时世界。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var FP = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory');
    var GP = Java.loadClass('com.mojang.authlib.GameProfile');
    var UUID = Java.loadClass('java.util.UUID');
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
    var BHR = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
    var Vec3 = Java.loadClass('net.minecraft.world.phys.Vec3');
    var BP = Java.loadClass('net.minecraft.core.BlockPos');
    var Dir = Java.loadClass('net.minecraft.core.Direction');
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var NbtIo = Java.loadClass('net.minecraft.nbt.NbtIo');
    var Resource = Java.loadClass('net.minecraft.world.level.storage.LevelResource');
    var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
    var Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
    var API = Java.loadClass('net.puffish.skillsmod.api.SkillsAPI');
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var tracked = [];
    // 交易要读回玩家 .dat 确认提交；不在玩家列表的夹具必须自己写盘（同 K3 场景）。
    var save = p => NbtIo.writeCompressed(p.saveWithoutId(new NBT()), String(server.getWorldPath(Resource.PLAYER_DATA_DIR)) + '/' + p.uuid + '.dat');
    var tx = (p, kind, key) => LDShop.transact(server, p, kind, key, null, save);
    var balance = p => LDShop.balance(LDShop.snapshot(p));
    var count = function (p, id) {
      var n = 0;
      for (var i = 0; i < 36; i++) { var s = p.getInventory().getItem(i); if (String(s.id) === id) n += s.getCount(); }
      return n;
    };
    var invText = p => LDShop.snapshot(p).map(s => String(s)).join('|');
    var fresh = function (label) {
      var p = LDTest.player(server, label);
      LDSkills.CATS.forEach(id => API.getCategory(RL.parse('liandong:' + id)).get().unlock(p));
      tracked.push(p); return p;
    };
    var open = function (p, page) {
      if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer();
      LDGui.open(p, page);
      if (!p.containerMenu.data) throw Error('没有生成真实 CustomChestMenu');
      return p.containerMenu.data;
    };
    var item = (g, x, y) => g.getSlot(x, y).getItem();
    var name = (g, x, y) => String(item(g, x, y).getHoverName().getString());
    var lore = function (g, x, y) {
      var v = item(g, x, y).get(Components.LORE), a = [];
      if (v) { var it = v.lines().iterator(); while (it.hasNext()) a.push(String(it.next().getString())); }
      return a.join('\n');
    };
    var click = (p, x, y) => p.containerMenu.clicked(y * 9 + x, 0, Click.PICKUP, p);
    var grid = i => [1 + i % 7, 1 + Math.floor(i / 7)];
    var run = function (label, fn) {
      console.info('[场景T9] 开始 ' + label);
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    };
    try {
      run('淬炼手续费', function () {
        var p = FP.get(world, new GP(UUID.randomUUID(), 'LDScenarioT9'));
        var sp = world.getSharedSpawnPos(), x = sp.x + 220, y = 200, z = sp.z + 220;
        world.getBlock(x, y - 1, z).set('minecraft:stone');
        world.getBlock(x, y, z).set('minecraft:smithing_table');
        p.setPos(x + 0.5, y, z + 2.5);
        p.getInventory().clearContent();
        p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_sword'));
        p.setItemInHand(Hand.OFF_HAND, Item.of('apotheosis:mysterious_scrap_metal', 2));
        p.setShiftKeyDown(true);
        var hit = new BHR(new Vec3(x + 0.5, y + 1, z + 0.5), Dir.UP, new BP(x, y, z), false);
        // ① 0 铜：先取收费函数的原话，再走真实右键确认既没扣料也没动装备。
        var pay = LDQuench.charge(p);
        notes['没钱原话'] = String(pay.msg);
        checks['没钱时写明要 2 铜'] = pay.failed === true && String(pay.msg).indexOf('要 2 铜') >= 0;
        var before = invText(p);
        p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit);
        checks['0 铜右键不扣料不动装备'] = invText(p) === before && p.getOffHandItem().getCount() === 2
          && LDQuench.level(server, p.getMainHandItem()) === 0 && String(p.getMainHandItem().id) === 'minecraft:diamond_sword';
        checks['0 铜右键不打开容器'] = p.containerMenu === p.inventoryMenu;
        // ② 10 铜：手续费 2 铜，第一档必成。
        p.getInventory().setItem(5, Item.of('lightmanscurrency:coin_copper', 10));
        p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit);
        notes['10 铜淬炼后'] = {level: LDQuench.level(server, p.getMainHandItem()), coins: balance(p), mat: p.getOffHandItem().getCount()};
        checks['10 铜冲一级扣 2 铜耗 1 料'] = LDQuench.level(server, p.getMainHandItem()) === 1 && balance(p) === 8
          && p.getOffHandItem().getCount() === 1;
        // 提示尾注是拼给人看的那一句，单独调一次取文本核字。
        checks['提示带手续费尾注'] = String(LDQuench.tellResult(p, p.getMainHandItem(), {result: 'keep', level: 1}, 2)).indexOf('（手续费 2 铜）') >= 0;
        // ③ 带钱拿着错料右键：不该收钱（此时身上有 8 铜，够付 2 铜；材料和装备都不动）。
        var coins = balance(p);
        p.setItemInHand(Hand.OFF_HAND, Item.of('minecraft:stick'));
        notes['错料前'] = {副手: String(p.getOffHandItem()), 铜: coins};
        p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit);
        notes['错料后'] = {副手: String(p.getOffHandItem()), 铜: balance(p), level: LDQuench.level(server, p.getMainHandItem())};
        checks['错料不收手续费'] = balance(p) === coins && LDQuench.level(server, p.getMainHandItem()) === 1;
        // ④ 满级带着钱右键：也不收钱、不耗料。
        var Registries = Java.loadClass('net.minecraft.core.registries.Registries');
        var Key = Java.loadClass('net.minecraft.resources.ResourceKey');
        var EH = Java.loadClass('net.minecraft.world.item.enchantment.EnchantmentHelper');
        var Mutable = Java.loadClass('net.minecraft.world.item.enchantment.ItemEnchantments$Mutable');
        var holder = server.registryAccess().registryOrThrow(Registries.ENCHANTMENT)
          .getHolderOrThrow(Key.create(Registries.ENCHANTMENT, RL.parse('liandong:quench_weapon')));
        var m = new Mutable(p.getMainHandItem().getEnchantments());
        m.set(holder, 10);
        EH.setEnchantments(p.getMainHandItem(), m.toImmutable());
        var coinsAtMax = balance(p);
        notes['满级设定'] = {主手: String(p.getMainHandItem()), level: LDQuench.level(server, p.getMainHandItem()), 铜: coinsAtMax};
        p.setItemInHand(Hand.OFF_HAND, Item.of('apotheosis:arcane_sands', 2));
        p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit);
        notes['满级后'] = {副手: String(p.getOffHandItem()), 铜: balance(p), level: LDQuench.level(server, p.getMainHandItem())};
        checks['满级不收手续费'] = LDQuench.level(server, p.getMainHandItem()) === 10 && balance(p) === coinsAtMax
          && p.getOffHandItem().getCount() === 2;
        p.getInventory().clearContent();
      });

      run('系统收购钢锭', function () {
        var p = fresh('LDT9Sell');
        p.getInventory().clearContent();
        p.getInventory().setItem(0, Item.of('mekanism:ingot_steel', 8));
        var today = LDShop.today();
        LDShop.getLedger().market = {day: today, s: {}};
        var quote = LDShop.price('steel', today), msg = tx(p, 'syssell', 'steel');
        notes['钢锭收购'] = msg;
        checks['8 钢锭按现价到账'] = quote >= 1 && balance(p) === quote && count(p, 'mekanism:ingot_steel') === 0;
        checks['收购提示写到账和现价'] = String(msg).indexOf('成交，得 ' + quote + ' 铜') >= 0 && String(msg).indexOf('现价') >= 0;
      });

      run('收购卖到零价', function () {
        var p = fresh('LDT9Cap'), today = LDShop.today();
        p.getInventory().clearContent();
        LDShop.getLedger().market = {day: today, s: {}};
        for (var i = 0; i < 31; i++) p.getInventory().setItem(i, Item.of('minecraft:rotten_flesh', 64));
        var sales = 0, earned = 0, msg = '';
        while (sales <= 200) {
          var quote = LDShop.price('flesh', today);
          try { tx(p, 'syssell', 'flesh'); sales++; earned += quote; } catch (err) { msg = String(err); break; }
        }
        notes['收购到零价'] = {成交: sales, 铜: balance(p), 剩腐肉: count(p, 'minecraft:rotten_flesh')};
        checks['卖到零价前按现价累计到账'] = sales > 0 && sales <= 200 && balance(p) === earned && count(p, 'minecraft:rotten_flesh') === 1984 - sales * 32;
        checks['零价报过两天回来'] = msg.indexOf('最近收得太多了') >= 0;
        var before = invText(p);
        try { tx(p, 'syssell', 'flesh'); } catch (err) { msg = String(err); }
        checks['零价拒绝且背包不变'] = msg.indexOf('最近收得太多了') >= 0 && invText(p) === before;
      });

      run('便利品购买', function () {
        var p = fresh('LDT9Buy');
        p.getInventory().clearContent();
        var broke = '';
        try { tx(p, 'sysbuy', 'xp'); } catch (err) { broke = String(err); }
        checks['没钱买不了经验瓶'] = broke.indexOf('实体币不足') >= 0 && count(p, 'minecraft:experience_bottle') === 0;
        p.getInventory().setItem(0, Item.of('lightmanscurrency:coin_copper', 48));
        var msg = tx(p, 'sysbuy', 'xp');
        notes['买经验瓶'] = msg;
        checks['48 铜换 8 瓶'] = balance(p) === 0 && count(p, 'minecraft:experience_bottle') === 8;
        p.getInventory().clearContent();
        p.getInventory().setItem(0, Item.of('lightmanscurrency:coin_copper', 80));
        tx(p, 'sysbuy', 'backpack');
        checks['80 铜换背包'] = balance(p) === 0 && count(p, 'sophisticatedbackpacks:backpack') === 1;
      });

      run('买卖两页', function () {
        var p = fresh('LDT9Gui');
        p.getInventory().clearContent();
        var g = open(p, 'shop');
        notes['买页标题'] = name(g, 4, 0);
        checks['买页标题'] = name(g, 4, 0) === '系统商店 · 买';
        var buy = LDShop.cfg.system.buy, bk = Object.keys(buy);
        checks['买页每格都是商店货'] = bk.every(function (k, i) {
          var xy = grid(i);
          return String(item(g, xy[0], xy[1]).id) === buy[k].item && lore(g, xy[0], xy[1]).indexOf(buy[k].cost + ' 铜') >= 0;
        });
        checks['买页切换漏斗在 7,5'] = String(item(g, 7, 5).id) === 'minecraft:hopper' && name(g, 7, 5) === '去卖';
        var high = LDShop.featured().map(k => LDShop.cfg.system.sell[k].name);
        checks['买页状态写今日高价'] = high.length > 0 && high.every(n => lore(g, 4, 5).indexOf(n) >= 0);
        click(p, 7, 5);
        var s = p.containerMenu.data;
        notes['卖页标题'] = name(s, 4, 0);
        checks['切到卖页'] = name(s, 4, 0) === '系统商店 · 卖';
        var sell = LDShop.cfg.system.sell, sk = Object.keys(sell);
        checks['卖页每格都是收购货'] = sk.every(function (k, i) {
          var xy = grid(i);
          return String(item(s, xy[0], xy[1]).id) === sell[k].item && name(s, xy[0], xy[1]).indexOf('→ ' + LDShop.price(k) + ' 铜') >= 0;
        });
        checks['卖页切换箱子在 7,5'] = String(item(s, 7, 5).id) === 'minecraft:chest' && name(s, 7, 5) === '去买';
        notes['卖页钢铁'] = {name: name(s, grid(sk.indexOf('steel'))[0], grid(sk.indexOf('steel'))[1]),
          说明: lore(s, grid(sk.indexOf('steel'))[0], grid(sk.indexOf('steel'))[1])};
        click(p, 7, 5);
        checks['能切回买页'] = name(p.containerMenu.data, 4, 0) === '系统商店 · 买';
        var m = open(p, 'main');
        checks['主页商店格写今日高价'] = high.every(n => lore(m, 6, 1).indexOf(n) >= 0);
        p.doCloseContainer();
      });

      checks['场景执行完成'] = true;
    } catch (err) { error = String(err); }
    finally {
      tracked.forEach(p => {
        try { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); } catch (err) { notes['关屏清理'] = String(err); }
        try { LDShop.recover(p); } catch (err) { notes['事务恢复'] = String(err); }
      });
      var left = LDTest.cleanup(server);
      if (left.length) notes['夹具清理'] = left;
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
