package com.sudhanshu.mathsbj;

import android.accessibilityservice.AccessibilityService;
import android.accessibilityservice.AccessibilityServiceInfo;
import android.graphics.Rect;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.util.SparseArray;
import android.util.Log;
import android.view.accessibility.AccessibilityEvent;
import android.view.accessibility.AccessibilityNodeInfo;
import android.view.accessibility.AccessibilityWindowInfo;

import java.util.ArrayDeque;
import java.util.ArrayList;
import java.util.Collections;
import java.util.Deque;
import java.util.List;
import java.util.Locale;

public final class StudyModeAccessibilityService extends AccessibilityService {
    private static final long RESCAN_INTERVAL_MS = 1200L;
    private static final long IDLE_RESCAN_INTERVAL_MS = 15_000L;
    private static final long EVENT_RESCAN_DELAY_MS = 100L;
    private static final long EVENT_SCAN_MIN_INTERVAL_MS = 350L;

    // Reel counting visits a bounded slice of the active window tree. It reads
    // only view ids, class names, bounds and visibility - never text,
    // content descriptions, messages, passwords or screen content.
    private static final int MAX_REEL_TRAVERSAL_NODES = 600;
    private static final int MAX_REEL_TRAVERSAL_DEPTH = 40;
    private static final int REEL_FULLSCREEN_WIDTH_PERCENT = 80;
    private static final int REEL_FULLSCREEN_HEIGHT_PERCENT = 70;

    private final StudyModeReelCounter reelCounter = new StudyModeReelCounter();

    // Retries are driven only by the user-enabled, system-bound Accessibility
    // lifecycle and its app-window events. Backoff never suppresses blocked-app
    // detection or popup requests.
    private static final long[] FOCUS_SERVICE_RECOVERY_BACKOFF_MS = {
        1500L, 3000L, 6000L, 15_000L, 30_000L
    };
    private static final String LOG_TAG = "MathMasterStudyMode";
    private long nextFocusServiceRecoveryElapsedMs = 0L;
    private int focusServiceRecoveryAttempt = 0;
    private boolean lastWindowSnapshotReady = false;
    private String lastReelScrollPackage;
    private int lastReelScrollY = 0;

    private final Handler handler = new Handler(Looper.getMainLooper());
    private boolean eventScanQueued = false;
    private long lastEventScanElapsedMs = 0L;

    private final Runnable eventScanRunnable = new Runnable() {
        @Override
        public void run() {
            eventScanQueued = false;
            lastEventScanElapsedMs = SystemClock.elapsedRealtime();
            scanAccessibleWindows();
            scanReelDwell();
        }
    };

    private final Runnable scanRunnable = new Runnable() {
        @Override
        public void run() {
            recoverFocusServiceIfNeeded("periodic_health_check");
            scanAccessibleWindows();
            scanReelDwell();
            long nextDelayMs = RESCAN_INTERVAL_MS;
            try {
                if (!StudyModeManager.hasAccessibilityDisclosureConsent(StudyModeAccessibilityService.this)
                    || (!StudyModeManager.shouldEnforceNow(StudyModeAccessibilityService.this)
                        && !StudyModeManager.isReelCountingRequired(StudyModeAccessibilityService.this))) {
                    // The service remains bound by Android, but avoid continuous
                    // window enumeration when the user has not consented or no
                    // Study Mode schedule/session is actively enforcing.
                    nextDelayMs = IDLE_RESCAN_INTERVAL_MS;
                }
            } catch (RuntimeException unavailableState) {
                nextDelayMs = IDLE_RESCAN_INTERVAL_MS;
            }
            handler.postDelayed(this, nextDelayMs);
        }
    };

    @Override
    protected void onServiceConnected() {
        super.onServiceConnected();
        AccessibilityServiceInfo info = getServiceInfo();
        if (info != null) {
            info.flags |= AccessibilityServiceInfo.FLAG_RETRIEVE_INTERACTIVE_WINDOWS
                | AccessibilityServiceInfo.FLAG_INCLUDE_NOT_IMPORTANT_VIEWS
                | AccessibilityServiceInfo.FLAG_REPORT_VIEW_IDS;
            info.eventTypes |= AccessibilityEvent.TYPE_WINDOWS_CHANGED
                | AccessibilityEvent.TYPE_WINDOW_STATE_CHANGED
                | AccessibilityEvent.TYPE_VIEW_FOCUSED
                | AccessibilityEvent.TYPE_VIEW_SCROLLED;
            setServiceInfo(info);
        }
        StudyModeWindowRegistry.markConnected();
        StudyModeManager.logStudyModeDiagnostic(this, "ACCESSIBILITY_CONNECTED", "system_bound_service_connected");
        // Android can reconnect an enabled AccessibilityService after the app
        // process was reclaimed. Reconcile the durable session before scanning.
        recoverFocusServiceIfNeeded("service_connected");
        scheduleScan(0L);
    }

