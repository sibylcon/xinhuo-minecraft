package cn.xinhuo.region.mixin;

import cn.xinhuo.region.RegionRules;
import dev.shadowsoffire.apotheosis.mobs.ApothMobEvents;
import dev.shadowsoffire.apotheosis.mobs.types.Invader;
import dev.shadowsoffire.apotheosis.tiers.GenContext;
import net.minecraft.core.BlockPos;
import net.minecraft.util.RandomSource;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.level.ServerLevelAccessor;
import net.neoforged.neoforge.event.entity.EntityJoinLevelEvent;
import net.neoforged.neoforge.event.entity.living.FinalizeSpawnEvent;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

@Mixin(value = ApothMobEvents.class, remap = false)
public abstract class MobEventsMixin {
    @Inject(method = "finalizeMobSpawns", at = @At("HEAD"), require = 1)
    private void xinhuo$mark(FinalizeSpawnEvent event, CallbackInfo ci) {
        if (!event.isCanceled() && !event.isSpawnCancelled())
            RegionRules.markFirstSpawn(event.getEntity(), event.getLevel().getLevel(), event.getSpawnType());
    }
    @Redirect(method = "finalizeMobSpawns", at = @At(value = "INVOKE", target = "Ldev/shadowsoffire/apotheosis/tiers/GenContext;forPlayerAtPos(Lnet/minecraft/util/RandomSource;Lnet/minecraft/world/entity/player/Player;Lnet/minecraft/core/BlockPos;)Ldev/shadowsoffire/apotheosis/tiers/GenContext;"), require = 1)
    private GenContext xinhuo$spawn(RandomSource random, Player player, BlockPos pos, FinalizeSpawnEvent event) {
        return RegionRules.context(GenContext.forPlayerAtPos(random, player, pos), event.getEntity());
    }
    @Redirect(method = "delayedEliteMobs", at = @At(value = "INVOKE", target = "Ldev/shadowsoffire/apotheosis/tiers/GenContext;forPlayerAtPos(Lnet/minecraft/util/RandomSource;Lnet/minecraft/world/entity/player/Player;Lnet/minecraft/core/BlockPos;)Ldev/shadowsoffire/apotheosis/tiers/GenContext;"), require = 1)
    private GenContext xinhuo$elite(RandomSource random, Player player, BlockPos pos, EntityJoinLevelEvent event) {
        return RegionRules.context(GenContext.forPlayerAtPos(random, player, pos), event.getEntity());
    }
    @Redirect(method = "trySpawnInvader", at = @At(value = "INVOKE", target = "Ldev/shadowsoffire/apotheosis/mobs/types/Invader;createBoss(Lnet/minecraft/world/level/ServerLevelAccessor;Lnet/minecraft/core/BlockPos;Ldev/shadowsoffire/apotheosis/tiers/GenContext;)Lnet/minecraft/world/entity/Mob;"), require = 1)
    private Mob xinhuo$invader(Invader invader, ServerLevelAccessor level, BlockPos pos, GenContext context,
                              FinalizeSpawnEvent event, Mob original, GenContext originalContext, Player player) {
        Mob boss = invader.createBoss(level, pos, context);
        RegionRules.inherit(original, boss);
        return boss;
    }
}
