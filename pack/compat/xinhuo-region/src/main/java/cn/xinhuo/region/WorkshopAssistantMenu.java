package cn.xinhuo.region;

import java.util.Objects;
import java.util.function.BooleanSupplier;
import net.minecraft.world.Container;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.ChestMenu;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.inventory.MenuType;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.ItemStack;

/** A restricted native menu; the supplied authorization must revalidate the instance. */
public final class WorkshopAssistantMenu extends ChestMenu {
    private final Player owner;
    private final BooleanSupplier authorized;

    public WorkshopAssistantMenu(int id, Inventory inventory, Container container,
                                 Player owner, BooleanSupplier authorized) {
        super(MenuType.GENERIC_9x1, id, inventory, container, 1);
        this.owner = Objects.requireNonNull(owner);
        this.authorized = Objects.requireNonNull(authorized);
        for (int i = 0; i < 9; i++) {
            final int slot = i;
            Slot original = this.slots.get(i);
            Slot replacement = new Slot(container, i, original.x, original.y) {
                @Override public boolean mayPlace(ItemStack stack) {
                    if (!(owner instanceof net.minecraft.server.level.ServerPlayer p) ||
                        !(container instanceof WorkshopAssistantBlockEntity be) ||
                        !WorkshopAssistantAccess.running(p.serverLevel(), be.getBlockPos(), be.owner())) return false;
                    return slot < 2 && container.canPlaceItem(slot, stack);
                }
            };
            replacement.index = original.index;
            this.slots.set(i, replacement);
        }
    }

    @Override public ItemStack quickMoveStack(Player player, int slot) { return ItemStack.EMPTY; }

    /** Only ordinary left/right pickup is exposed; all swaps, drag, drops and collect-all are denied. */
    @Override public void clicked(int slotId, int button, ClickType type, Player player) {
        if (!stillValid(player) || type != ClickType.PICKUP || (button != 0 && button != 1) ||
            slotId < 0 || slotId >= this.slots.size()) return;
        super.clicked(slotId, button, type, player);
    }

    @Override public boolean stillValid(Player player) {
        try { return player == owner && authorized.getAsBoolean() && super.stillValid(player); }
        catch (RuntimeException | LinkageError failure) { return false; }
    }
}