    @Override
    public void onAccessibilityEvent(AccessibilityEvent event) {
        if (event == null || !StudyModeManager.hasAccessibilityDisclosureConsent(this)) return;

        CharSequence eventPackage = event.getPackageName();
        if (eventPackage != null) {
            // Keep only package/window metadata; never inspect the event source or
            // read text, messages, passwords, screenshots, or gestures.
            StudyModeWindowRegistry.recordAccessibilityEvent(
                eventPackage.toString(), event.getEventType(), event.getWindowId());
            if (event.getEventType() == AccessibilityEvent.TYPE_VIEW_SCROLLED
                && StudyModeReelPolicy.isReelCapablePackage(eventPackage.toString())
                && StudyModeManager.isReelCountingRequired(this)) {
                // Scroll deltas drive reel page changes; no node content is read.
                int deltaY = Build.VERSION.SDK_INT >= Build.VERSION_CODES.P
                    ? event.getScrollDeltaY() : 0;
                if (deltaY == 0) {
                    // Pre-28 fallback: use the absolute scroll position delta.
                    int scrollY = event.getScrollY();
                    if (eventPackage.toString().equals(lastReelScrollPackage)) {
                        deltaY = Math.abs(scrollY - lastReelScrollY);
                    }
                    lastReelScrollPackage = eventPackage.toString();
                    lastReelScrollY = scrollY;
                }
                if (deltaY != 0) {
                    reelCounter.onScroll(eventPackage.toString(), deltaY,
                        getResources().getDisplayMetrics().heightPixels);
                }
            }
        }

        // If Cleaner/recents cleanup removed the monitor while this system-bound
        // service survived, restore it from the persisted session before waking it.
        recoverFocusServiceIfNeeded("accessibility_event");

        // Wake the already-running monitor immediately. Its bounded coalescing
        // prevents an Accessibility event burst from creating duplicate work.
        StudyModeFocusService.requestImmediateEvaluation();
        scheduleEventScan();
    }

    @Override
    public void onInterrupt() {
        StudyModeManager.logStudyModeDiagnostic(this, "ACCESSIBILITY_INTERRUPTED", "system_interrupt_callback");
        // Interrupt does not necessarily mean the service was unbound. Keep the
        // registry connected and resume polling after invalidating the stale view.
        StudyModeWindowRegistry.invalidateSnapshot();
        reelCounter.reset();
        handler.removeCallbacks(eventScanRunnable);
        eventScanQueued = false;
        scheduleScan(RESCAN_INTERVAL_MS);
    }

    @Override
    public boolean onUnbind(android.content.Intent intent) {
        StudyModeManager.logStudyModeDiagnostic(this, "ACCESSIBILITY_DISCONNECTED", "service_unbound");
        handler.removeCallbacks(scanRunnable);
        handler.removeCallbacks(eventScanRunnable);
        eventScanQueued = false;
        StudyModeWindowRegistry.clear();
        reelCounter.reset();
        return super.onUnbind(intent);
    }

    @Override
    public void onDestroy() {
        StudyModeManager.logStudyModeDiagnostic(this, "ACCESSIBILITY_DESTROYED", "service_destroyed");
        handler.removeCallbacksAndMessages(null);
        eventScanQueued = false;
        StudyModeWindowRegistry.clear();
        reelCounter.reset();
        super.onDestroy();
    }

