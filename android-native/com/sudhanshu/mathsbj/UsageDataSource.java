package com.sudhanshu.mathsbj;

import android.app.usage.UsageEvents;
import android.app.usage.UsageStats;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.os.Build;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.Set;
import java.util.TimeZone;

/**
 * Shared local-only source and aggregation rules for app and widget usage.
 *
 * <p>{@link UsageEvents} are the primary source for per-app, per-local-day screen time because
 * their timestamps are exact. {@link UsageStats#getFirstTimeStamp()} is the start of an event-driven
 * 24-hour aggregation window, not local midnight, so it must never be used to place a row on a
 * calendar day when the event timeline for that day is still available. Daily aggregates are kept
 * only as a conservative fallback for days whose event file Android has already pruned.
 */
final class UsageDataSource {
    private static final long EVENT_STATE_LOOKBACK_MILLIS = 24L * 60L * 60L * 1000L;

    static final class Result {
        final Map<String, Long> appMillisByPackage = new HashMap<>();
        final Map<String, Map<String, AppUsage>> dailyAppUsageByPackage = new HashMap<>();
        final Map<String, Long> deviceMillisByDay = new HashMap<>();
        /** Days whose per-app rows were reconstructed from exact UsageEvents. */
        final Set<String> eventDerivedDays = new HashSet<>();
        /** Days some usage source could still describe; other days must keep their saved history. */
        final Set<String> describedDays = new HashSet<>();
        /** Whether the event timeline produced a complete device total for that local day. */
        final Map<String, Boolean> deviceDayAvailable = new HashMap<>();
        /** True only when every requested local day has a complete event-derived device total. */
        boolean deviceMillisAvailable;
    }

    static final class AppUsage {
        final long usageMillis;
        final long lastUsedTimestamp;

        AppUsage(long usageMillis, long lastUsedTimestamp) {
            this.usageMillis = usageMillis;
            this.lastUsedTimestamp = lastUsedTimestamp;
        }
    }

    private UsageDataSource() {}

    static Result query(Context context, UsageStatsManager manager, long startMillis, long endMillis) {
        if (context == null || manager == null || startMillis >= endMillis) return null;
        TimeZone queryTimeZone = (TimeZone) TimeZone.getDefault().clone();
        String excludedPackage = context.getPackageName();

        // Android may expand queryUsageStats() to whole daily interval boundaries. These rows are
        // only a fallback for days whose UsageEvents have expired, so keep their package and
        // interval identity until the per-day decision is made.
        List<UsageStats> stats = null;
        try {
            stats = manager.queryUsageStats(
                UsageStatsManager.INTERVAL_DAILY, startMillis, endMillis);
        } catch (RuntimeException unavailableAggregate) {
            // Only the fallback is lost; the exact event timeline below can still answer the query.
            stats = null;
        }

        List<UsageStatsDayBucket.Bucket> usageBuckets = new ArrayList<>();
        if (stats != null) {
            for (UsageStats stat : stats) {
                if (stat == null) continue;
                usageBuckets.add(new UsageStatsDayBucket.Bucket(
                    stat.getPackageName(),
                    stat.getFirstTimeStamp(),
                    stat.getLastTimeStamp(),
                    stat.getTotalTimeInForeground(),
                    stat.getLastTimeUsed()));
            }
        }
        UsageStatsDayBucket.Result bucketFallback = UsageStatsDayBucket.aggregate(
            usageBuckets, startMillis, endMillis, queryTimeZone, excludedPackage);

        long now = System.currentTimeMillis();
        List<UsageEventTimeline.Event> events;
        try {
            long eventStart = Math.max(0L, startMillis - EVENT_STATE_LOOKBACK_MILLIS);
            events = readEvents(manager, eventStart, endMillis);
        } catch (RuntimeException unavailableEventSource) {
            events = null;
        }
        // Both sources are gone: report the failure instead of rendering an invented empty day.
        if (events == null && stats == null) return null;

        return build(events, bucketFallback, startMillis, endMillis,
            queryTimeZone, excludedPackage, now);
    }

