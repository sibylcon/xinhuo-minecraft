package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.MekaDefenseAccess;
import java.util.function.LongSupplier;
import mekanism.common.item.gear.ItemMekaSuitArmor;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyArgs;
import org.spongepowered.asm.mixin.injection.invoke.arg.Args;

/** One wearer budget for module and ordinary absorption, before native energy computation. */
@Mixin(value = ItemMekaSuitArmor.class, remap = false)
public abstract class MekaSuitBossMixin {
    @ModifyArgs(method = "getDamageAbsorbed", at = @At(value = "INVOKE",
        target = "Lmekanism/common/item/gear/ItemMekaSuitArmor;absorbDamage(Lmekanism/common/item/gear/ItemMekaSuitArmor$EnergyUsageInfo;FFFLjava/util/function/LongSupplier;)F"),
        require = 2, remap = false)
    private static void xinhuo$defenseBudget(Args args, Player player, DamageSource source, float damage) {
        float ratio = args.get(2);
        float already = args.get(3);
        args.set(2, MekaDefenseAccess.allowance(player, source, ratio, already));
        long floor = MekaDefenseAccess.energyCostFloor(player);
        if (floor > 0) {
            LongSupplier nativeCost = args.get(4);
            args.set(4, (LongSupplier) () -> Math.max(nativeCost.getAsLong(), floor));
        }
    }
}
