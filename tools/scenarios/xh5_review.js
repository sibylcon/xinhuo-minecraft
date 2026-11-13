// PHASES: setup,wait:3,finish
// 独立复核：旧满级及两系存量、部分写入重入、收益封顶、真实采矿。
var XH5R = {checks: {}, notes: {}};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario').then(
  e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word()).requires(s => s.hasPermission(2)).executes(ctx => {
    var phase = String(Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').getString(ctx, 'phase'));
    var server = ctx.source.server, w = server.overworld(), checks = XH5R.checks, notes = XH5R.notes;
    function run(name, fn) { try { fn(); } catch (err) { checks[name] = false; notes[name] = String(err); } }
    function exp(cat) { return LDSkills.experience(cat); }
    function total(p, cat) { return Number(exp(cat).getTotal(p)); }
    function value(lv) { return LDLevel.cfg.sources.skills.levels.slice(0, lv).reduce((a, b) => a + Number(b || 0), 0); }
    function balance(p) { return LDShop.balance(LDShop.snapshot(p)); }
    function fresh(name) { var p = LDTest.player(server, name); p.initInventoryMenu(); LDLevel.refresh(p); LDSkillFeedback.check(p); return p; }
    if (phase === 'setup') {
      run('满级及已有双系', () => {
        var p = LDTest.player(server, 'LDX5Review'); p.initInventoryMenu();
        p.persistentData.remove('liandong_skill_version'); p.persistentData.remove('liandong_skill_split'); p.persistentData.remove('liandong_skill_reward_levels');
        exp('arcane').setLevel(p, 20); exp('sorcery').setLevel(p, 3); exp('spellcraft').setLevel(p, 5);
        var old = total(p, 'arcane'), a = total(p, 'sorcery'), b = total(p, 'spellcraft');
        var expected = value(20) + value(3) + value(5), money = balance(p);
        LDSkills.migrate(p);
        var firstA = total(p, 'sorcery'), firstB = total(p, 'spellcraft');
        checks['旧满级与已有双系总经验守恒'] = total(p, 'arcane') === 0 && firstA === a + Math.floor(old / 2) && firstB === b + old - Math.floor(old / 2);
        var got = value(LDSkills.level(p, 'sorcery')) + value(LDSkills.level(p, 'spellcraft')) + LDSkills.splitCredit(p, LDLevel.cfg.sources.skills.levels);
        checks['旧满级与已有双系综合贡献守恒'] = got === expected;
        LDSkills.migrate(p);
        checks['重复迁移不发铜币不增经验'] = balance(p) === money && total(p, 'sorcery') === firstA && total(p, 'spellcraft') === firstB;
        var split = p.persistentData.getCompound('liandong_skill_split'); split.putBoolean('completed', false); p.persistentData.put('liandong_skill_split', split); p.persistentData.remove('liandong_skill_version');
        exp('spellcraft').setTotal(p, b); exp('arcane').setTotal(p, old); LDSkills.migrate(p);
        checks['模拟只写一系后重入不重复分配'] = total(p, 'sorcery') === firstA && total(p, 'spellcraft') === firstB && total(p, 'arcane') === 0 && balance(p) === money;
        notes['迁移'] = {old: old, beforeA: a, beforeB: b, afterA: firstA, afterB: firstB, contribution: got, expected: expected};
      });
      run('收益封顶后综合等级刷新准备', () => {
        var p = fresh('LDX5ReviewRefresh'), x = exp('mining');
        x.setLevel(p, 10); x.addTotal(p, Number(x.getRequired(p, 10)) - 1); LDSkillFeedback.check(p); LDLevel.refresh(p);
        var target = LDLevel.requiredXp(2) - 1, raw = LDLevel.creditedXp(p);
        p.persistentData.putLong('ld_growth_retained_xp', Math.max(0, target - raw)); LDLevel.refresh(p); LDSkillFeedback.check(p);
        var Pos = Java.loadClass('net.minecraft.core.BlockPos'), Hand = Java.loadClass('net.minecraft.world.InteractionHand'), sp = w.getSharedSpawnPos();
        var pos = new Pos(sp.x + 12, 220, sp.z + 12); p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
        p.teleportTo(pos.x + .5, pos.y, pos.z + 2.5); p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_pickaxe'));
        w.getBlock(pos.x, pos.y, pos.z).set('minecraft:stone');
        checks['反例起点技能10综合经验199'] = LDSkills.level(p, 'mining') === 10 && LDLevel.xp(p) === target && LDLevel.stored(server, String(p.getGameProfile().getName())) === 1;
        checks['真实挖石跨技能11'] = p.gameMode.destroyBlock(pos) && LDSkills.level(p, 'mining') === 11;
        XH5R.refreshPlayer = p;
      });
      run('真实采矿与属性上限', () => {
        var p = fresh('LDX5ReviewMine'), Pos = Java.loadClass('net.minecraft.core.BlockPos'), Hand = Java.loadClass('net.minecraft.world.InteractionHand');
        p.setGameMode(Java.loadClass('net.minecraft.world.level.GameType').SURVIVAL);
        var sp = w.getSharedSpawnPos(), pos = new Pos(sp.x + 9, 220, sp.z + 9); p.teleportTo(pos.x + .5, pos.y, pos.z + 2.5);
        p.setItemInHand(Hand.MAIN_HAND, Item.of('minecraft:iron_pickaxe')); w.getBlock(pos.x, pos.y, pos.z).set('minecraft:iron_ore');
        var before = total(p, 'mining'); checks['真实破坏铁矿加采矿经验'] = p.gameMode.destroyBlock(pos) && total(p, 'mining') === before + 10;
        exp('mining').setLevel(p, 60); LDSkillFeedback.check(p);
        var RL = Java.loadClass('net.minecraft.resources.ResourceLocation'), Reg = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
        var mod = p.getAttribute(Reg.ATTRIBUTE.getHolder(RL.parse('apothic_attributes:mining_speed')).get()).getModifier(RL.parse('liandong:skill_mining_l0'));
        checks['60级一阶实际属性按10级封顶'] = LDSkills.effectiveLevel(p, 'mining') === 10 && mod && Math.abs(Number(mod.amount()) - .2) < 0.000001;
      });
    } else if (phase === 'finish') {
      run('收益封顶后综合等级即时刷新', () => {
        var p = XH5R.refreshPlayer;
        checks['技能11级仍刷新综合等级计分板'] = LDLevel.level(p) === 2 && LDLevel.stored(server, String(p.getGameProfile().getName())) === 2 && LDSkills.effectiveLevel(p, 'mining') === 10;
        notes['反例终态'] = {skill: LDSkills.level(p, 'mining'), effective: LDSkills.effectiveLevel(p, 'mining'), xp: LDLevel.xp(p), stored: LDLevel.stored(server, String(p.getGameProfile().getName()))};
      });
      notes['清理'] = LDTest.cleanup(server);
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: ''}); return 1;
  })
)));