    /**
     * Assigns already-read sources to local calendar days. Pure JDK so the per-day rules can be
     * exercised by the JVM regression suite; {@code events} is null when the event source itself
     * failed, and {@code bucketFallback} is empty when the aggregate source failed.
     */
    static Result build(
        List<UsageEventTimeline.Event> events,
        UsageStatsDayBucket.Result bucketFallback,
        long startMillis,
        long endMillis,
        TimeZone timeZone,
        String excludedPackage,
        long nowMillis
    ) {
        Result result = new Result();
        if (startMillis >= endMillis) return result;
        TimeZone queryTimeZone = timeZone == null ? TimeZone.getDefault() : timeZone;
        UsageStatsDayBucket.Result fallback = bucketFallback == null
            ? new UsageStatsDayBucket.Result() : bucketFallback;
        SimpleDateFormat dateFormat = new SimpleDateFormat("yyyy-MM-dd", Locale.US);
        dateFormat.setTimeZone(queryTimeZone);

        Calendar cursor = Calendar.getInstance(queryTimeZone);
        cursor.setTimeInMillis(UsageStatsDayBucket.localDayStart(startMillis, queryTimeZone));
        long dayStart = cursor.getTimeInMillis();
        boolean everyDayComplete = true;
        int dayCount = 0;
        while (dayStart < endMillis) {
            Calendar following = (Calendar) cursor.clone();
            following.add(Calendar.DAY_OF_YEAR, 1);
            long dayEnd = Math.min(endMillis, following.getTimeInMillis());
            String date = dateFormat.format(cursor.getTime());

            Map<String, UsageStatsDayBucket.AppUsage> bucketDay =
                fallback.dailyAppUsageByPackage.get(date);
            boolean bucketHasUsage = bucketDay != null && !bucketDay.isEmpty();
            boolean hasEvents = events != null
                && UsageEventTimeline.hasEventBetween(events, dayStart, dayEnd);
            boolean withinHistoryWindow =
                UsageEventTimeline.isWithinConservativeEventHistoryWindow(dayStart, nowMillis);


            UsageDayAttribution.Decision decision = UsageDayAttribution.decide(
                events != null, hasEvents, withinHistoryWindow, bucketHasUsage);

            Map<String, AppUsage> dayUsage = new HashMap<>();
            long dayDeviceMillis = 0L;
            if (decision.source == UsageDayAttribution.Source.EVENT_TIMELINE) {
                UsageEventTimeline.TimelineSummary summary = UsageEventTimeline.measureSummary(
                    events, dayStart, dayEnd, excludedPackage);
                for (Map.Entry<String, Long> entry : summary.appMillisByPackage.entrySet()) {
                    long duration = entry.getValue() == null ? 0L : Math.max(0L, entry.getValue());
                    if (duration <= 0L) continue;
                    Long lastUsed = summary.lastUsedByPackage.get(entry.getKey());
                    dayUsage.put(entry.getKey(),
                        new AppUsage(duration, lastUsed == null ? 0L : Math.max(0L, lastUsed)));
                }
                dayDeviceMillis = summary.deviceTotalMillis;
                // Only a day the timeline fully described counts as event-derived: either it saw
                // this day's events, or the day is still inside the guaranteed retention window,
                // where an empty timeline proves there was nothing to count. An empty timeline
                // outside that window proves nothing, so such a day must not overwrite history.
                if (decision.completeDeviceDay) result.eventDerivedDays.add(date);
            } else if (bucketHasUsage) {
                for (Map.Entry<String, UsageStatsDayBucket.AppUsage> entry : bucketDay.entrySet()) {
                    UsageStatsDayBucket.AppUsage usage = entry.getValue();
                    if (usage == null || usage.usageMillis <= 0L) continue;
                    dayUsage.put(entry.getKey(),
                        new AppUsage(usage.usageMillis, usage.lastUsedTimestamp));
                }
            }

            result.dailyAppUsageByPackage.put(date, dayUsage);
            // A day is only described when a source actually established it: the timeline proved the
            // day complete, or the aggregate still had contained usage for it. An empty timeline
            // outside the retention window proves nothing and must not replace saved history.
            if (decision.completeDeviceDay || bucketHasUsage) result.describedDays.add(date);
            for (Map.Entry<String, AppUsage> entry : dayUsage.entrySet()) {
                Long previous = result.appMillisByPackage.get(entry.getKey());
                result.appMillisByPackage.put(entry.getKey(),
                    safeAdd(previous == null ? 0L : previous, entry.getValue().usageMillis));
            }
            result.deviceMillisByDay.put(date, Math.max(0L, dayDeviceMillis));
            result.deviceDayAvailable.put(date, decision.completeDeviceDay);
            everyDayComplete = everyDayComplete && decision.completeDeviceDay;
            dayCount++;

            dayStart = dayEnd;
            cursor = following;
        }
        result.deviceMillisAvailable = everyDayComplete && dayCount > 0;
        return result;
    }

    /** Reads the retained event timeline; null means the source itself was unavailable. */
    private static List<UsageEventTimeline.Event> readEvents(
        UsageStatsManager manager, long beginMillis, long endMillis
    ) {
        UsageEvents source = manager.queryEvents(beginMillis, endMillis);
        if (source == null) return null;
        List<UsageEventTimeline.Event> events = new ArrayList<>();
        UsageEvents.Event event = new UsageEvents.Event();
        while (source.hasNextEvent()) {
            if (!source.getNextEvent(event)) continue;
            int type = normalizeEventType(event.getEventType());
            if (type == 0) continue;
            events.add(new UsageEventTimeline.Event(
                event.getTimeStamp(), event.getPackageName(), event.getClassName(), type));
        }
        return events;
    }

    private static long safeAdd(long left, long right) {
        if (right <= 0L) return Math.max(0L, left);
        if (left >= Long.MAX_VALUE - right) return Long.MAX_VALUE;
        return left + right;
    }

    private static int normalizeEventType(int type) {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
            if (type == UsageEvents.Event.ACTIVITY_RESUMED) return UsageEventTimeline.ACTIVITY_RESUMED;
            if (type == UsageEvents.Event.ACTIVITY_PAUSED) return UsageEventTimeline.ACTIVITY_PAUSED;
        } else {
            if (type == UsageEvents.Event.MOVE_TO_FOREGROUND) return UsageEventTimeline.MOVE_TO_FOREGROUND;
            if (type == UsageEvents.Event.MOVE_TO_BACKGROUND) return UsageEventTimeline.MOVE_TO_BACKGROUND;
        }
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            if (type == UsageEvents.Event.SCREEN_INTERACTIVE) return UsageEventTimeline.SCREEN_INTERACTIVE;
            if (type == UsageEvents.Event.SCREEN_NON_INTERACTIVE) return UsageEventTimeline.SCREEN_NON_INTERACTIVE;
            if (type == UsageEvents.Event.KEYGUARD_SHOWN) return UsageEventTimeline.KEYGUARD_SHOWN;
            if (type == UsageEvents.Event.KEYGUARD_HIDDEN) return UsageEventTimeline.KEYGUARD_HIDDEN;
            if (type == UsageEvents.Event.DEVICE_SHUTDOWN) return UsageEventTimeline.DEVICE_SHUTDOWN;
            if (type == UsageEvents.Event.DEVICE_STARTUP) return UsageEventTimeline.DEVICE_STARTUP;
        }
        return 0;
    }
}
