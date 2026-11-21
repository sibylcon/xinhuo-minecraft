package cn.xinhuo.region;

import com.mojang.serialization.MapCodec;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.network.chat.Component;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.BlockGetter;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.BaseEntityBlock;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.RenderShape;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityTicker;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.block.state.StateDefinition;
import net.minecraft.world.level.block.state.properties.IntegerProperty;
import net.minecraft.world.phys.BlockHitResult;

public final class ExpeditionSupplyBlock extends BaseEntityBlock {
    public static final IntegerProperty MODE = IntegerProperty.create("mode", 0, 3);
    public static final MapCodec<ExpeditionSupplyBlock> CODEC = simpleCodec(ExpeditionSupplyBlock::new);
    public ExpeditionSupplyBlock() { this(BlockBehaviour.Properties.of().strength(2.5f).noOcclusion().isRedstoneConductor((s, w, p) -> false)); }
    public ExpeditionSupplyBlock(BlockBehaviour.Properties properties) { super(properties); registerDefaultState(stateDefinition.any().setValue(MODE, 0)); }
    @Override protected MapCodec<? extends BaseEntityBlock> codec() { return CODEC; }
    @Override protected void createBlockStateDefinition(StateDefinition.Builder<Block, BlockState> b) { b.add(MODE); }
    @Override protected RenderShape getRenderShape(BlockState state) { return RenderShape.MODEL; }
    @Override public BlockEntity newBlockEntity(BlockPos p, BlockState s) { return new ExpeditionSupplyBlockEntity(p, s); }
    @Override public <T extends BlockEntity> BlockEntityTicker<T> getTicker(Level level, BlockState state, BlockEntityType<T> type) {
        return level.isClientSide ? null : createTickerHelper(type, RegionMod.SUPPLY_ENTITY.get(), ExpeditionSupplyBlockEntity::tick);
    }
    @Override protected boolean isSignalSource(BlockState state) { return true; }
    @Override protected int getDirectSignal(BlockState state, BlockGetter level, BlockPos pos, Direction direction) { return 0; }
    @Override protected int getSignal(BlockState state, BlockGetter level, BlockPos pos, Direction direction) {
        BlockEntity be = level.getBlockEntity(pos);
        return be instanceof ExpeditionSupplyBlockEntity supply && supply.output() == direction.getOpposite() ? 15 : 0;
    }
    @Override protected InteractionResult useWithoutItem(BlockState state, Level level, BlockPos pos, Player player, BlockHitResult hit) {
        if (!player.getMainHandItem().isEmpty() || player.isSpectator()) return InteractionResult.PASS;
        if (level.isClientSide) return InteractionResult.SUCCESS;
        if (!(level.getBlockEntity(pos) instanceof ExpeditionSupplyBlockEntity be)) return InteractionResult.FAIL;
        if (player.isShiftKeyDown()) {
            if (be.busy()) { be.stop(); player.displayClientMessage(Component.literal("§e[工坊] 分流暂停，箱口那一趟稍后自己落下。"), false); }
            else {
                int mode = (state.getValue(MODE) + 1) % 4;
                level.setBlock(pos, state.setValue(MODE, mode), 2);
                player.displayClientMessage(Component.literal("§e[工坊] 野营分流：" + describe(mode)), false);
            }
        } else if (be.busy()) player.displayClientMessage(Component.literal("§7[低语] 分流台正在转，潜行轻点可停。"), false);
        else if (be.start(state.getValue(MODE))) player.displayClientMessage(Component.literal("§e[工坊] 营火微响，" + describe(state.getValue(MODE)) + " 开始分送。"), false);
        else player.displayClientMessage(Component.literal("§7[低语] 四周夜色未醒，先照亮并接好箱口。"), false);
        return InteractionResult.CONSUME;
    }
    private static String describe(int mode) { return ((mode & 1) == 0 ? "北侧口粮甲" : "东侧口粮乙") + "2次＋" + ((mode & 2) == 0 ? "南侧箭" : "西侧火把") + "8次"; }
    @Override protected void onRemove(BlockState state, Level level, BlockPos pos, BlockState next, boolean moved) {
        if (!state.is(next.getBlock()) && level.getBlockEntity(pos) instanceof ExpeditionSupplyBlockEntity be) be.stop();
        super.onRemove(state, level, pos, next, moved);
    }
}
