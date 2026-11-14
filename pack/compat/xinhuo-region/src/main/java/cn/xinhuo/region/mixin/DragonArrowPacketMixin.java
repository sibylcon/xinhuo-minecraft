package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.DragonArrowAccess;
import com.llamalad7.mixinextras.injector.wrapmethod.WrapMethod;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import net.minecraft.network.protocol.game.ServerboundPlayerActionPacket;
import net.minecraft.network.protocol.game.ServerboundUseItemPacket;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.network.ServerGamePacketListenerImpl;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;

@Mixin(value = ServerGamePacketListenerImpl.class, remap = false)
public abstract class DragonArrowPacketMixin {
    @Shadow public ServerPlayer player;
    @WrapMethod(method = "handlePlayerAction", require = 1, remap = false)
    private void xinhuo$bowPacket(ServerboundPlayerActionPacket packet, Operation<Void> original) {
        if (!player.getServer().isSameThread() || packet.getAction() != ServerboundPlayerActionPacket.Action.RELEASE_USE_ITEM) { original.call(packet); return; }
        var prior = DragonArrowAccess.enter(player, player.getUsedItemHand(), true);
        try { original.call(packet); } finally { DragonArrowAccess.exit(prior); }
    }
    @WrapMethod(method = "handleUseItem", require = 1, remap = false)
    private void xinhuo$crossbowPacket(ServerboundUseItemPacket packet, Operation<Void> original) {
        if (!player.getServer().isSameThread()) { original.call(packet); return; }
        var prior = DragonArrowAccess.enter(player, packet.getHand(), false);
        try { original.call(packet); } finally { DragonArrowAccess.exit(prior); }
    }
}
