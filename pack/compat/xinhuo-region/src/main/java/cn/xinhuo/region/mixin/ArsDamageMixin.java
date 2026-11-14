package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.ArsCombatAccess;
import com.hollingsworth.arsnouveau.api.event.SpellDamageEvent;
import com.hollingsworth.arsnouveau.api.spell.IDamageEffect;
import com.hollingsworth.arsnouveau.api.spell.SpellContext;
import com.hollingsworth.arsnouveau.api.spell.SpellStats;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.llamalad7.mixinextras.sugar.Local;
import com.llamalad7.mixinextras.sugar.Share;
import com.llamalad7.mixinextras.sugar.ref.LocalDoubleRef;
import net.minecraft.core.Holder;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.ai.attributes.Attribute;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(value = IDamageEffect.class, remap = false)
public interface ArsDamageMixin {
    // Invocation-local refs: no entity cache or ThreadLocal can leak across nested casts.
    @WrapOperation(method = "attemptDamage", at = @At(value = "INVOKE",
        target = "Lcom/hollingsworth/arsnouveau/api/spell/SpellStats;getDamageModifier()D"),
        require = 1, expect = 1, allow = 1, remap = false)
    default double xinhuo$arsStats(SpellStats stats, Operation<Double> original,
                                 @Share("xinhuo$arsNegative") LocalDoubleRef negatives) {
        double value = original.call(stats);
        negatives.set(ArsCombatAccess.negative(value));
        return value;
    }

    @WrapOperation(method = "attemptDamage", at = @At(value = "INVOKE",
        target = "Lnet/minecraft/world/entity/LivingEntity;getAttributeValue(Lnet/minecraft/core/Holder;)D"),
        require = 1, expect = 1, allow = 1, remap = false)
    default double xinhuo$arsAttribute(LivingEntity caster, Holder<Attribute> attribute, Operation<Double> original,
                                     @Share("xinhuo$arsNegative") LocalDoubleRef negatives) {
        double value = original.call(caster, attribute);
        negatives.set(negatives.get() + ArsCombatAccess.negative(value));
        return value;
    }

    @WrapOperation(method = "attemptDamage", at = @At(value = "INVOKE",
        target = "Lcom/hollingsworth/arsnouveau/api/spell/IDamageEffect;randomRolls(Lcom/hollingsworth/arsnouveau/api/spell/SpellStats;Lnet/minecraft/server/level/ServerLevel;)I"),
        require = 1, expect = 1, allow = 1, remap = false)
    default int xinhuo$arsRandom(IDamageEffect effect, SpellStats stats, ServerLevel level, Operation<Integer> original,
                                @Share("xinhuo$arsNegative") LocalDoubleRef negatives) {
        int value = original.call(effect, stats, level);
        negatives.set(negatives.get() + ArsCombatAccess.negative(value));
        return value;
    }

    // 5.13.3 offset 110/123: after native additive attribute/stat/random calculation,
    // before Pre listeners, hurt and Post. Later listeners remain outside this budget.
    @WrapOperation(method = "attemptDamage", at = @At(value = "NEW",
        target = "com/hollingsworth/arsnouveau/api/event/SpellDamageEvent$Pre"),
        require = 1, expect = 1, allow = 1, remap = false)
    default SpellDamageEvent.Pre xinhuo$arsDamage(DamageSource source, LivingEntity caster, Entity target,
        float proposed, SpellContext context, Operation<SpellDamageEvent.Pre> original,
        @Local(argsOnly = true) Level level, @Local(argsOnly = true) float input,
        @Share("xinhuo$arsNegative") LocalDoubleRef negatives) {
        float amount = ArsCombatAccess.damage((IDamageEffect) this, level, caster, context, input, proposed, negatives.get());
        return original.call(source, caster, target, amount, context);
    }
}
