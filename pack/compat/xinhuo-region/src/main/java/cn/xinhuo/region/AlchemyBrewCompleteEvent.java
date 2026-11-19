package cn.xinhuo.region;

import net.minecraft.core.BlockPos;
import net.minecraft.core.NonNullList;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.neoforged.bus.api.Event;

/** 单次原生酿造的取消检查之后和完整消耗之后的快照；不携带或推断所有权。 */
public final class AlchemyBrewCompleteEvent extends Event {
    private final Level level;
    private final BlockPos pos;
    private final boolean complete;
    private final ItemStack[] stacks;
    public AlchemyBrewCompleteEvent(Level level, BlockPos pos, boolean complete, NonNullList<ItemStack> items) {
        this.level = level;
        this.pos = pos.immutable();
        this.complete = complete;
        this.stacks = new ItemStack[items.size()];
        for (int i = 0; i < stacks.length; i++) stacks[i] = items.get(i).copy();
    }
    public Level getLevel() { return level; }
    public BlockPos getPos() { return pos; }
    public boolean isComplete() { return complete; }
    public int getLength() { return stacks.length; }
    public ItemStack getItem(int slot) { return stacks[slot].copy(); }
}
