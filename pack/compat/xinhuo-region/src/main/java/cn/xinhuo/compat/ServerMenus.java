package cn.xinhuo.compat;

import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.Container;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.inventory.CraftingMenu;
import net.minecraft.world.item.ItemStack;

/** 服务端菜单操作与只读快照，避免脚本反射客户端专用的配方书泛型。 */
public final class ServerMenus {
    private ServerMenus() {}

    public static final class MenuIdentity {
        private final AbstractContainerMenu menu;

        private MenuIdentity(AbstractContainerMenu menu) {
            this.menu = menu;
        }

        public boolean matches(ServerPlayer player) {
            return menu != null && player != null && player.containerMenu == menu;
        }
    }

    public static MenuIdentity capture(ServerPlayer player) {
        return new MenuIdentity(player == null ? null : player.containerMenu);
    }

    public static boolean isValidCraftingSlotContainer(ServerPlayer player, Container inventory) {
        return player.containerMenu instanceof CraftingMenu menu
            && menu.stillValid(player)
            && menu.getSlot(1).container == inventory;
    }

    public static boolean isInventoryMenuIdle(ServerPlayer player) {
        return player != null
            && player.containerMenu == player.inventoryMenu
            && player.containerMenu.getCarried().isEmpty();
    }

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
