package cn.xinhuo.region;

import com.google.gson.Gson;
import com.google.gson.JsonArray;
import com.google.gson.JsonElement;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import dev.shadowsoffire.apotheosis.tiers.GenContext;
import dev.shadowsoffire.apotheosis.tiers.WorldTier;
import net.minecraft.core.BlockPos;
import net.minecraft.nbt.CompoundTag;
import net.minecraft.world.entity.Entity;
import net.minecraft.world.entity.Mob;
import net.minecraft.world.entity.MobSpawnType;
import net.minecraft.server.level.ServerLevel;
import net.neoforged.fml.loading.FMLPaths;
import org.apache.logging.log4j.LogManager;
import org.apache.logging.log4j.Logger;

import java.io.Reader;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashSet;
import java.util.List;
import java.util.Set;

/** 唯一的区域配置及不可变出生来源。已有来源不跟随配置变化。 */
public final class RegionRules {
    public static final String KEY = "xinhuo_region";
    private static final Logger LOG = LogManager.getLogger("xinhuo_region");
    private static List<Region> regions;
    private RegionRules() {}

    private record Config(int version, List<String> allowed_dimensions, List<Region> regions) {}
    private record Region(String dimension, String id, int min_x, int max_x, int min_z, int max_z, String tier) {
        boolean contains(String dim, BlockPos pos) {
            return dimension.equals(dim) && pos.getX() >= min_x && pos.getX() <= max_x
                    && pos.getZ() >= min_z && pos.getZ() <= max_z;
        }
        boolean overlaps(Region other) {
            return dimension.equals(other.dimension) && min_x <= other.max_x && max_x >= other.min_x
                    && min_z <= other.max_z && max_z >= other.min_z;
        }
    }
    public static void load() {
        Path path = FMLPaths.CONFIGDIR.get().resolve("xinhuo_region.json");
        try (Reader reader = Files.newBufferedReader(path)) {
            JsonObject json = JsonParser.parseReader(reader).getAsJsonObject();
            requireInt(json, "version");
            if (!json.has("allowed_dimensions") || !json.get("allowed_dimensions").isJsonArray() || !json.has("regions") || !json.get("regions").isJsonArray()) throw new IllegalArgumentException("缺少维度或区域数组");
            JsonArray dimensions = json.getAsJsonArray("allowed_dimensions");
            Set<String> allowed = new HashSet<>();
            for (JsonElement value : dimensions) {
                if (!value.isJsonPrimitive() || !value.getAsJsonPrimitive().isString() || !value.getAsString().matches("[a-z0-9_.-]+:[a-z0-9_./-]+") || !allowed.add(value.getAsString())) throw new IllegalArgumentException("维度无效或重复");
            }
            for (JsonElement value : json.getAsJsonArray("regions")) {
                JsonObject region = value.getAsJsonObject();
                for (String field : List.of("min_x", "max_x", "min_z", "max_z")) requireInt(region, field);
                for (String field : List.of("dimension", "id", "tier")) if (!region.has(field) || !region.get(field).isJsonPrimitive() || !region.get(field).getAsJsonPrimitive().isString()) throw new IllegalArgumentException("缺少字符串 " + field);
            }
            Config config = new Gson().fromJson(json, Config.class);
            if (config == null || config.version <= 0 || config.allowed_dimensions == null || config.regions == null) throw new IllegalArgumentException("需要正整数 version 和 regions 数组");
            Set<String> ids = new HashSet<>();
            List<Region> checked = new ArrayList<>();
            for (Region r : config.regions) {
                if (r == null || r.dimension == null || !r.dimension.matches("[a-z0-9_.-]+:[a-z0-9_./-]+")
                    || !config.allowed_dimensions.contains(r.dimension) || r.id == null || !r.id.matches("[a-z0-9_.-]+") || r.min_x > r.max_x || r.min_z > r.max_z
                    || !ids.add(r.dimension + "/" + r.id)) throw new IllegalArgumentException("无效或重复的区域 " + r);
                WorldTier.valueOf(r.tier);
                if (checked.stream().anyMatch(r::overlaps)) throw new IllegalArgumentException("区域重叠 " + r);
                checked.add(r);
            }
            regions = List.copyOf(checked);
            version = config.version;
        } catch (Exception e) {
            throw new IllegalStateException("无法读取或校验 " + path + "；为避免错误分档，启动终止", e);
        }
    }
    private static void requireInt(JsonObject obj, String field) {
        JsonElement value = obj.get(field);
        if (value == null || !value.isJsonPrimitive() || !value.getAsJsonPrimitive().isNumber() || !value.getAsString().matches("-?(0|[1-9][0-9]*)")) throw new IllegalArgumentException("需要整数 " + field);
        Integer.parseInt(value.getAsString());
    }
    private static int version;

