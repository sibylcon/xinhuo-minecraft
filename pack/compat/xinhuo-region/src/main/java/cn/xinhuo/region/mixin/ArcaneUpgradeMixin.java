package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.IronCombatAccess;
import io.redspace.ironsspellbooks.gui.arcane_anvil.ArcaneAnvilMenu;
import net.minecraft.world.entity.player.Inventory;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.ContainerLevelAccess;
import net.minecraft.world.inventory.ItemCombinerMenu;
import net.minecraft.world.inventory.MenuType;
import net.minecraft.world.inventory.ResultContainer;
import net.minecraft.world.Container;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = ArcaneAnvilMenu.class, remap = false)
public abstract class ArcaneUpgradeMixin extends ItemCombinerMenu {
    protected ArcaneUpgradeMixin(MenuType<?> type, int id, Inventory inventory, ContainerLevelAccess access) { super(type, id, inventory, access); }
    @Inject(method = "mayPickup", at = @At("HEAD"), cancellable = true, remap = false)
    private void xinhuo$take(Player player, boolean present, CallbackInfoReturnable<Boolean> result) {
        if (!IronCombatAccess.mayTakeUpgrade(player, inputSlots.getItem(0), inputSlots.getItem(1), resultSlots.getItem(0))) result.setReturnValue(false);
    }
    @Mixin(value = ItemCombinerMenu.class, remap = false)
    public static abstract class QuickMove {
        @Shadow @Final protected Container inputSlots;
        @Shadow @Final protected ResultContainer resultSlots;
        @Shadow public abstract int getResultSlot();
        @Inject(method = "quickMoveStack", at = @At("HEAD"), cancellable = true, remap = false)
        private void xinhuo$shift(Player player, int slot, CallbackInfoReturnable<ItemStack> result) {
            if ((Object) this instanceof ArcaneAnvilMenu && slot == getResultSlot()
                && !IronCombatAccess.mayTakeUpgrade(player, inputSlots.getItem(0), inputSlots.getItem(1), resultSlots.getItem(0))) result.setReturnValue(ItemStack.EMPTY);
        }
    }
}
