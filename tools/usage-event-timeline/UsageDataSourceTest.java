package com.sudhanshu.mathsbj;

import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.Calendar;
import java.util.Collections;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TimeZone;

/**
 * Covers the per-local-day assembly that feeds both Screen Time widgets: which source describes a
 * day, whether the device total may be claimed, and which days must keep their saved history.
 */
public final class UsageDataSourceTest {
    private static final long MINUTE = 60_000L;
    private static final long HOUR = 60L * MINUTE;
    private static final long DAY = 24L * HOUR;
    private static final String APP_A = "com.example.reader";
    private static final String APP_B = "com.example.video";
    private static final String SELF = "com.sudhanshu.mathsbj";

    public static void main(String[] args) {
        splitsASessionAcrossMidnightIntoBothLocalDays();
        fallsBackToTheAggregateWhenTheEventFileIsGone();
        recordsNothingWhenNoSourceCanDescribeTheDay();
        trustsAnEmptyRecentDayAsGenuinelyUnused();
        excludesMathMasterFromPerAppAndDeviceTotals();
        countsOverlappingMultiWindowAppsOnceInTheDeviceTotal();
        keepsLocalDayBoundariesAcrossDaylightSaving();
        System.out.println("Usage day assembly: 7 scenarios passed");
    }

    private static void splitsASessionAcrossMidnightIntoBothLocalDays() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        long tomorrow = localMidnight(2026, Calendar.NOVEMBER, 30, zone);
        long dayAfter = localMidnight(2026, Calendar.DECEMBER, 1, zone);
        List<UsageEventTimeline.Event> events = Arrays.asList(
            event(tomorrow - 10L * MINUTE, APP_A, UsageEventTimeline.ACTIVITY_RESUMED),
            event(tomorrow + 10L * MINUTE, APP_A, UsageEventTimeline.ACTIVITY_PAUSED));

        UsageDataSource.Result result = UsageDataSource.build(
            events, emptyBuckets(), today, dayAfter, zone, SELF, tomorrow + HOUR);

