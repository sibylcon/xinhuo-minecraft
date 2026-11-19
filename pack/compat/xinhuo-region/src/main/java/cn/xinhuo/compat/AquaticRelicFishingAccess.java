package cn.xinhuo.compat;

import it.hurts.sskirillss.relics.items.relics.base.IRelicItem;
import it.hurts.sskirillss.relics.items.relics.feet.AmphibianBootItem;
import it.hurts.sskirillss.relics.items.relics.feet.AquaWalkerItem;
import java.util.HashMap;
import java.util.Map;
import java.util.UUID;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.neoforged.neoforge.common.util.FakePlayer;
import top.theillusivec4.curios.api.CuriosApi;

public final class AquaticRelicFishingAccess {
    private static final Map<UUID, Long> COOLDOWN = new HashMap<>();
    private static final long INTERVAL = 60_000_000_000L;
    private static final int CAPACITY = 4096;
    private AquaticRelicFishingAccess() {}

    public static void reward(Player owner) {
        try {
            if (!(owner instanceof ServerPlayer player) || player instanceof FakePlayer
                    || player.isCreative() || player.isSpectator() || !player.getServer().isSameThread()) return;
            var inventory = CuriosApi.getCuriosInventory(player);
            if (inventory.isEmpty()) return;
            var handler = inventory.get();
            var feet = handler.getStacksHandler("feet");
            if (feet.isEmpty()) return;
            var stacks = feet.get().getStacks();
            ItemStack stack = ItemStack.EMPTY;
            for (int i = 0, limit = Math.min(stacks.getSlots(), 64); i < limit; i++) {
                ItemStack candidate = stacks.getStackInSlot(i);
                if (handler.isSlotActive("feet", i) && (candidate.getItem() instanceof AquaWalkerItem
                        || candidate.getItem() instanceof AmphibianBootItem)) {
                    stack = candidate;
                    break;
                }
            }
            if (!(stack.getItem() instanceof IRelicItem relic)) return;
            long now = System.nanoTime();
            UUID id = player.getUUID();
            Long previous = COOLDOWN.get(id);
            if (previous != null && now - previous < INTERVAL) return;
            if (COOLDOWN.size() >= CAPACITY) {
                COOLDOWN.entrySet().removeIf(e -> now - e.getValue() >= INTERVAL);
                if (COOLDOWN.size() >= CAPACITY && previous == null) return;
            }
            COOLDOWN.put(id, now);
            relic.addRelicExperience(player, stack, 4);
        } catch (RuntimeException | LinkageError ignored) {
            // Fishing must not be canceled or an uncertain award retried.
        }
    }
}
