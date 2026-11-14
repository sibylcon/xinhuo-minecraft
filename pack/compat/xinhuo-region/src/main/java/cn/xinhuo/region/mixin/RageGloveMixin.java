package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.RelicsRageAccess;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import it.hurts.sskirillss.relics.items.relics.hands.RageGloveItem;
import net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(value = RageGloveItem.Events.class, remap = false)
public abstract class RageGloveMixin {
    // Relics 0.10.7.8: ordinal 0 (offset 201) is outgoing; ordinal 1 (339) is incoming cost.
    @WrapOperation(method = "onLivingHurt(Lnet/neoforged/neoforge/event/entity/living/LivingIncomingDamageEvent;)V",
        at = @At(value = "INVOKE",
            target = "Lnet/neoforged/neoforge/event/entity/living/LivingIncomingDamageEvent;setAmount(F)V",
            ordinal = 0, remap = false), require = 1, expect = 1, allow = 1, remap = false)
    private static void xinhuo$rageOutput(LivingIncomingDamageEvent event, float proposed, Operation<Void> original) {
        original.call(event, RelicsRageAccess.output(event, proposed));
    }
}
