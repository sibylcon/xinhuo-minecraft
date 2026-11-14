package cn.xinhuo.compat;

import net.minecraft.server.level.ServerPlayer;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent;

/** Only the confirmed RageGlove outgoing setAmount consumer; no stack or event subscriptions. */
public final class RelicsRageAccess {
    private RelicsRageAccess() {}

    public static double cap(ServerPlayer player) {
        return CombatRules.rageGloveBonusCap(CombatRules.stage(player));
    }

    public static float output(LivingIncomingDamageEvent event, float proposed) {
        var source = event.getSource();
        if (!(source.getDirectEntity() instanceof ServerPlayer player) || player instanceof FakePlayer
            || source.getEntity() != player) return proposed;
        // At this invocation the native calculation is complete, but setAmount has not run yet.
        return limit(cap(player), event.getAmount(), proposed);
    }

    private static float limit(double cap, float input, float proposed) {
        if (!Double.isFinite(cap) || cap < 0 || !Float.isFinite(input) || input <= 0
            || !Float.isFinite(proposed) || proposed <= input) return proposed;
        // Cap only this branch's positive increment relative to its incoming event value.
        return (float) Math.min((double) proposed, (double) input * (1 + cap));
    }
}
