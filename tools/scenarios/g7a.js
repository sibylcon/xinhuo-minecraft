// PHASES: run,reload,wait:3,check
// G7a：只读生产配置，临时世界内核原生进度、事件、去重与迁移存读；ready仅在命令内放行。
var LDG7a = {checks: {}, notes: {}, players: [], token: String(Java.loadClass('java.util.UUID').randomUUID())};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld();
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var state = phase === 'check' ? JSON.parse(String(JsonIO.readString('scenario-tmp/g7a-state.json'))) : null;
    if (state) { LDG7a.checks = state.checks; LDG7a.notes = state.notes; }
    var checks = LDG7a.checks, notes = LDG7a.notes, error = '', oldReady = LDLevel.snapshot.ready;
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var Stats = Java.loadClass('net.minecraft.stats.Stats');
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
    var Acc = Java.loadClass('net.minecraft.nbt.NbtAccounter');
    var Hand = Java.loadClass('net.minecraft.world.InteractionHand');
    var Pos = Java.loadClass('net.minecraft.core.BlockPos');
    var Vec = Java.loadClass('net.minecraft.world.phys.Vec3');
    var Hit = Java.loadClass('net.minecraft.world.phys.BlockHitResult');
    var Dir = Java.loadClass('net.minecraft.core.Direction');
    function output() { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); }
    function run(label, fn) {
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      output();
    }
    function fresh(name, profile) {
      var p = LDTest.player(server, name, profile);
      p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
      p.initInventoryMenu();
      p.persistentData.putInt('ld_migration_version', LDLevel.cfg.migration.version);
      LDLevel.refresh(p); // 先初始化新档版本，再触发首个进度，避免夹具误装成旧档。
      LDG7a.players.push(p); return p;
    }
    function holder(id) {
      var a = server.getAdvancements().get(RL.parse(id));
      if (!a) throw Error('原生进度未加载：' + id);
      return a;
    }
    function done(p, id) { return p.getAdvancements().getOrStartProgress(holder(id)).isDone(); }
    function grant(p, id) {
      var a = holder(id), it = p.getAdvancements().getOrStartProgress(a).getRemainingCriteria().iterator(), todo = [];
      while (it.hasNext()) todo.push(String(it.next()));
      todo.forEach(k => p.getAdvancements().award(a, k));
    }
    function part(p, name) { return LDLevel.parts(p).filter(r => r.name === name)[0].got; }
    function dirs(p) { var d = LDLevel.directions(p), v = {}; Object.keys(d).forEach(k => { v[k] = d[k].xp; }); return v; }
    function sumDirs(p) { var d = dirs(p); return Object.keys(d).reduce((n, k) => n + d[k], 0); }
    function give(p, id) { p.give(Item.of(id)); p.inventoryMenu.broadcastChanges(); }
    function place(p, id, x) {
      var sp = world.getSharedSpawnPos(), y = 200, z = sp.z + 200;
      world.getBlock(x, y - 1, z).set('minecraft:stone');
      world.getBlock(x, y, z).set('minecraft:air'); world.getBlock(x, y + 1, z).set('minecraft:air');
      p.teleportTo(x + 0.5, y, z + 2.5);
      p.setItemInHand(Hand.MAIN_HAND, Item.of(id));
      var hit = new Hit(new Vec(x + 0.5, y, z + 0.5), Dir.UP, new Pos(x, y - 1, z), false);
      var result = String(p.gameMode.useItemOn(p, world, p.getMainHandItem(), Hand.MAIN_HAND, hit));
      return {result: result, block: String(world.getBlock(x, y, z).id)};
    }
    try {
      LDLevel.snapshot.ready = true;
      if (phase === 'run') {
        run('登记进度全部原生加载', () => {
          var rows = LDLevel.journey.advancements, custom = rows.filter(r => r.id.indexOf('liandong:journey/') === 0);
          checks['295个现行计价进度均原生加载'] = rows.length === 295 && rows.every(r => !!holder(r.id));
          checks['143个现行自有目标与3展示根均加载'] = custom.length === 143 && [0, 1, 2].every(n => !!holder('liandong:journey/root_' + n));
          checks['首杀与门未重复登记'] = rows.every(r => !LDLevel.cfg.gates.some(g => g.id === r.id)) && Object.keys(LDLevel.cfg.awards).length === 335 && Object.keys(LDLevel.cfg.awards).every(id => !rows.some(r => r.id === id) && !LDLevel.cfg.gates.some(g => g.id === id));
        });
        run('原生背包事件与个人隔离', () => {
          var a = fresh('LDG7aA'), b = fresh('LDG7aB'); LDG7a.a = a; LDG7a.b = b;
          LDLevel.refresh(a); LDLevel.refresh(b);
          give(a, 'minecraft:stone_pickaxe');
          checks['拿石镐原生完成并计3工程经验'] = done(a, 'minecraft:story/upgrade_tools') && LDLevel.xp(a) === 3 && dirs(a).engineering === 3;
          checks['另一玩家未获得进度和经验'] = !done(b, 'minecraft:story/upgrade_tools') && LDLevel.xp(b) === 0;
          give(a, 'ars_nouveau:novice_spell_book');
          checks['模组背包进度加8魔法经验'] = done(a, 'ars_nouveau:novice_spell_book') && LDLevel.xp(a) === 11 && dirs(a).magic === 8;
          give(a, 'minecraft:stone_pickaxe'); grant(a, 'minecraft:story/upgrade_tools'); grant(a, 'ars_nouveau:novice_spell_book');
          checks['重复获得与重复grant不加分'] = LDLevel.xp(a) === 11;
          give(b, 'minecraft:stone_pickaxe');
          checks['第二玩家单独完成只得本人3'] = LDLevel.xp(b) === 3 && LDLevel.xp(a) === 11;
          var before = LDLevel.xp(a), unknown = 'minecraft:adventure/fall_from_world_height';
          var board = server.getScoreboard(), obj = board.getObjective('ld_level');
          board.getOrCreatePlayerScore(Java.loadClass('net.minecraft.world.scores.ScoreHolder').forNameOnly('LDG7aA'), obj).set(7);
          checks['未登记进度起始未完成'] = !done(a, unknown);
          grant(a, unknown);
          checks['未登记进度确实完成且不加经验或刷新'] = done(a, unknown) && LDLevel.xp(a) === before && LDLevel.stored(server, 'LDG7aA') === 7;
          LDLevel.refresh(a);
        });
        run('8个自有动作原生触发', () => {
          var p = fresh('LDG7aActions'), samples = [['backpack', 'sophisticatedbackpacks:backpack'], ['waterskin', 'cold_sweat:filled_waterskin'], ['bread', 'minecraft:bread'], ['centrifuge', 'productivebees:centrifuge'], ['bee_cage', 'productivebees:bee_cage']];
          samples.forEach(r => { give(p, r[1]); checks['自有获得动作原生触发_' + r[0]] = done(p, 'liandong:journey/' + r[0]); });
          ['door', 'furnace', 'barrel'].forEach((s, i) => {
            var id = s === 'door' ? 'minecraft:oak_door' : 'minecraft:' + s;
            var placed = place(p, id, world.getSharedSpawnPos().x + 200 + i * 3);
            checks['真实右键放置触发_' + s] = placed.block === id && done(p, 'liandong:journey/' + s);
            notes['放置_' + s] = placed;
          });
          var before = LDLevel.xp(p); place(p, 'minecraft:spruce_door', world.getSharedSpawnPos().x + 212);
          checks['另一木门变体不重复给经验'] = LDLevel.xp(p) === before;
          checks['动作分账合计一致'] = sumDirs(p) === LDLevel.xp(p);
        });
        run('地点接线与原生地点谓词', () => {
          var a = LDG7a.a, b = LDG7a.b, id = 'liandong:journey/explore/biome/minecraft/plains';
          grant(a, id);
          checks['个人首达加2并刷新至1级'] = LDLevel.xp(a) === 13 && dirs(a).exploration === 2 && LDLevel.stored(server, 'LDG7aA') === 1;
          grant(a, id);
          checks['同地点再次完成不加经验且另一人无记录'] = LDLevel.xp(a) === 13 && !done(b, id);
          give(b, 'ars_nouveau:novice_spell_book'); grant(b, id);
          checks['第二玩家单独完成模组与地点不影响首人'] = LDLevel.xp(b) === 13 && dirs(b).magic === 8 && dirs(b).exploration === 2 && LDLevel.xp(a) === 13;
          var p = fresh('LDG7aLocation'), sp = world.getSharedSpawnPos(); p.teleportTo(sp.x + 0.5, sp.y, sp.z + 0.5);
          var biome = String(world.getBiome(p.blockPosition()).unwrapKey().get().location());
          var nativeId = 'liandong:journey/explore/biome/' + biome.replace(':', '/');
          Java.loadClass('net.minecraft.advancements.CriteriaTriggers').LOCATION.trigger(p);
          checks['当前群系原生location谓词命中'] = done(p, nativeId);
          notes['原生地点样本'] = {biome: biome, advancement: nativeId, exploration: part(p, '探索')};
          give(a, 'minecraft:bread');
          checks['新进度原生事件刷新计分板'] = LDLevel.xp(a) === 16 && LDLevel.stored(server, 'LDG7aA') === 1 && sumDirs(a) === 16;
          notes['个人分账'] = {a: dirs(a), b: dirs(b)};
        });
        run('首杀与标准门复用G4单次计价', () => {
          var p = fresh('LDG7aOldSources'), boss = LDLevel.cfg.bosses[0], key = Stats.ENTITY_KILLED.get(Reg.ENTITY_TYPE.get(RL.parse(boss.id)));
          p.getStats().add(key, 1); LDLevel.refresh(p);
          checks['首杀只走原统计一份'] = part(p, '首领') === boss.xp && LDLevel.xp(p) === boss.xp;
          p.getStats().add(key, 1); LDLevel.refresh(p);
          checks['第二次击杀不再加分'] = LDLevel.xp(p) === boss.xp;
          grant(p, 'liandong:gates/clear_bone_1'); grant(p, 'liandong:gates/clear_bone_1');
          checks['标准门一份100且事件刷新'] = part(p, '讨伐门') === 100 && LDLevel.xp(p) === boss.xp + 100 && LDLevel.stored(server, 'LDG7aOldSources') === 1;
          notes['首杀样本'] = boss;
        });
        run('历史进度迁移与原生存读', () => {
          var p = fresh('LDG7aLegacy'), id = String(p.uuid), path = 'scenario-tmp/g7a-legacy.dat';
          // 先存原生历史，再清迁移标记模拟旧档；历史进度事件本身不冒充迁移测试。
          grant(p, 'minecraft:story/upgrade_tools'); grant(p, 'ars_nouveau:novice_spell_book');
          p.persistentData.remove('ld_migration_version'); p.persistentData.remove('ld_growth_version');
          p.persistentData.remove('ld_growth_xp'); p.persistentData.remove('ld_growth_retained_xp'); p.persistentData.remove('ld_civilization'); p.persistentData.putInt('liandong_level_claimed', 3);
          LDLevel.snapshot.players[id] = {old_level: 3, stage_floor: 1, dir_floor: {combat: 2}};
          try {
            checks['新首达未伪造历史'] = !done(p, 'liandong:journey/explore/biome/minecraft/plains');
            LDLevel.migrate(p);
            checks['历史60补240及改价49保留300和领奖键'] = LDLevel.xp(p) === 300 && Number(p.persistentData.getLong('ld_legacy_xp')) === 240 && p.persistentData.getInt('liandong_level_claimed') === 3;
            checks['旧阶仅供审计且方向保底不伪造经验'] = LDLevel.stage(p) === 0 && LDLevel.verifiedStage(p) === 0 && p.persistentData.getCompound('ld_civilization').getInt('legacy_stage') === 1 && LDLevel.directions(p).combat.useLevel === 2 && sumDirs(p) === 11;
            grant(p, 'liandong:journey/explore/biome/minecraft/plains'); LDLevel.migrate(p); LDLevel.refresh(p);
            checks['迁移后新完成加2不重算补偿'] = LDLevel.xp(p) === 302 && Number(p.persistentData.getLong('ld_legacy_xp')) === 240;
            p.getAdvancements().save(); IO.writeCompressed(p.saveWithoutId(new NBT()), path);
            var q = fresh('LDG7aLegacy', p.getGameProfile()); q.load(IO.readCompressed(path, Acc.unlimitedHeap())); LDLevel.refresh(q); LDLevel.refresh(q);
            checks['原生NBT和进度文件存读保留总额与凭证'] = LDLevel.xp(q) === 302 && done(q, 'minecraft:story/upgrade_tools') && done(q, 'ars_nouveau:novice_spell_book') && done(q, 'liandong:journey/explore/biome/minecraft/plains') && q.persistentData.getInt('liandong_level_claimed') === 3 && LDLevel.stage(q) === 0 && LDLevel.verifiedStage(q) === 0 && LDLevel.directions(q).combat.useLevel === 2;
            grant(q, 'liandong:journey/explore/biome/minecraft/plains');
            checks['存读后重复完成无额外补偿'] = LDLevel.xp(q) === 302 && Number(q.persistentData.getLong('ld_legacy_xp')) === 240;
            LDG7a.saved = q;
            notes['迁移数值'] = {raw: sumDirs(q), legacy: Number(q.persistentData.getLong('ld_legacy_xp')), total: LDLevel.xp(q), claimed: q.persistentData.getInt('liandong_level_claimed')};
          } finally { delete LDLevel.snapshot.players[id]; }
        });
      } else if (phase === 'reload') {
        LDG7a.players.forEach(p => { p.getAdvancements().save(); p.getAdvancements().stopListening(); });
        IO.writeCompressed(LDG7a.saved.saveWithoutId(new NBT()), 'scenario-tmp/g7a-reload.dat');
        JsonIO.write('scenario-tmp/g7a-state.json', {checks: checks, notes: notes, token: LDG7a.token, uuid: String(LDG7a.saved.uuid)});
        server.runCommandSilent('reload');
      } else if (phase === 'check') {
        run('数据包重载后不重算补偿', () => {
          checks['数据包重载已重新加载脚本'] = LDG7a.token !== state.token;
          var GP = Java.loadClass('com.mojang.authlib.GameProfile'), UUID = Java.loadClass('java.util.UUID');
          var p = fresh('LDG7aLegacy', new GP(UUID.fromString(state.uuid), 'LDG7aLegacy'));
          p.load(IO.readCompressed('scenario-tmp/g7a-reload.dat', Acc.unlimitedHeap()));
          p.getAdvancements().reload(server.getAdvancements());
          LDLevel.migrate(p); LDLevel.refresh(p); LDLevel.refresh(p);
          checks['重载后302经验240补偿及领奖键不变'] = LDLevel.xp(p) === 302 && Number(p.persistentData.getLong('ld_legacy_xp')) === 240 && p.persistentData.getInt('liandong_level_claimed') === 3;
          give(p, 'minecraft:bread');
          checks['重载后新原生进度仍加3'] = LDLevel.xp(p) === 305 && done(p, 'liandong:journey/bread');
        });
      } else throw Error('未知阶段：' + phase);
    } catch (err) { error = String(err); }
    finally {
      LDLevel.snapshot.ready = oldReady;
      checks['生产ready在命令结束恢复'] = LDLevel.snapshot.ready === oldReady && oldReady === JSON.parse(String(JsonIO.readString(LDLevel.cfg.migration.snapshot))).ready;
      if (phase === 'check' || error || Object.keys(checks).some(k => checks[k] !== true)) notes['清理'] = LDTest.cleanup(server);
    }
    output(); return 1;
  }))));
