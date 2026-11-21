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
  var IronAttributes = Java.loadClass('io.redspace.ironsspellbooks.api.registry.AttributeRegistry');
  var IronUtils = Java.loadClass('io.redspace.ironsspellbooks.api.util.Utils');
  var Meka = Java.loadClass('cn.xinhuo.compat.MekaDefenseAccess');
  var ES = Java.loadClass('net.minecraft.world.entity.EquipmentSlot');
  var Components = Java.loadClass('net.minecraft.core.component.DataComponents');
  var Identity = Java.loadClass('java.util.IdentityHashMap');
  var Attributes = Java.loadClass('net.minecraft.core.registries.BuiltInRegistries').ATTRIBUTE;
  var RL = Java.loadClass('net.minecraft.resources.ResourceLocation');
  var cache = new (Java.loadClass('java.util.WeakHashMap'))();
  var GatewayPearl = Java.loadClass('dev.shadowsoffire.gateways.item.GatePearlItem');
  // BI1：值内仅普通数据；不会经值反向强引用 weak key、物品或属性实例。
  var builds = new (Java.loadClass('java.util.WeakHashMap'))();
  var BUILD_TTL = 300000;
  function real(p) { return p instanceof Player && !(p instanceof Fake); }
  function pearlStage(stack) {
    if (stack.isEmpty() || !(stack.getItem() instanceof GatewayPearl)) return 0;
    var gateway = stack.get(Java.loadClass('dev.shadowsoffire.gateways.GatewayObjects').GATEWAY_COMPONENT);
    if (!gateway || !gateway.isBound()) return 0;
    var id = String(gateway.getId());
    if (id === 'liandong:epoch_rush_normal') return 9;
    if (id === 'liandong:epoch_rush_hero') return 9;
    if (id === 'liandong:epoch_rush_mythic') return 9;
    return 0;
  }
  function online(p) {
    if (!real(p) || !p.isAlive()) return false;
    var same = new Identity(); same.put(p, true);
    return same.containsKey(p.server.getPlayerList().getPlayer(p.getGameProfile().getId()));
  }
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
    var saved = builds.get(p), now = Date.now();
    if (saved && (saved.stage !== stage || now >= saved.expiresAt || now < saved.sampledAt)) builds.remove(p);
    if (!cache.containsKey(p) || Number(cache.get(p)) !== stage) {
      refresh(p);
      cache.put(p, stage);
    }
  }
  // Plain data interface for the later mutually-exclusive handbook/UI integration.
  function summary(p, spellId) {
    var stage = Number(LDLevel.stage(p)), limits = Rules.limits(p);
    var out = {version: 10, stage: stage, stageName: String(LDLevel.cfg.stage_names[stage]),
      growthLevel: growthLevel(p), storedLevel: Number(LDLevel.level(p)), skillLimit: Number(LDSkills.rewardLimit(p)),
      quenchLimit: quenchLimit(p), hearthLimited: limits !== null, scope: 'self_growth_iron_quench_apothic_attributes_reduction_relics_rage_direct_shared_protection_new_grants_ars_player_direct_heal', nativeUnverified: true};
    if (limits !== null) out.ironLimits = {powerMax: Number(limits.powerMax()), cooldownMax: Number(limits.cooldownMax()),
      cooldownUpgradeMax: Number(limits.upgradeMax()), hearthLevelMax: Number(limits.hearthMax())};
    out.fireball = {effectiveLevelMax: Number(Rules.spellLevelCap('irons_spellbooks:fireball', stage)),
      requiredStage: 3, damageAndRadiusCovered: true, originalLevelAndCostsPreserved: true,
      nativeUnverified: true, allIronSpellsCovered: false};
    out.equipmentAbilities = {pyromancerRequiredStage: 3, netheriteMageRequiredStage: 6,
      intrinsicPositiveArmorAndPowerOnly: true, manaAndOtherSourcesNative: true,
      itemsPreserved: true, nativeUnverified: true};
    var arsMultiplier = Number(Rules.arsMultiplier(stage));
    out.ars = {limited: limits !== null, positiveMultiplierMax: limits === null ? null : arsMultiplier,
      harmBase: Number(Harm.INSTANCE.DAMAGE.get()), healBase: Number(Heal.INSTANCE.GENERIC_DOUBLE.get()),
      healRequiredStage: Number(Rules.ARS_HEAL_STAGE), healAvailable: stage >= Number(Rules.ARS_HEAL_STAGE),
      scope: 'exact_Harm_Heal_ColdSnap_Flare_PlayerCaster_online_self_PLAYER_no_tile',
      budgetPoint: 'native_Pre_event_input_and_heal_argument', negativeTermsPreserved: true,
      negativeTermGranularity: 'native_net_amp_stats_attribute_random', inputGestureVerified: false,
      poisonCovered: false, automationCovered: false, unknownAttributionCovered: false,
      laterDamageHealingListenersCovered: false, nativeUnverified: true};
    out.apothic = {sharedCapacity: Number(Rules.apothicCapacity(stage)), attributes: [],
      nativeUnverified: true, hiddenAbilitiesCovered: false};
    var views = Apothic.views(p), used = 0;
    Rules.APOTHIC_ATTRIBUTES.entrySet().forEach(function(entry) {
      var id = entry.getKey(), v = views.get(id), rule = entry.getValue(), holder = Attributes.getHolder(id);
      var a = {attribute: String(id), translation: String(Attributes.get(id).getDescriptionId()), unit: String(rule.unit()),
        present: v !== null, raw: null, baseline: null, effective: null, cap: null, actual: null, beforeShare: null, afterShare: null};
      if (v !== null) {
        a.raw = Number(v.nativeValue()); a.baseline = Number(v.baseline());
        a.effective = Number(v.effective()); a.cap = Number(v.cap());
        a.beforeShare = a.cap > 0 ? Math.min(Math.max(a.raw - a.baseline, 0), a.cap) / a.cap : 0;
        used += a.beforeShare;
        if (holder.isPresent() && p.getAttribute(holder.get()) !== null) a.actual = Number(p.getAttributeValue(holder.get()));
      }
      out.apothic.attributes.push(a);
    });
    out.apothic.usedBefore = used;
    out.apothic.share = Math.max(1, used / out.apothic.sharedCapacity);
    out.apothic.usedAfter = used / out.apothic.share;
    out.apothic.attributes.forEach(function(a) { if (a.present) a.afterShare = a.beforeShare / out.apothic.share; });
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
      out.iron.enhancementBonus = typeof Iron.enhancementVersion === 'function' && Number(Iron.enhancementVersion()) === 1
        ? Number(Iron.enhancementBonus(p)) : null; // 已计入 rawPower 与共享预算，不是额外乘区。
      // 与 budget(player, spell) 的纯表达式一致；不读施法选择、不触发增级事件。
      out.iron.rawCooldownFactor = 2 - Number(IronUtils.softCapFormula(p.getAttributeValue(IronAttributes.COOLDOWN_REDUCTION)));
      out.iron.bookCooldownFloorSeconds = Math.ceil(Number(spell.getSpellCooldown()) * out.iron.cooldownFactor) / 20;
      if (limits !== null) {
        out.iron.powerSpaceBefore = Math.min(Math.max(0, out.iron.rawPower - 1), out.ironLimits.powerMax - 1) / (out.ironLimits.powerMax - 1);
        out.iron.cooldownSpaceBefore = Math.min(Math.max(0, 1 - out.iron.rawCooldownFactor), out.ironLimits.cooldownMax) / out.ironLimits.cooldownMax;
        out.iron.share = Math.max(1, out.iron.powerSpaceBefore + out.iron.cooldownSpaceBefore);
        out.iron.powerSpaceAfter = out.iron.powerSpaceBefore / out.iron.share;
        out.iron.cooldownSpaceAfter = out.iron.cooldownSpaceBefore / out.iron.share;
      }
    }
    return out;
  }
  function finite(n) { n = Number(n); if (!isFinite(n)) throw new Error('读数不完整，请稍后重新采样'); return n; }
  function attribute(p, id) {
    var h = Attributes.getHolder(RL.parse(id));
    return h.isPresent() && p.getAttribute(h.get()) !== null ? finite(p.getAttributeValue(h.get())) : null;
  }
  // 只允许有界、无Java引用的数据树；异常/NaN/undefined不会伪变成0或覆盖A。
  function plain(value) {
    if (value === null || typeof value === 'string' || typeof value === 'boolean') return value;
    if (typeof value === 'number') return finite(value);
    if (Array.isArray(value)) return value.map(plain);
    if (typeof value !== 'object' || Object.prototype.toString.call(value) !== '[object Object]') throw new Error('读数不完整，请稍后重新采样');
    var out = {}; Object.keys(value).forEach(function(k) { out[k] = plain(value[k]); }); return out;
  }
  function sample(p) {
    if (!online(p)) throw new Error('仅本人在线存活对象可读取');
    var s = summary(p, 'irons_spellbooks:fireball');
    if (s.error || !s.iron || !s.ironLimits || s.apothic.attributes.length !== Number(Rules.APOTHIC_ATTRIBUTES.size())) throw new Error('本阶视图未完整读取');
    s.sampledAt = Date.now(); s.expiresAt = s.sampledAt + BUILD_TTL;
    s.ruleKey = 'BI1/1/summary/' + s.version;
    s.equipment = [];
    [['MAINHAND','主手'],['OFFHAND','副手'],['HEAD','头盔'],['CHEST','胸甲'],['LEGS','护腿'],['FEET','靴子']].forEach(function(row) {
      var stack = p.getItemBySlot(ES[row[0]]), n = Number(LDQuench.level(p.server, stack)), id = String(stack.id);
      var kind = n < 0 ? null : LDQuench.branch(p.server, stack, null);
      var activeSlot = kind === 'defense' ? ['HEAD','CHEST','LEGS','FEET'].indexOf(row[0]) >= 0 : (kind === 'attack' || kind === 'magic') && row[0] === 'MAINHAND';
      var custom = stack.get(Components.CUSTOM_NAME);
      s.equipment.push({slot: row[0], label: row[1], id: id, description: String(stack.getDescriptionId()),
        customName: custom === null ? '' : String(custom.getString()).substring(0, 80),
        quenchStored: n < 0 ? null : finite(n), quenchEffective: n < 0 ? null : (activeSlot ? Math.min(finite(n), s.quenchLimit) : 0),
        quenchBranch: kind, quenchActiveSlot: activeSlot,
        meka: ['mekanism:mekasuit_helmet','mekanism:mekasuit_bodyarmor','mekanism:mekasuit_pants','mekanism:mekasuit_boots'].indexOf(id) >= 0});
    });
    s.skills = LDSkills.CATS.map(function(key) {
      var stored = finite(LDSkills.level(p, key)), effective = finite(LDSkills.effectiveLevel(p, key));
      return {key: String(key), name: String(LDSkills.cfg.cats[key].name), stored: stored, effective: effective,
        bonuses: LDSkills.bonus(key, stored, p).map(function(b) { return {label:String(b.label),value:finite(b.value),pct:Boolean(b.pct)}; })};
    });
    s.hearth = LDHearth.BRANCHES.map(function(key) {
      var b = LDHearth.cfg.branches[key], n = finite(LDHearth.level(p, key)), effective = hearthLevel(p, n);
      return {key: String(key), name: String(b.name), label: String(b.label), stored: n, effective: effective,
        value: finite(LDHearth.effect(key, effective)), nodes: b.nodes.map(function(node) {
          return {label:String(node.label), active:effective >= Number(node.level)};
        })};
    });
    s.hearthInvestLevel = finite(LDHearth.cfg.min_level);
    s.ars.currentSpellDamage = attribute(p, 'ars_nouveau:ars_nouveau.perk.spell_damage');
    s.armor = attribute(p, 'minecraft:generic.armor'); s.toughness = attribute(p, 'minecraft:generic.armor_toughness');
    var m = Meka.view(p);
    s.meka = {limited: Boolean(m.limited()), absorptionMax: m.limited() ? finite(m.absorptionMax()) : null,
      costFloor: m.limited() ? finite(m.ordinaryEnergyCostFloor()) : null, energy: null};
    s.context = {dimension: String(p.level.dimension), mode: String(p.gameMode.getGameModeForPlayer()), effects: [], effectsOverflow: 0};
    p.getActiveEffects().forEach(function(e) {
      if (s.context.effects.length >= 64) { s.context.effectsOverflow++; return; }
      s.context.effects.push(String(e.getDescriptionId()).substring(0, 160) + ' 等级' + (finite(e.getAmplifier()) + 1));
    });
    s.context.effects.sort();
    return plain(s);
  }
  function recorded(p) {
    var a = builds.get(p);
    if (a && (Date.now() >= a.expiresAt || Date.now() < a.sampledAt || a.stage !== Number(LDLevel.stage(p)) || a.ruleKey !== 'BI1/1/summary/10')) {
      builds.remove(p); return null;
    }
    return a ? plain(a) : null;
  }
  function remember(p, data) {
    // 只接收本次完整采样，不接受旧页缓存；先验证再替换。
    var copy = plain(data);
    if (!online(p) || copy.stage !== Number(LDLevel.stage(p)) || copy.ruleKey !== 'BI1/1/summary/10' ||
        Date.now() - copy.sampledAt > 1000 || Date.now() < copy.sampledAt) throw new Error('读数已变化，请重新记录');
    builds.put(p, copy);
  }
  return {growthLevel: growthLevel, hearthLevel: hearthLevel, quenchLimit: quenchLimit, refresh: refresh, reconcile: reconcile,
    pearlStage: pearlStage,
    summary: summary, sample: sample, recorded: recorded, remember: remember, clearBuild: function(p) { builds.remove(p); },
    forget: function(p) { builds.remove(p); cache.remove(p); Apothic.forget(p); }, real: real, iron: Iron};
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
function XHCheckEpochPearlUse(e) {
  var p = e.getEntity();
  var stack = typeof e.getItemStack === 'function' ? e.getItemStack() : null;
  if ((!stack || stack.isEmpty()) && p && typeof e.getHand === 'function') stack = p.getItemInHand(e.getHand());
  var required = stack ? XHCombat.pearlStage(stack) : 0;
  if (!required || (XHCombat.real(p) && Number(LDLevel.stage(p)) >= required)) return;
  e.setCanceled(true);
  if (typeof e.setCancellationResult === 'function') {
    e.setCancellationResult(Java.loadClass('net.minecraft.world.InteractionResult').FAIL);
  }
  if (XHCombat.real(p)) {
    p.displayClientMessage(Text.of('§c此物蕴含【十阶·薪传】之力，火候未至尚难驾驭 §7(薪火仪可查晋升条件)'), true);
  }
}
NativeEvents.onEvent(XHCombatPriority.HIGHEST, Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickItem'), XHCheckEpochPearlUse);
NativeEvents.onEvent(XHCombatPriority.HIGHEST, Java.loadClass('net.neoforged.neoforge.event.entity.player.PlayerInteractEvent$RightClickBlock'), XHCheckEpochPearlUse);
var XHEpochRush = (() => {
  var Registry = Java.loadClass('dev.shadowsoffire.gateways.gate.GatewayRegistry').INSTANCE;
  var rows = {
    'liandong:epoch_rush_normal': {
      name: '初纪 · 烬火余响',
      display: '【初纪·烬火余响】',
      color: '§6',
      open: '§e<玩家> §f拉开了 §6【初纪·烬火余响】§f 讨伐之门，旧日霸主再度苏醒！',
      win: '§e<玩家> §f平息了 §6【初纪·烬火余响】§f，赢得绝世重锻秘宝！'
    },
    'liandong:epoch_rush_hero': {
      name: '中纪 · 群星陨落',
      display: '【中纪·群星陨落】',
      color: '§d',
      open: '§e<玩家> §f撕裂苍穹，唤出 §d【中纪·群星陨落】§f 讨伐之门！',
      win: '§e<玩家> §f于 §d【中纪·群星陨落】§f 中力挽狂澜，威震云海！'
    },
    'liandong:epoch_rush_mythic': {
      name: '终纪 · 薪火永燃',
      display: '【终纪·薪火永燃】',
      color: '§6',
      open: '§e<玩家> §f高举炽金界珠，开启至高试炼 §6【终纪·薪火永燃】§f！',
      win: '§e<玩家> §f踏破 §6【终纪·薪火永燃】§f，成为薪火纪元不朽传说！'
    }
  };
  function gateId(gate) {
    if (!gate.isValid()) return '';
    return String(Registry['holder(dev.shadowsoffire.placebo.codec.CodecProvider)'](gate.getGateway()).getId());
  }
  function announce(p, row) {
    var player = String(p.getGameProfile().getName());
    var message = Text.of('§6[薪火] ' + row.replace(/<玩家>/g, player));
    p.server.players.forEach(target => target.displayClientMessage(message, false));
  }
  return {rows: rows, gateId: gateId, announce: announce};
})();
NativeEvents.onEvent(XHCombatPriority.HIGHEST, Java.loadClass('dev.shadowsoffire.gateways.event.GateEvent$Opened'), e => {
  var gate = e.getEntity(), row = XHEpochRush.rows[XHEpochRush.gateId(gate)];
  if (!row) return;
  gate.setCustomName(Text.of(row.name));
  var player = gate.summonerOrClosest();
  if (player) XHEpochRush.announce(player, row.open);
});
NativeEvents.onEvent(XHCombatPriority.HIGHEST, Java.loadClass('dev.shadowsoffire.gateways.event.GateEvent$Completed'), e => {
  var gate = e.getEntity(), row = XHEpochRush.rows[XHEpochRush.gateId(gate)];
  if (!row) return;
  var player = gate.summonerOrClosest();
  if (player) XHEpochRush.announce(player, row.win);
});
