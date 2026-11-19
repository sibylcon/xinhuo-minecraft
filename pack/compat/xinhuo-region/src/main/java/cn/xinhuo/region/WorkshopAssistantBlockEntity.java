package cn.xinhuo.region;

import java.util.Set;
import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.HolderLookup;
import net.minecraft.core.NonNullList;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.Tag;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.WorldlyContainer;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;

/** All assistant assets live in this block entity; no offline production is inferred. */
public final class WorkshopAssistantBlockEntity extends BlockEntity implements WorldlyContainer {
    private static final String KEY = "xinhuo_workshop_assistant";
    private static final int VERSION = 2, SIZE = 9, OUTPUT = 2;
    private static final int[] NO_SLOTS = new int[0];
    private static final Set<String> KEYS = Set.of("version", "instance", "owner", "kind", "level", "progress", "items");
    private final NonNullList<ItemStack> items = NonNullList.withSize(SIZE, ItemStack.EMPTY);
    private UUID owner, instance;
    private WorkshopAssistantRules.Kind kind;
    private int assistantLevel;
    private long progress;
    private boolean loaded, valid;
    private Tag raw;

    public WorkshopAssistantBlockEntity(BlockPos pos, BlockState state) {
        super(RegionMod.WORKSHOP_ASSISTANT_ENTITY.get(), pos, state);
    }

    @Override protected void loadAdditional(CompoundTag tag, HolderLookup.Provider registries) {
        super.loadAdditional(tag, registries);
        loaded = true; valid = false; owner = null; instance = null; kind = null;
        items.clear(); raw = tag.contains(KEY) ? tag.get(KEY).copy() : null;
        if (!(raw instanceof CompoundTag root)) return;
        try {
            if (!root.getAllKeys().equals(KEYS) || !root.contains("version", Tag.TAG_INT) || root.getInt("version") != VERSION ||
                !root.hasUUID("instance") || !root.hasUUID("owner") || !root.contains("kind", Tag.TAG_STRING) ||
                !root.contains("level", Tag.TAG_INT) ||
                !root.contains("progress", Tag.TAG_LONG) || !root.contains("items", Tag.TAG_LIST)) return;
            UUID nextOwner = root.getUUID("owner"), nextInstance = root.getUUID("instance");
            WorkshopAssistantRules.Kind nextKind = WorkshopAssistantRules.Kind.valueOf(root.getString("kind"));
            int nextLevel = root.getInt("level");
            long nextProgress = root.getLong("progress");
            if (nextLevel < 1 || nextLevel > WorkshopAssistantRules.MAX_LEVEL || nextProgress < 0 ||
                nextProgress >= WorkshopAssistantRules.intervalTicks(nextLevel)) return;
            ListTag list = (ListTag) root.get("items");
            if (list.size() > SIZE || (!list.isEmpty() && list.getElementType() != Tag.TAG_COMPOUND)) return;
            boolean[] seen = new boolean[SIZE];
            for (int i = 0; i < list.size(); i++) {
                CompoundTag entry = list.getCompound(i).copy();
                if (!entry.contains("Slot", Tag.TAG_BYTE)) return;
                int slot = Byte.toUnsignedInt(entry.getByte("Slot"));
                if (slot >= SIZE || seen[slot]) return;
                seen[slot] = true; entry.remove("Slot");
                ItemStack stack = ItemStack.parseOptional(registries, entry);
                if (stack.isEmpty() || !stack.saveOptional(registries).equals(entry)) return;
                items.set(slot, stack);
            }
            owner = nextOwner; instance = nextInstance; kind = nextKind; assistantLevel = nextLevel;
            progress = nextProgress;
            if (!consistent()) { owner = null; instance = null; kind = null; items.clear(); return; }
            valid = true;
        } catch (RuntimeException ex) { owner = null; instance = null; kind = null; items.clear(); }
    }

    @Override protected void saveAdditional(CompoundTag tag, HolderLookup.Provider registries) {
        super.saveAdditional(tag, registries);
        if (valid) {
            CompoundTag root = new CompoundTag();
            root.putInt("version", VERSION); root.putUUID("instance", instance); root.putUUID("owner", owner);
            root.putString("kind", kind.name()); root.putInt("level", assistantLevel); root.putLong("progress", progress);
            ListTag list = new ListTag();
            for (int i = 0; i < SIZE; i++) if (!items.get(i).isEmpty()) {
                CompoundTag entry = (CompoundTag) items.get(i).saveOptional(registries);
                entry.putByte("Slot", (byte)i); list.add(entry);
            }
            root.put("items", list); raw = root;
            if (!consistent()) valid = false;
        }
        if (raw != null) tag.put(KEY, raw.copy());
    }

