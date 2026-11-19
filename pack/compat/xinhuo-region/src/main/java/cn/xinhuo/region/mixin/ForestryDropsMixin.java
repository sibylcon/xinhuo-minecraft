package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.ForestryBridge;
import java.util.List;
import net.minecraft.world.entity.item.ItemEntity;
import net.neoforged.neoforge.common.CommonHooks;
import net.neoforged.neoforge.event.level.BlockDropsEvent;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

@Mixin(value = CommonHooks.class, remap = false)
public abstract class ForestryDropsMixin {
    @Redirect(method = "handleBlockDrops", at = @At(value = "INVOKE", target = "Lnet/neoforged/neoforge/event/level/BlockDropsEvent;getDrops()Ljava/util/List;", remap = false), remap = false)
    private static List<ItemEntity> forestry$drops(BlockDropsEvent event) {
        return ForestryBridge.drops(event);
    }
}
