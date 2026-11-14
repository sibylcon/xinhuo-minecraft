package cn.xinhuo.compat;

import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.LivingEntity;

/** Per native onDamage call, never a player/item mutation or final-damage clamp. */
public final class ApothicReductionAccess {
    private static final ThreadLocal<Frame> CURRENT = new ThreadLocal<>();
    public static final class Frame {
        private final Frame previous;
        private final LivingEntity entity;
        private final DamageSource source;
        private final double cap;
        private double retained = 1;
        private Frame(Frame previous, LivingEntity entity, DamageSource source, double cap) {
            this.previous = previous;
            this.entity = entity;
            this.source = source;
            this.cap = cap;
        }
    }
    private ApothicReductionAccess() {}

    public static double cap(ServerPlayer player) {
        int stage = CombatRules.stage(player);
        return CombatRules.isLimitedStage(stage)
            ? CombatRules.reductionBaseCap(stage) / (1 + ApothicCombatAccess.survivalUnits(player)) : -1;
    }
    public static Frame enter(LivingEntity entity, DamageSource source) {
        // Even an unlimited nested event masks the outer event's remaining budget.
        Frame frame = new Frame(CURRENT.get(), entity, source, entity instanceof ServerPlayer p ? cap(p) : -1);
        CURRENT.set(frame);
        return frame;
    }
    public static void exit(Frame frame) {
        if (frame.previous == null) CURRENT.remove();
        else CURRENT.set(frame.previous);
    }
    public static float consume(LivingEntity entity, DamageSource source, float input, float nativeResult) {
        Frame frame = CURRENT.get();
        if (frame == null || frame.entity != entity || frame.source != source || frame.cap < 0
            || !Float.isFinite(input) || !Float.isFinite(nativeResult) || input <= 0 || nativeResult >= input)
            return nativeResult;
        // Only the two exact native reduction classes call here AFTER their own predicates.
        // All matched types/sockets/slots share the product; native negative effects spend nothing.
        double nativeFactor = Math.max(0, (double) nativeResult / input);
        double factor = Math.min(1, Math.max(nativeFactor, (1 - frame.cap) / frame.retained));
        frame.retained *= factor;
        return Math.max(nativeResult, (float) (input * factor));
    }
}
