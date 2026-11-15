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
        if (!(player instanceof ServerPlayer serverPlayer) || player instanceof FakePlayer) return "该设备须由当前在线玩家操作。";
        if (!serverPlayer.server.isSameThread()) return "设备资格须在服务器主线程复核，请重新打开。";
        if (serverPlayer.server.getPlayerList().getPlayer(serverPlayer.getUUID()) != serverPlayer
            || tile.isRemoved() || tile.getLevel() != serverPlayer.serverLevel()
            || !tile.getLevel().hasChunkAt(tile.getBlockPos())
            || tile.getLevel().getBlockEntity(tile.getBlockPos()) != tile) return "设备或玩家状态已变化，请重新看准设备打开。";
        BiFunction<ServerPlayer, BlockEntity, String> checker = policy;
        if (checker != null) {
            try {
                String reason = checker.apply(serverPlayer, tile);
                if (reason != null) return reason;
            } catch (RuntimeException failure) {
                LOGGER.error("[薪火] 工坊当前资格读取失败，拒绝本次玩家操作", failure);
            }
        }
        return "设备资格暂不可核实，请稍后重新打开。";
    }

    public static boolean allowed(Player player, BlockEntity tile, boolean close) {
        String reason = denial(player, tile);
        if (reason.isEmpty()) return true;
        if (player instanceof ServerPlayer serverPlayer && serverPlayer.server.isSameThread()) {
            serverPlayer.displayClientMessage(Component.literal(reason
                + " 已取到鼠标上的物品按原生关闭流程归还；机内材料保留，请当前合格玩家取回，或恢复资格/队伍后操作；移交用 /ld-workshop open。"), false);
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
            serverPlayer.displayClientMessage(Component.literal("该设备界面操作已过期或对应另一设备，本次已拒绝；请在目标设备当前打开的界面重新操作。"), false);
            return false;
        }
        // 原生有效性 + RETURN注入的当前资格；allowed只读资格，不反调stillValid。
        if (!menu.stillValid(player)) {
            serverPlayer.displayClientMessage(Component.literal("设备当前界面已失效，本次操作已拒绝；请重新打开。机内材料保留。"), false);
            return false;
        }
        // 当前菜单有效的未登记旧机沿原生使用；只有可信登记设备额外复查薪火资格。
        // 不依赖其它Mixin对stillValid结果的处理顺序。
        // 不主动关闭：失权由下一次原生tick关闭；上下文拒绝不触碰任何菜单的carried。
        return !managed(tile) || allowed(player, tile, false);
    }
}