    /**
     * Reconcile the durable Study Mode session when Android reconnects this
     * system-bound service or reports a window event. The cooldown prevents an
     * event burst from repeatedly starting the foreground service.
     */
    private void recoverFocusServiceIfNeeded(String reason) {
        if (!StudyModeManager.hasAccessibilityDisclosureConsent(this)
            || !StudyModeManager.shouldEnforceNow(this)) {
            focusServiceRecoveryAttempt = 0;
            nextFocusServiceRecoveryElapsedMs = 0L;
            return;
        }

        if (StudyModeFocusService.isMonitoringHealthy()) {
            if (focusServiceRecoveryAttempt > 0) {
                StudyModeManager.logStudyModeDiagnostic(this, "PROCESS_RECOVERY_SUCCESS",
                    reason + "_monitor_heartbeat_restored");
            }
            focusServiceRecoveryAttempt = 0;
            nextFocusServiceRecoveryElapsedMs = 0L;
            return;
        }

        long now = SystemClock.elapsedRealtime();
        if (now < nextFocusServiceRecoveryElapsedMs) return;
        long[] retrySchedule = FOCUS_SERVICE_RECOVERY_BACKOFF_MS;
        int backoffIndex = Math.min(focusServiceRecoveryAttempt, retrySchedule.length - 1);
        long retryDelayMs = retrySchedule[backoffIndex];
        focusServiceRecoveryAttempt = Math.min(focusServiceRecoveryAttempt + 1, retrySchedule.length - 1);
        nextFocusServiceRecoveryElapsedMs = now + retryDelayMs;

        StudyModeManager.logStudyModeDiagnostic(this, "PROCESS_RECOVERY_STARTED",
            reason + "_attempt_" + focusServiceRecoveryAttempt);

        try {
            if (StudyModeFocusService.isRunning() && !StudyModeFocusService.isStopping()) {
                // Recreate a dead/stalled monitor thread inside the existing FGS.
                // Do not start a second foreground service while one is still alive.
                boolean accepted = StudyModeFocusService.requestMonitorRecovery(reason);
                if (accepted) {
                    StudyModeManager.logStudyModeDiagnostic(this, "PROCESS_RECOVERY_STARTED",
                        reason + "_monitor_thread_recreated_or_initializing");
                } else {
                    StudyModeManager.setServiceState(this, "monitoring_unavailable");
                    StudyModeManager.logStudyModeDiagnostic(this, "PROCESS_RECOVERY_FAILED",
                        reason + "_monitor_recovery_rejected");
                }
                return;
            }

            if (StudyModeFocusService.isStarting()) {
                // The Android service start has been accepted; wait for its first
                // heartbeat instead of issuing a duplicate start.
                return;
            }

            // Never invoke reconcile() here: this callback runs in the background,
            // where startForegroundService() can be rejected on Android 12+.
            // The manager schedules one deduplicated exact-alarm callback, which is
            // the documented background FGS-start exemption for user-requested work.
            boolean recoveryScheduled = StudyModeManager.requestFocusServiceRecovery(this, reason);
            if (!recoveryScheduled) {
                StudyModeManager.logStudyModeDiagnostic(this, "PROCESS_RECOVERY_FAILED",
                    reason + "_exact_alarm_recovery_not_scheduled");
            }
        } catch (RuntimeException recoveryFailure) {
            StudyModeManager.setServiceState(this, "monitoring_unavailable");
            StudyModeManager.logStudyModeDiagnostic(this, "PROCESS_RECOVERY_FAILED",
                reason + "_" + recoveryFailure.getClass().getSimpleName());
        }
    }

    private void scheduleScan(long delayMs) {
        handler.removeCallbacks(scanRunnable);
        handler.postDelayed(scanRunnable, Math.max(0L, delayMs));
    }

    /**
     * Keep event-driven scans independent from the periodic safety scan.
     * Coalescing prevents repeated event callbacks from cancelling/reposting
     * the periodic task and starving all-window enumeration.
     */
    private void scheduleEventScan() {
        if (eventScanQueued) return;
        long now = SystemClock.elapsedRealtime();
        long elapsedSinceLastScan = lastEventScanElapsedMs == 0L
            ? EVENT_SCAN_MIN_INTERVAL_MS
            : now - lastEventScanElapsedMs;
        long throttleDelay = Math.max(0L, EVENT_SCAN_MIN_INTERVAL_MS - elapsedSinceLastScan);
        eventScanQueued = true;
        handler.postDelayed(eventScanRunnable, Math.max(EVENT_RESCAN_DELAY_MS, throttleDelay));
    }

    private void scanAccessibleWindows() {
        try {
            if (!StudyModeManager.hasAccessibilityDisclosureConsent(this)) {
                StudyModeWindowRegistry.publish(Collections.emptyList(), false);
                return;
            }
            if (!StudyModeManager.shouldEnforceNow(this)) {
                StudyModeWindowRegistry.publish(Collections.emptyList(), false);
                return;
            }
            WindowSnapshot snapshot = readVisibleApplicationWindows();
            StudyModeWindowRegistry.publish(snapshot.windows, snapshot.complete);
            if (snapshot.complete && !lastWindowSnapshotReady) {
                StudyModeManager.logStudyModeDiagnostic(this, "WINDOW_SCAN_READY", "complete_interactive_window_snapshot");
            }
            lastWindowSnapshotReady = snapshot.complete;
        } catch (RuntimeException unavailableSnapshot) {
            StudyModeWindowRegistry.invalidateSnapshot();
        }
    }

