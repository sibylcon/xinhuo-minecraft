// PHASES: run
// 薪火精品化重塑 P0 + W4 核心机制实机短测：
// 覆盖 XHCore 27页注册 / XHUiBus 3级仲裁与无红字HUD / XHFx 10大高光 / Lightman钱包联合结算与原子回滚 /
// 全27页防丢物遍历与第2页下界石英 / 淬火炉台+0→+3连点锻打 / Patchouli《薪火录》原生加载 / 首进猎场免票与16技能10阶上限
var P0OverhaulVerify = { checks: {}, notes: {}, errors: [] };

ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(src => src.hasPermission(2)).executes(ctx => {
      var s = P0OverhaulVerify, server = ctx.source.server;
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String'))), error = '';
      var WalletItem = Java.loadClass('io.github.lightman314.lightmanscurrency.common.items.WalletItem');
      var WalletHandler = Java.loadClass('io.github.lightman314.lightmanscurrency.common.attachments.WalletHandler');
      var ItemModBook = Java.loadClass('vazkii.patchouli.common.item.ItemModBook');
      var BookRegistry = Java.loadClass('vazkii.patchouli.common.book.BookRegistry');
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
      var Stack = Java.loadClass('net.minecraft.world.item.ItemStack');

      function ok(k, v, note) { s.checks[k] = !!v; if (note !== undefined) s.notes[k] = note; }

      try {
        if (phase === 'run') {
          // 1. XHCore & 27 页注册完整性
          var pages = XHCore.pages.list();
          ok('XHCore与27页全部注册', pages.length === 27 && XHCore.text.formatCoins(185) === '1 金 85 铜', { count: pages.length });

          var p = LDTest.online(server, 'P0OverhaulProbe');
          p.getInventory().clearContent();

          // 2. XHUiBus 3级仲裁 + 私有无红字侧边栏 HUD + XHFx 10大预设
          var p0Sent = XHUiBus.action(p, 0, 40, '§cP0 门禁测试');
          var p2Blocked = !XHUiBus.action(p, 2, 0, '§bP2 经验条不应顶掉P0');
          ok('ActionBar_P0拦截P2生效', p0Sent && p2Blocked, { p0Sent: p0Sent, p2Blocked: p2Blocked });

          var hudOk = false;
          try {
            XHUiBus.syncHud(p, true);
            XHCore.prefs.setBool(p, 'xh_hud_enabled', false);
            XHCore.prefs.setBool(p, 'xh_hud_enabled', true);
            hudOk = true;
          } catch (hudErr) {
            s.errors.push('hud:' + hudErr);
          }
          ok('私有5行无红字HUD发包正常', hudOk);

          var fxOk = true;
          ['promotion', 'research', 'trial_complete', 'trial_progress', 'quench_success', 'quench_fail', 'hearth', 'teleport', 'boss_first_kill', 'denied'].forEach(function (k) {
            if (!XHFx.play(p, k, { stageName: '二阶·开拓', name: '水轮', area: '古原', current: 3, target: 5, level: 4, branch: '战', title: '主城', message: '§c测试拦截', broadcast: false })) fxOk = false;
          });
          ok('XHFx全部10大高光预设0报错', fxOk);

          // 3. Lightman 钱包 + 主背包联合结算（装钱包放 2 金，主背包 0 散币，买石砖 24 铜 -> 剩余 176 铜）
          var wallet = Item.of('lightmanscurrency:wallet_copper');
          var wrapper = WalletItem.getDataWrapper(wallet);
          var cont = wrapper.getContents();
          cont.setItem(0, Item.of('lightmanscurrency:coin_gold', 2)); // 200 铜
          wrapper.setContents(cont, null);
          WalletHandler.get(p).setWallet(wallet);

          var balBefore = LDShop.totalBalance(p);
          var snapBefore = LDShop.balance(LDShop.snapshot(p));
          LDShop.transact(server, p, 'sysbuy', 'bricks'); // 24 铜，得 64 石砖
          var balAfterBuy = LDShop.totalBalance(p);
          var bricksCount = 0;
          for (var bi = 0; bi < 36; bi++) {
            var st = p.getInventory().getItem(bi);
            if (String(st.id) === 'minecraft:stone_bricks') bricksCount += Number(st.getCount());
          }
          // 卖回 1 份圆石测试收款自动入钱包
          p.give(Item.of('minecraft:cobblestone', 64));
          var sellKey = LDShop.cfg.system.sell.cobblestone ? 'cobblestone' : Object.keys(LDShop.cfg.system.sell)[0];
          var expectedSellPrice = LDShop.price(sellKey);
          if (sellKey !== 'cobblestone') {
            var sObj = LDShop.cfg.system.sell[sellKey];
            p.give(Item.of(sObj.item, sObj.count));
          }
          LDShop.transact(server, p, 'syssell', sellKey);
          var balAfterSell = LDShop.totalBalance(p);
          var walletAfterSell = LDShop.walletBalance(p);
          ok('Lightman钱包联合扣款与找零入钱包守恒',
            balBefore === 200 && snapBefore === 200 && balAfterBuy === 176 && bricksCount === 64 &&
            balAfterSell === 176 + expectedSellPrice && walletAfterSell === 176 + expectedSellPrice && !LDShop.hasPending(p),
            { balBefore: balBefore, balAfterBuy: balAfterBuy, bricksCount: bricksCount, expectedSellPrice: expectedSellPrice, balAfterSell: balAfterSell, walletAfterSell: walletAfterSell });

          // 4. 遍历全部 27 页菜单：0 异常、防丢物、底栏 (4,5) 与 (8,5) 完好 + 薪火百货第2页下界石英可见
          p.getInventory().clearContent();
          p.getInventory().setItem(0, Item.of('minecraft:diamond', 7));
          var all27Ok = true, badPages = [];
          pages.forEach(function (pg) {
            try {
              LDGui.open(p, pg);
              var m = p.containerMenu;
              var closeId = String(m.getSlot(53).getItem().id);
              var statusId = String(m.getSlot(49).getItem().id);
              var dia = Number(p.getInventory().getItem(0).getCount());
              var ready = LDGui.inventoryReady(p);
              if (!ready || closeId !== 'minecraft:barrier' || !statusId || statusId === 'minecraft:air' || dia !== 7) {
                all27Ok = false;
                badPages.push({ pg: pg, ready: ready, closeId: closeId, statusId: statusId, dia: dia });
              }
              p.doCloseContainer();
            } catch (pgErr) {
              all27Ok = false;
              badPages.push({ pg: pg, err: String(pgErr) });
            }
          });
          // 检验 shop 出售页第 2 页有下界石英且未被 (4,5) 覆写
          LDGui.open(p, 'shop', { tab: 'sell', pageIdx: 1 });
          var foundQuartz = false;
          for (var sl = 0; sl < 45; sl++) {
            if (String(p.containerMenu.getSlot(sl).getItem().id) === 'minecraft:quartz') foundQuartz = true;
          }
          p.doCloseContainer();
          ok('全部27页0报错防丢物与底栏锁死', all27Ok, { badPages: badPages });
          ok('薪火百货出售第2页下界石英可见', foundQuartz);

          // 5. 淬火炉台 GUI 丝滑连点 +0 -> +1 -> +2 -> +3（钱包扣费 + 背包寻石）
          p.getInventory().clearContent();
          p.getInventory().setItem(0, Item.of('minecraft:iron_sword', 1));
          p.getInventory().setItem(1, Item.of('kubejs:enhancement_attack_1', 1));
          p.getInventory().setItem(2, Item.of('kubejs:enhancement_attack_2', 1));
          p.getInventory().setItem(3, Item.of('kubejs:enhancement_attack_3', 1));
          var balPreQuench = LDShop.totalBalance(p);
          var r1 = LDQuench.guiForge(p, 0, 'attack', null);
          var r2 = LDQuench.guiForge(p, 0, 'attack', null);
          var r3 = LDQuench.guiForge(p, 0, 'attack', null);
          var swordLv = LDQuench.level(server, p.getInventory().getItem(0));
          var balPostQuench = LDShop.totalBalance(p);
          var expectedFee = Number(LDQuench.cfg.steps[0].fee) + Number(LDQuench.cfg.steps[1].fee) + Number(LDQuench.cfg.steps[2].fee);
          ok('淬火炉台连点+0到+3与钱包扣费精准',
            r1.success && r2.success && r3.success && swordLv === 3 && (balPreQuench - balPostQuench) === expectedFee,
            { swordLv: swordLv, spent: balPreQuench - balPostQuench, expectedFee: expectedFee });

          // 6. Patchouli 《薪火录》原生注册表加载核验
          var chronicleBook = null;
          try {
            chronicleBook = BookRegistry.INSTANCE.books.get(RL.parse('patchouli:xinhuo_chronicle'));
          } catch (bkErr) {
            s.errors.push('patchouli:' + bkErr);
          }
          var bookItem = Item.of('patchouli:guide_book[patchouli:book="patchouli:xinhuo_chronicle"]');
          var gotFromItem = ItemModBook.getBook(bookItem);
          ok('Patchouli薪火录原生加载非空', !!chronicleBook && !!gotFromItem, {
            regFound: !!chronicleBook, itemFound: !!gotFromItem
          });

          // 7. W4 新手首进猎场 I 免通行费 + 16 技能 10 阶上限解锁
          var h1Offer = LDServices.preview(p, 'hunting_1');
          var capsLen = LDSkills.cfg.reward_level_caps.length;
          var capLast = LDSkills.cfg.reward_level_caps[capsLen - 1];
          ok('新手首进猎场I免费且16技能解封至Lv60',
            h1Offer.cost === 0 && h1Offer.freeFirst === true && capsLen === 10 && capLast === 60,
            { h1Cost: h1Offer.cost, freeFirst: h1Offer.freeFirst, caps: LDSkills.cfg.reward_level_caps });

          var cl = LDTest.cleanup(server);
          if (cl.length) s.errors.push('cleanup:' + cl.join(';'));
        }
      } catch (err) {
        error = String(err);
        s.errors.push(phase + ':' + error);
      }

      var out = { checks: s.checks, notes: s.notes, error: error };
      if (s.errors.length) out.notes['错误列表'] = s.errors;
      JsonIO.write('kubejs/exported/scenario.json', out);
      return 1;
    }))));
