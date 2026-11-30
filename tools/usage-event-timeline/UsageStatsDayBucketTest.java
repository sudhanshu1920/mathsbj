package com.sudhanshu.mathsbj;

import java.util.Arrays;
import java.util.Calendar;
import java.util.Map;
import java.util.TimeZone;

public final class UsageStatsDayBucketTest {
    private static final long MINUTE = 60_000L;
    private static final String SELF = "com.sudhanshu.mathsbj";

    public static void main(String[] args) {
        rejectsYesterdayBucketFromToday();
        keepsTodayBucketWithinToday();
        rejectsTodayBucketFromYesterday();
        assignsBucketsUsingLocalCalendarDaysAcrossDst();
        rejectsInvalidRangesAndTimestamps();
        isolatesEachPackageAndPreservesIndependentTotals();
        keepsTodayAndYesterdaySeparateForTheSamePackage();
        deduplicatesRepeatedIntervalRowsWithoutInflatingUsage();
        sumsDistinctNonOverlappingIntervalsForOnePackage();
        avoidsDoubleCountingOverlappingIntervals();
        splitsMidnightUsageAcrossLocalDayBuckets();
        excludesSelfAndInvalidOrCrossDayBuckets();
        System.out.println("UsageStats day buckets: 12 scenarios passed");
    }

