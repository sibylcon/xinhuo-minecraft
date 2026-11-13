package cn.xinhuo.region.mixin;

import cn.xinhuo.compat.PressAccess;
import cn.xinhuo.compat.PressCycleAccess;
import com.simibubi.create.content.kinetics.belt.BeltBlockEntity;
import com.simibubi.create.content.kinetics.belt.behaviour.TransportedItemStackHandlerBehaviour;
import com.simibubi.create.content.kinetics.belt.behaviour.BeltProcessingBehaviour;
import com.simibubi.create.content.kinetics.press.MechanicalPressBlockEntity;
import com.simibubi.create.content.kinetics.press.PressingBehaviour;
import com.simibubi.create.content.logistics.depot.DepotBlockEntity;
import com.simibubi.create.foundation.blockEntity.behaviour.BlockEntityBehaviour;
import net.minecraft.core.BlockPos;
import net.minecraft.core.HolderLookup;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.Tag;
import net.minecraft.world.entity.item.ItemEntity;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.item.ItemStack;
import com.simibubi.create.content.kinetics.belt.transport.TransportedItemStack;
import java.util.List;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

@Mixin(value = PressingBehaviour.class, remap = false)
public abstract class PressGateMixin extends BeltProcessingBehaviour implements PressCycleAccess {
    @Shadow public int runningTicks;
    @Shadow public boolean running;
    @Shadow public PressingBehaviour.Mode mode;
    @Unique private static final String XINHUO_KEY = "XinhuoPressGate";
    @Unique private boolean xinhuo$paused;
    @Unique private boolean xinhuo$submitted;
    @Unique private Tag xinhuo$invalid;
    @Unique private CompoundTag xinhuo$extra;
    @Unique private boolean xinhuo$insideTick;
    @Unique private boolean xinhuo$rejectTick;

    protected PressGateMixin(com.simibubi.create.foundation.blockEntity.SmartBlockEntity be) { super(be); }

    @Override public void xinhuo$rejectCurrentTick() { if (xinhuo$insideTick) xinhuo$rejectTick = true; }
    @Override public boolean xinhuo$cycleValid() { return xinhuo$invalid == null; }
    @Override public boolean xinhuo$pausedAtBelt120() { return xinhuo$paused; }
    @Override public boolean xinhuo$submittedAtBelt120() { return xinhuo$submitted; }
    @Override public void xinhuo$markPausedAtBelt120() {
        if (xinhuo$cycleValid() && !xinhuo$paused) {
            xinhuo$paused = true;
            blockEntity.setChanged();
        }
    }
    @Override public void xinhuo$markSubmittedAtBelt120() {
        if (xinhuo$cycleValid() && xinhuo$paused && !xinhuo$submitted) {
            xinhuo$submitted = true;
            blockEntity.setChanged();
        }
    }
    @Override public void xinhuo$clearBelt120() {
        if (xinhuo$cycleValid() && (xinhuo$paused || xinhuo$submitted)) {
            xinhuo$paused = false;
            xinhuo$submitted = false;
            blockEntity.setChanged();
        }
    }

    @Inject(method = "read", at = @At("TAIL"), require = 1, remap = false)
    private void xinhuo$read(CompoundTag nbt, HolderLookup.Provider lookup, boolean clientPacket, CallbackInfo ci) {
        if (clientPacket) return;
        xinhuo$paused = false;
        xinhuo$submitted = false;
        xinhuo$invalid = null;
        xinhuo$extra = null;
        Tag raw = nbt.get(XINHUO_KEY);
        if (raw == null) return;
        if (!(raw instanceof CompoundTag saved) || !saved.contains("version", Tag.TAG_INT)
                || saved.getInt("version") != 1 || !saved.contains("paused", Tag.TAG_BYTE)
                || !saved.contains("submitted", Tag.TAG_BYTE)
                || (saved.getByte("paused") != 0 && saved.getByte("paused") != 1)
                || (saved.getByte("submitted") != 0 && saved.getByte("submitted") != 1)
                || (saved.getBoolean("submitted") && !saved.getBoolean("paused"))) {
            xinhuo$invalid = raw.copy();
            return;
        }
        xinhuo$extra = saved.copy();
        xinhuo$paused = saved.getBoolean("paused");
        xinhuo$submitted = saved.getBoolean("submitted");
    }

    @Inject(method = "write", at = @At("TAIL"), require = 1, remap = false)
    private void xinhuo$write(CompoundTag nbt, HolderLookup.Provider lookup, boolean clientPacket, CallbackInfo ci) {
        if (clientPacket) return;
        if (xinhuo$invalid != null) {
            nbt.put(XINHUO_KEY, xinhuo$invalid.copy());
            return;
        }
        CompoundTag saved = xinhuo$extra == null ? new CompoundTag() : xinhuo$extra.copy();
        saved.putInt("version", 1);
        saved.putBoolean("paused", xinhuo$paused);
        saved.putBoolean("submitted", xinhuo$submitted);
        nbt.put(XINHUO_KEY, saved);
    }

