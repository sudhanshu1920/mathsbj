package com.sudhanshu.mathsbj;

import java.util.ArrayList;
import java.util.Collection;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/**
 * Pure-Java usage quota helper that aggregates today's combined usage across selected Blocked Apps.
 * Reuses StudyModeDayUsage.Result so midnight crossing and split-screen accounting stay consistent.
 */
public final class StudyModeUsageQuota {
    public static final long FOREGROUND_TARGET_EVAL_INTERVAL_MS = 5_000L;
    public static final long BACKGROUND_EVAL_INTERVAL_MS = 30_000L;

    private StudyModeUsageQuota() {}

    public static final class AppUsageEntry {
        public final String packageName;
        public final long usageMs;

        public AppUsageEntry(String packageName, long usageMs) {
            this.packageName = packageName == null ? "" : packageName;
            this.usageMs = Math.max(0L, usageMs);
        }
    }

    public static final class Baseline {
        public final long totalMs;
        public final List<AppUsageEntry> apps;

        public Baseline(long totalMs, List<AppUsageEntry> apps) {
            this.totalMs = Math.max(0L, totalMs);
            this.apps = Collections.unmodifiableList(new ArrayList<>(apps));
        }
    }

    public static boolean shouldEvaluateNow(
        boolean targetAppForeground,
        long lastEvalElapsedMs,
        long nowElapsedMs
    ) {
        if (lastEvalElapsedMs <= 0L || nowElapsedMs < lastEvalElapsedMs) return true;
        long cadence = targetAppForeground ? FOREGROUND_TARGET_EVAL_INTERVAL_MS : BACKGROUND_EVAL_INTERVAL_MS;
        return (nowElapsedMs - lastEvalElapsedMs) >= cadence;
    }

    public static long sumSelectedUsageMs(
        StudyModeDayUsage.Result result,
        Collection<String> selectedPackages,
        long dayStartMs,
        long nowMs
    ) {
        if (result == null || selectedPackages == null || selectedPackages.isEmpty()) return 0L;
        Set<String> unique = new HashSet<>();
        long total = 0L;
        for (String pkg : selectedPackages) {
            if (pkg == null || pkg.isEmpty() || !unique.add(pkg)) continue;
            total = saturatingAdd(total, Math.max(0L, result.totalMillis(pkg)));
        }
        return clampToElapsedDay(total, dayStartMs, nowMs);
    }

    public static long sumSelectedUsageFromTotals(
        Map<String, Long> totals,
        Collection<String> selectedPackages,
        long dayStartMs,
        long nowMs
    ) {
        if (totals == null || totals.isEmpty() || selectedPackages == null || selectedPackages.isEmpty()) {
            return 0L;
        }
        Set<String> unique = new HashSet<>();
        long total = 0L;
        for (String pkg : selectedPackages) {
            if (pkg == null || pkg.isEmpty() || !unique.add(pkg)) continue;
            Long value = totals.get(pkg);
            if (value != null && value > 0L) {
                total = saturatingAdd(total, value);
            }
        }
        return clampToElapsedDay(total, dayStartMs, nowMs);
    }

    public static Baseline buildBaseline(
        Map<String, Long> totals,
        Collection<String> candidatePackages,
        long dayStartMs,
        long nowMs,
        int maxItems
    ) {
        if (totals == null || totals.isEmpty()) {
            return new Baseline(0L, Collections.emptyList());
        }
        Set<String> filter = null;
        if (candidatePackages != null && !candidatePackages.isEmpty()) {
            filter = new HashSet<>(candidatePackages);
        }
        List<AppUsageEntry> entries = new ArrayList<>();
        long total = 0L;
        for (Map.Entry<String, Long> entry : totals.entrySet()) {
            String pkg = entry.getKey();
            long value = entry.getValue() == null ? 0L : Math.max(0L, entry.getValue());
            if (pkg == null || pkg.isEmpty() || value <= 0L) continue;
            if (filter != null && !filter.contains(pkg)) continue;
            entries.add(new AppUsageEntry(pkg, value));
            total = saturatingAdd(total, value);
        }
        Collections.sort(entries, new Comparator<AppUsageEntry>() {
            @Override
            public int compare(AppUsageEntry left, AppUsageEntry right) {
                int byUsage = Long.compare(right.usageMs, left.usageMs);
                if (byUsage != 0) return byUsage;
                return left.packageName.compareTo(right.packageName);
            }
        });
        int limit = maxItems > 0 ? Math.min(maxItems, entries.size()) : entries.size();
        return new Baseline(clampToElapsedDay(total, dayStartMs, nowMs), entries.subList(0, limit));
    }

    public static long clampToElapsedDay(long usageMs, long dayStartMs, long nowMs) {
        long safeUsage = Math.max(0L, usageMs);
        long maxElapsed = Math.max(0L, nowMs - dayStartMs);
        // Combined usage across split-screen apps can theoretically exceed wall clock slightly,
        // so only cap unreasonable overflow against 2 * elapsed day when elapsed > 0.
        if (maxElapsed == 0L) return 0L;
        long cap = maxElapsed > Long.MAX_VALUE / 2L ? Long.MAX_VALUE : maxElapsed * 2L;
        return Math.min(safeUsage, cap);
    }

    private static long saturatingAdd(long left, long right) {
        if (right > 0L && left > Long.MAX_VALUE - right) return Long.MAX_VALUE;
        return left + right;
    }
}
