package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.FieldArcheryCourse;
import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import com.llamalad7.mixinextras.sugar.Local;
import java.util.List;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.projectile.Projectile;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.item.ProjectileWeaponItem;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.TargetBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.phys.BlockHitResult;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value=ProjectileWeaponItem.class,remap=false)
public abstract class FieldArcheryMixin {
    @ModifyExpressionValue(method="shoot",at=@At(value="INVOKE",target="Lnet/minecraft/server/level/ServerLevel;addFreshEntity(Lnet/minecraft/world/entity/Entity;)Z"),require=1,allow=1)
    private boolean xinhuo$shot(boolean added,ServerLevel level,LivingEntity shooter,InteractionHand hand,ItemStack weapon,List<ItemStack> ammo,float speed,float inaccuracy,boolean critical,LivingEntity target,@Local Projectile projectile) {
        if(added && ((Object)this==Items.BOW || (Object)this==Items.CROSSBOW)) FieldArcheryCourse.launched(level,projectile,shooter,weapon);
        return added;
    }
    @Mixin(value=TargetBlock.class,remap=false)
    public abstract static class Target {
        @Inject(method="onProjectileHit",at=@At("TAIL"),require=1,allow=1)
        private void xinhuo$hit(Level level,BlockState state,BlockHitResult hit,Projectile projectile,CallbackInfo ci) {
            FieldArcheryCourse.hit(level,hit,projectile);
        }
    }
}
