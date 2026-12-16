package com.sudhanshu.mathsbj;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashMap;
import java.util.HashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;

/** Reconstructs non-overlapping, screen-interactive foreground time from UsageEvents. */
final class UsageEventTimeline {
    static final int ACTIVITY_RESUMED = 1;
    static final int ACTIVITY_PAUSED = 2;
    static final int MOVE_TO_FOREGROUND = 3;
    static final int MOVE_TO_BACKGROUND = 4;
    static final int SCREEN_INTERACTIVE = 5;
    static final int SCREEN_NON_INTERACTIVE = 6;
    static final int KEYGUARD_SHOWN = 7;
    static final int KEYGUARD_HIDDEN = 8;
    static final int DEVICE_SHUTDOWN = 9;
    static final int DEVICE_STARTUP = 10;

    static final class Event {
        final long timestamp;
        final String packageName;
        final String activityName;
        final int type;

        Event(long timestamp, String packageName, String activityName, int type) {
            this.timestamp = timestamp;
            this.packageName = packageName == null ? "" : packageName;
            this.activityName = activityName == null ? "" : activityName;
            this.type = type;
        }
    }

    /**
     * Android keeps daily usage files for 10 days
     * ({@code UsageStatsDatabase.prune()} deletes daily files older than ten days), and events live
     * in those files. Stay one day inside that retention and still cover the widget's widest
     * "Last 7 Days" window, so an eventless day can be trusted to be a genuinely unused day.
     */
    static final long EVENT_HISTORY_WINDOW_MILLIS = 8L * 24L * 60L * 60L * 1000L;

    static final class TimelineSummary {
        final long deviceTotalMillis;
        final Map<String, Long> appMillisByPackage = new HashMap<>();
        final Map<String, Long> lastUsedByPackage = new HashMap<>();

        TimelineSummary(long deviceTotalMillis) {
            this.deviceTotalMillis = deviceTotalMillis;
        }
    }

    private UsageEventTimeline() {}

    /** Android retains UsageEvents for only a few days; avoid presenting older partial event timelines as complete. */
    static boolean isWithinConservativeEventHistoryWindow(long eventStartMillis, long nowMillis) {
        return eventStartMillis >= 0L && eventStartMillis <= nowMillis
            && nowMillis - eventStartMillis <= EVENT_HISTORY_WINDOW_MILLIS;
    }

    /**
     * Whether the retained event list contains a state change inside this local day.
     *
     * UsageStatsManager stores events in whole daily files. A day that still has any event
     * therefore still has its complete event history; an eventless day is either genuinely
     * unused or its whole daily file has already been pruned.
     */
    static boolean hasEventBetween(List<Event> events, long startMillis, long endMillis) {
        if (events == null || startMillis >= endMillis) return false;
        for (Event event : events) {
            if (event == null) continue;
            if (event.timestamp >= startMillis && event.timestamp < endMillis) return true;
        }
        return false;
    }

    static long measure(List<Event> source, long startMillis, long endMillis, String excludedPackage) {
        return measureSummary(source, startMillis, endMillis, excludedPackage).deviceTotalMillis;
    }

    static TimelineSummary measureSummary(
        List<Event> source,
        long startMillis,
        long endMillis,
        String excludedPackage
    ) {
        if (source == null || startMillis >= endMillis) return new TimelineSummary(0L);
        List<Event> events = new ArrayList<>(source);
        Collections.sort(events, Comparator.comparingLong(event -> event.timestamp));

        TimelineState state = new TimelineState();
        Set<String> activePackages = new HashSet<>();
        Map<String, Long> appMillisByPackage = new HashMap<>();
        Map<String, Long> lastUsedByPackage = new HashMap<>();
        long cursor = events.isEmpty() ? startMillis : Math.min(startMillis, events.get(0).timestamp);
        long total = 0L;

        for (Event event : events) {
            long timestamp = Math.max(cursor, event.timestamp);
            if (timestamp > cursor) {
                total += accrueEligibleForeground(
                    Math.max(startMillis, cursor),
                    Math.min(endMillis, timestamp),
                    state,
                    excludedPackage,
                    activePackages,
                    appMillisByPackage,
                    lastUsedByPackage
                );
            }
            cursor = timestamp;
            if (event.timestamp >= endMillis) break;
            state.apply(event);
        }

        if (endMillis > cursor) {
            total += accrueEligibleForeground(
                Math.max(startMillis, cursor),
                endMillis,
                state,
                excludedPackage,
                activePackages,
                appMillisByPackage,
                lastUsedByPackage
            );
        }
        TimelineSummary summary = new TimelineSummary(Math.max(0L, total));
        summary.appMillisByPackage.putAll(appMillisByPackage);
        summary.lastUsedByPackage.putAll(lastUsedByPackage);
        return summary;
    }

