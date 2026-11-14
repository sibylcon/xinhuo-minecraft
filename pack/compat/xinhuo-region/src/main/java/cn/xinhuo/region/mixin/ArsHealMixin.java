package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.ArsCombatAccess;
import com.hollingsworth.arsnouveau.api.spell.SpellContext;
import com.hollingsworth.arsnouveau.api.spell.SpellResolver;
import com.hollingsworth.arsnouveau.api.spell.SpellStats;
import com.hollingsworth.arsnouveau.common.spell.effect.EffectHeal;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.llamalad7.mixinextras.sugar.Local;
import com.llamalad7.mixinextras.sugar.Share;
import com.llamalad7.mixinextras.sugar.ref.LocalDoubleRef;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.level.Level;
import net.minecraft.world.phys.EntityHitResult;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = EffectHeal.class, remap = false)
public abstract class ArsHealMixin {
    @Inject(method = "onResolveEntity", at = @At("HEAD"), cancellable = true, require = 1, remap = false)
    private void xinhuo$healGate(EntityHitResult hit, Level level, LivingEntity shooter, SpellStats stats,
                                 SpellContext context, SpellResolver resolver, CallbackInfo callback) {
        if (!ArsCombatAccess.mayResolveHeal(level, shooter, context)) callback.cancel();
    }

    @WrapOperation(method = "onResolveEntity", at = @At(value = "INVOKE",
        target = "Lcom/hollingsworth/arsnouveau/api/spell/SpellStats;getAmpMultiplier()D"),
        require = 1, expect = 1, allow = 1, remap = false)
    private double xinhuo$healAmplification(SpellStats stats, Operation<Double> original,
                                          @Share("xinhuo$healNegative") LocalDoubleRef negatives) {
        double value = original.call(stats);
        double base = EffectHeal.INSTANCE.GENERIC_DOUBLE.get();
        float input = (float) (base + EffectHeal.INSTANCE.AMP_VALUE.get() * value);
        negatives.set(ArsCombatAccess.negative((double) input - (float) base));
        return value;
    }

    @WrapOperation(method = "onResolveEntity", at = @At(value = "INVOKE",
        target = "Lcom/hollingsworth/arsnouveau/common/spell/effect/EffectHeal;randomRolls(Lcom/hollingsworth/arsnouveau/api/spell/SpellStats;Lnet/minecraft/server/level/ServerLevel;)I"),
        require = 1, expect = 1, allow = 1, remap = false)
    private int xinhuo$healRandom(EffectHeal effect, SpellStats stats, ServerLevel level, Operation<Integer> original,
                                @Share("xinhuo$healNegative") LocalDoubleRef negatives) {
        int value = original.call(effect, stats, level);
        negatives.set(negatives.get() + ArsCombatAccess.negative(value));
        return value;
    }

    // 5.13.3 offset 171, after Randomize and native target-player exhaustion.
    @WrapOperation(method = "onResolveEntity", at = @At(value = "INVOKE",
        target = "Lnet/minecraft/world/entity/LivingEntity;heal(F)V"),
        require = 1, expect = 1, allow = 1, remap = false)
    private void xinhuo$healAmount(LivingEntity target, float proposed, Operation<Void> original,
        @Local(argsOnly = true) Level level, @Local(argsOnly = true) LivingEntity shooter,
        @Local(argsOnly = true) SpellContext context, @Share("xinhuo$healNegative") LocalDoubleRef negatives) {
        original.call(target, ArsCombatAccess.healing(level, shooter, context, proposed, negatives.get()));
    }
}
