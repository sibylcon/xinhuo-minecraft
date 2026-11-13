package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.EquipmentAccess;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.item.ArmorItem;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.gen.Invoker;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(targets = "net.minecraft.world.inventory.ArmorSlot", remap = false)
public abstract class ArmorSlotAccessMixin {
    @Shadow @Final private LivingEntity owner;

    @Inject(method = "mayPlace", at = @At("HEAD"), cancellable = true, remap = false)
    private void xinhuo$mayPlace(ItemStack stack, CallbackInfoReturnable<Boolean> result) {
        if (owner instanceof ServerPlayer player && !EquipmentAccess.mayEquip(player, stack)) {
            result.setReturnValue(false);
        }
    }

    @Mixin(value = ArmorItem.class, remap = false)
    public static abstract class ArmorDispenseMixin {
        @Redirect(method = "dispenseArmor", at = @At(value = "INVOKE",
            target = "Lnet/minecraft/world/item/ItemStack;canEquip(Lnet/minecraft/world/entity/EquipmentSlot;Lnet/minecraft/world/entity/LivingEntity;)Z"), require = 1, remap = false)
        private static boolean xinhuo$dispenseAllowed(ItemStack stack, EquipmentSlot slot, LivingEntity target) {
            return stack.canEquip(slot, target)
                && (!(target instanceof ServerPlayer player) || EquipmentAccess.mayEquip(player, stack));
        }
    }

    @Mixin(value = LivingEntity.class, remap = false)
    public interface EquipmentChangesInvoker {
        @Invoker(value = "detectEquipmentUpdates", remap = false)
        void xinhuo$detectEquipmentUpdates();
    }
}
