// PHASES: setup,wait:90,finish
// 独立复核：一阶自然灌注、魔艺收藏收益、去重、旧领取记录与留料文案。
var XH13Review = {checks: {}, notes: {}, players: []};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
    .requires(s => s.hasPermission(2)).executes(ctx => {
      var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
      var server = ctx.source.server, world = server.overworld(), st = XH13Review, c = st.checks, n = st.notes;
      var Pos = Java.loadClass('net.minecraft.core.BlockPos'), Hand = Java.loadClass('net.minecraft.world.InteractionHand');
      var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult'), Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
      var Dir = Java.loadClass('net.minecraft.core.Direction'), Click = Java.loadClass('net.minecraft.world.inventory.ClickType');
      function test(label, fn) { try { fn(); } catch (err) { c[label] = false; n[label + '异常'] = String(err); } }
      function player(name) {
        var p = LDTest.player(server, name);
        p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
        p.initInventoryMenu(); LDLevel.refresh(p); LDSkillFeedback.check(p); st.players.push(p); return p;
      }
      function right(p, pos) {
        p.setPos(pos.x + 0.5, pos.y, pos.z + 2.5);
        return String(p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND,
          new Hit(new Vec(pos.x + 0.5, pos.y + 1, pos.z + 0.5), Dir.UP, pos, false)));
      }
      function row(p) { return LDCollections.info(p).filter(x => x.id === 'source_gem')[0]; }
      function claimed(p) { return Number(p.persistentData.getCompound('liandong_col_claimed').getInt('source_gem')); }
      function xp(p, cat) { return Number(LDSkills.experience(cat).getTotal(p)); }
      function balance(p) { return LDShop.balance(LDShop.snapshot(p)); }
      function menu(p) { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); LDGui.open(p, 'collections'); return p.containerMenu.data; }
      function lore(stack) {
        var lines = [], d = stack.get(Java.loadClass('net.minecraft.core.component.DataComponents').LORE);
        if (d) d.lines().forEach(x => lines.push(String(x.getString()))); return lines.join('\n');
      }
      function deposit(p) { menu(p); p.containerMenu.clicked(19, 0, Click.PICKUP, p); p.doCloseContainer(); }
      try {
        if (phase === 'setup') {
          var spawn = world.getSharedSpawnPos(), pos = new Pos(spawn.x + 40, 220, spawn.z + 40);
          st.pos = pos; st.cx = pos.x >> 4; st.cz = pos.z >> 4; world.setChunkForced(st.cx, st.cz, true);
          var mage = player('LDXH13ReviewMage'); st.mage = mage;
          test('自然灌注准备', () => {
            world.getBlock(pos.x, pos.y - 1, pos.z).set('minecraft:stone'); world.getBlock(pos.x, pos.y, pos.z).set('minecraft:air');
            mage.setItemInHand(Hand.MAIN_HAND, Item.of('ars_nouveau:imbuement_chamber')); right(mage, pos.below());
            c['一阶真实放置灌注室'] = String(world.getBlock(pos.x, pos.y, pos.z).id) === 'ars_nouveau:imbuement_chamber' && LDLevel.stage(mage) === 0;
            mage.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:lapis_lazuli')); right(mage, pos);
            c['真实右键投入青金石'] = String(world.getBlockEntity(pos).getItem(0).id) === 'minecraft:lapis_lazuli';
            st.tick = Number(server.tickCount);
          });
          test('首档收益与留料', () => {
            var p = player('LDXH13ReviewNew');
            p.getInventory().setItem(0, Item.of('ars_nouveau:source_gem', 16));
            p.setItemInHand(Hand.OFF_HAND, Item.of('ars_nouveau:source_gem', 4));
            var g = menu(p); n['魔艺分类说明'] = lore(g.getSlot(7, 1).getItem());
            c['魔源分类明确留四个并提示上交消耗'] = n['魔艺分类说明'].indexOf('魔源宝石×4') >= 0 && n['魔艺分类说明'].indexOf('扣光') >= 0;
            p.doCloseContainer();
            var before = balance(p), magic = xp(p, 'sorcery'), engineering = xp(p, 'engineering');
            deposit(p);
            c['真实菜单上交首档5铜与10魔艺不加工艺'] = row(p).count === 16 && claimed(p) === 1 && balance(p) === before + 5 && xp(p, 'sorcery') === magic + 10 && xp(p, 'engineering') === engineering;
            c['副手四个保留且未签本人研究'] = p.getOffHandItem().getCount() === 4 && LDLevel.research(p, 'xh1:research_source_gem') === 0;
            var after = balance(p), afterXp = xp(p, 'sorcery'); deposit(p); LDCollections.check(p);
            c['重复上交和检查不重发'] = balance(p) === after && xp(p, 'sorcery') === afterXp && row(p).count === 16;
          });
          test('旧已领奖记录', () => {
            var p = player('LDXH13ReviewOld');
            var d = p.persistentData.getCompound('liandong_col_deposit'); d.putInt('source_gem', 16); p.persistentData.put('liandong_col_deposit', d);
            var a = p.persistentData.getCompound('liandong_col_claimed'); a.putInt('source_gem', 1); p.persistentData.put('liandong_col_claimed', a);
            LDSkills.experience('engineering').addTotal(p, 10);
            var oldMoney = balance(p), oldEng = xp(p, 'engineering'), oldMagic = xp(p, 'sorcery');
            LDCollections.check(p);
            c['模拟旧首档记录不补发不改既有工程经验'] = claimed(p) === 1 && balance(p) === oldMoney && xp(p, 'engineering') === oldEng && xp(p, 'sorcery') === oldMagic;
            p.getInventory().setItem(0, Item.of('ars_nouveau:source_gem', 48)); deposit(p);
            c['旧记录继续二档只发15铜与30魔艺'] = row(p).count === 64 && claimed(p) === 2 && balance(p) === oldMoney + 15 && xp(p, 'sorcery') === oldMagic + 30 && xp(p, 'engineering') === oldEng;
          });
        } else if (phase === 'finish') {
          test('自然灌注完成', () => {
            var be = world.getBlockEntity(st.pos);
            n['自然加工'] = {ticks: Number(server.tickCount) - st.tick, output: String(be.getItem(0).id)};
            c['无外部魔源自然tick灌注宝石'] = String(be.getItem(0).id) === 'ars_nouveau:source_gem' && LDLevel.stage(st.mage) === 0;
          });
          n['证据边界'] = '青金石、灌注室与上交宝石为隔离夹具；产物由原生tick生成，未测自然采集耗时。旧记录是在内存模拟既有NBT字段，未测真实旧档重启；仅本分项，非整卡。';
          st.players.forEach(p => { try { if (p.containerMenu !== p.inventoryMenu) p.doCloseContainer(); LDSkillFeedback.forget(p); } catch (err) { n['清理异常'] = String(err); } });
          world.setChunkForced(st.cx, st.cz, false); n['夹具清理'] = LDTest.cleanup(server);
        }
      } catch (err) { c['场景流程'] = false; n['场景异常'] = String(err); }
      JsonIO.write('kubejs/exported/scenario.json', {checks: c, notes: n, error: ''}); return 1;
    })
)));
