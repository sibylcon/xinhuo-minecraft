package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.CombatRules;
import com.llamalad7.mixinextras.sugar.Local;
import dev.shadowsoffire.apotheosis.socket.gem.cutting.GemCuttingMenu;
import dev.shadowsoffire.apotheosis.socket.gem.cutting.GemCuttingRecipe;
import dev.shadowsoffire.apotheosis.socket.gem.cutting.PurityUpgradeRecipe;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = GemCuttingMenu.class, remap = false)
public abstract class GemCuttingStageMixin {
    // The matching recipe is selected, but neither output nor inputs have been changed yet.
    @Inject(method = "clickMenuButton", at = @At(value = "INVOKE", target = "Ldev/shadowsoffire/apotheosis/socket/gem/cutting/GemCuttingRecipe;assemble(Lnet/minecraft/world/item/crafting/RecipeInput;Lnet/minecraft/core/HolderLookup$Provider;)Lnet/minecraft/world/item/ItemStack;", remap = false), cancellable = true, remap = false)
    private void xinhuo$upgrade(Player player, int button, CallbackInfoReturnable<Boolean> result,
                                @Local GemCuttingRecipe recipe) {
        if (player instanceof ServerPlayer server && recipe instanceof PurityUpgradeRecipe upgrade
            && !CombatRules.mayUpgradeGem(server, upgrade.purity().ordinal())) {
            server.displayClientMessage(Component.literal("当前文明阶还不能进行这一级宝石切割；晋升后可继续。材料未消耗。"), true);
            result.setReturnValue(false);
        }
    }
}
