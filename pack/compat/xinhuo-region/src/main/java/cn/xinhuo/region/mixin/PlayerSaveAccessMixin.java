package cn.xinhuo.region.mixin;

import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.players.PlayerList;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Invoker;

/** Explicit single-player native save; callers must enforce the server-thread and online checks. */
@Mixin(PlayerList.class)
public interface PlayerSaveAccessMixin {
    @Invoker("save")
    void xinhuo$savePlayer(ServerPlayer player);
}
