package cn.xinhuo.region.mixin;

import mekanism.common.item.gear.ItemMekaSuitArmor;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.boss.enderdragon.EnderDragon;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.ModifyArgs;
import org.spongepowered.asm.mixin.injection.invoke.arg.Args;

/** Bound only identifiable dragon-attributed hits, before Mekanism computes energy use. */
@Mixin(value = ItemMekaSuitArmor.class, remap = false)
public abstract class MekaSuitBossMixin {
    @ModifyArgs(method = "getDamageAbsorbed", at = @At(value = "INVOKE",
        target = "Lmekanism/common/item/gear/ItemMekaSuitArmor;absorbDamage(Lmekanism/common/item/gear/ItemMekaSuitArmor$EnergyUsageInfo;FFFLjava/util/function/LongSupplier;)F"),
        require = 2, remap = false)
    private static void xinhuo$dragonBudget(Args args, Player player, DamageSource source, float damage) {
        if (!(source.getEntity() instanceof EnderDragon)) return;
        float ratio = args.get(2);
        float already = args.get(3);
        args.set(2, Math.min(ratio, Math.max(0.0F, 0.60F - already)));
    }
}
