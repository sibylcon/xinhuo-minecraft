package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.DragonArrowAccess;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.projectile.Projectile;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = Projectile.class, remap = false)
public abstract class DragonArrowOwnerMixin {
    @Inject(method = "setOwner", at = @At("HEAD"), require = 1, remap = false)
    private void xinhuo$ownerChanged(Entity owner, CallbackInfo ci) { DragonArrowAccess.clear((Entity) (Object) this); }
}
