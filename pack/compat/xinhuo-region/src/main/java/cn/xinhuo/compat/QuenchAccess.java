package cn.xinhuo.compat;

import java.util.function.BiConsumer;
import net.minecraft.core.Holder;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.ai.attributes.Attribute;
import net.minecraft.world.entity.ai.attributes.AttributeModifier;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.enchantment.Enchantment;
import net.minecraft.world.item.enchantment.EnchantmentEffectComponents;
import net.minecraft.world.item.enchantment.effects.EnchantmentAttributeEffect;
import org.apache.commons.lang3.mutable.MutableFloat;

/** Derives own enchantment effects from the existing data, never rewrites the stack. */
public final class QuenchAccess {
    private static final ResourceLocation ARMOR = ResourceLocation.parse("liandong:quench_armor");
    private static final ResourceLocation WEAPON = ResourceLocation.parse("liandong:quench_weapon");
    private QuenchAccess() {}

    public static AttributeModifier armorModifier(ServerPlayer player, ItemStack stack, EquipmentSlot slot,
                                                   Holder<Attribute> attribute, AttributeModifier original) {
        if (!EquipmentAbilityAccess.realPlayer(player)) return original;
        if (!original.id().getNamespace().equals("liandong") || !original.id().getPath().startsWith("enchantment.quench_armor/")) return original;
        var holder = player.registryAccess().registryOrThrow(Registries.ENCHANTMENT)
            .getHolderOrThrow(ResourceKey.create(Registries.ENCHANTMENT, ARMOR));
        int level = Math.min(stack.getEnchantments().getLevel(holder), CombatRules.quenchLimit(player));
        for (EnchantmentAttributeEffect effect : holder.value().getEffects(EnchantmentEffectComponents.ATTRIBUTES)) {
            AttributeModifier effective = effect.getModifier(level, slot);
            if (effective.id().equals(original.id()) && effect.attribute().equals(attribute)) return effective;
        }
        return original;
    }
    public static void modifiers(ServerPlayer player, ItemStack stack, EquipmentSlot slot,
                                 BiConsumer<Holder<Attribute>, AttributeModifier> consumer) {
        stack.forEachModifier(slot, (attribute, modifier) -> consumer.accept(attribute, armorModifier(player, stack, slot, attribute, modifier)));
    }

    /** Stage changes while wearing the same stack do not trigger vanilla equipment changes. */
    public static void reconcileArmor(ServerPlayer player) {
        if (!EquipmentAbilityAccess.realPlayer(player)) return;
        var holder = player.registryAccess().registryOrThrow(Registries.ENCHANTMENT)
            .getHolderOrThrow(ResourceKey.create(Registries.ENCHANTMENT, ARMOR));
        for (EquipmentSlot slot : new EquipmentSlot[] {EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET}) {
            ItemStack stack = player.getItemBySlot(slot);
            int level = stack.isEmpty() ? 0 : Math.min(stack.getEnchantments().getLevel(holder), CombatRules.quenchLimit(player));
            for (EnchantmentAttributeEffect effect : holder.value().getEffects(EnchantmentEffectComponents.ATTRIBUTES)) {
                AttributeModifier effective = effect.getModifier(level, slot);
                var instance = player.getAttribute(effect.attribute());
                if (instance == null) continue;
                AttributeModifier current = instance.getModifier(effective.id());
                // Do not grant a modifier before vanilla has equipped this item.
                if (current == null) continue;
                // Also clear our stale source during a same-tick unequip or swap to unenchanted armor.
                if (level == 0) instance.removeModifier(effective.id());
                else if (!current.equals(effective)) {
                    instance.removeModifier(effective.id());
                    instance.addTransientModifier(effective);
                }
            }
        }
    }
    public static void damage(Enchantment enchantment, ServerLevel level, int strength, ItemStack stack,
                              Entity target, DamageSource source, MutableFloat damage) {
        if (source.getEntity() instanceof ServerPlayer player
            && EquipmentAbilityAccess.realPlayer(player)
            && WEAPON.equals(level.registryAccess().registryOrThrow(Registries.ENCHANTMENT).getKey(enchantment))) {
            strength = Math.min(strength, CombatRules.quenchLimit(player));
        }
        enchantment.modifyDamage(level, strength, stack, target, source, damage);
    }
}
