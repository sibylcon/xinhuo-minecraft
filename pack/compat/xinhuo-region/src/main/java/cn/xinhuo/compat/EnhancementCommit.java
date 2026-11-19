package cn.xinhuo.compat;

import java.util.ArrayList;
import java.util.List;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.item.ItemStack;

/** Synchronous, single-player inventory commit. Does not save or invoke transaction callbacks. */
public final class EnhancementCommit {
    private static final int MAIN_SLOTS = 36;
    private static final int OFFHAND = 40;
    private static final int SNAPSHOT_SIZE = 37;

    private EnhancementCommit() {}

    /** The returned copies include counts and all item components. */
    public static List<ItemStack> snapshot(ServerPlayer player) {
        requireReady(player);
        Inventory inventory = player.getInventory();
        List<ItemStack> result = new ArrayList<>(SNAPSHOT_SIZE);
        for (int i = 0; i < MAIN_SLOTS; i++) result.add(inventory.getItem(i).copy());
        result.add(inventory.getItem(OFFHAND).copy());
        return result;
    }

    private static void requireReady(ServerPlayer player) {
        if (player == null || player.getServer() == null || !player.getServer().isSameThread())
            throw new IllegalStateException("强化必须在服务器主线程执行");
        if (!player.isAlive() || player.getServer().getPlayerList().getPlayer(player.getUUID()) != player
            || player.containerMenu != player.inventoryMenu
            || !player.containerMenu.getCarried().isEmpty())
            throw new IllegalStateException("请关闭容器并放下鼠标物品后再强化");
    }

    private static List<ItemStack> copies(List<ItemStack> stacks) {
        if (stacks == null || stacks.size() != SNAPSHOT_SIZE)
            throw new IllegalArgumentException("强化库存副本不完整");
        List<ItemStack> result = new ArrayList<>(SNAPSHOT_SIZE);
        for (ItemStack stack : stacks) {
            if (stack == null) throw new IllegalArgumentException("强化库存副本含空引用");
            result.add(stack.copy());
        }
        return result;
    }

    private static int slot(int index) { return index == MAIN_SLOTS ? OFFHAND : index; }

    /** Caller must finish all validation, random selection and candidate construction first. */
    public static void commit(ServerPlayer player, int selected, List<ItemStack> expected,
                              List<ItemStack> proposed) {
        requireReady(player);
        // Copy first so the caller cannot alias the inventory or mutate either input during commit.
        List<ItemStack> before = copies(expected), after = copies(proposed);
        Inventory inventory = player.getInventory();
        if (selected < 0 || selected > 8 || inventory.selected != selected)
            throw new IllegalStateException("选中槽已变化，请重新预览");
        for (int i = 0; i < SNAPSHOT_SIZE; i++) {
            if (!ItemStack.matches(inventory.getItem(slot(i)), before.get(i)))
                throw new IllegalStateException("背包或双手已变化，请重新预览");
        }
        try {
            for (int i = 0; i < SNAPSHOT_SIZE; i++) inventory.setItem(slot(i), after.get(i));
            inventory.setChanged();
        } catch (RuntimeException failure) {
            try {
                for (int i = 0; i < SNAPSHOT_SIZE; i++) inventory.setItem(slot(i), before.get(i));
                inventory.setChanged();
            } catch (RuntimeException rollbackFailure) {
                failure.addSuppressed(rollbackFailure);
                throw new IllegalStateException("强化提交和恢复均失败，请保留现场并联系维护", failure);
            }
            throw new IllegalStateException("强化提交失败，已恢复本次库存前态", failure);
        }
    }
}
