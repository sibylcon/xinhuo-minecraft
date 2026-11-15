package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.IronCombatAccess;
import io.redspace.ironsspellbooks.api.spells.AbstractSpell;
import io.redspace.ironsspellbooks.api.spells.CastSource;
import io.redspace.ironsspellbooks.api.magic.MagicData;
import io.redspace.ironsspellbooks.spells.fire.FireballSpell;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = AbstractSpell.class, remap = false)
public abstract class IronSpellAccessMixin {
    // Book network casts, scroll use and imbued sword all reach this server initiation path.
    @Inject(method = "attemptInitiateCast", at = @At("HEAD"), cancellable = true, require = 1, remap = false)
    private void xinhuo$initiate(ItemStack stack, int rank, Level level, Player caster, CastSource source,
        boolean trigger, String slot, CallbackInfoReturnable<Boolean> result) {
        if (!level.isClientSide && !IronCombatAccess.mayUseAuditedSpell(caster, ((AbstractSpell) (Object) this).getSpellId()))
            result.setReturnValue(false);
    }

    @Mixin(value = FireballSpell.class, remap = false)
    public abstract static class Fireball {
        // Final exact consumer: recheck stage after windup/events, and cover direct onCast calls.
        // A late denial retains the surrounding native resource/cooldown processing.
        @Inject(method = "onCast(Lnet/minecraft/world/level/Level;ILnet/minecraft/world/entity/LivingEntity;Lio/redspace/ironsspellbooks/api/spells/CastSource;Lio/redspace/ironsspellbooks/api/magic/MagicData;)V",
            at = @At("HEAD"), cancellable = true, require = 1, expect = 1, allow = 1, remap = false)
        private void xinhuo$commit(Level level, int rank, LivingEntity caster, CastSource source, MagicData data, CallbackInfo info) {
            if (!level.isClientSide && !IronCombatAccess.mayUseAuditedSpell(caster, ((AbstractSpell) (Object) this).getSpellId())) info.cancel();
        }
    }
}