    private static void rejectsYesterdayBucketFromToday() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long yesterday = localMidnight(2026, Calendar.NOVEMBER, 28, zone);
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        long nowToday = today + 12L * 60L * MINUTE;
        truth(!UsageStatsDayBucket.belongsToRequestedRange(yesterday, today, nowToday, zone));
    }

    private static void keepsTodayBucketWithinToday() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        long nowToday = today + 12L * 60L * MINUTE;
        truth(UsageStatsDayBucket.belongsToRequestedRange(today, today, nowToday, zone));
        truth(UsageStatsDayBucket.belongsToRequestedRange(today + 8L * 60L * MINUTE, today, nowToday, zone));
    }

    private static void rejectsTodayBucketFromYesterday() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long yesterday = localMidnight(2026, Calendar.NOVEMBER, 28, zone);
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        truth(UsageStatsDayBucket.belongsToRequestedRange(yesterday, yesterday, today, zone));
        truth(!UsageStatsDayBucket.belongsToRequestedRange(today, yesterday, today, zone));
    }

    private static void assignsBucketsUsingLocalCalendarDaysAcrossDst() {
        TimeZone zone = TimeZone.getTimeZone("America/New_York");
        long springForwardDay = localMidnight(2026, Calendar.MARCH, 8, zone);
        long nextDay = localMidnight(2026, Calendar.MARCH, 9, zone);
        equal(23L * 60L * 60L * 1000L, nextDay - springForwardDay);
        long end = nextDay + 10L * 60L * MINUTE;
        truth(UsageStatsDayBucket.belongsToRequestedRange(
            springForwardDay + 4L * 60L * MINUTE, springForwardDay, end, zone));
        truth(!UsageStatsDayBucket.belongsToRequestedRange(
            springForwardDay - 1L, springForwardDay, end, zone));
        truth(UsageStatsDayBucket.belongsToRequestedRange(nextDay, springForwardDay, end, zone));
    }

    private static void rejectsInvalidRangesAndTimestamps() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        truth(!UsageStatsDayBucket.belongsToRequestedRange(0L, today, today + 1L, zone));
        truth(!UsageStatsDayBucket.belongsToRequestedRange(today, today + 1L, today, zone));
        equal(-1L, UsageStatsDayBucket.localDayStart(0L, zone));
    }

    private static void isolatesEachPackageAndPreservesIndependentTotals() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        long tomorrow = localMidnight(2026, Calendar.NOVEMBER, 30, zone);
        UsageStatsDayBucket.Result result = UsageStatsDayBucket.aggregate(Arrays.asList(
            bucket("com.example.alpha", today, tomorrow, 60L * MINUTE),
            bucket("com.example.beta", today, tomorrow, 20L * MINUTE),
            bucket("com.example.gamma", today, tomorrow, 10L * MINUTE),
            bucket("com.example.mail", today, tomorrow, 7L * MINUTE),
            bucket("com.example.mailpro", today, tomorrow, 5L * MINUTE)
        ), today, tomorrow, zone, SELF);

        Map<String, UsageStatsDayBucket.AppUsage> apps = result.dailyAppUsageByPackage.get("2026-11-29");
        equal(60L * MINUTE, apps.get("com.example.alpha").usageMillis);
        equal(20L * MINUTE, apps.get("com.example.beta").usageMillis);
        equal(10L * MINUTE, apps.get("com.example.gamma").usageMillis);
        equal(7L * MINUTE, apps.get("com.example.mail").usageMillis);
        equal(5L * MINUTE, apps.get("com.example.mailpro").usageMillis);
        equal(60L * MINUTE, result.appMillisByPackage.get("com.example.alpha"));
        equal(20L * MINUTE, result.appMillisByPackage.get("com.example.beta"));
    }

    private static void keepsTodayAndYesterdaySeparateForTheSamePackage() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long yesterday = localMidnight(2026, Calendar.NOVEMBER, 28, zone);
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        long tomorrow = localMidnight(2026, Calendar.NOVEMBER, 30, zone);
        UsageStatsDayBucket.Result result = UsageStatsDayBucket.aggregate(Arrays.asList(
            bucket("com.example.alpha", yesterday, today, 120L * MINUTE),
            bucket("com.example.alpha", today, tomorrow, 15L * MINUTE)
        ), yesterday, tomorrow, zone, SELF);

        equal(120L * MINUTE, result.dailyAppUsageByPackage.get("2026-11-28")
            .get("com.example.alpha").usageMillis);
        equal(15L * MINUTE, result.dailyAppUsageByPackage.get("2026-11-29")
            .get("com.example.alpha").usageMillis);
        equal(135L * MINUTE, result.appMillisByPackage.get("com.example.alpha"));
    }

    private static void deduplicatesRepeatedIntervalRowsWithoutInflatingUsage() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        long tomorrow = localMidnight(2026, Calendar.NOVEMBER, 30, zone);
        UsageStatsDayBucket.Result result = UsageStatsDayBucket.aggregate(Arrays.asList(
            bucket("com.example.alpha", today, tomorrow, 60L * MINUTE),
            bucket("com.example.alpha", today, tomorrow, 55L * MINUTE)
        ), today, tomorrow, zone, SELF);
        equal(60L * MINUTE, result.appMillisByPackage.get("com.example.alpha"));
    }

    private static void sumsDistinctNonOverlappingIntervalsForOnePackage() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        UsageStatsDayBucket.Result result = UsageStatsDayBucket.aggregate(Arrays.asList(
            new UsageStatsDayBucket.Bucket("com.example.alpha",
                today + 1L * 60L * MINUTE, today + 2L * 60L * MINUTE, 25L * MINUTE, today + 2L * 60L * MINUTE),
            new UsageStatsDayBucket.Bucket("com.example.alpha",
                today + 3L * 60L * MINUTE, today + 4L * 60L * MINUTE, 35L * MINUTE, today + 4L * 60L * MINUTE)
        ), today, localMidnight(2026, Calendar.NOVEMBER, 30, zone), zone, SELF);
        equal(60L * MINUTE, result.dailyAppUsageByPackage.get("2026-11-29")
            .get("com.example.alpha").usageMillis);
    }

    private static void avoidsDoubleCountingOverlappingIntervals() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        UsageStatsDayBucket.Result result = UsageStatsDayBucket.aggregate(Arrays.asList(
            new UsageStatsDayBucket.Bucket("com.example.alpha",
                today + 1L * 60L * MINUTE, today + 3L * 60L * MINUTE, 50L * MINUTE, today + 3L * 60L * MINUTE),
            new UsageStatsDayBucket.Bucket("com.example.alpha",
                today + 2L * 60L * MINUTE, today + 4L * 60L * MINUTE, 60L * MINUTE, today + 4L * 60L * MINUTE)
        ), today, today + 1L, zone, SELF);
        equal(60L * MINUTE, result.dailyAppUsageByPackage.get("2026-11-29")
            .get("com.example.alpha").usageMillis);
    }

    private static void splitsMidnightUsageAcrossLocalDayBuckets() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long yesterday = localMidnight(2026, Calendar.NOVEMBER, 28, zone);
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        long tomorrow = localMidnight(2026, Calendar.NOVEMBER, 30, zone);
        UsageStatsDayBucket.Result result = UsageStatsDayBucket.aggregate(Arrays.asList(
            bucket("com.example.alpha", yesterday, today, 10L * MINUTE),
            bucket("com.example.alpha", today, tomorrow, 20L * MINUTE)
        ), yesterday, tomorrow, zone, SELF);
        equal(10L * MINUTE, result.dailyAppUsageByPackage.get("2026-11-28")
            .get("com.example.alpha").usageMillis);
        equal(20L * MINUTE, result.dailyAppUsageByPackage.get("2026-11-29")
            .get("com.example.alpha").usageMillis);
    }

    private static void excludesSelfAndInvalidOrCrossDayBuckets() {
        TimeZone zone = TimeZone.getTimeZone("Asia/Kolkata");
        long today = localMidnight(2026, Calendar.NOVEMBER, 29, zone);
        long tomorrow = localMidnight(2026, Calendar.NOVEMBER, 30, zone);
        UsageStatsDayBucket.Result result = UsageStatsDayBucket.aggregate(Arrays.asList(
            bucket(SELF, today, tomorrow, 50L * MINUTE),
            bucket("com.example.zero", today, tomorrow, 0L),
            new UsageStatsDayBucket.Bucket("com.example.invalid", today + 5L * MINUTE,
                today + 1L * MINUTE, 20L * MINUTE, today + 1L * MINUTE),
            new UsageStatsDayBucket.Bucket("com.example.crossday", today + 23L * 60L * MINUTE,
                tomorrow + 1L, 10L * MINUTE, tomorrow)
        ), today, tomorrow, zone, SELF);
        truth(result.appMillisByPackage.isEmpty());
    }

    private static UsageStatsDayBucket.Bucket bucket(String packageName, long start, long end, long usage) {
        return new UsageStatsDayBucket.Bucket(packageName, start, end, usage, end);
    }

    private static long localMidnight(int year, int month, int day, TimeZone zone) {
        Calendar calendar = Calendar.getInstance(zone);
        calendar.clear();
        calendar.set(year, month, day, 0, 0, 0);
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
}
