package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.AquaticRelicFishingAccess;
import cn.xinhuo.region.FishingGrowthEvent;
import net.neoforged.neoforge.common.NeoForge;
import com.li64.tide.data.fishing.mediums.FishingMedium;
import com.li64.tide.registries.entities.misc.fishing.TideFishingHook;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.entity.projectile.FishingHook;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Runs only in the actual fish-stat branch, after the loot spawn attempt. */
@Mixin(value = FishingHook.class, remap = false)
public abstract class AquaticRelicFishingMixin {
    @Unique private boolean xinhuo$fishCredited;
    @Inject(method = "retrieve", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/player/Player;awardStat(Lnet/minecraft/resources/ResourceLocation;I)V", shift = At.Shift.AFTER), require = 0)
    private void xinhuo$fishRelic(ItemStack rod, CallbackInfoReturnable<Integer> cir) {
        if (xinhuo$fishCredited) return;
        xinhuo$fishCredited = true;
        try {
            FishingHook hook = (FishingHook) (Object) this;
            if (hook.isInWaterOrBubble()) {
                try { NeoForge.EVENT_BUS.post(new FishingGrowthEvent(hook.getPlayerOwner(), hook)); }
                catch (RuntimeException | LinkageError ignored) { /* Preserve relic reward. */ }
                AquaticRelicFishingAccess.reward(hook.getPlayerOwner());
            }
        } catch (RuntimeException | LinkageError ignored) { /* Preserve fishing. */ }
    }

    @Mixin(value = TideFishingHook.class, remap = false)
    public abstract static class Tide {
        @Shadow private FishingMedium medium;
        @Unique private boolean xinhuo$fishCredited;
        @Inject(method = "retrieve(Lnet/minecraft/world/item/ItemStack;Lnet/minecraft/server/level/ServerLevel;Lnet/minecraft/world/entity/player/Player;)I", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/entity/player/Player;awardStat(Lnet/minecraft/resources/ResourceLocation;I)V", shift = At.Shift.AFTER), require = 0)
        private void xinhuo$fishRelic(ItemStack rod, ServerLevel level, Player player, CallbackInfoReturnable<Integer> cir) {
            if (xinhuo$fishCredited) return;
            xinhuo$fishCredited = true;
            try {
                TideFishingHook hook = (TideFishingHook) (Object) this;
                if (hook.getPlayerOwner() == player && medium == FishingMedium.WATER) {
                    try { NeoForge.EVENT_BUS.post(new FishingGrowthEvent(player, hook)); }
                    catch (RuntimeException | LinkageError ignored) { /* Preserve relic reward. */ }
                    AquaticRelicFishingAccess.reward(player);
                }
            } catch (RuntimeException | LinkageError ignored) { /* Preserve fishing. */ }
        }
    }
}
