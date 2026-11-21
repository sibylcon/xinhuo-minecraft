package cn.xinhuo.compat;

import cn.xinhuo.region.mixin.ArmorSlotAccessMixin.EquipmentChangesInvoker;
import com.mojang.logging.LogUtils;
import java.util.Collection;
import java.util.HashSet;
import java.util.Optional;
import java.util.Set;
import java.util.function.BiPredicate;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.Tag;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.event.entity.living.LivingIncomingDamageEvent;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.tick.PlayerTickEvent;
import org.slf4j.Logger;

/** Server-side bridge: LDAccess supplies the only stage policy. */
public final class EquipmentAccess {
    private static final Logger LOGGER = LogUtils.getLogger();
    private static final String KEY = "xinhuo_equipment_hold";
    private static final int VERSION = 1;
    private static final EquipmentSlot[] ARMOR = {
        EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET
    };
    private static volatile BiPredicate<ServerPlayer, ItemStack> policy;
    private static volatile Set<Item> restrictedItems = Set.of(
        Items.DIAMOND_HELMET, Items.DIAMOND_CHESTPLATE, Items.DIAMOND_LEGGINGS, Items.DIAMOND_BOOTS
    );
    private static boolean registered;

    private EquipmentAccess() {}

    public static void register() {
        if (registered) return;
        registered = true;
        NeoForge.EVENT_BUS.addListener(EventPriority.HIGHEST, (PlayerTickEvent.Pre e) -> {
            if (e.getEntity() instanceof ServerPlayer p && !(p instanceof FakePlayer)) reconcile(p);
        });
        NeoForge.EVENT_BUS.addListener(EventPriority.HIGHEST, (LivingIncomingDamageEvent e) -> {
            if (e.getEntity() instanceof ServerPlayer p && !(p instanceof FakePlayer)) reconcile(p);
        });
        NeoForge.EVENT_BUS.addListener(EventPriority.HIGHEST, (PlayerEvent.Clone e) -> {
            if (e.getOriginal() instanceof ServerPlayer oldP && e.getEntity() instanceof ServerPlayer newP) {
                copyOnClone(oldP, newP);
            }
        });
    }

    public static void install(BiPredicate<ServerPlayer, ItemStack> checker) {
        policy = checker;
    }

    public static void installRestrictedIds(Collection<String> ids) {
        Set<Item> next = new HashSet<>();
        if (ids != null) {
            for (String raw : ids) {
                ResourceLocation rl = ResourceLocation.tryParse(raw);
                if (rl != null && BuiltInRegistries.ITEM.containsKey(rl)) {
                    Item item = BuiltInRegistries.ITEM.get(rl);
                    if (item != Items.AIR) next.add(item);
                }
            }
        }
        next.add(Items.DIAMOND_HELMET);
        next.add(Items.DIAMOND_CHESTPLATE);
        next.add(Items.DIAMOND_LEGGINGS);
        next.add(Items.DIAMOND_BOOTS);
        restrictedItems = Set.copyOf(next);
    }

    private static boolean restricted(ItemStack stack) {
        return !stack.isEmpty() && restrictedItems.contains(stack.getItem());
    }

    public static boolean mayEquip(ServerPlayer player, ItemStack stack) {
        if (!restricted(stack)) return true;
        BiPredicate<ServerPlayer, ItemStack> check = policy;
        if (check == null) return false;
        try {
            return check.test(player, stack);
        } catch (RuntimeException failure) {
            LOGGER.error("[薪火] 检查护甲资格失败，拒绝穿入", failure);
            return false;
        }
    }

    /** Existing unknown or malformed data is never overwritten. */
    private static CompoundTag storage(ServerPlayer player) {
        CompoundTag data = player.getPersistentData();
        if (!data.contains(KEY)) {
            CompoundTag created = new CompoundTag();
            created.putInt("version", VERSION);
            created.put("items", new ListTag());
            data.put(KEY, created);
            return created;
        }
        if (!data.contains(KEY, Tag.TAG_COMPOUND)) return null;
        CompoundTag stored = data.getCompound(KEY);
        if (!stored.contains("version", Tag.TAG_INT) || stored.getInt("version") != VERSION
                || !stored.contains("items", Tag.TAG_LIST)) return null;
        ListTag list = stored.getList("items", Tag.TAG_COMPOUND);
        // getList returns an empty detached list if its element type is incompatible.
        Tag raw = stored.get("items");
        if (raw != list) return null;
        return stored;
    }

    private static Optional<ItemStack> readItem(ServerPlayer player, CompoundTag entry) {
        if (!entry.contains("item", Tag.TAG_COMPOUND)) return Optional.empty();
        try {
            return ItemStack.parse(player.registryAccess(), entry.getCompound("item"))
                .filter(stack -> !stack.isEmpty());
        } catch (RuntimeException malformed) {
            return Optional.empty();
        }
    }

    private static EquipmentSlot armorSlot(String name) {
        for (EquipmentSlot slot : ARMOR) if (slot.name().equals(name)) return slot;
        return null;
    }

