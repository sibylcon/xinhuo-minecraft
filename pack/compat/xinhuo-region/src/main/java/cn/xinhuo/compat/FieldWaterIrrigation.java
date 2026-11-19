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
import net.minecraft.core.registries.BuiltInRegistries;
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
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.entity.player.PlayerInteractEvent;
import net.neoforged.neoforge.event.server.ServerStoppedEvent;
import net.neoforged.neoforge.event.tick.ServerTickEvent;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.fluids.FluidStack;

/** Volatile owner-authorized sites, fixed work budget and no forced loads. */
public final class FieldWaterIrrigation {
    private static final ResourceLocation TANK=ResourceLocation.parse("create:fluid_tank");
    private static final int MAX_SITES=128, BUDGET=4, WATER=20;
    private static final long SWEEP_REST=100;
    private static final Map<GlobalPos,Site> SITES=new HashMap<>();
    private static final Map<UUID,GlobalPos> OWNERS=new HashMap<>();
    private static final ArrayDeque<Site> QUEUE=new ArrayDeque<>();
    private static boolean busy;
    private static final class Site {
        final GlobalPos location; final UUID owner; final WeakReference<FluidTankBlockEntity> tank;
        int cursor; long nextAt;
        Site(GlobalPos loc,UUID owner,FluidTankBlockEntity tank) {this.location=loc;this.owner=owner;this.tank=new WeakReference<>(tank);}
    }
    private FieldWaterIrrigation() {}
    public static void register() {
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,FieldWaterIrrigation::select);
        NeoForge.EVENT_BUS.addListener(FieldWaterIrrigation::tick);
        NeoForge.EVENT_BUS.addListener(FieldWaterIrrigation::logout);
        NeoForge.EVENT_BUS.addListener(FieldWaterIrrigation::stopped);
    }
    private static void say(ServerPlayer p,String s) { p.displayClientMessage(Component.literal(s),true); }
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
    private static boolean stand(ServerLevel l,BlockPos pos) {
        if(!l.hasChunkAt(pos)) return false;
        var state=l.getBlockState(pos); return state.is(Blocks.CAULDRON) || state.is(Blocks.WATER_CAULDRON);
    }
    private static void remove(Site s) { SITES.remove(s.location,s); OWNERS.remove(s.owner,s.location); QUEUE.remove(s); }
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
            if(busy) { say(p,"灌溉点正在处理，请稍后重试。");return; }
            if(existing!=null && existing.owner.equals(p.getUUID())) { remove(existing);say(p,"灌溉点已停用并注销。");return; }
            if(existing!=null || OWNERS.containsKey(p.getUUID()) || SITES.size()>=MAX_SITES ||
                p.distanceToSqr(pos.getX()+0.5,pos.getY()+0.5,pos.getZ()+0.5)>36 ||
                !personal(l,p,pos,Protection.INTERACT_BLOCK) || !personal(l,p,pos.below(),Protection.EDIT_BLOCK) || !stand(l,pos.below()) ||
                !(l.getBlockEntity(pos) instanceof FluidTankBlockEntity tank) || !singleTank(l,pos,tank)) {
                say(p,"需本人领地的独立单块Create水罐及其正下方炼药锅；每人限一处。" );return;
            }
            Site site=new Site(key,p.getUUID(),tank); added=site; SITES.put(key,site);OWNERS.put(p.getUUID(),key);QUEUE.addLast(site);
            say(p,"灌溉点已登记；给水罐红石信号并供水。木锄潜行右键可注销，重启需重设。" );
        } catch(RuntimeException | LinkageError ex) { if(added!=null) remove(added); say(p,"灌溉点权限或设备不可验证，未登记。" ); }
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
                remove(s);
                try {
                    ServerPlayer p=e.getServer().getPlayerList().getPlayer(s.owner);
                    if(p!=null) say(p,"灌溉点异常已注销；若刚扣水请检查水罐与耕地，不自动补偿。" );
                } catch(RuntimeException | LinkageError ignored) { }
            } finally { busy=false; }
            if(keep && SITES.get(s.location)==s) QUEUE.addLast(s); else remove(s);
        }
    }
    private static boolean step(MinecraftServer server,Site s) {
        ServerLevel l=server.getLevel(s.location.dimension()); ServerPlayer p=server.getPlayerList().getPlayer(s.owner);
        BlockPos pos=s.location.pos(); FluidTankBlockEntity tank=s.tank.get();
        if(l==null || p==null || p instanceof FakePlayer || !p.isAlive() || p.isSpectator() || p.isCreative() || p.serverLevel()!=l || tank==null ||
           !l.hasChunkAt(pos) || !singleTank(l,pos,tank) || !stand(l,pos.below()) ||
           !personal(l,p,pos,Protection.INTERACT_BLOCK) || !personal(l,p,pos.below(),Protection.EDIT_BLOCK)) return false;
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
    private static void logout(PlayerEvent.PlayerLoggedOutEvent e) {
        GlobalPos pos=OWNERS.get(e.getEntity().getUUID()); Site s=pos==null?null:SITES.get(pos); if(s!=null) remove(s);
    }
    private static void stopped(ServerStoppedEvent e) { SITES.clear();OWNERS.clear();QUEUE.clear();busy=false; }
}
