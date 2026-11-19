package cn.xinhuo.region.mixin;

import com.simibubi.create.content.fluids.tank.FluidTankBlockEntity;
import immersive_aircraft.entity.EngineVehicle;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.gen.Accessor;

@Mixin(value=EngineVehicle.class,remap=false)
public interface AircraftSupplyAccessMixin {
    @Accessor("fuel") int[] xinhuo$fuel();
    @Mixin(value=FluidTankBlockEntity.class,remap=false)
    interface Tank {
        @Accessor("updateConnectivity") boolean xinhuo$pendingConnectivity();
    }
}
