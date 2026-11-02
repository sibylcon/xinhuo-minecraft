// F10 夜魇潜行者削弱：Born in Chaos 按世界累计 dayTime 给它叠力量/抗性/再生，服务器 24 小时走，开服两天就到满档。
// 这些写死在模组代码里，没有配置或数据开关，只能挂属性和 NeoForge 效果事件。enabled=false 整段不生效，便于回滚。
var LDStalker = (() => {
  var cfg = JsonIO.read('kubejs/config/liandong_stalker.json');
  var Attributes = Java.loadClass('net.minecraft.world.entity.ai.attributes.Attributes');
  var MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
  var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
  var ParticleTypes = Java.loadClass('net.minecraft.core.particles.ParticleTypes');
  var Applicable = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Applicable');
  var Result = Java.loadClass('net.neoforged.neoforge.event.entity.living.MobEffectEvent$Applicable$Result');

  function isStalker(entity) {
    return !!entity && String(entity.getType().toString()) === cfg.entity;
  }

  // 重载区块时也会走这里，所以存量的怪同样改到。基础值写进实体 NBT，重复设置无害。
  function tune(entity) {
    if (!cfg.enabled) return;
    entity.getAttribute(Attributes.MAX_HEALTH).setBaseValue(Number(cfg.max_health));
    entity.getAttribute(Attributes.ATTACK_DAMAGE).setBaseValue(Number(cfg.attack_damage));
    entity.getAttribute(Attributes.FOLLOW_RANGE).setBaseValue(Number(cfg.follow_range));
    if (entity.getHealth() > entity.getMaxHealth()) entity.setHealth(entity.getMaxHealth());
  }

  function applicable(e) {
    if (!cfg.enabled) return;
    var entity = e.getEntity(), inst = e.getEffectInstance();
    if (isStalker(entity)) {
      if (cfg.blocked_effects.indexOf(String(inst.getEffect().getRegisteredName())) >= 0) e.setResult(Result.DO_NOT_APPLY);
      return;
    }
    // 满档命中是隐藏的凋零 II 10 秒；降成初档的凋零 I。其他来源的凋零都显示图标，不受影响。
    if (entity.isPlayer() && inst.getEffect() === MobEffects.WITHER && inst.getAmplifier() === 1 &&
      inst.getDuration() === 200 && !inst.isVisible() && !inst.isAmbient()) {
      e.setResult(Result.DO_NOT_APPLY);
      entity.addEffect(new MobEffectInstance(MobEffects.WITHER, 200, 0, false, false));
    }
  }

  // 重生保护 10 秒一过就被守在旁边的同一只杀掉（10-30 22:00 xilo374 连死 8 次），所以杀人后它退回黑暗。
  function playerDied(e) {
    var killer = e.source.actual;
    if (!cfg.enabled || !cfg.leave_after_kill || !isStalker(killer)) return;
    killer.level.sendParticles(ParticleTypes.LARGE_SMOKE, killer.getX(), killer.getY() + 1, killer.getZ(), 24, 0.5, 1, 0.5, 0.02);
    killer.discard();
  }

  return {cfg: cfg, isStalker: isStalker, tune: tune, applicable: applicable, playerDied: playerDied, Applicable: Applicable};
})();
EntityEvents.spawned(LDStalker.cfg.entity, e => LDStalker.tune(e.entity));
EntityEvents.death('minecraft:player', e => LDStalker.playerDied(e));
NativeEvents.onEvent(LDStalker.Applicable, e => LDStalker.applicable(e));
