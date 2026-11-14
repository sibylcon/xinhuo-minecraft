package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.ApothicReductionAccess;
import com.llamalad7.mixinextras.injector.wrapmethod.WrapMethod;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import dev.shadowsoffire.apotheosis.AdventureEvents;
import dev.shadowsoffire.apotheosis.affix.AffixInstance;
import dev.shadowsoffire.apotheosis.affix.effect.DamageReductionAffix;
import dev.shadowsoffire.apotheosis.socket.gem.GemInstance;
import dev.shadowsoffire.apotheosis.socket.gem.bonus.DamageReductionBonus;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.LivingEntity;
import net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = AdventureEvents.class, remap = false)
public abstract class ApothicReductionMixin {
    @WrapMethod(method = "onDamage", require = 1, remap = false)
    private void xinhuo$damageScope(LivingIncomingDamageEvent event, Operation<Void> original) {
        var frame = ApothicReductionAccess.enter(event.getEntity(), event.getSource());
        try { original.call(event); }
        finally { ApothicReductionAccess.exit(frame); }
    }

    @Mixin(value = DamageReductionAffix.class, remap = false)
    public abstract static class Affix {
        @Inject(method = "onHurt", at = @At("RETURN"), cancellable = true, require = 1, remap = false)
        private void xinhuo$affixReduction(AffixInstance affix, DamageSource source, LivingEntity entity,
                                          float input, CallbackInfoReturnable<Float> result) {
            result.setReturnValue(ApothicReductionAccess.consume(entity, source, input, result.getReturnValue()));
        }
    }
    @Mixin(value = DamageReductionBonus.class, remap = false)
    public abstract static class Gem {
        @Inject(method = "onHurt", at = @At("RETURN"), cancellable = true, require = 1, remap = false)
        private void xinhuo$gemReduction(GemInstance gem, DamageSource source, LivingEntity entity,
                                        float input, CallbackInfoReturnable<Float> result) {
            result.setReturnValue(ApothicReductionAccess.consume(entity, source, input, result.getReturnValue()));
        }
    }
}
