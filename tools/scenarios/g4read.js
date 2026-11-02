// PHASES: run
// G4跨新进程：只读上一轮临时世界保存的二进制玩家样本；不重试Ars原生构造夹具。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '';
    try {
      var IO = Java.loadClass('net.minecraft.nbt.NbtIo'), Acc = Java.loadClass('net.minecraft.nbt.NbtAccounter');
      var GP = Java.loadClass('com.mojang.authlib.GameProfile');
      var tag = IO.readCompressed('scenario-tmp/g4-legacy.dat', Acc.unlimitedHeap());
      var p = LDTest.player(server, 'LDG4Legacy', new GP(tag.getUUID('UUID'), 'LDG4Legacy')); p.load(tag);
      checks['新进程读到迁移版本2和永久补偿1300'] = p.persistentData.getInt('ld_migration_version') === 2 && Number(p.persistentData.getLong('ld_legacy_xp')) === 1300;
      checks['Pufferfish原生世界数据跨重启保留奥术1级'] = LDSkills.level(p, 'arcane') === 1;
      var old = Number(p.persistentData.getLong('ld_legacy_xp')); LDLevel.refresh(p); LDLevel.refresh(p);
      checks['新进程两次刷新等级13且补偿未重算'] = LDLevel.level(p) === 13 && Number(p.persistentData.getLong('ld_legacy_xp')) === old;
      checks['永久阶段4和战25魔12跨重启保留'] = LDLevel.stage(p) === 4 && LDLevel.directions(p).combat.useLevel === 25 && LDLevel.directions(p).magic.useLevel === 12;
      checks['领取10键跨重启保留'] = p.persistentData.getInt('liandong_level_claimed') === 10;
      var n = 0;
      for (var i = 0; i < 36; i++) { var stack = p.getInventory().getItem(i); if (String(stack.id) === 'apotheosis:gem_dust') n += Number(stack.getCount()); }
      checks['重新登录不重发10级奖励'] = n === 0;
      var RL = Java.loadClass('net.minecraft.resources.ResourceLocation'), Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
      var inst = p.getAttribute(Reg.ATTRIBUTE.getHolder(RL.parse('minecraft:generic.max_health')).get()), id = RL.parse('liandong:level_0'), mod = inst.getModifier(id);
      var count = 0, it = inst.getModifiers().iterator(); while (it.hasNext()) if (String(it.next().id()) === 'liandong:level_0') count++;
      checks['跨重启重挂属性唯一且13级生命加1'] = count === 1 && mod !== null && Number(mod.amount()) === 1;
      notes['边界'] = '新的Java进程读取上一轮临时世界中的二进制玩家NBT和Pufferfish世界数据，调用生产登录函数；不代表联网握手、真实玩家迁移或发布快照。';
    } catch (err) { error = String(err); }
    finally { notes['清理'] = LDTest.cleanup(server); }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
  }))));