    /** Only a freshly placed, server-attached block may acquire an identity. */
    public boolean initialize(UUID owner, UUID instance) {
        if (loaded || raw != null || valid || owner == null || instance == null || !attached()) return false;
        this.owner = owner; this.instance = instance; kind = WorkshopAssistantRules.Kind.STONE;
        assistantLevel = 1; progress = 0; valid = true; setChanged(); return true;
    }
    /** 仅供已持久搬迁记录的控制器建立目标；不会复制燃料或库存。 */
    boolean initializeMoved(UUID owner, UUID instance, WorkshopAssistantRules.Kind kind, int level) {
        if (loaded || raw != null || valid || owner == null || instance == null || kind == null ||
            level < 1 || level > WorkshopAssistantRules.MAX_LEVEL || !attached()) return false;
        this.owner = owner; this.instance = instance; this.kind = kind;
        assistantLevel = level; progress = 0; valid = true; setChanged(); return true;
    }
    /** 不读取登记许可，仅供搬迁控制器核对已加载实体与空库存。 */
    boolean emptySnapshot(UUID owner, UUID instance, WorkshopAssistantRules.Kind kind, int level) {
        return valid && attached() && consistent() && isEmpty() && owner != null && owner.equals(this.owner) &&
            instance != null && instance.equals(this.instance) && kind == this.kind && level == assistantLevel;
    }
    boolean zeroProgress() { return progress == 0; }
    public UUID owner() { return valid ? owner : null; }
    public UUID instance() { return valid ? instance : null; }
    public WorkshopAssistantRules.Kind kind() { return valid ? kind : null; }
    public int assistantLevel() { return valid ? assistantLevel : 0; }

    /** Pending work is discarded on kind changes; existing output must first be collected. */
    public boolean cycleKind() {
        if (!usable() || outputCount() != 0) return false;
        var values = WorkshopAssistantRules.Kind.values();
        kind = values[(kind.ordinal() + 1) % values.length]; progress = 0; setChanged(); return true;
    }
    public boolean upgradeFromInput() {
        if (!usable() || assistantLevel >= WorkshopAssistantRules.MAX_LEVEL) return false;
        var cost = WorkshopAssistantRules.upgradeCost(assistantLevel);
        ItemStack stack = items.get(1);
        if (!isDefault(stack, cost.itemId()) || stack.getCount() < cost.count()) return false;
        stack.shrink(cost.count()); assistantLevel++; progress = 0; setChanged(); return true;
    }
    /** All unconsumed fuel remains as a physical item in slot zero. */
    public boolean emptyForRemoval() { return usable() && isEmpty(); }
    /** 空仓时断开旧可变栈引用，搬迁只会保存规范空槽；不转移物品。 */
    boolean detachEmptySlots() {
        if (!emptyForRemoval()) return false;
        for (int i=0; i<SIZE; i++) items.set(i, ItemStack.EMPTY);
        progress = 0; setChanged(); return true;
    }

