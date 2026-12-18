package com.sudhanshu.mathsbj;

import java.util.Calendar;
import java.util.Locale;
import java.util.TimeZone;

/**
 * Pure-Java policy engine for the global Study Mode Daily Limit feature.
 * Contains no Android framework dependencies so it can be exercised directly on the JVM.
 */
public final class StudyModeLimitPolicy {
    public static final int MIN_DAILY_LIMIT_MINUTES = 15;
    public static final int MAX_DAILY_LIMIT_MINUTES = 720;
    public static final int DAILY_LIMIT_STEP_MINUTES = 5;
    public static final int DEFAULT_DAILY_LIMIT_MINUTES = 60;

    public static final int DEFAULT_UNLOCK_WINDOW_MINUTES = 10;
    /** 0 means "rest of day" (until next local midnight). */
    public static final int[] VALID_UNLOCK_WINDOWS = {0, 5, 10, 15, 30};

    public static final long HEADS_UP_10_MIN_MS = 10L * 60_000L;
    public static final long HEADS_UP_2_MIN_MS = 2L * 60_000L;
    public static final int PAUSE_BEFORE_OPEN_SECONDS = 5;

    public static final String REASON_NONE = "none";
    public static final String REASON_SCHEDULE = "schedule";
    public static final String REASON_SESSION = "session";
    public static final String REASON_USAGE_LIMIT = "usage_limit";

    private StudyModeLimitPolicy() {}

    public static boolean isValidDailyLimitMinutes(int minutes) {
        return minutes >= MIN_DAILY_LIMIT_MINUTES
            && minutes <= MAX_DAILY_LIMIT_MINUTES
            && (minutes % DAILY_LIMIT_STEP_MINUTES) == 0;
    }

    public static int sanitizeDailyLimitMinutes(int minutes) {
        return isValidDailyLimitMinutes(minutes) ? minutes : DEFAULT_DAILY_LIMIT_MINUTES;
    }

    public static boolean isValidUnlockWindowMinutes(int minutes) {
        for (int allowed : VALID_UNLOCK_WINDOWS) {
            if (allowed == minutes) return true;
        }
        return false;
    }

    public static int sanitizeUnlockWindowMinutes(int minutes) {
        return isValidUnlockWindowMinutes(minutes) ? minutes : DEFAULT_UNLOCK_WINDOW_MINUTES;
    }

    public static long dailyLimitMillis(int dailyMinutes) {
        return sanitizeDailyLimitMinutes(dailyMinutes) * 60_000L;
    }

    private static TimeZone safeZone(TimeZone zone) {
        return zone == null ? TimeZone.getDefault() : (TimeZone) zone.clone();
    }

    /** Returns local midnight (00:00:00.000) for the calendar day containing nowMs. */
    public static long dayStartMillis(long nowMs, TimeZone zone) {
        Calendar cal = Calendar.getInstance(safeZone(zone));
        cal.setTimeInMillis(Math.max(0L, nowMs));
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        return cal.getTimeInMillis();
    }

    /** Returns the next local midnight strictly after nowMs. */
    public static long nextLocalMidnightMillis(long nowMs, TimeZone zone) {
        Calendar cal = Calendar.getInstance(safeZone(zone));
        cal.setTimeInMillis(Math.max(0L, nowMs));
        cal.set(Calendar.HOUR_OF_DAY, 0);
        cal.set(Calendar.MINUTE, 0);
        cal.set(Calendar.SECOND, 0);
        cal.set(Calendar.MILLISECOND, 0);
        cal.add(Calendar.DAY_OF_MONTH, 1);
        long midnight = cal.getTimeInMillis();
        if (midnight <= nowMs) {
            midnight = nowMs + 60_000L;
        }
        return midnight;
    }

    /** Returns a stable yyyy-MM-dd key in the provided local time zone. */
    public static String localDayKey(long nowMs, TimeZone zone) {
        Calendar cal = Calendar.getInstance(safeZone(zone));
        cal.setTimeInMillis(Math.max(0L, nowMs));
        int year = cal.get(Calendar.YEAR);
        int month = cal.get(Calendar.MONTH) + 1;
        int day = cal.get(Calendar.DAY_OF_MONTH);
        return String.format(Locale.ROOT, "%04d-%02d-%02d", year, month, day);
    }

    /** A lock is active only for the matching local day and until its lockUntilMs boundary. */
    public static boolean isLockActive(long lockUntilMs, String lockDayKey, long nowMs, TimeZone zone) {
        if (lockUntilMs <= nowMs) return false;
        if (lockDayKey == null || lockDayKey.isEmpty()) return false;
        return lockDayKey.equals(localDayKey(nowMs, zone));
    }

