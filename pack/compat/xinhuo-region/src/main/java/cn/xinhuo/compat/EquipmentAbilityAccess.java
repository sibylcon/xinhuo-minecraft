package cn.xinhuo.compat;

import java.util.HashSet;
import java.util.Set;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.EquipmentSlot;
import net.minecraft.world.entity.ai.attributes.AttributeInstance;
import net.minecraft.world.entity.ai.attributes.AttributeModifier;
import net.minecraft.world.item.ItemStack;

/** Effective intrinsic armor/power qualification, without moving or rewriting equipment. */
public final class EquipmentAbilityAccess {
    private static final EquipmentSlot[] SLOTS = {EquipmentSlot.HEAD, EquipmentSlot.CHEST, EquipmentSlot.LEGS, EquipmentSlot.FEET};
    private static final Set<String> ATTRIBUTES = Set.of("minecraft:generic.armor", "minecraft:generic.armor_toughness",
        "minecraft:generic.knockback_resistance", "irons_spellbooks:spell_power", "irons_spellbooks:fire_spell_power");
    private EquipmentAbilityAccess() {}

    public static boolean realPlayer(ServerPlayer player) {
        return player != null && ProtectionReservations.real(player) && player.server != null
            && player.server.getPlayerList().getPlayer(player.getUUID()) == player;
    }

    /** Match item + actual armor slot + native attribute/modifier id/amount/operation, not an ID prefix. */
    static Set<AttributeModifier> blocked(ServerPlayer player, AttributeInstance instance) {
        if (!realPlayer(player)
            || !ATTRIBUTES.contains(BuiltInRegistries.ATTRIBUTE.getKey(instance.getAttribute().value()).toString())) return Set.of();
        int stage = CombatRules.stage(player);
        Set<AttributeModifier> blocked = new HashSet<>();
        for (var slot : SLOTS) {
            ItemStack stack = player.getItemBySlot(slot);
            if (stack.isEmpty()) continue;
            int required = CombatRules.equipmentStage(BuiltInRegistries.ITEM.getKey(stack.getItem()));
            if (required < 0 || stage >= required) continue;
            // Defaults identify the verified innate contribution. Components, gems, enchants and
            // arbitrary positive modifiers never become targets just because the item is audited.
            stack.getItem().getDefaultAttributeModifiers().forEach(slot, (attribute, modifier) -> {
                if (attribute.equals(instance.getAttribute()) && modifier.amount() > 0
                    && modifier.equals(instance.getModifier(modifier.id()))) blocked.add(modifier);
            });
        }
        return blocked;
    }

    /** Vanilla operation order. Attribute reads already reduced by another view stay reduced. */
    static double calculate(AttributeInstance instance, Set<AttributeModifier> excluded) {
        double added = instance.getBaseValue();
        for (var m : instance.getModifiers())
            if (!excluded.contains(m) && m.operation() == AttributeModifier.Operation.ADD_VALUE) added += m.amount();
        double total = added;
        for (var m : instance.getModifiers())
            if (!excluded.contains(m) && m.operation() == AttributeModifier.Operation.ADD_MULTIPLIED_BASE) total += added * m.amount();
        for (var m : instance.getModifiers())
            if (!excluded.contains(m) && m.operation() == AttributeModifier.Operation.ADD_MULTIPLIED_TOTAL) total *= 1 + m.amount();
        return instance.getAttribute().value().sanitizeValue(total);
    }

    static double effective(ServerPlayer player, AttributeInstance instance, double nativeValue) {
        var blocked = blocked(player, instance);
        if (blocked.isEmpty()) return nativeValue;
        double excess = Math.max(0, calculate(instance, Set.of()) - calculate(instance, blocked));
        return Math.min(nativeValue, instance.getAttribute().value().sanitizeValue(nativeValue - excess));
    }
}
