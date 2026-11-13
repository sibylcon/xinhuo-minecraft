package cn.xinhuo.region.mixin;

import cn.xinhuo.region.RegionRules;
import dev.shadowsoffire.apotheosis.loot.modifiers.ContextualLootModifier;
import dev.shadowsoffire.apotheosis.tiers.GenContext;
import it.unimi.dsi.fastutil.objects.ObjectArrayList;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.level.storage.loot.LootContext;
import net.minecraft.world.level.storage.loot.parameters.LootContextParams;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Redirect;

@Mixin(value = ContextualLootModifier.class, remap = false)
public abstract class LootMixin {
    @Redirect(method = "doApply(Lit/unimi/dsi/fastutil/objects/ObjectArrayList;Lnet/minecraft/world/level/storage/loot/LootContext;)Lit/unimi/dsi/fastutil/objects/ObjectArrayList;", at = @At(value = "INVOKE", target = "Ldev/shadowsoffire/apotheosis/tiers/GenContext;forLoot(Lnet/minecraft/world/level/storage/loot/LootContext;)Ldev/shadowsoffire/apotheosis/tiers/GenContext;"), require = 1)
    private GenContext xinhuo$loot(LootContext loot, ObjectArrayList<ItemStack> items, LootContext originalLoot) {
        GenContext original = GenContext.forLoot(loot);
        Entity entity = loot.getParamOrNull(LootContextParams.THIS_ENTITY);
        if (!(entity instanceof Mob mob) || !mob.isDeadOrDying() || loot.getParamOrNull(LootContextParams.DAMAGE_SOURCE) == null) return original;
        return RegionRules.context(original, entity);
    }
}