    /** An early unlock window is active only while the current lock day matches and time remains. */
    public static boolean isUnlockActive(long unlockUntilMs, String lockDayKey, long nowMs, TimeZone zone) {
        if (unlockUntilMs <= nowMs) return false;
        if (lockDayKey == null || lockDayKey.isEmpty()) return false;
        return lockDayKey.equals(localDayKey(nowMs, zone));
    }

    /**
     * Computes when an early unlock expires. unlockWindowMinutes == 0 means rest of day
     * (capped at the active lock boundary / next local midnight).
     */
    public static long computeUnlockUntilMs(int unlockWindowMinutes, long lockUntilMs, long nowMs, TimeZone zone) {
        long dayEnd = lockUntilMs > nowMs ? lockUntilMs : nextLocalMidnightMillis(nowMs, zone);
        int sanitized = sanitizeUnlockWindowMinutes(unlockWindowMinutes);
        if (sanitized == 0) return dayEnd;
        long candidate = nowMs + sanitized * 60_000L;
        if (candidate < nowMs) return dayEnd;
        return Math.min(candidate, dayEnd);
    }

    /**
     * Returns 2 or 10 when a heads-up alert should be emitted, or 0 otherwise.
     * Each threshold fires at most once per local day.
     */
    public static int selectHeadsUpThreshold(
        long remainingMs,
        boolean locked,
        boolean sent10MinToday,
        boolean sent2MinToday
    ) {
        if (locked || remainingMs <= 0L) return 0;
        if (remainingMs <= HEADS_UP_2_MIN_MS && !sent2MinToday) return 2;
        if (remainingMs <= HEADS_UP_10_MIN_MS && !sent10MinToday) return 10;
        return 0;
    }

    public static final class Evaluation {
        public final String dayKey;
        public final long todayUsageMs;
        public final long limitMs;
        public final long remainingMs;
        public final boolean locked;
        public final boolean unlockActive;
        public final boolean shouldStartLock;
        public final long lockUntilMs;
        public final long unlockUntilMs;
        public final int headsUpThresholdMinutes;

        public Evaluation(
            String dayKey,
            long todayUsageMs,
            long limitMs,
            long remainingMs,
            boolean locked,
            boolean unlockActive,
            boolean shouldStartLock,
            long lockUntilMs,
            long unlockUntilMs,
            int headsUpThresholdMinutes
        ) {
            this.dayKey = dayKey;
            this.todayUsageMs = todayUsageMs;
            this.limitMs = limitMs;
            this.remainingMs = remainingMs;
            this.locked = locked;
            this.unlockActive = unlockActive;
            this.shouldStartLock = shouldStartLock;
            this.lockUntilMs = lockUntilMs;
            this.unlockUntilMs = unlockUntilMs;
            this.headsUpThresholdMinutes = headsUpThresholdMinutes;
        }

        public boolean isBlockingNow() {
            return locked && !unlockActive;
        }
    }

    public static Evaluation evaluate(
        boolean enabled,
        int dailyMinutes,
        long todayUsageMs,
        long existingLockUntilMs,
        String existingLockDayKey,
        long existingUnlockUntilMs,
        boolean sent10MinToday,
        boolean sent2MinToday,
        long nowMs,
        TimeZone zone
    ) {
        TimeZone safe = safeZone(zone);
        String todayKey = localDayKey(nowMs, safe);
        long safeUsage = Math.max(0L, todayUsageMs);
        long limitMs = dailyLimitMillis(dailyMinutes);
        long remainingMs = Math.max(0L, limitMs - safeUsage);

        if (!enabled) {
            return new Evaluation(todayKey, safeUsage, limitMs, remainingMs, false, false, false, 0L, 0L, 0);
        }

        boolean lockActive = isLockActive(existingLockUntilMs, existingLockDayKey, nowMs, safe);
        boolean unlockActive = lockActive && isUnlockActive(existingUnlockUntilMs, existingLockDayKey, nowMs, safe);
        boolean shouldStartLock = false;
        long lockUntilMs = lockActive ? existingLockUntilMs : 0L;
        long unlockUntilMs = unlockActive ? existingUnlockUntilMs : 0L;

        if (!lockActive && safeUsage >= limitMs) {
            lockActive = true;
            shouldStartLock = true;
            lockUntilMs = nextLocalMidnightMillis(nowMs, safe);
            unlockActive = false;
            unlockUntilMs = 0L;
        }

        int headsUp = selectHeadsUpThreshold(remainingMs, lockActive, sent10MinToday, sent2MinToday);
        return new Evaluation(
            todayKey,
            safeUsage,
            limitMs,
            remainingMs,
            lockActive,
            unlockActive,
            shouldStartLock,
            lockUntilMs,
            unlockUntilMs,
            headsUp
        );
    }
}
