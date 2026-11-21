package cn.xinhuo.compat;

import cn.xinhuo.region.mixin.AircraftSupplyAccessMixin;
import com.simibubi.create.content.fluids.tank.FluidTankBlockEntity;
import com.simibubi.create.foundation.fluid.SmartFluidTank;
import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftbchunks.api.Protection;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import immersive_aircraft.entity.EngineVehicle;
import immersive_aircraft.util.Utils;
import java.lang.ref.WeakReference;
import java.util.*;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.minecraft.world.phys.AABB;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.event.entity.player.PlayerEvent;
import net.neoforged.neoforge.event.entity.player.PlayerInteractEvent;
import net.neoforged.neoforge.event.server.ServerStoppedEvent;
import net.neoforged.neoforge.fluids.FluidStack;

/** Explicit, single-tank action; no ticking, automatic scanning, or aircraft ownership claim. */
public final class AircraftSupplyPad {
    private static final ResourceLocation FUEL=ResourceLocation.parse("createdieselgenerators:biodiesel");
    private static final ResourceLocation TANK=ResourceLocation.parse("create:fluid_tank");
    private static final long TTL=30_000_000_000L;
    private static final int CAPACITY=512;
    private record Selection(ServerLevel level, BlockPos pos, WeakReference<FluidTankBlockEntity> tank, long at) {}
    private static final Map<UUID,Selection> SELECTED=new HashMap<>();
    private static final Map<UUID,Integer> VEHICLE_TICK=new HashMap<>(), PLAYER_TICK=new HashMap<>();
    private static final Set<UUID> BUSY_PLAYER=new HashSet<>(), BUSY_PLANE=new HashSet<>();
    private static final Set<net.minecraft.core.GlobalPos> BUSY_TANK=new HashSet<>();
    private AircraftSupplyPad() {}
    public static void register() {
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,AircraftSupplyPad::select);
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,AircraftSupplyPad::transfer);
        NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,AircraftSupplyPad::transferSpecific);
        NeoForge.EVENT_BUS.addListener(AircraftSupplyPad::logout);
        NeoForge.EVENT_BUS.addListener(AircraftSupplyPad::stopped);
    }
    private static void logout(PlayerEvent.PlayerLoggedOutEvent e) { SELECTED.remove(e.getEntity().getUUID()); }
    private static void stopped(ServerStoppedEvent e) { SELECTED.clear(); VEHICLE_TICK.clear(); PLAYER_TICK.clear(); BUSY_PLAYER.clear(); BUSY_PLANE.clear(); BUSY_TANK.clear(); }
    private static boolean operator(Player user,InteractionHand hand) {
        return user instanceof ServerPlayer p && !(p instanceof FakePlayer) && p.isAlive() && !p.isSpectator() && !p.isCreative()
            && p.getServer().isSameThread() && p.getServer().getPlayerList().getPlayer(p.getUUID())==p
            && p.containerMenu==p.inventoryMenu && hand==InteractionHand.MAIN_HAND && p.isShiftKeyDown()
            && p.getMainHandItem().is(Items.SPYGLASS);
    }
    private static void message(Player p,String s) { p.displayClientMessage(Component.literal(PlayerText.prefix(s)),true); }
    private static boolean personal(ServerLevel level,UUID owner,int x,int z) {
        if (!FTBChunksAPI.api().isManagerLoaded()) return false;
        var claimed=FTBChunksAPI.api().getManager().getChunk(new ChunkDimPos(level.dimension(),x,z));
        if (claimed==null) return false;
        var team=claimed.getTeamData().getTeam();
        return team!=null && team.isPlayerTeam() && owner.equals(team.getId());
    }
    private static boolean personalBox(ServerLevel level,UUID id,AABB box) {
        int minX=Math.floorDiv((int)Math.floor(box.minX),16), maxX=Math.floorDiv((int)Math.floor(box.maxX-1.0e-7),16);
        int minZ=Math.floorDiv((int)Math.floor(box.minZ),16), maxZ=Math.floorDiv((int)Math.floor(box.maxZ-1.0e-7),16);
        if (maxX<minX || maxZ<minZ || maxX-minX>3 || maxZ-minZ>3) return false;
        for (int x=minX;x<=maxX;x++) for (int z=minZ;z<=maxZ;z++) if (!personal(level,id,x,z)) return false;
        return true;
    }
    private static boolean personalAircraft(ServerLevel level,UUID id,EngineVehicle plane) {
        var shapes=plane.getShapes();
        if (shapes==null || shapes.isEmpty() || shapes.size()>32) return false;
        for (AABB shape:shapes) if (shape==null || !personalBox(level,id,shape)) return false;
        return true;
    }
    private static boolean oneTank(ServerLevel level, BlockPos pos, FluidTankBlockEntity tank,UUID owner) {
        if (!level.hasChunkAt(pos) || level.getBlockEntity(pos)!=tank || tank.isRemoved() || tank.getClass()!=FluidTankBlockEntity.class ||
            !TANK.equals(BuiltInRegistries.BLOCK.getKey(level.getBlockState(pos).getBlock())) || !tank.isController() ||
            tank.getControllerBE()!=tank || tank.getWidth()!=1 || tank.getHeight()!=1 ||
            ((AircraftSupplyAccessMixin.Tank)(Object)tank).xinhuo$pendingConnectivity() || tank.getTankInventory().getClass()!=SmartFluidTank.class ||
            !personal(level,owner,Math.floorDiv(pos.getX(),16),Math.floorDiv(pos.getZ(),16))) return false;
        for (Direction d:Direction.values()) {
            BlockPos q=pos.relative(d);
            if (!level.hasChunkAt(q)) return false;
            if (level.getBlockEntity(q) instanceof FluidTankBlockEntity || TANK.equals(BuiltInRegistries.BLOCK.getKey(level.getBlockState(q).getBlock()))) return false;
        }
        return true;
    }
    private static void select(PlayerInteractEvent.RightClickBlock e) {
        if (!operator(e.getEntity(),e.getHand()) || !(e.getLevel() instanceof ServerLevel level)) return;
        ServerPlayer p=(ServerPlayer)e.getEntity(); BlockPos pos=e.getPos();
        if (!level.hasChunkAt(pos)) return;
        BlockEntity be=level.getBlockEntity(pos);
        if (!(be instanceof FluidTankBlockEntity tank)) return;
        e.setCanceled(true); e.setCancellationResult(InteractionResult.CONSUME);
        try {
            SELECTED.remove(p.getUUID());
            if (p.distanceToSqr(pos.getX()+0.5,pos.getY()+0.5,pos.getZ()+0.5)>36 || !oneTank(level,pos,tank,p.getUUID()) ||
                FTBChunksAPI.api().getManager().shouldPreventInteraction(p,e.getHand(),pos,Protection.INTERACT_BLOCK,null)) {
                message(p,"§7[低语] 选自家院内那座独稳的水箱。"); return;
            }
            long now=System.nanoTime(); SELECTED.entrySet().removeIf(x -> now-x.getValue().at()>TTL);
            if (SELECTED.size()>=CAPACITY) { message(p,"§7[低语] 储罐正忙，稍候再试。"); return; }
            SELECTED.put(p.getUUID(),new Selection(level,pos.immutable(),new WeakReference<>(tank),now));
            message(p,"§e[工坊] 已选定生物柴油储罐，30秒内持望远镜潜行点附近停稳的空机即可添油。");
        } catch (RuntimeException | LinkageError ex) { message(p,"§7[低语] 先站在自家院内的独立储罐旁再点。"); }
    }
    private static void transfer(PlayerInteractEvent.EntityInteract e) {
        if (!operator(e.getEntity(),e.getHand()) || !(e.getTarget() instanceof EngineVehicle plane)) return;
        ServerPlayer p=(ServerPlayer)e.getEntity(); if (!SELECTED.containsKey(p.getUUID())) return;
        e.setCanceled(true); e.setCancellationResult(InteractionResult.CONSUME);
        transferSelected(p,e.getHand(),plane);
    }
    private static void transferSpecific(PlayerInteractEvent.EntityInteractSpecific e) {
        if (!operator(e.getEntity(),e.getHand()) || !(e.getTarget() instanceof EngineVehicle plane)) return;
        ServerPlayer p=(ServerPlayer)e.getEntity(); if (!SELECTED.containsKey(p.getUUID())) return;
        e.setCanceled(true); e.setCancellationResult(InteractionResult.CONSUME);
        transferSelected(p,e.getHand(),plane);
    }
    private static void transferSelected(ServerPlayer p,InteractionHand hand,EngineVehicle plane) {
        Selection selected=SELECTED.remove(p.getUUID()); if (selected==null) return;
        boolean committing=false, locked=false; net.minecraft.core.GlobalPos key=null;
        try {
            ServerLevel level=p.serverLevel(); FluidTankBlockEntity tank=selected.tank().get();
            if (System.nanoTime()-selected.at()>TTL || level!=selected.level() || tank==null || !oneTank(level,selected.pos(),tank,p.getUUID()) ||
                !plane.isAlive() || plane.isRemoved() || plane.level()!=level || plane.getHealth()<1 || !plane.onGround() ||
                !plane.getPassengers().isEmpty() || plane.getEngineTarget()!=0.0f || plane.getDeltaMovement().lengthSqr()>0.0025 ||
                p.distanceToSqr(plane)>36 || p.distanceToSqr(selected.pos().getX()+0.5,selected.pos().getY()+0.5,selected.pos().getZ()+0.5)>36 ||
                plane.distanceToSqr(selected.pos().getX()+0.5,selected.pos().getY()+0.5,selected.pos().getZ()+0.5)>64 ||
                !personalAircraft(level,p.getUUID(),plane) ||
                FTBChunksAPI.api().getManager().shouldPreventInteraction(p,hand,selected.pos(),Protection.INTERACT_BLOCK,null) ||
                FTBChunksAPI.api().getManager().shouldPreventInteraction(p,hand,plane.blockPosition(),Protection.INTERACT_ENTITY,plane)) {
                message(p,"§7[低语] 水箱稳住，空机停近些，再添补给。"); return;
            }
            var inv=tank.getTankInventory(); FluidStack current=inv.getFluid();
            if (current.isEmpty() || current.getAmount()<1000 || !FUEL.equals(BuiltInRegistries.FLUID.getKey(current.getFluid())) || !current.isComponentsPatchEmpty()) {
                message(p,"§7[低语] 储罐里还差整桶生物柴油，先补满再添。"); return;
            }
            // EngineVehicle checks the normal bucket as an item before fluid fuel.
            int value=Utils.getItemFuelTime(new net.minecraft.world.item.ItemStack(current.getFluid().getBucket()));
            if (value<=0) value=Utils.getFluidFuelTime(current.getFluid());
            int[] fuel=((AircraftSupplyAccessMixin)(Object)plane).xinhuo$fuel(); int index=-1;
            var slots=plane.getInventoryDescription().getSlots(immersive_aircraft.entity.inventory.VehicleInventoryDescription.BOILER);
            if (value<=0 || fuel==null || fuel.length>32 || slots==null || slots.size()>32) { message(p,"§7[低语] 这架飞艇的锅炉眼下接不上柴油。"); return; }
            for(int i=0;i<fuel.length && i<slots.size();i++) if(fuel[i]>=0 && fuel[i]<=1000 && fuel[i]<=Integer.MAX_VALUE-value) { index=i; break; }
            if (index<0) { message(p,"§e[工坊] 飞艇燃料舱尚满，暂不需再添。"); return; }
            int tick=p.getServer().getTickCount();
            VEHICLE_TICK.entrySet().removeIf(x -> x.getValue()!=tick); PLAYER_TICK.entrySet().removeIf(x -> x.getValue()!=tick);
            key=net.minecraft.core.GlobalPos.of(level.dimension(),selected.pos());
            if (VEHICLE_TICK.containsKey(plane.getUUID()) || PLAYER_TICK.containsKey(p.getUUID()) ||
                VEHICLE_TICK.size()>=CAPACITY || PLAYER_TICK.size()>=CAPACITY || BUSY_PLAYER.contains(p.getUUID()) ||
                BUSY_PLANE.contains(plane.getUUID()) || BUSY_TANK.contains(key)) { message(p,"§7[低语] 正在添油，稍候片刻再点。"); return; }
            BUSY_PLAYER.add(p.getUUID()); BUSY_PLANE.add(plane.getUUID()); BUSY_TANK.add(key); locked=true;
            VEHICLE_TICK.put(plane.getUUID(),tick); PLAYER_TICK.put(p.getUUID(),tick);
            // FluidStack is final and setAmount is a direct field write in this exact installed API.
            // Mutate both validated in-memory values before calling the tank's callback.
            committing=true;
            current.setAmount(current.getAmount()-1000);
            fuel[index]+=value;
            inv.setFluid(current.isEmpty()?FluidStack.EMPTY:current);
            tank.setChanged();
            message(p,"§e[工坊] 燃料舱已加满 1 桶生物柴油，引擎蓄势待发！");
        } catch (RuntimeException | LinkageError ex) {
            message(p,committing?"§7[低语] 油路晃了一下，先看看油箱和储罐。":"§7[低语] 暂未添上燃料，储罐原封未动。");
        } finally {
            if (locked) { BUSY_PLAYER.remove(p.getUUID()); BUSY_PLANE.remove(plane.getUUID()); BUSY_TANK.remove(key); }
        }
    }
}
