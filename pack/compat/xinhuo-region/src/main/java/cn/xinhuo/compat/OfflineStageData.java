package cn.xinhuo.compat;

import cn.xinhuo.region.mixin.PlayerSaveAccessMixin;
import dev.latvian.mods.kubejs.core.EntityKJS;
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
import net.minecraft.nbt.CompoundTag;
import net.minecraft.nbt.NbtAccounter;
import net.minecraft.nbt.NbtIo;
import net.minecraft.nbt.Tag;
import net.minecraft.server.MinecraftServer;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.server.players.PlayerList;
import net.minecraft.world.level.storage.LevelResource;
import net.neoforged.neoforge.common.IOUtilities;
import net.neoforged.neoforge.common.util.FakePlayer;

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
        CompoundTag result = readSnapshot(server, uuid);
        // No tick can interleave on the main thread, but a synchronous callback must not
        // allow a snapshot to be used as offline if the same UUID became online.
        if (server.getPlayerList().getPlayer(uuid) != null) return status("PLAYER_ONLINE", uuid);
        return result;
    }

    /**
     * Save one currently registered real player through native PlayerList.save, wait for
     * NeoForge's IO worker, and compare the actual KubeJS data on disk with an independent
     * copy of the player's current raw KubeJS data. A matching older file is indistinguishable
     * from a no-op save: SAVE_MATCHED asserts data equality, not a new durable write or fsync.
     */
    public static CompoundTag saveOnline(ServerPlayer player) {
        if (player == null) return status("INVALID_PLAYER", null);
        MinecraftServer server = player.getServer();
        if (server == null) return status("INVALID_SERVER", null);
        if (!server.isSameThread()) return status("WRONG_THREAD", null);
        UUID uuid = player.getUUID();
        PlayerList players = server.getPlayerList();
        if (players == null) return status("SERVER_NOT_READY", uuid);
        if (player instanceof FakePlayer || players.getPlayer(uuid) != player) return status("PLAYER_NOT_ONLINE", uuid);
        if (!((Object) player instanceof EntityKJS)) return status("KUBEJS_UNAVAILABLE", uuid);
        EntityKJS kjs = (EntityKJS) (Object) player;
        CompoundTag raw;
        try {
            raw = kjs.kjs$getRawPersistentData();
        } catch (RuntimeException failure) {
            return status("KUBEJS_UNAVAILABLE", uuid);
        }
        if (raw == null || raw.isEmpty()) return status("KUBEJS_DATA_MISSING", uuid);
        CompoundTag expected = raw.copy();
        if (!((Object) players instanceof PlayerSaveAccessMixin)) return status("SAVE_INVOKER_UNAVAILABLE", uuid);
        try {
            ((PlayerSaveAccessMixin) (Object) players).xinhuo$savePlayer(player);
            IOUtilities.waitUntilIOWorkerComplete();
        } catch (RuntimeException failure) {
            return status("SAVE_OR_WAIT_ERROR", uuid);
        }
        if (players.getPlayer(uuid) != player) return status("PLAYER_NOT_ONLINE", uuid);
        CompoundTag now;
        try {
            now = kjs.kjs$getRawPersistentData();
        } catch (RuntimeException failure) {
            return status("KUBEJS_UNAVAILABLE", uuid);
        }
        if (now == null || !expected.equals(now)) return status("MEMORY_CHANGED", uuid);
        CompoundTag result = readSnapshot(server, uuid);
        if (!"READ_OK".equals(result.getString("status"))) return result;
        if (!expected.equals(result.getCompound("data"))) return status("SAVE_MISMATCH", uuid);
        result.putString("status", "SAVE_MATCHED");
        return result;
    }

    private static CompoundTag readSnapshot(MinecraftServer server, UUID uuid) {
        Path path;
        try {
            path = server.getWorldPath(LevelResource.PLAYER_DATA_DIR).resolve(uuid + ".dat");
        } catch (RuntimeException failure) {
            return status("FILE_READ_ERROR", uuid);
        }
        byte[] bytes;
        try (InputStream in = Files.newInputStream(path, LinkOption.NOFOLLOW_LINKS)) {
            bytes = in.readNBytes(MAX_COMPRESSED_BYTES + 1);
        } catch (NoSuchFileException missing) {
            return status("FILE_MISSING", uuid);
        } catch (IOException | RuntimeException failure) {
            return status("FILE_READ_ERROR", uuid);
        }
        if (bytes.length > MAX_COMPRESSED_BYTES) return status("FILE_TOO_LARGE", uuid);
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
        result.put("data", data.copy());
        return result;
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
