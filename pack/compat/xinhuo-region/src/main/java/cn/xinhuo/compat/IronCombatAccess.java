package cn.xinhuo.compat;

import io.redspace.ironsspellbooks.api.item.UpgradeData;
import io.redspace.ironsspellbooks.api.magic.MagicData;
import io.redspace.ironsspellbooks.api.registry.AttributeRegistry;
import io.redspace.ironsspellbooks.api.spells.AbstractSpell;
import io.redspace.ironsspellbooks.api.spells.CastSource;
import io.redspace.ironsspellbooks.api.util.Utils;
import io.redspace.ironsspellbooks.capabilities.magic.MagicManager;
import io.redspace.ironsspellbooks.config.ServerConfigs;
import io.redspace.ironsspellbooks.registries.ComponentRegistry;
import io.redspace.ironsspellbooks.registries.MobEffectRegistry;
import com.mojang.logging.LogUtils;
import java.util.Map;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.component.CustomData;
import net.minecraft.core.component.DataComponents;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.tags.TagKey;

/** No item/attribute writes: an effective view at Iron's actual power/cooldown consumers. */
public final class IronCombatAccess {
    public record Budget(double rawPower, double power, double cooldownFactor) {}
    private IronCombatAccess() {}

    private static double nativePower(ServerPlayer player, AbstractSpell spell) {
        return player.getAttributeValue(AttributeRegistry.SPELL_POWER) * spell.getSchoolType().getPowerFor(player);
    }
    public static int enhancementVersion() { return 1; }
    /** One main-hand specialization, no permanent attribute write, no Ars claim. */
    public static double enhancementBonus(ServerPlayer player) {
        if (!EquipmentAbilityAccess.realPlayer(player)) return 0;
        ItemStack stack = player.getMainHandItem();
        if (stack.isEmpty() || stack.getCount() != 1
            || !stack.is(TagKey.create(Registries.ITEM, ResourceLocation.parse("minecraft:enchantable/weapon")))) return 0;
        CustomData data = stack.get(DataComponents.CUSTOM_DATA);
        if (data == null) return 0;
        var tag = data.copyTag();
        String branchKey = "liandong:enhancement_branch_v1", levelKey = "liandong:enhancement_level_v1";
        if (!tag.contains(branchKey, 8) || !tag.getString(branchKey).equals("magic") || !tag.contains(levelKey, 3)) return 0;
        int stored = tag.getInt(levelKey);
        if (stored < 1 || stored > 10) return 0;
        // A later anvil merge must never let physical and magic quench effects stack.
        var registry = player.registryAccess().registryOrThrow(Registries.ENCHANTMENT);
        for (String id : new String[]{"liandong:quench_weapon", "liandong:quench_armor"}) {
            var holder = registry.getHolder(ResourceKey.create(Registries.ENCHANTMENT, ResourceLocation.parse(id)));
            if (holder.isEmpty() || stack.getEnchantments().getLevel(holder.get()) > 0) return 0;
        }
        return 0.03 * Math.min(stored, CombatRules.quenchLimit(player));
    }
    public static Budget budget(ServerPlayer player, AbstractSpell spell) {
        double power = (player.getAttributeValue(AttributeRegistry.SPELL_POWER) + enhancementBonus(player))
            * spell.getSchoolType().getPowerFor(player);
        double factor = 2 - Utils.softCapFormula(player.getAttributeValue(AttributeRegistry.COOLDOWN_REDUCTION));
        var r = CombatRules.limits(player);
        return budget(power, factor, r);
    }
    /** Pure consumer math, also usable for deterministic loadout comparisons. */
    public static Budget budget(double power, double factor, CombatRules.Stage r) {
        if (r == null) return new Budget(power, power, factor);
        if (!Double.isFinite(power) || !Double.isFinite(factor)) return new Budget(power, 1, 1);
        double p = Math.min(Math.max(0, power - 1), r.powerMax() - 1);
        double c = Math.min(Math.max(0, 1 - factor), r.cooldownMax());
        double used = p / (r.powerMax() - 1) + c / r.cooldownMax();
        double share = Math.max(1, used);
        // Preserve negative terms in the supplied input; this clamp never raises that input.
        // The caller includes the new lawful additive specialization before this budget;
        // it may offset part of a debuff, just like an additive spell-power equipment source.
        return new Budget(power, power < 1 ? power : 1 + p / share, factor > 1 ? factor : 1 - c / share);
    }

