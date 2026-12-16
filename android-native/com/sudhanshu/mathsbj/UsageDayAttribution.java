package com.sudhanshu.mathsbj;

/**
 * Picks the local-only source that can describe one local calendar day.
 *
 * <p>{@code UsageStatsManager.queryUsageStats(INTERVAL_DAILY)} does not return buckets aligned to
 * local midnight. The system rolls a daily interval over on the first usage event that arrives
 * after the previous 24-hour interval expired
 * ({@code UserUsageStatsService.rolloverStats()} -> {@code loadActiveStats()}), so a "daily" row
 * can begin at 07:13 and cover 07:13 through 07:13 the next morning. A row that is still open can
 * therefore hold today's real usage while reporting yesterday's first timestamp. Classifying rows
 * by {@code getFirstTimeStamp()} alone drops that usage (the widget showed 0 for the whole
 * morning) and rejecting rows whose {@code getLastTimeStamp()} crosses midnight threw away late
 * night usage as well.
 *
 * <p>{@code UsageEvents} are timestamped exactly, so the event timeline is authoritative for every
 * day whose event file still exists. Android keeps event history in whole daily files, so a day
 * with any retained event still has its complete history. Daily aggregates stay as a conservative
 * fallback for days whose event file has already been pruned; that fallback may only be trusted for
 * one local date when the row itself is fully contained in it.
 */
final class UsageDayAttribution {
    enum Source { EVENT_TIMELINE, USAGE_STATS_BUCKET }

    static final class Decision {
        final Source source;
        final boolean completeDeviceDay;

        Decision(Source source, boolean completeDeviceDay) {
            this.source = source;
            this.completeDeviceDay = completeDeviceDay;
        }
    }

    private UsageDayAttribution() {}

    static Decision decide(
        boolean eventsAvailable,
        boolean hasEventsInDay,
        boolean withinEventHistoryWindow,
        boolean bucketFallbackHasUsage
    ) {
        // Any retained event makes the day exact. A day that retains no event at all may have lost
        // its whole daily file, so prefer the aggregate when it still remembers usage there.
        boolean useEventTimeline = eventsAvailable && (hasEventsInDay || !bucketFallbackHasUsage);
        // A device total is complete when the timeline established it from this day's own events,
        // or when the day still sits inside the guaranteed retention window, where an empty
        // timeline proves there was no usage to count.
        boolean completeDeviceDay = useEventTimeline
            && (hasEventsInDay || withinEventHistoryWindow);
        return new Decision(
            useEventTimeline ? Source.EVENT_TIMELINE : Source.USAGE_STATS_BUCKET,
            completeDeviceDay
        );
    }
}
