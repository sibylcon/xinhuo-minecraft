package cn.xinhuo.region.mixin;

import net.minecraft.world.entity.player.Player;
import net.minecraft.world.inventory.Slot;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;
import twilightforest.inventory.UncraftingMenu;
import twilightforest.inventory.slot.UncraftingSlot;

/** Recheck the existing Twilight cost guard on each repeated quick-move for these two inputs. */
@Mixin(value=UncraftingMenu.class,remap=false)
public abstract class MasonryUncraftQuickMoveMixin {
    @Inject(method="quickMoveStack",at=@At("HEAD"),cancellable=true,require=1,allow=1)
    private void xinhuo$recheck(Player player,int index,CallbackInfoReturnable<ItemStack> cir) {
        UncraftingMenu menu=(UncraftingMenu)(Object)this;
        if(index<0 || index>=menu.slots.size()) return;
        ItemStack input=menu.tinkerInput.getItem(0);
        if(!input.is(Items.STONE_BRICK_STAIRS) && !input.is(Items.DEEPSLATE_BRICK_STAIRS)) return;
        Slot slot=menu.getSlot(index);
        if(slot instanceof UncraftingSlot && !slot.mayPickup(player)) cir.setReturnValue(ItemStack.EMPTY);
    }
}
