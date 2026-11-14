package cn.xinhuo.compat;

import java.util.HashMap;
import java.util.HashSet;
import java.util.Map;
import java.util.Set;
import java.util.WeakHashMap;
import net.minecraft.core.Holder;
import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.server.level.ServerPlayer;
import net.minecraft.world.entity.ai.attributes.Attribute;
import net.minecraft.world.entity.ai.attributes.AttributeInstance;
import net.minecraft.world.entity.ai.attributes.AttributeModifier;

/** An effective read view of identified affix/gem contributions; no attribute or item writes. */
public final class ApothicCombatAccess {
    public interface OwnedMap { void xinhuo$bind(ServerPlayer player); }
    public interface OwnedInstance {
        void xinhuo$bind(ServerPlayer player);
        ServerPlayer xinhuo$owner();
    }
    private record Source(ResourceLocation attribute, ResourceLocation modifier) {}
    public record View(double nativeValue, double baseline, double gain, double cap, double effective) {}
    private static final Set<Source> SOURCES = new HashSet<>();
    private static long sourceRevision;
    // Snapshot values never retain their weak player key (nor that player's AttributeInstances).
    private static final Map<ServerPlayer, State> STATES = new WeakHashMap<>();
    private static final class State {
        long revision, builtRevision = -1, builtSources = -1;
        int stage = -1;
        Map<ResourceLocation, View> views = Map.of();
    }
    private ApothicCombatAccess() {}

    /** Called at the three verified native modifier factories, including data from addon namespaces. */
    public static synchronized void source(Holder<Attribute> attribute, AttributeModifier modifier) {
        if (SOURCES.add(new Source(BuiltInRegistries.ATTRIBUTE.getKey(attribute.value()), modifier.id()))) sourceRevision++;
    }
    private static synchronized boolean positiveSource(Holder<Attribute> attribute, AttributeModifier modifier) {
        return modifier.amount() > 0 && SOURCES.contains(new Source(BuiltInRegistries.ATTRIBUTE.getKey(attribute.value()), modifier.id()));
    }
    public static void bind(AttributeInstance instance, ServerPlayer player) {
        if (instance != null) ((OwnedInstance) instance).xinhuo$bind(player);
    }
    public static void dirty(ServerPlayer player) {
        if (player != null) STATES.computeIfAbsent(player, p -> new State()).revision++;
    }
    public static void forget(ServerPlayer player) { STATES.remove(player); }

    /** Same operation order as native calculateValue, retaining ALL non-target and negative modifiers. */
    private static double calculate(AttributeInstance instance, boolean withoutPositiveSources) {
        double added = instance.getBaseValue();
        Set<AttributeModifier> modifiers = instance.getModifiers();
        for (var m : modifiers) {
            if (m.operation() == AttributeModifier.Operation.ADD_VALUE
                && !(withoutPositiveSources && positiveSource(instance.getAttribute(), m))) added += m.amount();
        }
        double total = added;
        for (var m : modifiers) {
            if (m.operation() == AttributeModifier.Operation.ADD_MULTIPLIED_BASE
                && !(withoutPositiveSources && positiveSource(instance.getAttribute(), m))) total += added * m.amount();
        }
        for (var m : modifiers) {
            if (m.operation() == AttributeModifier.Operation.ADD_MULTIPLIED_TOTAL
                && !(withoutPositiveSources && positiveSource(instance.getAttribute(), m))) total *= 1 + m.amount();
        }
        return instance.getAttribute().value().sanitizeValue(total);
    }

    /** Only invalidated by actual attribute changes, newly identified sources, or stage changes. */
    public static Map<ResourceLocation, View> views(ServerPlayer player) {
        int stage = CombatRules.stage(player);
        if (!CombatRules.isLimitedStage(stage)) return Map.of();
        State state = STATES.computeIfAbsent(player, p -> new State());
        long sources;
        synchronized (ApothicCombatAccess.class) { sources = sourceRevision; }
        if (state.stage == stage && state.builtRevision == state.revision && state.builtSources == sources) return state.views;
        Map<ResourceLocation, View> views = new HashMap<>();
        double used = 0;
        for (var entry : CombatRules.APOTHIC_ATTRIBUTES.entrySet()) {
            var holder = BuiltInRegistries.ATTRIBUTE.getHolder(entry.getKey());
            if (holder.isEmpty()) throw new IllegalStateException("[薪火] 未注册战力属性：" + entry.getKey());
            AttributeInstance instance = player.getAttribute(holder.get());
            if (instance == null) continue; // Attribute not present on this entity: no contribution to consume.
            double nativeValue = calculate(instance, false), baseline = calculate(instance, true);
            double gain = Math.max(0, nativeValue - baseline);
            var rule = entry.getValue();
            double cap = rule.cap(stage) * (rule.unit().equals("relative") ? Math.max(0, baseline) : 1);
            double allowed = Math.min(gain, cap);
            if (cap > 0) used += allowed / cap;
            views.put(entry.getKey(), new View(nativeValue, baseline, allowed, cap, nativeValue));
        }
        double share = Math.max(1, used / CombatRules.APOTHIC_CAPACITY);
        views.replaceAll((id, v) -> {
            // Unusual sign interactions must not increase a native/debuffed value.
            double effective = v.nativeValue() <= v.baseline() ? v.nativeValue() : v.baseline() + v.gain() / share;
            return new View(v.nativeValue(), v.baseline(), v.gain(), v.cap(), Math.min(v.nativeValue(), effective));
        });
        state.stage = stage;
        state.builtRevision = state.revision;
        state.builtSources = sources;
        state.views = Map.copyOf(views);
        return state.views;
    }

    /** Effective ordinary survival occupancy; base gear and negative contributions do not spend it. */
    public static double survivalUnits(ServerPlayer player) {
        double used = 0;
        for (var entry : views(player).entrySet()) {
            View v = entry.getValue();
            if (CombatRules.APOTHIC_SURVIVAL_ATTRIBUTES.contains(entry.getKey()) && v.cap() > 0)
                used += Math.max(0, v.effective() - v.baseline()) / v.cap();
        }
        return used;
    }

    public static double effective(ServerPlayer player, AttributeInstance instance, double nativeValue) {
        ResourceLocation id = BuiltInRegistries.ATTRIBUTE.getKey(instance.getAttribute().value());
        if (!CombatRules.APOTHIC_ATTRIBUTES.containsKey(id)) return nativeValue;
        View v = views(player).get(id);
        if (v == null) return nativeValue;
        // Capped gain can be zero even while a positive native contribution must be removed.
        double excess = Math.max(0, v.nativeValue() - v.effective());
        if (excess == 0) return nativeValue;
        // Preserve additional read-time reductions, including values below the normal attribute range.
        return Math.min(nativeValue, instance.getAttribute().value().sanitizeValue(nativeValue - excess));
    }
}
