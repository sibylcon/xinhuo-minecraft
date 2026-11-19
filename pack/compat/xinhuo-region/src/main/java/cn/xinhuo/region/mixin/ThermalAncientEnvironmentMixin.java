package cn.xinhuo.region.mixin;

import cn.xinhuo.region.ThermalAncientEnvironment;
import com.github.L_Ender.cataclysm.entity.InternalAnimationMonster.IABossMonsters.Ancient_Remnant.Ancient_Remnant_Entity;
import com.github.L_Ender.cataclysm.entity.InternalAnimationMonster.IABossMonsters.NewNetherite_Monstrosity.Netherite_Monstrosity_Entity;
import com.github.L_Ender.cataclysm.entity.projectile.Lava_Bomb_Entity;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.core.BlockPos;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import java.util.HashSet;
import java.util.Set;
import net.minecraft.world.level.block.Blocks;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = Netherite_Monstrosity_Entity.class, remap = false)
public abstract class ThermalAncientEnvironmentMixin {
    @Inject(method = {"ChargeBlockBreaking", "berserkBlockBreaking", "BlockBreaking"}, at = @At("HEAD"), cancellable = true, require = 3, allow = 3)
    private void xinhuo$protectMonstrosityTerrain(CallbackInfo ci) {
        if (ThermalAncientEnvironment.protectedEntity((Entity)(Object)this)) ci.cancel();
    }
    @Unique private static final String XINHUO_LAVA_USED = "xinhuo_thermal_lava_used_v1";
    @Unique private Set<Long> xinhuo$lavaUsed;
    @Unique private boolean xinhuo$newLava;

    @Inject(method = "doAbsorptionEffects", at = @At("HEAD"), require = 1)
    private void xinhuo$beginAbsorption(int x, int y, int z, CallbackInfo ci) {
        Entity self = (Entity)(Object)this;
        if (!ThermalAncientEnvironment.protectedEntity(self)) return;
        xinhuo$newLava = false;
        xinhuo$lavaUsed = null;
        var data = self.getPersistentData();
        if (data.contains(XINHUO_LAVA_USED) && !data.contains(XINHUO_LAVA_USED, 12)) return;
        long[] old = data.getLongArray(XINHUO_LAVA_USED);
        if (old.length > 256) return;
        xinhuo$lavaUsed = new HashSet<>();
        for (long pos : old) xinhuo$lavaUsed.add(pos);
    }
    @Inject(method = "doAbsorptionEffect", at = @At("HEAD"), cancellable = true, require = 1)
    private void xinhuo$recordLava(BlockPos pos, CallbackInfo ci) {
        Entity self = (Entity)(Object)this;
        if (!ThermalAncientEnvironment.protectedEntity(self)) return;
        if (xinhuo$lavaUsed != null && xinhuo$lavaUsed.size() < 256
                && self.level().getBlockState(pos).is(Blocks.LAVA)
                && xinhuo$lavaUsed.add(pos.asLong())) xinhuo$newLava = true;
        ci.cancel();
    }
    @Inject(method = "doAbsorptionEffects", at = @At("TAIL"), require = 1)
    private void xinhuo$commitAbsorption(int x, int y, int z, CallbackInfo ci) {
        Entity self = (Entity)(Object)this;
        if (!ThermalAncientEnvironment.protectedEntity(self) || !xinhuo$newLava) return;
        long[] saved = new long[xinhuo$lavaUsed.size()];
        int i = 0;
        for (long pos : xinhuo$lavaUsed) saved[i++] = pos;
        self.getPersistentData().putLongArray(XINHUO_LAVA_USED, saved);
    }
    @Redirect(method = "aiStep", at = @At(value = "INVOKE", target = "Lcom/github/L_Ender/cataclysm/entity/InternalAnimationMonster/IABossMonsters/NewNetherite_Monstrosity/Netherite_Monstrosity_Entity;heal(F)V"), require = 3, allow = 3)
    private void xinhuo$healOnlyNewLava(Netherite_Monstrosity_Entity self, float amount) {
        if (!ThermalAncientEnvironment.protectedEntity(self) || xinhuo$newLava) self.heal(amount);
        xinhuo$newLava = false;
        xinhuo$lavaUsed = null;
    }

    @Inject(method = "AfterDefeatBoss", at = @At("HEAD"), cancellable = true, require = 1)
    private void xinhuo$noMonstrosityRespawner(LivingEntity killer, CallbackInfo ci) {
        if (ThermalAncientEnvironment.protectedEntity((Entity)(Object)this)) ci.cancel();
    }
    @Mixin(value = Ancient_Remnant_Entity.class, remap = false)
    public abstract static class Remnant {
        @Inject(method = "ChargeBlockBreaking", at = @At("HEAD"), cancellable = true, require = 1)
        private void xinhuo$protectRemnantTerrain(CallbackInfo ci) {
            if (ThermalAncientEnvironment.protectedEntity((Entity)(Object)this)) ci.cancel();
        }
        @Inject(method = "AfterDefeatBoss", at = @At("HEAD"), cancellable = true, require = 1)
        private void xinhuo$noRemnantRespawner(LivingEntity killer, CallbackInfo ci) {
            if (ThermalAncientEnvironment.protectedEntity((Entity)(Object)this)) ci.cancel();
        }
    }
    @Mixin(value = Lava_Bomb_Entity.class, remap = false)
    public abstract static class LavaBomb {
        @Inject(method = "doTerrainEffects", at = @At("HEAD"), cancellable = true, require = 1)
        private void xinhuo$noLavaPlacement(CallbackInfo ci) {
            Entity self = (Entity)(Object)this;
            if (ThermalAncientEnvironment.protectedEntity(self)) { self.discard(); ci.cancel(); }
        }
        @Redirect(method = "remove", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;setBlockAndUpdate(Lnet/minecraft/core/BlockPos;Lnet/minecraft/world/level/block/state/BlockState;)Z"), require = 1, allow = 1)
        private boolean xinhuo$noLavaCleanup(Level level, BlockPos pos, BlockState state) {
            return !ThermalAncientEnvironment.protectedEntity((Entity)(Object)this) && level.setBlockAndUpdate(pos, state);
        }
    }
}
