package cn.xinhuo.region;

import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftbchunks.api.Protection;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import java.util.Collections;
import java.util.Set;
import java.util.UUID;
import java.util.WeakHashMap;
import java.util.function.Function;
import net.minecraft.core.BlockPos;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.neoforged.neoforge.common.util.FakePlayer;

/** 玩家、个人领地和当前索引必须在服务器主线程逐次检查；不提供跨存档事务。 */
public final class WorkshopAssistantAccess {
    private static volatile Function<ServerPlayer, Integer> limits;
    private record LimitCache(int tick, int value) {}
    private static final WeakHashMap<ServerPlayer, LimitCache> LIMIT_CACHE = new WeakHashMap<>();
    private static final Set<ServerPlayer> INTRO_SEEN = Collections.newSetFromMap(new WeakHashMap<>());
    private WorkshopAssistantAccess() {}

    /** 回调返回本人当前限额；未安装、异常或超范围一律拒绝。 */
    public static void install(Function<ServerPlayer, Integer> callback) { limits = callback; LIMIT_CACHE.clear(); }
    public static boolean hasIntroSeen(ServerPlayer player) { return INTRO_SEEN.contains(player); }
    public static void markIntroSeen(ServerPlayer player) { INTRO_SEEN.add(player); }
    private static boolean real(ServerPlayer player) {
        if (player == null || player instanceof FakePlayer || !player.isAlive() || player.isCreative() || player.isSpectator()) return false;
        MinecraftServer server = player.getServer();
        return server != null && server.isSameThread() && server.getPlayerList().getPlayer(player.getUUID()) == player;
    }
    private static int limit(ServerPlayer player) {
        Function<ServerPlayer, Integer> callback = limits;
        if (callback == null) return -1;
        try {
            int tick = player.getServer().getTickCount();
            LimitCache cached = LIMIT_CACHE.get(player);
            if (cached != null && cached.tick() == tick) return cached.value();
            Integer raw = callback.apply(player);
            int value = raw != null && raw >= 0 && raw <= 32 ? raw : -1;
            LIMIT_CACHE.put(player, new LimitCache(tick, value));
            return value;
        } catch (RuntimeException | LinkageError failure) { return -1; }
    }
    private static boolean personal(ServerLevel level, BlockPos pos, UUID owner) {
        if (level == null || pos == null || owner == null || !level.getServer().isSameThread() || !level.hasChunkAt(pos)) return false;
        try {
            if (!FTBChunksAPI.api().isManagerLoaded()) return false;
            var claim = FTBChunksAPI.api().getManager().getChunk(new ChunkDimPos(level.dimension(), Math.floorDiv(pos.getX(), 16), Math.floorDiv(pos.getZ(), 16)));
            if (claim == null || claim.getTeamData() == null) return false;
            var team = claim.getTeamData().getTeam();
            return team != null && team.isValid() && team.isPlayerTeam() && owner.equals(team.getId());
        } catch (RuntimeException | LinkageError failure) { return false; }
    }
    private static boolean interaction(ServerPlayer player, BlockPos pos) {
        try { return !FTBChunksAPI.api().getManager().shouldPreventInteraction(player, InteractionHand.MAIN_HAND, pos, Protection.INTERACT_BLOCK, null); }
        catch (RuntimeException | LinkageError failure) { return false; }
    }
    /** 搬迁仅限本人当前世界，分别核原地和目标的交互与编辑保护。 */
    static boolean canEdit(ServerPlayer player, ServerLevel level, BlockPos pos, boolean requirePersonal) {
        try {
            if (!real(player) || player.serverLevel() != level || pos == null || !level.hasChunkAt(pos) ||
                !level.isInWorldBounds(pos) || !level.getWorldBorder().isWithinBounds(pos)) return false;
            if (requirePersonal && !personal(level, pos, player.getUUID())) return false;
            var manager = FTBChunksAPI.api().getManager();
            return !manager.shouldPreventInteraction(player, InteractionHand.MAIN_HAND, pos, Protection.INTERACT_BLOCK, null) &&
                !manager.shouldPreventInteraction(player, InteractionHand.MAIN_HAND, pos, Protection.EDIT_BLOCK, null);
        } catch (RuntimeException | LinkageError failure) { return false; }
    }
    private static WorkshopAssistantBlockEntity entity(ServerLevel level, BlockPos pos, UUID owner, UUID instance) {
        if (level == null || pos == null || owner == null || !level.hasChunkAt(pos)) return null;
        var candidate = level.getBlockEntity(pos);
        if (!(candidate instanceof WorkshopAssistantBlockEntity machine) || machine.isRemoved() ||
            !owner.equals(machine.owner()) || machine.instance() == null ||
            (instance != null && !instance.equals(machine.instance()))) return null;
        return machine;
    }
    /** 仅为放置前检查：此时新区块实体尚不存在，登记仍须核新实体和实例。 */
    public static boolean mayPlace(ServerPlayer player, BlockPos pos) {
        try {
            if (!real(player) || pos == null) return false;
            ServerLevel level = player.serverLevel();
            int cap = limit(player);
            WorkshopAssistantRegistry registry = WorkshopAssistantRegistry.get(player.getServer());
            return cap > 0 && personal(level, pos, player.getUUID()) && interaction(player, pos) &&
                registry != null && registry.ready() && registry.count(player.getUUID()) >= 0 &&
                registry.count(player.getUUID()) < cap && registry.vacant(level, pos);
        } catch (RuntimeException | LinkageError failure) { return false; }
    }
    /** 仅在方块实体已初始化本人和实例后登记；新放置结果与索引仍可能跨崩溃不一致。 */
    public static boolean register(ServerPlayer player, BlockPos pos, UUID instance) {
        try {
            if (instance == null || !mayPlace(player, pos) || entity(player.serverLevel(), pos, player.getUUID(), instance) == null) return false;
            WorkshopAssistantRegistry registry = WorkshopAssistantRegistry.get(player.getServer());
            int cap = limit(player);
            return cap > 0 && registry != null && registry.register(player.serverLevel(), pos, player.getUUID(), instance, cap);
        } catch (RuntimeException | LinkageError failure) { return false; }
    }
    public static boolean allowed(ServerPlayer player, BlockPos pos, UUID owner) {
        try {
            if (!real(player) || pos == null || owner == null || !owner.equals(player.getUUID())) return false;
            ServerLevel level = player.serverLevel();
            if (player.distanceToSqr(pos.getX()+0.5, pos.getY()+0.5, pos.getZ()+0.5) > 64 || !interaction(player, pos)) return false;
            WorkshopAssistantBlockEntity machine = entity(level, pos, owner, null);
            WorkshopAssistantRegistry registry = WorkshopAssistantRegistry.get(player.getServer());
            // 无论名额能否读取，本人仍可取回库存；生产另行校验名额。
            return machine != null && registry != null && registry.count(owner) > 0 &&
                registry.matches(level, pos, owner, machine.instance());
        } catch (RuntimeException | LinkageError failure) { return false; }
    }
    /** 无玩家在线时停止；只核现在，不证明任何离线期间连续授权。 */
    public static boolean running(ServerLevel level, BlockPos pos, UUID owner) {
        try {
            if (level == null || owner == null || !level.getServer().isSameThread()) return false;
            ServerPlayer player = level.getServer().getPlayerList().getPlayer(owner);
            if (!real(player) || !personal(level, pos, owner)) return false;
            WorkshopAssistantBlockEntity machine = entity(level, pos, owner, null);
            WorkshopAssistantRegistry registry = WorkshopAssistantRegistry.get(level.getServer());
            int cap = limit(player);
            return machine != null && registry != null && cap > 0 && registry.count(owner) > 0 &&
                registry.count(owner) <= cap && registry.matches(level, pos, owner, machine.instance());
        } catch (RuntimeException | LinkageError failure) { return false; }
    }
}
