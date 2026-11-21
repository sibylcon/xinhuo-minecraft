package cn.xinhuo.region;

import net.minecraft.core.component.DataComponents;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.Tag;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.item.BlockItem;
import net.minecraft.world.item.component.CustomData;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.TooltipFlag;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.UUID;
import java.util.WeakHashMap;
import net.minecraft.world.item.context.BlockPlaceContext;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.GameRules;

/** 放置前校验本人领地和名额；不接受携带方块实体数据的物品。 */
public final class WorkshopAssistantItem extends BlockItem {
    public WorkshopAssistantItem(Block block, Properties properties) { super(block, properties); }
    @Override public void appendHoverText(ItemStack stack, TooltipContext context, List<Component> lines, TooltipFlag flag) {
        super.appendHoverText(stack, context, lines, flag);
        lines.add(Component.literal("§e[工坊] 空仓潜行右键收起；等级与火种随行。"));
    }
    @Override public InteractionResult place(BlockPlaceContext context) {
        var player = context.getPlayer();
        if (!context.getLevel().isClientSide) {
            if (player != null) pendingPacked.remove(player.getUUID());
            var packed = packedState(context.getItemInHand());
            if (!(player instanceof ServerPlayer p) || context.getLevel().getGameRules().getBoolean(GameRules.RULE_DOBLOCKDROPS)==false ||
                    !WorkshopAssistantAccess.mayPlace(p, context.getClickedPos())) {
                if (player != null) player.displayClientMessage(Component.literal("§7[低语] 你的领地还没有空出炉位。"), false);
                return InteractionResult.FAIL;
            }
            if (packed != null) {
                if (!packed.getUUID("owner").equals(p.getUUID())) {
                    p.displayClientMessage(Component.literal("§7[低语] 这台工坊助手刻着别家的炉印，只有原主能启用。"), false);
                    return InteractionResult.FAIL;
                }
                pendingPacked.put(p.getUUID(), packed);
            }
        }
        try {
            return super.place(context);
        } finally {
            if (!context.getLevel().isClientSide && player != null) pendingPacked.remove(player.getUUID());
        }
    }
    private static final Map<UUID,CompoundTag> pendingPacked=new WeakHashMap<>();
    static CompoundTag takePackedState(UUID owner) {
        CompoundTag value=pendingPacked.get(owner);
        pendingPacked.remove(owner);
        return value;
    }
    private static CompoundTag packedState(ItemStack stack) {
        CustomData data=stack.get(DataComponents.CUSTOM_DATA);
        if(data==null) return null;
        CompoundTag root=data.copyTag();
        if(!root.getAllKeys().equals(Set.of("owner","instance","kind","level")) || !root.hasUUID("owner") ||
           !root.hasUUID("instance") || !root.contains("kind", Tag.TAG_STRING) || !root.contains("level", Tag.TAG_INT))
            return null;
        return root;
    }
}
