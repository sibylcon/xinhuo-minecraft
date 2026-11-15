package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.WorkshopProductionAccess;
import com.llamalad7.mixinextras.sugar.Local;
import mekanism.common.tile.base.TileEntityMekanism;
import mekanism.common.tile.machine.TileEntityMetallurgicInfuser;
import mekanism.common.tile.prefab.TileEntityElectricMachine;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = TileEntityElectricMachine.class, remap = false)
public abstract class WorkshopProductionMixin {
    // 已运行父类维护/输出弹出；尚未充能槽转换、更新配方缓存、扣能/投料/增进度/输出。
    // 安装版两方法局部slot1均为父类返回的boolean sendUpdatePacket；拒绝保留该返回值。
    @Inject(method = "onUpdateServer()Z", at = @At(value = "INVOKE",
        target = "Lmekanism/common/inventory/slot/EnergyInventorySlot;fillContainerOrConvert()V"),
        cancellable = true, require = 1, remap = false)
    private void xinhuo$beforeProduction(CallbackInfoReturnable<Boolean> result,
                                        @Local(ordinal = 0) boolean sendUpdatePacket) {
        TileEntityMekanism tile = (TileEntityMekanism) (Object) this;
        // ElectricMachine还被其他原生设备继承；supported在桥内严格限定两类型。
        if (!WorkshopProductionAccess.allowed(tile)) {
            tile.setActive(false);
            result.setReturnValue(sendUpdatePacket);
        }
    }

    @Mixin(value = TileEntityMetallurgicInfuser.class, remap = false)
    public static abstract class Infuser {
        @Inject(method = "onUpdateServer()Z", at = @At(value = "INVOKE",
            target = "Lmekanism/common/inventory/slot/EnergyInventorySlot;fillContainerOrConvert()V"),
            cancellable = true, require = 1, remap = false)
        private void xinhuo$beforeProduction(CallbackInfoReturnable<Boolean> result,
                                            @Local(ordinal = 0) boolean sendUpdatePacket) {
            TileEntityMekanism tile = (TileEntityMekanism) (Object) this;
            if (!WorkshopProductionAccess.allowed(tile)) {
                tile.setActive(false);
                result.setReturnValue(sendUpdatePacket);
            }
        }
    }
}
