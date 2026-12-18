package com.sudhanshu.mathsbj;

import java.util.Calendar;
import java.util.TimeZone;

public final class StudyModeLimitPolicyTest {
    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    private static long at(TimeZone zone, int year, int month1, int day, int hour, int minute) {
        Calendar cal = Calendar.getInstance(zone);
        cal.set(year, month1 - 1, day, hour, minute, 0);
        cal.set(Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    public static void main(String[] args) {
        TimeZone ist = TimeZone.getTimeZone("Asia/Kolkata");

        // Validation rules
        check(StudyModeLimitPolicy.isValidDailyLimitMinutes(15), "15 min valid");
        check(StudyModeLimitPolicy.isValidDailyLimitMinutes(60), "60 min valid");
        check(StudyModeLimitPolicy.isValidDailyLimitMinutes(720), "720 min valid");
        check(!StudyModeLimitPolicy.isValidDailyLimitMinutes(10), "10 min invalid");
        check(!StudyModeLimitPolicy.isValidDailyLimitMinutes(725), "725 min invalid");
        check(!StudyModeLimitPolicy.isValidDailyLimitMinutes(62), "non-step-5 invalid");
        check(StudyModeLimitPolicy.isValidUnlockWindowMinutes(0), "rest-of-day valid");
        check(StudyModeLimitPolicy.isValidUnlockWindowMinutes(10), "10 min valid");
        check(!StudyModeLimitPolicy.isValidUnlockWindowMinutes(7), "7 min invalid");

        // Day start / midnight / day key
        long afternoon = at(ist, 2026, 12, 18, 15, 30);
        long expectedStart = at(ist, 2026, 12, 18, 0, 0);
        long expectedMidnight = at(ist, 2026, 12, 19, 0, 0);
        check(StudyModeLimitPolicy.dayStartMillis(afternoon, ist) == expectedStart, "day start mismatch");
        check(StudyModeLimitPolicy.nextLocalMidnightMillis(afternoon, ist) == expectedMidnight, "midnight mismatch");
        check("2026-12-18".equals(StudyModeLimitPolicy.localDayKey(afternoon, ist)), "day key mismatch");

        // Below limit -> heads-up 10 min then 2 min once/day
        StudyModeLimitPolicy.Evaluation e1 = StudyModeLimitPolicy.evaluate(
            true, 60, 51L * 60_000L, 0L, "", 0L, false, false, afternoon, ist);
        check(!e1.locked && e1.headsUpThresholdMinutes == 10, "expected 10m heads-up");
        StudyModeLimitPolicy.Evaluation e1Repeat = StudyModeLimitPolicy.evaluate(
            true, 60, 51L * 60_000L, 0L, "", 0L, true, false, afternoon, ist);
        check(e1Repeat.headsUpThresholdMinutes == 0, "10m heads-up must fire once");
        StudyModeLimitPolicy.Evaluation e2 = StudyModeLimitPolicy.evaluate(
            true, 60, 58L * 60_000L + 30_000L, 0L, "", 0L, true, false, afternoon, ist);
        check(!e2.locked && e2.headsUpThresholdMinutes == 2, "expected 2m heads-up");

        // Hit limit -> strict lock until next local midnight
        StudyModeLimitPolicy.Evaluation lock = StudyModeLimitPolicy.evaluate(
            true, 60, 60L * 60_000L, 0L, "", 0L, true, true, afternoon, ist);
        check(lock.locked && lock.shouldStartLock && lock.isBlockingNow(), "should lock at budget");
        check(lock.lockUntilMs == expectedMidnight, "lock must end at local midnight");

        // Unlock window active caps at midnight
        long unlock10 = StudyModeLimitPolicy.computeUnlockUntilMs(10, expectedMidnight, afternoon, ist);
        check(unlock10 == afternoon + 10L * 60_000L, "10m unlock window mismatch");
        long unlockRestOfDay = StudyModeLimitPolicy.computeUnlockUntilMs(0, expectedMidnight, afternoon, ist);
        check(unlockRestOfDay == expectedMidnight, "rest of day unlock mismatch");

        StudyModeLimitPolicy.Evaluation duringUnlock = StudyModeLimitPolicy.evaluate(
            true, 60, 65L * 60_000L, expectedMidnight, "2026-12-18", unlock10, true, true, afternoon + 60_000L, ist);
        check(duringUnlock.locked && duringUnlock.unlockActive && !duringUnlock.isBlockingNow(),
            "unlock window must suspend blocking");

        // Next day resets lock
        long nextMorning = at(ist, 2026, 12, 19, 8, 0);
        StudyModeLimitPolicy.Evaluation nextDay = StudyModeLimitPolicy.evaluate(
            true, 60, 5L * 60_000L, expectedMidnight, "2026-12-18", unlock10, true, true, nextMorning, ist);
        check(!nextDay.locked && !nextDay.unlockActive && !nextDay.shouldStartLock, "lock must clear after midnight");

        // Disabled clears lock decision
        StudyModeLimitPolicy.Evaluation disabled = StudyModeLimitPolicy.evaluate(
            false, 60, 120L * 60_000L, expectedMidnight, "2026-12-18", 0L, false, false, afternoon, ist);
        check(!disabled.locked && !disabled.shouldStartLock && disabled.headsUpThresholdMinutes == 0, "disabled no-op");

        System.out.println("StudyModeLimitPolicyTest passed");
    }
}
