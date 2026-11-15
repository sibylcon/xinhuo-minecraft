package cn.xinhuo.compat;

import mekanism.common.config.MekanismConfig;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.boss.enderdragon.EnderDragon;
import net.minecraft.world.entity.player.Player;

/** Recipient-owned, identified MekaSuit absorption only; no final-damage or item mutation. */
public final class MekaDefenseAccess {
    public record View(boolean limited, double absorptionMax, long ordinaryEnergyCostFloor) {}
    private MekaDefenseAccess() {}

    public static View view(ServerPlayer player) {
        if (!EquipmentAbilityAccess.realPlayer(player)) return new View(false, -1, 0);
        return new View(true, CombatRules.MEKA_DEFENSE.absorptionMax(),
            MekanismConfig.gear.mekaSuitEnergyUsageDamage.get());
    }

    /** Pure per-call remainder, applied BEFORE native energy calculation and draining. */
    public static float allowance(float nativeRatio, float alreadyAbsorbed, double cap) {
        if (!Float.isFinite(nativeRatio) || !Float.isFinite(alreadyAbsorbed) || !Double.isFinite(cap)
            || cap < 0 || nativeRatio <= 0 || alreadyAbsorbed < 0) return nativeRatio;
        return Math.min(nativeRatio, Math.max(0.0F, (float) cap - alreadyAbsorbed));
    }

    public static float allowance(Player player, DamageSource source, float nativeRatio, float alreadyAbsorbed) {
        if (player instanceof ServerPlayer serverPlayer && EquipmentAbilityAccess.realPlayer(serverPlayer))
            return allowance(nativeRatio, alreadyAbsorbed, view(serverPlayer).absorptionMax());
        // Preserve the previously controlled exact dragon source outside the new real-player scope.
        return source.getEntity() instanceof EnderDragon
            ? allowance(nativeRatio, alreadyAbsorbed, 0.60) : nativeRatio;
    }

    /** No attacker/network attribution: only the wearer and Mekanism's own damage cost. */
    public static long energyCostFloor(Player player) {
        return player instanceof ServerPlayer serverPlayer && EquipmentAbilityAccess.realPlayer(serverPlayer)
            ? MekanismConfig.gear.mekaSuitEnergyUsageDamage.get() : 0;
    }
}
