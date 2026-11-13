package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.PressAccess;
import cn.xinhuo.compat.PressCycleAccess;
import com.simibubi.create.content.kinetics.belt.behaviour.BeltProcessingBehaviour.ProcessingResult;
import com.simibubi.create.content.kinetics.belt.behaviour.TransportedItemStackHandlerBehaviour;
import com.simibubi.create.content.kinetics.belt.transport.TransportedItemStack;
import com.simibubi.create.content.kinetics.press.BeltPressingCallbacks;
import com.simibubi.create.content.kinetics.press.MechanicalPressBlockEntity;
import com.simibubi.create.content.kinetics.press.PressingBehaviour;
import net.minecraft.world.level.Level;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = BeltPressingCallbacks.class, remap = false)
public abstract class PressBeltGateMixin {
    @Unique private static boolean xinhuo$target(PressingBehaviour behaviour) {
        Level level = behaviour.getWorld();
        return level != null && !level.isClientSide && behaviour.blockEntity instanceof MechanicalPressBlockEntity
            && behaviour.running && behaviour.mode == PressingBehaviour.Mode.BELT;
    }
    @Unique private static boolean xinhuo$permitted(PressingBehaviour behaviour) {
        return ((PressCycleAccess)(Object)behaviour).xinhuo$cycleValid() && PressAccess.allowed(behaviour.blockEntity);
    }

    @Inject(method = "whenItemHeld", at = @At("HEAD"), cancellable = true, require = 1, remap = false)
    private static void xinhuo$hold(TransportedItemStack item, TransportedItemStackHandlerBehaviour handler,
                                    PressingBehaviour behaviour, CallbackInfoReturnable<ProcessingResult> cir) {
        if (!xinhuo$target(behaviour)) return;
        // Preserve Create's ordinary zero-speed carrier behaviour.
        if (behaviour.specifics.getKineticSpeed() == 0.0f) return;
        PressCycleAccess cycle = (PressCycleAccess)(Object)behaviour;
        boolean permitted = xinhuo$permitted(behaviour);
        if (!permitted || (behaviour.runningTicks == 120
                && cycle.xinhuo$pausedAtBelt120() && cycle.xinhuo$submittedAtBelt120())) {
            if (behaviour.runningTicks == 120 && !permitted) cycle.xinhuo$markPausedAtBelt120();
            cir.setReturnValue(ProcessingResult.HOLD);
        }
    }

    @Inject(method = "whenItemHeld", at = @At("RETURN"), cancellable = true, require = 1, remap = false)
    private static void xinhuo$denyPass(TransportedItemStack item, TransportedItemStackHandlerBehaviour handler,
                                        PressingBehaviour behaviour, CallbackInfoReturnable<ProcessingResult> cir) {
        if (!xinhuo$target(behaviour) || behaviour.specifics.getKineticSpeed() == 0.0f) return;
        if (cir.getReturnValue() == ProcessingResult.PASS && !xinhuo$permitted(behaviour)) {
            if (behaviour.runningTicks == 120) ((PressCycleAccess)(Object)behaviour).xinhuo$markPausedAtBelt120();
            cir.setReturnValue(ProcessingResult.HOLD);
        }
    }

    @Inject(method = "whenItemHeld", at = @At(value = "INVOKE", target = "Lcom/simibubi/create/content/kinetics/belt/behaviour/TransportedItemStackHandlerBehaviour;handleProcessingOnItem(Lcom/simibubi/create/content/kinetics/belt/transport/TransportedItemStack;Lcom/simibubi/create/content/kinetics/belt/behaviour/TransportedItemStackHandlerBehaviour$TransportedResult;)V", shift = At.Shift.AFTER), require = 4, allow = 4, remap = false)
    private static void xinhuo$submitted(TransportedItemStack item, TransportedItemStackHandlerBehaviour handler,
                                         PressingBehaviour behaviour, CallbackInfoReturnable<ProcessingResult> cir) {
        if (xinhuo$target(behaviour) && behaviour.runningTicks == 120) {
            ((PressCycleAccess)(Object)behaviour).xinhuo$markSubmittedAtBelt120();
        }
    }
}