    /** 零分配返回配置命中区 ID，未命中返回 null。 */
    public static String regionIdAt(ServerLevel level, BlockPos pos) {
        if (regions == null || level == null || pos == null) return null;
        String dimension = level.dimension().location().toString();
        for (Region r : regions) if (r.contains(dimension, pos)) return r.id;
        return null;
    }

    /** 返回配置命中区的独立副本，未命中返回 null。 */
    public static CompoundTag regionAt(ServerLevel level, BlockPos pos) {
        String dimension = level.dimension().location().toString();
        for (Region r : regions) if (r.contains(dimension, pos)) {
            CompoundTag result = new CompoundTag();
            result.putString("dimension", dimension);
            result.putString("region", r.id);
            result.putInt("version", version);
            result.putString("tier", r.tier);
            return result;
        }
        return null;
    }
    public static void markFirstSpawn(Mob mob, ServerLevel level, MobSpawnType reason) {
        CompoundTag data = mob.getPersistentData();
        if (data.contains(KEY)) return;
        BlockPos pos = mob.blockPosition();
        CompoundTag source = regionAt(level, pos);
        if (source == null) return;
        source.putString("spawn_reason", reason.name());
        source.putInt("origin_x", pos.getX());
        source.putInt("origin_z", pos.getZ());
        data.put(KEY, source);
    }
    public static GenContext context(GenContext original, Entity entity) {
        if (original == null || !(entity instanceof Mob) || !entity.getPersistentData().contains(KEY)) return original;
        WorldTier tier;
        try {
            if (!entity.getPersistentData().contains(KEY, 10)) throw new IllegalArgumentException("来源不是复合标签");
            CompoundTag source = entity.getPersistentData().getCompound(KEY);
            if (!source.contains("version", 3) || source.getInt("version") <= 0
                || !source.contains("region", 8) || !source.getString("region").matches("[a-z0-9_.-]+")
                || !source.contains("dimension", 8) || !source.getString("dimension").matches("[a-z0-9_.-]+:[a-z0-9_./-]+")
                || !source.contains("tier", 8) || !source.contains("spawn_reason", 8)
                || !source.contains("origin_x", 3) || !source.contains("origin_z", 3)) throw new IllegalArgumentException("来源字段缺失或无效");
            MobSpawnType.valueOf(source.getString("spawn_reason"));
            tier = WorldTier.valueOf(source.getString("tier"));
        } catch (IllegalArgumentException e) {
            LOG.error("实体 {} 的区域来源损坏，按 HAVEN 保守处理；需要核查持久数据", entity.getUUID(), e);
            tier = WorldTier.HAVEN;
        }
        return new GenContext(original.rand(), tier, original.luck(), original.dimension(), original.biome(), original.stages());
    }
    /** 返回 NeoForge 原生持久数据的副本；空值代表无来源。 */
    public static CompoundTag source(Entity entity) {
        if (entity == null || !entity.getPersistentData().contains(KEY, 10)) return null;
        return entity.getPersistentData().getCompound(KEY).copy();
    }
    public static void inherit(Mob source, Mob replacement) {
        if (replacement == null || !source.getPersistentData().contains(KEY, 10)) return;
        CompoundTag tag = source.getPersistentData().getCompound(KEY);
        replacement.getSelfAndPassengers().forEach(entity -> entity.getPersistentData().put(KEY, tag.copy()));
    }
}
