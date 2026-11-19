package cn.xinhuo.region.mixin;

import cn.xinhuo.region.HarbingerEnvironment;
import com.github.L_Ender.cataclysm.entity.AnimationMonster.BossMonsters.The_Harbinger_Entity;
import com.github.L_Ender.cataclysm.entity.projectile.Death_Laser_Beam_Entity;
import com.github.L_Ender.cataclysm.entity.projectile.Laser_Beam_Entity;
import net.minecraft.core.BlockPos;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.level.Explosion;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.state.BlockState;
import net.neoforged.neoforge.event.EventHooks;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import net.minecraft.world.entity.LivingEntity;

@Mixin(value = The_Harbinger_Entity.class, remap = false)
public abstract class HarbingerEnvironmentMixin {
    @Redirect(method = {"blockbreak", "destoryblock2", "destroyBlock"}, at = @At(value = "INVOKE", target = "Lnet/neoforged/neoforge/event/EventHooks;canEntityGrief(Lnet/minecraft/world/level/Level;Lnet/minecraft/world/entity/Entity;)Z"), require = 3, allow = 3)
    private boolean xinhuo$protectBlocks(Level level, Entity entity) {
        return !HarbingerEnvironment.protectedEntity(entity) && EventHooks.canEntityGrief(level, entity);
    }
    @Redirect(method = "onDeathAIUpdate", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;explode(Lnet/minecraft/world/entity/Entity;DDDFZLnet/minecraft/world/level/Level$ExplosionInteraction;)Lnet/minecraft/world/level/Explosion;"), require = 1, allow = 1)
    private Explosion xinhuo$protectDeathExplosion(Level level, Entity source, double x, double y, double z, float strength, boolean fire, Level.ExplosionInteraction interaction) {
        return level.explode(source, x, y, z, strength, fire, HarbingerEnvironment.protectedEntity(source) ? Level.ExplosionInteraction.NONE : interaction);
    }
    @Inject(method = "AfterDefeatBoss", at = @At("HEAD"), cancellable = true, require = 1)
    private void xinhuo$noRespawner(LivingEntity killer, CallbackInfo ci) {
        if (HarbingerEnvironment.protectedEntity((Entity)(Object)this)) ci.cancel();
    }

    @Mixin(value = Laser_Beam_Entity.class, remap = false)
    public abstract static class Laser {
        @Redirect(method = "onHitBlock", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;setBlockAndUpdate(Lnet/minecraft/core/BlockPos;Lnet/minecraft/world/level/block/state/BlockState;)Z"), require = 2, allow = 2)
        private boolean xinhuo$noFire(Level level, BlockPos pos, BlockState state) {
            return !HarbingerEnvironment.protectedEntity((Entity)(Object)this) && level.setBlockAndUpdate(pos, state);
        }
    }
    @Mixin(value = Death_Laser_Beam_Entity.class, remap = false)
    public abstract static class DeathLaser {
        @Redirect(method = "tick", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;destroyBlock(Lnet/minecraft/core/BlockPos;Z)Z"), require = 1, allow = 1)
        private boolean xinhuo$noBreak(Level level, BlockPos pos, boolean drops) {
            return !HarbingerEnvironment.protectedEntity((Entity)(Object)this) && level.destroyBlock(pos, drops);
        }
        @Redirect(method = "tick", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;setBlockAndUpdate(Lnet/minecraft/core/BlockPos;Lnet/minecraft/world/level/block/state/BlockState;)Z"), require = 3, allow = 3)
        private boolean xinhuo$noFire(Level level, BlockPos pos, BlockState state) {
            return !HarbingerEnvironment.protectedEntity((Entity)(Object)this) && level.setBlockAndUpdate(pos, state);
        }
    }
}
