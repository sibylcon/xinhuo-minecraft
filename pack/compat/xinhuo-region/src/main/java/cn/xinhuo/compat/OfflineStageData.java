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
    private static final java.util.concurrent.atomic.AtomicLong DISABLED_MODE_EPOCH = new java.util.concurrent.atomic.AtomicLong();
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

    /** Same-JVM load generation only; not trusted time or a persistent mode epoch. */
    public static String beginDisabledMode() {
        long next = DISABLED_MODE_EPOCH.incrementAndGet();
        if (next <= 0) throw new IllegalStateException("Disabled mode generation exhausted");
        return Long.toString(next);
    }

    public static boolean isDisabledModeCurrent(String token) {
        long current = DISABLED_MODE_EPOCH.get();
        return current > 0 && token != null && token.equals(Long.toString(current));
    }

    /**
     * Disabled-only v1 compatibility for this exact reviewed script pair.
     * Fixed paths and hashes deliberately prevent the scripts from approving their own
     * future changes. The caller still enforces the original certificate, file and
     * qualification checks. Server administrators who can replace this JAR remain trusted.
     */
    public static String legacyDisabledRuleFingerprint(String configuration, String mode, String generation) {
        if (!"DISABLED".equals(mode) || !isDisabledModeCurrent(generation)) throw new IllegalStateException("Maintenance mode unavailable");
        if (configuration == null) throw new IllegalArgumentException("configuration is null");
        try {
            String activeLevel = Files.readString(Path.of("kubejs/server_scripts/27_level.js"), StandardCharsets.UTF_8);
            String activeMachine = Files.readString(Path.of("kubejs/server_scripts/xh_machine_access.js"), StandardCharsets.UTF_8);
            String modeScript = Files.readString(Path.of("kubejs/server_scripts/xh_civilization_maintenance_access.js"), StandardCharsets.UTF_8);
            String oldLevel = Files.readString(Path.of("kubejs/config/xh_maintenance_legacy_level.txt"), StandardCharsets.UTF_8);
            String oldMachine = Files.readString(Path.of("kubejs/config/xh_maintenance_legacy_machine.txt"), StandardCharsets.UTF_8);
            if (!sha256Text(activeLevel).equals("449dfea1ea53322fb71d96b36dd6eacb84924e61f8e018ce9c3c5924c52eadaa") ||
                !sha256Text(activeMachine).equals("a06c80535f4b1618b5d242cc620f7eb4920ffe4c657c8b7e9b37c1b166858bee") ||
                !sha256Text(modeScript).equals("69d47e7f9079d0ee00efe531412580d40634d84ca24d91c937e2ea616c35b10d") ||
                !sha256Text(oldLevel).equals("f350f5104be3d458d1938807c1b0f7567bf74a213b4de787e4e0ded9030a2a9f") ||
                !sha256Text(oldMachine).equals("8e65f680a578a717beef90347bd3fc6ed0e98e09c336b74de6f01cbbb61d3426"))
                throw new IllegalStateException("Unapproved disabled compatibility files");
            if (!isDisabledModeCurrent(generation)) throw new IllegalStateException("Disabled mode generation changed");
            return sha256Text(oldLevel + "\n" + configuration + "\n" + oldMachine);
        } catch (IOException | SecurityException failure) {
            throw new IllegalStateException("Unable to read disabled compatibility files", failure);
        }
    }

    /**
     * Disabled-only bridge for the reviewed mastery pricing change. The old rules are
     * identified by immutable source snapshots, not by certificates supplied by JS.
     * The caller is pinned and constructs both JSON strings using the same runtime.
     */
    public static String masteryDisabledRuleFingerprint(String configuration, String previousConfiguration, String mode, String generation) {
        if (!"DISABLED".equals(mode) || !isDisabledModeCurrent(generation)) throw new IllegalStateException("Maintenance mode unavailable");
        if (configuration == null || previousConfiguration == null) throw new IllegalArgumentException("configuration is null");
        try {
            String activeLevel = Files.readString(Path.of("kubejs/server_scripts/27_level.js"), StandardCharsets.UTF_8);
            String activeMachine = Files.readString(Path.of("kubejs/server_scripts/xh_machine_access.js"), StandardCharsets.UTF_8);
            String modeScript = Files.readString(Path.of("kubejs/server_scripts/xh_civilization_maintenance_access.js"), StandardCharsets.UTF_8);
            String oldLevel = Files.readString(Path.of("kubejs/config/xh_maintenance_legacy_level.txt"), StandardCharsets.UTF_8);
            String oldMachine = Files.readString(Path.of("kubejs/config/xh_maintenance_legacy_machine.txt"), StandardCharsets.UTF_8);
            String activeConfig = Files.readString(Path.of("kubejs/config/liandong_level.json"), StandardCharsets.UTF_8);
            String oldConfig = Files.readString(Path.of("kubejs/config/xh_skill_mastery_legacy_level_config.json"), StandardCharsets.UTF_8);
            String activeConfigHash = sha256Text(activeConfig);
            boolean dungeonTransition = activeConfigHash.equals("75d959d7d3596946bc2f217ffcb385667212722e04090db48e2402be2d41ad0f");
            boolean stageResearchTransition = activeConfigHash.equals("1ee5f93066d16172ae128ef3d8265a72b37455da8201fc1db4405aa9518be55f");
            boolean stage0XpTransition = activeConfigHash.equals("67c9095cf39d8014d19318d290c8a14bebe95012d63291066093effddf28f763");
            if (!(sha256Text(activeLevel).equals("2f4e58ae8b62f4fa0586f041c7b39e8d06b5a82664278c985380233f99965c40") ||
                  sha256Text(activeLevel).equals("18203c7f85625435d2236129c8152c8b7e5ebafad97074310642863043e63444") ||
                  sha256Text(activeLevel).equals("5a04ca8956a787b1df0598f3d6917edfca5c43ef9636ba29419280bb7edeadac")) ||
                !sha256Text(activeMachine).equals("ee87c9d0816cc4f576117cf4d8eacbace0545771599e63c819122a42ef169017") ||
                !sha256Text(modeScript).equals("69d47e7f9079d0ee00efe531412580d40634d84ca24d91c937e2ea616c35b10d") ||
                !sha256Text(oldLevel).equals("f350f5104be3d458d1938807c1b0f7567bf74a213b4de787e4e0ded9030a2a9f") ||
                !sha256Text(oldMachine).equals("8e65f680a578a717beef90347bd3fc6ed0e98e09c336b74de6f01cbbb61d3426") ||
                !(dungeonTransition || stageResearchTransition || stage0XpTransition || activeConfigHash.equals("b58765a5e444ffc6e0edecc7051c408a33c7ef391b9cd942e4d053c98b04aca3")) ||
                !sha256Text(oldConfig).equals("ab107cb058b69332beb64a2f3edafb413c625d05aac43b1fd9ab0ae0e05046da"))
                throw new IllegalStateException("Unapproved mastery compatibility files");
            com.google.gson.JsonElement active = com.google.gson.JsonParser.parseString(activeConfig);
            com.google.gson.JsonElement previous = com.google.gson.JsonParser.parseString(oldConfig);
            // These hashes were measured with the exact packaged Rhino JSON runtime.
            if ((!(dungeonTransition || stageResearchTransition || stage0XpTransition) && !sha256Text(configuration).equals("adb23bd516e99ab22fa34e0994ba4db57c7ceae29e76e61660952eb26d28f11b")) ||
                !sha256Text(previousConfiguration).equals("678290a095166e62c179a28c00825455f7f6ebd0506c88d7ebcc27f9c357d2f7") ||
                !active.equals(com.google.gson.JsonParser.parseString(configuration)) ||
                !previous.equals(com.google.gson.JsonParser.parseString(previousConfiguration)))
                throw new IllegalStateException("Loaded configuration does not match approved file");
            com.google.gson.JsonObject withoutMastery = active.getAsJsonObject().deepCopy();
            if (dungeonTransition || stageResearchTransition || stage0XpTransition) {
                String baseline = Files.readString(Path.of("kubejs/config/xh_dungeon_legacy_level_config.json"), StandardCharsets.UTF_8);
                if (!sha256Text(baseline).equals("b58765a5e444ffc6e0edecc7051c408a33c7ef391b9cd942e4d053c98b04aca3"))
                    throw new IllegalStateException("Unapproved dungeon baseline");
                com.google.gson.JsonObject cats = withoutMastery.getAsJsonObject("sources").getAsJsonObject("skills")
                    .getAsJsonObject("mastery").getAsJsonObject("new_categories");
                com.google.gson.JsonElement dungeon = cats.remove("dungeoneering");
                if (dungeon == null || !dungeon.isJsonPrimitive() || !dungeon.getAsJsonPrimitive().isString() ||
                    !dungeon.getAsString().equals("exploration"))
                    throw new IllegalStateException("Unapproved dungeon configuration transition");
                if (stageResearchTransition || stage0XpTransition) {
                    com.google.gson.JsonObject researchDirs = withoutMastery.getAsJsonObject("growth").getAsJsonObject("research_directions");
                    String[][] addedResearch = {
                        {"xh14:research_workshop", "engineering"},
                        {"xh_stage6:research_industry", "engineering"},
                        {"xh_stage6:research_magic_equipment", "magic"},
                        {"xh_stage7:research_storage", "engineering"},
                        {"xh_stage7:research_spell_turret", "magic"},
                        {"xh_stage8:research_ink_workshop", "magic"},
                        {"xh_stage9:research_enchanter_bow", "magic"}
                    };
                    for (String[] entry : addedResearch) {
                        com.google.gson.JsonElement dir = researchDirs.remove(entry[0]);
                        if (dir == null || !dir.isJsonPrimitive() || !dir.getAsJsonPrimitive().isString() ||
                            !dir.getAsString().equals(entry[1]))
                            throw new IllegalStateException("Unapproved research configuration transition: " + entry[0]);
                    }
                }
                if (stage0XpTransition) {
                    com.google.gson.JsonObject growthObj = withoutMastery.getAsJsonObject("growth");
                    if (growthObj.get("research_xp").getAsInt() != 400)
                        throw new IllegalStateException("Unapproved stage0 research_xp transition");
                    growthObj.addProperty("research_xp", 15);
                    com.google.gson.JsonObject awardsObj = withoutMastery.getAsJsonObject("awards");
                    com.google.gson.JsonObject researchFirst = awardsObj.getAsJsonObject("liandong:research_first");
                    if (researchFirst == null || researchFirst.get("xp").getAsInt() != 400)
                        throw new IllegalStateException("Unapproved stage0 research_first transition");
                    researchFirst.addProperty("xp", 15);
                    String[] addedAwards = {
                        "liandong:stage0_second_research",
                        "liandong:stage0_stone_furnace",
                        "liandong:stage0_metallurgy",
                        "liandong:stage0_workshop_craft",
                        "liandong:stage0_first_coin",
                        "liandong:stage0_hunting_explore",
                        "liandong:stage0_hunting_trial"
                    };
                    for (String awardKey : addedAwards) {
                        if (awardsObj.remove(awardKey) == null)
                            throw new IllegalStateException("Unapproved stage0 award transition: " + awardKey);
                    }
                }
                if (!withoutMastery.equals(com.google.gson.JsonParser.parseString(baseline)))
                    throw new IllegalStateException("Unapproved dungeon configuration transition");
            }
            com.google.gson.JsonObject skills = withoutMastery.getAsJsonObject("sources").getAsJsonObject("skills");
            if (skills.remove("mastery") == null || !withoutMastery.equals(previous))
                throw new IllegalStateException("Unapproved mastery configuration transition");
            if (!isDisabledModeCurrent(generation)) throw new IllegalStateException("Disabled mode generation changed");
            return sha256Text(oldLevel + "\n" + previousConfiguration + "\n" + oldMachine);
        } catch (IOException | SecurityException | com.google.gson.JsonParseException | IllegalStateException | NullPointerException failure) {
            throw new IllegalStateException("Unable to verify mastery compatibility", failure);
        }
    }

    /** Deterministic main-inventory NBT evidence; this function does not read a file. */
    public static String maintenanceMainInventoryFingerprint(CompoundTag playerData) {
        if (playerData == null || !playerData.contains("Inventory", Tag.TAG_LIST))
            throw new IllegalArgumentException("Inventory unavailable");
        var input = (net.minecraft.nbt.ListTag) playerData.get("Inventory");
        if (!input.isEmpty() && input.getElementType() != Tag.TAG_COMPOUND)
            throw new IllegalArgumentException("Inventory elements invalid");
        if (input.size() > 64) throw new IllegalArgumentException("Inventory exceeds bound");
        CompoundTag[] slots = new CompoundTag[36];
        for (int i = 0; i < input.size(); i++) {
            CompoundTag item = input.getCompound(i);
            if (!item.contains("Slot", Tag.TAG_BYTE)) throw new IllegalArgumentException("Inventory slot unavailable");
            int slot = Byte.toUnsignedInt(item.getByte("Slot"));
            if (slot >= 36) {
                if ((slot >= 100 && slot <= 103) || slot == 150) continue;
                throw new IllegalArgumentException("Unknown inventory slot");
            }
            if (slots[slot] != null) throw new IllegalArgumentException("Duplicate inventory slot");
            slots[slot] = item.copy();
        }
        var ordered = new net.minecraft.nbt.ListTag();
        for (CompoundTag item : slots) if (item != null) ordered.add(item);
        CompoundTag canonical = new CompoundTag();
        canonical.put("Inventory", ordered);
        try (var bytes = new java.io.ByteArrayOutputStream(); var out = new java.io.DataOutputStream(bytes)) {
            NbtIo.write(canonical, (java.io.DataOutput) out);
            out.flush();
            return sha256(bytes.toByteArray());
        } catch (IOException failure) {
            throw new IllegalStateException("Inventory evidence encoding failed", failure);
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
