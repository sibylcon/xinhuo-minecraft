package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.DragonTrialAccess;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import com.llamalad7.mixinextras.sugar.Local;
import net.minecraft.world.entity.boss.EnderDragonPart;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.boss.enderdragon.EnderDragon;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = EnderDragon.class, remap = false)
public abstract class DragonTrialMixin {
    @WrapOperation(method = "hurt(Lnet/minecraft/world/entity/boss/EnderDragonPart;Lnet/minecraft/world/damagesource/DamageSource;F)Z",
        at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/boss/enderdragon/EnderDragon;reallyHurt(Lnet/minecraft/world/damagesource/DamageSource;F)Z"), require = 1, remap = false)
    private boolean xinhuo$actualDamage(EnderDragon dragon, DamageSource source, float amount, Operation<Boolean> original, @Local(argsOnly = true) EnderDragonPart part) {
        return DragonTrialAccess.hit(dragon, part, source, amount, original);
    }
    @Inject(method = "tickDeath", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/boss/enderdragon/EnderDragon;remove(Lnet/minecraft/world/entity/Entity$RemovalReason;)V"), require = 1, remap = false)
    private void xinhuo$finish(CallbackInfo ci) { DragonTrialAccess.finish((EnderDragon) (Object) this); }
}
