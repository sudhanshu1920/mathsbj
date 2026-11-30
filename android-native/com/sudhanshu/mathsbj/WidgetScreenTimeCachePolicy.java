package com.sudhanshu.mathsbj;

/** Pure freshness policy for in-memory widget snapshots (elapsed realtime, not wall clock). */
final class WidgetScreenTimeCachePolicy {
    private WidgetScreenTimeCachePolicy() {}

    static boolean isFresh(long cachedAtElapsedMillis, long nowElapsedMillis, long ttlMillis) {
        if (cachedAtElapsedMillis <= 0L || ttlMillis <= 0L || nowElapsedMillis < cachedAtElapsedMillis) {
            return false;
        }
        return nowElapsedMillis - cachedAtElapsedMillis < ttlMillis;
    }
}
