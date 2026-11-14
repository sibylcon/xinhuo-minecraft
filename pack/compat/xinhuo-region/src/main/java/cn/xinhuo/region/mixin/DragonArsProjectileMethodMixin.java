package cn.xinhuo.region.mixin;
import cn.xinhuo.compat.DragonArsAccess;
import com.hollingsworth.arsnouveau.api.spell.SpellResolver;
import com.hollingsworth.arsnouveau.api.spell.SpellStats;
import com.hollingsworth.arsnouveau.common.spell.method.MethodProjectile;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(value=MethodProjectile.class, remap=false)
public abstract class DragonArsProjectileMethodMixin {
    @WrapOperation(method="summonProjectiles(Lnet/minecraft/world/level/Level;Lnet/minecraft/world/entity/LivingEntity;Lcom/hollingsworth/arsnouveau/api/spell/SpellStats;Lcom/hollingsworth/arsnouveau/api/spell/SpellResolver;)V", at=@At(value="INVOKE", target="Lnet/minecraft/world/level/Level;addFreshEntity(Lnet/minecraft/world/entity/Entity;)Z"), require=1, remap=false)
    private boolean xinhuo$mark(Level target, Entity projectile, Operation<Boolean> original, Level level, LivingEntity shooter, SpellStats stats, SpellResolver resolver) {
        boolean added = original.call(target, projectile);
        if (added && target == level) DragonArsAccess.mark(level, shooter, resolver, projectile);
        return added;
    }
}
