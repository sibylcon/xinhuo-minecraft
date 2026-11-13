// PHASES: run,wait:3,check
// XH4节奏功能验证。材料/进度/技能等级均为准备，不证明自然路线耗时。
var LDXH4Balance = {checks: {}, notes: {}, players: [], error: ''};
ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario')
  .then(event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(source => source.hasPermission(2)).executes(context => {
    var phase = String(context.getArgument('phase', Java.loadClass('java.lang.String')));
    var server = context.source.server, state = LDXH4Balance, checks = state.checks;
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    function run(label, action) {
      try { action(); } catch (error) { checks[label] = false; state.notes[label] = String(error); }
    }
    function fresh(name) {
      var player = LDTest.player(server, name);
      player.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
      player.initInventoryMenu(); LDLevel.refresh(player); state.players.push(player); return player;
    }
    function grant(player, id) {
      var advancement = server.getAdvancements().get(RL.parse(id));
      var remaining = player.getAdvancements().getOrStartProgress(advancement).getRemainingCriteria().iterator();
      var criteria = []; while (remaining.hasNext()) criteria.push(String(remaining.next()));
      criteria.forEach(key => player.getAdvancements().award(advancement, key));
    }
    function setupProof(player) {
      var rule = LDLevel.cfg.civilization.promotions['1'];
      var root = new NBT(), proof = new NBT(), payment = new NBT(), items = new NBT();
      proof.putInt('version', 1); proof.putString('player', String(player.uuid));
      proof.putString('rule', rule.id); proof.putInt('level', 10);
      proof.putString('research', rule.research_any[0]); proof.putString('trial', rule.trial);
      payment.putBoolean('committed', true); payment.putString('receipt', 'xh4:balance-isolated');
      payment.putLong('coins', rule.coins); rule.items.forEach(row => items.putInt(row.id, row.count));
      payment.put('items', items); proof.put('payment', payment); root.put('1', proof);
      player.persistentData.put('ld_civilization_evidence', root);
      var record = player.persistentData.getCompound('ld_civilization');
      record.putInt('stage', 1); record.putInt('verified_max', 1); player.persistentData.put('ld_civilization', record);
    }
    try {
      if (phase === 'run') {
        run('全部等级边界', () => {
          var player = fresh('LDXH4BCurve'), valid = true, previous = 0;
          for (var level = 2; level <= 300; level++) {
            var count = level - 1, threshold = count * 200 + count * (count - 1) / 2;
            player.persistentData.putLong('ld_growth_xp', 0);
            player.persistentData.putLong('ld_legacy_xp', threshold - 1);
            valid = valid && LDLevel.level(player) === level - 1 && LDLevel.toNext(player) === 1;
            player.persistentData.putLong('ld_legacy_xp', threshold);
            valid = valid && LDLevel.requiredXp(level) === threshold && LDLevel.level(player) === level && threshold > previous;
            previous = threshold;
          }
          checks['Lv2至300上下边界598项均吻合独立公式'] = valid && previous === 104351;
          var excess = fresh('LDXH4BOverflow');
          LDLevel.cfg.awards['xh4:balance/overflow'] = {xp: 450, source: 'milestones', direction: 'engineering', period: 'once'};
          LDLevel.award(excess, 'xh4:balance/overflow');
          checks['450经验连续跨2级余49完整保留'] = LDLevel.xp(excess) === 450 && LDLevel.level(excess) === 3 && LDLevel.toNext(excess) === 153;
          delete LDLevel.cfg.awards['xh4:balance/overflow'];
          var display = LDGui.levelData(excess);
          checks['菜单当前累计上限和下级差额同新曲线'] = display.lines.some(line => line.indexOf('450 / 104351') >= 0) && display.lines.some(line => line.indexOf('153') >= 0);
        });
        run('常见首次目标组合与真实采集叠加', () => {
          var player = fresh('LDXH4BStack');
          ['minecraft:story/upgrade_tools', 'minecraft:story/smelt_iron', 'minecraft:story/iron_tools',
            'minecraft:adventure/sleep_in_bed', 'minecraft:husbandry/plant_seed', 'minecraft:adventure/kill_a_mob',
            'liandong:journey/door', 'liandong:journey/furnace'].forEach(id => grant(player, id));
          ['minecraft/plains', 'minecraft/forest', 'minecraft/taiga', 'minecraft/river'].forEach(id => grant(player, 'liandong:journey/explore/biome/' + id));
          ['mining', 'engineering', 'farming'].forEach(cat => LDSkills.experience(cat).setLevel(player, 3));
          var collections = player.persistentData.getCompound('liandong_col_claimed');
          ['cobblestone', 'coal', 'iron', 'copper', 'log', 'wheat'].forEach(id => collections.putInt(id, 1));
          player.persistentData.put('liandong_col_claimed', collections); LDLevel.refresh(player);
          var before = LDLevel.xp(player);
          checks['八首目标四首达三系3级六首藏共80经验仍1级'] = before === 80 && LDLevel.level(player) === 1;
          var world = server.overworld(), spawn = world.getSharedSpawnPos();
          var position = new (Java.loadClass('net.minecraft.core.BlockPos'))(spawn.x + 30, 200, spawn.z + 30);
          player.teleportTo(position.x + 0.5, 200, position.z + 2.5);
          player.setItemInHand(Java.loadClass('net.minecraft.world.InteractionHand').MAIN_HAND, Item.of('minecraft:iron_pickaxe'));
          world.getBlock(position.x, position.y, position.z).set('minecraft:coal_ore');
          var actions = player.persistentData.getCompound('ld_level_activity_totals').getLong('engineering');
          checks['组合后真实挖煤仍结算行为经验'] = player.gameMode.destroyBlock(position) && player.persistentData.getCompound('ld_level_activity_totals').getLong('engineering') === actions + 1 && LDLevel.xp(player) >= before + 1;
          state.notes['组合边界'] = '进度、技能与收藏计数为显式准备，最后采矿为真实动作。未测路线或耗时。';
        });
        run('旧v1改价保留与新增收益', () => {
          var player = fresh('LDXH4BV1'); grant(player, 'minecraft:story/upgrade_tools');
          player.persistentData.putInt('ld_growth_version', 1); player.persistentData.putLong('ld_growth_xp', 125);
          player.persistentData.putInt('liandong_level_claimed', 10);
          var original = String(player.persistentData.getCompound('ld_growth_migration'));
          LDLevel.refresh(player);
          var audit = player.persistentData.getCompound('ld_growth_balance_migration');
          checks['v1旧125经验保留新Lv1且旧等级2审计'] = LDLevel.xp(player) === 125 && LDLevel.level(player) === 1 && audit.getInt('previous_level') === 2 && audit.getLong('previous_high_water') === 125;
          checks['原迁移审计与已领10均保留'] = String(player.persistentData.getCompound('ld_growth_migration')) === original && player.persistentData.getInt('liandong_level_claimed') === 10;
          grant(player, 'minecraft:story/smelt_iron');
          checks['改价补足后新增3经验立即累计无追赶空窗'] = LDLevel.xp(player) === 128;
          var migration = String(audit); LDLevel.refresh(player); LDLevel.migrate(player);
          checks['重复迁移补足额和审计不叠加'] = LDLevel.xp(player) === 128 && String(player.persistentData.getCompound('ld_growth_balance_migration')) === migration;
          state.saved = player;
        });
        run('旧方向上限与统一新价', () => {
          var player = fresh('LDXH4BDirection');
          LDSkills.experience('mining').setLevel(player, 4);
          LDSkills.experience('engineering').setLevel(player, 4);
          player.persistentData.putInt('ld_growth_version', 1); player.persistentData.putLong('ld_growth_xp', 240);
          LDLevel.refresh(player);
          var direction = LDLevel.directions(player).engineering;
          checks['v1旧方向1级使用上限保留新价经验36'] = direction.xp === 36 && direction.level === 0 && direction.useLevel === 1 && LDLevel.xp(player) === 240;
          LDSkills.experience('mining').setLevel(player, 5); LDLevel.refresh(player);
          checks['旧方向保留不吞新增技能8经验'] = LDLevel.xp(player) === 248 && LDLevel.directions(player).engineering.useLevel === 1;
          var repriced = fresh('LDXH4BReprice');
          LDSkills.experience('mining').setLevel(repriced, 20);
          repriced.persistentData.putInt('ld_growth_version', 1); repriced.persistentData.putLong('ld_growth_xp', 600);
          repriced.persistentData.putInt('liandong_level_claimed', 10); LDLevel.refresh(repriced);
          checks['旧已完成技能统一新价2519且原600存审计'] = LDLevel.xp(repriced) === 2519 && repriced.persistentData.getCompound('ld_growth_balance_migration').getLong('previous_credited') === 600 && repriced.persistentData.getInt('liandong_level_claimed') === 10;
        });
        run('旧阶资格与恢复', () => {
          var player = fresh('LDXH4BStage'); player.persistentData.putLong('ld_legacy_xp', 900); setupProof(player);
          var evidence = String(player.persistentData.getCompound('ld_civilization_evidence'));
          player.persistentData.putInt('ld_growth_version', 1); player.persistentData.putLong('ld_growth_xp', 900); LDLevel.refresh(player);
          checks['旧Lv10按新曲线Lv5且旧凭证不越过当前等级'] = LDLevel.level(player) === 5 && !LDLevel.validStageEvidence(player, 1) && LDLevel.stage(player) === 0 && LDLevel.verifiedStage(player) === 0;
          checks['旧阶材料金币研究试炼凭证原样保留'] = String(player.persistentData.getCompound('ld_civilization_evidence')) === evidence;
          player.persistentData.putLong('ld_legacy_xp', 1836); LDLevel.refresh(player);
          checks['补齐当前Lv10后已有有效四证恢复二阶'] = LDLevel.validStageEvidence(player, 1) && LDLevel.stage(player) === 1 && LDLevel.verifiedStage(player) === 1;
          var missing = fresh('LDXH4BNoProof'); missing.persistentData.putLong('ld_legacy_xp', 1836); LDLevel.refresh(missing);
          checks['同等级缺个人凭证继续安身'] = LDLevel.stage(missing) === 0 && !LDLevel.validStageEvidence(missing, 1);
        });
        run('旧超额与更老档', () => {
          var player = fresh('LDXH4BExcess'); player.persistentData.putInt('ld_growth_version', 1);
          player.persistentData.putLong('ld_growth_xp', 29900); player.persistentData.putLong('ld_legacy_xp', 31050);
          player.persistentData.putInt('liandong_level_claimed', 300); LDLevel.refresh(player);
          checks['旧超额只保留有效29900且原31050存审计'] = LDLevel.xp(player) === 29900 && player.persistentData.getCompound('ld_growth_balance_migration').getLong('previous_xp') === 31050 && player.persistentData.getInt('liandong_level_claimed') === 300;
          var older = fresh('LDXH4BUnmigrated');
          older.persistentData.remove('ld_migration_version'); older.persistentData.remove('ld_growth_version');
          older.persistentData.remove('ld_civilization');
          LDLevel.snapshot.players[String(older.uuid)] = {old_level: 13, stage_floor: 4, dir_floor: {combat: 0, magic: 0, engineering: 0, agriculture: 0, exploration: 0}};
          try {
            LDLevel.refresh(older);
            checks['更老13级用历史100刻度保留1300当前Lv7'] = LDLevel.xp(older) === 1300 && LDLevel.level(older) === 7 && older.persistentData.getCompound('ld_growth_balance_migration').getInt('previous_level') === 13 && LDLevel.stage(older) === 0;
          } finally { delete LDLevel.snapshot.players[String(older.uuid)]; }
        });
      } else if (phase === 'check') {
        run('原生NBT存读', () => {
          var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
          state.saved.getAdvancements().save();
          IO.writeCompressed(state.saved.saveWithoutId(new NBT()), 'scenario-tmp/xh4-balance.dat');
          var player = LDTest.player(server, 'LDXH4BV1', state.saved.getGameProfile());
          player.load(IO.readCompressed('scenario-tmp/xh4-balance.dat', Java.loadClass('net.minecraft.nbt.NbtAccounter').unlimitedHeap()));
          LDLevel.refresh(player); LDLevel.refresh(player);
          checks['存读后128经验已领键及去重记录不变'] = LDLevel.xp(player) === 128 && player.persistentData.getInt('liandong_level_claimed') === 10;
          grant(player, 'minecraft:story/smelt_iron');
          checks['存读后重复目标不再给经验'] = LDLevel.xp(player) === 128;
        });
        state.notes['真实路线时长'] = '普通采集、科技、魔法、刻意快速升级四路线15/30/60分钟均待测，所有准备与公式均不代表游玩耗时。';
        state.notes['清理'] = LDTest.cleanup(server);
      } else throw Error('未知阶段' + phase);
    } catch (error) { state.error = String(error); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: state.notes, error: state.error}); return 1;
  }))));
