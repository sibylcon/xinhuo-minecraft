// PHASES: run,wait:3,check
// XH4真实破坏与菜单交付，研究只验服务器接口，完整研究留XH7。
var LDXH4 = {checks: {}, notes: {}, players: [], error: ''};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var server = ctx.source.server, world = server.overworld(), checks = LDXH4.checks, notes = LDXH4.notes;
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag'), Pos = Java.loadClass('net.minecraft.core.BlockPos');
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand'), RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    function run(label, fn) {
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
    }
    function fresh(name) {
      var p = LDTest.player(server, name); p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
      p.initInventoryMenu(); LDXH4.players.push(p); LDLevel.refresh(p); return p;
    }
    function activity(p) {
      var t = p.persistentData.getCompound('ld_level_activity_totals');
      return Number(t.getLong('engineering')) + Number(t.getLong('agriculture'));
    }
    function inventory(p, id) {
      var n = 0; for (var i = 0; i < 36; i++) { var stack = p.getInventory().getItem(i); if (String(stack.id) === id) n += Number(stack.getCount()); }
      return n;
    }
    function menuClick(p) {
      LDGui.open(p, 'collections');
      p.containerMenu.clicked(2 * 9 + 1, 0, Java.loadClass('net.minecraft.world.inventory.ClickType').PICKUP, p);
      p.doCloseContainer();
    }
    function researchProof(p, id) {
      var root = new NBT(), proof = new NBT();
      proof.putInt('version', LDLevel.cfg.civilization.version); proof.putBoolean('completed', true);
      proof.putString('player', String(p.uuid)); proof.putString('research', id);
      proof.putString('kind', LDLevel.cfg.growth.evidence_kind); proof.putString('receipt', 'xh4:interface-only');
      root.put(id, proof); p.persistentData.put('ld_research', root); return root;
    }
    try {
      if (phase === 'run') {
        run('初始刻度', () => {
          var p = fresh('LDXH4New');
          checks['新档1级200到下级且安身'] = LDLevel.level(p) === 1 && LDLevel.toNext(p) === 200 && LDLevel.xp(p) === 0 && LDLevel.stage(p) === 0;
          p.persistentData.putLong('ld_legacy_xp', 199); LDLevel.refresh(p);
          checks['199经验仍1级'] = LDLevel.level(p) === 1 && LDLevel.toNext(p) === 1;
          p.persistentData.putLong('ld_legacy_xp', 200); LDLevel.refresh(p);
          checks['200经验2级'] = LDLevel.level(p) === 2 && LDLevel.toNext(p) === 201;
          p.persistentData.putLong('ld_legacy_xp', 1836); LDLevel.refresh(p);
          checks['10级只给资格且无自动晋升'] = LDLevel.level(p) === 10 && LDLevel.stage(p) === 0 && !LDLevel.validStageEvidence(p, 1);
        });
        run('真实挖掘与放拆防刷', () => {
          var p = fresh('LDXH4Miner'), sp = world.getSharedSpawnPos(), pos = new Pos(sp.x + 3, 200, sp.z + 3);
          p.teleportTo(pos.x + 0.5, 200, pos.z + 2.5); p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_pickaxe'));
          world.getBlock(pos.x, pos.y, pos.z).set('minecraft:diamond_ore');
          var before = activity(p), broke = p.gameMode.destroyBlock(pos);
          checks['真实破坏自然矿石加1行为经验'] = broke && activity(p) - before === LDLevel.cfg.growth.mining_xp;
          notes['采集前后'] = {before: before, after: activity(p), broke: broke};
          var placed = new Pos(sp.x + 4, 200, sp.z + 3), Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
          var Vec = Java.loadClass('net.minecraft.world.phys.Vec3'), Dir = Java.loadClass('net.minecraft.core.Direction');
          world.getBlock(placed.x, placed.y - 1, placed.z).set('minecraft:stone');
          world.getBlock(placed.x, placed.y, placed.z).set('minecraft:air');
          p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:diamond_ore'));
          p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND,
            new Hit(new Vec(placed.x + 0.5, placed.y, placed.z + 0.5), Dir.UP, placed.below(), false));
          var actualPlaced = String(world.getBlock(placed.x, placed.y, placed.z).id) === 'minecraft:diamond_ore';
          p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_pickaxe')); before = activity(p);
          checks['真实放矿再挖不加行为经验'] = actualPlaced && p.gameMode.destroyBlock(placed) && activity(p) === before;
          var fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').getMinecraft(world);
          checks['假玩家交付入口拒绝'] = LDLevel.award(fake, 'liandong:commission_mining', 'fake') === 0;
          var soft = p.persistentData.getCompound('ld_level_week'); soft.putLong('week', LDLevel.week(Date.now())); soft.putInt('used', 250); soft.putInt('remainder', 0); p.persistentData.put('ld_level_week', soft);
          before = activity(p); var all = true;
          for (var i = 0; i < 5; i++) {
            var small = new Pos(sp.x + i, 202, sp.z + 3); world.getBlock(small.x, small.y, small.z).set('minecraft:coal_ore');
            all = p.gameMode.destroyBlock(small) && all;
          }
          checks['超额5次真实小额采矿累计仍得1'] = all && activity(p) - before === 1 && p.persistentData.getCompound('ld_level_week').getInt('remainder') === 0;
          LDXH4.miner = p;
        });
        run('真实采收与成熟判定', () => {
          var p = fresh('LDXH4Farmer'), sp = world.getSharedSpawnPos(), pos = new Pos(sp.x + 8, 200, sp.z + 3);
          var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult'), Vec = Java.loadClass('net.minecraft.world.phys.Vec3'), Dir = Java.loadClass('net.minecraft.core.Direction');
          p.teleportTo(pos.x + 0.5, 200, pos.z + 2.5);
          function plant() {
            world.getBlock(pos.x, pos.y - 1, pos.z).set('minecraft:farmland'); world.getBlock(pos.x, pos.y, pos.z).set('minecraft:air');
            p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:wheat_seeds', 2));
            p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND,
              new Hit(new Vec(pos.x + 0.5, pos.y, pos.z + 0.5), Dir.UP, pos.below(), false));
            p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_hoe'));
            return String(world.getBlock(pos.x, pos.y, pos.z).id) === 'minecraft:wheat';
          }
          var before = activity(p), planted = plant();
          checks['真实播种后立即破坏未熟作物不加行为经验'] = planted && p.gameMode.destroyBlock(pos) && activity(p) === before;
          planted = plant(); world.getBlock(pos.x, pos.y, pos.z).set('minecraft:wheat', {age: '7'});
          checks['真实采收成熟且长大过的作物加1'] = planted && p.gameMode.destroyBlock(pos) && activity(p) === before + LDLevel.cfg.growth.harvest_xp;
          notes['作物准备边界'] = '播种与破坏均玩家真实动作，成熟age=7只作准备，未测自然生长耗时。';
        });
        run('真实收藏菜单交付', () => {
          var p = fresh('LDXH4Delivery');
          p.getInventory().setItem(0, Item.of('create:andesite_alloy', 64));
          var before = LDLevel.xp(p); menuClick(p);
          checks['菜单交付扣64并记收藏首档'] = inventory(p, 'create:andesite_alloy') === 0 &&
            p.persistentData.getCompound('liandong_col_deposit').getInt('andesite_alloy') === 64 &&
            p.persistentData.getCompound('liandong_col_claimed').getInt('andesite_alloy') === 1 && LDLevel.xp(p) >= before + 2;
          var once = LDLevel.xp(p); menuClick(p);
          checks['重复点击不重复首档经验'] = LDLevel.xp(p) === once && p.persistentData.getCompound('liandong_col_claimed').getInt('andesite_alloy') === 1;
          notes['交付前后'] = {before: before, after: once, origin: '给予原料仅准备，菜单实际扣料为交付证据'};
        });
        run('研究接口凭证边界', () => {
          var p = fresh('LDXH4Research'), id = 'xh1:research_water_wheel', second = 'xh1:research_source_gem';
          checks['无研究记录与直调奖励均拒绝'] = LDLevel.research(p, id) === 0 && LDLevel.award(p, LDLevel.cfg.growth.research_award) === 0;
          var root = researchProof(p, id), proof = root.getCompound(id); proof.putString('player', String(Java.loadClass('java.util.UUID').randomUUID()));
          root.put(id, proof); p.persistentData.put('ld_research', root);
          checks['跨玩家研究凭证拒绝'] = LDLevel.research(p, id) === 0;
          ['version', 'completed', 'research', 'kind', 'receipt'].forEach(field => {
            var invalid = researchProof(p, id), record = invalid.getCompound(id);
            if (field === 'version') record.putInt(field, 999);
            else if (field === 'completed') record.putBoolean(field, false);
            else record.putString(field, field === 'receipt' ? 'bad receipt' : 'wrong');
            invalid.put(id, record); p.persistentData.put('ld_research', invalid);
            checks['无效研究字段拒绝_' + field] = LDLevel.research(p, id) === 0;
          });
          researchProof(p, id);
          checks['有效接口研究首次15且重复0'] = LDLevel.research(p, id) === LDLevel.cfg.growth.research_xp && LDLevel.research(p, id) === 0 && LDLevel.xp(p) === 15;
          researchProof(p, second);
          checks['另一研究路线不重复首次奖或改方向'] = LDLevel.research(p, second) === 0 && LDLevel.directions(p).engineering.xp === 15 && LDLevel.directions(p).magic.xp === 0;
          checks['测试研究不签晋升凭证'] = !LDLevel.validStageEvidence(p, 1) && LDLevel.stage(p) === 0 && !p.persistentData.contains('ld_civilization_evidence');
          notes['研究证据范围'] = '本项为服务器接口与合成输入，完整玩家研究、自然签发与晋升联动未测，XH7承接。';
          LDXH4.research = p;
        });
        run('周软额度与跨周', () => {
          var p = fresh('LDXH4Week');
          LDLevel.cfg.awards['xh4:week'] = {source: 'commissions', direction: 'engineering', xp: 100, period: 'week'};
          var grants = ['a', 'b', 'c', 'd'].map(token => LDLevel.award(p, 'xh4:week', token));
          checks['250内全额跨阈值分段且超额仍正'] = grants.length === 4 && grants.every((value, index) => Number(value) === [100, 100, 60, 20][index]);
          notes['软递减逐次发放'] = grants;
          checks['重复和非法凭证不占奖励'] = LDLevel.award(p, 'xh4:week', 'd') === 0 && LDLevel.award(p, 'xh4:week', '') === 0 && LDLevel.award(p, 'xh4:week', 'bad token') === 0;
          var w = p.persistentData.getCompound('ld_level_week'); w.putLong('week', LDLevel.week(Date.now()) - 1); p.persistentData.put('ld_level_week', w);
          checks['跨周恢复全额且历史保留'] = LDLevel.award(p, 'xh4:week', 'a') === 100 && LDLevel.xp(p) === 380;
          w = p.persistentData.getCompound('ld_level_week'); w.putLong('week', LDLevel.week(Date.now()) + 1); p.persistentData.put('ld_level_week', w);
          checks['时间回拨不重开已领凭证'] = LDLevel.award(p, 'xh4:week', 'a') === 0;
          var old = fresh('LDXH4OldWeek'), prior = new NBT(); prior.putLong('week', LDLevel.week(Date.now()));
          prior.putInt('used', 100); prior.putBoolean('xh4:week/old-receipt', true); old.persistentData.put('ld_level_week', prior);
          checks['旧版同周凭证继续去重'] = LDLevel.award(old, 'xh4:week', 'old-receipt') === 0;
          var small = fresh('LDXH4Small'), smallWeek = new NBT(); smallWeek.putLong('week', LDLevel.week(Date.now())); smallWeek.putInt('used', 250); small.persistentData.put('ld_level_week', smallWeek);
          LDLevel.cfg.awards['xh4:small'] = {source: 'commissions', direction: 'agriculture', xp: 1, period: 'week'};
          var a = LDLevel.award(small, 'xh4:small', 'a'), b = LDLevel.award(small, 'xh4:small', 'b');
          var IO = Java.loadClass('net.minecraft.nbt.NbtIo'); IO.writeCompressed(small.saveWithoutId(new NBT()), 'scenario-tmp/xh4-small.dat');
          var restored = LDTest.player(server, 'LDXH4Small', small.getGameProfile()); restored.load(IO.readCompressed('scenario-tmp/xh4-small.dat', Java.loadClass('net.minecraft.nbt.NbtAccounter').unlimitedHeap()));
          var c = LDLevel.award(restored, 'xh4:small', 'c'), d = LDLevel.award(restored, 'xh4:small', 'd'), fifth = LDLevel.award(restored, 'xh4:small', 'e');
          checks['超额零头原生存读后合成1经验'] = a === 0 && b === 0 && c === 0 && d === 0 && fifth === 1 && LDLevel.xp(restored) === 1;
          delete LDLevel.cfg.awards['xh4:small'];
          delete LDLevel.cfg.awards['xh4:week']; LDXH4.week = p;
        });
        run('池上限与永久保存', () => {
          var repeated = fresh('LDXH4Pool'), totals = new NBT(); totals.putLong('engineering', 20866); repeated.persistentData.put('ld_level_weekly_totals', totals);
          checks['重复经验总池只补余4且继续提交不超额'] = LDLevel.award(repeated, 'liandong:commission_mining', 'near-cap') === 4 && LDLevel.award(repeated, 'liandong:commission_mining', 'after-cap') === 0 && LDLevel.xp(repeated) === 20870;
          var p = fresh('LDXH4Cap'); p.persistentData.putLong('ld_legacy_xp', 104351); LDLevel.refresh(p);
          var claimed = p.persistentData.getInt('liandong_level_claimed');
          p.persistentData.putLong('ld_legacy_xp', 120000); LDLevel.refresh(p);
          checks['总经验104351封顶且不再发奖'] = LDLevel.xp(p) === 104351 && LDLevel.level(p) === 300 && LDLevel.toNext(p) === 0 && p.persistentData.getInt('liandong_level_claimed') === claimed;
          p.persistentData.putLong('ld_legacy_xp', 0); LDLevel.refresh(p);
          checks['永久综合经验高水位不回退'] = LDLevel.xp(p) === 104351;
          LDGui.open(p, 'profile'); var lore = p.containerMenu.data.getSlot(4, 1).getItem().get(Java.loadClass('net.minecraft.core.component.DataComponents').LORE);
          var lines = []; if (lore) lore.lines().forEach(line => lines.push(String(line.getString()))); p.doCloseContainer();
          checks['满级档案显示封顶且无310奖励预告'] = lines.some(line => line.indexOf('已满级') >= 0) && !lines.some(line => line.indexOf('310') >= 0);
          notes['满级档案文字'] = lines;
          var future = fresh('LDXH4Future'), before = String(future.persistentData); future.persistentData.putInt('ld_growth_version', 999); before = String(future.persistentData);
          var denied = false; try { LDLevel.migrate(future); } catch (err) { denied = String(err).indexOf('禁止') >= 0; }
          checks['未知经验版本拒绝且数据不变'] = denied && String(future.persistentData) === before;
        });
        run('迁移审计及磁盘存读', () => {
          var p = fresh('LDXH4Old'); p.persistentData.putInt('ld_migration_version', 2); p.persistentData.remove('ld_growth_version');
          p.persistentData.putLong('ld_legacy_xp', 31050); p.persistentData.putInt('liandong_level_claimed', 300);
          LDLevel.refresh(p); var audit = String(p.persistentData.getCompound('ld_growth_balance_migration')); LDLevel.refresh(p);
          checks['旧超额有审计且迁移幂等'] = p.persistentData.getCompound('ld_growth_balance_migration').getLong('previous_xp') === 31050 &&
            String(p.persistentData.getCompound('ld_growth_balance_migration')) === audit && LDLevel.xp(p) === 29900 && p.persistentData.getInt('liandong_level_claimed') === 300;
          var IO = Java.loadClass('net.minecraft.nbt.NbtIo'), path = 'scenario-tmp/xh4.dat';
          IO.writeCompressed(LDXH4.research.saveWithoutId(new NBT()), path);
          var q = LDTest.player(server, 'LDXH4Research', LDXH4.research.getGameProfile());
          q.load(IO.readCompressed(path, Java.loadClass('net.minecraft.nbt.NbtAccounter').unlimitedHeap())); LDLevel.refresh(q);
          checks['原生存读保留研究奖与拒绝重复'] = LDLevel.xp(q) === 15 && LDLevel.research(q, 'xh1:research_source_gem') === 0;
          var online = LDTest.online(server, {stayInWorld: true});
          online.persistentData.putLong('ld_legacy_xp', 1234); LDLevel.refresh(online);
          LDXH4.online = online; LDXH4.beforeRelog = LDLevel.xp(online);
        });
      } else if (phase === 'check') {
        run('原生重登', () => {
          var q = LDTest.relogin(server, LDXH4.online); var xp = LDLevel.xp(q); LDLevel.refresh(q);
          checks['原生重登经验不叠加'] = xp === LDXH4.beforeRelog && LDLevel.xp(q) === xp;
        });
        notes['清理'] = LDTest.cleanup(server);
      } else throw Error('未知阶段' + phase);
    } catch (err) { LDXH4.error = String(err); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: LDXH4.error}); return 1;
  }))));
