package com.sudhanshu.mathsbj;

public final class UsageDayAttributionTest {
    public static void main(String[] args) {
        prefersExactEventsWheneverTheDayStillHasAny();
        trustsAnEmptyTimelineInsideTheRetentionWindow();
        fallsBackToTheAggregateWhenTheEventFileIsGone();
        doesNotClaimCompletenessWithoutEventsOrRetention();
        fallsBackWhenTheEventSourceIsUnavailable();
        keepsADayWithEventsCompleteOutsideTheWindow();
        neverReportsACompleteDayFromAnAggregate();
        System.out.println("Usage day attribution: 7 scenarios passed");
    }

    private static void prefersExactEventsWheneverTheDayStillHasAny() {
        UsageDayAttribution.Decision decision = UsageDayAttribution.decide(true, true, false, true);
        same(UsageDayAttribution.Source.EVENT_TIMELINE, decision.source);
        truth(decision.completeDeviceDay);
    }

    private static void trustsAnEmptyTimelineInsideTheRetentionWindow() {
        UsageDayAttribution.Decision decision = UsageDayAttribution.decide(true, false, true, false);
        same(UsageDayAttribution.Source.EVENT_TIMELINE, decision.source);
        truth(decision.completeDeviceDay);
    }

    private static void fallsBackToTheAggregateWhenTheEventFileIsGone() {
        UsageDayAttribution.Decision decision = UsageDayAttribution.decide(true, false, false, true);
        same(UsageDayAttribution.Source.USAGE_STATS_BUCKET, decision.source);
        truth(!decision.completeDeviceDay);
    }

    private static void doesNotClaimCompletenessWithoutEventsOrRetention() {
        UsageDayAttribution.Decision decision = UsageDayAttribution.decide(true, false, false, false);
        same(UsageDayAttribution.Source.EVENT_TIMELINE, decision.source);
        truth(!decision.completeDeviceDay);
    }

    private static void fallsBackWhenTheEventSourceIsUnavailable() {
        UsageDayAttribution.Decision decision = UsageDayAttribution.decide(false, false, true, true);
        same(UsageDayAttribution.Source.USAGE_STATS_BUCKET, decision.source);
        truth(!decision.completeDeviceDay);
    }

    private static void keepsADayWithEventsCompleteOutsideTheWindow() {
        UsageDayAttribution.Decision decision = UsageDayAttribution.decide(true, true, false, false);
        same(UsageDayAttribution.Source.EVENT_TIMELINE, decision.source);
        truth(decision.completeDeviceDay);
    }

    private static void neverReportsACompleteDayFromAnAggregate() {
        UsageDayAttribution.Decision decision = UsageDayAttribution.decide(false, true, true, false);
        same(UsageDayAttribution.Source.USAGE_STATS_BUCKET, decision.source);
        truth(!decision.completeDeviceDay);
    }

    private static void same(Object expected, Object actual) {
        if (expected != actual) {
            throw new AssertionError("Expected " + expected + " but was " + actual);
        }
    }

    private static void truth(boolean value) {
        if (!value) throw new AssertionError("Expected true");
    }
}
