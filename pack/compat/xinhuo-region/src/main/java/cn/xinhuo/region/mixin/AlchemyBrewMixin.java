package cn.xinhuo.region.mixin;

import cn.xinhuo.region.AlchemyBrewCompleteEvent;
import net.minecraft.core.BlockPos;
import net.minecraft.core.NonNullList;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BrewingStandBlockEntity;
import net.neoforged.neoforge.common.NeoForge;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = BrewingStandBlockEntity.class, remap = false)
public abstract class AlchemyBrewMixin {
    @Inject(method = "doBrew", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;potionBrewing()Lnet/minecraft/world/item/alchemy/PotionBrewing;"), require = 1, allow = 1)
    private static void xinhuo$brewStart(Level level, BlockPos pos, NonNullList<ItemStack> items, CallbackInfo ci) {
        xinhuo$emit(level, pos, items, false);
    }
    @Inject(method = "doBrew", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/Level;levelEvent(ILnet/minecraft/core/BlockPos;I)V", shift = At.Shift.AFTER), require = 1, allow = 1)
    private static void xinhuo$brewComplete(Level level, BlockPos pos, NonNullList<ItemStack> items, CallbackInfo ci) {
        xinhuo$emit(level, pos, items, true);
    }
    private static void xinhuo$emit(Level level, BlockPos pos, NonNullList<ItemStack> items, boolean complete) {
        try { NeoForge.EVENT_BUS.post(new AlchemyBrewCompleteEvent(level, pos, complete, items)); }
        catch (RuntimeException ex) { System.err.println("[薪火炼药] 研究证据未能处理：" + ex); }
    }
}
