package cn.xinhuo.compat;

import com.hollingsworth.arsnouveau.common.block.tile.SourceJarTile;
import com.simibubi.create.content.schematics.cannon.SchematicannonBlockEntity;
import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftbchunks.api.Protection;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.network.chat.Component;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.InteractionHand;
import net.minecraft.world.InteractionResult;
import net.minecraft.world.item.Items;
import net.neoforged.bus.api.EventPriority;
import net.neoforged.neoforge.common.NeoForge;
import net.neoforged.neoforge.common.util.FakePlayer;
import net.neoforged.neoforge.event.entity.player.PlayerInteractEvent;

/** One explicit, local refuel; no persistent mode, owner assumption or background scan. */
public final class SourceCannonSupply {
    private static final ResourceLocation CANNON=ResourceLocation.parse("create:schematicannon");
    private static final ResourceLocation JAR=ResourceLocation.parse("ars_nouveau:source_jar");
    private static final int COST=1000;
    private static boolean busy;
    private SourceCannonSupply() {}
    public static void register() { NeoForge.EVENT_BUS.addListener(EventPriority.LOWEST,SourceCannonSupply::use); }
    private static boolean personal(ServerLevel level, ServerPlayer p, BlockPos pos) {
        if (!FTBChunksAPI.api().isManagerLoaded()) return false;
        var claim=FTBChunksAPI.api().getManager().getChunk(new ChunkDimPos(level.dimension(),Math.floorDiv(pos.getX(),16),Math.floorDiv(pos.getZ(),16)));
        if (claim==null) return false;
        var team=claim.getTeamData().getTeam();
        return team!=null && team.isPlayerTeam() && p.getUUID().equals(team.getId());
    }
    private static void say(ServerPlayer p,String text) { p.displayClientMessage(Component.literal(PlayerText.prefix(text)),true); }
    private static void use(PlayerInteractEvent.RightClickBlock e) {
        if (!(e.getEntity() instanceof ServerPlayer p) || p instanceof FakePlayer || !(e.getLevel() instanceof ServerLevel level) ||
            e.getHand()!=InteractionHand.MAIN_HAND || !p.isShiftKeyDown() || !p.getMainHandItem().is(Items.SPYGLASS) ||
            !p.isAlive() || p.isSpectator() || p.isCreative() || !p.getServer().isSameThread() ||
            p.getServer().getPlayerList().getPlayer(p.getUUID())!=p || p.containerMenu!=p.inventoryMenu) return;
        BlockPos pos=e.getPos(), jarPos=pos.above();
        if (!level.hasChunkAt(pos) || !CANNON.equals(BuiltInRegistries.BLOCK.getKey(level.getBlockState(pos).getBlock()))) return;
        e.setCanceled(true); e.setCancellationResult(InteractionResult.CONSUME);
        boolean committing=false, locked=false;
        try {
            if (busy) { say(p,"§7[低语] 炮膛正忙，稍后再添。"); return; }
            busy=true; locked=true;
            if (!level.hasChunkAt(jarPos) || p.distanceToSqr(pos.getX()+0.5,pos.getY()+0.5,pos.getZ()+0.5)>36 ||
                !personal(level,p,pos) || !personal(level,p,jarPos) ||
                FTBChunksAPI.api().getManager().shouldPreventInteraction(p,e.getHand(),pos,Protection.INTERACT_BLOCK,null) ||
                FTBChunksAPI.api().getManager().shouldPreventInteraction(p,e.getHand(),jarPos,Protection.INTERACT_BLOCK,null) ||
                !JAR.equals(BuiltInRegistries.BLOCK.getKey(level.getBlockState(jarPos).getBlock()))) {
                say(p,"§7[低语] 自家院里的建筑炮上，放一只普通魔源罐。"); return;
            }
            var cb=level.getBlockEntity(pos); var jb=level.getBlockEntity(jarPos);
            if (cb==null || cb.getClass()!=SchematicannonBlockEntity.class || jb==null || jb.getClass()!=SourceJarTile.class || cb.isRemoved() || jb.isRemoved()) {
                say(p,"§7[低语] 先摆稳建筑炮与魔源罐再引流。"); return;
            }
            var cannon=(SchematicannonBlockEntity)cb; var jar=(SourceJarTile)jb;
            var storage=jar.getSourceStorage();
            if (!storage.getClass().getName().equals("com.hollingsworth.arsnouveau.common.block.tile.SourceJarTile$1") ||
                cannon.hasCreativeCrate || cannon.remainingFuel!=0 || storage.getSource()<COST || storage.getSource()>storage.getSourceCapacity()) {
                say(p,"§7[低语] 需魔源罐满一千魔源，且建筑炮余火已尽。"); return;
            }
            int shots=cannon.getShotsPerGunpowder();
            if (shots<=0 || shots>1000000) { say(p,"§7[低语] 这座炮眼下吃不进魔源，先查查炮膛。"); return; }
            int source=storage.getSource();
            // Exact installed storage inherits setSource as a field-only mutation; no callbacks occur between the two writes.
            committing=true;
            storage.setSource(source-COST);
            cannon.remainingFuel=shots;
            cannon.sendUpdate=true;
            cannon.setChanged();
            jar.updateBlock();
            say(p,"§e[工坊] 魔源入炉，为建筑炮蓄下"+shots+"次火光。");
        } catch (RuntimeException | LinkageError ex) {
            say(p,committing?"§7[低语] 炉光晃了一下，稍后再点。":"§7[低语] 火药仓暂歇，魔源未动。");
        } finally { if (locked) busy=false; }
    }
}
