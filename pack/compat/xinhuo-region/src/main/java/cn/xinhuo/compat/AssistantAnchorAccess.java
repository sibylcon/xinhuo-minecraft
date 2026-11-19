package cn.xinhuo.compat;

import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftbchunks.api.Protection;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.HitResult;
import net.minecraft.world.phys.Vec3;
import net.neoforged.neoforge.common.util.FakePlayer;

/** Read-only selection and revalidation of a personal, visible barrel anchor. */
public final class AssistantAnchorAccess {
    private static final double REACH = 5.0;

    /** Canonical dimension registry name and block coordinates, not evidence of ownership. */
    public record Anchor(String dimension, int x, int y, int z) {}

    private AssistantAnchorAccess() {}

    /** Returns null on denial or unavailable evidence. Invoke only on the server thread. */
    public static Anchor select(ServerPlayer player) {
        try {
            if (player == null || player instanceof FakePlayer || !player.isAlive() ||
                player.isCreative() || player.isSpectator() || player.getServer() == null ||
                !player.getServer().isSameThread() ||
                player.getServer().getPlayerList().getPlayer(player.getUUID()) != player) return null;
            ServerLevel level = player.serverLevel();
            Vec3 eye = player.getEyePosition();
            if (!Double.isFinite(eye.x) || !Double.isFinite(eye.y) || !Double.isFinite(eye.z)) return null;
            // pick() traces through blocks. Fail closed before tracing near an unloaded chunk,
            // so selection cannot implicitly load a chunk along the sight line.
            int minX = Math.floorDiv((int)Math.floor(eye.x - REACH - 1), 16);
            int maxX = Math.floorDiv((int)Math.floor(eye.x + REACH + 1), 16);
            int minZ = Math.floorDiv((int)Math.floor(eye.z - REACH - 1), 16);
            int maxZ = Math.floorDiv((int)Math.floor(eye.z + REACH + 1), 16);
            for (int x = minX; x <= maxX; x++) for (int z = minZ; z <= maxZ; z++)
                if (!level.hasChunk(x, z)) return null;
            HitResult hit = player.pick(REACH, 1.0f, false);
            if (!(hit instanceof BlockHitResult block) || hit.getType() != HitResult.Type.BLOCK) return null;
            BlockPos pos = block.getBlockPos();
            if (!level.hasChunkAt(pos) || !level.getBlockState(pos).is(Blocks.BARREL) ||
                !FTBChunksAPI.api().isManagerLoaded()) return null;
            var manager = FTBChunksAPI.api().getManager();
            var claim = manager.getChunk(new ChunkDimPos(level.dimension(), Math.floorDiv(pos.getX(), 16), Math.floorDiv(pos.getZ(), 16)));
            if (claim == null || claim.getTeamData() == null) return null;
            var team = claim.getTeamData().getTeam();
            if (team == null || !team.isPlayerTeam() || !player.getUUID().equals(team.getId()) ||
                manager.shouldPreventInteraction(player, InteractionHand.MAIN_HAND, pos, Protection.INTERACT_BLOCK, null)) return null;
            return new Anchor(level.dimension().location().toString(), pos.getX(), pos.getY(), pos.getZ());
        } catch (RuntimeException | LinkageError failure) {
            return null;
        }
    }

    /** Live ownership and range check for an already selected station; never loads chunks. */
    public static boolean validNearby(ServerPlayer player, Anchor anchor) {
        try {
            if (player == null || anchor == null || player instanceof FakePlayer || !player.isAlive() ||
                player.isCreative() || player.isSpectator() || player.getServer() == null ||
                !player.getServer().isSameThread() ||
                player.getServer().getPlayerList().getPlayer(player.getUUID()) != player) return false;
            ServerLevel level = player.serverLevel();
            if (!level.dimension().location().toString().equals(anchor.dimension())) return false;
            BlockPos pos = new BlockPos(anchor.x(), anchor.y(), anchor.z());
            if (!level.hasChunkAt(pos) || player.distanceToSqr(pos.getX() + 0.5, pos.getY() + 0.5, pos.getZ() + 0.5) > 32.0 * 32.0 ||
                !level.getBlockState(pos).is(Blocks.BARREL) || !FTBChunksAPI.api().isManagerLoaded()) return false;
            var manager = FTBChunksAPI.api().getManager();
            var claim = manager.getChunk(new ChunkDimPos(level.dimension(), Math.floorDiv(pos.getX(), 16), Math.floorDiv(pos.getZ(), 16)));
            if (claim == null || claim.getTeamData() == null) return false;
            var team = claim.getTeamData().getTeam();
            return team != null && team.isPlayerTeam() && player.getUUID().equals(team.getId()) &&
                !manager.shouldPreventInteraction(player, InteractionHand.MAIN_HAND, pos, Protection.INTERACT_BLOCK, null);
        } catch (RuntimeException | LinkageError failure) {
            return false;
        }
    }

    /** Re-selects from the current view; an old selection grants no continuing access. */
    public static boolean matches(ServerPlayer player, Anchor expected) {
        if (expected == null) return false;
        Anchor current = select(player);
        return expected.equals(current);
    }
}
