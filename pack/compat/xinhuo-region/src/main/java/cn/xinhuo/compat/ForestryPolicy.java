package cn.xinhuo.compat;

/** Pure eligibility and effective-level arithmetic; caller must persist the accepted coordinate
 * and quota before invoking any reward callback. This class performs no game actions. */
public final class ForestryPolicy {
    private ForestryPolicy() {}

    public enum Result { ACCEPT, INELIGIBLE, ALREADY_USED, CAPACITY_FULL, QUOTA_FULL }

    public static Result evaluate(boolean successfulPlayerHarvest, boolean supportedLog,
            boolean naturalLeavesNearby, boolean knownPlaced, boolean hasNativeLogDrop,
            boolean coordinateUsed, int usedCoordinates, int coordinateCapacity,
            int usedQuota, int quotaLimit) {
        if (!successfulPlayerHarvest || !supportedLog || !naturalLeavesNearby
                || knownPlaced || !hasNativeLogDrop) return Result.INELIGIBLE;
        if (coordinateUsed) return Result.ALREADY_USED;
        // Invalid or full accounting must fail closed, never evict old coordinates.
        if (usedCoordinates < 0 || coordinateCapacity <= 0 || usedCoordinates >= coordinateCapacity)
            return Result.CAPACITY_FULL;
        if (usedQuota < 0 || quotaLimit <= 0 || usedQuota >= quotaLimit) return Result.QUOTA_FULL;
        return Result.ACCEPT;
    }

    /** Effective level is limited by both stored level and civilization cap. */
    public static int effectiveLevel(int storedLevel, int stageCap) {
        return Math.max(0, Math.min(storedLevel, stageCap));
    }
}
