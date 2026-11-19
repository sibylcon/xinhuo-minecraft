package cn.xinhuo.region;

import java.util.Optional;
import net.minecraft.core.BlockPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.Tag;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.util.SimpleBitStorage;
import net.minecraft.world.level.ChunkPos;
import net.minecraft.world.level.chunk.LevelChunk;

/** 搬迁时的单次区块保存与读回检查；不是硬断电或备份回滚保证。 */
final class WorkshopAssistantDisk {
    private WorkshopAssistantDisk() {}
    private static CompoundTag readAfterSave(ServerLevel level, BlockPos pos) {
        if (level == null || pos == null || !level.getServer().isSameThread() || !level.isInWorldBounds(pos) || !level.hasChunkAt(pos)) return null;
        LevelChunk chunk = level.getChunkSource().getChunkNow(pos.getX() >> 4, pos.getZ() >> 4);
        if (chunk == null) return null;
        try {
            chunk.setUnsaved(true);
            level.getChunkSource().save(true);
            level.getChunkSource().chunkMap.flushWorker();
            Optional<CompoundTag> saved = level.getChunkSource().chunkMap.read(new ChunkPos(pos)).join();
            if (saved.isEmpty() || !level.hasChunkAt(pos) || level.getChunkSource().getChunkNow(pos.getX() >> 4, pos.getZ() >> 4) != chunk) return null;
            CompoundTag data = saved.get();
            if (!data.contains("xPos",Tag.TAG_INT) || !data.contains("zPos",Tag.TAG_INT) ||
                data.getInt("xPos")!=(pos.getX()>>4) || data.getInt("zPos")!=(pos.getZ()>>4) ||
                !data.contains("block_entities", Tag.TAG_LIST)) return null;
            ListTag entities = (ListTag)data.get("block_entities");
            if (!entities.isEmpty() && entities.getElementType() != Tag.TAG_COMPOUND) return null;
            return data;
        } catch (RuntimeException | LinkageError failure) { return null; }
    }
    private static CompoundTag at(CompoundTag chunk, BlockPos pos) {
        ListTag entities = (ListTag)chunk.get("block_entities");
        CompoundTag found = null;
        for (int i=0;i<entities.size();i++) {
            CompoundTag entry=entities.getCompound(i);
            if (!entry.contains("x", Tag.TAG_INT) || !entry.contains("y", Tag.TAG_INT) || !entry.contains("z", Tag.TAG_INT)) return null;
            if (entry.getInt("x")==pos.getX() && entry.getInt("y")==pos.getY() && entry.getInt("z")==pos.getZ()) {
                if (found != null) return null;
                found=entry;
            }
        }
        return found;
    }
    /** 校验磁盘 section 内指定位置的方块状态；空 section 仅认原版空气。 */
    private static boolean blockIs(CompoundTag chunk, BlockPos pos, String expected) {
        try {
            if (!chunk.contains("sections", Tag.TAG_LIST)) return false;
            ListTag sections=(ListTag)chunk.get("sections");
            if (!sections.isEmpty() && sections.getElementType()!=Tag.TAG_COMPOUND) return false;
            CompoundTag section=null; int wanted=pos.getY() >> 4;
            for(int i=0;i<sections.size();i++) {
                CompoundTag part=sections.getCompound(i);
                if(!part.contains("Y",Tag.TAG_BYTE))return false;
                if(part.getByte("Y")==wanted) { if(section!=null)return false; section=part; }
            }
            if(section==null)return false;
            if(!section.contains("block_states",Tag.TAG_COMPOUND))return false;
            CompoundTag states=section.getCompound("block_states");
            if(!states.contains("palette",Tag.TAG_LIST))return false;
            ListTag palette=(ListTag)states.get("palette");
            if(palette.isEmpty() || palette.size()>4096 || palette.getElementType()!=Tag.TAG_COMPOUND)return false;
            int selected=0;
            if(palette.size()>1) {
                if(!states.contains("data",Tag.TAG_LONG_ARRAY))return false;
                int bits=Math.max(4,32-Integer.numberOfLeadingZeros(palette.size()-1));
                int index=((pos.getY()&15)<<8)|((pos.getZ()&15)<<4)|(pos.getX()&15);
                selected=new SimpleBitStorage(bits,4096,states.getLongArray("data")).get(index);
            } else if(states.contains("data")) return false;
            if(selected<0 || selected>=palette.size())return false;
            CompoundTag block=palette.getCompound(selected);
            if (!block.contains("Name",Tag.TAG_STRING) || block.contains("Properties")) return false;
            String name=block.getString("Name");
            return expected.equals(name) || (expected.equals("minecraft:air") &&
                (name.equals("minecraft:cave_air") || name.equals("minecraft:void_air")));
        } catch (RuntimeException | LinkageError failure) { return false; }
    }
    /** 区块中的实体标识及其完整写入值与现场一致。 */
    static boolean present(ServerLevel level, BlockPos pos, WorkshopAssistantBlockEntity expected) {
        if (expected==null || level.getBlockEntity(pos)!=expected) return false;
        try {
            CompoundTag snapshot=expected.saveWithFullMetadata(level.registryAccess());
            // LevelChunk 序列化已加载实体时会追加 keepPacked=false。
            snapshot.putBoolean("keepPacked",false);
            CompoundTag disk=readAfterSave(level,pos);
            if (disk==null || level.getBlockEntity(pos)!=expected) return false;
            CompoundTag saved=at(disk,pos);
            CompoundTag current=expected.saveWithFullMetadata(level.registryAccess());
            current.putBoolean("keepPacked",false);
            return saved!=null && saved.equals(snapshot) && blockIs(disk,pos,"xinhuo_region:workshop_assistant") && current.equals(snapshot);
        } catch (RuntimeException | LinkageError failure) { return false; }
    }
    /** 源位置现场为空，且已读回的区块在该位置没有任何方块实体。 */
    static boolean absent(ServerLevel level, BlockPos pos) {
        if (level==null || !level.hasChunkAt(pos) || !level.getBlockState(pos).isAir() || level.getBlockEntity(pos)!=null) return false;
        try {
            CompoundTag disk=readAfterSave(level,pos);
            if (disk==null || !level.getBlockState(pos).isAir() || level.getBlockEntity(pos)!=null || !blockIs(disk,pos,"minecraft:air")) return false;
            ListTag entities=(ListTag)disk.get("block_entities");
            for(int i=0;i<entities.size();i++) {
                CompoundTag e=entities.getCompound(i);
                if (!e.contains("x",Tag.TAG_INT) || !e.contains("y",Tag.TAG_INT) || !e.contains("z",Tag.TAG_INT)) return false;
                if(e.getInt("x")==pos.getX() && e.getInt("y")==pos.getY() && e.getInt("z")==pos.getZ()) return false;
            }
            return true;
        } catch (RuntimeException | LinkageError failure) { return false; }
    }
}
