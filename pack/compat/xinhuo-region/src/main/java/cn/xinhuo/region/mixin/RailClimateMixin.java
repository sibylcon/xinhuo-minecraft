package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.RailClimateCarriage;
import com.llamalad7.mixinextras.injector.ModifyExpressionValue;
import com.momosoftworks.coldsweat.api.util.Temperature;
import com.momosoftworks.coldsweat.common.capability.temperature.AbstractTempCap;
import net.minecraft.world.entity.LivingEntity;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;

@Mixin(value=AbstractTempCap.class, remap=false)
public abstract class RailClimateMixin {
    @Shadow public abstract double getTrait(Temperature.Trait trait);
    @ModifyExpressionValue(method="modifyFromAttribute(Lnet/minecraft/world/entity/LivingEntity;Lcom/momosoftworks/coldsweat/api/util/Temperature$Trait;D)D",
        at=@At(value="INVOKE",target="Lcom/momosoftworks/coldsweat/common/capability/temperature/AbstractTempCap;modifyFromAttribute(Lnet/minecraft/world/entity/LivingEntity;Lcom/momosoftworks/coldsweat/api/util/Temperature$Trait;Ljava/util/List;D)D"),require=1,allow=1)
    private double xinhuo$carriageBuffer(double raw, LivingEntity entity, Temperature.Trait trait, double base) {
        if (trait!=Temperature.Trait.WORLD) return raw;
        return RailClimateCarriage.buffer(entity,raw,getTrait(Temperature.Trait.FREEZING_POINT),getTrait(Temperature.Trait.BURNING_POINT));
    }
}
