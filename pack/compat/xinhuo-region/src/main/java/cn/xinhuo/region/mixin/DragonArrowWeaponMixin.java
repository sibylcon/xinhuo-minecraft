package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.DragonArrowAccess;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import java.util.List;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.ProjectileWeaponItem;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(value = ProjectileWeaponItem.class, remap = false)
public abstract class DragonArrowWeaponMixin {
    @WrapOperation(method = "shoot", at = @At(value = "INVOKE", target = "Lnet/minecraft/server/level/ServerLevel;addFreshEntity(Lnet/minecraft/world/entity/Entity;)Z"), require = 1, remap = false)
    private boolean xinhuo$personalShot(ServerLevel target, Entity projectile, Operation<Boolean> original,
            ServerLevel level, LivingEntity shooter, InteractionHand hand, ItemStack weapon, List<ItemStack> ammo,
            float speed, float spread, boolean critical, LivingEntity aimedAt) {
        DragonArrowAccess.mark(level, shooter, hand, weapon, projectile, this);
        return original.call(target, projectile);
    }
}
