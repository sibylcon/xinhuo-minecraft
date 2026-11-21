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
    private final Container container;

    public WorkshopAssistantMenu(int id, Inventory inventory, Container container,
                                 Player owner, BooleanSupplier authorized) {
        super(MenuType.GENERIC_9x1, id, inventory, container, 1);
        this.container = container;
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

    @Override public ItemStack quickMoveStack(Player player, int slotId) {
        if (!stillValid(player) || slotId < 0 || slotId >= this.slots.size()) return ItemStack.EMPTY;
        Slot source = this.slots.get(slotId);
        ItemStack original = source.getItem();
        if (original.isEmpty()) return ItemStack.EMPTY;
        if (slotId < container.getContainerSize()) {
            if (!source.mayPickup(player)) return ItemStack.EMPTY;
            ItemStack moved = original.copy();
            boolean inserted = player.getInventory().add(moved);
            int left = moved.getCount();
            if (left == 0) source.set(ItemStack.EMPTY);
            else if (left < original.getCount()) source.set(moved);
            else return ItemStack.EMPTY;
            source.setChanged();
            broadcastChanges();
            return inserted ? ItemStack.EMPTY : original;
        }
        if (!source.mayPickup(player)) return ItemStack.EMPTY;
        int remaining = original.getCount(), start = remaining;
        for (int slot = 0; slot < container.getContainerSize() && remaining > 0; slot++) {
            Slot target = this.slots.get(slot);
            if (!target.mayPlace(original)) continue;
            ItemStack there = target.getItem();
            if (!there.isEmpty() && !ItemStack.isSameItemSameComponents(original, there)) continue;
            int limit = Math.min(original.getMaxStackSize(), target.getMaxStackSize(original));
            int space = limit - there.getCount();
            if (space <= 0) continue;
            int moved = Math.min(remaining, space);
            target.set(there.isEmpty() ? original.copyWithCount(moved) : there.copyWithCount(there.getCount() + moved));
            target.setChanged();
            remaining -= moved;
        }
        if (remaining == start) return ItemStack.EMPTY;
        if (remaining == 0) original.setCount(0);
        else original.setCount(remaining);
        source.setChanged();
        broadcastChanges();
        return ItemStack.EMPTY;
    }

    /** Ordinary pickup and shift-move are exposed; swaps, drag, drops and collect-all stay denied. */
    @Override public void clicked(int slotId, int button, ClickType type, Player player) {
        if (!stillValid(player) || (button != 0 && button != 1) ||
            slotId < 0 || slotId >= this.slots.size()) return;
        if (type == ClickType.QUICK_MOVE) {
            super.clicked(slotId, button, type, player);
            return;
        }
        if (type != ClickType.PICKUP) return;
        super.clicked(slotId, button, type, player);
    }

    @Override public boolean stillValid(Player player) {
        try { return player == owner && authorized.getAsBoolean() && super.stillValid(player); }
        catch (RuntimeException | LinkageError failure) { return false; }
    }
}
