package cn.xinhuo.compat;

import com.google.gson.JsonArray;
import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import com.mojang.logging.LogUtils;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.util.function.ToIntFunction;
import java.util.LinkedHashMap;
import java.util.Map;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.neoforged.fml.loading.FMLPaths;

/** Runtime limits only. The sole stage authority is installed by LDLevel. */
public final class CombatRules {
    public record Stage(double powerMax, double cooldownMax, int quenchMax, int hearthMax, int upgradeMax) {}
    public record AttributeLimit(String unit, double first, double second, double third) {
        public double cap(int stage) { return stage == 0 ? first : stage == 1 ? second : third; }
    }
    public static final Map<ResourceLocation, AttributeLimit> APOTHIC_ATTRIBUTES;
    public static final double APOTHIC_CAPACITY;
    private static final double[] APOTHIC_REDUCTION_CAPS = new double[3];
    private static final double[] RELICS_RAGE_CAPS = new double[3];
    private static final double[] ARS_MULTIPLIERS = new double[3];
    public static final int ARS_HEAL_STAGE;
    public static final java.util.Set<ResourceLocation> APOTHIC_SURVIVAL_ATTRIBUTES;
    public record Protection(String spell, int requiredStage, int levelMax, int secondsMax, int gapSeconds) {}
    private static final Stage[] STAGES = new Stage[3];
    public static final Protection PROTECTION;
    public record Locket(int requiredStage, int secondsMax, int gapSeconds) {}
    public static final Locket HOLY_LOCKET;
    public static final boolean GROWTH_STAGE_BAND;
    private static volatile ToIntFunction<ServerPlayer> stagePolicy;

    static {
        try (var reader = Files.newBufferedReader(FMLPaths.GAMEDIR.get().resolve("kubejs/config/liandong_combat_rules.json"), StandardCharsets.UTF_8)) {
            JsonObject root = JsonParser.parseReader(reader).getAsJsonObject();
            if (root.get("version").getAsInt() != 7) throw new IllegalArgumentException("unknown version");
            JsonArray rows = root.getAsJsonArray("stages");
            if (rows.size() != STAGES.length) throw new IllegalArgumentException("expected stages 0..2");
            for (int i = 0; i < STAGES.length; i++) {
                JsonObject r = rows.get(i).getAsJsonObject();
                if (integer(r, "stage", 0, 2) != i) throw new IllegalArgumentException("stage order");
                STAGES[i] = new Stage(number(r, "power_multiplier_max", 1.01, 10), number(r, "cooldown_reduction_max", 0.01, 0.9),
                    integer(r, "quench_level_max", 0, 10), integer(r, "hearth_level_max", 0, 10000), integer(r, "cooldown_upgrade_max", 0, 3));
            }
            JsonObject apoth = root.getAsJsonObject("apothic_attributes");
            APOTHIC_CAPACITY = number(apoth, "shared_capacity", 1, 3);
            Map<ResourceLocation, AttributeLimit> attributes = new LinkedHashMap<>();
            for (var element : apoth.getAsJsonArray("attributes")) {
                JsonObject a = element.getAsJsonObject();
                ResourceLocation id = ResourceLocation.parse(a.get("attribute").getAsString());
                String unit = a.get("unit").getAsString();
                if (!unit.equals("flat") && !unit.equals("relative")) throw new IllegalArgumentException("attribute unit");
                JsonArray caps = a.getAsJsonArray("caps");
                if (caps.size() != 3) throw new IllegalArgumentException("attribute stages");
                double[] n = new double[3];
                for (int i = 0; i < 3; i++) {
                    n[i] = caps.get(i).getAsDouble();
                    if (!Double.isFinite(n[i]) || n[i] <= 0 || n[i] > 100 || (i > 0 && n[i] < n[i - 1]))
                        throw new IllegalArgumentException("attribute cap: " + id);
                }
                if (attributes.put(id, new AttributeLimit(unit, n[0], n[1], n[2])) != null)
                    throw new IllegalArgumentException("duplicate attribute: " + id);
            }
            if (attributes.isEmpty()) throw new IllegalArgumentException("empty attribute rules");
            APOTHIC_ATTRIBUTES = java.util.Collections.unmodifiableMap(attributes);
            JsonObject reduction = root.getAsJsonObject("apothic_damage_reduction");
            JsonArray reductionCaps = reduction.getAsJsonArray("caps");
            if (reductionCaps.size() != 3) throw new IllegalArgumentException("reduction stages");
            for (int i = 0; i < 3; i++) {
                double n = reductionCaps.get(i).getAsDouble();
                if (!Double.isFinite(n) || n <= 0 || n > 0.5 || (i > 0 && n < APOTHIC_REDUCTION_CAPS[i - 1]))
                    throw new IllegalArgumentException("reduction cap");
                APOTHIC_REDUCTION_CAPS[i] = n;
            }
            var survival = new java.util.HashSet<ResourceLocation>();
            for (var element : reduction.getAsJsonArray("survival_attributes")) {
                ResourceLocation id = ResourceLocation.parse(element.getAsString());
                if (!attributes.containsKey(id) || !survival.add(id)) throw new IllegalArgumentException("survival attribute: " + id);
            }
            if (survival.isEmpty()) throw new IllegalArgumentException("empty survival budget");
            APOTHIC_SURVIVAL_ATTRIBUTES = java.util.Set.copyOf(survival);
            JsonArray rageCaps = root.getAsJsonObject("relics_rage_glove").getAsJsonArray("direct_bonus_caps");
            if (rageCaps.size() != 3) throw new IllegalArgumentException("rage stages");
            for (int i = 0; i < 3; i++) {
                double n = rageCaps.get(i).getAsDouble();
                if (!Double.isFinite(n) || n < 0 || n > 1 || (i > 0 && n < RELICS_RAGE_CAPS[i - 1]))
                    throw new IllegalArgumentException("rage cap");
                RELICS_RAGE_CAPS[i] = n;
            }
            JsonObject ars = root.getAsJsonObject("ars_player_effects");
            ARS_HEAL_STAGE = integer(ars, "heal_required_stage", 1, 1);
            JsonArray arsCaps = ars.getAsJsonArray("positive_multiplier_caps");
            if (arsCaps.size() != 3) throw new IllegalArgumentException("ars stages");
            for (int i = 0; i < 3; i++) {
                double n = arsCaps.get(i).getAsDouble();
                if (!Double.isFinite(n) || n < 1 || n > 3 || (i > 0 && n < ARS_MULTIPLIERS[i - 1]))
                    throw new IllegalArgumentException("ars multiplier");
                ARS_MULTIPLIERS[i] = n;
            }
            JsonObject p = root.getAsJsonObject("protection");
            String spell = p.get("spell").getAsString();
            // This bridge's duration semantics have only been checked for this spell.
            if (!spell.equals("irons_spellbooks:abyssal_shroud")) throw new IllegalArgumentException("unsupported protection spell");
            PROTECTION = new Protection(spell, integer(p, "required_stage", 0, 2), integer(p, "effective_level_max", 1, 3),
                integer(p, "duration_seconds_max", 1, 120), integer(p, "minimum_gap_seconds", 1, 600));
            JsonObject locket = root.getAsJsonObject("relics_holy_locket");
            // The two exact grant sources share one UUID reservation and rule vocabulary.
            int required = integer(locket, "required_stage", 0, 2);
            int seconds = integer(locket, "duration_seconds_max", 1, 120);
            int gap = integer(locket, "minimum_gap_seconds", 1, 600);
            if (required != PROTECTION.requiredStage() || seconds != PROTECTION.secondsMax() || gap != PROTECTION.gapSeconds())
                throw new IllegalArgumentException("protection rule mismatch");
            HOLY_LOCKET = new Locket(required, seconds, gap);
            GROWTH_STAGE_BAND = root.get("growth_attributes_stage_band").getAsBoolean();
        } catch (IOException | RuntimeException failure) {
            throw new IllegalStateException("[薪火] 战力规则读取失败，禁止静默放开", failure);
        }
    }

