package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.ApothicCombatAccess;
import dev.shadowsoffire.apotheosis.affix.AffixInstance;
import dev.shadowsoffire.apotheosis.affix.AttributeAffix;
import dev.shadowsoffire.apotheosis.socket.gem.GemView;
import dev.shadowsoffire.apotheosis.socket.gem.Purity;
import dev.shadowsoffire.apotheosis.socket.gem.bonus.AttributeBonus;
import dev.shadowsoffire.apotheosis.socket.gem.bonus.MultiAttrBonus;
import net.minecraft.core.Holder;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.entity.ai.attributes.Attribute;
import net.minecraft.world.entity.ai.attributes.AttributeModifier;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Register origin at native construction; no namespace heuristics or stack/component mutations. */
@Mixin(value = AttributeAffix.ModifierInst.class, remap = false)
public abstract class ApothicSourceMixin {
    @Inject(method = "build", at = @At("RETURN"), remap = false)
    private void xinhuo$affix(AffixInstance source, CallbackInfoReturnable<AttributeModifier> result) {
        ApothicCombatAccess.source(((AttributeAffix.ModifierInst) (Object) this).attr(), result.getReturnValue());
    }
    @Mixin(value = AttributeBonus.class, remap = false)
    public abstract static class Gem {
        @Shadow @Final protected Holder<Attribute> attribute;
        @Inject(method = "createModifier", at = @At("RETURN"), remap = false)
        private void xinhuo$gem(GemView source, CallbackInfoReturnable<AttributeModifier> result) {
            ApothicCombatAccess.source(attribute, result.getReturnValue());
        }
    }
    @Mixin(value = MultiAttrBonus.ModifierInst.class, remap = false)
    public abstract static class MultiGem {
        @Inject(method = "build", at = @At("RETURN"), remap = false)
        private void xinhuo$multiGem(ResourceLocation id, Purity purity, CallbackInfoReturnable<AttributeModifier> result) {
            ApothicCombatAccess.source(((MultiAttrBonus.ModifierInst) (Object) this).attr(), result.getReturnValue());
        }
    }
}
