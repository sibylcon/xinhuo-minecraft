package cn.xinhuo.region.mixin;

import com.hollingsworth.arsnouveau.common.block.tile.DrygmyTile;
import com.hollingsworth.arsnouveau.common.lib.EntityTags;
import com.hollingsworth.arsnouveau.api.source.SourceManager;
import dev.ftb.mods.ftbchunks.api.FTBChunksAPI;
import dev.ftb.mods.ftblibrary.math.ChunkDimPos;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.network.chat.Component;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.entity.player.Player;
import net.minecraft.world.item.Items;
import net.minecraft.world.level.block.entity.BlockEntity;
import net.neoforged.neoforge.common.util.FakePlayer;
import org.spongepowered.asm.mixin.Mixin;
import org.spongepowered.asm.mixin.Unique;
import org.spongepowered.asm.mixin.injection.At;
import org.spongepowered.asm.mixin.injection.Inject;
import org.spongepowered.asm.mixin.injection.Redirect;
import org.spongepowered.asm.mixin.injection.callback.CallbackInfo;

/** Optional output-source focus; native source spending and item insertion remain authoritative. */
@Mixin(value=DrygmyTile.class, remap=false)
public abstract class DrygmyRanchFocusMixin {
    @Unique private static final String XINHUO_KEY="xinhuo_ranch_focus_v1";
    @Unique private static final int XINHUO_LIMIT=128;
    @Unique private static final int XINHUO_PROVIDER_LIMIT=256;

