package cn.xinhuo.region;

import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardOpenOption;
import java.nio.channels.FileChannel;
import java.nio.ByteBuffer;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import java.util.UUID;
import net.minecraft.core.BlockPos;
import net.minecraft.core.HolderLookup;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.ListTag;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.nbt.Tag;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerLevel;
import net.minecraft.world.level.saveddata.SavedData;
import net.minecraft.world.level.storage.LevelResource;
import net.neoforged.neoforge.common.IOUtilities;

/** 登记与区块分别存档；回读不自动推定 fsync 或跨存档原子性。 */
public final class WorkshopAssistantRegistry extends SavedData {
    // 文件名不变：原 v2 数据可原位读取；首个搬迁动作后内容升级为 v3。
    private static final String NAME = "xinhuo_workshop_assistants_v2";
    private static final int MAX_ROWS = 4096;
    private static final Factory<WorkshopAssistantRegistry> FACTORY = new Factory<>(WorkshopAssistantRegistry::new, WorkshopAssistantRegistry::load);
    private enum Status { ACTIVE, RETIRED, MOVING }
    private record Entry(UUID owner, String dimension, BlockPos pos, UUID instance, Status status,
                         String destinationDimension, BlockPos destination, String kind, int level) {}
    /** 搬迁快照只含类型和等级；工作进度丢弃，物品绝不由登记层保存或发放。 */
    record Move(UUID owner, UUID instance, String sourceDimension, BlockPos source,
                String destinationDimension, BlockPos destination, String kind, int level) {}
    private static final Set<String> V2_KEYS = Set.of("owner", "dimension", "x", "y", "z", "instance", "active");
    private static final Set<String> V3_BASE = Set.of("owner", "dimension", "x", "y", "z", "instance", "status");
    private static final Set<String> V3_MOVE = Set.of("owner", "dimension", "x", "y", "z", "instance", "status", "kind", "level");
    private static final Set<String> V3_DEST = Set.of("owner", "dimension", "x", "y", "z", "instance", "status", "kind", "level", "destination_dimension", "destination_x", "destination_y", "destination_z");
    private final List<Entry> entries = new ArrayList<>();
    private boolean valid = true;
    private int version = 2;
    private CompoundTag unknown;
    private boolean installationChecked;
    private static final byte[] INSTALLATION = "xinhuo-workshop-assistants-v2\n".getBytes(StandardCharsets.UTF_8);

