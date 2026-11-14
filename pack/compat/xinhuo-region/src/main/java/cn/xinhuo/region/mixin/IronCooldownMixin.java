package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.IronCombatAccess;
import io.redspace.ironsspellbooks.api.events.SpellCooldownAddedEvent;
import io.redspace.ironsspellbooks.api.spells.AbstractSpell;
import io.redspace.ironsspellbooks.api.spells.CastSource;
import io.redspace.ironsspellbooks.capabilities.magic.MagicManager;
import net.minecraft.world.entity.player.Player;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = MagicManager.class, remap = false)
public abstract class IronCooldownMixin {
    @Inject(method = "getEffectiveSpellCooldown", at = @At("RETURN"), cancellable = true, remap = false)
    private static void xinhuo$cooldown(AbstractSpell spell, Player player, CastSource source, CallbackInfoReturnable<Integer> result) {
        result.setReturnValue(IronCombatAccess.cooldown(spell, player, source, result.getReturnValue()));
    }
    // A canceled non-scroll cooldown is still a consumed cast in the controlled stages.
    // Keep native storage/sync/Post ordering rather than registering a second cooldown.
    @Redirect(method = "addCooldown", at = @At(value = "INVOKE", target = "Lio/redspace/ironsspellbooks/api/events/SpellCooldownAddedEvent$Pre;isCanceled()Z"), require = 1, remap = false)
    private boolean xinhuo$cancelledCooldown(SpellCooldownAddedEvent.Pre event) {
        return event.isCanceled() && !IronCombatAccess.controlledCooldown(event.getEntity(), event.getCastSource());
    }
    // Recheck after other listeners change the event, before native storage AND sync.
    @Redirect(method = "addCooldown", at = @At(value = "INVOKE", target = "Lio/redspace/ironsspellbooks/api/events/SpellCooldownAddedEvent$Pre;getEffectiveCooldown()I"), require = 1, remap = false)
    private int xinhuo$committed(SpellCooldownAddedEvent.Pre event) {
        return IronCombatAccess.cooldown(event.getSpell(), event.getEntity(), event.getCastSource(), event.getEffectiveCooldown());
    }
}
