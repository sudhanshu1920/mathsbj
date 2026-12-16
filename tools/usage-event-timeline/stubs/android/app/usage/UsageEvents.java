package android.app.usage;

/** Compile-time stub of the event cursor; tests build event lists directly instead. */
public class UsageEvents {
    public static class Event {
        public static final int NONE = 0;
        public static final int ACTIVITY_RESUMED = 1;
        public static final int ACTIVITY_PAUSED = 2;
        public static final int MOVE_TO_FOREGROUND = 3;
        public static final int MOVE_TO_BACKGROUND = 4;
        public static final int SCREEN_INTERACTIVE = 5;
        public static final int SCREEN_NON_INTERACTIVE = 6;
        public static final int KEYGUARD_SHOWN = 7;
        public static final int KEYGUARD_HIDDEN = 8;
        public static final int DEVICE_SHUTDOWN = 9;
        public static final int DEVICE_STARTUP = 10;

        public int getEventType() { return 0; }
        public long getTimeStamp() { return 0L; }
        public String getPackageName() { return null; }
        public String getClassName() { return null; }
    }

    public boolean hasNextEvent() { return false; }
    public boolean getNextEvent(Event event) { return false; }
}
