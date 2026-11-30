package com.sudhanshu.mathsbj;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Comparator;
import java.util.Date;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/**
 * Assigns UsageStats rows to local calendar days and aggregates them by package.
 *
 * A UsageStats row describes a time interval. Keep its package and interval identity
 * until duplicates and overlapping rows have been reconciled; a single max-per-day
 * value can discard distinct non-overlapping records for the same app.
 */
final class UsageStatsDayBucket {
    static final class Bucket {
        final String packageName;
        final long firstTimestamp;
        final long lastTimestamp;
        final long usageMillis;
        final long lastUsedTimestamp;

        Bucket(String packageName, long firstTimestamp, long lastTimestamp,
               long usageMillis, long lastUsedTimestamp) {
            this.packageName = packageName;
            this.firstTimestamp = firstTimestamp;
            this.lastTimestamp = lastTimestamp;
            this.usageMillis = usageMillis;
            this.lastUsedTimestamp = lastUsedTimestamp;
        }
    }

    static final class AppUsage {
        final long usageMillis;
        final long lastUsedTimestamp;

        AppUsage(long usageMillis, long lastUsedTimestamp) {
            this.usageMillis = usageMillis;
            this.lastUsedTimestamp = lastUsedTimestamp;
        }
    }

    static final class Result {
        final Map<String, Map<String, AppUsage>> dailyAppUsageByPackage = new HashMap<>();
        final Map<String, Long> appMillisByPackage = new HashMap<>();
    }

    private UsageStatsDayBucket() {}

    static long localDayStart(long timestampMillis, TimeZone timeZone) {
        if (timestampMillis <= 0L) return -1L;
        TimeZone zone = timeZone == null ? TimeZone.getDefault() : timeZone;
        Calendar day = Calendar.getInstance(zone);
        day.setTimeInMillis(timestampMillis);
        day.set(Calendar.HOUR_OF_DAY, 0);
        day.set(Calendar.MINUTE, 0);
        day.set(Calendar.SECOND, 0);
        day.set(Calendar.MILLISECOND, 0);
        return day.getTimeInMillis();
    }

    static boolean belongsToRequestedRange(
        long bucketFirstTimestamp,
        long requestedStartMillis,
        long requestedEndMillis,
        TimeZone timeZone
    ) {
        if (bucketFirstTimestamp <= 0L || requestedStartMillis >= requestedEndMillis) return false;
        long bucketDayStart = localDayStart(bucketFirstTimestamp, timeZone);
        long firstRequestedDay = localDayStart(requestedStartMillis, timeZone);
        return bucketDayStart >= firstRequestedDay && bucketDayStart < requestedEndMillis;
    }

    static Result aggregate(
        List<Bucket> buckets,
        long requestedStartMillis,
        long requestedEndMillis,
        TimeZone timeZone,
        String excludedPackage
    ) {
        Result result = new Result();
        if (buckets == null || requestedStartMillis >= requestedEndMillis) return result;

        TimeZone zone = timeZone == null ? TimeZone.getDefault() : (TimeZone) timeZone.clone();
        SimpleDateFormat formatter = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        formatter.setTimeZone(zone);
        Map<String, Map<String, List<Bucket>>> rowsByDayAndPackage = new HashMap<>();

        for (Bucket bucket : buckets) {
            if (bucket == null || bucket.packageName == null || bucket.packageName.trim().isEmpty()
                || bucket.packageName.equals(excludedPackage) || bucket.usageMillis <= 0L
                || bucket.firstTimestamp <= 0L || bucket.lastTimestamp <= bucket.firstTimestamp) {
                continue;
            }
            if (!belongsToRequestedRange(
                bucket.firstTimestamp, requestedStartMillis, requestedEndMillis, zone)) {
                continue;
            }

            long dayStart = localDayStart(bucket.firstTimestamp, zone);
            Calendar nextDay = Calendar.getInstance(zone);
            nextDay.setTimeInMillis(dayStart);
            nextDay.add(Calendar.DAY_OF_YEAR, 1);
            long dayEnd = nextDay.getTimeInMillis();
            // A daily bucket must not spill into a second local date. Midnight is exclusive.
            if (bucket.firstTimestamp < dayStart || bucket.lastTimestamp > dayEnd) continue;

            String date = formatter.format(new Date(dayStart));
            Map<String, List<Bucket>> byPackage = rowsByDayAndPackage.get(date);
            if (byPackage == null) {
                byPackage = new HashMap<>();
                rowsByDayAndPackage.put(date, byPackage);
            }
            List<Bucket> packageRows = byPackage.get(bucket.packageName);
            if (packageRows == null) {
                packageRows = new ArrayList<>();
                byPackage.put(bucket.packageName, packageRows);
            }
            packageRows.add(bucket);
        }

        for (Map.Entry<String, Map<String, List<Bucket>>> dayEntry : rowsByDayAndPackage.entrySet()) {
            Map<String, AppUsage> dayUsage = new HashMap<>();
            for (Map.Entry<String, List<Bucket>> packageEntry : dayEntry.getValue().entrySet()) {
                AppUsage usage = aggregatePackageIntervals(packageEntry.getValue());
                if (usage != null && usage.usageMillis > 0L) {
                    dayUsage.put(packageEntry.getKey(), usage);
                    Long previous = result.appMillisByPackage.get(packageEntry.getKey());
                    result.appMillisByPackage.put(packageEntry.getKey(),
                        safeAdd(previous == null ? 0L : previous, usage.usageMillis));
                }
            }
            result.dailyAppUsageByPackage.put(dayEntry.getKey(), dayUsage);
        }
        return result;
    }

    private static AppUsage aggregatePackageIntervals(List<Bucket> rows) {
        if (rows == null || rows.isEmpty()) return null;
        List<Bucket> ordered = new ArrayList<>(rows);
        ordered.sort(Comparator.comparingLong((Bucket row) -> row.firstTimestamp)
            .thenComparingLong(row -> row.lastTimestamp));

        long total = 0L;
        long clusterEnd = -1L;
        long clusterUsage = 0L;
        long lastUsed = 0L;
        for (Bucket row : ordered) {
            lastUsed = Math.max(lastUsed, row.lastUsedTimestamp);
            if (clusterEnd < 0L || row.firstTimestamp >= clusterEnd) {
                if (clusterEnd >= 0L) total = safeAdd(total, clusterUsage);
                clusterEnd = row.lastTimestamp;
                clusterUsage = row.usageMillis;
            } else {
                // Duplicate or overlapping intervals must not be added twice.
                // Keep the largest aggregate for that overlapping interval cluster.
                clusterEnd = Math.max(clusterEnd, row.lastTimestamp);
                clusterUsage = Math.max(clusterUsage, row.usageMillis);
            }
        }
        if (clusterEnd >= 0L) total = safeAdd(total, clusterUsage);
        return total > 0L ? new AppUsage(total, lastUsed) : null;
    }

    private static long safeAdd(long left, long right) {
        if (right <= 0L) return Math.max(0L, left);
        if (left >= Long.MAX_VALUE - right) return Long.MAX_VALUE;
        return left + right;
    }
}
