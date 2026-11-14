package cn.xinhuo.region.mixin;

import net.minecraft.nbt.CompoundTag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.entity.boss.enderdragon.EnderDragon;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.dimension.end.EndDragonFight;
import org.spongepowered.asm.mixin.Final;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Shadow;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfoReturnable;

/** 仅标记战斗管理器创建的新龙，不将旧龙或被接管的龙追认为自然来源。 */
@Mixin(value = EndDragonFight.class, remap = false)
public abstract class DragonFightOriginMixin {
    @Shadow @Final private ServerLevel level;

    @Inject(method = "createNewDragon", at = @At("RETURN"), require = 1, remap = false)
    private void xinhuo$markFightDragon(CallbackInfoReturnable<EnderDragon> result) {
        EnderDragon dragon = result.getReturnValue();
        if (dragon == null || !Level.END.equals(level.dimension()) || dragon.level() != level
                || level.getDragonFight() != (Object) this) return;
        CompoundTag data = dragon.getPersistentData();
        if (data.contains("xh_stage9_dragon_origin")) return;
        CompoundTag origin = new CompoundTag();
        origin.putInt("version", 1);
        origin.putString("kind", "end_fight_created");
        origin.putUUID("entity", dragon.getUUID());
        data.put("xh_stage9_dragon_origin", origin);
    }
}
