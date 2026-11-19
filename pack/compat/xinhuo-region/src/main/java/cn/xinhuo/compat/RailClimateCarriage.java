package cn.xinhuo.compat;

import com.simibubi.create.content.contraptions.actors.seat.SeatBlock;
import com.simibubi.create.content.trains.entity.CarriageContraption;
import com.simibubi.create.content.trains.entity.CarriageContraptionEntity;
import net.minecraft.core.BlockPos;
import net.minecraft.core.Direction;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.LivingEntity;
import net.minecraft.world.level.block.Blocks;
import net.minecraft.world.level.levelgen.structure.templatesystem.StructureTemplate.StructureBlockInfo;
import net.neoforged.neoforge.common.util.FakePlayer;
import java.util.Map;

/** Fixed local lookups only; no global scan, state, ownership, or cached protection. */
public final class RailClimateCarriage {
    private RailClimateCarriage() {}
    private static StructureBlockInfo at(Map<BlockPos,StructureBlockInfo> blocks, BlockPos pos) { return blocks.get(pos); }
    private static boolean whiteWool(Map<BlockPos,StructureBlockInfo> blocks, BlockPos pos) {
        var info=at(blocks,pos); return info!=null && info.state().is(Blocks.WHITE_WOOL);
    }
    public static double buffer(LivingEntity e,double raw,double cold,double hot) {
        if (!(e instanceof ServerPlayer p) || p instanceof FakePlayer || !p.isAlive() || p.isSpectator() ||
            !(p.getVehicle() instanceof CarriageContraptionEntity c) || c.isRemoved() || !c.isAlive() || c.trainId==null ||
            !(c.getContraption() instanceof CarriageContraption train) || train.disassembled || train.entity!=c ||
            !Double.isFinite(raw) || !Double.isFinite(cold) || !Double.isFinite(hot) || cold>=hot) return raw;
        try {
            BlockPos seat=train.getSeatOf(p.getUUID());
            if (seat==null) return raw;
            var blocks=train.getBlocks(); var seatBlock=at(blocks,seat); var head=at(blocks,seat.above());
            if (seatBlock==null || !(seatBlock.state().getBlock() instanceof SeatBlock) || (head!=null && !head.state().isAir())) return raw;
            BlockPos top=seat.above(2);
            if (!whiteWool(blocks,top) || !((whiteWool(blocks,top.north()) && whiteWool(blocks,top.south())) ||
                (whiteWool(blocks,top.east()) && whiteWool(blocks,top.west())))) return raw;
            int walls=0;
            for (Direction d:Direction.Plane.HORIZONTAL) {
                var wall=at(blocks,seat.above().relative(d));
                if (wall!=null && wall.state().canOcclude()) walls++;
            }
            if (walls<3) return raw;
            if (raw<cold) return raw+Math.min(0.15,cold-raw);
            if (raw>hot) return raw-Math.min(0.15,raw-hot);
            return raw;
        } catch (RuntimeException | LinkageError ex) { return raw; }
    }
}
