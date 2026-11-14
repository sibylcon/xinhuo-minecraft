package cn.xinhuo.region.mixin;
import cn.xinhuo.compat.DragonArsAccess;
import com.hollingsworth.arsnouveau.api.block.IPrismaticBlock;
import com.hollingsworth.arsnouveau.api.spell.SpellResolver;
import com.hollingsworth.arsnouveau.common.entity.EntityProjectileSpell;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.projectile.Projectile;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.portal.DimensionTransition;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value=EntityProjectileSpell.class, remap=false)
public abstract class DragonArsProjectileMixin {
    @WrapOperation(method="onHit", at=@At(value="INVOKE", target="Lcom/hollingsworth/arsnouveau/api/spell/SpellResolver;onResolveEffect(Lnet/minecraft/world/level/Level;Lnet/minecraft/world/phys/HitResult;)V", ordinal=0), require=1, remap=false)
    private void xinhuo$hit(SpellResolver resolver, Level level, HitResult result, Operation<Void> original) {
        var old = DragonArsAccess.enterHit((EntityProjectileSpell)(Object)this, resolver, level, result);
        try { original.call(resolver, level, result); } finally { DragonArsAccess.exitHit(old); }
    }
    @Inject(method="setResolver", at=@At("HEAD"), require=1, remap=false)
    private void xinhuo$resolver(SpellResolver resolver, CallbackInfo ci) { DragonArsAccess.clear((Entity)(Object)this); }
    @Inject(method="redirect", at=@At("HEAD"), require=1, remap=false)
    private void xinhuo$redirect(IPrismaticBlock block, BlockHitResult hit, CallbackInfo ci) { DragonArsAccess.clear((Entity)(Object)this); }
    @Inject(method="readAdditionalSaveData", at=@At("HEAD"), require=1, remap=false)
    private void xinhuo$reload(CompoundTag tag, CallbackInfo ci) { DragonArsAccess.clear((Entity)(Object)this); }
    @Inject(method="changeDimension", at=@At("HEAD"), require=1, remap=false)
    private void xinhuo$dimension(DimensionTransition transition, CallbackInfoReturnable<Entity> ci) { DragonArsAccess.clear((Entity)(Object)this); }
    @Mixin(value=Projectile.class, remap=false)
    public abstract static class Owner {
        @Inject(method="setOwner", at=@At("HEAD"), require=1, remap=false)
        private void xinhuo$owner(Entity owner, CallbackInfo ci) { DragonArsAccess.clear((Entity)(Object)this); }
    }
}