    public static boolean protection(AbstractSpell spell) { return spell.getSpellId().equals(CombatRules.PROTECTION.spell()); }
    public static boolean mayCast(ServerPlayer player, String spellId) {
        if (!mayUseAuditedSpell(player, spellId)) return false;
        if (!spellId.equals(CombatRules.PROTECTION.spell()) || CombatRules.limits(player) == null) return true;
        if (!ProtectionReservations.real(player)) return true;
        if (!ProtectionReservations.mayGrant(player, ProtectionReservations.Source.IRON_SHROUD)) return false;
        if (MagicData.getPlayerMagicData(player).getPlayerCooldowns().isOnCooldown(
            io.redspace.ironsspellbooks.api.registry.SpellRegistry.getSpell(spellId))) {
            ProtectionReservations.hint(player, "深渊帷幕仍在原生冷却中；共享等待结束不代替法术冷却。");
            return false;
        }
        return true;
    }
    public static boolean mayUseAuditedSpell(LivingEntity caster, String spellId) {
        if (!(caster instanceof ServerPlayer player) || !EquipmentAbilityAccess.realPlayer(player)) return true;
        if (CombatRules.spellLevelCap(spellId, CombatRules.stage(player)) != 0) return true;
        player.displayClientMessage(Component.literal("火球需文明第四阶启灵；卷轴和书内法术保留，可先准备墨水与法袍。"), true);
        return false;
    }
    public static double powerScale(ServerPlayer player, AbstractSpell spell) {
        // The existing protection spell keeps its independent limits and native call flow.
        if (!EquipmentAbilityAccess.realPlayer(player) && !protection(spell)) return 1;
        if (CombatRules.limits(player) == null) return 1;
        Budget b = budget(player, spell);
        double original = nativePower(player, spell);
        if (!Double.isFinite(b.rawPower()) || !Double.isFinite(original)) return 0;
        // The native spell result was computed without our source; divide by that input,
        // not the enhanced rawPower, or the new specialization would never raise output.
        return original > 0 ? b.power() / original : 1;
    }
    public static float spellPower(ServerPlayer player, AbstractSpell spell, int level, int base, int perLevel, float nativeValue) {
        if (!EquipmentAbilityAccess.realPlayer(player) && !protection(spell)) return nativeValue;
        if (CombatRules.limits(player) == null) return nativeValue;
        if (nativeValue < 0) return nativeValue;
        double value = nativeValue * powerScale(player, spell);
        // Actual Fireball damage AND explosion radius consume this value. Rank bonuses/events
        // cannot escape the cap; original item level, mana, cooldown and scroll cost are untouched.
        if (EquipmentAbilityAccess.realPlayer(player)) {
            int cap = CombatRules.spellLevelCap(spell.getSpellId(), CombatRules.stage(player));
            if (cap == 0) return 0;
            if (cap > 0) value *= levelScale(level, cap, base, perLevel);
        }
        if (protection(spell)) {
            var p = CombatRules.PROTECTION;
            if (CombatRules.stage(player) < p.requiredStage()) return 0;
            int effective = Math.min(level, p.levelMax());
            double rawBase = base + perLevel * (level - 1), effectiveBase = base + perLevel * (effective - 1);
            value = rawBase > 0 ? value * effectiveBase / rawBase : 0;
            value = Math.min(value, p.secondsMax());
        }
        return Double.isFinite(value) ? (float) value : 0;
    }
    /** Audited positive level-base formula only; no storage or resource changes. */
    public static double levelScale(int level, int cap, int base, int perLevel) {
        if (level < 1 || cap < 1) return 0;
        double raw = base + (double) perLevel * (level - 1);
        double effective = base + (double) perLevel * (Math.min(level, cap) - 1);
        return raw > 0 ? Math.max(0, Math.min(1, effective / raw)) : 0;
    }
    public static boolean controlledCooldown(Player player, CastSource source) {
        return player instanceof ServerPlayer p && CombatRules.limits(p) != null && source != CastSource.SCROLL;
    }
    public static int cooldown(AbstractSpell spell, Player player, CastSource source, int nativeTicks) {
        if (!(player instanceof ServerPlayer serverPlayer) || CombatRules.limits(serverPlayer) == null) return nativeTicks;
        double sourceFactor = source == CastSource.SWORD ? ((Number) ServerConfigs.SWORDS_CD_MULTIPLIER.get()).doubleValue() : 1;
        double ticks = spell.getSpellCooldown() * budget(serverPlayer, spell).cooldownFactor() * sourceFactor;
        if (protection(spell)) {
            int duration = (int) spell.getSpellPower(CombatRules.PROTECTION.levelMax(), player) * 20;
            // Uses the same server/UUID/overworld clock as both exact grant reservations.
            long wait = ProtectionReservations.view(serverPlayer).waitTicks();
            ticks = Math.max(ticks, Math.max(duration + CombatRules.PROTECTION.gapSeconds() * 20L, wait));
            // Native post-cast listeners must not replace an already stronger stored cooldown.
            var stored = MagicData.getPlayerMagicData(serverPlayer).getPlayerCooldowns()
                .getSpellCooldowns().get(spell.getSpellId());
            if (stored != null) ticks = Math.max(ticks, stored.getCooldownRemaining());
        }
        int floor = (int) Math.min(Integer.MAX_VALUE, Math.max(0, Math.ceil(ticks)));
        return Math.max(nativeTicks, floor);
    }

