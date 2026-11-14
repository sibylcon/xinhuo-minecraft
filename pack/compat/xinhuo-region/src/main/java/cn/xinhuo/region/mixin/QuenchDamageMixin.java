package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.QuenchAccess;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.enchantment.Enchantment;
import net.minecraft.world.item.enchantment.EnchantmentHelper;
import org.apache.commons.lang3.mutable.MutableFloat;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

@Mixin(value = EnchantmentHelper.class, remap = false)
public abstract class QuenchDamageMixin {
    // Locked MC/NeoForge version: keep the original enchantment ordering and mutable damage.
    @Redirect(method = "lambda$modifyDamage$6", at = @At(value = "INVOKE", target = "Lnet/minecraft/world/item/enchantment/Enchantment;modifyDamage(Lnet/minecraft/server/level/ServerLevel;ILnet/minecraft/world/item/ItemStack;Lnet/minecraft/world/entity/Entity;Lnet/minecraft/world/damagesource/DamageSource;Lorg/apache/commons/lang3/mutable/MutableFloat;)V"), require = 1, remap = false)
    private static void xinhuo$quench(Enchantment enchantment, ServerLevel level, int strength, ItemStack stack, Entity target, DamageSource source, MutableFloat damage) {
        QuenchAccess.damage(enchantment, level, strength, stack, target, source, damage);
    }
}
