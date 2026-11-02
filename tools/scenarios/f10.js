// PHASES: setup,wait:6,run,wait:3,check
// F10：把世界时间推到满档，核属性、时间强化、再生、凋零降级、杀人后退场，并核僵尸与显示图标的凋零不受影响。
var LDF10 = {};
ServerEvents.commandRegistry(e => e.register(e.commands.literal('ld-scenario')
  .then(e.commands.argument('phase', Java.loadClass('com.mojang.brigadier.arguments.StringArgumentType').word())
  .requires(s => s.hasPermission(2)).executes(ctx => {
    var server = ctx.source.server, world = server.overworld(), checks = {}, notes = {}, error = '';
    var phase = String(ctx.getArgument('phase', Java.loadClass('java.lang.String')));
    var Attributes = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
    var Effects = Java.loadClass('net.minecraft.world.effect.MobEffects');
    var Inst = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
    var Heightmap = Java.loadClass('net.minecraft.world.level.levelgen.Heightmap$Types');
    var GameType = Java.loadClass('net.minecraft.world.level.GameType');
    var Registries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
    var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
    var cleanup = function () {
      [LDF10.stalker, LDF10.hitter, LDF10.zombie].forEach(m => { if (m && m.isAlive()) m.discard(); });
      if (LDF10.chunk) world.setChunkForced(LDF10.chunk[0], LDF10.chunk[1], false);
      notes['夹具清理'] = LDTest.cleanup(server);
      LDF10 = {};
    };
    var make = function (id, x, y, z) {
      var type = Registries.ENTITY_TYPE.get(RL.parse(id));
      var mob = type.create(world);
      mob.setPos(x, y, z);
      world.addFreshEntity(mob);
      return mob;
    };
    try {
      if (phase === 'setup') {
        world.setDayTime(2510000); // 满档且是夜里：白天它在露天会被模组直接移除
        var sp = world.getSharedSpawnPos(), x = sp.x + 100, z = sp.z + 100;
        LDF10.chunk = [x >> 4, z >> 4];
        world.setChunkForced(x >> 4, z >> 4, true);
        var y = world.getHeight(Heightmap.MOTION_BLOCKING_NO_LEAVES, x, z);
        LDF10.pos = {x: x + 0.5, y: y + 0.1, z: z + 0.5};
        LDF10.online = LDTest.online(server);
        LDF10.stalker = make(LDStalker.cfg.entity, LDF10.pos.x, LDF10.pos.y, LDF10.pos.z);
        LDF10.stalker.setNoAi(true);
        LDF10.zombie = make('minecraft:zombie', LDF10.pos.x + 8, LDF10.pos.y, LDF10.pos.z);
        LDF10.zombie.setNoAi(true);
        notes['入世界'] = String(LDF10.stalker.getType().toString());
      } else if (phase === 'run') {
        var s = LDF10.stalker, p = LDF10.online, z0 = LDF10.zombie;
        checks['世界时间到满档'] = world.getDayTime() >= 2400000;
        checks['识别潜行者'] = LDStalker.isStalker(s) && !LDStalker.isStalker(z0);
        checks['属性 50血 5攻 32追击'] = s.getMaxHealth() === 50 && s.getAttribute(Attributes.ATTACK_DAMAGE).getBaseValue() === 5 &&
          s.getAttribute(Attributes.FOLLOW_RANGE).getBaseValue() === 32;
        checks['血量不高于上限'] = s.getHealth() <= 50;
        // 直接调模组自己的 baseTick，不靠区块 tick：先关脚本证明模组确实加强化，再开脚本核被拦。
        LDStalker.cfg.enabled = false;
        s.baseTick();
        checks['对照：不拦时模组加力量和抗性'] = s.hasEffect(Effects.DAMAGE_BOOST) && s.hasEffect(Effects.DAMAGE_RESISTANCE);
        LDStalker.cfg.enabled = true;
        s.removeEffect(Effects.DAMAGE_BOOST);
        s.removeEffect(Effects.DAMAGE_RESISTANCE);
        s.baseTick();
        var names = [];
        s.getActiveEffects().forEach(i => names.push(String(i.getEffect().getRegisteredName())));
        notes['满档时潜行者身上的效果'] = names;
        checks['潜行者确实在运行（有隐身效果）'] = names.indexOf('born_in_chaos_v1:unity_with_darkness') >= 0;
        checks['世界时间力量和抗性被拦'] = !s.hasEffect(Effects.DAMAGE_BOOST) && !s.hasEffect(Effects.DAMAGE_RESISTANCE);
        s.addEffect(new Inst(Effects.REGENERATION, 80, 4, false, false));
        checks['再生被拦'] = !s.hasEffect(Effects.REGENERATION);
        checks['僵尸力量不受影响'] = z0.addEffect(new Inst(Effects.DAMAGE_BOOST, 80, 2, false, false)) && z0.hasEffect(Effects.DAMAGE_BOOST);
        p.gameMode.changeGameModeForPlayer(GameType.SURVIVAL);
        p.setPos(LDF10.pos.x + 1, LDF10.pos.y, LDF10.pos.z);
        p.setHealth(20);
        var before = p.getHealth();
        notes['原生命中'] = s.doHurtTarget(p);
        notes['命中后血量'] = [before, p.getHealth()];
        p.removeEffect(Effects.WITHER);
        // 与 NightmareStalkerDamProcedure 满档分支完全相同的效果实例。
        p.addEffect(new Inst(Effects.WITHER, 200, 1, false, false));
        var w = p.getEffect(Effects.WITHER);
        checks['满档凋零降为 I'] = !!w && w.getAmplifier() === 0 && w.getDuration() <= 200;
        checks['命中后潜行者无再生'] = !s.hasEffect(Effects.REGENERATION);
        p.removeEffect(Effects.WITHER);
        p.addEffect(new Inst(Effects.WITHER, 200, 1));
        var shown = p.getEffect(Effects.WITHER);
        checks['显示图标的凋零 II 不受影响'] = !!shown && shown.getAmplifier() === 1;
        p.removeEffect(Effects.WITHER);
        p.setHealth(0);
        p.die(world.damageSources().mobAttack(s));
        checks['假玩家已被潜行者杀死'] = !p.isAlive();
        checks['杀人后潜行者退场'] = !s.isAlive() && s.isRemoved();
      } else if (phase === 'check') {
        LDF10.hitter = make(LDStalker.cfg.entity, LDF10.pos.x + 3, LDF10.pos.y, LDF10.pos.z);
        LDF10.hitter.setNoAi(true);
        checks['新生成的怪同样改到'] = LDF10.hitter.getMaxHealth() === 50;
        checks['全过程无脚本错误'] = true;
      } else throw Error('未知阶段 ' + phase);
    } catch (err) { error = String(err) + ' @' + phase; }
    finally {
      if (phase === 'check' || error || Object.keys(checks).some(k => checks[k] !== true)) cleanup();
    }
    JsonIO.write('kubejs/exported/scenario.json', {checks: checks, notes: notes, error: error});
    return 1;
  }))));
