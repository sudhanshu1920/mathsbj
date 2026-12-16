package android.app.usage;

import java.util.Collections;
import java.util.List;

/** Compile-time stub; the tested day assembly never touches the manager directly. */
public class UsageStatsManager {
    public static final int INTERVAL_DAILY = 0;

    public List<UsageStats> queryUsageStats(int interval, long start, long end) {
        return Collections.emptyList();
    }

    public UsageEvents queryEvents(long begin, long end) { return new UsageEvents(); }
}
