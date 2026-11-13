// PHASES: run
// 首次写入原生玩家存档，--keep-world留存后第二次新Java进程从同一隔离档加载。
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word()).requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, checks = {}, notes = {}, error = '', p = null;
    var uuid = Java.loadClass('java.util.UUID').fromString('c5828b11-1bb0-4d91-b5e4-389417bc0a65');
    function total(cat) { return Number(LDSkills.experience(cat).getTotal(p)); }
    function balance() { return LDShop.balance(LDShop.snapshot(p)); }
    try {
      var carrier = LDTest.online(server, {stayInWorld: true});
      var profile = new (Java.loadClass('com.mojang.authlib.GameProfile'))(uuid, 'LDXH5Disk');
      p = LDTest.player(server, 'LDXH5Disk', profile); p.connection = carrier.connection;
      var Cookie = Java.loadClass('net.minecraft.server.network.CommonListenerCookie');
      server.getPlayerList().placeNewPlayer(carrier.connection.getConnection(), p, Cookie.createInitial(profile, false));
      notes.UUID = String(uuid);
      var data = p.persistentData;
      if (!data.getBoolean('xh5_disk_saved')) {
        data.remove('liandong_skill_version'); data.remove('liandong_skill_split'); data.remove('liandong_skill_reward_levels');
        LDSkills.experience('arcane').setTotal(p, 1377); LDSkills.migrate(p);
        LDSkills.experience('mining').setLevel(p, 10); LDSkillFeedback.check(p); LDSkills.apply(p);
        ['sorcery', 'spellcraft', 'mining'].forEach(cat => data.putInt('xh5_disk_' + cat, total(cat)));
        data.putLong('xh5_disk_money', balance()); data.put('xh5_disk_paid', data.getCompound('liandong_skill_reward_levels').copy());
        data.putBoolean('xh5_disk_saved', true);
        checks['原生技能迁移并准备持久存档'] = total('sorcery') + total('spellcraft') === 1377 && total('arcane') === 0;
        notes['阶段'] = '写入，须停服留存后第二次启动验证';
      } else {
        checks['原生技能经验重启后保持'] = ['sorcery', 'spellcraft', 'mining'].every(cat => total(cat) === data.getInt('xh5_disk_' + cat)) && total('arcane') === 0;
        var before = balance(); LDSkills.migrate(p); LDSkillFeedback.check(p); LDSkills.apply(p);
        checks['重启迁移与反馈不重复发币'] = before === Number(data.getLong('xh5_disk_money')) && balance() === before;
        var saved = data.getCompound('xh5_disk_paid'), paid = data.getCompound('liandong_skill_reward_levels');
        checks['奖励高水位重启后保持'] = LDSkills.CATS.every(cat => saved.getInt(cat) === paid.getInt(cat));
        var RL = Java.loadClass('net.minecraft.resources.ResourceLocation'), Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
        var mod = p.getAttribute(Reg.ATTRIBUTE.getHolder(RL.parse('apothic_attributes:mining_speed')).get()).getModifier(RL.parse('liandong:skill_mining_l0'));
        checks['原生持久属性无叠加'] = mod && Math.abs(Number(mod.amount()) - 0.2) < 0.000001;
        notes['阶段'] = '新Java进程读档核验';
      }
      notes['经验及钱'] = {sorcery: total('sorcery'), spellcraft: total('spellcraft'), mining: total('mining'), money: balance()};
    } catch (err) { error = String(err); }
    finally {
      if (p && server.getPlayerList().getPlayers().contains(p)) server.getPlayerList().remove(p);
      notes['清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error}); return 1;
  })
)));
