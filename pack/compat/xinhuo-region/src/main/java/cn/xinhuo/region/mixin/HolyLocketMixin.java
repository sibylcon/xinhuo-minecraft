package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.RelicsLocketAccess;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import it.hurts.sskirillss.relics.items.relics.necklace.HolyLocketItem;
import net.minecraft.world.effect.MobEffectInstance;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(value = HolyLocketItem.HolyLocketEvents.class, remap = false)
public abstract class HolyLocketMixin {
    // Relics 0.10.7.8: sole grant (offset 192), after per-stack native ability checks.
    @WrapOperation(method = "onLivingDeath(Lnet/neoforged/neoforge/event/entity/living/LivingDeathEvent;)V",
        at = @At(value = "INVOKE",
            target = "Lnet/minecraft/world/entity/player/Player;addEffect(Lnet/minecraft/world/effect/MobEffectInstance;)Z",
            ordinal = 0, remap = false), require = 1, expect = 1, allow = 1, remap = false)
    private static boolean xinhuo$grant(Player player, MobEffectInstance proposed, Operation<Boolean> original) {
        MobEffectInstance bounded = RelicsLocketAccess.grant(player, proposed);
        return bounded != null && original.call(player, bounded);
    }
}
