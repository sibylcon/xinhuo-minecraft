package cn.xinhuo.compat;

import com.mojang.logging.LogUtils;
import java.util.function.BiFunction;
import mekanism.common.inventory.container.tile.MekanismTileContainer;
import mekanism.common.tile.machine.TileEntityEnrichmentChamber;
import mekanism.common.tile.machine.TileEntityMetallurgicInfuser;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.neoforged.neoforge.common.util.FakePlayer;
import org.slf4j.Logger;

/** 仅复查两种可信登记设备的玩家消费；不改物品、归属或机器加工。 */
public final class WorkshopMenuAccess {
    private static final Logger LOGGER = LogUtils.getLogger();
    private static final String KEY = "xh_workshop_v1";
    private static volatile BiFunction<ServerPlayer, BlockEntity, String> policy;

    private WorkshopMenuAccess() {}

    public static void install(BiFunction<ServerPlayer, BlockEntity, String> checker) {
        policy = checker;
    }

    public static boolean managed(BlockEntity tile) {
        if (!(tile instanceof TileEntityMetallurgicInfuser) && !(tile instanceof TileEntityEnrichmentChamber)) return false;
        CompoundTag data = tile.getPersistentData().getCompound(KEY);
        return data.contains("version", 3) && data.getInt("version") == 1
            && data.hasUUID("placer") && data.hasUUID("manager")
            && data.contains("registered", 1) && data.getByte("registered") == 1
            && (!data.contains("team") || data.hasUUID("team"));
    }

    /** 返回空串表示本项目允许；原生检查仍须自行通过。无可信登记的旧机不纳管。 */
    private static String denial(Player player, BlockEntity tile) {
        if (tile == null || tile.getLevel() == null || tile.getLevel().isClientSide || !managed(tile)) return "";
        if (!(player instanceof ServerPlayer serverPlayer) || player instanceof FakePlayer) return "§7[低语] 请亲手在炉前操作。";
        if (!serverPlayer.server.isSameThread()) return "§7[低语] 炉门刚晃了一下，重新打开就好。";
        if (serverPlayer.server.getPlayerList().getPlayer(serverPlayer.getUUID()) != serverPlayer
            || tile.isRemoved() || tile.getLevel() != serverPlayer.serverLevel()
            || !tile.getLevel().hasChunkAt(tile.getBlockPos())
            || tile.getLevel().getBlockEntity(tile.getBlockPos()) != tile) return "§7[低语] 看准眼前这台机器再开炉。";
        BiFunction<ServerPlayer, BlockEntity, String> checker = policy;
        if (checker != null) {
            try {
                String reason = checker.apply(serverPlayer, tile);
                if (reason != null) return reason;
            } catch (RuntimeException failure) {
                LOGGER.error("[薪火] 工坊当前资格读取失败，拒绝本次玩家操作", failure);
            }
        }
        return "§7[低语] 火候还没稳住，稍后再开炉。";
    }

    public static boolean allowed(Player player, BlockEntity tile, boolean close) {
        String reason = denial(player, tile);
        if (reason.isEmpty()) return true;
        if (player instanceof ServerPlayer serverPlayer && serverPlayer.server.isSameThread()) {
            var feedback = PlayerText.prefix(reason);
            serverPlayer.displayClientMessage(Component.literal(feedback
                + " 手中的料按原路归回，炉里的料安然无恙。"), false);
            // 只关闭此设备的当前界面；不碰别的菜单，也不取消原生removed/归还流程。
            if (close && serverPlayer.containerMenu instanceof MekanismTileContainer<?> menu
                && menu.getTileEntity() == tile) serverPlayer.closeContainer();
        }
        return false;
    }

    /** 仅供已证的界面消费入口调用。stillValid注入不得调用此方法，避免递归。 */
    public static boolean consumeAllowed(Player player, BlockEntity tile) {
        // GUI上下文与登记资格分层：两种设备即使未登记，也不能用过期坐标包操作。
        if (!(tile instanceof TileEntityMetallurgicInfuser) && !(tile instanceof TileEntityEnrichmentChamber)) return true;
        if (tile.getLevel() != null && tile.getLevel().isClientSide) return true;
        if (tile.getLevel() == null || !(player instanceof ServerPlayer serverPlayer)
            || !serverPlayer.server.isSameThread()) return false;
        if (!(serverPlayer.containerMenu instanceof MekanismTileContainer<?> menu) || menu.getTileEntity() != tile) {
            serverPlayer.displayClientMessage(Component.literal("§7[低语] 炉口对不准，看清眼前机器再来。"), false);
            return false;
        }
        // 原生有效性 + RETURN注入的当前资格；allowed只读资格，不反调stillValid。
        if (!menu.stillValid(player)) {
            serverPlayer.displayClientMessage(Component.literal("§7[低语] 界面歇了口气，重开即可，炉料未动。"), false);
            return false;
        }
        // 当前菜单有效的未登记旧机沿原生使用；只有可信登记设备额外复查薪火资格。
        // 不依赖其它Mixin对stillValid结果的处理顺序。
        // 不主动关闭：失权由下一次原生tick关闭；上下文拒绝不触碰任何菜单的carried。
        return !managed(tile) || allowed(player, tile, false);
    }
}
