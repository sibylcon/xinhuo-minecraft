package cn.xinhuo.compat;

import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.Container;
import net.minecraft.world.inventory.AbstractContainerMenu;
import net.minecraft.world.inventory.BrewingStandMenu;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.inventory.CraftingMenu;
import net.minecraft.world.item.ItemStack;
import net.neoforged.neoforge.event.entity.player.PlayerContainerEvent;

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

        public boolean same(MenuIdentity other) {
            return menu != null && other != null && menu == other.menu;
        }

        public boolean isBrewingStand() {
            return menu instanceof BrewingStandMenu;
        }

        public boolean isBrewingStandFor(Container stand) {
            return ServerMenus.isBrewingStandFor(menu, stand);
        }

        public boolean isValidFor(ServerPlayer player) {
            return matches(player) && menu.stillValid(player);
        }
    }

    public static MenuIdentity capture(ServerPlayer player) {
        return new MenuIdentity(player == null ? null : player.containerMenu);
    }

    public static MenuIdentity fromEvent(PlayerContainerEvent event) {
        return new MenuIdentity(event.getContainer());
    }

    private static boolean isBrewingStandFor(AbstractContainerMenu menu, Container stand) {
        return menu instanceof BrewingStandMenu && menu.getSlot(0).container == stand;
    }

    public static boolean isSoleBrewingStandViewer(ServerPlayer player, Container stand) {
        boolean found = false;
        for (ServerPlayer viewer : player.server.getPlayerList().getPlayers()) {
            if (isBrewingStandFor(viewer.containerMenu, stand)) {
                if (viewer != player || found) return false;
                found = true;
            }
        }
        return found;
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
