// PHASES: run,wait:3,check
// G4：临时世界、原生玩家/NBT/技能/进度/属性。只在内存放行场景快照，不改pack的ready:false。
var LDG4 = {checks: {}, notes: {}, error: '', players: [], async: {}};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var server = ctx.source.server, world = server.overworld(), checks = LDG4.checks, notes = LDG4.notes;
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var CT = Java.loadClass('net.minecraft.nbt.CompoundTag');
    var IO = Java.loadClass('net.minecraft.nbt.NbtIo');
    var Acc = Java.loadClass('net.minecraft.nbt.NbtAccounter');
    var Stats = Java.loadClass('net.minecraft.stats.Stats');
    var GP = Java.loadClass('com.mojang.authlib.GameProfile');
    var UUID = Java.loadClass('java.util.UUID');
    var GameType = Java.loadClass('net.minecraft.world.level.GameType');
    var bus = Java.loadClass('net.neoforged.neoforge.common.NeoForge').EVENT_BUS;
    var xp = cat => LDSkills.experience(cat);
    function output() { JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: LDG4.error}); }
    function run(label, fn) {
      console.info('[场景G4] ' + label);
      try { fn(); } catch (err) { checks[label] = false; notes[label + '异常'] = String(err); }
      output();
    }
    function fresh(label, profile) {
      var p = LDTest.player(server, label, profile);
      LDSkills.CATS.forEach(c => LDSkills.category ? LDSkills.category(c).unlock(p) :
        Java.loadClass('net.puffish.skillsmod.api.SkillsAPI').getCategory(RL.parse('liandong:' + c)).get().unlock(p));
      p.setGameMode(GameType.SURVIVAL);
      LDG4.players.push(p); return p;
    }
    function count(p, id) {
      var n = 0;
      for (var i = 0; i < 36; i++) { var s = p.getInventory().getItem(i); if (String(s.id) === id) n += Number(s.getCount()); }
      return n;
    }
    function sumDirs(p) { var d = LDLevel.directions(p); return Object.keys(d).reduce((n, k) => n + d[k].xp, 0); }
    function part(p, label) { return LDLevel.parts(p).filter(r => r.name === label)[0]; }
    function grant(p, id) {
      var a = server.getAdvancements().get(RL.parse(id));
      if (!a) throw Error('进度不存在：' + id);
      var it = p.getAdvancements().getOrStartProgress(a).getRemainingCriteria().iterator(), todo = [];
      while (it.hasNext()) todo.push(String(it.next()));
      todo.forEach(k => p.getAdvancements().award(a, k));
    }
    function modifier(p, attr, id) {
      var inst = p.getAttribute(Reg.ATTRIBUTE.getHolder(RL.parse(attr)).get()), m = inst.getModifier(RL.parse(id));
      var n = 0, it = inst.getModifiers().iterator(); while (it.hasNext()) if (String(it.next().id()) === id) n++;
      return {amount: m ? Number(m.amount()) : 0, count: n};
    }
    function near(a, b) { return Math.abs(Number(a) - b) < 0.000001; }
    try {
      if (phase === 'run') {
        run('快照未就绪拒绝迁移', () => {
          var p = fresh('LDG4Guard'), id = String(p.uuid), was = LDLevel.snapshot.ready;
          LDLevel.snapshot.ready = false;
          LDLevel.snapshot.players[id] = {old_level: 13, stage_floor: 5, dir_floor: {combat: 25}};
          var denied = false;
          try { LDLevel.migrate(p); } catch (err) { denied = String(err).indexOf('禁止') >= 0; }
          finally { delete LDLevel.snapshot.players[id]; LDLevel.snapshot.ready = was; }
          checks['未就绪拒绝且无迁移或floor写入'] = denied && p.persistentData.getInt('ld_migration_version') === 0 && p.persistentData.getInt('ld_stage_floor') === 0;
        });
        LDLevel.snapshot.ready = true;
        run('新档与新刻度', () => {
          var p = fresh('LDG4New'); LDLevel.refresh(p); LDG4.first = p;
          checks['新档1级下一档200'] = LDLevel.level(p) === 1 && LDLevel.toNext(p) === 200 && LDLevel.stage(p) === 0;
          LDLevel.cfg.awards['g4:hundred'] = {xp: 200, source: 'milestones', direction: 'engineering', period: 'once'};
          checks['200经验恰为2级'] = LDLevel.award(p, 'g4:hundred') === 200 && LDLevel.level(p) === 2 && LDLevel.toNext(p) === 201;
          checks['重复及未知凭证无奖励'] = LDLevel.award(p, 'g4:hundred') === 0 && LDLevel.award(p, 'g4:unknown') === 0 && LDLevel.xp(p) === 200;
          checks['纯来源方向合计等于总经验'] = sumDirs(p) === LDLevel.xp(p) && LDLevel.directions(p).engineering.xp === 200;
        });
        run('八系技能与收藏逐档计价', () => {
          var p = fresh('LDG4Sources'); LDLevel.migrate(p);
          LDSkills.CATS.forEach(c => xp(c).setLevel(p, 1));
          checks['八系首级3合计24'] = part(p, '技能').got === 24 && sumDirs(p) === 24;
          var d = LDLevel.directions(p);
          checks['五方向按技能分账'] = d.combat.xp === 3 && d.magic.xp === 6 && d.engineering.xp === 6 && d.agriculture.xp === 9 && d.exploration.xp === 0;
          var col = p.persistentData.getCompound('liandong_col_claimed'), total = 0, per = [2, 8, 40, 160, 750];
          for (var i = 0; i < per.length; i++) {
            col.putInt('cobblestone', i + 1); p.persistentData.put('liandong_col_claimed', col); total += per[i];
            checks['收藏第' + (i + 1) + '档累计计价'] = part(p, '收藏').got === total;
          }
          checks['收藏重复读取不加经验'] = part(p, '收藏').got === 960 && part(p, '收藏').got === 960;
        });
        run('真实首领统计与门进度', () => {
          var p = fresh('LDG4Boss'); LDLevel.migrate(p);
          LDLevel.cfg.bosses.forEach(r => { p.getStats().add(Stats.ENTITY_KILLED.get(Reg.ENTITY_TYPE.get(RL.parse(r.id))), 1); });
          checks['27首领实际ID合计4240'] = part(p, '首领').got === 4240;
          LDLevel.cfg.bosses.forEach(r => { p.getStats().add(Stats.ENTITY_KILLED.get(Reg.ENTITY_TYPE.get(RL.parse(r.id))), 1); });
          checks['第二次击杀总价不变'] = part(p, '首领').got === 4240;
          var a = fresh('LDG4Gate'); LDLevel.migrate(a);
          grant(a, 'liandong:gates/clear_bone_1'); grant(a, 'liandong:gates/clear_boss_frostmaw'); grant(a, 'liandong:gates/deep_10');
          checks['原生进度事件100加150加60'] = part(a, '讨伐门').got === 310 && LDLevel.stored(server, 'LDG4Gate') === 2;
          grant(a, 'liandong:gates/deep_10'); checks['同进度不重复计价'] = part(a, '讨伐门').got === 310;
          LDLevel.cfg.gates.forEach(r => grant(a, r.id));
          checks['现存17门进度合计1800'] = part(a, '讨伐门').got === 1800;
        });
        run('全方向一次性与周上限', () => {
          var p = fresh('LDG4Week'); LDLevel.migrate(p);
          ['combat', 'magic', 'engineering', 'agriculture', 'exploration'].forEach(d => {
            LDLevel.cfg.awards['g4:once_' + d] = {xp: 25, source: 'exploration', direction: d, period: 'once'};
            checks['一次性方向' + d] = LDLevel.award(p, 'g4:once_' + d) === 25 && LDLevel.award(p, 'g4:once_' + d) === 0;
          });
          LDLevel.cfg.awards['g4:order'] = {xp: 100, source: 'commissions', direction: 'agriculture', period: 'week'};
          checks['周凭证去重与250后软递减'] = LDLevel.award(p, 'g4:order', 'a') === 100 && LDLevel.award(p, 'g4:order', 'a') === 0 && LDLevel.award(p, 'g4:order', 'b') === 100 && LDLevel.award(p, 'g4:order', 'c') === 60 && LDLevel.award(p, 'g4:order', 'd') === 20;
          var w = p.persistentData.getCompound('ld_level_week'); w.putLong('week', LDLevel.week(Date.now()) - 1); p.persistentData.put('ld_level_week', w);
          checks['换周保留历史累计'] = LDLevel.award(p, 'g4:order', 'a') === 100 && part(p, '委托').got === 380 && sumDirs(p) === LDLevel.xp(p);
          w = p.persistentData.getCompound('ld_level_week'); w.putLong('week', LDLevel.week(Date.now()) + 1); p.persistentData.put('ld_level_week', w);
          checks['时钟倒拨不重开已用凭证'] = LDLevel.award(p, 'g4:order', 'a') === 0;
        });
        run('迁移两次共享floor及离线NBT存读', () => {
          var p = fresh('LDG4Legacy'), pid = String(p.uuid);
          LDLevel.snapshot.players[pid] = {old_level: 13, stage_floor: 4, dir_floor: {combat: 25, magic: 12}};
          p.persistentData.putInt('liandong_level_claimed', 10);
          LDLevel.migrate(p); var keep = Number(p.persistentData.getLong('ld_legacy_xp'));
          checks['旧1300经验按新曲线7级且已领10键保留'] = LDLevel.level(p) === 7 && p.persistentData.getInt('liandong_level_claimed') === 10;
          xp('spellcraft').setLevel(p, 1); LDLevel.migrate(p);
          checks['二次迁移不重算legacy'] = p.persistentData.getLong('ld_legacy_xp') === keep && LDLevel.xp(p) === 1303;
          checks['旧floor仅供审计且不伪造经验分账'] = LDLevel.stage(p) === 0 && LDLevel.verifiedStage(p) === 0 && p.persistentData.getCompound('ld_civilization').getInt('legacy_stage') === 4 && LDLevel.directions(p).combat.useLevel === 25 && sumDirs(p) === 3 && part(p, '老玩家保留').got === 1300;
          LDLevel.snapshot.players[pid].stage_floor = 1; LDLevel.snapshot.players[pid].dir_floor.combat = 0; LDLevel.migrate(p);
          checks['同版本快照不授予新阶且方向保底不降'] = LDLevel.stage(p) === 0 && LDLevel.directions(p).combat.useLevel === 25;
          var path = 'scenario-tmp/g4-legacy.dat'; IO.writeCompressed(p.saveWithoutId(new CT()), path);
          var q = fresh('LDG4Legacy', p.getGameProfile()); q.load(IO.readCompressed(path, Acc.unlimitedHeap())); LDLevel.refresh(q); LDLevel.refresh(q);
          checks['原生二进制存读后等级floor领取键保留'] = LDLevel.level(q) === 7 && LDLevel.stage(q) === 0 && LDLevel.verifiedStage(q) === 0 && LDLevel.directions(q).combat.useLevel === 25 && q.persistentData.getInt('liandong_level_claimed') === 10 && count(q, 'apotheosis:gem_dust') === 0;
          LDG4.saved = q;
          var team = Object.keys(LDLevel.snapshot.players).filter(id => id === '6f4bb992-ccf1-4493-a220-91343ce39d6a' || id === 'bf8d35e7-7736-40cc-9a19-ce5987980bae');
          var values = team.map(id => { var t = fresh('LDG4Team', new GP(UUID.fromString(id), 'LDG4Team')); LDLevel.migrate(t); return {stage: LDLevel.stage(t), combat: LDLevel.directions(t).combat.useLevel}; });
          checks['实际两成员缺新版凭证均从安身且方向保底保留'] = values.length === 2 && values.every(v => v.stage === 0) && values[0].combat === values[1].combat;
        });
        run('封顶与奖励属性', () => {
          var p = fresh('LDG4High'); LDLevel.refresh(p); p.persistentData.putLong('ld_legacy_xp', 120000); p.persistentData.putInt('liandong_level_claimed', 300);
          LDLevel.refresh(p); var dust = count(p, 'apotheosis:gem_dust'); LDLevel.refresh(p);
          checks['超过300封顶且下一档0'] = LDLevel.level(p) === 300 && LDLevel.toNext(p) === 0 && LDLevel.xp(p) === 104351;
          checks['封顶不再发310奖励'] = dust === 0 && count(p, 'apotheosis:gem_dust') === 0 && p.persistentData.getInt('liandong_level_claimed') === 300;
          var a = fresh('LDG4Attr'); a.persistentData.putInt('ld_migration_version', 2); a.persistentData.putLong('ld_legacy_xp', 5076); a.persistentData.putInt('liandong_level_claimed', 20);
          LDLevel.refresh(a); LDLevel.apply(a); LDLevel.apply(a);
          var h = modifier(a, 'minecraft:generic.max_health', 'liandong:level_0'), atk = modifier(a, 'minecraft:generic.attack_damage', 'liandong:level_1'), spell = modifier(a, 'irons_spellbooks:spell_power', 'liandong:level_2');
          checks['25级生命2攻击法强各1%且唯一'] = near(h.amount, 2) && h.count === 1 && near(atk.amount, 0.01) && atk.count === 1 && near(spell.amount, 0.01) && spell.count === 1;
          var b = fresh('LDG4Reward'); b.persistentData.putInt('ld_migration_version', 2); b.persistentData.putLong('ld_legacy_xp', 3971); LDLevel.refresh(b);
          checks['新档补发实际未领10及20奖励'] = b.persistentData.getInt('liandong_level_claimed') === 20 && count(b, 'apotheosis:gem_dust') === 16;
          notes['角色属性'] = {health: h, attack: atk, spell: spell};
        });
        run('角色属性原生重生', () => {
          var o = LDTest.online(server);
          o.persistentData.putLong('ld_legacy_xp', 5076); o.persistentData.putInt('ld_migration_version', 2); o.persistentData.putInt('liandong_level_claimed', 20); LDLevel.apply(o);
          o.setHealth(0); o.die(world.damageSources().genericKill());
          var q = LDTest.respawn(server, o); LDG4.respawn = q;
          checks['重生挂钩重挂唯一生命修饰'] = near(modifier(q, 'minecraft:generic.max_health', 'liandong:level_0').amount, 2) && modifier(q, 'minecraft:generic.max_health', 'liandong:level_0').count === 1;
        });
        run('铁魔法原生事件与Ars处理函数', () => {
          var p = fresh('LDG4Iron'); LDLevel.migrate(p); LDSkillFeedback.check(p); LDG4.iron = p;
          var spells = Java.loadClass('io.redspace.ironsspellbooks.api.registry.SpellRegistry'), src = Java.loadClass('io.redspace.ironsspellbooks.api.spells.CastSource');
          var spell = spells.getSpell('irons_spellbooks:heal');
          spell.castSpell(world, 1, p, src.SPELLBOOK, false);
          checks['铁魔法真实castSpell自然发事件加4对应魔法技能'] = Number(xp('spellcraft').getTotal(p)) === 4;
          checks['同tick重复施法冷却阻断'] = LDArcane.gain(p) === 0;
          var fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayerFactory').getMinecraft(world);
          var creative = fresh('LDG4Creative'); creative.setGameMode(GameType.CREATIVE);
          var spectator = fresh('LDG4Spectator'); spectator.setGameMode(GameType.SPECTATOR);
          checks['假玩家不计对应魔法技能'] = LDArcane.gain(fake) === 0;
          checks['创造玩家不计对应魔法技能'] = creative.isCreative() && LDArcane.gain(creative) === 0;
          checks['旁观玩家不计对应魔法技能'] = spectator.isSpectator() && LDArcane.gain(spectator) === 0;
          var ars = fresh('LDG4Ars'); LDLevel.migrate(ars); LDG4.ars = ars;
          // Ars构造夹具两轮重载歧义，停止重试。只测同一生产处理函数＋真实玩家/原生tick。
          // 参数替身不作为原生事件证据；NativeEvents那一行挂钩保留“静”，交发布冒烟。
          function event(player, canceled, tile) {
            return {getEntity: () => player, context: {castingTile: tile, isCanceled: () => false}, isCanceled: () => canceled};
          }
          LDArcane.ars(event(ars, false, null));
          var canceled = fresh('LDG4Cancel'); LDLevel.migrate(canceled); LDG4.canceled = canceled;
          LDArcane.ars(event(canceled, true, null));
          var tile = fresh('LDG4Tile'); LDLevel.migrate(tile); LDG4.tile = tile;
          LDArcane.ars(event(tile, false, {}));
          var contextCanceled = fresh('LDG4Context'); LDLevel.migrate(contextCanceled); LDG4.contextCanceled = contextCanceled;
          var contextEvent = event(contextCanceled, false, null); contextEvent.context.isCanceled = () => true; LDArcane.ars(contextEvent);
          notes['施法边界'] = '铁魔法castSpell由模组实际发事件。Ars构造夹具两轮失败后降级，只测生产ars处理函数（事件参数替身）与真实玩家/原生tick；NativeEvents.onEvent(LDArcane.ArsCast, e => LDArcane.ars(e))仅静。Ars自然触发、客户端右键及Ars法强未测，交发布冒烟。';
        });
        run('AE2组件原生序列化', () => {
          var Cell = Java.loadClass('appeng.me.cells.BasicCellInventory'), Key = Java.loadClass('appeng.api.stacks.AEItemKey');
          var Action = Java.loadClass('appeng.api.config.Actionable'), Source = Java.loadClass('appeng.api.networking.security.IActionSource');
          var cell = Item.of('ae2:item_storage_cell_16k'), inv = Cell.createInventory(cell, null);
          var samples = ['mekanismgenerators:fusion_reactor_controller', 'cataclysm:cursium_chestplate', 'ars_nouveau:archmage_spell_book'];
          var stored = samples.map(id => Number(inv.insert(Key['of(net.minecraft.world.item.ItemStack)'](Item.of(id)), 1, Action.MODULATE, Source.empty())));
          inv.persist(); var nbt = cell.save(server.registryAccess());
          IO.writeCompressed(nbt, 'kubejs/exported/g4-ae2.dat');
          checks['AE2存储组件含三种顶端样本'] = stored.every(n => n === 1);
          notes['AE2序列化边界'] = '本机原生16k元件插入聚变/顶甲/大法师书，二进制导出供已有迁移扫描器抽查；不动真实玩家元件。';
        });
        run('档案与技能页实际内容', () => {
          var p = LDG4.saved, DC = Java.loadClass('net.minecraft.core.component.DataComponents');
          function lore(stack) { var rows = [], c = stack.get(DC.LORE); if (c) c.lines().forEach(x => rows.push(String(x.getString()))); return rows; }
          LDGui.open(p, 'profile'); var lines = lore(p.containerMenu.data.getSlot(4, 1).getItem()); p.doCloseContainer();
          checks['实际档案有下一档与五方向保留说明'] = lines.some(s => s.indexOf('下一级还差') >= 0) && ['战斗', '魔法', '工程', '农业', '探索'].every(n => lines.some(s => s.indexOf(n) >= 0)) && lines.some(s => s.indexOf('保留') >= 0);
          LDGui.open(p, 'skills'); var found = {};
          for (var y = 0; y < 6; y++) for (var x = 0; x < 9; x++) { var title = String(p.containerMenu.data.getSlot(x, y).getItem().getHoverName().getString()); ['魔艺', '法术'].forEach(n => { if (title.indexOf(n) >= 0) found[n] = true; }); }
          p.doCloseContainer(); checks['实际技能页有两系入口'] = found['魔艺'] && found['法术'];
          notes['档案实际文字'] = lines;
        });
      } else if (phase === 'check') {
        run('原生tick后的奥术结果', () => {
          checks['Ars处理函数原生tick加4对应魔法技能'] = !!LDG4.ars && Number(xp('sorcery').getTotal(LDG4.ars)) === 4;
          checks['Ars处理函数取消事件不计对应魔法技能'] = !!LDG4.canceled && Number(xp('sorcery').getTotal(LDG4.canceled)) === 0;
          checks['Ars处理函数机器归属不计对应魔法技能'] = !!LDG4.tile && Number(xp('sorcery').getTotal(LDG4.tile)) === 0;
          checks['Ars处理函数取消上下文不计对应魔法技能'] = !!LDG4.contextCanceled && Number(xp('sorcery').getTotal(LDG4.contextCanceled)) === 0;
          checks['铁魔法经验存留'] = !!LDG4.iron && Number(xp('spellcraft').getTotal(LDG4.iron)) === 4;
        });
        notes['清理'] = LDTest.cleanup(server);
      }
    } catch (err) { LDG4.error = String(err); }
    output(); return 1;
  }))));
