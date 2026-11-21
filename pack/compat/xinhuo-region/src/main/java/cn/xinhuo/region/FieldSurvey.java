package cn.xinhuo.region;

import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import java.util.*;
import java.nio.file.Path;
import java.util.concurrent.atomic.AtomicLong;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.MobSpawnType;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.ItemStack;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.world.level.storage.LevelResource;
import net.minecraft.world.phys.AABB;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.event.entity.EntityJoinLevelEvent;
import net.neoforged.neoforge.event.entity.living.LivingDropsEvent;
import net.neoforged.neoforge.event.entity.living.LivingExperienceDropEvent;
import net.neoforged.neoforge.event.entity.living.LivingDeathEvent;
import net.neoforged.neoforge.event.tick.ServerTickEvent;
import net.neoforged.neoforge.event.tick.EntityTickEvent;
import net.neoforged.neoforge.event.server.ServerStoppedEvent;
import net.neoforged.neoforge.event.server.ServerStartedEvent;
import net.neoforged.bus.api.EventPriority;

/** 身份由世界密钥绑定场次、实体UUID和槽；未知标签绝不删除或改掉落。 */
public final class FieldSurvey {
    private static final String KEY = "xinhuo_field_survey_v2";
    private static final String REWARD_KEY = "xinhuo_field_survey_reward_v1";
    private static final long REWARD_INTERVAL = 3600000L;
    private static final AtomicLong EPOCH = new AtomicLong();
    private static final Map<MinecraftServer, State> STATES = Collections.synchronizedMap(new WeakHashMap<>());
    private static final class State {
        long epoch; byte[] key; boolean keyChecked;
        final Map<String,Session> active=new HashMap<>(); final Map<UUID,Long> cooldown=new HashMap<>();
    }
    private static final class Session {
        final String id; final ServerPlayer owner; final ServerLevel level; final BlockPos center;
        long end; final UUID[] targets=new UUID[2]; final Set<Integer> dead=new HashSet<>();
        final Map<UUID,LivingEntity> pending=new HashMap<>(); final Set<Integer> attributed=new HashSet<>();
        final boolean formal; boolean west,east,announced;
        int deepPhase, sampleTicks; String notice="";
        Session(String id,ServerPlayer p,boolean formal) { this.id=id; owner=p; this.formal=formal; level=p.serverLevel(); center=p.blockPosition(); end=level.getGameTime()+2000; }
    }
    private FieldSurvey() {}
    private static State state(MinecraftServer server) { synchronized(STATES) { return STATES.computeIfAbsent(server,k -> new State()); } }
    public static long newEpoch() { return EPOCH.incrementAndGet(); }
    public static boolean epoch(MinecraftServer server,long generation) {
        State s=state(server); if (!SurveyStateRules.acceptsEpoch(s.epoch,generation)) return false;
        if (SurveyStateRules.changesEpoch(s.epoch,generation)) { s.active.clear(); s.cooldown.clear(); s.epoch=generation; }
        return true;
    }
    public static void register() {
        NeoForge.EVENT_BUS.addListener(FieldSurvey::join);
        NeoForge.EVENT_BUS.addListener(FieldSurvey::tickEntity);
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,FieldSurvey::drops);
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,FieldSurvey::experience);
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,FieldSurvey::death);
        NeoForge.EVENT_BUS.addListener(FieldSurvey::serverTick);
        NeoForge.EVENT_BUS.addListener(FieldSurvey::started);
        NeoForge.EVENT_BUS.addListener(FieldSurvey::stopped);
    }
    private static void started(ServerStartedEvent e) {
        try { key(e.getServer(),false); }
        catch (Exception ex) { System.err.println("[FS1] 来源密钥或初始化证据不可用；练习开始前将再次检查并拒绝不一致状态。"); }
    }
    private static void stopped(ServerStoppedEvent e) { synchronized(STATES) { STATES.remove(e.getServer()); } }
    private static byte[] key(MinecraftServer server,boolean create) throws java.io.IOException {
        State s=state(server);
        // 实体热路径只用已验证缓存；每次新场次重新核文件和缓存一致性。
        if (!create && s.keyChecked) return s.key;
        Path dir=server.getWorldPath(LevelResource.ROOT).resolve("data");
        try {
            byte[] verified=SurveyKeyStore.load(dir,s.key,create);
            if (verified!=null) s.key=verified;
            return verified;
        } finally { s.keyChecked=true; }
    }
    private static boolean trusted(Entity e) {
        if (!(e.level() instanceof ServerLevel level)) return false;
        var data=e.getPersistentData(); if (!data.contains(KEY,10)) return false;
        var t=data.getCompound(KEY); if (!t.contains("session",8) || !t.contains("slot",3) || !t.contains("signature",8)) return false;
        try { return SurveyStateRules.trusted(key(level.getServer(),false),e.getUUID(),t.getString("session"),t.getInt("slot"),t.getString("signature")); }
        catch (Exception ex) { return false; }
    }
    private static Session session(Entity e) {
        if (!trusted(e)) return null;
        ServerLevel l=(ServerLevel)e.level(); return state(l.getServer()).active.get(e.getPersistentData().getCompound(KEY).getString("session"));
    }
    private static boolean live(Entity e) {
        Session s=session(e); if (s==null || s.level!=e.level() || s.level.getGameTime()>s.end) return false;
        int slot=e.getPersistentData().getCompound(KEY).getInt("slot");
        return Objects.equals(s.targets[slot],e.getUUID()) && e.distanceToSqr(s.center.getX()+0.5,s.center.getY(),s.center.getZ()+0.5)<=28*28;
    }
    private static void observeDying(Entity e) {
        if (e instanceof LivingEntity v && v.isDeadOrDying() && live(e)) { Session s=session(e); if(s!=null) s.pending.put(e.getUUID(),v); }
    }
    private static void join(EntityJoinLevelEvent e) {
        Entity v=e.getEntity(); if (e.getLevel().isClientSide() || !trusted(v)) return;
        if (SurveyStateRules.needsCleanup(true,live(v))) e.setCanceled(true); else observeDying(v);
    }
    private static void tickEntity(EntityTickEvent.Post e) {
        Entity v=e.getEntity(); if (v.level().isClientSide() || !trusted(v)) return;
        if (SurveyStateRules.needsCleanup(true,live(v))) v.discard(); else observeDying(v);
    }
    private static void drops(LivingDropsEvent e) { if (trusted(e.getEntity())) e.getDrops().clear(); }
    private static void experience(LivingExperienceDropEvent e) { if (trusted(e.getEntity())) e.setDroppedExperience(0); }
    private static void death(LivingDeathEvent e) {
        Entity v=e.getEntity(); if (!live(v)) return;
        Session s=session(v); if (s==null || !s.formal) return;
        int slot=v.getPersistentData().getCompound(KEY).getInt("slot");
        if (slot>=0 && slot<s.targets.length && Objects.equals(s.targets[slot],v.getUUID())) {
            if (e.getSource().getEntity()==s.owner && ownerValid(s,s.level.getServer())) s.attributed.add(slot);
            else s.attributed.remove(slot);
        }
    }
    private static boolean ownerValid(Session s,MinecraftServer server) {
        ServerPlayer current=server.getPlayerList().getPlayer(s.owner.getUUID());
        return SurveyStateRules.sameContext(s.level.getServer(),server,s.owner,current) && current.isAlive() && current.serverLevel()==s.level
            && (!s.formal || current.gameMode.isSurvival())
            && current.distanceToSqr(s.center.getX()+0.5,s.center.getY(),s.center.getZ()+0.5)<=400 && s.level.getGameTime()<=s.end;
    }
    private static void serverTick(ServerTickEvent.Post e) {
        MinecraftServer server=e.getServer(); State st=state(server); long now=System.currentTimeMillis();
        st.cooldown.entrySet().removeIf(x -> x.getValue()<=now);
        Iterator<Session> it=st.active.values().iterator();
        while(it.hasNext()) {
            Session s=it.next();
            if (!ownerValid(s,server)) { st.cooldown.put(s.owner.getUUID(),now+300000); it.remove(); continue; }
            Iterator<Map.Entry<UUID,LivingEntity>> pending=s.pending.entrySet().iterator();
            while(pending.hasNext()) {
                var row=pending.next(); LivingEntity v=row.getValue(); int slot=Objects.equals(s.targets[0],row.getKey())?0:1;
                if(v.isRemoved()) {
                    if(SurveyStateRules.killedTarget(s.targets[slot],row.getKey(),v.getRemovalReason()==Entity.RemovalReason.KILLED,v.isDeadOrDying()) && (!s.formal || s.attributed.contains(slot))) s.dead.add(slot);
                    pending.remove();
                } else if(v.isAlive() && !v.isDeadOrDying()) { s.attributed.remove(slot); pending.remove(); }
            }
            if (s.deepPhase==1 || s.deepPhase==2) {
                double dx=s.owner.getX()-(s.center.getX()+0.5), dz=s.owner.getZ()-(s.center.getZ()+0.5);
                double dy=s.owner.getY()-s.center.getY();
                boolean zone=Math.abs(dx)<=2 && Math.abs(dy)<=2 &&
                    (s.deepPhase==1 ? dz<=-8 && dz>=-11 : dz>=8 && dz<=11);
                if (zone && s.owner.isShiftKeyDown()) {
                    if (++s.sampleTicks>=80) {
                        s.sampleTicks=0; s.deepPhase++;
                        s.notice=s.deepPhase==2 ? "北侧取样完成：去南侧8至11格，潜行保持4秒。" : "南侧取样完成：回起点3格内选择专业撤出。";
                    }
                } else s.sampleTicks=0;
            }
        }
    }
    private static boolean inArea(ServerLevel level, BlockPos p) {
        var tag=RegionRules.regionAt(level,p);
        return tag!=null && "hunting_5".equals(tag.getString("region")) && p.getX()>=3200 && p.getX()<=3599 && p.getZ()>=0 && p.getZ()<=399;
    }
    /** 拒绝未知/未加载/领地区块；只识别有限范围内的方块实体，并非全部建筑检测。 */
    private static boolean site(ServerPlayer p) {
        ServerLevel l=p.serverLevel(); BlockPos c=p.blockPosition();
        if (!FTBChunksAPI.api().isManagerLoaded()) return false;
        var manager=FTBChunksAPI.api().getManager();
        for (int x=c.getX()-32; x<=c.getX()+32; x+=16) for (int z=c.getZ()-32; z<=c.getZ()+32; z+=16) {
            BlockPos q=new BlockPos(x,c.getY(),z);
            if (!l.hasChunkAt(q) || !inArea(l,q) || manager.getChunk(new ChunkDimPos(l,q))!=null) return false;
        }
        if (!inArea(l,c.offset(32,0,32)) || !inArea(l,c.offset(-32,0,-32))) return false;
        for (int x=-16;x<=16;x++) for (int z=-16;z<=16;z++) for (int y=-4;y<=4;y++) {
            BlockPos q=c.offset(x,y,z); if (!l.hasChunkAt(q) || l.getBlockEntity(q)!=null) return false;
        }
        for (int x : new int[]{-8,0,8}) {
            BlockPos q=c.offset(x,0,0);
            if (!l.getBlockState(q.below()).isFaceSturdy(l,q.below(),net.minecraft.core.Direction.UP) || !l.getBlockState(q).isAir() || !l.getBlockState(q.above()).isAir()) return false;
        }
        for (ServerPlayer other:l.players()) if (other!=p && other.distanceToSqr(p)<64*64) return false;
        for (Session other:state(l.getServer()).active.values()) if (other.level==l && other.center.distSqr(c)<64*64) return false;
        return l.getEntities(p,new AABB(c).inflate(10), e -> e instanceof Mob && e.isAlive()).isEmpty();
    }
    /** 只读检查单人会话与给定场地的间隔。 */
    public static boolean overlaps(ServerLevel level, BlockPos center) {
        for (Session s : state(level.getServer()).active.values())
            if (s.level == level && s.center.distSqr(center) < 64 * 64) return true;
        return false;
    }
    public static String begin(ServerPlayer p,long generation) {
        return beginMode(p,generation,false);
    }
    public static String beginFormal(ServerPlayer p,long generation) {
        return beginMode(p,generation,true);
    }
    private static CompoundTag rewardData(ServerPlayer p,boolean create) {
        var root=p.getPersistentData();
        if (!root.contains(Player.PERSISTED_NBT_TAG)) {
            if (!create) return null;
            var tag=new CompoundTag(); root.put(Player.PERSISTED_NBT_TAG,tag); return tag;
        }
        if (!root.contains(Player.PERSISTED_NBT_TAG,10)) throw new IllegalStateException("持久数据类型异常，原值保留。");
        return root.getCompound(Player.PERSISTED_NBT_TAG);
    }
    private static boolean rewardReady(ServerPlayer p,long now) {
        var tag=rewardData(p,false);
        if (tag==null) return true;
        if (!tag.contains(REWARD_KEY)) return true;
        if (!tag.contains(REWARD_KEY,4)) throw new IllegalStateException("行囊旧账未稳，行装原样保留。");
        long last=tag.getLong(REWARD_KEY);
        if (last<0 || last>now) throw new IllegalStateException("领奖时间异常或系统时间回退，原值保留。");
        return now-last>=REWARD_INTERVAL;
    }
    private static String beginMode(ServerPlayer p,long generation,boolean formal) {
        MinecraftServer server=p.getServer(); if (p instanceof FakePlayer || !server.isSameThread()) return "§7[低语] 请亲手在勘察带落足。";
        if (!epoch(server,generation)) return "§7[低语] 旧风已经散去，重新开启勘察。";
        State st=state(server); if (find(p)!=null) return "§7[低语] 这一程还没收束，先回起点撤离。";
        if (server.getPlayerList().getPlayer(p.getUUID())!=p || !p.isAlive() || !p.gameMode.isSurvival() || st.cooldown.getOrDefault(p.getUUID(),0L)>System.currentTimeMillis()) return "§7[低语] 风息未平，稍等片刻再出发。";
        if (formal) try { if (!rewardReady(p,System.currentTimeMillis())) return "§7[低语] 好酒还需一炷香，再回勘探领赏。"; }
        catch (RuntimeException ex) { return "§7[低语] 行囊旧账未稳，稍后再启程。"; }
        try { if (CooperativeFieldSurvey.overlaps(p.serverLevel(),p.blockPosition()) || !site(p)) return "§7[低语] 去采集带开阔处，避开人群、炉器和他人篱笆。"; key(server,true); }
        catch (Exception | LinkageError ex) { return "§7[低语] 风向还没定，稍后再布勘察帐。"; }
        Session s=new Session(UUID.randomUUID().toString(),p,formal); st.active.put(s.id,s);
        try {
            if (!spawn(s,"twilightforest:kobold",-8,0) || !spawn(s,"twilightforest:helmet_crab",8,1)) throw new IllegalStateException("生成失败");
            return formal ? "§b[行旅] 百息之内斩二兽，走东西各五步，回起点选收获。" : "勘察练习开始：100秒内击败两只，并到起点东西两侧各走5格；离开20格或再次撤离即结束。本场敌人不掉物品和经验。";
        } catch (Exception ex) { stop(p,generation); return "§7[低语] 帐外雾气未散，稍后再开一程。"; }
    }
    private static boolean spawn(Session s,String type,int dx,int slot) throws java.io.IOException {
        var id=ResourceLocation.parse(type); if (!BuiltInRegistries.ENTITY_TYPE.containsKey(id)) return false;
        Entity e=BuiltInRegistries.ENTITY_TYPE.get(id).create(s.level); if (!(e instanceof Mob mob)) return false;
        BlockPos q=s.center.offset(dx,0,0); mob.moveTo(q.getX()+0.5,q.getY(),q.getZ()+0.5,0,0);
        var tag=new net.minecraft.nbt.CompoundTag(); tag.putString("session",s.id); tag.putInt("slot",slot);
        tag.putString("signature",SurveyStateRules.signature(key(s.level.getServer(),true),mob.getUUID(),UUID.fromString(s.id),slot));
        mob.getPersistentData().put(KEY,tag); s.targets[slot]=mob.getUUID();
        RegionRules.markFirstSpawn(mob,s.level,MobSpawnType.COMMAND);
        mob.finalizeSpawn(s.level,s.level.getCurrentDifficultyAt(q),MobSpawnType.COMMAND,null);
        return s.level.addFreshEntity(mob);
    }
    private static Session find(ServerPlayer p) {
        for(Session s:state(p.getServer()).active.values()) if(s.owner==p) return s;
        return null;
    }
    public static String stop(ServerPlayer p,long generation) {
        MinecraftServer server=p.getServer(); if (!epoch(server,generation)) return "旧界面已失效。";
        Session s=find(p); if(s==null) return "当前没有勘察。";
        State st=state(server); st.active.remove(s.id); st.cooldown.put(p.getUUID(),System.currentTimeMillis()+300000);
        return "已撤离，周边原生战利品保留；本场剩余敌人将清理。";
    }
    public static String update(ServerPlayer p,long generation) {
        MinecraftServer server=p.getServer(); if(!epoch(server,generation)) return "";
        Session s=find(p); if(s==null) return "";
        if(!ownerValid(s,server)) { stop(p,generation); return "勘察因死亡、离区或超时结束。"; }
        if (!s.notice.isEmpty()) { String message=s.notice; s.notice=""; return message; }
        double dx=p.getX()-(s.center.getX()+0.5); if(dx<=-5) s.west=true; if(dx>=5) s.east=true;
        if(s.dead.size()==2 && s.west && s.east) {
            if (s.formal) { if (!s.announced) { s.announced=true; return "现场目标完成：回起点3格内，选择基础撤出或继续深入；不要超时。"; } return ""; }
            State st=state(server); st.active.remove(s.id); st.cooldown.put(p.getUUID(),System.currentTimeMillis()+300000); return "勘察完成：本场敌人不掉物品或经验；没有额外凭证或结算奖励。";
        }
        return "";
    }
    public static String deepen(ServerPlayer p,long generation) {
        MinecraftServer server=p.getServer(); if (p instanceof FakePlayer || !server.isSameThread()) return "§7[低语] 两人并肩，勘察才成程。";
        if (!epoch(server,generation)) return "旧界面已失效。";
        Session s=find(p); if (s==null || !s.formal || !ownerValid(s,server)) return "没有有效的正式勘探。";
        if (s.deepPhase!=0) return "已选择深入，不能改回基础撤出。";
        if (s.dead.size()!=2 || !s.west || !s.east) return "§7[低语] 先斩下两声兽吼，再走东西两步。";
        if (p.distanceToSqr(s.center.getX()+0.5,s.center.getY(),s.center.getZ()+0.5)>9) return "请回起点3格内选择深入。";
        for (int z : new int[]{-9,9}) {
            BlockPos q=s.center.offset(0,0,z);
            if (!s.level.hasChunkAt(q) || !inArea(s.level,q) ||
                !s.level.getBlockState(q.below()).isFaceSturdy(s.level,q.below(),net.minecraft.core.Direction.UP) ||
                !s.level.getBlockState(q).isAir() || !s.level.getBlockState(q.above()).isAir())
                return "南北取样点的已加载地面或空间不足；未放弃基础收获，仍可立即撤出。";
        }
        s.deepPhase=1; s.sampleTicks=0; s.end=s.level.getGameTime()+1200;
        return "已放弃基础收获：1200 tick内先到北侧8至11格、左右及高差2格内潜行80 tick，再去南侧同样取样并返回。";
    }
    public static String extract(ServerPlayer p,long generation,String choice) {
        MinecraftServer server=p.getServer(); if (p instanceof FakePlayer || !server.isSameThread()) return "§7[低语] 两人并肩，勘察才成程。";
        if (!epoch(server,generation)) return "旧界面已失效。";
        Session s=find(p); if (s==null || !s.formal || !ownerValid(s,server)) return "没有有效的正式勘探；没有发放材料。";
        if (s.dead.size()!=2 || !s.west || !s.east) return "§7[低语] 先斩下两声兽吼，再走东西两步。";
        if (p.distanceToSqr(s.center.getX()+0.5,s.center.getY(),s.center.getZ()+0.5)>9) return "请回起点3格内再选择撤出。";
        boolean professional="professional".equals(choice);
        if (s.deepPhase!=0 && !professional) return "已选择深入，不能领取基础材料。";
        if (professional && s.deepPhase!=3) return "请先完成深入后的南北两点取样。";
        String item = "industry".equals(choice) ? "minecraft:slime_ball" : "magic".equals(choice) ? "irons_spellbooks:arcane_essence" : professional ? "create:sturdy_sheet" : null;
        if (item==null) return "§7[低语] 先想好要带哪种收获。";
        ResourceLocation id=ResourceLocation.parse(item);
        if (!BuiltInRegistries.ITEM.containsKey(id)) return "§7[低语] 这份收获还没进营火，另选一样。";
        long now=System.currentTimeMillis();
        try { if (!rewardReady(p,now)) return "§7[低语] 好酒还需一炷香，稍后再领。"; }
        catch (RuntimeException ex) { return "§7[低语] 行囊旧账未稳，稍后再领。"; }
        int slot=p.getInventory().getFreeSlot();
        if (slot<0 || !p.getInventory().getItem(slot).isEmpty()) return "背包没有空格；请整理后在时限内重试，或自行撤离。";
        ItemStack output=new ItemStack(BuiltInRegistries.ITEM.get(id),2);
        State st=state(server);
        // 先终结本场，再记录冷却，再对已核实的空槽赋值；异常时不自动补发。
        st.active.remove(s.id); st.cooldown.put(p.getUUID(),now+300000);
        try {
            rewardData(p,true).putLong(REWARD_KEY,now);
            if (!p.getInventory().getItem(slot).isEmpty()) return "已结算但背包状态改变；请检查背包，本次不自动补发。";
            p.getInventory().setItem(slot,output);
            return "已撤出，获得"+(professional?"坚固板2":"industry".equals(choice)?"黏液球2":"奥术精华2")+"；正式领取间隔1小时。";
        } catch (RuntimeException ex) { return "§7[低语] 行囊晃了一下，稍后再清点收获。"; }
    }
}
