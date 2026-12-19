package com.sudhanshu.mathsbj;

public final class StudyModeReelCounterTest {
    private static void check(boolean condition, String message) {
        if (!condition) throw new AssertionError(message);
    }

    public static void main(String[] args) {
        String youtube = "com.google.android.youtube";
        String tiktok = "com.zhiliaoapp.musically";

        StudyModeReelCounter counter = new StudyModeReelCounter();
        check(!counter.observe("com.android.chrome", "reel", 0L), "non-reel app never counts");
        check(!counter.observe(youtube, "", 0L), "empty reel key never counts");

        check(!counter.observe(youtube, "reel-a", 0L), "dwell starts");
        check(!counter.observe(youtube, "reel-a", 500L), "dwell below threshold");
        check(counter.observe(youtube, "reel-a", 750L), "dwell threshold counts once");
        check(!counter.observe(youtube, "reel-a", 1500L), "same reel does not count twice");
        check(!counter.observe(youtube, "reel-a", 5000L), "long dwell still counts once");

        counter.onScroll(youtube, 100, 1000);
        check(!counter.observe(youtube, "reel-a", 5100L), "small scroll does not re-count");
        check(!counter.observe(youtube, "reel-a", 5850L), "small scroll keeps the epoch counted");

        counter.onScroll(youtube, 600, 1000);
        check(!counter.observe(youtube, "reel-a", 5900L), "page scroll requires a fresh dwell");
        check(counter.observe(youtube, "reel-a", 6650L), "dwell after page scroll counts");

        // Feedback scroll noise that never adds up to a page must not re-count.
        counter.onScroll(youtube, 100, 1000);
        check(!counter.observe(youtube, "reel-a", 6700L), "scroll noise below page threshold keeps the epoch");
        check(!counter.observe(youtube, "reel-a", 8000L), "already counted in this epoch");

        // Switching reel views also re-arms counting.
        check(!counter.observe(youtube, "reel-b", 8100L), "new reel starts dwell");
        check(counter.observe(youtube, "reel-b", 8850L), "new reel counts after dwell");

        // A different reel-capable app starts a fresh epoch.
        check(!counter.observe(tiktok, "reel-a", 9000L), "app change starts dwell");
        check(counter.observe(tiktok, "reel-a", 9750L), "app change counts after dwell");

        counter.reset();
        check(!counter.hasPendingReel(), "reset clears pending state");
        check(!counter.observe(tiktok, "reel-a", 10_000L), "reset requires a fresh dwell");
        check(counter.observe(tiktok, "reel-a", 10_750L), "counts after reset and dwell");
    }
}