    private CombatRules() {}
    private static double number(JsonObject row, String key, double min, double max) {
        double n = row.get(key).getAsDouble();
        if (!Double.isFinite(n) || n < min || n > max) throw new IllegalArgumentException(key);
        return n;
    }
    private static int integer(JsonObject row, String key, int min, int max) {
        double n = number(row, key, min, max);
        if (n != Math.floor(n)) throw new IllegalArgumentException(key);
        return (int) n;
    }
    public static double reductionBaseCap(int stage) {
        return isLimitedStage(stage) ? APOTHIC_REDUCTION_CAPS[stage] : -1;
    }
    public static double rageGloveBonusCap(int stage) {
        return isLimitedStage(stage) ? RELICS_RAGE_CAPS[stage] : -1;
    }
    public static double arsMultiplier(int stage) {
        return isLimitedStage(stage) ? ARS_MULTIPLIERS[stage] : -1;
    }
    public static void install(ToIntFunction<ServerPlayer> policy) { stagePolicy = policy; }
    public static boolean isLimitedStage(int stage) { return stage >= 0 && stage < STAGES.length; }
    public static int stage(ServerPlayer player) {
        var policy = stagePolicy;
        if (policy == null) return 0;
        try {
            int n = policy.applyAsInt(player);
            return n >= 0 && n <= 9 ? n : 0;
        } catch (RuntimeException failure) {
            LogUtils.getLogger().error("[薪火] 读取有效阶失败，受控能力按安身计算", failure);
            return 0;
        }
    }
    /** Maximum source purity ordinal for a new cutting upgrade; later stages retain native rules. */
    public static boolean mayUpgradeGem(ServerPlayer player, int sourcePurity) {
        int stage = stage(player);
        return !isLimitedStage(stage) || (sourcePurity >= 0 && sourcePurity <= stage);
    }
    /** null means later stages retain native behavior, not that they are balanced. */
    public static Stage limits(ServerPlayer player) {
        int n = stage(player);
        return n < STAGES.length ? STAGES[n] : null;
    }
    public static int quenchLimit(ServerPlayer player) {
        Stage r = limits(player); return r == null ? 10 : r.quenchMax();
    }
    public static int hearthLevel(ServerPlayer player, int stored) {
        Stage r = limits(player); return r == null ? stored : Math.min(stored, r.hearthMax());
    }
}
