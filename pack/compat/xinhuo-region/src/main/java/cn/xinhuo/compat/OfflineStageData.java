package cn.xinhuo.compat;

import java.io.ByteArrayInputStream;
import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.LinkOption;
import java.nio.file.NoSuchFileException;
import java.nio.file.Path;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.util.HexFormat;
import java.util.UUID;
import java.util.Map;
import java.util.WeakHashMap;
import java.util.function.Supplier;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.nbt.Tag;
import net.minecraft.server.MinecraftServer;
import net.minecraft.world.level.storage.LevelResource;

/**
 * Narrow, explicit player-file bridge. It does not calculate or authorize a stage.
 * A successful response contains a detached KubeJS tag and the SHA-256 of the exact
 * compressed bytes from which that tag was decoded. Callers must validate all policy
 * versions and revalidate freshness at their own authorization/commit boundary.
 */
public final class OfflineStageData {
    private static final int MAX_COMPRESSED_BYTES = 16 * 1024 * 1024;
    private static final long MAX_DECODED_BYTES = 64L * 1024 * 1024;
    private static final String KUBEJS_DATA = "KubeJSPersistentData";
    private static final int PROOF_MAX_ENTRIES = 4;
    private static final long PROOF_MAX_BYTES = 32L * 1024 * 1024;
    private static final ThreadLocal<ProofScope> PROOF_SCOPE = new ThreadLocal<>();
    // value仅含路径、字节和小型证明字段，不反向持有服务器；旧服务器可被回收。
    private static final Map<MinecraftServer, ProofWorkload> PROOF_CACHES = new WeakHashMap<>();

    private static final class ProofScope {
        final MinecraftServer server;
        int remaining;
        ProofScope(MinecraftServer server, boolean verifyFiles) { this.server = server; this.remaining = verifyFiles ? 2 : 0; }
    }

    private static final class ProofWorkload {
        final ExactProofCache<Path, CompoundTag> cache = new ExactProofCache<>(PROOF_MAX_ENTRIES, PROOF_MAX_BYTES);
        long reads;
        long failures;
        long hashes;
    }

    /** 仅包内两设备政策调用可启用字段投影；其它readOffline调用仍返回原完整数据。 */
    static <T> T withProductionProofs(MinecraftServer server, boolean verifyFiles, Supplier<T> action) {
        if (server == null || !server.isSameThread()) throw new IllegalStateException("Wrong proof thread");
        ProofScope previous = PROOF_SCOPE.get();
        if (previous != null) {
            if (previous.server != server) throw new IllegalStateException("Different proof server");
            return action.get(); // 嵌套不得重置两次读取上限。
        }
        PROOF_SCOPE.set(new ProofScope(server, verifyFiles));
        try { return action.get(); }
        finally { PROOF_SCOPE.remove(); }
    }

    private static ProofWorkload workload(MinecraftServer server, boolean create) {
        synchronized (PROOF_CACHES) {
            return create ? PROOF_CACHES.computeIfAbsent(server, ignored -> new ProofWorkload()) : PROOF_CACHES.get(server);
        }
    }

    /** 只读工作量计数；不读文件，不代表资格或已测性能。 */
    public static CompoundTag productionProofWorkload(MinecraftServer server) {
        if (server == null || !server.isSameThread()) return status("WRONG_THREAD", null);
        CompoundTag out = status("COUNTERS_ONLY", null);
        ProofWorkload w = workload(server, false);
        out.putLong("read_attempts", w == null ? 0 : w.reads);
        out.putLong("compressed_bytes_read", w == null ? 0 : w.cache.bytesRead());
        out.putLong("read_failures", w == null ? 0 : w.failures);
        out.putLong("decode_attempts", w == null ? 0 : w.cache.loads());
        out.putLong("sha256_computations", w == null ? 0 : w.hashes);
        out.putLong("exact_byte_reuses", w == null ? 0 : w.cache.hits());
        out.putLong("evictions", w == null ? 0 : w.cache.evictions());
        out.putLong("retained_compressed_bytes", w == null ? 0 : w.cache.retainedBytes());
        out.putInt("retained_entries", w == null ? 0 : w.cache.size());
        out.putLong("max_retained_compressed_bytes", PROOF_MAX_BYTES);
        out.putInt("max_retained_entries", PROOF_MAX_ENTRIES);
        return out;
    }

    private OfflineStageData() {}

    /** Hash UTF-8 text for an explicit caller-owned rule fingerprint. */
    public static String sha256Text(String text) {
        if (text == null) throw new IllegalArgumentException("text is null");
        return sha256(text.getBytes(StandardCharsets.UTF_8));
    }

    /** Fingerprint the two fixed authority scripts and the caller's loaded configuration. */
    public static String ruleFingerprint(String configuration) {
        if (configuration == null) throw new IllegalArgumentException("configuration is null");
        try {
            String level = Files.readString(Path.of("kubejs/server_scripts/27_level.js"), StandardCharsets.UTF_8);
            String machine = Files.readString(Path.of("kubejs/server_scripts/xh_machine_access.js"), StandardCharsets.UTF_8);
            return sha256Text(level + "\n" + configuration + "\n" + machine);
        } catch (IOException | SecurityException failure) {
            throw new IllegalStateException("Unable to read fixed authority scripts", failure);
        }
    }