    private static final class TimelineState {
        final Map<String, Set<String>> activitiesByPackage = new HashMap<>();
        final Set<String> legacyForegroundPackages = new HashSet<>();
        boolean screenInteractive = true;
        boolean keyguardShown = false;

        void apply(Event event) {
            if (event.type == SCREEN_INTERACTIVE) {
                screenInteractive = true;
            } else if (event.type == DEVICE_STARTUP) {
                screenInteractive = true;
                activitiesByPackage.clear();
                legacyForegroundPackages.clear();
            } else if (event.type == SCREEN_NON_INTERACTIVE || event.type == DEVICE_SHUTDOWN) {
                screenInteractive = false;
                activitiesByPackage.clear();
                legacyForegroundPackages.clear();
            } else if (event.type == KEYGUARD_SHOWN) {
                keyguardShown = true;
                activitiesByPackage.clear();
                legacyForegroundPackages.clear();
            } else if (event.type == KEYGUARD_HIDDEN) {
                keyguardShown = false;
            } else {
                UsageEventTimeline.apply(event, activitiesByPackage, legacyForegroundPackages);
            }
        }
    }

    private static void apply(
        Event event,
        Map<String, Set<String>> activitiesByPackage,
        Set<String> legacyForegroundPackages
    ) {
        if (event.packageName.isEmpty()) return;
        if (event.type == ACTIVITY_RESUMED) {
            Set<String> activities = activitiesByPackage.get(event.packageName);
            if (activities == null) {
                activities = new HashSet<>();
                activitiesByPackage.put(event.packageName, activities);
            }
            activities.add(activityKey(event));
        } else if (event.type == ACTIVITY_PAUSED) {
            Set<String> activities = activitiesByPackage.get(event.packageName);
            if (activities == null) return;
            if (event.activityName.isEmpty()) activities.clear();
            else activities.remove(activityKey(event));
            if (activities.isEmpty()) activitiesByPackage.remove(event.packageName);
        } else if (event.type == MOVE_TO_FOREGROUND) {
            legacyForegroundPackages.add(event.packageName);
        } else if (event.type == MOVE_TO_BACKGROUND) {
            legacyForegroundPackages.remove(event.packageName);
            activitiesByPackage.remove(event.packageName);
        }
    }

    private static String activityKey(Event event) {
        return event.activityName.isEmpty() ? "\u0000" : event.activityName;
    }

    private static long accrueEligibleForeground(
        long intervalStart,
        long intervalEnd,
        TimelineState state,
        String excludedPackage,
        Set<String> activePackages,
        Map<String, Long> appMillisByPackage,
        Map<String, Long> lastUsedByPackage
    ) {
        if (intervalEnd <= intervalStart || !state.screenInteractive || state.keyguardShown) return 0L;
        activePackages.clear();
        for (Map.Entry<String, Set<String>> entry : state.activitiesByPackage.entrySet()) {
            String pkg = entry.getKey();
            if (!entry.getValue().isEmpty() && !pkg.equals(excludedPackage)) {
                activePackages.add(pkg);
            }
        }
        for (String pkg : state.legacyForegroundPackages) {
            if (!pkg.equals(excludedPackage)) {
                activePackages.add(pkg);
            }
        }
        if (activePackages.isEmpty()) return 0L;
        long delta = intervalEnd - intervalStart;
        for (String pkg : activePackages) {
            appMillisByPackage.merge(pkg, delta, Long::sum);
            Long previousLastUsed = lastUsedByPackage.get(pkg);
            if (previousLastUsed == null || intervalEnd > previousLastUsed) {
                lastUsedByPackage.put(pkg, intervalEnd);
            }
        }
        return delta;
    }
}
