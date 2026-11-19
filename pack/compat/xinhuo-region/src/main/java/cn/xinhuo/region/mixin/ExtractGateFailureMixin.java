package cn.xinhuo.region.mixin;

import dev.shadowsoffire.gateways.entity.GatewayEntity;
import dev.shadowsoffire.gateways.gate.Gateway;
import dev.shadowsoffire.placebo.reload.DynamicHolder;
import net.minecraft.world.entity.Entity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

@Mixin(value = GatewayEntity.class, remap = false)
public abstract class ExtractGateFailureMixin {
    @Shadow protected DynamicHolder<Gateway> gate;

    @Unique
    private boolean xinhuo$isHighPressure() {
        return gate != null && gate.getId() != null
                && "liandong:expedition_high_pressure".equals(gate.getId().toString());
    }

    @Unique
    private boolean xinhuo$isEarlyMidNoFailureLightning() {
        if (gate == null || gate.getId() == null) return false;
        String id = gate.getId().toString();
        return "liandong:field_crossfire".equals(id) || "liandong:field_alchemy".equals(id)
                || "liandong:forge_raid".equals(id)
                || "liandong:boss_frostmaw".equals(id) || "liandong:boss_harbinger".equals(id)
                || "liandong:boss_monstrosity".equals(id) || "liandong:boss_remnant".equals(id)
                || "liandong:boss_ignis".equals(id) || "liandong:boss_maledictus".equals(id);
    }

    @Redirect(method = "onFailure", at = @At(value = "INVOKE", target = "Ldev/shadowsoffire/gateways/entity/GatewayEntity;spawnLightningOn(Lnet/minecraft/world/entity/Entity;Z)V"), require = 1, allow = 1)
    private void xinhuo$extractFailureLightning(Entity entity, boolean visualOnly) {
        if (entity == (Object) this && !visualOnly && gate != null && gate.getId() != null
                && ("liandong:expedition_extract_second".equals(gate.getId().toString()) || xinhuo$isHighPressure() || xinhuo$isEarlyMidNoFailureLightning())) return;
        GatewayEntity.spawnLightningOn(entity, visualOnly);
    }

    // 原生只遍历本场当前波实体；不拦截或修改其随后的移除。
    @Redirect(method = "lambda$onFailure$2", at = @At(value = "INVOKE", target = "Ldev/shadowsoffire/gateways/entity/GatewayEntity;spawnLightningOn(Lnet/minecraft/world/entity/Entity;Z)V"), require = 1, allow = 1)
    private void xinhuo$highPressureMobVisualLightning(Entity entity, boolean visualOnly) {
        if (visualOnly && (xinhuo$isHighPressure() || xinhuo$isEarlyMidNoFailureLightning())) return;
        GatewayEntity.spawnLightningOn(entity, visualOnly);
    }
}
