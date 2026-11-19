package cn.xinhuo.region;

import com.mojang.serialization.MapCodec;
import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.ItemInteractionResult;
import net.minecraft.world.SimpleMenuProvider;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.BaseEntityBlock;
import net.minecraft.world.level.block.RenderShape;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.entity.BlockEntityTicker;
import net.minecraft.world.level.block.entity.BlockEntityType;
import net.minecraft.world.level.block.state.BlockBehaviour;
import net.minecraft.world.level.block.state.BlockState;
import net.minecraft.world.level.material.PushReaction;
import net.minecraft.world.phys.BlockHitResult;

/** 物品由原生容器移动；不从脚本直接向玩家发放。 */
public final class WorkshopAssistantBlock extends BaseEntityBlock {
    public static final MapCodec<WorkshopAssistantBlock> CODEC = simpleCodec(WorkshopAssistantBlock::new);
    public WorkshopAssistantBlock() { this(BlockBehaviour.Properties.of().strength(-1.0f, 3600000.0f).pushReaction(PushReaction.BLOCK)); }
    public WorkshopAssistantBlock(BlockBehaviour.Properties properties) { super(properties); }
    @Override protected MapCodec<? extends BaseEntityBlock> codec() { return CODEC; }
    @Override protected RenderShape getRenderShape(BlockState state) { return RenderShape.MODEL; }
    @Override public BlockEntity newBlockEntity(BlockPos p, BlockState state) { return new WorkshopAssistantBlockEntity(p, state); }
    @Override public <T extends BlockEntity> BlockEntityTicker<T> getTicker(Level level, BlockState state, BlockEntityType<T> type) {
        return level.isClientSide ? null : createTickerHelper(type, RegionMod.WORKSHOP_ASSISTANT_ENTITY.get(), WorkshopAssistantBlockEntity::tick);
    }
    @Override public void setPlacedBy(Level level, BlockPos pos, BlockState state, LivingEntity placer, ItemStack stack) {
        if (level.isClientSide || !(placer instanceof ServerPlayer p)) return;
        if (!(level.getBlockEntity(pos) instanceof WorkshopAssistantBlockEntity be)) {
            p.displayClientMessage(Component.literal("助手实体不可核，原地状态待核；请联系管理员，未自动退还物品。"), false);
            return;
        }
        UUID instance = UUID.randomUUID();
        if (!be.initialize(p.getUUID(), instance)) {
            p.displayClientMessage(Component.literal("助手初始化失败，原地状态待核；请联系管理员，未自动退还物品。"), false);
            return;
        }
        if (!WorkshopAssistantAccess.register(p, pos, instance))
            p.displayClientMessage(Component.literal("助手登记未确认，原地状态待核；请联系管理员处理，未自动退还物品。"), false);
    }
    @Override protected InteractionResult useWithoutItem(BlockState state, Level level, BlockPos pos, Player player, BlockHitResult hit) {
        if (level.isClientSide) return InteractionResult.SUCCESS;
        if (!(player instanceof ServerPlayer p) || !(level.getBlockEntity(pos) instanceof WorkshopAssistantBlockEntity be) ||
            !WorkshopAssistantAccess.allowed(p, pos, be.owner())) return InteractionResult.FAIL;
        if (player.isShiftKeyDown()) {
            if (!WorkshopAssistantAccess.running(p.serverLevel(), pos, be.owner())) {
                p.displayClientMessage(Component.literal("助手名额或工作资格不足，可取回原有物品。"), false);
                return InteractionResult.CONSUME;
            }
            boolean upgraded = be.upgradeFromInput();
            p.displayClientMessage(Component.literal(upgraded ? "助手升级成功。" : "升级未完成：请将所需铜、铁或金锭放入升级槽。"), false);
            return InteractionResult.CONSUME;
        }
        p.openMenu(new SimpleMenuProvider((id, inv, ignored) -> new WorkshopAssistantMenu(id, inv, be, p,
            () -> WorkshopAssistantAccess.allowed(p, pos, be.owner())), Component.literal("工坊助手")));
        p.displayClientMessage(Component.literal("助手：" + kindName(be.kind()) + "，等级 " + be.assistantLevel() + "；每批消耗1烈焰粉，产出16件；仅本人在线、领地有效且区块加载时工作。"), false);
        if (be.assistantLevel() < WorkshopAssistantRules.MAX_LEVEL) {
            var cost = WorkshopAssistantRules.upgradeCost(be.assistantLevel());
            p.displayClientMessage(Component.literal("下一级需要 " + cost.itemId() + " × " + cost.count() + "。"), false);
        }
        p.displayClientMessage(Component.literal("槽1燃料、槽2升级材料、其余产物；双手空潜行右键升级，木棍换种，空仓持铁镐右键两次开始搬迁。"), false);
        return InteractionResult.CONSUME;
    }
    @Override protected ItemInteractionResult useItemOn(ItemStack held, BlockState state, Level level, BlockPos pos,
            Player player, InteractionHand hand, BlockHitResult hit) {
        if (player.isShiftKeyDown() || !(held.is(Items.STICK) || held.is(Items.IRON_PICKAXE))) return ItemInteractionResult.PASS_TO_DEFAULT_BLOCK_INTERACTION;
        if (level.isClientSide) return ItemInteractionResult.SUCCESS;
        if (!(player instanceof ServerPlayer p)) return ItemInteractionResult.FAIL;
        if (held.is(Items.IRON_PICKAXE)) { WorkshopAssistantMove.request(p,pos); return ItemInteractionResult.CONSUME; }
        if (!(level.getBlockEntity(pos) instanceof WorkshopAssistantBlockEntity be) ||
            !WorkshopAssistantAccess.allowed(p, pos, be.owner())) return ItemInteractionResult.FAIL;
        if (held.is(Items.STICK)) {
            if (!WorkshopAssistantAccess.running(p.serverLevel(), pos, be.owner())) {
                p.displayClientMessage(Component.literal("助手名额或工作资格不足，可取回原有物品。"), false);
                return ItemInteractionResult.CONSUME;
            }
            p.displayClientMessage(Component.literal(be.cycleKind() ? "助手种类：" + kindName(be.kind()) : "请先取空产物，再切换种类。"), false);
        }
        return ItemInteractionResult.CONSUME;
    }
    private static String kindName(WorkshopAssistantRules.Kind kind) {
        if (kind == null) return "未知";
        return switch (kind) { case STONE -> "石材"; case FARMING -> "农业"; case FORESTRY -> "林业"; case BASIC_ORE -> "基础矿物"; case ANIMAL -> "动物资源"; };
    }
}
