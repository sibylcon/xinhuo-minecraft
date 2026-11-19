package cn.xinhuo.region;

import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import java.util.*;
import java.util.concurrent.atomic.AtomicLong;
import net.minecraft.core.BlockPos;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.phys.AABB;
import net.neoforged.neoforge.common.util.FakePlayer;

/** 双人预约仅在服务端内存中，重载以单调代号清除。 */
public final class CooperativeFieldSurvey {
    private record Reservation(ServerLevel level, BlockPos center, UUID a, UUID b) {}
    private static final class State { long epoch; final Map<String,Reservation> sites=new HashMap<>(); }
    private static final Map<MinecraftServer,State> STATES=Collections.synchronizedMap(new WeakHashMap<>());
    private static final AtomicLong NEXT=new AtomicLong();
    private static State state(MinecraftServer s) { synchronized(STATES) { return STATES.computeIfAbsent(s,k->new State()); } }
    public static long newEpoch() { return NEXT.incrementAndGet(); }
    public static boolean epoch(MinecraftServer s,long e) {
        if (!s.isSameThread()) return false;
        State st=state(s); if(e<st.epoch) return false;
        if(e>st.epoch) { st.sites.clear(); st.epoch=e; } return true;
    }
    public static boolean overlaps(ServerLevel level,BlockPos center) {
        for (Reservation r:state(level.getServer()).sites.values())
            if(r.level==level && r.center.distSqr(center)<64*64) return true;
        return false;
    }
    private static boolean area(ServerLevel l,BlockPos p) {
        var t=RegionRules.regionAt(l,p);
        return t!=null && "hunting_5".equals(t.getString("region")) && p.getX()>=3200 && p.getX()<=3599 && p.getZ()>=0 && p.getZ()<=399;
    }
    public static String reserve(ServerPlayer a,ServerPlayer b,long e,String id) {
        MinecraftServer server=a.getServer();
        if (server==null || !epoch(server,e) || a==b || a instanceof FakePlayer || b instanceof FakePlayer ||
            server.getPlayerList().getPlayer(a.getUUID())!=a || server.getPlayerList().getPlayer(b.getUUID())!=b ||
            !a.isAlive() || !b.isAlive() || !a.gameMode.isSurvival() || !b.gameMode.isSurvival() ||
            a.serverLevel()!=b.serverLevel() || a.distanceToSqr(b)>36 || id==null || id.length()>80) return "参与者状态或距离不可用。";
        State st=state(server); ServerLevel l=a.serverLevel(); BlockPos c=a.blockPosition();
        if(st.sites.size()>=32 || st.sites.containsKey(id)) return "场地已满，请稍后再试。";
        for(Reservation r:st.sites.values()) if(r.a.equals(a.getUUID()) || r.b.equals(a.getUUID()) || r.a.equals(b.getUUID()) || r.b.equals(b.getUUID())) return "已有双人勘察。";
        try {
            if(overlaps(l,c) || FieldSurvey.overlaps(l,c) || !FTBChunksAPI.api().isManagerLoaded()) return "场地冲突或领地检查不可用。";
            var manager=FTBChunksAPI.api().getManager();
            for(int x=c.getX()-32;x<=c.getX()+32;x+=16) for(int z=c.getZ()-32;z<=c.getZ()+32;z+=16) {
                BlockPos q=new BlockPos(x,c.getY(),z);
                if(!l.hasChunkAt(q) || !area(l,q) || manager.getChunk(new ChunkDimPos(l,q))!=null) return "场地区块未加载、越界或存在领地。";
            }
            if(!area(l,c.offset(32,0,32)) || !area(l,c.offset(-32,0,-32))) return "场地靠近采集带边界。";
            for(int x=-16;x<=16;x++) for(int z=-16;z<=16;z++) for(int y=-4;y<=4;y++) {
                BlockPos q=c.offset(x,y,z); if(!l.hasChunkAt(q) || l.getBlockEntity(q)!=null) return "附近有方块实体或区块未加载。";
            }
            for(int x:new int[]{-10,0,10}) {
                BlockPos q=c.offset(x,0,0);
                if(!l.getBlockState(q.below()).isFaceSturdy(l,q.below(),net.minecraft.core.Direction.UP) || !l.getBlockState(q).isAir() || !l.getBlockState(q.above()).isAir()) return "观察点或采样点缺少落脚空间。";
            }
            for(ServerPlayer p:l.players()) if(p!=a && p!=b && p.distanceToSqr(c.getX()+.5,c.getY(),c.getZ()+.5)<64*64) return "附近有其他玩家。";
            if(!l.getEntities(a,new AABB(c).inflate(10),v->v instanceof Mob && v.isAlive()).isEmpty()) return "附近有生物，请另选场地。";
            st.sites.put(id,new Reservation(l,c,a.getUUID(),b.getUUID())); return "";
        } catch(Exception | LinkageError ex) { return "场地或保护检查不可用。"; }
    }
    public static boolean valid(MinecraftServer server,long e,String id) {
        if (!epoch(server,e)) return false;
        Reservation r=state(server).sites.get(id); if(r==null) return false;
        try {
            if (!FTBChunksAPI.api().isManagerLoaded()) return false;
            var manager=FTBChunksAPI.api().getManager(); var c=r.center; var l=r.level;
            for(int x=c.getX()-32;x<=c.getX()+32;x+=16) for(int z=c.getZ()-32;z<=c.getZ()+32;z+=16) {
                BlockPos q=new BlockPos(x,c.getY(),z);
                if(!l.hasChunkAt(q) || !area(l,q) || manager.getChunk(new ChunkDimPos(l,q))!=null) return false;
            }
            for(ServerPlayer p:l.players()) if(!p.getUUID().equals(r.a) && !p.getUUID().equals(r.b) && p.distanceToSqr(c.getX()+.5,c.getY(),c.getZ()+.5)<64*64) return false;
            return true;
        } catch(Exception | LinkageError ex) { return false; }
    }
    public static boolean targetValid(ServerLevel l,BlockPos c,int dx) {
        BlockPos q=c.offset(dx,0,0);
        if(!l.hasChunkAt(q) || !area(l,q)) return false;
        return l.getBlockState(q.below()).isFaceSturdy(l,q.below(),net.minecraft.core.Direction.UP)
            && l.getBlockState(q).isAir() && l.getBlockState(q.above()).isAir();
    }
    public static void release(MinecraftServer s,long e,String id) { if(epoch(s,e)) state(s).sites.remove(id); }
}
