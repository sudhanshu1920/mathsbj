package com.sudhanshu.mathsbj;

import java.util.Arrays;
import java.util.Calendar;
import java.util.TimeZone;

public final class StudyModeReelPolicyTest {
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

        check(StudyModeReelPolicy.isValidDailyReelLimit(5), "5 valid");
        check(StudyModeReelPolicy.isValidDailyReelLimit(30), "30 valid");
        check(StudyModeReelPolicy.isValidDailyReelLimit(500), "500 valid");
        check(!StudyModeReelPolicy.isValidDailyReelLimit(0), "0 invalid");
        check(!StudyModeReelPolicy.isValidDailyReelLimit(4), "4 invalid");
        check(!StudyModeReelPolicy.isValidDailyReelLimit(501), "501 invalid");
        check(!StudyModeReelPolicy.isValidDailyReelLimit(12), "non-step-5 invalid");
        check(StudyModeReelPolicy.sanitizeDailyReelLimit(12) == 30, "sanitize falls back to default");

        check(StudyModeReelPolicy.isReelCapablePackage("com.google.android.youtube"), "youtube reel-capable");
        check(StudyModeReelPolicy.isReelCapablePackage("com.zhiliaoapp.musically"), "tiktok reel-capable");
        check(StudyModeReelPolicy.isReelCapablePackage("com.ss.android.ugc.trill"), "tiktok trill reel-capable");
        check(StudyModeReelPolicy.isReelCapablePackage("com.instagram.android"), "instagram reel-capable");
        check(StudyModeReelPolicy.isReelCapablePackage("com.snapchat.android"), "snapchat reel-capable");
        check(StudyModeReelPolicy.isReelCapablePackage("com.facebook.katana"), "facebook reel-capable");
        check(!StudyModeReelPolicy.isReelCapablePackage("com.android.chrome"), "chrome not reel-capable");
        check(!StudyModeReelPolicy.isReelCapablePackage(null), "null not reel-capable");
        check(StudyModeReelPolicy.isCountableReelPackage(
            "com.google.android.youtube", Arrays.asList("com.google.android.youtube")), "blocked reel app countable");
        check(!StudyModeReelPolicy.isCountableReelPackage(
            "com.google.android.youtube", Arrays.asList("com.instagram.android")), "unblocked reel app not countable");

        long noon = at(ist, 2026, 12, 19, 12, 0);
        StudyModeReelPolicy.Evaluation under = StudyModeReelPolicy.evaluate(
            true, 30, 29, 0L, "", noon, ist);
        check(!under.locked && !under.shouldStartLock, "under limit not locked");
        check(under.remaining == 1, "remaining count");

        StudyModeReelPolicy.Evaluation reached = StudyModeReelPolicy.evaluate(
            true, 30, 30, 0L, "", noon, ist);
        check(reached.locked && reached.shouldStartLock, "reaching limit starts strict lock");
        check(reached.lockUntilMs > noon, "lock has a future boundary");
        check(reached.lockUntilMs == StudyModeLimitPolicy.nextLocalMidnightMillis(noon, ist),
            "lock lasts until local midnight");
        check(reached.isBlockingNow(), "strict lock blocks immediately");

        StudyModeReelPolicy.Evaluation disabled = StudyModeReelPolicy.evaluate(
            false, 30, 30, reached.lockUntilMs, reached.dayKey, noon, ist);
        check(!disabled.locked && !disabled.shouldStartLock, "disabled reel limit never locks");

        String dayKey = StudyModeLimitPolicy.localDayKey(noon, ist);
        StudyModeReelPolicy.Evaluation persisted = StudyModeReelPolicy.evaluate(
            true, 30, 30, reached.lockUntilMs, dayKey, noon + 60_000L, ist);
        check(persisted.locked && !persisted.shouldStartLock, "persisted lock stays active");

        StudyModeReelPolicy.Evaluation nextDay = StudyModeReelPolicy.evaluate(
            true, 30, 0, reached.lockUntilMs, dayKey, noon + 24L * 60L * 60_000L, ist);
        check(!nextDay.locked && !nextDay.shouldStartLock, "lock expires at next local day");

        check(StudyModeReelPolicy.evaluate(
            true, 30, 30, reached.lockUntilMs, dayKey, noon, ist).isBlockingNow(),
            "strict evaluation has no unlock override");
    }
}
