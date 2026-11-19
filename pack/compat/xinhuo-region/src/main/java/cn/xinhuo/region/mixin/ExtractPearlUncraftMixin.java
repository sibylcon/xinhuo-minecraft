package cn.xinhuo.region.mixin;

import dev.shadowsoffire.gateways.GatewayObjects;
import dev.shadowsoffire.gateways.item.GatePearlItem;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.Container;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.ClickType;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.crafting.Recipe;
import net.minecraft.world.item.crafting.CraftingRecipe;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import twilightforest.inventory.UncraftingMenu;
import twilightforest.item.recipe.UncraftingRecipe;

@Mixin(value = UncraftingMenu.class, remap = false)
public abstract class ExtractPearlUncraftMixin {
    @Shadow @Final private Level level;
    @Shadow @Final public Container tinkerInput;
    @Shadow public Recipe<?> storedGhostRecipe;
    @Shadow private static Recipe<?>[] getRecipesFor(ItemStack stack, Level level) { throw new AssertionError(); }

    @Unique
    private static ResourceLocation xinhuo$gatewayId(ItemStack stack) {
        if (!(stack.getItem() instanceof GatePearlItem)) return null;
        var holder = stack.get(GatewayObjects.GATEWAY_COMPONENT);
        if (holder == null || !holder.isBound()) return null;
        return holder.getId();
    }

    @Inject(method = "getRecipesFor(Lnet/minecraft/world/item/ItemStack;Lnet/minecraft/world/level/Level;)[Lnet/minecraft/world/item/crafting/Recipe;", at = @At("RETURN"), cancellable = true, require = 1)
    private static void xinhuo$filterPearlRecipes(ItemStack stack, Level level, CallbackInfoReturnable<Recipe<?>[]> cir) {
        if (!(stack.getItem() instanceof GatePearlItem)) return;
        try {
            ResourceLocation id = xinhuo$gatewayId(stack);
            if (id == null || "liandong:expedition_extract_second".equals(id.toString())) {
                cir.setReturnValue(new Recipe<?>[0]);
                return;
            }
            // Count all loaded forward crafting recipes, including recipes that
            // Twilight itself excludes from uncrafting (e.g. shapeless recipes).
            int forwardCount = 0;
            for (var entry : level.getRecipeManager().getRecipes()) {
                if (!(entry.value() instanceof CraftingRecipe recipe)) continue;
                ItemStack result = recipe.getResultItem(level.registryAccess());
                if (!(result.getItem() instanceof GatePearlItem)) continue;
                ResourceLocation resultId = xinhuo$gatewayId(result);
                if (resultId == null) { cir.setReturnValue(new Recipe<?>[0]); return; }
                if (id.equals(resultId) && ++forwardCount > 1) {
                    cir.setReturnValue(new Recipe<?>[0]); return;
                }
            }
            if (forwardCount != 1) { cir.setReturnValue(new Recipe<?>[0]); return; }
            Recipe<?> selected = null;
            for (Recipe<?> recipe : cir.getReturnValue()) {
                if (recipe instanceof UncraftingRecipe) continue;
                ItemStack result = recipe.getResultItem(level.registryAccess());
                if (id.equals(xinhuo$gatewayId(result))) {
                    // Identical pearls do not encode which of two recipes made them.
                    if (selected != null) { cir.setReturnValue(new Recipe<?>[0]); return; }
                    selected = recipe;
                }
            }
            cir.setReturnValue(selected == null ? new Recipe<?>[0] : new Recipe<?>[]{selected});
        } catch (RuntimeException ex) {
            cir.setReturnValue(new Recipe<?>[0]);
        }
    }

    @Unique
    private boolean xinhuo$validPearlAtTake() {
        ItemStack stack = this.tinkerInput.getItem(0);
        if (!(stack.getItem() instanceof GatePearlItem)) return true;
        try {
            Recipe<?>[] candidates = getRecipesFor(stack, this.level);
            return candidates.length == 1 && candidates[0] == this.storedGhostRecipe;
        } catch (RuntimeException ex) {
            return false;
        }
    }

    @Inject(method = "clicked", at = @At("HEAD"), cancellable = true, require = 1)
    private void xinhuo$checkPearlClick(int slot, int button, ClickType type, Player player, CallbackInfo ci) {
        // Slots 2–10 are ghost ingredients; 11–19 can be redirected to them by Twilight.
        if (((slot >= 1 && slot <= 19) || type == ClickType.PICKUP_ALL) && !xinhuo$validPearlAtTake()) ci.cancel();
    }

    @Inject(method = "quickMoveStack", at = @At("HEAD"), cancellable = true, require = 1)
    private void xinhuo$checkPearlQuickMove(Player player, int slot, CallbackInfoReturnable<ItemStack> cir) {
        if (slot >= 1 && slot <= 19 && !xinhuo$validPearlAtTake()) cir.setReturnValue(ItemStack.EMPTY);
    }
}
