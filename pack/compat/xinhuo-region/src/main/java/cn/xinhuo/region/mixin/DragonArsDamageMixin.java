package cn.xinhuo.region.mixin;
import cn.xinhuo.compat.DragonArsAccess;
import com.hollingsworth.arsnouveau.api.spell.IDamageEffect;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(value=IDamageEffect.class, remap=false)
public interface DragonArsDamageMixin {
    @WrapOperation(method="attemptDamage", at=@At(value="INVOKE", target="Lnet/minecraft/world/entity/Entity;hurt(Lnet/minecraft/world/damagesource/DamageSource;F)Z"), require=1, remap=false)
    default boolean xinhuo$hurt(Entity target, DamageSource source, float amount, Operation<Boolean> original) {
        var old = DragonArsAccess.enterHurt(this, target, source);
        try { return original.call(target, source, amount); } finally { DragonArsAccess.exitHurt(old); }
    }
}
