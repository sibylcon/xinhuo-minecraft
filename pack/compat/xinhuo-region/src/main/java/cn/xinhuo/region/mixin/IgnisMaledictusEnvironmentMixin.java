package cn.xinhuo.region.mixin;

import cn.xinhuo.region.IgnisMaledictusEnvironment;
import com.github.L_Ender.cataclysm.entity.AnimationMonster.BossMonsters.Ignis_Entity;
import com.github.L_Ender.cataclysm.entity.InternalAnimationMonster.IABossMonsters.Maledictus.Maledictus_Entity;
import com.github.L_Ender.cataclysm.util.CustomExplosion.IgnisExplosion;
import net.minecraft.core.BlockPos;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = Ignis_Entity.class, remap = false)
public abstract class IgnisMaledictusEnvironmentMixin {
    @Redirect(method = {"blockbreak", "ShieldSmashDamage", "UltimateAttack"}, at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;destroyBlock(Lnet/minecraft/core/BlockPos;ZLnet/minecraft/world/entity/Entity;)Z"), require = 3, allow = 3)
    private boolean xinhuo$protectIgnisTerrain(Level level, BlockPos pos, boolean drop, Entity entity) {
        return !IgnisMaledictusEnvironment.protectedEntity((Entity)(Object)this) && level.destroyBlock(pos, drop, entity);
    }
    @Mixin(value = Maledictus_Entity.class, remap = false)
    public abstract static class Maledictus {
        @Inject(method = {"blockdestroy", "blockdestroy2"}, at = @At("HEAD"), cancellable = true, require = 2, allow = 2)
        private void xinhuo$protectMaledictusTerrain(CallbackInfo ci) {
            if (IgnisMaledictusEnvironment.protectedEntity((Entity)(Object)this)) ci.cancel();
        }
        @Inject(method = "AfterDefeatBoss", at = @At("HEAD"), cancellable = true, require = 1)
        private void xinhuo$noTombstone(LivingEntity killer, CallbackInfo ci) {
            if (IgnisMaledictusEnvironment.protectedEntity((Entity)(Object)this)) ci.cancel();
        }
    }
    @Mixin(value = IgnisExplosion.class, remap = false)
    public abstract static class Fire {
        @Shadow @Final private Entity source;
        @Redirect(method = "finalizeExplosion(ID)V", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;setBlockAndUpdate(Lnet/minecraft/core/BlockPos;Lnet/minecraft/world/level/block/state/BlockState;)Z"), require = 1, allow = 1)
        private boolean xinhuo$noFire(Level level, BlockPos pos, BlockState state) {
            return !IgnisMaledictusEnvironment.protectedEntity(source) && level.setBlockAndUpdate(pos, state);
        }
    }
}
