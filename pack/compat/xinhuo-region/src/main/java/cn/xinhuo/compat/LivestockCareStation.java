package cn.xinhuo.compat;

import com.hollingsworth.arsnouveau.common.block.tile.SourceJarTile;
import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftbchunks.api.Protection;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import java.lang.ref.WeakReference;
import java.util.*;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceKey;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.animal.Animal;
import net.minecraft.world.entity.animal.Chicken;
import net.minecraft.world.entity.animal.Cow;
import net.minecraft.world.entity.animal.Pig;
import net.minecraft.world.entity.animal.Sheep;
import net.minecraft.world.item.Item;
import net.minecraft.world.item.ItemStack;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.Level;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.phys.AABB;
import net.minecraft.world.phys.Vec3;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.entity.player.PlayerInteractEvent;
import net.neoforged.neoforge.event.server.ServerStoppedEvent;

/** One explicit treatment using a selected exact source jar; no ownership claim or background search. */
public final class LivestockCareStation {
    private static final ResourceLocation JAR=ResourceLocation.parse("ars_nouveau:source_jar");
    private static final long TTL=30_000_000_000L;
    private static final int MAX=128,MAX_RECENT=256,SOURCE=100;
    private record Selection(ResourceKey<Level> dimension,BlockPos pos,WeakReference<SourceJarTile> jar,
                             int slot,ItemStack feed,Item item,int count,long at) {}
    private record Recent(UUID animal,long at) {}
    private static final Map<UUID,Selection> SELECTED=new HashMap<>();
    private static final Map<UUID,Recent> RECENT=new HashMap<>();
    private static boolean busy;
    private LivestockCareStation() {}
    public static void register() {
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,LivestockCareStation::select);
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,LivestockCareStation::interact);
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,LivestockCareStation::interactSpecific);
        NeoForge.EVENT_BUS.addListener(LivestockCareStation::logout);
        NeoForge.EVENT_BUS.addListener(LivestockCareStation::stopped);
    }
    private static void say(ServerPlayer p,String text) {p.displayClientMessage(Component.literal(PlayerText.prefix(text)),true);}
    private static boolean player(ServerPlayer p) {
        return !(p instanceof FakePlayer) && p.isAlive() && !p.isCreative() && !p.isSpectator() && p.getServer()!=null && p.getServer().isSameThread() &&
          p.getServer().getPlayerList().getPlayer(p.getUUID())==p && p.containerMenu==p.inventoryMenu;
    }
    private static boolean personal(ServerLevel l,ServerPlayer p,BlockPos pos,Protection action,Entity entity) {
        if(!l.hasChunkAt(pos) || !FTBChunksAPI.api().isManagerLoaded()) return false;
        var c=FTBChunksAPI.api().getManager().getChunk(new ChunkDimPos(l.dimension(),Math.floorDiv(pos.getX(),16),Math.floorDiv(pos.getZ(),16)));
        if(c==null)return false;var team=c.getTeamData().getTeam();
        return team!=null && team.isPlayerTeam() && p.getUUID().equals(team.getId()) &&
          !FTBChunksAPI.api().getManager().shouldPreventInteraction(p,InteractionHand.MAIN_HAND,pos,action,entity);
    }
    private static boolean animalLand(ServerLevel l,ServerPlayer p,Animal a) {
        AABB box=a.getBoundingBox();
        int minX=Math.floorDiv((int)Math.floor(box.minX),16),maxX=Math.floorDiv((int)Math.floor(box.maxX-1e-7),16);
        int minZ=Math.floorDiv((int)Math.floor(box.minZ),16),maxZ=Math.floorDiv((int)Math.floor(box.maxZ-1e-7),16);
        if(maxX<minX || maxZ<minZ || maxX-minX>1 || maxZ-minZ>1) return false;
        for(int x=minX;x<=maxX;x++) for(int z=minZ;z<=maxZ;z++) {
            BlockPos pos=new BlockPos(x*16,a.blockPosition().getY(),z*16);
            if(!personal(l,p,pos,Protection.INTERACT_ENTITY,a)) return false;
        }
        return true;
    }
    private static boolean jarValid(ServerLevel l,ServerPlayer p,BlockPos pos,SourceJarTile jar) {
        BlockPos base=pos.below();
        return l.hasChunkAt(pos) && l.hasChunkAt(base) && l.getBlockEntity(pos)==jar && !jar.isRemoved() && jar.getClass()==SourceJarTile.class &&
          JAR.equals(BuiltInRegistries.BLOCK.getKey(l.getBlockState(pos).getBlock())) && l.getBlockState(base).is(Blocks.HAY_BLOCK) &&
          personal(l,p,pos,Protection.INTERACT_BLOCK,null) && personal(l,p,base,Protection.INTERACT_BLOCK,null);
    }
    private static boolean supported(Animal a) {
        return a.getClass()==Cow.class || a.getClass()==Sheep.class || a.getClass()==Pig.class || a.getClass()==Chicken.class;
    }
    private static boolean correctFeed(Animal a,ItemStack feed) {
        if(!feed.isComponentsPatchEmpty() || feed.isEmpty() || feed.getCount()>64) return false;
        boolean type=(a.getClass()==Cow.class || a.getClass()==Sheep.class)?feed.is(Items.WHEAT):
          a.getClass()==Pig.class?feed.is(Items.CARROT):a.getClass()==Chicken.class && feed.is(Items.WHEAT_SEEDS);
        return type && a.isFood(feed);
    }
    private static void select(PlayerInteractEvent.RightClickBlock e) {
        if(!(e.getEntity() instanceof ServerPlayer p) || !player(p) || !(e.getLevel() instanceof ServerLevel l) ||
           e.getHand()!=InteractionHand.MAIN_HAND || !p.isShiftKeyDown())return;
        ItemStack feed=p.getMainHandItem();
        if(feed.isEmpty() || !feed.isComponentsPatchEmpty() || !(feed.is(Items.WHEAT)||feed.is(Items.CARROT)||feed.is(Items.WHEAT_SEEDS)))return;
        BlockPos pos=e.getPos();if(!l.hasChunkAt(pos) || !JAR.equals(BuiltInRegistries.BLOCK.getKey(l.getBlockState(pos).getBlock())) ||
          !l.hasChunkAt(pos.below()) || !l.getBlockState(pos.below()).is(Blocks.HAY_BLOCK))return;
        e.setCanceled(true);e.setCancellationResult(InteractionResult.CONSUME);
        try {
            SELECTED.remove(p.getUUID());long now=System.nanoTime();SELECTED.entrySet().removeIf(x->now-x.getValue().at()>TTL);
            if(busy || SELECTED.size()>=MAX || p.distanceToSqr(Vec3.atCenterOf(pos))>36 ||
               !(l.getBlockEntity(pos) instanceof SourceJarTile jar) || !jarValid(l,p,pos,jar) ||
               feed.getCount()>64 || p.getInventory().selected<0 || p.getInventory().selected>=9) {
                say(p,"§7[低语] 自家院内放普通魔源罐，罐下垫干草块。" );return;
            }
            SELECTED.put(p.getUUID(),new Selection(l.dimension(),pos.immutable(),new WeakReference<>(jar),p.getInventory().selected,feed,feed.getItem(),feed.getCount(),now));
            say(p,"§e[工坊] 护理点已认准；30秒内持同把饲料，潜行右键附近受伤的成年牲畜。");
        } catch(RuntimeException | LinkageError ex) {SELECTED.remove(p.getUUID());say(p,"§7[低语] 先站在自家院里的干草魔源罐旁再点。");}
    }
    private static void interact(PlayerInteractEvent.EntityInteract e) {
        handle(e.getEntity(),e.getHand(),e.getTarget(),()->{e.setCanceled(true);e.setCancellationResult(InteractionResult.CONSUME);});
    }
    private static void interactSpecific(PlayerInteractEvent.EntityInteractSpecific e) {
        handle(e.getEntity(),e.getHand(),e.getTarget(),()->{e.setCanceled(true);e.setCancellationResult(InteractionResult.CONSUME);});
    }
    private static void handle(net.minecraft.world.entity.player.Player user,InteractionHand hand,Entity target,Runnable cancel) {
        if(!(user instanceof ServerPlayer p) || !p.isShiftKeyDown() || !(target instanceof Animal a) || !supported(a) ||
           p.getServer()==null || !p.getServer().isSameThread())return;
        long now=System.nanoTime();
        RECENT.entrySet().removeIf(x->now-x.getValue().at()>TTL);
        Recent r=RECENT.get(p.getUUID());
        Selection s=SELECTED.get(p.getUUID());
        if(s==null) {if(r!=null && r.animal().equals(a.getUUID()))cancel.run();return;}
        // Cancel the native feed path before any callback or consumption.
        cancel.run();
        if(!player(p)) {SELECTED.remove(p.getUUID(),s);return;}
        if(hand!=InteractionHand.MAIN_HAND)return;
        if(RECENT.size()>=MAX_RECENT && r==null) {say(p,"§7[低语] 兽栏正忙，饲料未动。");return;}
        SELECTED.remove(p.getUUID(),s);
        RECENT.put(p.getUUID(),new Recent(a.getUUID(),now));
        treat(p,a,s);
    }
    private static boolean animalValid(ServerLevel l,ServerPlayer p,Animal a,BlockPos jarPos) {
        float hp=a.getHealth(),max=a.getMaxHealth();
        return supported(a) && (!(a instanceof Pig pig) || !pig.isSaddled()) && a.level()==l && a.isAlive() && !a.isRemoved() && !a.isBaby() && !a.isPassenger() && !a.isVehicle() && !a.isLeashed() &&
          Float.isFinite(hp) && Float.isFinite(max) && hp>0 && hp<max && p.distanceToSqr(a)<=36 && a.distanceToSqr(Vec3.atCenterOf(jarPos))<=64 && animalLand(l,p,a);
    }
    private static boolean uniqueFeed(ServerPlayer p,Selection s) {
        var inv=p.getInventory();
        if(inv.items.size()!=36) return false;
        for(int i=0;i<36;i++) if(i!=s.slot() && inv.items.get(i)==s.feed()) return false;
        for(ItemStack stack:inv.armor) if(stack==s.feed()) return false;
        for(ItemStack stack:inv.offhand) if(stack==s.feed()) return false;
        return true;
    }
    private static boolean ready(ServerPlayer p,Animal a,Selection s,SourceJarTile jar,ServerLevel l) {
        return player(p) && p.isShiftKeyDown() && System.nanoTime()-s.at()<=TTL && l.dimension().equals(s.dimension()) && p.serverLevel()==l &&
          p.distanceToSqr(Vec3.atCenterOf(s.pos()))<=36 && jarValid(l,p,s.pos(),jar) && animalValid(l,p,a,s.pos()) &&
          p.getInventory().selected==s.slot() && p.getInventory().items.get(s.slot())==s.feed() && s.feed().getCount()==s.count() &&
          s.feed().getItem()==s.item() && correctFeed(a,s.feed()) && uniqueFeed(p,s);
    }
    private static void treat(ServerPlayer p,Animal a,Selection s) {
        boolean committing=false,locked=false;
        try {
            if(busy) {say(p,"§7[低语] 正在照料，饲料未动。");return;}
            busy=true;locked=true;ServerLevel l=p.serverLevel();SourceJarTile jar=s.jar().get();
            if(jar==null || !ready(p,a,s,jar,l)) {
                say(p,"§7[低语] 靠近些，认准牲畜和那只罐，饲料未动。");return;
            }
            var storage=jar.getSourceStorage();
            if(!storage.getClass().getName().equals("com.hollingsworth.arsnouveau.common.block.tile.SourceJarTile$1") ||
               storage.getSource()<SOURCE || storage.getSource()>storage.getSourceCapacity()) {say(p,"§7[低语] 罐里还差百点魔源，先蓄满再来。");return;}
            int count=s.count();
            ItemStack remaining=count==1?ItemStack.EMPTY:s.feed().copyWithCount(count-1);
            if(!ready(p,a,s,jar,l) || jar.getSourceStorage()!=storage) {say(p,"§7[低语] 手边或魔源罐起了变化，饲料未动。");return;}
            int source=storage.getSource();
            if(source<SOURCE || source>storage.getSourceCapacity()) {say(p,"§7[低语] 魔源刚被用掉些，饲料未动。");return;}
            // Prebuilt replacement prevents mutation of any other reference to the original stack.
            committing=true;storage.setSource(source-SOURCE);p.getInventory().items.set(s.slot(),remaining);
            p.getInventory().setChanged();jar.updateBlock();p.inventoryMenu.broadcastChanges();
            if(!player(p) || p.serverLevel()!=l || p.getInventory().selected!=s.slot() || p.getInventory().items.get(s.slot())!=remaining ||
               remaining.getCount()!=count-1 || !jarValid(l,p,s.pos(),jar) || p.distanceToSqr(Vec3.atCenterOf(s.pos()))>36 || !animalValid(l,p,a,s.pos())) {
                say(p,"§7[低语] 兽群跑开了，余下魔源先收好。");return;
            }
            float before=a.getHealth();a.heal(Math.min(4.0f,a.getMaxHealth()-before));float after=a.getHealth();
            float gain=Math.max(0f,after-before);
            say(p,gain>0?"§7[低语] 暖润的魔源拂过牧群，小家伙恢复了精神（生命 +" + String.format(java.util.Locale.ROOT, "%.1f", gain) + "）":"§7[低语] 小家伙精神尚好，喝了口温水又去吃草了。");
        } catch(RuntimeException | LinkageError ex) {
            say(p,committing?"§7[低语] 护理途中风晃了一下，稍后再试。":"§7[低语] 兽栏暂歇，饲料未动。" );
        } finally {if(locked)busy=false;}
    }
    private static void logout(PlayerEvent.PlayerLoggedOutEvent e) {SELECTED.remove(e.getEntity().getUUID());RECENT.remove(e.getEntity().getUUID());}
    private static void stopped(ServerStoppedEvent e) {SELECTED.clear();RECENT.clear();busy=false;}
}
