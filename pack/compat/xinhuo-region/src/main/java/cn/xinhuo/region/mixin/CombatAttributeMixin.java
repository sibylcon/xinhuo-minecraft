package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.ApothicCombatAccess;
import java.lang.ref.WeakReference;
import java.util.Map;
import net.minecraft.core.Holder;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.ai.attributes.Attribute;
import net.minecraft.world.entity.ai.attributes.AttributeInstance;
import net.minecraft.world.entity.ai.attributes.AttributeMap;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = LivingEntity.class, remap = false)
public abstract class CombatAttributeMixin {
    @Inject(method = "<init>", at = @At("RETURN"), remap = false)
    private void xinhuo$bindAttributes(CallbackInfo ci) {
        if ((Object) this instanceof ServerPlayer p) ((ApothicCombatAccess.OwnedMap) p.getAttributes()).xinhuo$bind(p);
    }

    @Mixin(value = AttributeMap.class, remap = false)
    public abstract static class MapOwner implements ApothicCombatAccess.OwnedMap {
        @Shadow @Final private Map<Holder<Attribute>, AttributeInstance> attributes;
        @Unique private WeakReference<ServerPlayer> xinhuo$player;
        @Override public void xinhuo$bind(ServerPlayer player) {
            xinhuo$player = new WeakReference<>(player);
            attributes.values().forEach(a -> ApothicCombatAccess.bind(a, player));
        }
        @Inject(method = "getInstance", at = @At("RETURN"), remap = false)
        private void xinhuo$bindInstance(Holder<Attribute> attribute, CallbackInfoReturnable<AttributeInstance> result) {
            ServerPlayer player = xinhuo$player == null ? null : xinhuo$player.get();
            if (player != null) ApothicCombatAccess.bind(result.getReturnValue(), player);
        }
    }

    @Mixin(value = AttributeInstance.class, remap = false)
    public abstract static class InstanceOwner implements ApothicCombatAccess.OwnedInstance {
        @Unique private WeakReference<ServerPlayer> xinhuo$player;
        @Override public void xinhuo$bind(ServerPlayer player) {
            if (xinhuo$owner() == player) return;
            xinhuo$player = new WeakReference<>(player);
            ApothicCombatAccess.dirty(player);
        }
        @Override public ServerPlayer xinhuo$owner() { return xinhuo$player == null ? null : xinhuo$player.get(); }
        @Inject(method = "setDirty", at = @At("RETURN"), remap = false)
        private void xinhuo$changed(CallbackInfo ci) { ApothicCombatAccess.dirty(xinhuo$owner()); }
        @Inject(method = "getValue", at = @At("RETURN"), cancellable = true, remap = false)
        private void xinhuo$effective(CallbackInfoReturnable<Double> result) {
            ServerPlayer p = xinhuo$owner();
            if (p != null) result.setReturnValue(ApothicCombatAccess.effective(p, (AttributeInstance) (Object) this, result.getReturnValue()));
        }
    }
}
