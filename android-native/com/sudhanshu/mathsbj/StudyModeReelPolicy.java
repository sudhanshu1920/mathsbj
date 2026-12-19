package com.sudhanshu.mathsbj;

import java.util.Arrays;
import java.util.Collections;
import java.util.List;
import java.util.TimeZone;

/**
 * Pure-Java policy for the Study Mode Reel Limit. Reels are counted only inside
 * reel-capable apps that are also selected as Blocked Apps, and the resulting
 * lock is strict: it lasts until the next local midnight and has no early
 * unlock path. Contains no Android framework dependencies so it can run on the JVM.
 */
public final class StudyModeReelPolicy {
    public static final int MIN_DAILY_REEL_LIMIT = 5;
    public static final int MAX_DAILY_REEL_LIMIT = 500;
    public static final int DAILY_REEL_STEP = 5;
    public static final int DEFAULT_DAILY_REEL_LIMIT = 30;

    /** Marker ids are resource names only; no screen text is ever inspected. */
    private static final List<String> REEL_CAPABLE_PACKAGES = Collections.unmodifiableList(Arrays.asList(
        "com.zhiliaoapp.musically",
        "com.ss.android.ugc.trill",
        "com.google.android.youtube",
        "com.instagram.android",
        "com.snapchat.android",
        "com.facebook.katana"
    ));

    private StudyModeReelPolicy() {}

    public static List<String> getReelCapablePackages() {
        return REEL_CAPABLE_PACKAGES;
    }

    public static boolean isReelCapablePackage(String packageName) {
        return packageName != null && REEL_CAPABLE_PACKAGES.contains(packageName);
    }

    public static boolean isValidDailyReelLimit(int reels) {
        return reels >= MIN_DAILY_REEL_LIMIT
            && reels <= MAX_DAILY_REEL_LIMIT
            && (reels % DAILY_REEL_STEP) == 0;
    }

    public static int sanitizeDailyReelLimit(int reels) {
        return isValidDailyReelLimit(reels) ? reels : DEFAULT_DAILY_REEL_LIMIT;
    }

    /** A package can contribute reels only while it is both reel-capable and blocked. */
    public static boolean isCountableReelPackage(String packageName, List<String> blockedPackages) {
        return isReelCapablePackage(packageName)
            && blockedPackages != null
            && blockedPackages.contains(packageName);
    }

    public static final class Evaluation {
        public final String dayKey;
        public final int todayCount;
        public final int dailyLimit;
        public final int remaining;
        public final boolean locked;
        public final boolean shouldStartLock;
        public final long lockUntilMs;

        public Evaluation(
            String dayKey,
            int todayCount,
            int dailyLimit,
            int remaining,
            boolean locked,
            boolean shouldStartLock,
            long lockUntilMs
        ) {
            this.dayKey = dayKey;
            this.todayCount = todayCount;
            this.dailyLimit = dailyLimit;
            this.remaining = remaining;
            this.locked = locked;
            this.shouldStartLock = shouldStartLock;
            this.lockUntilMs = lockUntilMs;
        }

        /** Strict lock: there is deliberately no unlock-window override. */
        public boolean isBlockingNow() {
            return locked;
        }
    }

    public static Evaluation evaluate(
        boolean enabled,
        int dailyLimit,
        int todayCount,
        long existingLockUntilMs,
        String existingLockDayKey,
        long nowMs,
        TimeZone zone
    ) {
        TimeZone safe = zone == null ? TimeZone.getDefault() : zone;
        String todayKey = StudyModeLimitPolicy.localDayKey(nowMs, safe);
        int limit = sanitizeDailyReelLimit(dailyLimit);
        int count = Math.max(0, todayCount);
        int remaining = Math.max(0, limit - count);

        if (!enabled) {
            return new Evaluation(todayKey, count, limit, remaining, false, false, 0L);
        }

        boolean lockActive = StudyModeLimitPolicy.isLockActive(
            existingLockUntilMs, existingLockDayKey, nowMs, safe);
        boolean shouldStartLock = false;
        long lockUntilMs = lockActive ? existingLockUntilMs : 0L;
        if (!lockActive && count >= limit) {
            lockActive = true;
            shouldStartLock = true;
            lockUntilMs = StudyModeLimitPolicy.nextLocalMidnightMillis(nowMs, safe);
        }
        return new Evaluation(todayKey, count, limit, remaining, lockActive, shouldStartLock, lockUntilMs);
    }
}
