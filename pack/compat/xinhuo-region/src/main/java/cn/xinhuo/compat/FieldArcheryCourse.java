package cn.xinhuo.compat;

import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftbchunks.api.Protection;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import java.lang.ref.WeakReference;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.*;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceKey;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.entity.projectile.Arrow;
import net.minecraft.world.entity.projectile.Projectile;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.BlockHitResult;
import net.minecraft.world.phys.Vec3;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.event.ServerChatEvent;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.entity.player.PlayerInteractEvent;
import net.neoforged.neoforge.event.entity.living.LivingDeathEvent;
import net.neoforged.neoforge.event.server.ServerStoppedEvent;
import net.neoforged.neoforge.event.tick.PlayerTickEvent;

/** Personal, bounded practice only: no item grants, world scans or entity deletion. */
public final class FieldArcheryCourse {
    private static final String PREFIX="!射术", DATA="xinhuo_field_archery_v1";
    private static final int MAX_PLAYERS=64, MAX_SHOTS=32, MAX_RECORDS=32;
    private static final long LIMIT=120_000_000_000L, SHOT_TTL=15_000_000_000L;
    private record Target(BlockPos pos,Direction face) {}
    private record Shot(WeakReference<Projectile> arrow,long at) {}
    private static final class Course {
        final ResourceKey<Level> dimension; final BlockPos start;
        final Target[] targets=new Target[2]; int selecting=-1;
        Run run;
        Course(ResourceKey<Level> dimension,BlockPos start) {this.dimension=dimension;this.start=start;}
    }
    private static final class Run {
        final String mode;final long started;final Map<UUID,Shot> shots=new LinkedHashMap<>();
        int index,score,lastShotTick=Integer.MIN_VALUE;
        Run(String mode,long started) {this.mode=mode;this.started=started;}
    }
    private static final Map<UUID,Course> COURSES=new HashMap<>();
    private FieldArcheryCourse() {}
    public static void register() {
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,FieldArcheryCourse::chat);
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,FieldArcheryCourse::selectTarget);
        NeoForge.EVENT_BUS.addListener(FieldArcheryCourse::tick);
        NeoForge.EVENT_BUS.addListener(FieldArcheryCourse::logout);
        NeoForge.EVENT_BUS.addListener(FieldArcheryCourse::dimension);
        NeoForge.EVENT_BUS.addListener(FieldArcheryCourse::death);
        NeoForge.EVENT_BUS.addListener(FieldArcheryCourse::stopped);
    }
    private static void say(ServerPlayer p,String s) {p.displayClientMessage(Component.literal(PlayerText.prefix(s)),false);}
    private static boolean player(ServerPlayer p) {
        return !(p instanceof FakePlayer) && p.isAlive() && !p.isCreative() && !p.isSpectator() && p.getServer()!=null && p.getServer().isSameThread() &&
          p.getServer().getPlayerList().getPlayer(p.getUUID())==p;
    }
    private static boolean personal(ServerLevel l,ServerPlayer p,BlockPos pos) {
        if(!l.hasChunkAt(pos) || !FTBChunksAPI.api().isManagerLoaded()) return false;
        var c=FTBChunksAPI.api().getManager().getChunk(new ChunkDimPos(l.dimension(),Math.floorDiv(pos.getX(),16),Math.floorDiv(pos.getZ(),16)));
        if(c==null) return false;var team=c.getTeamData().getTeam();
        return team!=null && team.isPlayerTeam() && p.getUUID().equals(team.getId()) &&
          !FTBChunksAPI.api().getManager().shouldPreventInteraction(p,InteractionHand.MAIN_HAND,pos,Protection.INTERACT_BLOCK,null);
    }
    private static boolean targetValid(ServerLevel l,ServerPlayer p,Target t) {
        if(t==null || !t.face().getAxis().isHorizontal()) return false;
        BlockPos back=t.pos().relative(t.face().getOpposite());
        return personal(l,p,t.pos()) && personal(l,p,back) && l.getBlockState(t.pos()).is(Blocks.TARGET) && l.getBlockState(back).is(Blocks.STONE);
    }
    private static boolean courseValid(ServerPlayer p,Course c) {
        if(!player(p) || !p.serverLevel().dimension().equals(c.dimension) || !personal(p.serverLevel(),p,c.start)) return false;
        if(c.targets[0]==null || c.targets[1]==null || c.targets[0].pos().equals(c.targets[1].pos())) return false;
        return targetValid(p.serverLevel(),p,c.targets[0]) && targetValid(p.serverLevel(),p,c.targets[1]);
    }
    private static boolean atStart(ServerPlayer p,Course c) {return p.position().distanceToSqr(Vec3.atBottomCenterOf(c.start))<=2.25;}
    private static void cancelRun(ServerPlayer p,Course c,String reason) {if(c.run!=null) {c.run=null;say(p,"§7[低语] 这场试箭先收弓："+reason);}}
    private static void chat(ServerChatEvent e) {
        String raw=e.getRawText();if(!(raw.equals(PREFIX)||raw.startsWith(PREFIX+" "))) return;
        e.setCanceled(true);ServerPlayer p=e.getPlayer(); if(!player(p) || p.containerMenu!=p.inventoryMenu) return;
        try {
            String[] a=raw.trim().split("\\s+");
            if(a.length==2 && a[1].equals("起点")) {
                if(!personal(p.serverLevel(),p,p.blockPosition())) {say(p,"§7[低语] 起点要在自家醒着的土地上。" );return;}
                if(!COURSES.containsKey(p.getUUID()) && COURSES.size()>=MAX_PLAYERS) {say(p,"§7[低语] 靶场正忙，稍候再立桩。" );return;}
                COURSES.put(p.getUUID(),new Course(p.serverLevel().dimension(),p.blockPosition().immutable()));
                say(p,"§e[工坊] 靶位起点已立；输入 !射术 靶1 或 靶2，再到靶前持木棍潜行右键标靶。" );return;
            }
            Course c=COURSES.get(p.getUUID());if(c==null) {say(p,"§7[低语] 先在自家场地立下起点。" );return;}
            if(a.length==2 && (a[1].equals("靶1")||a[1].equals("靶2"))) {
                cancelRun(p,c,"重新标靶");c.selecting=a[1].equals("靶1")?0:1;
                say(p,"§7[低语] 到靶前持木棒潜行一点，靶背贴石。" );return;
            }
            if(a.length==2 && a[1].equals("取消")) {cancelRun(p,c,"收弓歇息");COURSES.remove(p.getUUID());say(p,"§e[工坊] 靶场已清，旧绩仍记在册。" );return;}
            if(a.length==3 && a[1].equals("开始") && (a[2].equals("近")||a[2].equals("远"))) {start(p,c,a[2]);return;}
            if(a.length==3 && a[1].equals("记录") && (a[2].equals("近")||a[2].equals("远"))) {showRecord(p,c,a[2]);return;}
            say(p,"§7[低语] 试箭口令：!射术 起点 / 靶1 / 靶2 / 开始 近 / 开始 远 / 记录 近 / 记录 远 / 取消。" );
        } catch(RuntimeException | LinkageError ex) {Course c=COURSES.get(p.getUUID());if(c!=null)c.run=null;say(p,"§7[低语] 靶场风急，这场先收弓。" );}
    }
    private static void selectTarget(PlayerInteractEvent.RightClickBlock e) {
        if(!(e.getEntity() instanceof ServerPlayer p) || !player(p) || e.getHand()!=InteractionHand.MAIN_HAND || !p.isShiftKeyDown() ||
           !p.getMainHandItem().is(Items.STICK) || !(e.getLevel() instanceof ServerLevel l)) return;
        Course c=COURSES.get(p.getUUID());if(c==null || c.selecting<0) return;
        BlockPos pos=e.getPos();if(!l.hasChunkAt(pos) || !l.getBlockState(pos).is(Blocks.TARGET)) return;
        e.setCanceled(true);e.setCancellationResult(InteractionResult.CONSUME);
        try {
            Direction face=e.getFace();Target t=new Target(pos.immutable(),face);
            if(!l.dimension().equals(c.dimension) || p.distanceToSqr(Vec3.atCenterOf(pos))>36 || !targetValid(l,p,t) ||
                Vec3.atBottomCenterOf(c.start).distanceToSqr(Vec3.atCenterOf(pos))>24*24) {
                say(p,"§7[低语] 靶要立在24步内，靶背贴石。" );return;
            }
            int which=c.selecting;c.targets[which]=t;c.selecting=-1;
            say(p,"§e[工坊] 第"+(which+1)+"靶已标稳；回起点输入 !射术 开始 近 或 远。" );
        } catch(RuntimeException | LinkageError ex) {c.selecting=-1;say(p,"§7[低语] 这面靶没认稳，靠近些再点。" );}
    }
    private static boolean distanceValid(Course c,String mode) {
        double min=mode.equals("近")?5:12, max=mode.equals("近")?12:24;
        Vec3 origin=Vec3.atBottomCenterOf(c.start);
        for(Target t:c.targets) {double d=origin.distanceTo(Vec3.atCenterOf(t.pos())); if(d<min || d>max) return false;}
        return true;
    }
    private static void start(ServerPlayer p,Course c,String mode) {
        c.run=null;
        if(!courseValid(p,c) || !atStart(p,c) || !distanceValid(c,mode)) {say(p,"§7[低语] 回到起点且两靶背石立稳后再开弓（近程 5–12 格，远程 12–24 格）。" );return;}
        c.selecting=-1;c.run=new Run(mode,System.nanoTime());
        say(p,"§e[工坊] 试箭开始！120 秒内立足起点依次射中第 1、2 靶（每靶至少 "+(mode.equals("近")?10:5)+" 分）。" );
    }
    public static void launched(ServerLevel level,Entity entity,net.minecraft.world.entity.LivingEntity shooter,ItemStack weapon) {
        if(!(shooter instanceof ServerPlayer p) || !player(p) || entity.getClass()!=Arrow.class || !(entity instanceof Arrow arrow) || arrow.getOwner()!=p ||
           !(weapon.is(Items.BOW)||weapon.is(Items.CROSSBOW)) || p.serverLevel()!=level) return;
        ItemStack ammo=arrow.getPickupItemStackOrigin();if(ammo==null || !ammo.is(Items.ARROW) || !ammo.isComponentsPatchEmpty()) return;
        Course c=COURSES.get(p.getUUID());if(c==null || c.run==null) return;
        try {
            Run r=c.run;long now=System.nanoTime();int tick=p.getServer().getTickCount();
            if(!validRun(p,c,now)) {cancelRun(p,c,"离开起点、场地变化或超时");return;}
            if(r.lastShotTick==tick) return;
            r.lastShotTick=tick;r.shots.entrySet().removeIf(x->now-x.getValue().at()>SHOT_TTL || x.getValue().arrow().get()==null);
            if(r.shots.size()<MAX_SHOTS)r.shots.put(arrow.getUUID(),new Shot(new WeakReference<>(arrow),now));
        } catch(RuntimeException | LinkageError ex) {cancelRun(p,c,"弓弦忽乱，暂歇片刻");}
    }
    private static boolean validRun(ServerPlayer p,Course c,long now) {
        return c.run!=null && now-c.run.started<=LIMIT && atStart(p,c) && courseValid(p,c);
    }
    public static void hit(Level level,BlockHitResult hit,Projectile projectile) {
        if(!(level instanceof ServerLevel l) || !(projectile.getOwner() instanceof ServerPlayer p) || !player(p) || p.serverLevel()!=l) return;
        Course c=COURSES.get(p.getUUID());if(c==null || c.run==null) return;
        try {
            Run r=c.run;long now=System.nanoTime();Shot shot=r.shots.remove(projectile.getUUID());
            if(shot==null || shot.arrow().get()!=projectile || now-shot.at()>SHOT_TTL) return;
            if(!validRun(p,c,now)) {cancelRun(p,c,"离开起点、场地变化或超时");return;}
            Target target=c.targets[r.index];
            if(!target.pos().equals(hit.getBlockPos()) || target.face()!=hit.getDirection()) {say(p,"§7[低语] 这一箭偏了靶序或正面，再搭一箭试试。" );return;}
            int score=score(hit);if(score<(r.mode.equals("近")?10:5)) {say(p,"§7[低语] 本箭 "+score+" 分，力道尚欠些火候，再射一箭。" );return;}
            r.score+=score;r.index++;
            if(r.index<2) {say(p,"§e[工坊] 第 1 靶 "+score+" 分！瞄准第 2 靶。" );return;}
            long ms=(now-r.started)/1_000_000L;String mode=r.mode;int total=r.score;c.run=null;
            String sec=String.format(java.util.Locale.ROOT,"%.1f",ms/1000.0);
            say(p,"§e[工坊] 箭中靶心！"+mode+"程成绩 "+total+" / 30 分（用时 "+sec+" 秒）");
            writeRecord(p,c,mode,total,ms);
        } catch(RuntimeException | LinkageError ex) {cancelRun(p,c,"风势忽变，暂歇片刻");}
    }
    private static int score(BlockHitResult hit) {
        Vec3 v=hit.getLocation();double x=Math.abs((v.x-Math.floor(v.x))-.5),y=Math.abs((v.y-Math.floor(v.y))-.5),z=Math.abs((v.z-Math.floor(v.z))-.5);
        double d=hit.getDirection().getAxis()==Direction.Axis.Z?Math.max(x,y):Math.max(z,y);
        return Math.max(1,(int)Math.ceil(15*Math.max(0,Math.min(1,(.5-d)/.5))));
    }
    private static void tick(PlayerTickEvent.Post e) {
        if(!(e.getEntity() instanceof ServerPlayer p) || p.tickCount%10!=0) return;
        Course c=COURSES.get(p.getUUID());if(c==null || c.run==null) return;
        try {if(!validRun(p,c,System.nanoTime()))cancelRun(p,c,"离开起点、场地变化或超时");}
        catch(RuntimeException | LinkageError ex) {cancelRun(p,c,"场地暂歇");}
    }
    private static void logout(PlayerEvent.PlayerLoggedOutEvent e) {COURSES.remove(e.getEntity().getUUID());}
    private static void dimension(PlayerEvent.PlayerChangedDimensionEvent e) {COURSES.remove(e.getEntity().getUUID());}
    private static void death(LivingDeathEvent e) {
        if(e.getEntity() instanceof ServerPlayer p) {Course c=COURSES.get(p.getUUID());if(c!=null)cancelRun(p,c,"§7[低语] 火光暗了，试箭收弓。");}
    }
    private static void stopped(ServerStoppedEvent e) {COURSES.clear();}
    private static String key(Course c,String mode) {
        String raw=c.dimension.location()+"|"+c.start.asLong()+"|"+c.targets[0].pos().asLong()+"|"+c.targets[0].face().getName()+"|"+c.targets[1].pos().asLong()+"|"+c.targets[1].face().getName()+"|"+mode;
        try {return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(raw.getBytes(StandardCharsets.UTF_8)));}
        catch(NoSuchAlgorithmException ex) {throw new IllegalStateException(ex);}
    }
    private static CompoundTag records(ServerPlayer p,boolean create) {
        CompoundTag root=p.getPersistentData();String persisted=Player.PERSISTED_NBT_TAG;
        if(root.contains(persisted) && !root.contains(persisted,10)) return null;
        CompoundTag saved=root.contains(persisted,10)?root.getCompound(persisted):new CompoundTag();
        if(saved.contains(DATA) && !saved.contains(DATA,10))return null;
        CompoundTag records=saved.contains(DATA,10)?saved.getCompound(DATA):new CompoundTag();
        if(records.size()>MAX_RECORDS) return null;
        if(create) {if(!saved.contains(DATA))saved.put(DATA,records);if(!root.contains(persisted))root.put(persisted,saved);}
        return records;
    }
    private static boolean validRecord(CompoundTag entry) {
        return entry.contains("score",3) && entry.contains("ms",4) && entry.getInt("score")>=2 && entry.getInt("score")<=30 && entry.getLong("ms")>=0 && entry.getLong("ms")<=120000;
    }
    private static void writeRecord(ServerPlayer p,Course c,String mode,int score,long ms) {
        CompoundTag data=records(p,false);if(data==null) {say(p,"§7[低语] 旧榜墨迹不清，暂未落笔。" );return;}
        String k=key(c,mode);
        if(data.contains(k) && (!data.contains(k,10) || !validRecord(data.getCompound(k)))) {say(p,"§7[低语] 这座靶场的旧榜已糊，暂未覆写。" );return;}
        if(!data.contains(k) && data.size()>=MAX_RECORDS) {say(p,"§7[低语] 靶场名册已满 32 处，旧榜不动。" );return;}
        if(data.contains(k)) {CompoundTag old=data.getCompound(k);int prior=old.getInt("score");long time=old.getLong("ms");
            if(score<prior || (score==prior && ms>=time)) {
                String oldSec=String.format(java.util.Locale.ROOT,"%.1f",time/1000.0);
                say(p,"§7[低语] 最佳纪录仍是 "+prior+" / 30 分（用时 "+oldSec+" 秒）。" );return;}}
        CompoundTag target=records(p,true);if(target==null) {say(p,"§7[低语] 榜册眼下翻不开，旧榜照旧。" );return;}
        CompoundTag entry=new CompoundTag();entry.putInt("score",score);entry.putLong("ms",ms);target.put(k,entry);
        say(p,"§e[工坊] 刷新了你的靶场最佳纪录！" );
    }
    private static void showRecord(ServerPlayer p,Course c,String mode) {
        if(!courseValid(p,c) || !distanceValid(c,mode)) {say(p,"§7[低语] 先立稳起点与两座靶再翻榜。" );return;}
        CompoundTag data=records(p,false);if(data==null) {say(p,"§7[低语] 榜册墨迹不清，暂且合上。" );return;}
        String k=key(c,mode);if(!data.contains(k)) {say(p,"§7[低语] 这座"+mode+"程靶场尚未留下最佳纪录。" );return;}
        if(!data.contains(k,10) || !validRecord(data.getCompound(k))) {say(p,"§7[低语] 这处旧榜已糊，改日重立便是。" );return;}
        CompoundTag r=data.getCompound(k);
        String sec=String.format(java.util.Locale.ROOT,"%.1f",r.getLong("ms")/1000.0);
        say(p,"§e[工坊] "+mode+"程个人最佳："+r.getInt("score")+" / 30 分（用时 "+sec+" 秒）。" );
    }
}
