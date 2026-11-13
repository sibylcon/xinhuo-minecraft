// PHASES: run,wait:3,check,wait:3,verify
// Terra 独立反例：隔离玩家与临时内存来源；不代表真实游玩耗时。
var LDXH4Independent = {checks: {}, notes: {}, keys: [], error: '', player: null};
ServerEvents.commandRegistry(event => event.register(event.commands.literal('ld-scenario')
  .then(event.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(source => source.hasPermission(2)).executes(context => {
    var phase = String(context.getArgument('phase', Java.loadClass('java.lang.String')));
    var server = context.source.server, state = LDXH4Independent, checks = state.checks;
    var NBT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    function cleanup() { state.keys.forEach(id => delete LDLevel.cfg.awards[id]); state.keys = []; }
    function grant(player, id) {
      var advancement = server.getAdvancements().get(RL.parse(id));
      var remaining = player.getAdvancements().getOrStartProgress(advancement).getRemainingCriteria().iterator();
      var list = []; while (remaining.hasNext()) list.push(String(remaining.next()));
      list.forEach(key => player.getAdvancements().award(advancement, key));
    }
    try {
      if (phase === 'run') {
        var p = LDTest.player(server, 'LDXH4Independent');
        p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
        p.initInventoryMenu(); LDLevel.refresh(p);
        // 每项旧价100、新价1；构造旧里程碑名义30000，旧池有效23920。
        var once = p.persistentData.getCompound('ld_level_awards');
        for (var i = 0; i < 300; i++) {
          var id = 'xh4:independent_' + i;
          LDLevel.cfg.awards[id] = {source: 'research', direction: 'engineering', xp: 1, period: 'once'};
          state.keys.push(id); once.putBoolean(id, true);
        }
        p.persistentData.put('ld_level_awards', once);
        p.persistentData.putInt('ld_growth_version', 1);
        p.persistentData.putLong('ld_growth_xp', 23920);
        LDLevel.refresh(p);
        var audit = p.persistentData.getCompound('ld_growth_balance_migration');
        checks['旧里程碑名义30000不绕过23920旧池上限'] = LDLevel.xp(p) === 23920;
        checks['旧高水位保留且原始总额供审计'] = audit.getLong('previous_high_water') === 23920 && audit.getLong('previous_xp') === 30000;
        checks['旧池补足后无幽灵经验'] = p.persistentData.getLong('ld_growth_retained_xp') === 23620;
        grant(p, 'minecraft:story/upgrade_tools');
        checks['新完成目标按新价立即增加3'] = LDLevel.xp(p) === 23923;
        LDLevel.migrate(p); LDLevel.refresh(p);
        checks['重复迁移不叠加补足'] = LDLevel.xp(p) === 23923 && p.persistentData.getLong('ld_growth_retained_xp') === 23620;
        state.player = p;
        state.notes['样本'] = '300个人工内存来源仅构造旧池边界，目标进度由夹具授予，不证明游玩耗时或自然操作。';
        var bee = LDTest.player(server, 'LDXH4Bee');
        bee.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
        bee.initInventoryMenu(); LDLevel.refresh(bee);
        bee.give(Item.of('productivebees:bee_cage', 1));
        bee.give(Item.of('productivebees:centrifuge', 1));
        state.bee = bee;
        state.notes['蜂具样本'] = '通过给予物品准备输入，由原生背包变化触发进度；未测实际合成、玩家交易或所需时长。';
      } else if (phase === 'check') {
        var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
        state.player.getAdvancements().save();
        IO.writeCompressed(state.player.saveWithoutId(new NBT()), 'scenario-tmp/xh4-balance-independent.dat');
        var restored = LDTest.player(server, 'LDXH4Independent', state.player.getGameProfile());
        restored.load(IO.readCompressed('scenario-tmp/xh4-balance-independent.dat', Java.loadClass('net.minecraft.nbt.NbtAccounter').unlimitedHeap()));
        LDLevel.refresh(restored);
        checks['原生存读保留经验和补足'] = LDLevel.xp(restored) === 23923 && restored.persistentData.getLong('ld_growth_retained_xp') === 23620;
        grant(restored, 'minecraft:story/upgrade_tools');
        checks['存读后重复目标不再结算'] = LDLevel.xp(restored) === 23923;
        var bee = state.bee;
        var cage = server.getAdvancements().get(RL.parse('liandong:journey/bee_cage'));
        var centrifuge = server.getAdvancements().get(RL.parse('liandong:journey/centrifuge'));
        checks['实际取得蜂笼与离心机触发各15经验'] = bee.getAdvancements().getOrStartProgress(cage).isDone() &&
          bee.getAdvancements().getOrStartProgress(centrifuge).isDone() && LDLevel.xp(bee) === 30 && LDLevel.level(bee) === 1;
        bee.give(Item.of('productivebees:bee_cage', 1));
        bee.give(Item.of('productivebees:centrifuge', 1));
      } else if (phase === 'verify') {
        checks['再次取得蜂具不重复首次经验'] = LDLevel.xp(state.bee) === 30;
        cleanup(); state.notes['清理'] = LDTest.cleanup(server);
      } else throw Error('未知阶段 ' + phase);
    } catch (error) { state.error = String(error); cleanup(); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: state.notes, error: state.error}); return 1;
  }))));
