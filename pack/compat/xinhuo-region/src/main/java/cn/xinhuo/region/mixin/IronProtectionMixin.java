package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.IronCombatAccess;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import io.redspace.ironsspellbooks.api.magic.MagicData;
import io.redspace.ironsspellbooks.api.spells.AbstractSpell;
import io.redspace.ironsspellbooks.api.spells.CastSource;
import io.redspace.ironsspellbooks.spells.eldritch.AbyssalShroudSpell;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = AbyssalShroudSpell.class, remap = false)
public abstract class IronProtectionMixin {
    @Inject(method = "onCast(Lnet/minecraft/world/level/Level;ILnet/minecraft/world/entity/LivingEntity;Lio/redspace/ironsspellbooks/api/spells/CastSource;Lio/redspace/ironsspellbooks/api/magic/MagicData;)V",
        at = @At("HEAD"), cancellable = true, require = 1, expect = 1, allow = 1, remap = false)
    private void xinhuo$begin(Level level, int rank, LivingEntity caster, CastSource source, MagicData data, CallbackInfo info) {
        if (!IronCombatAccess.beginProtection(caster, (AbstractSpell) (Object) this)) info.cancel();
    }

    // Iron 3.16.3: sole onCast grant (offset 25). Do not intercept global doEffect consumption.
    @WrapOperation(method = "onCast(Lnet/minecraft/world/level/Level;ILnet/minecraft/world/entity/LivingEntity;Lio/redspace/ironsspellbooks/api/spells/CastSource;Lio/redspace/ironsspellbooks/api/magic/MagicData;)V",
        at = @At(value = "INVOKE",
            target = "Lnet/minecraft/world/entity/LivingEntity;addEffect(Lnet/minecraft/world/effect/MobEffectInstance;)Z",
            ordinal = 0, remap = false), require = 1, expect = 1, allow = 1, remap = false)
    private boolean xinhuo$grant(LivingEntity target, MobEffectInstance proposed, Operation<Boolean> original,
        Level level, int rank, LivingEntity caster, CastSource source, MagicData data) {
        MobEffectInstance bounded = IronCombatAccess.grantProtection(target, (AbstractSpell) (Object) this, source, proposed);
        return bounded != null && original.call(target, bounded);
    }
}
