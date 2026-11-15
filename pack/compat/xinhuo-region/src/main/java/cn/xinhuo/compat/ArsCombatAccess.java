package cn.xinhuo.compat;

import com.hollingsworth.arsnouveau.api.spell.IDamageEffect;
import com.hollingsworth.arsnouveau.api.spell.SpellContext;
import com.hollingsworth.arsnouveau.api.spell.wrapped_caster.PlayerCaster;
import com.hollingsworth.arsnouveau.api.spell.wrapped_caster.TileCaster;
import com.hollingsworth.arsnouveau.common.spell.effect.EffectHarm;
import com.hollingsworth.arsnouveau.common.spell.effect.EffectHeal;
import com.hollingsworth.arsnouveau.common.spell.effect.EffectColdSnap;
import com.hollingsworth.arsnouveau.common.spell.effect.EffectFlare;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.level.Level;
import net.neoforged.neoforge.common.util.FakePlayer;

/** Exact Ars consumers only; never resolves a machine UUID to a player's stage. */
public final class ArsCombatAccess {
    private ArsCombatAccess() {}

    public static String attribution(Level level, LivingEntity shooter, SpellContext context) {
        if (context == null) return "unknown";
        var wrapped = context.getCaster();
        if (wrapped != null && context.getType() == SpellContext.CasterType.TURRET) return "turret";
        if (wrapped instanceof TileCaster || context.castingTile != null) return "tile";
        if (shooter instanceof FakePlayer
            || wrapped instanceof PlayerCaster pc && pc.player instanceof FakePlayer) return "fake";
        // Exact known wrapper, both native entity fields and the actual online object must agree.
        // This proves attribution, not that a human pressed a key for this invocation.
        if (!(level instanceof ServerLevel serverLevel) || !(shooter instanceof ServerPlayer player)
            || wrapped == null || wrapped.getClass() != PlayerCaster.class) return "unknown";
        var pc = (PlayerCaster) wrapped;
        if (context.getType() != SpellContext.CasterType.PLAYER || pc.getCasterType() != SpellContext.CasterType.PLAYER
            || pc.player != player || pc.livingEntity != player || context.getUnwrappedCaster() != player
            || context.level != level || player.level() != level
            || serverLevel.getServer().getPlayerList().getPlayer(player.getUUID()) != player)
            return "unknown";
        return "player";
    }

    public static boolean mayResolveHeal(Level level, LivingEntity shooter, SpellContext context) {
        return !attribution(level, shooter, context).equals("player")
            || CombatRules.stage((ServerPlayer) shooter) >= CombatRules.ARS_HEAL_STAGE;
    }

    public static double negative(double value) { return Math.min(0, value); }

    public static float damage(IDamageEffect effect, Level level, LivingEntity shooter, SpellContext context,
                               float input, float proposed, double negativeModifiers) {
        double base;
        // Exact singletons exclude other damage glyphs and unknown subclasses.
        if (effect == EffectHarm.INSTANCE) base = EffectHarm.INSTANCE.DAMAGE.get();
        else if (effect == EffectHeal.INSTANCE) base = EffectHeal.INSTANCE.GENERIC_DOUBLE.get();
        else if (effect == EffectColdSnap.INSTANCE) base = EffectColdSnap.INSTANCE.DAMAGE.get();
        else if (effect == EffectFlare.INSTANCE) base = EffectFlare.INSTANCE.DAMAGE.get();
        else return proposed;
        if (!attribution(level, shooter, context).equals("player")) return proposed;
        // input is the native float passed to attemptDamage, including Amplify/Dampen.
        return limit(CombatRules.arsMultiplier(CombatRules.stage((ServerPlayer) shooter)), base, proposed,
            negativeModifiers + negative((double) input - (float) base));
    }

    public static float healing(Level level, LivingEntity shooter, SpellContext context,
                                float proposed, double negatives) {
        if (!attribution(level, shooter, context).equals("player")) return proposed;
        return limit(CombatRules.arsMultiplier(CombatRules.stage((ServerPlayer) shooter)),
            EffectHeal.INSTANCE.GENERIC_DOUBLE.get(), proposed, negatives);
    }

    /** Positive terms share space; observed negative terms are still deducted afterwards. */
    private static float limit(double multiplier, double base, float proposed, double negatives) {
        if (!Double.isFinite(multiplier) || multiplier < 1 || !Double.isFinite(base) || base < 0
            || !Float.isFinite((float) base) || !Float.isFinite(proposed) || proposed <= 0
            || !Double.isFinite(negatives) || negatives > 0) return proposed;
        double ceiling = base * multiplier + negatives;
        if (!Double.isFinite(ceiling)) return proposed;
        return (float) Math.min(proposed, Math.max(0, ceiling));
    }
}
