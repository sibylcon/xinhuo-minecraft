package cn.xinhuo.region.mixin;
import cn.xinhuo.compat.DragonArsAccess;
import com.hollingsworth.arsnouveau.api.spell.*;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(value=SpellResolver.class, remap=false)
public abstract class DragonArsResolverMixin {
    @WrapOperation(method="onCast", at=@At(value="INVOKE", target="Lcom/hollingsworth/arsnouveau/api/spell/AbstractCastMethod;onCast(Lnet/minecraft/world/item/ItemStack;Lnet/minecraft/world/entity/LivingEntity;Lnet/minecraft/world/level/Level;Lcom/hollingsworth/arsnouveau/api/spell/SpellStats;Lcom/hollingsworth/arsnouveau/api/spell/SpellContext;Lcom/hollingsworth/arsnouveau/api/spell/SpellResolver;)Lcom/hollingsworth/arsnouveau/api/spell/CastResolveType;"), require=1, remap=false)
    private CastResolveType xinhuo$launch(AbstractCastMethod method, ItemStack stack, LivingEntity caster, Level level, SpellStats stats, SpellContext context, SpellResolver resolver, Operation<CastResolveType> original) {
        var old = DragonArsAccess.enterLaunch(resolver == (Object)this && method == resolver.castType ? resolver : null, stack, caster, level, context);
        try { return original.call(method, stack, caster, level, stats, context, resolver); } finally { DragonArsAccess.exitLaunch(old); }
    }
}
