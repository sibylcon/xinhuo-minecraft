package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.MekaDefenseAccess;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import java.util.function.LongSupplier;
import mekanism.common.item.gear.ItemMekaSuitArmor;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Coerce;

/** One wearer budget for module and ordinary absorption, before native energy computation. */
@Mixin(value = ItemMekaSuitArmor.class, remap = false)
public abstract class MekaSuitBossMixin {
    @WrapOperation(method = "getDamageAbsorbed", at = @At(value = "INVOKE",
        target = "Lmekanism/common/item/gear/ItemMekaSuitArmor;absorbDamage(Lmekanism/common/item/gear/ItemMekaSuitArmor$EnergyUsageInfo;FFFLjava/util/function/LongSupplier;)F"),
        require = 2, remap = false)
    private static float xinhuo$defenseBudget(@Coerce Object usage, float amount, float ratio, float already,
        LongSupplier nativeCost, Operation<Float> original, Player player, DamageSource source, float damage) {
        // EnergyUsageInfo is not public. ModifyArgs generates an external Args class that
        // illegally references it; the operation bridge keeps its cast in ItemMekaSuitArmor.
        long floor = MekaDefenseAccess.energyCostFloor(player);
        LongSupplier cost = floor > 0 ? () -> Math.max(nativeCost.getAsLong(), floor) : nativeCost;
        return original.call(usage, amount, MekaDefenseAccess.allowance(player, source, ratio, already), already, cost);
    }
}