    /** Recovery never deletes an ambiguous or unreadable record. */
    private static int recover(ServerPlayer player, ListTag records) {
        boolean equipmentRemoved = false;
        for (int i = 0; i < records.size(); i++) {
            CompoundTag entry = records.getCompound(i);
            if (!entry.contains("state", Tag.TAG_STRING) || readItem(player, entry).isEmpty()) return -1;
            String state = entry.getString("state");
            if (state.equals("held")) continue;
            if (!state.equals("pending") || !entry.contains("slot", Tag.TAG_STRING)) return -1;
            EquipmentSlot slot = armorSlot(entry.getString("slot"));
            if (slot == null) return -1;
            ItemStack current = player.getItemBySlot(slot);
            ItemStack expected = readItem(player, entry).orElseThrow();
            if (current.isEmpty()) {
                entry.putString("state", "held");
                equipmentRemoved = true;
            } else if (ItemStack.isSameItemSameComponents(current, expected)
                    && current.getCount() == expected.getCount()) {
                // Removal had not happened; retain the real equipped original.
                records.remove(i--);
            } else {
                return -1;
            }
        }
        return equipmentRemoved ? 1 : 0;
    }

    /** Runs on the server thread. No drops; malformed storage is left untouched. */
    public static String reconcile(ServerPlayer player) {
        CompoundTag saved = storage(player);
        if (saved == null) {
            if (player.tickCount % 1200 == 0) LOGGER.error("[薪火] 护甲暂存版本或结构未知，原始数据已保留：{}", player.getUUID());
            return "unsupported_storage";
        }
        ListTag original = saved.getList("items", Tag.TAG_COMPOUND);
        if (original.isEmpty()) {
            boolean hasRestricted = false;
            for (EquipmentSlot slot : ARMOR) {
                if (restricted(player.getItemBySlot(slot))) { hasRestricted = true; break; }
            }
            if (!hasRestricted) return "ok";
        }
        // Validate and recover a detached copy: a later bad record must never
        // commit changes already made to earlier records.
        ListTag records = original.copy();
        int recovered = recover(player, records);
        if (recovered < 0) {
            if (player.tickCount % 1200 == 0) LOGGER.error("[薪火] 护甲暂存需要人工核查，原始数据已保留：{}", player.getUUID());
            return "ambiguous_storage";
        }
        if (!original.equals(records)) saved.put("items", records);
        else records = original;
        boolean changed = recovered > 0;
        boolean needUpdate = recovered > 0;
        try {
        for (EquipmentSlot slot : ARMOR) {
            ItemStack stack = player.getItemBySlot(slot);
            if (!restricted(stack) || mayEquip(player, stack)) continue;
            CompoundTag entry = new CompoundTag();
            entry.putString("state", "pending");
            entry.putString("slot", slot.name());
            entry.put("item", stack.save(player.registryAccess()));
            records.add(entry);
            // The native setter mutates the actual equipment and invokes onEquipItem.
            needUpdate = true;
            player.setItemSlot(slot, ItemStack.EMPTY);
            entry.putString("state", "held");
            changed = true;
        }
        } finally {
            // Even a throwing onEquipItem can have already changed the native slot.
            if (needUpdate) ((EquipmentChangesInvoker) (Object) player).xinhuo$detectEquipmentUpdates();
        }
        Inventory inventory = player.getInventory();
        while (!records.isEmpty()) {
            int free = inventory.getFreeSlot();
            if (free < 0) break;
            ItemStack stack = readItem(player, records.getCompound(0)).orElseThrow();
            // Both operations are server-thread local, without callbacks or a save between them.
            inventory.setItem(free, stack);
            records.remove(0);
            changed = true;
        }
        if (changed) {
            inventory.setChanged();
            player.inventoryMenu.broadcastChanges();
            if (player.containerMenu != player.inventoryMenu) player.containerMenu.broadcastChanges();
        }
        return "ok";
    }

    /** Read-only copy for diagnostics; does not expose mutable native storage. */
    public static Tag snapshot(ServerPlayer player) {
        Tag tag = player.getPersistentData().get(KEY);
        return tag == null ? null : tag.copy();
    }

    /** Preserve escrow across the native replacement player on respawn/dimension clone. */
    public static void copyOnClone(ServerPlayer oldPlayer, ServerPlayer newPlayer) {
        CompoundTag oldData = oldPlayer.getPersistentData();
        if (!oldData.contains(KEY)) return;
        CompoundTag newData = newPlayer.getPersistentData();
        Tag oldTag = oldData.get(KEY);
        if (!newData.contains(KEY)) {
            newData.put(KEY, oldTag.copy());
            return;
        }
        Tag newTag = newData.get(KEY);
        if (oldTag.equals(newTag)) return;
        // Do not guess whether unequal records overlap. Preserve both original
        // tags under one unsupported envelope and refuse automatic delivery.
        CompoundTag conflict = new CompoundTag();
        conflict.putInt("version", -1);
        conflict.put("old_original", oldTag.copy());
        conflict.put("new_original", newTag.copy());
        newData.put(KEY, conflict);
        LOGGER.error("[薪火] 重生护甲暂存冲突，两份原始数据已封存待复核：{}", newPlayer.getUUID());
    }
}
