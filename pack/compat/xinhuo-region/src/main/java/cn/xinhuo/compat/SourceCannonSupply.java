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
    private static void say(ServerPlayer p,String text) { p.displayClientMessage(Component.literal(text),true); }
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
            if (busy) { say(p,"补给正在处理，请稍后再试。"); return; }
            busy=true; locked=true;
            if (!level.hasChunkAt(jarPos) || p.distanceToSqr(pos.getX()+0.5,pos.getY()+0.5,pos.getZ()+0.5)>36 ||
                !personal(level,p,pos) || !personal(level,p,jarPos) ||
                FTBChunksAPI.api().getManager().shouldPreventInteraction(p,e.getHand(),pos,Protection.INTERACT_BLOCK,null) ||
                FTBChunksAPI.api().getManager().shouldPreventInteraction(p,e.getHand(),jarPos,Protection.INTERACT_BLOCK,null) ||
                !JAR.equals(BuiltInRegistries.BLOCK.getKey(level.getBlockState(jarPos).getBlock()))) {
                say(p,"需要本人个人领地中的建筑炮及正上方普通魔源罐。"); return;
            }
            var cb=level.getBlockEntity(pos); var jb=level.getBlockEntity(jarPos);
            if (cb==null || cb.getClass()!=SchematicannonBlockEntity.class || jb==null || jb.getClass()!=SourceJarTile.class || cb.isRemoved() || jb.isRemoved()) {
                say(p,"建筑炮或魔源罐不可验证，未补给。"); return;
            }
            var cannon=(SchematicannonBlockEntity)cb; var jar=(SourceJarTile)jb;
            var storage=jar.getSourceStorage();
            if (!storage.getClass().getName().equals("com.hollingsworth.arsnouveau.common.block.tile.SourceJarTile$1") ||
                cannon.hasCreativeCrate || cannon.remainingFuel!=0 || storage.getSource()<COST || storage.getSource()>storage.getSourceCapacity()) {
                say(p,"须为普通魔源罐至少1000魔源，且建筑炮燃料额度为零。"); return;
            }
            int shots=cannon.getShotsPerGunpowder();
            if (shots<=0 || shots>1000000) { say(p,"建筑炮燃料配置不可用，未补给。"); return; }
            int source=storage.getSource();
            // Exact installed storage inherits setSource as a field-only mutation; no callbacks occur between the two writes.
            committing=true;
            storage.setSource(source-COST);
            cannon.remainingFuel=shots;
            cannon.sendUpdate=true;
            cannon.setChanged();
            jar.updateBlock();
            say(p,"已消耗1000魔源，补充"+shots+"次原生火药射击额度；建筑材料仍须自行提供。");
        } catch (RuntimeException | LinkageError ex) {
            say(p,committing?"补给状态不确定，请先检查魔源罐和建筑炮，勿重复操作。":"补给不可用，未消耗魔源。");
        } finally { if (locked) busy=false; }
    }
}
