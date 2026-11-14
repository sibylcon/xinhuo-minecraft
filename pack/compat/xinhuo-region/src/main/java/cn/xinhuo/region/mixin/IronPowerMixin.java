package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.IronCombatAccess;
import io.redspace.ironsspellbooks.api.spells.AbstractSpell;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = AbstractSpell.class, remap = false)
public abstract class IronPowerMixin {
    @Shadow protected int baseSpellPower;
    @Shadow protected int spellPowerPerLevel;
    @Inject(method = "getSpellPower", at = @At("RETURN"), cancellable = true, remap = false)
    private void xinhuo$power(int level, Entity caster, CallbackInfoReturnable<Float> result) {
        if (caster instanceof ServerPlayer player) result.setReturnValue(IronCombatAccess.spellPower(player,
            (AbstractSpell) (Object) this, level, baseSpellPower, spellPowerPerLevel, result.getReturnValue()));
    }
    @Inject(method = "getEntityPowerMultiplier", at = @At("RETURN"), cancellable = true, remap = false)
    private void xinhuo$multiplier(LivingEntity caster, CallbackInfoReturnable<Float> result) {
        if (caster instanceof ServerPlayer player) result.setReturnValue((float) (result.getReturnValue()
            * IronCombatAccess.powerScale(player, (AbstractSpell) (Object) this)));
    }
}