    private WorkshopAssistantRegistry() {}
    private static boolean validDimension(String value) {
        ResourceLocation parsed = ResourceLocation.tryParse(value);
        return parsed != null && parsed.toString().equals(value);
    }
    private static boolean validKind(String value) {
        if (value == null) return false;
        try { WorkshopAssistantRules.Kind.valueOf(value); return true; }
        catch (IllegalArgumentException failure) { return false; }
    }
    private static WorkshopAssistantRegistry load(CompoundTag tag, HolderLookup.Provider provider) {
        WorkshopAssistantRegistry data = new WorkshopAssistantRegistry();
        data.valid = false; data.unknown = tag.copy();
        try {
            if (!tag.getAllKeys().equals(Set.of("version", "entries")) || !tag.contains("version", Tag.TAG_INT) ||
                (tag.getInt("version") != 2 && tag.getInt("version") != 3) || !tag.contains("entries", Tag.TAG_LIST)) return data;
            int version = tag.getInt("version");
            ListTag list = (ListTag) tag.get("entries");
            if (list.size() > MAX_ROWS || (!list.isEmpty() && list.getElementType() != Tag.TAG_COMPOUND)) return data;
            Set<UUID> instances = new HashSet<>(), movingOwners = new HashSet<>();
            Set<String> sites = new HashSet<>();
            for (int i = 0; i < list.size(); i++) {
                CompoundTag row = list.getCompound(i);
                if (!row.hasUUID("owner") || !row.hasUUID("instance") || !row.contains("dimension", Tag.TAG_STRING) ||
                    !row.contains("x", Tag.TAG_INT) || !row.contains("y", Tag.TAG_INT) || !row.contains("z", Tag.TAG_INT)) return data;
                UUID owner = row.getUUID("owner"), instance = row.getUUID("instance");
                String dimension = row.getString("dimension");
                BlockPos pos = new BlockPos(row.getInt("x"), row.getInt("y"), row.getInt("z"));
                if (!validDimension(dimension) || !instances.add(instance)) return data;
                Status status;
                String destinationDimension = null, kind = null;
                BlockPos destination = null; int level = 0;
                if (version == 2) {
                    if (!row.getAllKeys().equals(V2_KEYS) || !row.contains("active", Tag.TAG_BYTE) ||
                        (row.getByte("active") != 0 && row.getByte("active") != 1)) return data;
                    status = row.getBoolean("active") ? Status.ACTIVE : Status.RETIRED;
                } else {
                    if (!row.contains("status", Tag.TAG_STRING)) return data;
                    status = Status.valueOf(row.getString("status"));
                    if (status == Status.MOVING) {
                        boolean hasDestination = row.getAllKeys().equals(V3_DEST);
                        if ((!hasDestination && !row.getAllKeys().equals(V3_MOVE)) || !row.contains("kind", Tag.TAG_STRING) ||
                            !row.contains("level", Tag.TAG_INT) || !movingOwners.add(owner)) return data;
                        kind = row.getString("kind"); level = row.getInt("level");
                        if (!validKind(kind) || level < 1 || level > WorkshopAssistantRules.MAX_LEVEL) return data;
                        if (hasDestination) {
                            if (!row.contains("destination_dimension", Tag.TAG_STRING) || !row.contains("destination_x", Tag.TAG_INT) ||
                                !row.contains("destination_y", Tag.TAG_INT) || !row.contains("destination_z", Tag.TAG_INT)) return data;
                            destinationDimension = row.getString("destination_dimension");
                            destination = new BlockPos(row.getInt("destination_x"), row.getInt("destination_y"), row.getInt("destination_z"));
                            if (!validDimension(destinationDimension)) return data;
                        }
                    } else if (!row.getAllKeys().equals(V3_BASE)) return data;
                }
                if (status != Status.RETIRED && !sites.add(site(dimension, pos))) return data;
                if (destination != null && !sites.add(site(destinationDimension, destination))) return data;
                data.entries.add(new Entry(owner, dimension, pos, instance, status, destinationDimension, destination, kind, level));
            }
            data.version = version; data.valid = true; data.unknown = null;
        } catch (RuntimeException ignored) { data.entries.clear(); }
        return data;
    }
    @Override public CompoundTag save(CompoundTag tag, HolderLookup.Provider provider) {
        if (!valid) return unknown == null ? tag : unknown.copy();
        tag.putInt("version", version);
        ListTag list = new ListTag();
        for (Entry entry : entries) {
            CompoundTag row = new CompoundTag();
            row.putUUID("owner", entry.owner()); row.putString("dimension", entry.dimension());
            row.putInt("x", entry.pos().getX()); row.putInt("y", entry.pos().getY()); row.putInt("z", entry.pos().getZ());
            row.putUUID("instance", entry.instance());
            if (version == 2) row.putBoolean("active", entry.status() == Status.ACTIVE);
            else {
                row.putString("status", entry.status().name());
                if (entry.status() == Status.MOVING) {
                    row.putString("kind", entry.kind()); row.putInt("level", entry.level());
                    if (entry.destination() != null) {
                        row.putString("destination_dimension", entry.destinationDimension());
                        row.putInt("destination_x", entry.destination().getX()); row.putInt("destination_y", entry.destination().getY());
                        row.putInt("destination_z", entry.destination().getZ());
                    }
                }
            }
            list.add(row);
        }
        tag.put("entries", list); return tag;
    }
    private static String site(String dimension, BlockPos pos) {
        return dimension + "|" + pos.getX() + "," + pos.getY() + "," + pos.getZ();
    }
    static WorkshopAssistantRegistry get(MinecraftServer server) {
        if (server == null || !server.isSameThread() || server.overworld() == null) return null;
        var legacy = server.getWorldPath(LevelResource.ROOT).resolve("data").resolve("xinhuo_workshop_assistants_v1.dat");
        if (!Files.notExists(legacy)) return null;
        var storage = server.overworld().getDataStorage();
        var existing = storage.get(FACTORY, NAME);
        var path = server.getWorldPath(LevelResource.ROOT).resolve("data").resolve(NAME + ".dat");
        var marker = path.resolveSibling(NAME + ".installed");
        if (existing != null) {
            if (existing.installationChecked) return existing;
            if (!existing.valid || !installationMarker(marker)) return null;
            existing.installationChecked = true;
            return existing;
        }
        // 已安装后索引缺失不可当成新世界。首次安装标记先写；途中失败宁可停住。
        if (!Files.notExists(path) || !Files.notExists(marker) || !installationMarker(marker)) return null;
        existing = storage.computeIfAbsent(FACTORY, NAME);
        existing.installationChecked = true;
        if (!existing.commit(server)) return null;
        return existing;
    }
    private static boolean installationMarker(Path marker) {
        try {
            if (Files.notExists(marker)) {
                Files.createDirectories(marker.getParent());
                try (FileChannel channel=FileChannel.open(marker,StandardOpenOption.CREATE_NEW,StandardOpenOption.WRITE)) {
                    ByteBuffer bytes=ByteBuffer.wrap(INSTALLATION);
                    while(bytes.hasRemaining()) channel.write(bytes);
                    channel.force(true);
                }
            }
            return Files.isRegularFile(marker) && Files.size(marker)==INSTALLATION.length &&
                java.util.Arrays.equals(Files.readAllBytes(marker),INSTALLATION);
        } catch (Exception failure) { return false; }
    }
    private static String dimension(ServerLevel level) { return level.dimension().location().toString(); }
    private boolean occupied(String dimension, BlockPos pos) {
        for (Entry e : entries) {
            if (e.status() != Status.RETIRED && e.dimension().equals(dimension) && e.pos().equals(pos)) return true;
            if (e.status() == Status.MOVING && e.destination() != null && e.destinationDimension().equals(dimension) && e.destination().equals(pos)) return true;
        }
        return false;
    }
    boolean ready() { return valid; }
    int count(UUID owner) {
        if (!valid || owner == null) return -1;
        int n = 0; for (Entry entry : entries) if (entry.status() != Status.RETIRED && entry.owner().equals(owner)) n++;
        return n;
    }
    boolean vacant(ServerLevel level, BlockPos pos) {
        return valid && level != null && pos != null && entries.size() < MAX_ROWS && !occupied(dimension(level), pos);
    }
    boolean knownInstance(UUID instance) {
        if (!valid || instance == null) return true;
        for (Entry entry : entries) if (entry.instance().equals(instance)) return true;
        return false;
    }
    boolean matches(ServerLevel level, BlockPos pos, UUID owner, UUID instance) {
        if (!valid || level == null || pos == null || owner == null || instance == null) return false;
        String dim = dimension(level);
        for (Entry e : entries) if (e.status() == Status.ACTIVE && e.dimension().equals(dim) && e.pos().equals(pos))
            return e.owner().equals(owner) && e.instance().equals(instance);
        return false;
    }
    /** 登记不可用时也返回 null；调用方必须先核 ready()。 */
    UUID activeAt(ServerLevel level, BlockPos pos, UUID owner) {
        if (!valid || level == null || pos == null || owner == null) return null;
        String dim = dimension(level);
        for (Entry e : entries) if (e.status() == Status.ACTIVE && e.owner().equals(owner) &&
                e.dimension().equals(dim) && e.pos().equals(pos)) return e.instance();
        return null;
    }
    private static String dimLabel(String dim) {
        return switch (dim) {
            case "minecraft:overworld" -> "生存世界";
            case "minecraft:the_nether" -> "下界";
            case "minecraft:the_end" -> "末地";
            case "liandong:hub" -> "薪火主城";
            case "liandong:hunting" -> "荒原猎场";
            case "liandong:resource" -> "资源世界";
            case "twilightforest:twilight_forest" -> "暮色森林";
            case "undergarden:undergarden" -> "幽暗花园";
            default -> "异界";
        };
    }