    private WindowSnapshot readVisibleApplicationWindows() {
        List<AccessibilityWindowInfo> allWindows = new ArrayList<>();
        boolean complete = true;
        try {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
                SparseArray<List<AccessibilityWindowInfo>> byDisplay = getWindowsOnAllDisplays();
                if (byDisplay == null || byDisplay.size() == 0) {
                    complete = false;
                } else {
                    for (int displayIndex = 0; displayIndex < byDisplay.size(); displayIndex++) {
                        List<AccessibilityWindowInfo> displayWindows = byDisplay.valueAt(displayIndex);
                        if (displayWindows == null) {
                            complete = false;
                            continue;
                        }
                        allWindows.addAll(displayWindows);
                    }
                }
            } else {
                List<AccessibilityWindowInfo> defaultDisplayWindows = getWindows();
                if (defaultDisplayWindows == null || defaultDisplayWindows.isEmpty()) {
                    complete = false;
                } else {
                    allWindows.addAll(defaultDisplayWindows);
                }
            }
        } catch (RuntimeException unavailableWindowList) {
            return new WindowSnapshot(Collections.emptyList(), false);
        }

        List<StudyModeWindowRegistry.WindowRecord> records = new ArrayList<>();
        boolean hasApplicationWindow = false;
        for (AccessibilityWindowInfo window : allWindows) {
            if (window == null) {
                complete = false;
                continue;
            }
            try {
                // System, input-method and overlay windows are deliberately excluded.
                if (window.getType() != AccessibilityWindowInfo.TYPE_APPLICATION) continue;
                hasApplicationWindow = true;

                AccessibilityNodeInfo root = null;
                String packageName = null;
                try {
                    root = window.getRoot();
                    if (root != null) {
                        CharSequence value = root.getPackageName();
                        if (value != null) packageName = value.toString();
                    }
                } finally {
                    if (root != null) root.recycle();
                }

                if (packageName == null || packageName.isEmpty()) {
                    complete = false;
                    continue;
                }
                int displayId = Build.VERSION.SDK_INT >= Build.VERSION_CODES.R
                    ? window.getDisplayId() : android.view.Display.DEFAULT_DISPLAY;
                records.add(new StudyModeWindowRegistry.WindowRecord(
                    packageName, window.isFocused(), window.getId(), displayId));
            } catch (RuntimeException inaccessibleWindow) {
                // A single unreadable app window makes the whole view snapshot incomplete.
                complete = false;
            } finally {
                window.recycle();
            }
        }
        complete = complete && hasApplicationWindow && !records.isEmpty();
        return new WindowSnapshot(records, complete);
    }

    /**
     * Counts at most one reel per dwell epoch inside the app currently in the
     * foreground. The traversal is bounded and reads structural metadata only.
     */
    private void scanReelDwell() {
        AccessibilityNodeInfo root = null;
        try {
            if (!StudyModeManager.hasAccessibilityDisclosureConsent(this)
                || !StudyModeManager.isReelCountingRequired(this)) {
                reelCounter.reset();
                return;
            }
            root = getRootInActiveWindow();
            if (root == null) return;
            CharSequence rootPackage = root.getPackageName();
            String packageName = rootPackage == null ? null : rootPackage.toString();
            if (!StudyModeReelPolicy.isReelCapablePackage(packageName)) {
                reelCounter.reset();
                return;
            }
            ReelSignal signal = findReelSignal(root, packageName);
            root = null; // the bounded traversal owns and recycles every visited node
            if (signal == null) {
                reelCounter.onReelExit(packageName);
                return;
            }
            long nowElapsedMs = SystemClock.elapsedRealtime();
            if (reelCounter.observe(packageName, signal.key, nowElapsedMs)) {
                StudyModeManager.recordReelCounted(this, packageName, System.currentTimeMillis());
            }
        } catch (RuntimeException unavailableTree) {
            reelCounter.reset();
        } finally {
            if (root != null) root.recycle();
        }
    }

    private ReelSignal findReelSignal(AccessibilityNodeInfo root, String packageName) {
        int screenWidth = getResources().getDisplayMetrics().widthPixels;
        int screenHeight = getResources().getDisplayMetrics().heightPixels;
        Deque<NodeDepth> queue = new ArrayDeque<>();
        queue.add(new NodeDepth(root, 0));
        int visited = 0;
        ReelSignal best = null;
        try {
            while (!queue.isEmpty() && visited < MAX_REEL_TRAVERSAL_NODES) {
                NodeDepth current = queue.poll();
                AccessibilityNodeInfo node = current.node;
                visited++;
                try {
                    if (node.isVisibleToUser()) {
                        Rect bounds = new Rect();
                        node.getBoundsInScreen(bounds);
                        String viewId = node.getViewIdResourceName();
                        CharSequence classNameValue = node.getClassName();
                        String className = classNameValue == null ? "" : classNameValue.toString();
                        if (isReelMarker(packageName, viewId, className, bounds, screenWidth, screenHeight)) {
                            int area = Math.max(0, bounds.width()) * Math.max(0, bounds.height());
                            if (best == null || area > best.area) {
                                best = new ReelSignal(buildReelKey(viewId), area);
                            }
                        }
                    }
                    if (current.depth < MAX_REEL_TRAVERSAL_DEPTH) {
                        int childCount = node.getChildCount();
                        for (int index = 0; index < childCount; index++) {
                            AccessibilityNodeInfo child = node.getChild(index);
                            if (child != null) queue.add(new NodeDepth(child, current.depth + 1));
                        }
                    }
                } finally {
                    node.recycle();
                }
            }
        } catch (RuntimeException partialTree) {
            // Windows change while traversing; the next bounded scan retries.
        } finally {
            while (!queue.isEmpty()) {
                AccessibilityNodeInfo pending = queue.poll().node;
                if (pending != null) pending.recycle();
            }
        }
        return best;
    }

    private static boolean isReelMarker(
        String packageName,
        String viewId,
        String className,
        Rect bounds,
        int screenWidth,
        int screenHeight
    ) {
        if (bounds == null || bounds.width() <= 0 || bounds.height() <= 0) return false;
        String id = viewId == null ? "" : viewId.toLowerCase(Locale.ROOT);
        if ("com.google.android.youtube".equals(packageName)) {
            if (id.endsWith(":id/reel_recycler")
                || id.endsWith(":id/reel_player_page_content")
                || id.endsWith(":id/reels_player")) {
                return true;
            }
            return id.endsWith(":id/watch_panel_scrim")
                && coversReelViewport(bounds, screenWidth, screenHeight);
        }
        int idIndex = id.indexOf(":id/");
        if (idIndex >= 0) {
            String name = id.substring(idIndex + 4);
            if (name.contains("reel") || name.contains("clips")
                || name.contains("spotlight") || name.contains("shorts")) {
                return true;
            }
        }
        // TikTok/trill are reels-first full-screen pagers. Every other supported
        // app requires an explicit reel/clips/spotlight marker to avoid treating
        // an ordinary feed as reels.
        boolean tiktok = "com.zhiliaoapp.musically".equals(packageName)
            || "com.ss.android.ugc.trill".equals(packageName);
        return tiktok
            && coversReelViewport(bounds, screenWidth, screenHeight)
            && (className.contains("ViewPager")
                || className.contains("RecyclerView")
                || className.contains("Pager"));
    }

    private static boolean coversReelViewport(Rect bounds, int screenWidth, int screenHeight) {
        return screenWidth > 0 && screenHeight > 0
            && bounds.width() * 100 >= screenWidth * REEL_FULLSCREEN_WIDTH_PERCENT
            && bounds.height() * 100 >= screenHeight * REEL_FULLSCREEN_HEIGHT_PERCENT;
    }

    private static String buildReelKey(String viewId) {
        return viewId == null || viewId.isEmpty() ? "structural" : viewId;
    }

    private static final class NodeDepth {
        final AccessibilityNodeInfo node;
        final int depth;

        NodeDepth(AccessibilityNodeInfo node, int depth) {
            this.node = node;
            this.depth = depth;
        }
    }

    private static final class ReelSignal {
        final String key;
        final int area;

        ReelSignal(String key, int area) {
            this.key = key;
            this.area = area;
        }
    }

    private static final class WindowSnapshot {
        final List<StudyModeWindowRegistry.WindowRecord> windows;
        final boolean complete;

        WindowSnapshot(List<StudyModeWindowRegistry.WindowRecord> windows, boolean complete) {
            this.windows = windows;
            this.complete = complete;
        }
    }
}
