package cn.xinhuo.region;

import com.mojang.serialization.MapCodec;
import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.tags.ItemTags;
import net.minecraft.tags.TagKey;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.ItemInteractionResult;
import net.minecraft.world.SimpleMenuProvider;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Item;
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
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.event.entity.player.PlayerInteractEvent;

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
            p.displayClientMessage(Component.literal("§7[低语] 炉位还没燃稳，稍候片刻再安放。"), false);
            return;
        }
        var packed = WorkshopAssistantItem.takePackedState(p.getUUID());
        WorkshopAssistantRules.Kind kind = null;
        int packedLevel = 0;
        if (packed != null) {
            try {
                kind = WorkshopAssistantRules.Kind.valueOf(packed.getString("kind"));
                packedLevel = packed.getInt("level");
                if (packedLevel < 1 || packedLevel > WorkshopAssistantRules.MAX_LEVEL) packed = null;
            } catch (RuntimeException invalid) { packed = null; }
        }
        UUID instance = packed == null || !packed.hasUUID("instance") ? UUID.randomUUID() : packed.getUUID("instance");
        if (packed != null ? !be.initializeMoved(p.getUUID(), instance, kind, packedLevel) : !be.initialize(p.getUUID(), instance)) {
            p.displayClientMessage(Component.literal("§7[低语] 助手尚未醒转，先取回物品再试。"), false);
            return;
        }
        if (!WorkshopAssistantAccess.register(p, pos, instance))
            p.displayClientMessage(Component.literal("§7[低语] 这里不是你的炉位，换个安稳角落吧。"), false);
    }
    @Override protected InteractionResult useWithoutItem(BlockState state, Level level, BlockPos pos, Player player, BlockHitResult hit) {
        if (level.isClientSide) return InteractionResult.SUCCESS;
        if (!(player instanceof ServerPlayer p) || !(level.getBlockEntity(pos) instanceof WorkshopAssistantBlockEntity be) ||
            !WorkshopAssistantAccess.allowed(p, pos, be.owner())) return InteractionResult.FAIL;
        if (player.isShiftKeyDown()) {
            if (be.emptyForRemoval()) return WorkshopAssistantMove.reclaim(p, pos, be);
            if (!WorkshopAssistantAccess.running(p.serverLevel(), pos, be.owner())) {
                p.displayClientMessage(Component.literal("§7[低语] 火候未至，先收好炉料再安置它。"), false);
                return InteractionResult.CONSUME;
            }
            boolean upgraded = be.upgradeFromInput();
            if (!upgraded && be.assistantLevel() < WorkshopAssistantRules.MAX_LEVEL) {
                var cost = WorkshopAssistantRules.upgradeCost(be.assistantLevel());
                p.displayClientMessage(Component.literal("§7[低语] 下一炉还需 ").append(
                    WorkshopAssistantRules.upgradeItem(cost).getDescription()).append(
                    Component.literal(" × " + cost.count() + "。")), false);
            } else if (upgraded) p.displayClientMessage(Component.literal("§e[工坊] 炉火升阶，齿轮转得更欢了。"), false);
            return InteractionResult.CONSUME;
        }
        p.openMenu(new SimpleMenuProvider((id, inv, ignored) -> new WorkshopAssistantMenu(id, inv, be, p,
            () -> WorkshopAssistantAccess.allowed(p, pos, be.owner())), Component.literal("§6工坊助手")));
        if (!WorkshopAssistantAccess.hasIntroSeen(p)) {
            p.displayClientMessage(Component.literal("§e[工坊] 前两格添火升炉，后方格子收成品。"), false);
            WorkshopAssistantAccess.markIntroSeen(p);
        }
        return InteractionResult.CONSUME;
    }
    private static final TagKey<Item> WRENCH_TAG = ItemTags.create(ResourceLocation.parse("c:tools/wrench"));
    private static final ResourceLocation CREATE_WRENCH = ResourceLocation.parse("create:wrench");

    private static boolean isWrench(ItemStack stack) {
        return !stack.isEmpty() && (stack.is(WRENCH_TAG) || CREATE_WRENCH.equals(BuiltInRegistries.ITEM.getKey(stack.getItem())));
    }

    @Override protected ItemInteractionResult useItemOn(ItemStack held, BlockState state, Level level, BlockPos pos,
            Player player, InteractionHand hand, BlockHitResult hit) {
        if (player.isShiftKeyDown() && (held.isEmpty() || isWrench(held))) {
            if (level.isClientSide) return ItemInteractionResult.SUCCESS;
            return useWithoutItem(state, level, pos, player, hit) == InteractionResult.FAIL
                ? ItemInteractionResult.FAIL : ItemInteractionResult.CONSUME;
        }
        if (player.isShiftKeyDown() || !(held.is(Items.STICK) || held.is(Items.IRON_PICKAXE)))
            return ItemInteractionResult.PASS_TO_DEFAULT_BLOCK_INTERACTION;
        if (level.isClientSide) return ItemInteractionResult.SUCCESS;
        if (!(player instanceof ServerPlayer p)) return ItemInteractionResult.FAIL;
        if (!(level.getBlockEntity(pos) instanceof WorkshopAssistantBlockEntity be) ||
            !WorkshopAssistantAccess.allowed(p, pos, be.owner())) return ItemInteractionResult.FAIL;
        if (held.is(Items.IRON_PICKAXE)) {
            if (be.emptyForRemoval()) {
                p.displayClientMessage(Component.literal("§e[工坊] 空手或持扳手潜行右键空炉，即可打包带走并保留等级。"), false);
            } else {
                p.displayClientMessage(Component.literal("§7[低语] 先收空炉料，再用空手或扳手潜行右键收炉。"), false);
            }
            return ItemInteractionResult.CONSUME;
        }
        if (held.is(Items.STICK)) {
            if (!WorkshopAssistantAccess.running(p.serverLevel(), pos, be.owner())) {
                p.displayClientMessage(Component.literal("§7[低语] 火候未至，先收空成品再换活计。"), false);
                return ItemInteractionResult.CONSUME;
            }
            p.displayClientMessage(Component.literal(be.cycleKind() ? "§e[工坊] 这一炉改做" + kindName(be.kind()) + "。"
                : "§7[低语] 先收空成品，木棒再点一下就好。"), false);
        }
        return ItemInteractionResult.CONSUME;
    }
    private static String kindName(WorkshopAssistantRules.Kind kind) {
        if (kind == null) return "未知";
        return switch (kind) { case STONE -> "石材"; case FARMING -> "农业"; case FORESTRY -> "林业"; case BASIC_ORE -> "基础矿物"; case ANIMAL -> "动物资源"; };
    }
    /** 潜行持扳手右键会被原版 ServerPlayerGameMode 跳过 useItemOn，改为通过 RightClickBlock 事件路由到同套收炉逻辑。 */
    static void registerSneakWrench() {
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST, WorkshopAssistantBlock::onSneakWrench);
    }
    private static void onSneakWrench(PlayerInteractEvent.RightClickBlock e) {
        if (!(e.getEntity() instanceof ServerPlayer p) || p instanceof FakePlayer
            || e.getHand() != InteractionHand.MAIN_HAND || !p.isShiftKeyDown()
            || !isWrench(e.getItemStack()) || !e.getLevel().hasChunkAt(e.getPos())) return;
        BlockState state = e.getLevel().getBlockState(e.getPos());
        if (!(state.getBlock() instanceof WorkshopAssistantBlock block)) return;
        e.setCanceled(true);
        InteractionResult result = block.useWithoutItem(state, e.getLevel(), e.getPos(), p, e.getHitVec());
        e.setCancellationResult(result == InteractionResult.FAIL ? InteractionResult.FAIL : InteractionResult.CONSUME);
    }
}
