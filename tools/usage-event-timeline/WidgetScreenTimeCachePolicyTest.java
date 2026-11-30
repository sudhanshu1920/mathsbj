package com.sudhanshu.mathsbj;

public final class WidgetScreenTimeCachePolicyTest {
    public static void main(String[] args) {
        acceptsFreshSnapshot();
        acceptsSnapshotJustBeforeExpiry();
        expiresAtExactTtlBoundary();
        rejectsMissingOrInvalidTimestamp();
        rejectsClockRollbackAndInvalidTtl();
        System.out.println("Widget cache policy: 5 scenarios passed");
    }

    private static void acceptsFreshSnapshot() {
        truth(WidgetScreenTimeCachePolicy.isFresh(1_000L, 1_001L, 120_000L));
    }

    private static void acceptsSnapshotJustBeforeExpiry() {
        truth(WidgetScreenTimeCachePolicy.isFresh(1_000L, 120_999L, 120_000L));
    }

    private static void expiresAtExactTtlBoundary() {
        truth(!WidgetScreenTimeCachePolicy.isFresh(1_000L, 121_000L, 120_000L));
    }

    private static void rejectsMissingOrInvalidTimestamp() {
        truth(!WidgetScreenTimeCachePolicy.isFresh(0L, 1L, 120_000L));
        truth(!WidgetScreenTimeCachePolicy.isFresh(-1L, 1L, 120_000L));
    }

    private static void rejectsClockRollbackAndInvalidTtl() {
        truth(!WidgetScreenTimeCachePolicy.isFresh(2_000L, 1_999L, 120_000L));
        truth(!WidgetScreenTimeCachePolicy.isFresh(1_000L, 1_001L, 0L));
    }

    private static void truth(boolean value) {
        if (!value) throw new AssertionError("Expected true");
    }
}
