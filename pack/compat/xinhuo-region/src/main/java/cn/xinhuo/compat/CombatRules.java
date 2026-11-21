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
    public record AttributeLimit(String unit, java.util.List<Double> caps) {
        public AttributeLimit { caps = java.util.List.copyOf(caps); }
        public double cap(int stage) { return caps.get(stage); }
    }
    public static final Map<ResourceLocation, AttributeLimit> APOTHIC_ATTRIBUTES;
    private static final double[] APOTHIC_CAPACITIES = new double[10];
    private static final int STAGE_COUNT = 10;
    private static final double[] APOTHIC_REDUCTION_CAPS = new double[STAGE_COUNT];
    private static final double[] RELICS_RAGE_CAPS = new double[STAGE_COUNT];
    private static final double[] ARS_MULTIPLIERS = new double[STAGE_COUNT];
    public static final Map<ResourceLocation, java.util.List<Integer>> IRON_SPELL_LEVELS;
    public static final Map<ResourceLocation, Integer> EQUIPMENT_ABILITIES;
    public static final int ARS_HEAL_STAGE;
    public static final java.util.Set<ResourceLocation> APOTHIC_SURVIVAL_ATTRIBUTES;
    public record Protection(String spell, int requiredStage, int levelMax, int secondsMax, int gapSeconds) {}
    private static final Stage[] STAGES = new Stage[STAGE_COUNT];
    public static final Protection PROTECTION;
    public record Locket(int requiredStage, int secondsMax, int gapSeconds) {}
    public static final Locket HOLY_LOCKET;
    public static final boolean GROWTH_STAGE_BAND;
    public record MekaDefense(double absorptionMax, boolean ordinaryEnergyCostFloor) {}
    public static final MekaDefense MEKA_DEFENSE;
    private static volatile ToIntFunction<ServerPlayer> stagePolicy;

    static {
        try (var reader = Files.newBufferedReader(FMLPaths.GAMEDIR.get().resolve("kubejs/config/liandong_combat_rules.json"), StandardCharsets.UTF_8)) {
            JsonObject root = JsonParser.parseReader(reader).getAsJsonObject();
            if (root.get("version").getAsInt() != 9) throw new IllegalArgumentException("unknown version");
            JsonArray rows = root.getAsJsonArray("stages");
            if (rows.size() != STAGES.length) throw new IllegalArgumentException("expected stages 0..9");
            for (int i = 0; i < STAGES.length; i++) {
                JsonObject r = rows.get(i).getAsJsonObject();
                if (integer(r, "stage", 0, STAGE_COUNT - 1) != i) throw new IllegalArgumentException("stage order");
                STAGES[i] = new Stage(number(r, "power_multiplier_max", 1.01, 10), number(r, "cooldown_reduction_max", 0.01, 0.9),
                    integer(r, "quench_level_max", 0, 10), integer(r, "hearth_level_max", 0, 10000), integer(r, "cooldown_upgrade_max", 0, 3));
                if (i > 0) {
                    var before = STAGES[i - 1]; var current = STAGES[i];
                    if (current.powerMax() < before.powerMax() || current.cooldownMax() < before.cooldownMax()
                        || current.quenchMax() < before.quenchMax() || current.hearthMax() < before.hearthMax()
                        || current.upgradeMax() < before.upgradeMax()) throw new IllegalArgumentException("decreasing stage budget");
                }
            }
            JsonObject apoth = root.getAsJsonObject("apothic_attributes");
            var shared = apoth.get("shared_capacity");
            if (shared.isJsonArray()) {
                JsonArray values = shared.getAsJsonArray();
                if (values.size() != STAGE_COUNT) throw new IllegalArgumentException("shared capacity stages");
                for (int i = 0; i < STAGE_COUNT; i++) {
                    double value = values.get(i).getAsDouble();
                    if (!Double.isFinite(value) || value < 1 || value > 3.5
                        || (i > 0 && value < APOTHIC_CAPACITIES[i - 1]))
                        throw new IllegalArgumentException("shared capacity");
                    APOTHIC_CAPACITIES[i] = value;
                }
            } else {
                // 旧标量配置仍可读；新配置必须逐阶声明，避免再次把后期容量压回首阶。
                double value = number(apoth, "shared_capacity", 1, 3);
                java.util.Arrays.fill(APOTHIC_CAPACITIES, value);
            }
            Map<ResourceLocation, AttributeLimit> attributes = new LinkedHashMap<>();
            for (var element : apoth.getAsJsonArray("attributes")) {
                JsonObject a = element.getAsJsonObject();
                ResourceLocation id = ResourceLocation.parse(a.get("attribute").getAsString());
                String unit = a.get("unit").getAsString();
                if (!unit.equals("flat") && !unit.equals("relative")) throw new IllegalArgumentException("attribute unit");
                JsonArray caps = a.getAsJsonArray("caps");
                if (caps.size() != STAGE_COUNT) throw new IllegalArgumentException("attribute stages");
                var n = new java.util.ArrayList<Double>();
                for (int i = 0; i < STAGE_COUNT; i++) {
                    double value = caps.get(i).getAsDouble();
                    if (!Double.isFinite(value) || value <= 0 || value > 100 || (i > 0 && value < n.get(i - 1)))
                        throw new IllegalArgumentException("attribute cap: " + id);
                    n.add(value);
                }
                if (attributes.put(id, new AttributeLimit(unit, n)) != null)
                    throw new IllegalArgumentException("duplicate attribute: " + id);
            }
            if (attributes.isEmpty()) throw new IllegalArgumentException("empty attribute rules");
            APOTHIC_ATTRIBUTES = java.util.Collections.unmodifiableMap(attributes);
            JsonObject reduction = root.getAsJsonObject("apothic_damage_reduction");
            JsonArray reductionCaps = reduction.getAsJsonArray("caps");
            if (reductionCaps.size() != STAGE_COUNT) throw new IllegalArgumentException("reduction stages");
            for (int i = 0; i < STAGE_COUNT; i++) {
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
            if (rageCaps.size() != STAGE_COUNT) throw new IllegalArgumentException("rage stages");
            for (int i = 0; i < STAGE_COUNT; i++) {
                double n = rageCaps.get(i).getAsDouble();
                if (!Double.isFinite(n) || n < 0 || n > 1 || (i > 0 && n < RELICS_RAGE_CAPS[i - 1]))
                    throw new IllegalArgumentException("rage cap");
                RELICS_RAGE_CAPS[i] = n;
            }
            JsonObject ars = root.getAsJsonObject("ars_player_effects");
            ARS_HEAL_STAGE = integer(ars, "heal_required_stage", 1, 1);
            JsonArray arsCaps = ars.getAsJsonArray("positive_multiplier_caps");
            if (arsCaps.size() != STAGE_COUNT) throw new IllegalArgumentException("ars stages");
            for (int i = 0; i < STAGE_COUNT; i++) {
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
            JsonObject meka = root.getAsJsonObject("meka_defense");
            if (integer(meka, "version", 1, 1) != 1) throw new IllegalArgumentException("meka defense version");
            // This extends the existing 60% absorption ceiling, never a total-damage ceiling.
            // A typo must not silently disable the audited native energy cost floor.
            if (!meka.get("ordinary_energy_cost_floor").getAsBoolean())
                throw new IllegalArgumentException("unsupported meka defense policy");
            MEKA_DEFENSE = new MekaDefense(number(meka, "absorption_max", 0.01, 0.60), true);
            // Exact audited consumers only. A typo must fail loading, not silently add a new gate.
            var spells = new LinkedHashMap<ResourceLocation, java.util.List<Integer>>();
            for (var element : root.getAsJsonArray("iron_spell_levels")) {
                var r = element.getAsJsonObject();
                var id = ResourceLocation.parse(r.get("spell").getAsString());
                if (!id.toString().equals("irons_spellbooks:fireball")) throw new IllegalArgumentException("unaudited spell: " + id);
                var caps = r.getAsJsonArray("effective_level_caps");
                if (caps.size() != STAGE_COUNT) throw new IllegalArgumentException("spell stages");
                var levels = new java.util.ArrayList<Integer>();
                for (int i = 0; i < STAGE_COUNT; i++) {
                    double value = caps.get(i).getAsDouble();
                    if (!Double.isFinite(value) || value != Math.floor(value) || value < 0 || value > 5
                        || (i > 0 && value < levels.get(i - 1))) throw new IllegalArgumentException("spell level");
                    levels.add((int) value);
                }
                if (spells.put(id, java.util.List.copyOf(levels)) != null) throw new IllegalArgumentException("duplicate spell");
            }
            if (spells.size() != 1) throw new IllegalArgumentException("missing fireball rule");
            IRON_SPELL_LEVELS = java.util.Collections.unmodifiableMap(spells);
            var equipment = new LinkedHashMap<ResourceLocation, Integer>();
            var audited = java.util.Set.of("pyromancer_helmet", "pyromancer_chestplate", "pyromancer_leggings", "pyromancer_boots",
                "netherite_mage_helmet", "netherite_mage_chestplate", "netherite_mage_leggings", "netherite_mage_boots");
            for (var element : root.getAsJsonArray("equipment_abilities")) {
                var r = element.getAsJsonObject();
                int equipmentRequired = integer(r, "required_stage", 0, STAGE_COUNT - 1);
                for (var entry : r.getAsJsonArray("ids")) {
                    var id = ResourceLocation.parse(entry.getAsString());
                    if (!id.getNamespace().equals("irons_spellbooks") || !audited.contains(id.getPath())
                        || equipment.put(id, equipmentRequired) != null) throw new IllegalArgumentException("unaudited/duplicate equipment: " + id);
                }
            }
            if (equipment.size() != audited.size()) throw new IllegalArgumentException("missing equipment rule");
            EQUIPMENT_ABILITIES = java.util.Collections.unmodifiableMap(equipment);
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
    public static double apothicCapacity(int stage) {
        return APOTHIC_CAPACITIES[normalizedStage(stage)];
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
    /** Maximum source purity ordinal for a new cutting upgrade; native recipes still apply. */
    public static boolean mayUpgradeGem(ServerPlayer player, int sourcePurity) {
        int stage = stage(player);
        return !isLimitedStage(stage) || (sourcePurity >= 0 && sourcePurity <= stage);
    }
    /** All valid stages have a budget; malformed stage authority falls back to stage zero. */
    public static Stage limits(ServerPlayer player) {
        return atStage(stage(player));
    }
    public static Stage atStage(int stage) { return STAGES[normalizedStage(stage)]; }
    public static int normalizedStage(int stage) { return stage >= 0 && stage < STAGE_COUNT ? stage : 0; }
    /** -1 is an unaudited spell, 0 is unavailable; never used to rewrite stored spell levels. */
    public static int spellLevelCap(String spell, int stage) {
        var caps = IRON_SPELL_LEVELS.get(ResourceLocation.parse(spell));
        return caps == null ? -1 : caps.get(normalizedStage(stage));
    }
    public static int equipmentStage(ResourceLocation item) { return EQUIPMENT_ABILITIES.getOrDefault(item, -1); }
    public static int quenchLimit(ServerPlayer player) {
        Stage r = limits(player); return r == null ? 10 : r.quenchMax();
    }
    public static int hearthLevel(ServerPlayer player, int stored) {
        Stage r = limits(player); return r == null ? stored : Math.min(stored, r.hearthMax());
    }
}
