package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.QuenchAccess;
import java.util.function.BiConsumer;
import net.minecraft.core.Holder;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.ai.attributes.Attribute;
import net.minecraft.world.entity.ai.attributes.AttributeModifier;
import net.minecraft.world.item.ItemStack;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = LivingEntity.class, remap = false)
public abstract class QuenchArmorMixin {
    @Redirect(method = "collectEquipmentChanges", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/item/ItemStack;forEachModifier(Lnet/minecraft/world/entity/EquipmentSlot;Ljava/util/function/BiConsumer;)V"), require = 2, remap = false)
    private void xinhuo$armor(ItemStack stack, EquipmentSlot slot, BiConsumer<Holder<Attribute>, AttributeModifier> consumer) {
        if ((Object) this instanceof ServerPlayer player) QuenchAccess.modifiers(player, stack, slot, consumer);
        else stack.forEachModifier(slot, consumer);
    }
    @Inject(method = "getArmorValue", at = @At("HEAD"), remap = false)
    private void xinhuo$currentArmor(CallbackInfoReturnable<Integer> result) {
        if ((Object) this instanceof ServerPlayer player) QuenchAccess.reconcileArmor(player);
    }
}
