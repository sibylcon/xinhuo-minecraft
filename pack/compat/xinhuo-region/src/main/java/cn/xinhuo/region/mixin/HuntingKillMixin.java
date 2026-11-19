package cn.xinhuo.region.mixin;

import cn.xinhuo.region.HuntingKillEvent;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.LivingEntity;
import net.neoforged.neoforge.common.NeoForge;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = LivingEntity.class, remap = false)
public abstract class HuntingKillMixin {
    @Inject(method = "die", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/Entity;killedEntity(Lnet/minecraft/server/level/ServerLevel;Lnet/minecraft/world/entity/LivingEntity;)Z", shift = At.Shift.AFTER), require = 1, allow = 1)
    private void xinhuo$huntingKill(DamageSource source, CallbackInfo ci) {
        try { NeoForge.EVENT_BUS.post(new HuntingKillEvent((LivingEntity)(Object)this, source)); }
        catch (RuntimeException ex) { System.err.println("[薪火狩猎] 首证未能处理：" + ex); }
    }
}
