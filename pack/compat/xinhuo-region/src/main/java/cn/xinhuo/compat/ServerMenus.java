package cn.xinhuo.compat;

import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.item.ItemStack;

/** 服务端菜单操作与只读快照，避免脚本反射客户端专用的配方书泛型。 */
public final class ServerMenus {
    private ServerMenus() {}

    public static int containerId(ServerPlayer player) {
        return player.containerMenu.containerId;
    }

    public static int slotCount(ServerPlayer player) {
        return player.containerMenu.slots.size();
    }

    public static ItemStack slotItem(ServerPlayer player, int slot) {
        return player.containerMenu.getSlot(slot).getItem().copy();
    }

    public static ItemStack carried(ServerPlayer player) {
        return player.containerMenu.getCarried().copy();
    }

    public static void click(ServerPlayer player, int slot, int button, ClickType type) {
        player.containerMenu.clicked(slot, button, type, player);
    }
}
