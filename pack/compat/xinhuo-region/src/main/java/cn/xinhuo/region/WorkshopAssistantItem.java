package cn.xinhuo.region;

import net.minecraft.core.component.DataComponents;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.TooltipFlag;
import java.util.List;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.GameRules;

/** 放置前校验本人领地和名额；不接受携带方块实体数据的物品。 */
public final class WorkshopAssistantItem extends BlockItem {
    public WorkshopAssistantItem(Block block, Properties properties) { super(block, properties); }
    @Override public void appendHoverText(ItemStack stack, TooltipContext context, List<Component> lines, TooltipFlag flag) {
        super.appendHoverText(stack, context, lines, flag);
        lines.add(Component.literal("§e空仓后持铁镐右键两次，可在同维度附近搬迁；设备持续占用名额。"));
    }
    @Override public InteractionResult place(BlockPlaceContext context) {
        if (!context.getLevel().isClientSide) {
            if (!(context.getPlayer() instanceof ServerPlayer p) || !context.getLevel().getGameRules().getBoolean(GameRules.RULE_DOBLOCKDROPS) || context.getItemInHand().has(DataComponents.BLOCK_ENTITY_DATA) ||
                    !WorkshopAssistantAccess.mayPlace(p, context.getClickedPos())) {
                if (context.getPlayer() != null) context.getPlayer().displayClientMessage(Component.literal("只能在本人领地放置，且需要可用助手名额。"), false);
                return InteractionResult.FAIL;
            }
        }
        return super.place(context);
    }
}
