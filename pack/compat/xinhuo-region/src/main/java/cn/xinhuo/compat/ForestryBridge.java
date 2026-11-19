package cn.xinhuo.compat;

import java.util.ArrayDeque;
import net.minecraft.core.BlockPos;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.LeavesBlock;
import net.minecraft.world.level.block.state.BlockState;
import net.neoforged.neoforge.event.level.BlockDropsEvent;

/** Optional script bridge. Failures leave the vanilla break and drop path intact. */
public final class ForestryBridge {
    private ForestryBridge() {}
    public interface Handler {
        Object before(ServerPlayer player, BlockPos pos, BlockState state);
        void harvest(ServerPlayer player, BlockPos pos, BlockState state, BlockDropsEvent event, Object evidence);
        void removed(ServerPlayer player, BlockPos pos, BlockState state);
    }
    private static volatile Handler handler;
    private static final ThreadLocal<ArrayDeque<Context>> STACK = ThreadLocal.withInitial(ArrayDeque::new);
    public static final class Context {
        public final ServerPlayer player;
        public final BlockPos pos;
        public final BlockState state;
        public final Object evidence;
        public boolean direct;
        private Context(ServerPlayer p, BlockPos q, BlockState s, Object e) { player=p; pos=q; state=s; evidence=e; }
    }
    public static void setHandler(Handler h) { handler = h; }
    public static boolean active() { return handler != null; }
    public static boolean realPlayer(ServerPlayer p) {
        return !(p instanceof net.neoforged.neoforge.common.util.FakePlayer) && !p.isCreative() && !p.isSpectator()
            && p.isAlive() && p.getServer() != null && p.getServer().getPlayerList().getPlayer(p.getUUID()) == p;
    }
    public static boolean supported(BlockState s) {
        return s.is(Blocks.OAK_LOG) || s.is(Blocks.SPRUCE_LOG) || s.is(Blocks.BIRCH_LOG)
            || s.is(Blocks.JUNGLE_LOG) || s.is(Blocks.ACACIA_LOG) || s.is(Blocks.DARK_OAK_LOG)
            || s.is(Blocks.MANGROVE_LOG) || s.is(Blocks.CHERRY_LOG);
    }
    public static boolean leaves(ServerPlayer p, BlockPos origin) {
        var level = p.serverLevel();
        for (int dx=-4; dx<=4; dx++) for (int dz=-4; dz<=4; dz++) for (int dy=0; dy<=5; dy++) {
            BlockPos q = origin.offset(dx, dy, dz);
            var chunk = level.getChunkSource().getChunkNow(q.getX() >> 4, q.getZ() >> 4);
            if (chunk == null) continue;
            BlockState s = chunk.getBlockState(q);
            if (s.getBlock() instanceof LeavesBlock && s.hasProperty(LeavesBlock.PERSISTENT)
                    && !s.getValue(LeavesBlock.PERSISTENT)) return true;
        }
        return false;
    }
    public static Context begin(ServerPlayer player, BlockPos pos) {
        BlockState state = player.serverLevel().getBlockState(pos);
        Object evidence = null;
        Handler h = handler;
        if (h != null && supported(state)) try { evidence = h.before(player, pos, state); }
        catch (Throwable error) { System.err.println("[林业] 采收前检查失败: " + error); }
        Context context = new Context(player, pos.immutable(), state, evidence);
        STACK.get().push(context);
        return context;
    }
    public static void end(Context context) {
        ArrayDeque<Context> stack = STACK.get();
        if (!stack.isEmpty() && stack.peek() == context) stack.pop(); else stack.clear();
        if (stack.isEmpty()) STACK.remove();
    }
    public static void removed(Context c) {
        Handler h = handler;
        if (c != null && h != null && supported(c.state) && c.player.serverLevel().getBlockState(c.pos).isAir()) try { h.removed(c.player, c.pos, c.state); }
        catch (Throwable error) { System.err.println("[林业] 放置记录清理失败: " + error); }
    }
    public static Context current() { ArrayDeque<Context> stack = STACK.get(); return stack.peek(); }
    public static java.util.List<net.minecraft.world.entity.item.ItemEntity> drops(BlockDropsEvent event) {
        Context c = current(); Handler h = handler;
        if (c != null && c.direct && c.evidence != null && h != null
                && event.getBreaker() == c.player && event.getPos().equals(c.pos) && event.getState().equals(c.state)) {
            try { h.harvest(c.player, c.pos, c.state, event, c.evidence); }
            catch (Throwable error) { System.err.println("[林业] 收益检查失败: " + error); }
        }
        return event.getDrops();
    }
}