    /** Early denial for onCast paths, including scroll/sword/direct calls; not a reservation. */
    public static boolean beginProtection(LivingEntity entity, AbstractSpell spell) {
        return !(entity instanceof ServerPlayer player) || mayCast(player, spell.getSpellId());
    }

    /** Exact onCast/addEffect only. A reservation never authorizes an unknown existing effect. */
    public static MobEffectInstance grantProtection(LivingEntity target, AbstractSpell spell, CastSource source, MobEffectInstance proposed) {
        if (!(target instanceof ServerPlayer player) || !ProtectionReservations.real(player)
            || !proposed.getEffect().equals(MobEffectRegistry.ABYSSAL_SHROUD)) return proposed;
        if (!CombatRules.isLimitedStage(CombatRules.stage(player))) return proposed;
        if (!mayCast(player, spell.getSpellId())) return null;
        int duration = ProtectionReservations.reserve(player, ProtectionReservations.Source.IRON_SHROUD, proposed.getDuration());
        if (duration == 0) return null;
        // Reserve first: nested callbacks cannot spend the same window via either source.
        // Keep waiting on any subsequent denial/cooldown failure/canceled add; never retry for free.
        try {
            var cooldowns = MagicData.getPlayerMagicData(player).getPlayerCooldowns();
            int ticks = cooldown(spell, player, source, MagicManager.getEffectiveSpellCooldown(spell, player, source));
            if (ticks <= 0 || cooldowns.isOnCooldown(spell)) return failedProtection(player);
            cooldowns.addCooldown(spell, ticks);
            cooldowns.syncToPlayer(player);
            var stored = cooldowns.getSpellCooldowns().get(spell.getSpellId());
            if (stored == null || stored.getCooldownRemaining() < ticks
                || CombatRules.stage(player) < CombatRules.PROTECTION.requiredStage()
                || ProtectionReservations.hasExistingEffect(player)) return failedProtection(player);
        } catch (RuntimeException failure) {
            LogUtils.getLogger().error("[薪火] 帷幕原生冷却登记失败，拒绝新增保护并保留共享等待", failure);
            return failedProtection(player);
        }
        ProtectionReservations.hint(player, "帷幕已预留本次短保护：至多" + (duration / 20.0)
            + "秒；仍需原生冷却，授予被取消也保留共享等待。");
        return new MobEffectInstance(proposed.getEffect(), duration, proposed.getAmplifier(),
            proposed.isAmbient(), proposed.isVisible(), proposed.showIcon());
    }

    private static MobEffectInstance failedProtection(ServerPlayer player) {
        ProtectionReservations.hint(player, "帷幕本次未授予：原生冷却或授予条件未确认，共享等待保留；资源按原生流程处理。");
        return null;
    }

    /** Only a real added cooldown upgrade is gated; scroll, repair and removal stay native. */
    public static boolean mayTakeUpgrade(Player player, ItemStack input, ItemStack catalyst, ItemStack result) {
        var key = catalyst.get(ComponentRegistry.UPGRADE_ORB_TYPE);
        if (key == null || !key.location().toString().equals("irons_spellbooks:cooldown")) return true;
        int before = cooldownUpgrades(input), after = cooldownUpgrades(result);
        if (after <= before) return true;
        if (!(player instanceof ServerPlayer serverPlayer)) return true; // client prediction; server is authoritative
        var r = CombatRules.limits(serverPlayer);
        boolean allowed = r == null || after <= r.upgradeMax();
        if (!allowed) serverPlayer.displayClientMessage(Component.literal("本阶冷却升级已到上限；输入保留，已有升级按本阶能力生效。"), true);
        return allowed;
    }
    private static int cooldownUpgrades(ItemStack stack) {
        if (stack.isEmpty()) return 0;
        return UpgradeData.getUpgradeData(stack).upgrades().entrySet().stream()
            .filter(e -> e.getKey().unwrapKey().map(k -> k.location().toString().equals("irons_spellbooks:cooldown")).orElse(false))
            .mapToInt(Map.Entry::getValue).sum();
    }
}
