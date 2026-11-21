package cn.xinhuo.compat;

import cn.xinhuo.region.mixin.AircraftSupplyAccessMixin;
import com.simibubi.create.content.fluids.tank.FluidTankBlockEntity;
import com.simibubi.create.foundation.fluid.SmartFluidTank;
import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftbchunks.api.Protection;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import java.lang.ref.WeakReference;
import java.util.*;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.GlobalPos;
import net.minecraft.core.HolderLookup;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.Tag;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.block.FarmBlock;
import net.minecraft.world.level.material.Fluids;
import net.minecraft.world.level.saveddata.SavedData;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.IOUtilities;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.entity.player.PlayerInteractEvent;
import net.neoforged.neoforge.event.server.ServerStartedEvent;
import net.neoforged.neoforge.event.tick.ServerTickEvent;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.fluids.FluidStack;

/** Owner-authorized sites, persisted by the overworld and revalidated before work. */
public final class FieldWaterIrrigation {
    private static final ResourceLocation TANK=ResourceLocation.parse("create:fluid_tank");
    private static final int MAX_SITES=128, BUDGET=4, WATER=20;
    private static final long SWEEP_REST=100;
    private static final Map<GlobalPos,Site> SITES=new HashMap<>();
    private static final Map<UUID,GlobalPos> OWNERS=new HashMap<>();
    private static final ArrayDeque<Site> QUEUE=new ArrayDeque<>();
    private static boolean busy;
    private static final String NAME="xinhuo_field_irrigation_v1";
    private static final SavedData.Factory<Store> FACTORY=new SavedData.Factory<>(Store::new,Store::load);
    private static final class Site {
        final GlobalPos location; final UUID owner; WeakReference<FluidTankBlockEntity> tank;
        int cursor; long nextAt;
        Site(GlobalPos loc,UUID owner,FluidTankBlockEntity tank) {this.location=loc;this.owner=owner;this.tank=new WeakReference<>(tank);}
    }
    private static final class Store extends SavedData {
        private final Map<GlobalPos,PersistentSite> sites=new LinkedHashMap<>();
        private Store() {}
        private static Store load(CompoundTag tag,HolderLookup.Provider registries) {
            Store store=new Store();
            try {
                if(!tag.getAllKeys().equals(Set.of("version","entries")) || !tag.contains("version",Tag.TAG_INT) ||
                   tag.getInt("version")!=1 || !tag.contains("entries",Tag.TAG_LIST)) return store;
                ListTag list=(ListTag)tag.get("entries");
                if(list.size()>MAX_SITES || (!list.isEmpty() && list.getElementType()!=Tag.TAG_COMPOUND)) return new Store();
                for(int i=0;i<list.size();i++) {
                    CompoundTag row=list.getCompound(i);
                    if(!row.getAllKeys().equals(Set.of("owner","dimension","x","y","z","cursor","nextAt")) ||
                       !row.hasUUID("owner") || !row.contains("dimension",Tag.TAG_STRING) ||
                       !row.contains("x",Tag.TAG_INT) || !row.contains("y",Tag.TAG_INT) ||
                       !row.contains("z",Tag.TAG_INT) || !row.contains("cursor",Tag.TAG_INT) ||
                       !row.contains("nextAt",Tag.TAG_LONG) || row.getInt("cursor")<0 || row.getInt("cursor")>24)
                        return new Store();
                    ResourceLocation dimension=ResourceLocation.tryParse(row.getString("dimension"));
                    if(dimension==null || !dimension.toString().equals(row.getString("dimension"))) return new Store();
                    GlobalPos location=GlobalPos.of(net.minecraft.resources.ResourceKey.create(
                        net.minecraft.core.registries.Registries.DIMENSION,dimension),
                        new BlockPos(row.getInt("x"),row.getInt("y"),row.getInt("z")));
                    PersistentSite site=new PersistentSite(location,row.getUUID("owner"),row.getInt("cursor"),row.getLong("nextAt"));
                    if(store.sites.putIfAbsent(site.location,site)!=null) return new Store();
                }
            } catch(RuntimeException ignored) { return new Store(); }
            return store;
        }
        @Override public CompoundTag save(CompoundTag tag,HolderLookup.Provider registries) {
            tag.putInt("version",1);
            ListTag list=new ListTag();
            for(PersistentSite site:sites.values()) {
                CompoundTag row=new CompoundTag();
                row.putUUID("owner",site.owner); row.putString("dimension",site.location.dimension().location().toString());
                row.putInt("x",site.location.pos().getX()); row.putInt("y",site.location.pos().getY());
                row.putInt("z",site.location.pos().getZ()); row.putInt("cursor",site.cursor); row.putLong("nextAt",site.nextAt);
                list.add(row);
            }
            tag.put("entries",list); return tag;
        }
    }
    private static final class PersistentSite {
        final GlobalPos location; final UUID owner; int cursor; long nextAt;
        PersistentSite(GlobalPos location,UUID owner,int cursor,long nextAt) {
            this.location=location; this.owner=owner; this.cursor=cursor; this.nextAt=nextAt;
        }
    }
    private FieldWaterIrrigation() {}
    /** Read-only count for the isolated verification harness; no identity or position is exposed. */
    public static int siteCount() { return SITES.size(); }
    public static void register() {
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,FieldWaterIrrigation::select);
        NeoForge.EVENT_BUS.addListener(FieldWaterIrrigation::tick);
        NeoForge.EVENT_BUS.addListener(EventPriority.HIGHEST,FieldWaterIrrigation::started);
    }
    private static void say(ServerPlayer p,String s) { p.displayClientMessage(Component.literal(PlayerText.prefix(s)),true); }
    private static boolean personal(ServerLevel l,ServerPlayer p,BlockPos pos,Protection action) {
        if(!l.hasChunkAt(pos) || !FTBChunksAPI.api().isManagerLoaded()) return false;
        var claim=FTBChunksAPI.api().getManager().getChunk(new ChunkDimPos(l.dimension(),Math.floorDiv(pos.getX(),16),Math.floorDiv(pos.getZ(),16)));
        if(claim==null) return false;
        var team=claim.getTeamData().getTeam();
        return team!=null && team.isPlayerTeam() && p.getUUID().equals(team.getId()) &&
          !FTBChunksAPI.api().getManager().shouldPreventInteraction(p,InteractionHand.MAIN_HAND,pos,action,null);
    }
    private static boolean singleTank(ServerLevel l,BlockPos pos,FluidTankBlockEntity tank) {
        if(!l.hasChunkAt(pos) || l.getBlockEntity(pos)!=tank || tank.isRemoved() || tank.getClass()!=FluidTankBlockEntity.class ||
           !TANK.equals(BuiltInRegistries.BLOCK.getKey(l.getBlockState(pos).getBlock())) || !tank.isController() || tank.getControllerBE()!=tank ||
           tank.getWidth()!=1 || tank.getHeight()!=1 || ((AircraftSupplyAccessMixin.Tank)(Object)tank).xinhuo$pendingConnectivity() ||
           tank.getTankInventory().getClass()!=SmartFluidTank.class) return false;
        for(Direction d:Direction.values()) {
            BlockPos near=pos.relative(d); if(!l.hasChunkAt(near)) return false;
            if(l.getBlockEntity(near) instanceof FluidTankBlockEntity || TANK.equals(BuiltInRegistries.BLOCK.getKey(l.getBlockState(near).getBlock()))) return false;
        }
        return true;
    }
    private static boolean neighborsLoaded(ServerLevel l,BlockPos pos) {
        for(Direction d:Direction.values()) if(!l.hasChunkAt(pos.relative(d))) return false;
        return true;
    }
    private static boolean stand(ServerLevel l,BlockPos pos) {
        if(!l.hasChunkAt(pos)) return false;
        var state=l.getBlockState(pos); return state.is(Blocks.CAULDRON) || state.is(Blocks.WATER_CAULDRON);
    }
    private static void remove(Site s) { SITES.remove(s.location,s); OWNERS.remove(s.owner,s.location); QUEUE.remove(s); }
    private static void remove(ServerLevel level,Site s) { remove(s); commit(level,s,false); }
    private static Store store(ServerLevel level) { return level.getServer().overworld().getDataStorage().computeIfAbsent(FACTORY,NAME); }
    private static void started(ServerStartedEvent event) {
        if(!event.getServer().isSameThread()) return;
        SITES.clear(); OWNERS.clear(); QUEUE.clear(); busy=false;
        Store saved=store(event.getServer().overworld());
        if(saved==null || saved.sites.isEmpty()) return;
        Set<UUID> owners=new HashSet<>();
        List<PersistentSite> savedSites=List.copyOf(saved.sites.values());
        for(PersistentSite savedSite:savedSites) {
            if(SITES.size()>=MAX_SITES || !owners.add(savedSite.owner) || SITES.containsKey(savedSite.location)) continue;
            Site site=new Site(savedSite.location,savedSite.owner,null);
            site.cursor=savedSite.cursor; site.nextAt=savedSite.nextAt;
            SITES.put(site.location,site); OWNERS.put(site.owner,site.location); QUEUE.addLast(site);
        }
    }
    private static boolean commit(ServerLevel level,Site site,boolean add) {
        try {
            Store store=store(level);
            if(add) {
                PersistentSite persistentSite=new PersistentSite(site.location,site.owner,site.cursor,site.nextAt);
                store.sites.put(site.location,persistentSite);
            } else store.sites.remove(site.location);
            store.setDirty();
            level.getServer().overworld().getDataStorage().save();
            IOUtilities.waitUntilIOWorkerComplete();
            return true;
        } catch(RuntimeException | LinkageError failure) {
            return false;
        }
    }
    private static void select(PlayerInteractEvent.RightClickBlock e) {
        if(!(e.getEntity() instanceof ServerPlayer p) || p instanceof FakePlayer || !(e.getLevel() instanceof ServerLevel l) ||
           e.getHand()!=InteractionHand.MAIN_HAND || !p.isShiftKeyDown() || !p.getMainHandItem().is(Items.WOODEN_HOE) ||
           !p.isAlive() || p.isCreative() || p.isSpectator() || !p.getServer().isSameThread() ||
           p.getServer().getPlayerList().getPlayer(p.getUUID())!=p || p.containerMenu!=p.inventoryMenu) return;
        BlockPos pos=e.getPos(); if(!l.hasChunkAt(pos) || !TANK.equals(BuiltInRegistries.BLOCK.getKey(l.getBlockState(pos).getBlock()))) return;
        GlobalPos key=GlobalPos.of(l.dimension(),pos); Site existing=SITES.get(key);
        if(existing==null && !stand(l,pos.below())) return;
        e.setCanceled(true);e.setCancellationResult(InteractionResult.CONSUME);
        Site added=null;
        try {
            if(busy) { say(p,"§7[低语] 水轮还在转，稍候片刻。");return; }
            if(existing!=null && existing.owner.equals(p.getUUID())) { remove(l,existing);say(p,"§b[行旅] 水罐解约，田垄交还风雨。");return; }
            if(existing!=null || OWNERS.containsKey(p.getUUID()) || SITES.size()>=MAX_SITES ||
                p.distanceToSqr(pos.getX()+0.5,pos.getY()+0.5,pos.getZ()+0.5)>36 ||
                !personal(l,p,pos,Protection.INTERACT_BLOCK) || !personal(l,p,pos.below(),Protection.EDIT_BLOCK) || !stand(l,pos.below()) ||
                !(l.getBlockEntity(pos) instanceof FluidTankBlockEntity tank) || !singleTank(l,pos,tank)) {
                say(p,"§7[低语] 需一圈自家领地、独立水罐与锅座；一处田配一处水。" );return;
            }
            Site site=new Site(key,p.getUUID(),tank); added=site; SITES.put(key,site);OWNERS.put(p.getUUID(),key);QUEUE.addLast(site);
            if(!commit(l,site,true)) {
                remove(site);
                say(p,"§7[低语] 水路未写稳，稍后再认这片田。");
                return;
            }
            say(p,"§b[行旅] 水罐已认下这片田；供上清水，春泥自会润泽。" );
        } catch(RuntimeException | LinkageError ex) { if(added!=null) remove(l,added); say(p,"§7[低语] 领地或水罐还没安置妥当。" ); }
    }
    private static void tick(ServerTickEvent.Post e) {
        if(busy || !e.getServer().isSameThread()) return;
        int n=Math.min(BUDGET,QUEUE.size());
        for(int i=0;i<n;i++) {
            Site s=QUEUE.pollFirst(); if(s==null) break;
            if(SITES.get(s.location)!=s) continue;
            boolean keep=false;busy=true;
            try { keep=step(e.getServer(),s); }
            catch(RuntimeException | LinkageError ex) {
                ServerLevel level=e.getServer().getLevel(s.location.dimension());
                if(level!=null) remove(level,s); else remove(s);
                try {
                    ServerPlayer p=e.getServer().getPlayerList().getPlayer(s.owner);
                    if(p!=null) say(p,"§7[低语] 水路散了，重新绑一次水罐即可。" );
                } catch(RuntimeException | LinkageError ignored) { }
            } finally { busy=false; }
            if(keep && SITES.get(s.location)==s) QUEUE.addLast(s);
            else {
                ServerLevel level=e.getServer().getLevel(s.location.dimension());
                if(level!=null) remove(level,s); else remove(s);
            }
        }
    }
    private static boolean step(MinecraftServer server,Site s) {
        ServerLevel l=server.getLevel(s.location.dimension());
        BlockPos pos=s.location.pos();
        if(l==null) return false;
        // 区块或连接尚未就绪时先保留绑定，避免跨重启首刻误删持久化站点。
        if(!l.hasChunkAt(pos) || !neighborsLoaded(l,pos) || !FTBChunksAPI.api().isManagerLoaded()) return true;
        ServerPlayer p=server.getPlayerList().getPlayer(s.owner);
        if(p==null) return true;
        if(p instanceof FakePlayer || !p.isAlive() || p.isSpectator() || p.isCreative() || p.serverLevel()!=l) return true;
        var be=l.getBlockEntity(pos);
        if(be instanceof FluidTankBlockEntity pendingTank && ((AircraftSupplyAccessMixin.Tank)(Object)pendingTank).xinhuo$pendingConnectivity()) return true;
        if(!(be instanceof FluidTankBlockEntity tank) || !singleTank(l,pos,tank) || !stand(l,pos.below()) ||
           !personal(l,p,pos,Protection.INTERACT_BLOCK) || !personal(l,p,pos.below(),Protection.EDIT_BLOCK)) return false;
        s.tank=new WeakReference<>(tank);
        if(!l.hasNeighborSignal(pos) || l.getGameTime()<s.nextAt) return true;
        int index=s.cursor++; if(s.cursor>=25) {s.cursor=0;s.nextAt=l.getGameTime()+SWEEP_REST;}
        int dx=index%5-2,dz=index/5-2; if(dx==0 && dz==0) return true;
        BlockPos soil=pos.below(2).offset(dx,0,dz);
        if(!personal(l,p,soil,Protection.EDIT_BLOCK)) return true;
        var before=l.getBlockState(soil);
        if(!before.is(Blocks.FARMLAND) || before.getValue(FarmBlock.MOISTURE)>=7) return true;
        var inventory=tank.getTankInventory(); FluidStack water=inventory.getFluid();
        if(water.isEmpty() || water.getFluid()!=Fluids.WATER || !water.isComponentsPatchEmpty() || water.getAmount()<WATER) return true;
        // Replace with a new stack before notifying the exact tank, avoiding mutation of an aliased stack.
        FluidStack remaining=water.getAmount()==WATER?FluidStack.EMPTY:water.copyWithAmount(water.getAmount()-WATER);
        inventory.setFluid(remaining);tank.setChanged();
        if(SITES.get(s.location)!=s || !s.location.equals(OWNERS.get(s.owner)) || server.getPlayerList().getPlayer(s.owner)!=p ||
           !p.isAlive() || p.isSpectator() || p.isCreative() || p.serverLevel()!=l || !singleTank(l,pos,tank) || !l.hasNeighborSignal(pos) ||
           !stand(l,pos.below()) || !personal(l,p,pos,Protection.INTERACT_BLOCK) || !personal(l,p,pos.below(),Protection.EDIT_BLOCK) ||
           !personal(l,p,soil,Protection.EDIT_BLOCK) ||
           !l.getBlockState(soil).equals(before)) return true;
        l.setBlock(soil,before.setValue(FarmBlock.MOISTURE,7),2);
        return true;
    }
}
