package com.sudhanshu.mathsbj;

import java.util.Arrays;
import java.util.Calendar;
import java.util.HashMap;
import java.util.Map;
import java.util.TimeZone;

public final class StudyModeUsageQuotaTest {
    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    public static void main(String[] args) {
        TimeZone utc = TimeZone.getTimeZone("UTC");
        Calendar cal = Calendar.getInstance(utc);
        cal.set(2026, Calendar.DECEMBER, 18, 0, 0, 0);
        cal.set(Calendar.MILLISECOND, 0);
        long dayStart = cal.getTimeInMillis();
        long now = dayStart + 4L * 3600_000L;

        // Cadence: 5s target foreground, 30s otherwise
        check(StudyModeUsageQuota.shouldEvaluateNow(true, 0L, 1_000L), "initial eval runs");
        check(!StudyModeUsageQuota.shouldEvaluateNow(true, 10_000L, 14_000L), "target < 5s throttled");
        check(StudyModeUsageQuota.shouldEvaluateNow(true, 10_000L, 15_000L), "target >= 5s runs");
        check(!StudyModeUsageQuota.shouldEvaluateNow(false, 10_000L, 39_000L), "bg < 30s throttled");
        check(StudyModeUsageQuota.shouldEvaluateNow(false, 10_000L, 40_000L), "bg >= 30s runs");

        // Aggregates StudyModeDayUsage across midnight correctly
        StudyModeDayUsage.Result day = StudyModeDayUsage.aggregate(
            dayStart,
            now,
            utc,
            Arrays.asList(
                new StudyModeDayUsage.Event(dayStart - 600_000L, "com.social.a", "Main", StudyModeDayUsage.ACTIVITY_RESUMED),
                new StudyModeDayUsage.Event(dayStart + 1_200_000L, "com.social.a", "Main", StudyModeDayUsage.ACTIVITY_PAUSED),
                new StudyModeDayUsage.Event(dayStart + 1_800_000L, "com.video.b", "Player", StudyModeDayUsage.ACTIVITY_RESUMED),
                new StudyModeDayUsage.Event(dayStart + 2_400_000L, "com.video.b", "Player", StudyModeDayUsage.ACTIVITY_PAUSED),
                new StudyModeDayUsage.Event(dayStart + 2_500_000L, "com.other.c", "Home", StudyModeDayUsage.ACTIVITY_RESUMED),
                new StudyModeDayUsage.Event(dayStart + 3_500_000L, "com.other.c", "Home", StudyModeDayUsage.ACTIVITY_PAUSED)
            )
        );
        long combined = StudyModeUsageQuota.sumSelectedUsageMs(
            day, Arrays.asList("com.social.a", "com.video.b", "com.social.a"), dayStart, now);
        check(combined == 1_800_000L, "expected 20m + 10m = 30m post-midnight, got " + combined);

        // Baseline sorting + filtering
        Map<String, Long> totals = new HashMap<>();
        totals.put("com.social.a", 1_200_000L);
        totals.put("com.video.b", 2_400_000L);
        totals.put("com.unselected.z", 9_000_000L);
        StudyModeUsageQuota.Baseline baseline = StudyModeUsageQuota.buildBaseline(
            totals, Arrays.asList("com.social.a", "com.video.b"), dayStart, now, 10);
        check(baseline.totalMs == 3_600_000L, "baseline total mismatch");
        check(baseline.apps.size() == 2, "baseline count mismatch");
        check("com.video.b".equals(baseline.apps.get(0).packageName), "baseline must be descending by usage");

        System.out.println("StudyModeUsageQuotaTest passed");
    }
}
