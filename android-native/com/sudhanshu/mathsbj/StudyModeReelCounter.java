package com.sudhanshu.mathsbj;

/**
 * Bounded dwell-based reel counter. A reel counts once the same reel view stays
 * visible for {@link #DWELL_THRESHOLD_MS}; a meaningful scroll starts a new reel
 * epoch so the next dwell counts again. State is a fixed set of primitives, so
 * tracking can never grow with usage. No screen text is stored or inspected.
 */
public final class StudyModeReelCounter {
    public static final long DWELL_THRESHOLD_MS = 750L;
    public static final int MIN_SCROLL_PAGE_PX = 240;
    public static final int SCROLL_PAGE_PERCENT = 45;

    private String currentPackage;
    private String pendingKey;
    private long pendingSinceMs;
    private String countedKey;
    private long countedEpoch = Long.MIN_VALUE;
    private long epoch;
    private int accumulatedScrollPx;

    /**
     * Observe the currently visible reel view. Returns true exactly once per
     * reel epoch, after the dwell threshold has been met.
     */
    public boolean observe(String packageName, String reelKey, long nowElapsedMs) {
        if (!StudyModeReelPolicy.isReelCapablePackage(packageName)
            || reelKey == null || reelKey.isEmpty()) {
            pendingKey = null;
            return false;
        }
        if (!packageName.equals(currentPackage)) {
            currentPackage = packageName;
            epoch++;
            pendingKey = null;
            countedKey = null;
            countedEpoch = Long.MIN_VALUE;
            accumulatedScrollPx = 0;
        }
        String key = packageName + "|" + reelKey;
        if (!key.equals(pendingKey)) {
            pendingKey = key;
            pendingSinceMs = nowElapsedMs;
        }
        if (nowElapsedMs - pendingSinceMs < DWELL_THRESHOLD_MS) return false;
        if (countedEpoch == epoch && key.equals(countedKey)) return false;
        countedEpoch = epoch;
        countedKey = key;
        return true;
    }

    /**
     * Feed scroll deltas from the reel-capable app. Once the accumulated delta
     * covers a meaningful page, the epoch advances and the next dwell counts.
     */
    public void onScroll(String packageName, int deltaY, int pageHeightPx) {        if (!StudyModeReelPolicy.isReelCapablePackage(packageName)) return;
        if (!packageName.equals(currentPackage)) {
            currentPackage = packageName;
            epoch++;
            pendingKey = null;
            countedKey = null;
            countedEpoch = Long.MIN_VALUE;
            accumulatedScrollPx = 0;
        }
        accumulatedScrollPx += Math.abs(deltaY);
        int threshold = Math.max(MIN_SCROLL_PAGE_PX,
            (Math.max(0, pageHeightPx) * SCROLL_PAGE_PERCENT) / 100);
        while (accumulatedScrollPx >= threshold) {
            accumulatedScrollPx -= threshold;
            epoch++;
            pendingKey = null;
            countedKey = null;
            countedEpoch = Long.MIN_VALUE;
        }
    }

    /** Leaving the reel surface advances the epoch so a re-entry counts again. */
    public void onReelExit(String packageName) {
        if (packageName == null || !packageName.equals(currentPackage)) return;
        epoch++;
        pendingKey = null;
        countedKey = null;
        countedEpoch = Long.MIN_VALUE;
        accumulatedScrollPx = 0;
    }

    public void reset() {
        currentPackage = null;
        pendingKey = null;
        pendingSinceMs = 0L;
        countedKey = null;
        countedEpoch = Long.MIN_VALUE;
        epoch = 0L;
        accumulatedScrollPx = 0;
    }

    public boolean hasPendingReel() {
        return pendingKey != null;
    }
}