    /** -1: unavailable; 0: no held input; 1: held input present. */
    @Unique private int xinhuo$heldInputState(Level level) {
        BlockPos pos = blockEntity.getBlockPos().below(2);
        if (!level.hasChunkAt(pos)) return -1;
        BlockEntity carrier = level.getBlockEntity(pos);
        // The press and its carrier share x/z; if this already-loaded position
        // has no block entity, its old belt/depot has been removed.
        if (carrier == null) return 0;
        TransportedItemStackHandlerBehaviour handler = BlockEntityBehaviour.get(carrier, TransportedItemStackHandlerBehaviour.TYPE);
        if (handler == null) return 0;
        if (carrier instanceof BeltBlockEntity belt) {
            BlockPos controller = belt.getController();
            if (controller == null || !level.hasChunkAt(controller) || belt.getControllerBE() == null) return -1;
        } else if (!(carrier instanceof DepotBlockEntity)) {
            return -1;
        }
        boolean[] present = {false};
        try {
            handler.handleCenteredProcessingOnAllItems(0.51f, stack -> {
                if (stack.locked && !stack.stack.isEmpty()) present[0] = true;
                return null;
            });
        } catch (RuntimeException unavailable) {
            return -1;
        }
        return present[0] ? 1 : 0;
    }

    @Inject(method = "tick", at = @At("HEAD"), cancellable = true, require = 1, remap = false)
    private void xinhuo$pause(CallbackInfo ci) {
        xinhuo$insideTick = false;
        xinhuo$rejectTick = false;
        Level level = getWorld();
        if (level == null || level.isClientSide || !(blockEntity instanceof MechanicalPressBlockEntity)) return;
        if (!xinhuo$cycleValid()) { ci.cancel(); return; }
        if (!running) { xinhuo$clearBelt120(); return; }
        if (!PressAccess.allowed(blockEntity)) {
            if (mode == PressingBehaviour.Mode.BELT && runningTicks == 120) xinhuo$markPausedAtBelt120();
            ci.cancel();
            return;
        }
        if (mode == PressingBehaviour.Mode.BELT && runningTicks == 120
                && xinhuo$paused && !xinhuo$submitted) {
            int input = xinhuo$heldInputState(level);
            if (input < 0) { ci.cancel(); return; }
            if (input == 0) { xinhuo$clearBelt120(); return; }
            // Keep the vanilla midpoint reachable if this press ticks before its carrier.
            runningTicks = 119;
        }
        xinhuo$insideTick = true;
    }

    @Inject(method = "tick", at = @At(value = "INVOKE", target = "Lcom/simibubi/create/content/kinetics/press/PressingBehaviour;getRunningTickSpeed()I"), cancellable = true, require = 1, remap = false)
    private void xinhuo$stopRejectedCycle(CallbackInfo ci) {
        if (xinhuo$rejectTick) {
            xinhuo$insideTick = false;
            xinhuo$rejectTick = false;
            ci.cancel();
        }
    }

    @Inject(method = "tick", at = @At("RETURN"), require = 1, remap = false)
    private void xinhuo$afterTick(CallbackInfo ci) {
        xinhuo$insideTick = false;
        xinhuo$rejectTick = false;
        if (getWorld() != null && !getWorld().isClientSide && xinhuo$cycleValid()
                && (!running || mode != PressingBehaviour.Mode.BELT || runningTicks != 120)) {
            xinhuo$clearBelt120();
        }
    }

    @Mixin(value = MechanicalPressBlockEntity.class, remap = false)
    public static abstract class Commit {
        @Shadow public PressingBehaviour pressingBehaviour;
        @Unique private boolean xinhuo$allowed() {
            MechanicalPressBlockEntity press = (MechanicalPressBlockEntity)(Object)this;
            return pressingBehaviour != null && ((PressCycleAccess)(Object)pressingBehaviour).xinhuo$cycleValid()
                && PressAccess.allowed(press);
        }
        @Unique private void xinhuo$reject() {
            if (pressingBehaviour != null) ((PressCycleAccess)(Object)pressingBehaviour).xinhuo$rejectCurrentTick();
        }
        @Inject(method = "tryProcessInWorld", at = @At("HEAD"), cancellable = true, require = 1, remap = false)
        private void xinhuo$world(ItemEntity item, boolean simulate, CallbackInfoReturnable<Boolean> cir) {
            if (!simulate && !xinhuo$allowed()) { xinhuo$reject(); cir.setReturnValue(false); }
        }
        @Inject(method = "tryProcessInWorld", at = @At(value = "INVOKE", target = "Ljava/util/List;add(Ljava/lang/Object;)Z", ordinal = 0), cancellable = true, require = 1, remap = false)
        private void xinhuo$worldBeforeMutation(ItemEntity item, boolean simulate, CallbackInfoReturnable<Boolean> cir) {
            if (!xinhuo$allowed()) { xinhuo$reject(); cir.setReturnValue(false); }
        }
        @Inject(method = "tryProcessInBasin", at = @At("HEAD"), cancellable = true, require = 1, remap = false)
        private void xinhuo$basin(boolean simulate, CallbackInfoReturnable<Boolean> cir) {
            if (!xinhuo$allowed()) { xinhuo$reject(); cir.setReturnValue(false); }
        }
        @Inject(method = "tryProcessOnBelt", at = @At("HEAD"), cancellable = true, require = 1, remap = false)
        private void xinhuo$belt(TransportedItemStack item, List<ItemStack> outputs, boolean simulate, CallbackInfoReturnable<Boolean> cir) {
            if (!simulate && !xinhuo$allowed()) { xinhuo$reject(); cir.setReturnValue(false); }
        }
        @Inject(method = "tryProcessOnBelt", at = @At(value = "INVOKE", target = "Ljava/util/List;add(Ljava/lang/Object;)Z", ordinal = 0), cancellable = true, require = 1, remap = false)
        private void xinhuo$beltBeforeMutation(TransportedItemStack item, List<ItemStack> outputs, boolean simulate, CallbackInfoReturnable<Boolean> cir) {
            if (!xinhuo$allowed()) { xinhuo$reject(); cir.setReturnValue(false); }
        }
    }
}
