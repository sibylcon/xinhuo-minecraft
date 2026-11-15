package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.WorkshopMenuAccess;
import mekanism.common.inventory.container.tile.MekanismTileContainer;
import mekanism.common.network.PacketUtils;
import mekanism.common.network.to_server.PacketDropperUse;
import mekanism.common.network.to_server.PacketGuiInteract;
import mekanism.common.tile.base.TileEntityMekanism;
import net.minecraft.core.BlockPos;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.neoforged.neoforge.network.handling.IPayloadContext;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = MekanismTileContainer.class, remap = false)
public abstract class WorkshopMenuMixin {
    // 原生false绝不放宽。原版玩家tick关闭，原版slot/button/recipe包在消费前检查。
    @Inject(method = "stillValid", at = @At("RETURN"), cancellable = true, remap = false)
    private void xinhuo$current(Player player, CallbackInfoReturnable<Boolean> result) {
        if (result.getReturnValueZ() && !WorkshopMenuAccess.allowed(player,
            ((MekanismTileContainer<?>) (Object) this).getTileEntity(), false)) result.setReturnValue(false);
    }

    @Mixin(value = PacketGuiInteract.GuiInteraction.class, remap = false)
    public static abstract class Gui {
        @Inject(method = "consume", at = @At("HEAD"), cancellable = true, remap = false)
        private void xinhuo$button(TileEntityMekanism tile, Player player, int extra, CallbackInfo result) {
            if (!WorkshopMenuAccess.consumeAllowed(player, tile)) result.cancel();
        }
    }

    @Mixin(value = PacketGuiInteract.GuiInteractionItem.class, remap = false)
    public static abstract class GuiItem {
        @Inject(method = "consume", at = @At("HEAD"), cancellable = true, remap = false)
        private void xinhuo$item(TileEntityMekanism tile, Player player, ItemStack extra, CallbackInfo result) {
            if (!WorkshopMenuAccess.consumeAllowed(player, tile)) result.cancel();
        }
    }

    @Mixin(value = PacketUtils.class, remap = false)
    public static abstract class Lookup {
        // 安装版此BlockPos查找的两设备消费为GUI配置；实体须绑定当前菜单。
        // config/ejector也经此入口；工具原生useOn不走此包查找，旧机/其它设备不纳管。
        @Inject(method = "blockEntity(Lnet/neoforged/neoforge/network/handling/IPayloadContext;Lnet/minecraft/core/BlockPos;)Lnet/minecraft/world/level/block/entity/BlockEntity;",
            at = @At("RETURN"), cancellable = true, remap = false)
        private static void xinhuo$pos(IPayloadContext context, BlockPos pos, CallbackInfoReturnable<BlockEntity> result) {
            if (!WorkshopMenuAccess.consumeAllowed(context.player(), result.getReturnValue())) result.setReturnValue(null);
        }
    }

    @Mixin(value = PacketDropperUse.class, remap = false)
    public static abstract class Dropper {
        @Inject(method = "handle", at = @At("HEAD"), cancellable = true, remap = false)
        private void xinhuo$dropper(IPayloadContext context, CallbackInfo result) {
            BlockPos pos = ((PacketDropperUse) (Object) this).pos();
            Player player = context.player();
            if (!player.level().hasChunkAt(pos)) return;
            if (!WorkshopMenuAccess.consumeAllowed(player, player.level().getBlockEntity(pos))) result.cancel();
        }
    }
}
