package cn.xinhuo.region.mixin;
import cn.xinhuo.compat.DragonArsAccess;
import com.hollingsworth.arsnouveau.api.spell.*;
import com.hollingsworth.arsnouveau.common.spell.effect.EffectHarm;
import com.llamalad7.mixinextras.injector.wrapoperation.Operation;
import com.llamalad7.mixinextras.injector.wrapoperation.WrapOperation;
import net.minecraft.world.damagesource.DamageSource;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(value=EffectHarm.class, remap=false)
public abstract class DragonArsHarmMixin {
    @WrapOperation(method="onResolveEntity", at=@At(value="INVOKE", target="Lcom/hollingsworth/arsnouveau/common/spell/effect/EffectHarm;attemptDamage(Lnet/minecraft/world/level/Level;Lnet/minecraft/world/entity/LivingEntity;Lcom/hollingsworth/arsnouveau/api/spell/SpellStats;Lcom/hollingsworth/arsnouveau/api/spell/SpellContext;Lcom/hollingsworth/arsnouveau/api/spell/SpellResolver;Lnet/minecraft/world/entity/Entity;Lnet/minecraft/world/damagesource/DamageSource;F)Z"), require=1, remap=false)
    private boolean xinhuo$harm(EffectHarm effect, Level level, LivingEntity caster, SpellStats stats, SpellContext context, SpellResolver resolver, Entity target, DamageSource source, float amount, Operation<Boolean> original) {
        var old = DragonArsAccess.enterHarm(level, caster, context, resolver, target, source);
        try { return original.call(effect, level, caster, stats, context, resolver, target, source, amount); } finally { DragonArsAccess.exitHarm(old); }
    }
}