    /** 只列登记中的本人位置；不加载区块，不声明现场仍存在方块。 */
    List<String> ownerSites(UUID owner) {
        if (!valid || owner == null) throw new IllegalStateException("炉册尚在整顿");
        List<String> result = new ArrayList<>();
        for (Entry e : entries) {
            if (!e.owner().equals(owner) || e.status() == Status.RETIRED) continue;
            String stateText = e.status() == Status.MOVING ? "迁徙中" : "运转中";
            result.add("§7· [" + stateText + "] " + dimLabel(e.dimension()) + " (" + e.pos().getX() + ", " + e.pos().getY() + ", " + e.pos().getZ() + ")");
            if (e.status() == Status.MOVING && e.destination() != null)
                result.add("§7· [新炉位] " + dimLabel(e.destinationDimension()) + " (" + e.destination().getX() + ", " + e.destination().getY() + ", " + e.destination().getZ() + ")");
        }
        return List.copyOf(result);
    }
    boolean register(ServerLevel level, BlockPos pos, UUID owner, UUID instance, int limit) {
        if (level == null || !level.getServer().isSameThread() || owner == null || instance == null ||
            limit < 1 || count(owner) < 0 || count(owner) >= limit || !vacant(level, pos)) return false;
        for (Entry entry : entries) if (entry.instance().equals(instance)) return false;
        entries.add(new Entry(owner, dimension(level), pos.immutable(), instance, Status.ACTIVE, null, null, null, 0));
        return commit(level.getServer());
    }
    /** 调用方必须先独立确认现场及磁盘均无原实体；只留墓碑，不回收物品。 */
    boolean retireMissing(ServerLevel level, BlockPos pos, UUID owner, UUID instance) {
        if (level == null || !level.getServer().isSameThread() || !matches(level, pos, owner, instance)) return false;
        for (int i = 0; i < entries.size(); i++) {
            Entry e = entries.get(i);
            if (e.status() == Status.ACTIVE && e.owner().equals(owner) && e.instance().equals(instance) &&
                e.dimension().equals(dimension(level)) && e.pos().equals(pos)) {
                entries.set(i, new Entry(e.owner(), e.dimension(), e.pos(), e.instance(), Status.RETIRED, null, null, null, 0));
                return commit(level.getServer());
            }
        }
        return false;
    }
    /** 控制层已从现场取回空炉并生成独立打包实例后，只退役旧登记。 */
    boolean retireReclaimed(ServerLevel level, BlockPos pos, UUID owner, UUID instance) {
        if (level == null || !level.getServer().isSameThread() || !matches(level, pos, owner, instance)) return false;
        for (int i = 0; i < entries.size(); i++) {
            Entry e = entries.get(i);
            if (e.status() == Status.ACTIVE && e.owner().equals(owner) && e.instance().equals(instance) &&
                e.dimension().equals(dimension(level)) && e.pos().equals(pos)) {
                entries.set(i, new Entry(e.owner(), e.dimension(), e.pos(), e.instance(), Status.RETIRED, null, null, null, 0));
                return commit(level.getServer());
            }
        }
        return false;
    }
    private Entry moving(UUID owner) {
        if (!valid || owner == null) return null;
        for (Entry e : entries) if (e.status() == Status.MOVING && e.owner().equals(owner)) return e;
        return null;
    }
    Move pending(UUID owner) {
        Entry e = moving(owner);
        return e == null ? null : new Move(e.owner(), e.instance(), e.dimension(), e.pos(), e.destinationDimension(), e.destination(), e.kind(), e.level());
    }
    private boolean commit(MinecraftServer server) {
        CompoundTag expected = null;
        try {
            if (!valid || server == null || !server.isSameThread() || get(server) != this) throw new IllegalStateException("登记上下文不可核");
            expected = save(new CompoundTag(), server.registryAccess());
            setDirty(); server.overworld().getDataStorage().save(); IOUtilities.waitUntilIOWorkerComplete();
            var path = server.getWorldPath(LevelResource.ROOT).resolve("data").resolve(NAME + ".dat");
            CompoundTag disk = NbtIo.readCompressed(path, NbtAccounter.create(67108864));
            if (!disk.contains("data", Tag.TAG_COMPOUND) || !disk.getCompound("data").equals(expected))
                throw new IllegalStateException("登记落盘内容不一致");
            return true;
        } catch (Exception | LinkageError failure) {
            // 不猜测磁盘落在哪一步，也不使用旧内存快照回滚。
            if (expected != null) unknown = expected.copy();
            valid = false;
            return false;
        }
    }
    /** 调用者必须先验证本人、实体空仓及区块落盘；仅转换登记。 */
    boolean beginMove(ServerLevel level, BlockPos pos, UUID owner, UUID instance, String kind, int assistantLevel) {
        if (level == null || !level.getServer().isSameThread() || !valid || moving(owner) != null ||
            !validKind(kind) || assistantLevel < 1 || assistantLevel > WorkshopAssistantRules.MAX_LEVEL || !matches(level, pos, owner, instance)) return false;
        for (int i = 0; i < entries.size(); i++) {
            Entry e = entries.get(i);
            if (e.status() == Status.ACTIVE && e.owner().equals(owner) && e.instance().equals(instance) &&
                e.dimension().equals(dimension(level)) && e.pos().equals(pos)) {
                entries.set(i, new Entry(owner, e.dimension(), e.pos(), instance, Status.MOVING, null, null, kind, assistantLevel));
                version = 3; return commit(level.getServer());
            }
        }
        return false;
    }
    /** 目标本人领地、实际空位及落盘由控制层验证；每次搬迁只能选一次目的地。 */
    boolean reserveDestination(MinecraftServer server, UUID owner, String destinationDimension, BlockPos destination) {
        if (server == null || !server.isSameThread() || !valid || owner == null || destination == null ||
            destinationDimension == null || !validDimension(destinationDimension)) return false;
        Entry e = moving(owner);
        if (e == null || e.destination() != null || occupied(destinationDimension, destination)) return false;
        int i = entries.indexOf(e);
        entries.set(i, new Entry(e.owner(), e.dimension(), e.pos(), e.instance(), Status.MOVING,
            destinationDimension, destination.immutable(), e.kind(), e.level()));
        return commit(server);
    }
    /** 控制层须先核验原实体；已有目标时须另证目标已移除并读回。 */
    boolean cancelMove(MinecraftServer server, UUID owner, boolean destinationAbsent) {
        if (server == null || !server.isSameThread() || !valid || owner == null) return false;
        Entry e = moving(owner);
        if (e == null || (e.destination() != null && !destinationAbsent)) return false;
        int i = entries.indexOf(e);
        entries.set(i, new Entry(e.owner(), e.dimension(), e.pos(), e.instance(), Status.ACTIVE, null, null, null, 0));
        return commit(server);
    }
    /** 必须由控制层先确认源区块与目标区块的持久状态；此方法不检查区块。 */
    boolean finishMove(MinecraftServer server, UUID owner) {
        if (server == null || !server.isSameThread() || !valid || owner == null) return false;
        Entry e = moving(owner);
        if (e == null || e.destination() == null) return false;
        int i = entries.indexOf(e);
        entries.set(i, new Entry(e.owner(), e.destinationDimension(), e.destination(), e.instance(), Status.ACTIVE, null, null, null, 0));
        return commit(server);
    }
    boolean matchesMoveDestination(ServerLevel level, BlockPos pos, UUID owner, UUID instance) {
        if (!valid || level == null || pos == null || owner == null || instance == null) return false;
        Entry e = moving(owner);
        return e != null && instance.equals(e.instance()) && e.destination() != null &&
            e.destinationDimension().equals(dimension(level)) && e.destination().equals(pos);
    }
}
