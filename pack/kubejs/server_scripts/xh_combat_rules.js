// XH21：不写物品或迁移档案；按真实有效阶刷新已有自有属性来源。
var XHCombat = (() => {
  var Rules = Java.loadClass('cn.xinhuo.compat.CombatRules');
  var Harm = Java.loadClass('com.hollingsworth.arsnouveau.common.spell.effect.EffectHarm');
  var Heal = Java.loadClass('com.hollingsworth.arsnouveau.common.spell.effect.EffectHeal');
  var Iron = Java.loadClass('cn.xinhuo.compat.IronCombatAccess');
  var Apothic = Java.loadClass('cn.xinhuo.compat.ApothicCombatAccess');
  var Reduction = Java.loadClass('cn.xinhuo.compat.ApothicReductionAccess');
  var Rage = Java.loadClass('cn.xinhuo.compat.RelicsRageAccess');
  var Protection = Java.loadClass('cn.xinhuo.compat.ProtectionReservations');
  var Quench = Java.loadClass('cn.xinhuo.compat.QuenchAccess');
  var Player = Java.loadClass('net.minecraft.server.level.ServerPlayer');
  var Fake = Java.loadClass('net.neoforged.neoforge.common.util.FakePlayer');
  var SpellRegistry = Java.loadClass('io.redspace.ironsspellbooks.api.registry.SpellRegistry');
  var Attributes = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ATTRIBUTE;
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var cache = new (Java.loadClass('java.util.WeakHashMap'))();
  function real(p) { return p instanceof Player && !(p instanceof Fake); }
  Rules.install(new (Java.loadClass('java.util.function.ToIntFunction'))({applyAsInt: function(p) {
    return real(p) ? Number(LDLevel.stage(p)) : 0;
  }}));
  function growthLevel(p) {
    return Number(LDLevel.attributeLevel(p));
  }
  function hearthLevel(p, stored) { return Number(Rules.hearthLevel(p, stored)); }
  function quenchLimit(p) { return Number(Rules.quenchLimit(p)); }
  function refresh(p) {
    if (!real(p)) return;
    LDLevel.apply(p);
    LDSkills.apply(p);
    LDHearth.apply(p);
    Quench.reconcileArmor(p);
  }
  // Existing tick check is only a stage-change trigger, not a final-attribute clamp.
  function reconcile(p) {
    if (!real(p)) return;
    var stage = Number(LDLevel.stage(p));
    if (!cache.containsKey(p) || Number(cache.get(p)) !== stage) {
      refresh(p);
      cache.put(p, stage);
    }
  }
  // Plain data interface for the later mutually-exclusive handbook/UI integration.
  function summary(p, spellId) {
    var stage = Number(LDLevel.stage(p)), limits = Rules.limits(p);
    var out = {version: 7, stage: stage, stageName: String(LDLevel.cfg.stage_names[stage]),
      growthLevel: growthLevel(p), storedLevel: Number(LDLevel.level(p)), skillLimit: Number(LDSkills.rewardLimit(p)),
      quenchLimit: quenchLimit(p), hearthLimited: limits !== null, scope: 'self_growth_iron_quench_apothic_attributes_reduction_relics_rage_direct_shared_protection_new_grants_ars_player_direct_heal', nativeUnverified: true};
    if (limits !== null) out.ironLimits = {powerMax: Number(limits.powerMax()), cooldownMax: Number(limits.cooldownMax()),
      cooldownUpgradeMax: Number(limits.upgradeMax()), hearthLevelMax: Number(limits.hearthMax())};
    var arsMultiplier = Number(Rules.arsMultiplier(stage));
    out.ars = {limited: limits !== null, positiveMultiplierMax: limits === null ? null : arsMultiplier,
      harmBase: Number(Harm.INSTANCE.DAMAGE.get()), healBase: Number(Heal.INSTANCE.GENERIC_DOUBLE.get()),
      healRequiredStage: Number(Rules.ARS_HEAL_STAGE), healAvailable: stage >= Number(Rules.ARS_HEAL_STAGE),
      scope: 'exact_Harm_Heal_PlayerCaster_online_self_PLAYER_no_tile',
      budgetPoint: 'native_Pre_event_input_and_heal_argument', negativeTermsPreserved: true,
      negativeTermGranularity: 'native_net_amp_stats_attribute_random', inputGestureVerified: false,
      poisonCovered: false, automationCovered: false, unknownAttributionCovered: false,
      laterDamageHealingListenersCovered: false, nativeUnverified: true};
    out.apothic = {sharedCapacity: Number(Rules.APOTHIC_CAPACITY), attributes: [],
      nativeUnverified: true, hiddenAbilitiesCovered: false};
    Apothic.views(p).entrySet().forEach(function(entry) {
      var id = entry.getKey(), v = entry.getValue();
      out.apothic.attributes.push({attribute: String(id), translation: String(Attributes.get(RL.parse(String(id))).getDescriptionId()), raw: Number(v.nativeValue()), baseline: Number(v.baseline()),
        effective: Number(v.effective()), cap: Number(v.cap())});
    });
    out.apothic.damageReduction = {cap: Number(Reduction.cap(p)),
      survivalUnits: Number(Apothic.survivalUnits(p)), limited: limits !== null,
      scope: 'DamageReductionAffix_DamageReductionBonus', nativeUnverified: true};
    out.relics = {rageGlove: {cap: Number(Rage.cap(p)), limited: limits !== null,
      scope: 'RageGloveItem_Events_direct_attack_setAmount_0', incomingCostNative: true,
      chargeTimeNative: true, otherSkillsCovered: false, nativeUnverified: true}, otherRelicsCovered: false};
    var locket = Rules.HOLY_LOCKET, sharedView = Protection.view(p);
    out.sharedProtection = {limited: limits !== null, initialized: Boolean(sharedView.initialized()),
      existingEffectUnattributed: Boolean(sharedView.existingEffect()),
      waitSeconds: Math.ceil(Number(sharedView.waitTicks()) / 20),
      lastReservationSource: String(sharedView.lastReservationSource()),
      clock: 'server_overworld_gameTime', identity: 'server_lifecycle_player_UUID',
      canceledGrantKeepsWait: true, allProtectionSourcesCovered: false, nativeUnverified: true};
    out.relics.holyLocket = {requiredStage: Number(locket.requiredStage()),
      available: stage >= Number(locket.requiredStage()), limited: limits !== null,
      durationSecondsMax: limits === null ? null : Number(locket.secondsMax()),
      minimumGapSeconds: limits === null ? null : Number(locket.gapSeconds()),
      initialized: Boolean(sharedView.initialized()), existingEffectUnattributed: Boolean(sharedView.existingEffect()),
      waitSeconds: Math.ceil(Number(sharedView.waitTicks()) / 20), refreshAllowed: limits === null,
      scope: 'HolyLocketEvents_onLivingDeath_new_addEffect_only', sharedWithIron: limits !== null,
      existingEffectsPreserved: true, nativeUnverified: true};
    out.apothic.attributes.sort(function(a, b) { return a.attribute < b.attribute ? -1 : a.attribute > b.attribute ? 1 : 0; });
    var protection = Rules.PROTECTION;
    out.protection = {spell: String(protection.spell()), requiredStage: Number(protection.requiredStage()),
      available: stage >= Number(protection.requiredStage()), nativeLaterStage: limits === null,
      effectiveLevelMax: limits === null ? null : Number(protection.levelMax()),
      durationSecondsMax: limits === null ? null : Number(protection.secondsMax()),
      minimumGapSeconds: limits === null ? null : Number(protection.gapSeconds()),
      sharedWithLocket: limits !== null, exactNewGrantOnly: true, existingEffectsPreserved: true};
    if (spellId) {
      var spell = SpellRegistry.getSpell(String(spellId));
      if (!spell || String(spell.getSpellId()) !== String(spellId)) { out.error = 'unknownSpell'; return out; }
      var b = Iron.budget(p, spell);
      out.iron = {spell: String(spell.getSpellId()), rawPower: Number(b.rawPower()), effectivePower: Number(b.power()), cooldownFactor: Number(b.cooldownFactor())};
    }
    return out;
  }
  return {growthLevel: growthLevel, hearthLevel: hearthLevel, quenchLimit: quenchLimit, refresh: refresh, reconcile: reconcile,
    summary: summary, forget: function(p) { cache.remove(p); Apothic.forget(p); }, real: real, iron: Iron};
})();
var XHCombatPriority = Java.loadClass('net.neoforged.bus.api.EventPriority');
NativeEvents.onEvent(XHCombatPriority.HIGHEST, Java.loadClass('net.neoforged.neoforge.event.tick.PlayerTickEvent$Pre'), e => XHCombat.reconcile(e.getEntity()));
NativeEvents.onEvent(XHCombatPriority.HIGHEST, Java.loadClass('net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent'), e => XHCombat.reconcile(e.getEntity()));
NativeEvents.onEvent(XHCombatPriority.HIGHEST, Java.loadClass('io.redspace.ironsspellbooks.api.events.SpellPreCastEvent'), e => {
  var p = e.getEntity();
  if (XHCombat.real(p) && !XHCombat.iron.mayCast(p, String(e.getSpellId()))) e.setCanceled(true);
});
PlayerEvents.loggedOut(e => XHCombat.forget(e.player));
PlayerEvents.loggedIn(e => XHCombat.refresh(e.player));
PlayerEvents.respawned(e => { XHCombat.forget(e.player); XHCombat.refresh(e.player); });
