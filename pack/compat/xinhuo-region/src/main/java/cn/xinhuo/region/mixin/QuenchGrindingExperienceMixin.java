package cn.xinhuo.region.mixin;

import net.minecraft.core.Holder;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.tags.TagKey;
import net.minecraft.world.item.enchantment.Enchantment;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;
import plus.dragons.createenchantmentindustry.common.kinetics.grindstone.GrindstoneHelper;

@Mixin(targets = "net.minecraft.world.inventory.GrindstoneMenu$4", remap = false)
public abstract class QuenchGrindingExperienceMixin {
    @Unique private static final ResourceKey<Enchantment> XINHUO_WEAPON = ResourceKey.create(Registries.ENCHANTMENT, ResourceLocation.parse("liandong:quench_weapon"));
    @Unique private static final ResourceKey<Enchantment> XINHUO_ARMOR = ResourceKey.create(Registries.ENCHANTMENT, ResourceLocation.parse("liandong:quench_armor"));

    @Redirect(method = "getExperienceFromItem", at = @At(value = "INVOKE", target = "Lnet/minecraft/core/Holder;is(Lnet/minecraft/tags/TagKey;)Z"), require = 1, allow = 1)
    private boolean xinhuo$excludeQuench(Holder<Enchantment> holder, TagKey<Enchantment> tag) {
        return holder.is(tag) || holder.is(XINHUO_WEAPON) || holder.is(XINHUO_ARMOR);
    }

    @Mixin(value = GrindstoneHelper.class, remap = false)
    public abstract static class Mechanical {
        @Unique private static final ResourceKey<Enchantment> XINHUO_WEAPON = ResourceKey.create(Registries.ENCHANTMENT, ResourceLocation.parse("liandong:quench_weapon"));
        @Unique private static final ResourceKey<Enchantment> XINHUO_ARMOR = ResourceKey.create(Registries.ENCHANTMENT, ResourceLocation.parse("liandong:quench_armor"));

        @Redirect(method = "getExperienceFromItem", at = @At(value = "INVOKE", target = "Lnet/minecraft/core/Holder;is(Lnet/minecraft/tags/TagKey;)Z"), require = 1, allow = 1)
        private static boolean xinhuo$excludeQuench(Holder<Enchantment> holder, TagKey<Enchantment> tag) {
            return holder.is(tag) || holder.is(XINHUO_WEAPON) || holder.is(XINHUO_ARMOR);
        }
    }
}
