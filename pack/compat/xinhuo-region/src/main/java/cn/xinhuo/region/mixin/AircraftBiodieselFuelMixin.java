package cn.xinhuo.region.mixin;

import immersive_aircraft.config.Config;
import immersive_aircraft.util.Utils;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.core.registries.Registries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.tags.TagKey;
import net.minecraft.world.level.material.Fluid;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** Only extends an unconfigured, otherwise unavailable fuel; native draining stays authoritative. */
@Mixin(value = Utils.class, remap = false)
public abstract class AircraftBiodieselFuelMixin {
    @Inject(method = "getFluidFuelTime", at = @At("RETURN"), cancellable = true, require = 1)
    private static void xinhuo$biodiesel(Fluid fluid, CallbackInfoReturnable<Integer> cir) {
        if (fluid == null || cir.getReturnValueI() != 0) return;
        var id = BuiltInRegistries.FLUID.getKey(fluid);
        if (id == null || !"createdieselgenerators:biodiesel".equals(id.toString())) return;
        var config = Config.getInstance();
        var itemFuel = config.fuelList;
        var bucketId = BuiltInRegistries.ITEM.getKey(fluid.getBucket());
        if (itemFuel == null || bucketId == null || itemFuel.containsKey(bucketId.toString())) return;
        var configured = config.fluidFuelList;
        if (configured == null) return;
        for (var entry : configured.entrySet()) {
            String key = entry.getKey();
            if (key == null) return;
            if (key.equals(id.toString())) return;
            if (key.startsWith("#")) {
                ResourceLocation tag = ResourceLocation.tryParse(key.substring(1));
                if (tag == null || fluid.is(TagKey.create(Registries.FLUID, tag))) return;
            }
        }
        cir.setReturnValue(3200);
    }
}