    public static void tick(Level level, BlockPos pos, BlockState blockState, WorkshopAssistantBlockEntity be) {
        if (!(level instanceof ServerLevel server) || be == null || be.getLevel() != level ||
            !be.getBlockPos().equals(pos) || !be.usable()) return;
        try {
            if (!WorkshopAssistantAccess.running(server, pos, be.owner)) return;
            if (WorkshopAssistantRules.capacity(be.assistantLevel) - be.outputCount() < WorkshopAssistantRules.FUEL_UNITS_PER_ITEM ||
                !isDefault(be.items.get(0), WorkshopAssistantRules.FUEL_ITEM)) {
                if (be.progress != 0) { be.progress = 0; be.setChanged(); }
                return;
            }
            be.progress++;
            if (be.progress >= WorkshopAssistantRules.intervalTicks(be.assistantLevel)) {
                if (!be.addOutputBatch()) { be.progress = 0; be.setChanged(); return; }
                be.items.get(0).shrink(1); be.progress = 0; be.setChanged();
            } else if (be.progress % 20 == 0) be.setChanged();
        } catch (RuntimeException | LinkageError failure) { /* fail closed; no elapsed time is inferred */ }
    }
    private boolean addOutputBatch() {
        Item item = BuiltInRegistries.ITEM.get(ResourceLocation.parse(kind.itemId));
        if (item == null || !BuiltInRegistries.ITEM.containsKey(ResourceLocation.parse(kind.itemId))) return false;
        int available = 0;
        for (int i = OUTPUT; i < SIZE; i++) {
            ItemStack stack = items.get(i);
            available += stack.isEmpty() ? item.getDefaultMaxStackSize() : stack.getMaxStackSize() - stack.getCount();
        }
        if (available < WorkshopAssistantRules.FUEL_UNITS_PER_ITEM) return false;
        int remaining = WorkshopAssistantRules.FUEL_UNITS_PER_ITEM;
        for (int i = OUTPUT; i < SIZE; i++) {
            ItemStack stack = items.get(i);
            int count = Math.min(remaining, stack.isEmpty() ? item.getDefaultMaxStackSize() : stack.getMaxStackSize() - stack.getCount());
            if (count > 0) { if (stack.isEmpty()) items.set(i, new ItemStack(item, count)); else stack.grow(count); remaining -= count; }
            if (remaining == 0) return true;
        }
        return false;
    }
    private boolean attached() { return level instanceof ServerLevel s && !isRemoved() && s.hasChunkAt(worldPosition) &&
        s.getBlockEntity(worldPosition) == this && s.getServer().isSameThread(); }
    private boolean usable() {
        if (!valid || !attached() || !consistent()) return false;
        try {
            var registry = WorkshopAssistantRegistry.get(((ServerLevel)level).getServer());
            return registry != null && registry.matches((ServerLevel)level, worldPosition, owner, instance);
        } catch (RuntimeException | LinkageError failure) { return false; }
    }
    private int outputCount() { int n=0; for (int i=OUTPUT;i<SIZE;i++) n+=items.get(i).getCount(); return n; }
    private static boolean isDefault(ItemStack stack, String id) {
        return !stack.isEmpty() && BuiltInRegistries.ITEM.getKey(stack.getItem()).toString().equals(id) && stack.isComponentsPatchEmpty();
    }
    private static boolean upgradeMaterial(ItemStack stack) {
        return isDefault(stack,"minecraft:copper_ingot") || isDefault(stack,"minecraft:iron_ingot") || isDefault(stack,"minecraft:gold_ingot");
    }
    private boolean consistent() {
        try {
            if (owner == null || instance == null || kind == null || assistantLevel < 1 || assistantLevel > WorkshopAssistantRules.MAX_LEVEL ||
                progress < 0 || progress >= WorkshopAssistantRules.intervalTicks(assistantLevel)) return false;
            for (int i=0;i<SIZE;i++) {
                ItemStack x=items.get(i); if (x.isEmpty()) continue;
                if (x.getCount() > x.getMaxStackSize() || !x.isComponentsPatchEmpty()) return false;
                if (i==0 && !isDefault(x,WorkshopAssistantRules.FUEL_ITEM)) return false;
                if (i==1 && !upgradeMaterial(x)) return false;
                if (i>=OUTPUT && !isDefault(x,kind.itemId)) return false;
            }
            return outputCount() <= WorkshopAssistantRules.capacity(assistantLevel);
        } catch (RuntimeException ex) { return false; }
    }
    @Override public int getContainerSize() { return SIZE; }
    @Override public boolean isEmpty() { for (ItemStack x:items) if (!x.isEmpty()) return false; return true; }
    @Override public ItemStack getItem(int slot) { return usable() && slot>=0 && slot<SIZE ? items.get(slot) : ItemStack.EMPTY; }
    @Override public ItemStack removeItem(int slot,int amount) {
        if (!usable() || slot<0 || slot>=SIZE || amount<=0) return ItemStack.EMPTY;
        ItemStack result=items.get(slot).split(amount); if (!result.isEmpty()) setChanged(); return result;
    }
    @Override public ItemStack removeItemNoUpdate(int slot) { return removeItem(slot,Integer.MAX_VALUE); }
    @Override public void setItem(int slot,ItemStack stack) {
        if (!usable() || slot<0 || slot>=SIZE || stack==null) return;
        if (slot<OUTPUT && !stack.isEmpty() && !canPlaceItem(slot,stack)) return;
        if (slot>=OUTPUT && !stack.isEmpty() && !isDefault(stack,kind.itemId)) return;
        items.set(slot,stack); setChanged();
    }
    @Override public boolean canPlaceItem(int slot,ItemStack stack) {
        if (!usable() || stack==null || stack.isEmpty() || stack.getCount()>stack.getMaxStackSize()) return false;
        return slot==0 ? isDefault(stack,WorkshopAssistantRules.FUEL_ITEM) : slot==1 && upgradeMaterial(stack);
    }
    @Override public boolean stillValid(Player player) {
        if (!usable() || !(player instanceof ServerPlayer p) || p.level()!=level ||
            p.distanceToSqr(worldPosition.getX()+0.5,worldPosition.getY()+0.5,worldPosition.getZ()+0.5)>64) return false;
        try { return WorkshopAssistantAccess.allowed(p,worldPosition,owner); }
        catch (RuntimeException | LinkageError failure) { return false; }
    }
    @Override public void clearContent() { /* destructive generic clearing is forbidden */ }
    // Vanilla sided automation cannot extract, insert, or enumerate slots.
    @Override public int[] getSlotsForFace(Direction face) { return NO_SLOTS; }
    @Override public boolean canPlaceItemThroughFace(int slot,ItemStack stack,Direction face) { return false; }
    @Override public boolean canTakeItemThroughFace(int slot,ItemStack stack,Direction face) { return false; }
}
