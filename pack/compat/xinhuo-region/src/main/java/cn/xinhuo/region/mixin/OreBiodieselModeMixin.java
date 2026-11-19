package cn.xinhuo.region.mixin;

import com.tom.createores.block.entity.DrillBlockEntity;
import com.tom.createores.block.entity.ExcavatingBlockEntity;
import com.tom.createores.block.entity.ExcavatingBlockEntityImpl;
import com.tom.createores.recipe.ExcavatingRecipe;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.crafting.RecipeHolder;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.neoforged.neoforge.fluids.capability.templates.FluidTank;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.gen.Accessor;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Only the two original and two added copper/zinc recipes participate. */
@Mixin(value = ExcavatingBlockEntity.class, remap = false)
public abstract class OreBiodieselModeMixin {
    @Shadow protected RecipeHolder<? extends ExcavatingRecipe> current;
    @Shadow protected int progress;
    @Shadow public abstract void updateRecipe();
    @Shadow protected abstract boolean canExtract();
    @Unique private long xinhuo$nextRecheck;
    @Unique private RecipeHolder<? extends ExcavatingRecipe> xinhuo$cycleRecipe;

    @Unique private static String xinhuo$kind(ResourceLocation id) {
        if (id == null) return "";
        String s=id.toString();
        if (s.equals("createoreexcavation:drilling/copper") || s.equals("liandong:agri_fuel_mining/copper_biodiesel")) return "copper";
        if (s.equals("createoreexcavation:drilling/zinc") || s.equals("liandong:agri_fuel_mining/zinc_biodiesel")) return "zinc";
        return "";
    }
    @Unique private ResourceLocation xinhuo$id() { return current == null ? null : current.id(); }
    @Unique private static boolean xinhuo$wet(ResourceLocation id) {
        return id != null && id.toString().startsWith("liandong:agri_fuel_mining/");
    }
    @Inject(method = "initialize", at = @At("RETURN"))
    private void xinhuo$clearUnprovenProgress(CallbackInfo ci) {
        if (!((Object)this instanceof DrillBlockEntity)) return;
        BlockEntity be=(BlockEntity)(Object)this;
        if (be.getLevel()!=null && !be.getLevel().isClientSide && progress>0 && !xinhuo$kind(xinhuo$id()).isEmpty()) {
            // The native server save does not persist which recipe earned progress.
            progress=0; be.setChanged();
        }
    }
    @Inject(method = "tick", at = @At("HEAD"))
    private void xinhuo$selectMode(CallbackInfo ci) {
        xinhuo$cycleRecipe=null;
        if (!((Object)this instanceof DrillBlockEntity)) return;
        BlockEntity be=(BlockEntity)(Object)this;
        if (be.getLevel()==null || be.getLevel().isClientSide) return;
        ResourceLocation old=xinhuo$id(); String kind=xinhuo$kind(old);
        if (kind.isEmpty()) return;
        FluidTank tank=((Tank)(Object)this).xinhuo$fuelTank();
        boolean enough=tank.getFluidAmount()>=100 && ResourceLocation.parse("createdieselgenerators:biodiesel")
            .equals(BuiltInRegistries.FLUID.getKey(tank.getFluid().getFluid()));
        long now=be.getLevel().getGameTime();
        if (enough!=xinhuo$wet(old) && now>=xinhuo$nextRecheck) {
            xinhuo$nextRecheck=now+20;
            RecipeHolder<? extends ExcavatingRecipe> before=current;
            updateRecipe();
            ResourceLocation after=xinhuo$id();
            if (!kind.equals(xinhuo$kind(after))) {
                current=before; // Do not choose a third-party recipe through this adapter.
            } else if (before!=current) {
                progress=0; be.setChanged();
            }
        }
        xinhuo$cycleRecipe=current;
    }
    @Inject(method = "tick", at = @At(value = "INVOKE", target = "Lcom/tom/createores/block/entity/ExcavatingBlockEntity;updateState()V", ordinal = 0, shift = At.Shift.AFTER), cancellable = true)
    private void xinhuo$guardFinish(CallbackInfo ci) {
        RecipeHolder<? extends ExcavatingRecipe> before=xinhuo$cycleRecipe;
        ResourceLocation after=xinhuo$id();
        if (before==null || xinhuo$kind(before.id()).isEmpty()) return;
        if (before!=current || (!xinhuo$kind(after).isEmpty() && !canExtract())) {
            progress=0; ((BlockEntity)(Object)this).setChanged(); ci.cancel();
        }
    }
    @Mixin(value = ExcavatingBlockEntityImpl.class, remap = false)
    public interface Tank {
        @Accessor("fluidTank") FluidTank xinhuo$fuelTank();
    }
}
