package cn.xinhuo.region;

import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;

public final class ExpeditionSupplyBlockEntity extends BlockEntity {
    // 只在内存中：重启/卸载不会恢复批次，也不存放任何物品。
    public static final class Sequence {
        private int step = -1, mode;
        public boolean busy() { return step >= 0; }
        public boolean start(int selected) {
            if (busy() || selected < 0 || selected > 3) return false;
            mode = selected; step = 0; return true;
        }
        // -1 表示关闭；0北、1东、2南、3西。完成后不自动重启。
        public int next() {
            if (!busy()) return -1;
            int pulse = step / 6, offset = step % 6;
            int side = offset < 2 ? (pulse < 2 ? ((mode & 1) == 0 ? 0 : 1) : ((mode & 2) == 0 ? 2 : 3)) : -1;
            if (++step == 60) step = -1;
            return side;
        }
        public void stop() { step = -1; }
    }
    private final Sequence sequence = new Sequence();
    private Direction output;
    private boolean needsInitialReset = true;
    public ExpeditionSupplyBlockEntity(BlockPos pos, BlockState state) { super(RegionMod.SUPPLY_ENTITY.get(), pos, state); }
    public boolean busy() { return sequence.busy(); }
    public Direction output() { return output; }
    private boolean neighborsLoaded() {
        if (level == null) return false;
        for (Direction d : Direction.Plane.HORIZONTAL) if (!level.hasChunkAt(worldPosition.relative(d))) return false;
        return true;
    }
    public boolean start(int mode) {
        if (busy() || mode < 0 || mode > 3 || !neighborsLoaded()) return false;
        // 邻区上次卸载时可能错过低电平通知，启动前先对已加载四邻归零同步。
        switchOutput(null);
        for (Direction d : Direction.Plane.HORIZONTAL) notifySide(d);
        if (level.getBlockEntity(worldPosition) != this || !neighborsLoaded()) return false;
        return sequence.start(mode);
    }
    private void notifySide(Direction d) {
        if (level != null && !level.isClientSide && level.hasChunkAt(worldPosition.relative(d)))
            level.neighborChanged(worldPosition.relative(d), getBlockState().getBlock(), worldPosition);
    }
    private void switchOutput(Direction next) {
        if (output == next) return;
        Direction old = output; output = next;
        if (old != null) notifySide(old);
        if (next != null) notifySide(next);
    }
    public void stop() { sequence.stop(); switchOutput(null); }
    public static void tick(Level level, BlockPos pos, BlockState state, ExpeditionSupplyBlockEntity be) {
        if (be.needsInitialReset) {
            be.needsInitialReset = false;
            for (Direction d : Direction.Plane.HORIZONTAL) be.notifySide(d);
        }
        if (!be.busy()) return;
        if (level.getBlockEntity(pos) != be || !be.neighborsLoaded()) { be.stop(); return; }
        int side = be.sequence.next();
        be.switchOutput(switch (side) { case 0 -> Direction.NORTH; case 1 -> Direction.EAST; case 2 -> Direction.SOUTH; case 3 -> Direction.WEST; default -> null; });
    }
    @Override public void onChunkUnloaded() { stop(); super.onChunkUnloaded(); }
    @Override public void setRemoved() { stop(); super.setRemoved(); }
}