    @Unique private CompoundTag xinhuo$record() {
        CompoundTag root=((BlockEntity)(Object)this).getPersistentData();
        if (!root.contains(XINHUO_KEY)) return null;
        if (!root.contains(XINHUO_KEY,10)) throw new IllegalStateException("记录类型异常");
        CompoundTag r=root.getCompound(XINHUO_KEY);
        if (!r.contains("version",3) || r.getInt("version")!=1 || !r.contains("mode",3) ||
                r.getInt("mode")<0 || r.getInt("mode")>2 || !r.hasUUID("owner"))
            throw new IllegalStateException("记录内容异常");
        return r;
    }
    @Unique private boolean xinhuo$personalArea(UUID owner) {
        BlockEntity be=(BlockEntity)(Object)this;
        if (!(be.getLevel() instanceof ServerLevel level) || !FTBChunksAPI.api().isManagerLoaded()) return false;
        var manager=FTBChunksAPI.api().getManager(); BlockPos pos=be.getBlockPos();
        // SourceUtil may consult special providers whose backing source has no provable owner.
        var providers=SourceManager.INSTANCE.getSetForLevel(level);
        if (providers==null || providers.size()>XINHUO_PROVIDER_LIMIT) return false;
        for (var provider:providers) {
            if (provider==null) return false;
            BlockPos providerPos=provider.getCurrentPos();
            if (providerPos==null || providerPos.closerThan(pos,7.0)) return false;
        }
        int minX=Math.floorDiv(pos.getX()-10,16), maxX=Math.floorDiv(pos.getX()+10,16);
        int minZ=Math.floorDiv(pos.getZ()-10,16), maxZ=Math.floorDiv(pos.getZ()+10,16);
        for (int x=minX;x<=maxX;x++) for (int z=minZ;z<=maxZ;z++) {
            var chunk=manager.getChunk(new ChunkDimPos(level.dimension(),x,z));
            if (chunk==null) return false;
            var team=chunk.getTeamData().getTeam();
            // A PlayerTeam's id is the player's UUID; getOwner() is NIL for this team type.
            if (team==null || !team.isPlayerTeam() || !owner.equals(team.getId())) return false;
        }
        return true;
    }
    @Unique private List<LivingEntity> xinhuo$focused(List<LivingEntity> original) {
        try {
            CompoundTag r=xinhuo$record();
            if (r==null || r.getInt("mode")==0 || !xinhuo$personalArea(r.getUUID("owner"))) return null;
            int mode=r.getInt("mode"), n=0; List<LivingEntity> selected=new ArrayList<>();
            for (LivingEntity e:original) {
                if (++n>XINHUO_LIMIT) break;
                if (e==null || !e.isAlive() || e.getType().is(EntityTags.DRYGMY_BLACKLIST)) continue;
                var type=BuiltInRegistries.ENTITY_TYPE.getKey(e.getType());
                var loot=e.getLootTable();
                if (type==null || loot==null) continue;
                String id=type.toString();
                boolean allowed=mode==1 ? id.equals("minecraft:cow") || id.equals("minecraft:sheep") :
                    id.equals("minecraft:chicken") || id.equals("minecraft:rabbit");
                if (allowed && loot.location().toString().equals("minecraft:entities/"+type.getPath())) selected.add(e);
            }
            return selected;
        } catch (RuntimeException | LinkageError ex) {
            return null; // Unknown permissions or data: leave the native selection unchanged.
        }
    }
    @Inject(method="onWanded",at=@At("HEAD"),cancellable=true)
    private void xinhuo$chooseFocus(Player user, CallbackInfo ci) {
        if (user==null || !user.isShiftKeyDown() || !user.getOffhandItem().is(Items.BOOK) ||
            !"ars_nouveau:dominion_wand".equals(String.valueOf(BuiltInRegistries.ITEM.getKey(user.getMainHandItem().getItem())))) return;
        ci.cancel();
        boolean committing=false;
        try {
            BlockEntity be=(BlockEntity)(Object)this;
            if (!(user instanceof ServerPlayer p) || p instanceof FakePlayer || p.isSpectator() || !p.isAlive() ||
                    be.getLevel()!=p.serverLevel() || !p.getServer().isSameThread() ||
                    p.getServer().getPlayerList().getPlayer(p.getUUID())!=p ||
                    p.distanceToSqr(be.getBlockPos().getX()+0.5,be.getBlockPos().getY()+0.5,be.getBlockPos().getZ()+0.5)>64 ||
                    !xinhuo$personalArea(p.getUUID())) {
                user.displayClientMessage(Component.literal("§7[低语] 牧场要守在自家十格之内。"),true); return;
            }
            CompoundTag prior=xinhuo$record();
            CompoundTag next=prior==null ? new CompoundTag() : prior.copy();
            int mode=prior==null || !prior.getUUID("owner").equals(p.getUUID()) ? 1 : (prior.getInt("mode")+1)%3;
            next.putInt("version",1); next.putInt("mode",mode); next.putUUID("owner",p.getUUID());
            committing=true;
            be.getPersistentData().put(XINHUO_KEY,next); be.setChanged();
            p.displayClientMessage(Component.literal("§e[工坊] 牧场出品："+(mode==0?"百草牛羊":mode==1?"牛羊":"鸡兔")+"。"),true);
        } catch (RuntimeException | LinkageError ex) {
            user.displayClientMessage(Component.literal(committing ? "§7[低语] 炉火晃了一下，稍后再点。"
                : "§7[低语] 牧场稍歇，旧簿未动。"),true);
        }
    }
    @Inject(method="generateItems",at=@At("HEAD"),cancellable=true)
    private void xinhuo$waitForChosenSpecies(CallbackInfo ci) {
        DrygmyTile tile=(DrygmyTile)(Object)this;
        List<LivingEntity> focused=xinhuo$focused(tile.getNearbyEntities());
        if (focused!=null && focused.isEmpty()) ci.cancel();
    }
    @Redirect(method="generateItems",at=@At(value="INVOKE",target="Lcom/hollingsworth/arsnouveau/common/block/tile/DrygmyTile;getNearbyEntities()Ljava/util/List;"))
    private List<LivingEntity> xinhuo$chooseOutputPool(DrygmyTile tile) {
        List<LivingEntity> original=tile.getNearbyEntities(), focused=xinhuo$focused(original);
        return focused==null ? original : focused;
    }
}
