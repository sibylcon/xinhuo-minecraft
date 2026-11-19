package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.ForestryBridge;
import com.llamalad7.mixinextras.injector.wrapmethod.WrapMethod;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.level.ServerPlayerGameMode;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Block;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.level.block.state.BlockState;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(ServerPlayerGameMode.class)
public abstract class ForestryPlayerMixin {
    @Shadow @Final protected ServerPlayer player;
    @WrapMethod(method = "destroyBlock")
    private boolean forestry$wrap(BlockPos pos, Operation<Boolean> original) {
        var c = ForestryBridge.begin(player, pos);
        try { return original.call(pos); } finally { ForestryBridge.end(c); }
    }
    @WrapOperation(method = "destroyBlock", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/level/block/Block;playerDestroy(Lnet/minecraft/world/level/Level;Lnet/minecraft/world/entity/player/Player;Lnet/minecraft/core/BlockPos;Lnet/minecraft/world/level/block/state/BlockState;Lnet/minecraft/world/level/block/entity/BlockEntity;Lnet/minecraft/world/item/ItemStack;)V"))
    private void forestry$direct(Block block, Level level, Player who, BlockPos pos, BlockState state, BlockEntity be, ItemStack tool, Operation<Void> original) {
        var c = ForestryBridge.current();
        if (c != null) c.direct = true;
        try { original.call(block, level, who, pos, state, be, tool); ForestryBridge.removed(c); }
        finally { if (c != null) c.direct = false; }
    }
}