        equal(10L * MINUTE, usage(result, "2026-11-29", APP_A));
        equal(10L * MINUTE, usage(result, "2026-11-30", APP_A));
        equal(10L * MINUTE, result.deviceMillisByDay.get("2026-11-29"));
        equal(10L * MINUTE, result.deviceMillisByDay.get("2026-11-30"));
        equal(20L * MINUTE, result.appMillisByPackage.get(APP_A));
        truth(result.deviceMillisAvailable);
        truth(result.eventDerivedDays.contains("2026-11-29"));
        truth(result.eventDerivedDays.contains("2026-11-30"));
        truth(result.describedDays.contains("2026-11-29"));
        truth(result.describedDays.contains("2026-11-30"));
    }

    private static void fallsBackToTheAggregateWhenTheEventFileIsGone() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long day = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        UsageStatsDayBucket.Result buckets = emptyBuckets();
        buckets.dailyAppUsageByPackage.put("2026-11-29", appDay(APP_A, 22L * MINUTE, day + 8L * HOUR));

        // Twenty days later Android has pruned that day's event file but the aggregate remembers it.
        UsageDataSource.Result result = UsageDataSource.build(
            Collections.<UsageEventTimeline.Event>emptyList(), buckets, day, day + DAY,
            zone, SELF, day + 20L * DAY);

        equal(22L * MINUTE, usage(result, "2026-11-29", APP_A));
        equal(22L * MINUTE, result.appMillisByPackage.get(APP_A));
        equal(0L, result.deviceMillisByDay.get("2026-11-29"));
        truth(!result.deviceDayAvailable.get("2026-11-29"));
        truth(!result.deviceMillisAvailable);
        truth(result.describedDays.contains("2026-11-29"));
        truth(!result.eventDerivedDays.contains("2026-11-29"));
    }

    private static void recordsNothingWhenNoSourceCanDescribeTheDay() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long day = localMidnight(2026, Calendar.NOVEMBER, 29, zone);

        UsageDataSource.Result result = UsageDataSource.build(
            Collections.<UsageEventTimeline.Event>emptyList(), emptyBuckets(), day, day + DAY,
            zone, SELF, day + 20L * DAY);

        truth(result.dailyAppUsageByPackage.get("2026-11-29").isEmpty());
        truth(result.describedDays.isEmpty());
        truth(result.eventDerivedDays.isEmpty());
        truth(!result.deviceDayAvailable.get("2026-11-29"));
        truth(!result.deviceMillisAvailable);
    }

    private static void trustsAnEmptyRecentDayAsGenuinelyUnused() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long day = localMidnight(2026, Calendar.NOVEMBER, 29, zone);

        UsageDataSource.Result result = UsageDataSource.build(
            Collections.<UsageEventTimeline.Event>emptyList(), emptyBuckets(), day, day + DAY,
            zone, SELF, day + HOUR);

        truth(result.dailyAppUsageByPackage.get("2026-11-29").isEmpty());
        truth(result.describedDays.contains("2026-11-29"));
        truth(result.eventDerivedDays.contains("2026-11-29"));
        truth(result.deviceDayAvailable.get("2026-11-29"));
        equal(0L, result.deviceMillisByDay.get("2026-11-29"));
        truth(result.deviceMillisAvailable);
    }

    private static void excludesMathMasterFromPerAppAndDeviceTotals() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long day = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        List<UsageEventTimeline.Event> events = Arrays.asList(
            event(day + 10L * MINUTE, SELF, UsageEventTimeline.ACTIVITY_RESUMED),
            event(day + 20L * MINUTE, SELF, UsageEventTimeline.ACTIVITY_PAUSED),
            event(day + 20L * MINUTE, APP_A, UsageEventTimeline.ACTIVITY_RESUMED),
            event(day + 30L * MINUTE, APP_A, UsageEventTimeline.ACTIVITY_PAUSED));

        UsageDataSource.Result result = UsageDataSource.build(
            events, emptyBuckets(), day, day + DAY, zone, SELF, day + HOUR);

        equal(10L * MINUTE, usage(result, "2026-11-29", APP_A));
        truth(!result.appMillisByPackage.containsKey(SELF));
        truth(!result.dailyAppUsageByPackage.get("2026-11-29").containsKey(SELF));
        equal(10L * MINUTE, result.deviceMillisByDay.get("2026-11-29"));
    }

    private static void countsOverlappingMultiWindowAppsOnceInTheDeviceTotal() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long day = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        List<UsageEventTimeline.Event> events = Arrays.asList(
            event(day + 10L * MINUTE, APP_A, UsageEventTimeline.ACTIVITY_RESUMED),
            event(day + 10L * MINUTE, APP_B, UsageEventTimeline.ACTIVITY_RESUMED),
            event(day + 20L * MINUTE, APP_A, UsageEventTimeline.ACTIVITY_PAUSED),
            event(day + 30L * MINUTE, APP_B, UsageEventTimeline.ACTIVITY_PAUSED));

        UsageDataSource.Result result = UsageDataSource.build(
            events, emptyBuckets(), day, day + DAY, zone, SELF, day + HOUR);

        equal(10L * MINUTE, usage(result, "2026-11-29", APP_A));
        equal(20L * MINUTE, usage(result, "2026-11-29", APP_B));
        equal(20L * MINUTE, result.deviceMillisByDay.get("2026-11-29"));
        equal(30L * MINUTE, result.appMillisByPackage.get(APP_A) + result.appMillisByPackage.get(APP_B));
    }

    private static void keepsLocalDayBoundariesAcrossDaylightSaving() {
        TimeZone zone = TimeZone.getTimeZone("America/New_York");
        long springForward = localMidnight(2026, Calendar.MARCH, 8, zone);
        long nextMidnight = localMidnight(2026, Calendar.MARCH, 9, zone);
        long dayBefore = localMidnight(2026, Calendar.MARCH, 7, zone);
        // 01:30 EST -> 03:30 EDT is one real hour even though the wall clock jumps forward.
        List<UsageEventTimeline.Event> events = Arrays.asList(
            event(localTime(2026, Calendar.MARCH, 8, 1, 30, zone), APP_A,
                UsageEventTimeline.ACTIVITY_RESUMED),
            event(localTime(2026, Calendar.MARCH, 8, 3, 30, zone), APP_A,
                UsageEventTimeline.ACTIVITY_PAUSED));

        UsageDataSource.Result result = UsageDataSource.build(
            events, emptyBuckets(), dayBefore, nextMidnight, zone, SELF,
            localTime(2026, Calendar.MARCH, 9, 12, 0, zone));

        equal(2, result.dailyAppUsageByPackage.size());
        equal(HOUR, usage(result, "2026-03-08", APP_A));
        equal(HOUR, result.deviceMillisByDay.get("2026-03-08"));
        equal(0L, result.deviceMillisByDay.get("2026-03-07"));
        truth(result.deviceDayAvailable.get("2026-03-07"));
        truth(result.deviceDayAvailable.get("2026-03-08"));
        truth(result.deviceMillisAvailable);
    }

    private static UsageEventTimeline.Event event(long timestamp, String packageName, int type) {
        return new UsageEventTimeline.Event(timestamp, packageName, "MainActivity", type);
    }

    private static UsageStatsDayBucket.Result emptyBuckets() {
        return new UsageStatsDayBucket.Result();
    }

    private static Map<String, UsageStatsDayBucket.AppUsage> appDay(
        String packageName, long usageMillis, long lastUsedTimestamp
    ) {
        Map<String, UsageStatsDayBucket.AppUsage> day = new HashMap<>();
        day.put(packageName, new UsageStatsDayBucket.AppUsage(usageMillis, lastUsedTimestamp));
        return day;
    }

    private static long usage(UsageDataSource.Result result, String date, String packageName) {
        Map<String, UsageDataSource.AppUsage> day = result.dailyAppUsageByPackage.get(date);
        if (day == null) return 0L;
        UsageDataSource.AppUsage entry = day.get(packageName);
        return entry == null ? 0L : entry.usageMillis;
    }

    private static long localMidnight(int year, int month, int day, TimeZone zone) {
        Calendar calendar = Calendar.getInstance(zone);
        calendar.clear();
        calendar.set(year, month, day, 0, 0, 0);
        return calendar.getTimeInMillis();
    }

    private static long localTime(int year, int month, int day, int hour, int minute, TimeZone zone) {
        Calendar calendar = Calendar.getInstance(zone);
        calendar.clear();
        calendar.set(year, month, day, hour, minute, 0);
        return calendar.getTimeInMillis();
    }

    private static void truth(boolean value) {
        if (!value) throw new AssertionError("Expected true");
    }

    private static void equal(long expected, Long actual) {
        if (actual == null || expected != actual) {
            throw new AssertionError("Expected " + expected + " but was " + actual);
        }
    }

    private static void equal(long expected, long actual) {
        if (expected != actual) throw new AssertionError("Expected " + expected + " but was " + actual);
    }

    private static void equal(int expected, int actual) {
        if (expected != actual) throw new AssertionError("Expected " + expected + " but was " + actual);
    }
}