    /** Read the requested offline UUID only, without loading or constructing a player. */
    public static CompoundTag readOffline(MinecraftServer server, String canonicalUuid) {
        if (server == null) return status("INVALID_SERVER", null);
        if (!server.isSameThread()) return status("WRONG_THREAD", null);
        UUID uuid = parseCanonical(canonicalUuid);
        if (uuid == null) return status("INVALID_UUID", null);
        if (server.getPlayerList() == null) return status("SERVER_NOT_READY", uuid);
        if (server.getPlayerList().getPlayer(uuid) != null) return status("PLAYER_ONLINE", uuid);
        ProofScope scope = PROOF_SCOPE.get();
        boolean productionProof = scope != null && scope.server == server;
        if (productionProof && scope.remaining-- <= 0) return status("PROOF_READ_LIMIT", uuid);
        CompoundTag result = readSnapshot(server, uuid, productionProof);
        // No tick can interleave on the main thread, but a synchronous callback must not
        // allow a snapshot to be used as offline if the same UUID became online.
        if (server.getPlayerList().getPlayer(uuid) != null) return status("PLAYER_ONLINE", uuid);
        return result;
    }

    private static CompoundTag readSnapshot(MinecraftServer server, UUID uuid, boolean productionProof) {
        Path path;
        try {
            path = server.getWorldPath(LevelResource.PLAYER_DATA_DIR).resolve(uuid + ".dat");
        } catch (RuntimeException failure) {
            return status("FILE_READ_ERROR", uuid);
        }
        ProofWorkload w = productionProof ? workload(server, true) : null;
        byte[] bytes;
        if (w != null) w.reads++;
        try (InputStream in = Files.newInputStream(path, LinkOption.NOFOLLOW_LINKS)) {
            if (w != null) {
                // 新鲜文件流逐字节比较；命中不再分配完整压缩副本或解码大NBT。
                return w.cache.resolve(path, in, MAX_COMPRESSED_BYTES, raw -> decodeSnapshot(uuid, raw, w)).copy();
            }
            bytes = in.readNBytes(MAX_COMPRESSED_BYTES + 1);
        } catch (ExactProofCache.TooLarge tooLarge) {
            if (w != null) w.failures++;
            return status("FILE_TOO_LARGE", uuid);
        } catch (NoSuchFileException missing) {
            if (w != null) w.failures++;
            return status("FILE_MISSING", uuid);
        } catch (IOException | RuntimeException failure) {
            if (w != null) w.failures++;
            return status("FILE_READ_ERROR", uuid);
        }
        if (bytes.length > MAX_COMPRESSED_BYTES) return status("FILE_TOO_LARGE", uuid);
        return decodeSnapshot(uuid, bytes, null);
    }

    private static CompoundTag decodeSnapshot(UUID uuid, byte[] bytes, ProofWorkload w) {
        CompoundTag root;
        try (InputStream in = new ByteArrayInputStream(bytes)) {
            root = NbtIo.readCompressed(in, NbtAccounter.create(MAX_DECODED_BYTES));
        } catch (IOException | RuntimeException failure) {
            return status("NBT_INVALID", uuid);
        }
        if (!root.hasUUID("UUID") || !uuid.equals(root.getUUID("UUID"))) return status("UUID_MISMATCH", uuid);
        if (!root.contains(KUBEJS_DATA, Tag.TAG_COMPOUND)) return status("KUBEJS_DATA_MISSING", uuid);
        CompoundTag data = root.getCompound(KUBEJS_DATA);
        if (data.isEmpty()) return status("KUBEJS_DATA_MISSING", uuid);
        CompoundTag result = status("READ_OK", uuid);
        result.putString("sha256", sha256(bytes));
        if (w != null) w.hashes++;
        result.put("data", w == null ? data.copy() : productionProjection(data));
        return result;
    }

    /** 严格对应未改stageFor/supports的字段读取；类型不符则省略，原校验仍拒绝。 */
    private static CompoundTag productionProjection(CompoundTag data) {
        CompoundTag out = new CompoundTag();
        if (data.contains("ld_civilization", Tag.TAG_COMPOUND)) {
            CompoundTag civ = data.getCompound("ld_civilization"), projected = new CompoundTag();
            copyTyped(civ, projected, "version", Tag.TAG_INT);
            copyTyped(civ, projected, "stage", Tag.TAG_INT);
            copyTyped(civ, projected, "verified_max", Tag.TAG_INT);
            out.put("ld_civilization", projected);
        }
        copyTyped(data, out, "ld_growth_version", Tag.TAG_INT);
        copyTyped(data, out, "ld_migration_version", Tag.TAG_INT);
        copyTyped(data, out, "ld_growth_xp", Tag.TAG_LONG);
        return out;
    }

    private static void copyTyped(CompoundTag source, CompoundTag target, String key, int type) {
        if (source.contains(key, type)) target.put(key, source.get(key).copy());
    }

    private static UUID parseCanonical(String text) {
        if (text == null) return null;
        try {
            UUID uuid = UUID.fromString(text);
            return uuid.toString().equals(text) ? uuid : null;
        } catch (IllegalArgumentException failure) {
            return null;
        }
    }

    private static CompoundTag status(String value, UUID uuid) {
        CompoundTag out = new CompoundTag();
        out.putString("status", value);
        if (uuid != null) out.putString("uuid", uuid.toString());
        return out;
    }

    private static String sha256(byte[] bytes) {
        try {
            return HexFormat.of().formatHex(MessageDigest.getInstance("SHA-256").digest(bytes));
        } catch (NoSuchAlgorithmException impossible) {
            throw new IllegalStateException("SHA-256 unavailable", impossible);
        }
    }
}
