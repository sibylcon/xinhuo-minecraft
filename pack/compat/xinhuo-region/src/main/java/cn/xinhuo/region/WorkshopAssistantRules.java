package cn.xinhuo.region;

import net.minecraft.core.registries.BuiltInRegistries;
import net.minecraft.resources.ResourceLocation;
import net.minecraft.world.item.Item;

/** Pure arithmetic for a bounded basic-resource assistant. No storage or item mutations. */
public final class WorkshopAssistantRules {
    public static final int MAX_LEVEL = 12;
    public static final long MAX_ELAPSED_TICKS = 24L * 60 * 60 * 20;
    public static final int FUEL_UNITS_PER_ITEM = 16;
    public static final int MAX_FUEL = 4096;
    /** One fuel item provides 16 units; one unit is consumed per output. */
    public static final String FUEL_ITEM = "minecraft:blaze_powder";

    /** These outputs are materials, not evidence of personal harvesting. */
    public enum Kind {
        STONE("minecraft:cobblestone"),
        FARMING("minecraft:wheat"),
        FORESTRY("minecraft:oak_log"),
        BASIC_ORE("minecraft:raw_iron"),
        ANIMAL("minecraft:leather");

        public final String itemId;
        Kind(String itemId) { this.itemId = itemId; }
    }

    /** Caller must persist the complete returned value as one validated record. */
    public record State(Kind kind, int level, int stock, int fuel, long lastTick,
                        long progressTicks, boolean clockStopped) {}
    public record Settlement(State state, int produced, int fuelUsed, long elapsedUsedTicks,
                             boolean elapsedCapped) {}
    public record UpgradeCost(String itemId, int count) {}
    public static Item upgradeItem(UpgradeCost cost) {
        return BuiltInRegistries.ITEM.get(ResourceLocation.parse(cost.itemId()));
    }
    private WorkshopAssistantRules() {}

    public static int capacity(int level) {
        checkLevel(level);
        return 56 + 8 * level; // 64 at level 1; 152 at level 12.
    }

    public static long intervalTicks(int level) {
        checkLevel(level);
        return 72_000L / level; // One item per 72,000 world ticks at level 1, 6,000 at level 12.
    }

    /** Cost of the next level; the caller is responsible for atomic actual payment. */
    public static UpgradeCost upgradeCost(int currentLevel) {
        checkLevel(currentLevel);
        if (currentLevel == MAX_LEVEL) throw new IllegalArgumentException("already at maximum level");
        int next = currentLevel + 1;
        return new UpgradeCost(next <= 4 ? "minecraft:copper_ingot" :
                               next <= 8 ? "minecraft:iron_ingot" : "minecraft:gold_ingot", next);
    }

    public static void validate(State state) {
        if (state == null || state.kind() == null) throw new IllegalArgumentException("missing state or kind");
        checkLevel(state.level());
        if (state.stock() < 0 || state.stock() > capacity(state.level()) ||
            state.fuel() < 0 || state.fuel() > MAX_FUEL || state.lastTick() < 0 ||
            state.progressTicks() < 0 || state.progressTicks() >= intervalTicks(state.level()))
            throw new IllegalArgumentException("invalid assistant state");
    }

    /**
     * Settle no more than 24 hours since the previous observation. Full storage and
     * empty fuel discard pending progress; elapsed time cannot be banked while stopped.
     * On clock rollback, preserve stock/fuel and latch a stop until explicitly rearmed.
     * Use the persisted world game time: time while the server is stopped is not counted.
     * A forward jump is not distinguishable from legitimate elapsed world ticks.
     */
    public static Settlement settle(State state, long nowTick) {
        validate(state);
        if (nowTick < 0) throw new IllegalArgumentException("invalid time");
        if (state.clockStopped()) return new Settlement(state, 0, 0, 0, false);
        if (nowTick < state.lastTick()) {
            State stopped = new State(state.kind(), state.level(), state.stock(), state.fuel(),
                                      state.lastTick(), 0, true);
            return new Settlement(stopped, 0, 0, 0, false);
        }
        long elapsed = nowTick - state.lastTick();
        long used = Math.min(elapsed, MAX_ELAPSED_TICKS);
        long interval = intervalTicks(state.level());
        int room = capacity(state.level()) - state.stock();
        if (room == 0 || state.fuel() == 0) {
            return new Settlement(new State(state.kind(), state.level(), state.stock(), state.fuel(),
                                            nowTick, 0, false), 0, 0, used, elapsed > used);
        }
        long accumulated = state.progressTicks() + used;
        int produced = (int) Math.min(accumulated / interval, Math.min(room, state.fuel()));
        int stock = state.stock() + produced, fuel = state.fuel() - produced;
        long progress = (stock == capacity(state.level()) || fuel == 0) ? 0 : accumulated % interval;
        State next = new State(state.kind(), state.level(), stock, fuel, nowTick, progress, false);
        return new Settlement(next, produced, produced, used, elapsed > used);
    }

    /** Explicit administrative clock recovery; never grants elapsed production. */
    public static State rearmClock(State state, long nowTick) {
        validate(state);
        if (!state.clockStopped() || nowTick < 0) throw new IllegalArgumentException("clock is not stopped or time invalid");
        return new State(state.kind(), state.level(), state.stock(), state.fuel(), nowTick, 0, false);
    }

    private static void checkLevel(int level) {
        if (level < 1 || level > MAX_LEVEL) throw new IllegalArgumentException("level outside 1..12");
    }
}
