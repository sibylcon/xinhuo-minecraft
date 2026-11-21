// W6：抗毒茶点清除瘴泽中毒，并短暂获得天然抗毒效果；同时覆盖固体料理与草本饮品 finishUsingItem。
var XHAntidote = (() => {
  var ServerPlayer = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var MobEffects = Java.loadClass('net.minecraft.world.effect.MobEffects');
  var MobEffectInstance = Java.loadClass('net.minecraft.world.effect.MobEffectInstance');
  var BuiltInRegistries = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries');
  var ResourceLocation = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var antivenom = BuiltInRegistries.MOB_EFFECT.getHolder(ResourceLocation.parse('naturalist:antivenom')).orElse(null);

  function applyStack(p, food) {
    if (!(p instanceof ServerPlayer) || !food || food.isEmpty() || !food.hasTag('liandong:antidote_meals')) return;
    p.removeEffect(MobEffects.POISON);
    if (antivenom) {
      var current = p.getEffect(antivenom);
      if (!current || current.getDuration() < 1200)
        p.addEffect(new MobEffectInstance(antivenom, 1200, 0, false, true, true));
    }
    p.displayClientMessage(Text.of('§b[行旅] 草本清苦，瘴气暂退。'), true);
  }
  function apply(e) {
    applyStack(e.entity, e.item);
  }
  return {apply: apply, applyStack: applyStack};
})();
NativeEvents.onEvent(Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingEntityUseItemEvent$Finish'), e => {
  var ent = e.getEntity();
  if (ent && ent.level && !ent.level.isClientSide()) XHAntidote.applyStack(ent, e.getItem());
});
