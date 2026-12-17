package com.sudhanshu.mathsbj;

import android.animation.ValueAnimator;
import android.content.Context;
import android.content.Intent;
import android.graphics.Canvas;
import android.graphics.Rect;
import android.graphics.RectF;
import android.graphics.ColorFilter;
import android.graphics.drawable.Drawable;
import android.graphics.Color;
import android.graphics.Paint;
import android.graphics.Path;
import android.graphics.PixelFormat;
import android.graphics.drawable.GradientDrawable;
import android.view.animation.PathInterpolator;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import android.text.TextUtils;
import android.view.Choreographer;
import android.view.Gravity;
import android.view.MotionEvent;
import android.view.View;
import android.view.ViewGroup;
import android.view.ViewConfiguration;
import android.view.WindowInsets;
import android.view.WindowManager;
import android.view.animation.LinearInterpolator;
import android.view.WindowMetrics;
import android.content.res.Configuration;
import android.widget.Button;
import android.widget.FrameLayout;
import android.widget.LinearLayout;
import android.widget.ScrollView;
import android.widget.TextView;

import org.json.JSONArray;
import org.json.JSONObject;

import java.text.DateFormat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.IdentityHashMap;
import java.util.Locale;
import java.util.Map;

final class FloatingClockOverlay {
    private static final long COLLAPSE_DELAY_MS = 5000L;

    /** Semantic vector identifiers shared by compact and expanded overlay controls. */
    private enum OverlayIcon {
        STOPWATCH, HOURGLASS, HOME, CLOSE, PLAY, STOP, PAUSE, RESET, DOCK, LOCK, UNLOCK
    }
    private final FloatingClockService service;
    private final Context context;
    private final FloatingClockEngine engine;
    private final WindowManager windowManager;
    private final Handler handler = new Handler(Looper.getMainLooper());
    private final int touchSlop;
    private FrameLayout root;
    private LinearLayout cardContainer;
    private LinearLayout panel;
    private ScrollView panelScroll;
    private FrameLayout header;
    private LinearLayout compactRow;
    private UnconstrainedCompactHost compactHost;
    private View expandedBalanceSpacer;
    private TextView value;
    private TextView date;
    private OverlayIconView modeIcon;
    private OverlayIcon modeIconType;
    private OverlayIconView timerAction;
    private OverlayIcon timerActionType;
    private TextView expandedTime;
    private FrameLayout expandedTimeContainer;
    private FrameLayout expandedTimeCapsule;
    private WaveformView waveformLeft;
    private WaveformView waveformRight;
    private WindowManager.LayoutParams params;
    private boolean attached;
    private boolean dismissing;
    private boolean expanded;
    private float downX;
    private float downY;
    private int downLeft;
    private int downTop;
    private boolean dragging;
    private boolean dragEnabled;
    private boolean downOnTimerAction;
    private boolean pinching;
    private boolean suppressTapAfterPinch;
    private float pinchStartDistance;
    private int pinchStartSizePct;
    private int pinchSizePct;
    private String panelMode = "";
    private boolean panelRunning;
    private boolean panelLocked;
    private boolean panelSnapToEdge;
    private boolean panelBuilt;
    private boolean panelActive;
    private String panelTargetMode = "";
    private OverlayIconButton panelTimerModeBtn;
    private OverlayIconButton panelCountdownModeBtn;
    private OverlayIconButton panelHomeBtn;
    private OverlayIconButton panelCloseBtn;
    private OverlayIconButton panelToggleBtn;
    private OverlayIconButton panelResetBtn;
    private OverlayIconButton panelSnapBtn;
    private OverlayIconButton panelLockBtn;
    private OverlayIconView panelTimerModeGlyph;
    private OverlayIconView panelCountdownModeGlyph;
    private OverlayIconView panelToggleGlyph;
    private OverlayIconView panelLockGlyph;
    private ValueAnimator morphAnimator;
    private boolean morphInProgress;
    private boolean cancellingMorphForReversal;
    private boolean morphActiveLayer;
    private int morphCurrentWidth;
    private int morphCurrentHeight;
    private int morphCurrentHeaderHeight;
    private int morphCurrentVisualX;
    private int morphCurrentVisualY;
    private float morphCurrentCornerRadius;
    private float morphCurrentDigitSize;
    private float morphCurrentPanelAlpha;
    private float morphCurrentHeaderAlpha = 1f;
    private float morphCurrentDigitOffsetX;
    private float morphCurrentDigitOffsetY;
    private float morphCurrentLogoAlpha = 1f;
    private float morphCurrentLogoOffsetX;
    private float morphCurrentLogoOffsetY;
    private float morphCurrentLogoWidth;
    private float morphCurrentLogoHeight;
    private float morphCurrentLogoGap;
    private float morphCurrentSpacerWidth;
    private float morphCurrentButtonWidth;
    private float morphCurrentButtonHeight;
    private float morphCurrentLogoScale = 1f;
    private float morphCurrentButtonScale = 1f;
    private float morphCurrentBtnOffsetX;
    private float morphCurrentBtnOffsetY;
    private int morphCurrentBgAlpha = 255;
    private float lastMorphAppliedTextSize = -1f;
    private ValueAnimator logoFlipAnimator;
    private boolean logoHidePending;
    private int appliedLogoVisibility = -1;
    private boolean reducedMotion;
    private boolean screenInteractive = true;
    private boolean flashing;
    private int appliedSizePct = -1;
    private float appliedExpandedScale = -1f;
    private float appliedPanelMetricsScale = -1f;
    private int appliedExpandedWidth = -1;
    private int compactDigitSizePct = 100;
    private int appliedCompactDigitSizePct = -1;
    private int appliedCompactBaseSizePct = -1;
    private boolean appliedDigitExpandedState;
    private int appliedCompactLogoSizePct = -1;
    private int appliedCompactButtonSizePct = -1;
    private int appliedCompactWidthDp = -1;
    private int appliedCompactHeightDp = -1;
    private int appliedCornerRadiusDp = -1;
    private float appliedButtonStyleScale = -1f;
    private int appliedCompactLogoOffsetX = Integer.MIN_VALUE;
    private int appliedCompactLogoOffsetY = Integer.MIN_VALUE;
    private int appliedCompactButtonOffsetX = Integer.MIN_VALUE;
    private int appliedCompactButtonOffsetY = Integer.MIN_VALUE;
    private int appliedCompactDigitOffsetX = Integer.MIN_VALUE;
    private int appliedCompactDigitOffsetY = Integer.MIN_VALUE;
    private boolean appliedCompactDigitMode;
    private int lastCustomHeaderWidth = -1;
    private int lastCustomHeaderHeight = -1;
    private float appliedDigitTransX = Float.NaN;
    private float appliedDigitTransY = Float.NaN;
    private float lastAppliedCompactAlpha = -1f;
    private int lastAppliedBgAlpha = -1;
    private final Map<View, ViewMetrics> baseMetrics = new IdentityHashMap<>();
    private int snapStartX;
    private int snapStartY;
    private long snapStartAt;
    private boolean snapScheduled;
    private final PathInterpolator snapInterpolator = new PathInterpolator(0.22f, 1f, 0.36f, 1f);
    private final PathInterpolator morphInterpolator = new PathInterpolator(0.4f, 0f, 0.2f, 1f);
    private final PathInterpolator exitInterpolator = new PathInterpolator(0.4f, 0f, 1f, 1f);
    private int snapEndX;
    private int snapEndY;
    private int lastWindowWidth = Integer.MIN_VALUE;
    private int lastWindowHeight = Integer.MIN_VALUE;
    private int lastWindowX = Integer.MIN_VALUE;
    private int lastWindowY = Integer.MIN_VALUE;
    private int preExpandCenterX;
    private int preExpandCenterY;
    private boolean hasPreExpandAnchor;
    private String appliedTheme;
    private int appliedNightMode = -1;
    private final Runnable collapse = () -> setExpanded(false);
    private final Runnable clearFlash = this::runClearFlash;
    private void runClearFlash() {
        flashing = false;
        if (!attached || cardContainer == null) return;
        JSONObject settings = engine.getSettings();
        cardContainer.setBackground(background(false, settings));
        lastAppliedBgAlpha = -1;
        applyCompactOpacity(settings);
    }
    private final Runnable snapFrame = new Runnable() {
        @Override public void run() {
            if (!attached || dismissing || morphInProgress || dragging) return;
            float t = Math.min(1f, (SystemClock.uptimeMillis() - snapStartAt) / 260f);
            float eased = snapInterpolator.getInterpolation(t);
            params.x = Math.round(snapStartX + (snapEndX - snapStartX) * eased);
            params.y = Math.round(snapStartY + (snapEndY - snapStartY) * eased);
            updateLayout();
            if (expanded) { preExpandCenterX=params.x+params.width/2; preExpandCenterY=params.y+params.height/2; }
            if (t < 1f) scheduleSnapFrame();
            else savePosition();
        }
    };
    private final Choreographer.FrameCallback snapFrameCallback = frameTimeNanos -> {
        snapScheduled = false;
        snapFrame.run();
    };

    private static final class ViewMetrics {
        int width;
        int height;
        final int paddingLeft;
        final int paddingTop;
        final int paddingRight;
        final int paddingBottom;
        final int marginLeft;
        final int marginTop;
        final int marginRight;
        final int marginBottom;
        final float textSize;

        ViewMetrics(View view) {
            ViewGroup.LayoutParams layout = view.getLayoutParams();
            width = layout == null ? 0 : layout.width;
            height = layout == null ? 0 : layout.height;
            paddingLeft = view.getPaddingLeft();
            paddingTop = view.getPaddingTop();
            paddingRight = view.getPaddingRight();
            paddingBottom = view.getPaddingBottom();
            if (layout instanceof ViewGroup.MarginLayoutParams) {
                ViewGroup.MarginLayoutParams margins = (ViewGroup.MarginLayoutParams) layout;
                marginLeft = margins.leftMargin;
                marginTop = margins.topMargin;
                marginRight = margins.rightMargin;
                marginBottom = margins.bottomMargin;
            } else {
                marginLeft = marginTop = marginRight = marginBottom = 0;
            }
            textSize = view instanceof TextView ? ((TextView) view).getTextSize() : -1f;
        }
    }

    FloatingClockOverlay(FloatingClockService owner, FloatingClockEngine clockEngine) {
        service = owner;
        context = owner.getApplicationContext();
        engine = clockEngine;
        touchSlop = ViewConfiguration.get(context).getScaledTouchSlop();
        windowManager = (WindowManager) context.getSystemService(Context.WINDOW_SERVICE);
        if (windowManager == null) throw new IllegalStateException("WindowManager is unavailable.");
    }

    private void updateReducedMotion() {
        reducedMotion = Build.VERSION.SDK_INT >= Build.VERSION_CODES.KITKAT
            && android.provider.Settings.Global.getFloat(context.getContentResolver(),
                android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f;
    }

    private void scheduleSnapFrame() {
        if (snapScheduled) return;
        snapScheduled = true;
        Choreographer.getInstance().postFrameCallback(snapFrameCallback);
    }

    private void cancelSnapAnimation() {
        if (snapScheduled) {
            Choreographer.getInstance().removeFrameCallback(snapFrameCallback);
            snapScheduled = false;
        }
        handler.removeCallbacks(snapFrame);
    }

    private void cancelLogoFlipAnimator() {
        if (logoFlipAnimator != null) {
            ValueAnimator running = logoFlipAnimator;
            logoFlipAnimator = null;
            running.cancel();
        }
        logoHidePending = false;
        if (modeIcon != null) {
            modeIcon.animate().cancel();
        }
    }

    void setScreenInteractive(boolean interactive) {
        if (screenInteractive == interactive) return;
        screenInteractive = interactive;
        if (waveformLeft != null) waveformLeft.setRunning(expanded && panelActive && interactive && !morphInProgress && !reducedMotion);
        if (waveformRight != null) waveformRight.setRunning(expanded && panelActive && interactive && !morphInProgress && !reducedMotion);
    }

    private void clearViewReferences() {
        baseMetrics.clear();
        root = null;
        cardContainer = null;
        panel = null;
        panelScroll = null;
        header = null;
        compactRow = null;
        compactHost = null;
        expandedBalanceSpacer = null;
        value = null;
        date = null;
        modeIcon = null;
        timerAction = null;
        waveformLeft = null;
        waveformRight = null;
        expandedTime = null;
        expandedTimeContainer = null;
        expandedTimeCapsule = null;
        panelTimerModeBtn = null;
        panelCountdownModeBtn = null;
        panelHomeBtn = null;
        panelCloseBtn = null;
        panelToggleBtn = null;
        panelResetBtn = null;
        panelSnapBtn = null;
        panelLockBtn = null;
        panelTimerModeGlyph = null;
        panelCountdownModeGlyph = null;
        panelToggleGlyph = null;
        panelLockGlyph = null;
    }

    boolean show() {
        updateReducedMotion();
        if (attached) {
            if (dismissing) {
                cardContainer.animate().cancel();
                dismissing = false;
                if (reducedMotion) {
                    cardContainer.setAlpha(1f);
                    cardContainer.setScaleX(1f);
                    cardContainer.setScaleY(1f);
                } else {
                    cardContainer.animate().alpha(1f).scaleX(1f).scaleY(1f)
                        .setInterpolator(snapInterpolator).setDuration(150L).start();
                }
            }
            refresh();
            return true;
        }
        if (!android.provider.Settings.canDrawOverlays(context)) return false;
        buildViews();
        params = createWindowParams();
        JSONObject initialSettings = engine.getSettings();
        CompactMetrics initialMetrics = computeCompactMetrics(initialSettings);
        params.width = initialMetrics.widthPx;
        params.height = initialMetrics.heightPx;
        restorePosition();
        try {
            if (!reducedMotion && cardContainer != null) {
                cardContainer.setAlpha(0f);
                cardContainer.setScaleX(0.92f);
                cardContainer.setScaleY(0.92f);
            }
            windowManager.addView(root, params);
            attached = true;
            rememberWindowBounds();
            refresh(false);
            if (!reducedMotion && cardContainer != null && attached && !dismissing) {
                cardContainer.animate().cancel();
                cardContainer.animate().alpha(1f).scaleX(1f).scaleY(1f)
                    .setInterpolator(snapInterpolator).setDuration(160L).start();
            }
            return true;
        } catch (WindowManager.BadTokenException | SecurityException | IllegalStateException error) {
            attached = false;
            clearViewReferences();
            return false;
        }
    }

    boolean isVisible() { return attached && !dismissing; }

    void refresh() { refresh(true); }

    void refresh(boolean animateTransitions) {
        if (!attached || dismissing) return;
        if (!android.provider.Settings.canDrawOverlays(context)) {
            dismiss();
            service.onOverlayWindowUnavailable();
            return;
        }
        JSONObject state = engine.getState();
        JSONObject settings = engine.getSettings();
        JSONObject timer = state.optJSONObject("timer");
        JSONObject countdown = state.optJSONObject("countdown");
        long now = android.os.SystemClock.elapsedRealtime();
        String mode = state.optString("mode", "clock");
        compactDigitSizePct = Math.max(40, Math.min(350, settings.optInt("compactDigitSizePct", 100)));
        OverlayIcon modeIcon = "countdown".equals(mode) ? OverlayIcon.HOURGLASS : OverlayIcon.STOPWATCH;
        if (modeIcon != modeIconType) {
            modeIconType = modeIcon;
            this.modeIcon.setIcon(modeIcon, Color.rgb(190, 244, 222), dp(18));
        }
        boolean timerMode = "timer".equals(mode) && timer != null;
        boolean countdownMode = "countdown".equals(mode);
        boolean timerRunning = timer != null && timer.optBoolean("running", false);
        boolean countdownRunning = countdown != null && countdown.optBoolean("running", false);
        boolean operationRunning = timerMode ? timerRunning : countdownMode ? countdownRunning : timerRunning;
        if (!morphInProgress) timerAction.setVisibility(View.VISIBLE);
        OverlayIcon actionIcon = expanded ? OverlayIcon.RESET
            : operationRunning ? OverlayIcon.STOP : OverlayIcon.PLAY;
        if (actionIcon != timerActionType) {
            timerActionType = actionIcon;
            timerAction.animate().cancel();
            timerAction.setIcon(actionIcon, Color.rgb(221, 255, 242), dp(14));
            if (animateTransitions && !morphInProgress) {
                if (!reducedMotion) {
                    timerAction.setScaleX(0.82f);
                    timerAction.setScaleY(0.82f);
                    timerAction.setAlpha(0.65f);
                    timerAction.animate().scaleX(1f).scaleY(1f).alpha(1f)
                        .setInterpolator(snapInterpolator).setDuration(150L).start();
                } else {
                    timerAction.setScaleX(1f);
                    timerAction.setScaleY(1f);
                    timerAction.setAlpha(1f);
                }
            } else {
                timerAction.setScaleX(1f);
                timerAction.setScaleY(1f);
                timerAction.setAlpha(1f);
            }
        }
        timerAction.setContentDescription(expanded ? "Reset timer or countdown"
            : operationRunning ? "Stop timer or countdown" : "Start timer or countdown");
        long displayMs = 0L;
        boolean running = false;
        if ("timer".equals(mode) && timer != null) {
            displayMs = timer.optLong("accumulatedMs", 0L);
            if (timer.optBoolean("running", false)) {
                displayMs += Math.max(0L, now - timer.optLong("startedAtMs", now));
                running = true;
            }
        } else if ("countdown".equals(mode) && countdown != null) {
            displayMs = countdown.optLong("remainingMs", 0L);
            if (countdown.optBoolean("running", false)) {
                displayMs = Math.max(0L, countdown.optLong("endsAtMs", now) - now);
                running = true;
            }
        }
        this.modeIcon.setContentDescription(context.getString(R.string.floating_clock_mode_description, mode));
        if ("clock".equals(mode)) {
            java.text.DateFormat format = new SimpleDateFormat(timePattern(settings), Locale.getDefault());
            setCompactValueText(format.format(new Date()));
            String nextDate = settings.optBoolean("showDate", false)
                ? DateFormat.getDateInstance(DateFormat.MEDIUM, Locale.getDefault()).format(new Date()) : "";
            if (!TextUtils.equals(date.getText(), nextDate)) date.setText(nextDate);
        } else {
            setCompactValueText(formatDuration(displayMs));
            if (date.getText().length() > 0) date.setText("");
        }
        int targetDateVisibility = settings.optBoolean("showDate", false) && "clock".equals(mode) ? View.VISIBLE : View.GONE;
        if (date.getVisibility() != targetDateVisibility) date.setVisibility(targetDateVisibility);
        if (!morphInProgress) {
            cardContainer.setAlpha(1f);
            applyAppearanceImmediate(settings);
        }
        boolean locked = settings.optBoolean("lockPosition", false);
        boolean snapEnabled = settings.optBoolean("snapToEdge", true);
        if (expanded && (!panelBuilt || !mode.equals(panelMode) || running != panelRunning || locked != panelLocked || snapEnabled != panelSnapToEdge)) {
            rebuildPanelContent(mode, state, settings, displayMs);
        }
        if (expandedTime != null && expanded) {
            String status = statusLabel(mode, running, state);
            if (locked) status += "  ·  LOCKED";
            if (!TextUtils.equals(expandedTime.getText(), status)) expandedTime.setText(status);
        }
        if (!morphInProgress) {
            applyDigitPosition(settings, timerMode || countdownMode);
            applyCompactControlCustomization(settings);
        }
        boolean completed = countdown != null && countdown.optBoolean("finished", false);
        boolean shouldWave = expanded && running && !morphInProgress && screenInteractive && !reducedMotion;
        if (waveformLeft != null) { waveformLeft.setCompleted(completed); waveformLeft.setRunning(shouldWave); }
        if (waveformRight != null) { waveformRight.setCompleted(completed); waveformRight.setRunning(shouldWave); }
    }

    void reposition() {
        if (!attached) return;
        clampPosition();
        updateLayout();
    }

    void onConfigurationChanged() {
        if (!attached) return;
        updateReducedMotion();
        cancelSnapAnimation();
        cancelLogoFlipAnimator();
        handler.removeCallbacks(snapFrame);
        if (pinching) {
            // Do not persist a pinch measured against the old display geometry.
            pinching = false;
            suppressTapAfterPinch = true;
        }
        if (morphInProgress) {
            cancelMorphAnimator();
            if (!attached) return;
            // Settle to the requested end state before measuring against the
            // new orientation; an old animator must not keep writing old bounds.
            panel.setVisibility(expanded ? View.VISIBLE : View.GONE);
            panelScroll.setVisibility(expanded ? View.VISIBLE : View.GONE);
            panel.setAlpha(1f);
            panel.setTranslationY(0f);
            panel.setScaleX(1f);
            panel.setScaleY(1f);
            panel.setTranslationX(0f);
            cardContainer.setTranslationX(0f);
            cardContainer.setTranslationY(0f);
            timerAction.setVisibility(View.VISIBLE);
            timerAction.setAlpha(1f);
            timerAction.setScaleX(1f);
            timerAction.setScaleY(1f);
            modeIcon.setAlpha(1f);
            modeIcon.setScaleX(1f);
            modeIcon.setScaleY(1f);
            ViewGroup.LayoutParams spacerLayout = expandedBalanceSpacer.getLayoutParams();
            spacerLayout.width = dp(62);
            expandedBalanceSpacer.setLayoutParams(spacerLayout);
            expandedBalanceSpacer.setVisibility(expanded ? View.VISIBLE : View.GONE);
        }
        // Display bounds, density and safe insets may have changed. Invalidate
        // cached measurements so refresh() remeasures the compact or expanded
        // card against the new display instead of merely clamping old bounds.
        appliedSizePct = -1;
        appliedExpandedScale = -1f;
        appliedPanelMetricsScale = -1f;
        appliedExpandedWidth = -1;
        appliedCompactWidthDp = -1;
        appliedCompactHeightDp = -1;
        appliedCompactDigitSizePct = -1;
        lastCustomHeaderWidth = -1;
        lastCustomHeaderHeight = -1;
        appliedDigitTransX = Float.NaN;
        appliedDigitTransY = Float.NaN;
        hasPreExpandAnchor = false;
        refresh(false);
        if (!attached) return;
        fitExpandedPanelToSafeArea();
        clampPosition();
        updateLayout();
        savePosition();
    }

    void flash() {
        if (!attached || dismissing) return;
        flashing = true;
        JSONObject settings = engine.getSettings();
        cardContainer.setBackground(background(true, settings));
        lastAppliedBgAlpha = -1;
        applyCompactOpacity(settings);
        handler.removeCallbacks(clearFlash);
        handler.postDelayed(clearFlash, 700L);
    }

    void dismissAnimated() {
        if (!attached || dismissing) return;
        updateReducedMotion();
        dismissing = true;
        handler.removeCallbacks(collapse);
        cancelSnapAnimation();
        cancelLogoFlipAnimator();
        handler.removeCallbacks(clearFlash);
        cancelMorphAnimator();
        if (timerAction != null) timerAction.animate().cancel();
        if (panel != null) panel.animate().cancel();
        if (waveformLeft != null) waveformLeft.stop();
        if (waveformRight != null) waveformRight.stop();
        if (reducedMotion || cardContainer == null) {
            dismiss();
            return;
        }
        cardContainer.animate().cancel();
        cardContainer.animate().alpha(0f).scaleX(0.94f).scaleY(0.94f)
            .setInterpolator(exitInterpolator)
            .setDuration(140L).withEndAction(() -> {
                if (attached && dismissing) dismiss();
            }).start();
    }

    void dismiss() {
        expanded = false;
        panelBuilt = false;
        panelActive = false;
        panelTargetMode = "";
        panelMode = "";
        panelRunning = false;
        panelLocked = false;
        panelSnapToEdge = false;
        flashing = false;
        hasPreExpandAnchor = false;
        appliedSizePct = -1;
        appliedExpandedScale = -1f;
        appliedPanelMetricsScale = -1f;
        appliedExpandedWidth = -1;
        lastWindowWidth = lastWindowHeight = lastWindowX = lastWindowY = Integer.MIN_VALUE;
        appliedCompactDigitSizePct = -1;
        appliedCompactBaseSizePct = -1;
        appliedDigitExpandedState = false;
        appliedCompactLogoSizePct = -1;
        appliedCompactButtonSizePct = -1;
        appliedCompactWidthDp = -1;
        appliedCompactHeightDp = -1;
        appliedCornerRadiusDp = -1;
        appliedButtonStyleScale = -1f;
        appliedLogoVisibility = -1;
        appliedCompactLogoOffsetX = Integer.MIN_VALUE;
        appliedCompactLogoOffsetY = Integer.MIN_VALUE;
        appliedCompactButtonOffsetX = Integer.MIN_VALUE;
        appliedCompactButtonOffsetY = Integer.MIN_VALUE;
        appliedCompactDigitOffsetX = Integer.MIN_VALUE;
        appliedCompactDigitOffsetY = Integer.MIN_VALUE;
        appliedCompactDigitMode = false;
        lastCustomHeaderWidth = -1;
        lastCustomHeaderHeight = -1;
        appliedDigitTransX = Float.NaN;
        appliedDigitTransY = Float.NaN;
        lastAppliedCompactAlpha = -1f;
        lastAppliedBgAlpha = -1;
        appliedTheme = null;
        appliedNightMode = -1;
        modeIconType = null;
        timerActionType = null;
        if (!attached) return;
        dismissing = false;
        attached = false;
        handler.removeCallbacks(collapse);
        cancelSnapAnimation();
        cancelLogoFlipAnimator();
        handler.removeCallbacks(clearFlash);
        cancelMorphAnimator();
        if (panel != null) panel.animate().cancel();
        if (timerAction != null) timerAction.animate().cancel();
        if (cardContainer != null) cardContainer.animate().cancel();
        if (waveformLeft != null) waveformLeft.stop();
        if (waveformRight != null) waveformRight.stop();
        try { windowManager.removeViewImmediate(root); }
        catch (RuntimeException ignored) {
            // WindowManager may already have removed the overlay after permission revocation.
        }
        clearViewReferences();
    }

    private void buildViews() {
        root = new FrameLayout(context);
        root.setClipChildren(false);
        root.setClipToPadding(false);
        root.setBackgroundColor(Color.TRANSPARENT);
        cardContainer = new LinearLayout(context);
        cardContainer.setOrientation(LinearLayout.VERTICAL);
        cardContainer.setClipChildren(true);
        cardContainer.setClipToPadding(true);
        cardContainer.setBackground(background(false));
        cardContainer.setElevation(dp(14));
        cardContainer.setClipToOutline(true);
        root.addView(cardContainer, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));

        header = new FrameLayout(context);
        header.setClipChildren(false);
        header.setClipToPadding(false);
        header.setPadding(dp(12), dp(6), dp(12), dp(6));
        header.setMinimumWidth(0);
        header.setMinimumHeight(0);
        header.setBackgroundColor(Color.TRANSPARENT);

        modeIcon = iconText("", context.getString(R.string.floating_clock_timer_mode));
        modeIcon.setIcon(OverlayIcon.STOPWATCH, Color.rgb(190, 244, 222), dp(18));
        modeIconType = OverlayIcon.STOPWATCH;
        timerAction = iconText("", context.getString(R.string.floating_clock_start_description));
        timerAction.setIcon(OverlayIcon.PLAY, Color.rgb(221, 255, 242), dp(14));
        timerActionType = OverlayIcon.PLAY;
        timerAction.setClickable(true);
        timerAction.setFocusable(true);
        timerAction.setOnClickListener(view -> performTimerAction());
        timerAction.setOnTouchListener((view, event) -> {
            int action = event.getActionMasked();
            if (action == MotionEvent.ACTION_DOWN) {
                view.animate().cancel();
                if (!reducedMotion) {
                    view.setScaleX(0.92f);
                    view.setScaleY(0.92f);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) view.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP);
            } else if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                if (reducedMotion) {
                    view.setScaleX(1f);
                    view.setScaleY(1f);
                    view.setAlpha(1f);
                } else {
                    view.animate().scaleX(1f).scaleY(1f).alpha(1f)
                        .setInterpolator(snapInterpolator).setDuration(120L).start();
                }
            }
            return false;
        });
        GradientDrawable actionSurface = new GradientDrawable();
        actionSurface.setColor(Color.argb(115, 18, 93, 79));
        actionSurface.setCornerRadius(dp(14));
        actionSurface.setStroke(dp(1), Color.argb(150, 70, 220, 174));
        timerAction.setBackground(new android.graphics.drawable.RippleDrawable(
            android.content.res.ColorStateList.valueOf(Color.argb(80, 94, 255, 197)), actionSurface, null));

        value = new TextView(context);
        value.setTextColor(Color.WHITE);
        value.setTextSize(19f);
        value.setLetterSpacing(0.015f);
        value.setShadowLayer(dp(10), 0f, 0f, Color.argb(115, 46, 229, 157));
        value.setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD));
        value.setSingleLine(true);
        value.setMaxLines(1);
        value.setEllipsize(null);
        value.setIncludeFontPadding(false);
        value.setGravity(Gravity.CENTER);
        value.setMinWidth(0);
        value.setMinEms(0);
        value.setHorizontallyScrolling(true);
        value.setMaxWidth(Integer.MAX_VALUE);
        value.setPadding(dp(2), 0, dp(4), 0);
        value.setFontFeatureSettings("tnum");

        compactRow = new LinearLayout(context);
        compactRow.setOrientation(LinearLayout.HORIZONTAL);
        compactRow.setGravity(Gravity.CENTER);
        compactRow.setClipChildren(false);
        compactRow.setClipToPadding(false);
        LinearLayout.LayoutParams logoParams = new LinearLayout.LayoutParams(dp(18), dp(18));
        logoParams.setMarginEnd(dp(7));
        compactRow.addView(modeIcon, logoParams);
        LinearLayout.LayoutParams actionParams = new LinearLayout.LayoutParams(dp(28), dp(28));
        actionParams.setMarginEnd(dp(9));
        compactRow.addView(timerAction, actionParams);
        compactRow.addView(value, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        expandedBalanceSpacer = new View(context);
        expandedBalanceSpacer.setVisibility(View.GONE);
        compactRow.addView(expandedBalanceSpacer, new LinearLayout.LayoutParams(dp(62), dp(1)));
        compactHost = new UnconstrainedCompactHost(context);
        compactHost.setClipChildren(false);
        compactHost.setClipToPadding(false);
        compactHost.addView(compactRow, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        header.setClipChildren(false);
        header.setClipToPadding(false);
        header.addView(compactHost, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.MATCH_PARENT));
        cardContainer.setMinimumWidth(0);
        cardContainer.setMinimumHeight(0);
        cardContainer.addView(header, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT));

        date = new TextView(context);
        date.setTextColor(Color.rgb(168, 243, 220));
        date.setTextSize(10f);
        date.setGravity(Gravity.CENTER);
        date.setIncludeFontPadding(false);
        date.setFontFeatureSettings("tnum");
        date.setVisibility(View.GONE);
        cardContainer.addView(date, new LinearLayout.LayoutParams(dp(144), dp(16)));

        panel = new LinearLayout(context);
        panel.setOrientation(LinearLayout.VERTICAL);
        panel.setVisibility(View.GONE);
        panel.setPadding(dp(12), dp(10), dp(12), dp(10));
        panel.setBackground(panelBackground());
        panel.setElevation(dp(8));
        panel.setMinimumWidth(0);
        panelScroll = new ScrollView(context);
        panelScroll.setVisibility(View.GONE);
        panelScroll.setFillViewport(false);
        panelScroll.setClipChildren(true);
        panelScroll.setVerticalScrollBarEnabled(false);
        panelScroll.setOverScrollMode(View.OVER_SCROLL_NEVER);
        panelScroll.setClipToPadding(false);
        panelScroll.addView(panel, new ScrollView.LayoutParams(
            ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT));
        cardContainer.addView(panelScroll, new LinearLayout.LayoutParams(dp(264), -2));
        header.setOnTouchListener(this::handleDrag);
        header.setOnClickListener(view -> setExpanded(!expanded));
        captureBaseMetrics(cardContainer);
    }

    private void rebuildPanelContent(String mode, JSONObject state, JSONObject settings, long displayMs) {
        if (panel == null || !expanded) return;
        panelMode = mode;

        JSONObject timer = state.optJSONObject("timer");
        JSONObject countdown = state.optJSONObject("countdown");
        boolean timerRunning = timer != null && timer.optBoolean("running", false);
        boolean countdownRunning = countdown != null && countdown.optBoolean("running", false);
        boolean active = "timer".equals(mode) ? timerRunning : "countdown".equals(mode) ? countdownRunning : timerRunning;
        panelRunning = active;
        panelActive = active;
        panelTargetMode = "countdown".equals(mode) ? "countdown" : "timer";
        boolean snapEnabled = settings.optBoolean("snapToEdge", true);
        boolean locked = settings.optBoolean("lockPosition", false);
        panelLocked = locked;
        panelSnapToEdge = snapEnabled;

        if (panelBuilt && panel.getChildCount() >= 3 && panelTimerModeBtn != null && panelLockBtn != null) {
            updatePanelButtonsInPlace(mode, active, snapEnabled, locked, state);
            return;
        }

        for (int i = 0; i < panel.getChildCount(); i++) forgetMetrics(panel.getChildAt(i));
        panel.removeAllViews();

        LinearLayout modeRow = row();
        panelTimerModeBtn = addIconButton(modeRow, OverlayIcon.STOPWATCH, "Timer mode", () -> setMode("timer"), "timer".equals(mode));
        panelTimerModeGlyph = (OverlayIconView) panelTimerModeBtn.getChildAt(0);
        panelCountdownModeBtn = addIconButton(modeRow, OverlayIcon.HOURGLASS, "Countdown mode", () -> setMode("countdown"), "countdown".equals(mode));
        panelCountdownModeGlyph = (OverlayIconView) panelCountdownModeBtn.getChildAt(0);
        panelHomeBtn = addIconButton(modeRow, OverlayIcon.HOME, "Open Math Master Home", () -> {
            collapseForAppLaunch();
            service.startService(new Intent(service, FloatingClockService.class).setAction(FloatingClockService.ACTION_OPEN_APP));
        }, false);
        panelCloseBtn = addIconButton(modeRow, OverlayIcon.CLOSE, "Turn floating clock off", () ->
            service.startService(new Intent(service, FloatingClockService.class).setAction(FloatingClockService.ACTION_HIDE)), false);
        panel.addView(modeRow, new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(42)));

        LinearLayout actionRow = row();
        String toggleDescription = active
            ? context.getString(R.string.floating_clock_pause_description)
            : context.getString(R.string.floating_clock_start_description);
        panelToggleBtn = addIconButton(actionRow, active ? OverlayIcon.PAUSE : OverlayIcon.PLAY, toggleDescription, () -> {
            String target = panelTargetMode;
            boolean currentlyActive = panelActive;
            if ("countdown".equals(target)) {
                service.startService(new Intent(service, FloatingClockService.class).setAction(FloatingClockService.ACTION_STOP_ALERT));
                JSONObject current = engine.getState().optJSONObject("countdown");
                if (current != null && current.optBoolean("finished", false)) command(target, "restart");
                else command(target, currentlyActive ? "pause" : "start");
            } else command(target, currentlyActive ? "pause" : "start");
        }, active);
        panelToggleGlyph = (OverlayIconView) panelToggleBtn.getChildAt(0);
        panelResetBtn = addIconButton(actionRow, OverlayIcon.RESET, context.getString(R.string.floating_clock_reset_description), () -> {
            String target = panelTargetMode;
            if ("countdown".equals(target)) service.startService(new Intent(service, FloatingClockService.class).setAction(FloatingClockService.ACTION_STOP_ALERT));
            command(target, "reset");
        }, false);
        panelSnapBtn = addIconButton(actionRow, OverlayIcon.DOCK, "Snap to edge", this::toggleSnapToEdge, snapEnabled);
        panelLockBtn = addIconButton(actionRow, locked ? OverlayIcon.LOCK : OverlayIcon.UNLOCK, locked ? "Unlock position" : "Lock position",
            () -> toggleLock(engine.getSettings()), locked);
        panelLockGlyph = (OverlayIconView) panelLockBtn.getChildAt(0);
        LinearLayout.LayoutParams actionRowParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(42));
        actionRowParams.topMargin = dp(6);
        panel.addView(actionRow, actionRowParams);

        LinearLayout waveformRow = row();
        waveformLeft = new WaveformView(context);
        waveformRight = new WaveformView(context);
        expandedTimeContainer = new FrameLayout(context);
        expandedTimeCapsule = new FrameLayout(context);
        expandedTimeCapsule.setMinimumHeight(dp(30));
        expandedTime = new TextView(context);
        expandedTime.setTextColor(Color.rgb(190, 244, 222));
        expandedTime.setTextSize(10f);
        expandedTime.setGravity(Gravity.CENTER);
        expandedTime.setTypeface(android.graphics.Typeface.create("sans-serif-medium", android.graphics.Typeface.BOLD));
        expandedTime.setFontFeatureSettings("tnum");
        expandedTime.setIncludeFontPadding(false);
        expandedTime.setSingleLine(true);
        expandedTime.setPadding(dp(15), dp(7), dp(15), dp(7));
        String status = statusLabel(mode, active, state);
        if (locked) status += "  ·  LOCKED";
        expandedTime.setText(status);
        GradientDrawable statusSurface = new GradientDrawable(
            GradientDrawable.Orientation.TOP_BOTTOM,
            new int[]{Color.argb(185, 11, 67, 54), Color.argb(205, 5, 35, 32)});
        statusSurface.setCornerRadius(dp(18));
        statusSurface.setStroke(dp(1), Color.argb(105, 91, 211, 164));
        expandedTimeCapsule.setBackground(statusSurface);
        expandedTimeCapsule.setClickable(true);
        expandedTimeCapsule.setFocusable(true);
        expandedTimeCapsule.setOnTouchListener((view, event) -> {
            int action = event.getActionMasked();
            if (action == MotionEvent.ACTION_DOWN) {
                view.animate().cancel();
                if (!reducedMotion) {
                    view.setScaleX(0.92f);
                    view.setScaleY(0.92f);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) view.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP);
            } else if (action == MotionEvent.ACTION_UP || action == MotionEvent.ACTION_CANCEL) {
                if (reducedMotion) {
                    view.setScaleX(1f);
                    view.setScaleY(1f);
                } else {
                    view.animate().scaleX(1f).scaleY(1f).setInterpolator(snapInterpolator).setDuration(120L).start();
                }
            }
            return false;
        });
        expandedTimeCapsule.setOnClickListener(view -> setExpanded(false));
        FrameLayout.LayoutParams statusParams = new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER);
        expandedTimeCapsule.addView(expandedTime, new FrameLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, ViewGroup.LayoutParams.WRAP_CONTENT, Gravity.CENTER));
        expandedTimeContainer.addView(expandedTimeCapsule, statusParams);
        waveformRow.addView(waveformLeft, new LinearLayout.LayoutParams(0, dp(26), 1f));
        waveformRow.addView(expandedTimeContainer, new LinearLayout.LayoutParams(
            ViewGroup.LayoutParams.WRAP_CONTENT, dp(34)));
        waveformRow.addView(waveformRight, new LinearLayout.LayoutParams(0, dp(26), 1f));
        LinearLayout.LayoutParams waveformParams = new LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, dp(36));
        waveformParams.topMargin = dp(6);
        panel.addView(waveformRow, waveformParams);
        boolean shouldWave = active && !morphInProgress && screenInteractive && !reducedMotion;
        waveformLeft.setRunning(shouldWave);
        waveformRight.setRunning(shouldWave);

        captureBaseMetrics(panel);
        float expandedScale = expandedScaleForSize(engine.getSettings().optInt("sizePct", 100));
        applyScaledMetrics(panel, expandedScale);
        appliedPanelMetricsScale = expandedScale;
        panelBuilt = true;
    }

    private void updatePanelButtonsInPlace(String mode, boolean active, boolean snapEnabled, boolean locked, JSONObject state) {
        float expandedScale = expandedScaleForSize(Math.min(maxAllowedSizePct(), engine.getSettings().optInt("sizePct", 100)));
        if (Math.abs(appliedPanelMetricsScale - expandedScale) > 0.001f) {
            applyScaledMetrics(panel, expandedScale);
            appliedPanelMetricsScale = expandedScale;
        }
        if (panelTimerModeBtn != null && panelTimerModeGlyph != null) {
            updateIconButtonState(panelTimerModeBtn, panelTimerModeGlyph, OverlayIcon.STOPWATCH, "Timer mode",
                "timer".equals(mode), expandedScale, false);
        }
        if (panelCountdownModeBtn != null && panelCountdownModeGlyph != null) {
            updateIconButtonState(panelCountdownModeBtn, panelCountdownModeGlyph, OverlayIcon.HOURGLASS, "Countdown mode",
                "countdown".equals(mode), expandedScale, false);
        }
        if (panelToggleBtn != null && panelToggleGlyph != null) {
            String toggleDescription = active
                ? context.getString(R.string.floating_clock_pause_description)
                : context.getString(R.string.floating_clock_start_description);
            OverlayIcon nextIcon = active ? OverlayIcon.PAUSE : OverlayIcon.PLAY;
            boolean iconChanged = panelToggleGlyph.icon != nextIcon;
            updateIconButtonState(panelToggleBtn, panelToggleGlyph, nextIcon, toggleDescription,
                active, expandedScale, iconChanged && !reducedMotion);
        }
        if (panelSnapBtn != null && panelSnapBtn.getChildCount() > 0 && panelSnapBtn.getChildAt(0) instanceof OverlayIconView) {
            updateIconButtonState(panelSnapBtn, (OverlayIconView) panelSnapBtn.getChildAt(0), OverlayIcon.DOCK, "Snap to edge",
                snapEnabled, expandedScale, false);
        }
        if (panelLockBtn != null && panelLockGlyph != null) {
            OverlayIcon lockIcon = locked ? OverlayIcon.LOCK : OverlayIcon.UNLOCK;
            boolean iconChanged = panelLockGlyph.icon != lockIcon;
            updateIconButtonState(panelLockBtn, panelLockGlyph, lockIcon, locked ? "Unlock position" : "Lock position",
                locked, expandedScale, iconChanged && !reducedMotion);
        }
        if (expandedTime != null) {
            String status = statusLabel(mode, active, state);
            if (locked) status += "  ·  LOCKED";
            if (!TextUtils.equals(expandedTime.getText(), status)) expandedTime.setText(status);
        }
        boolean shouldWave = active && !morphInProgress && screenInteractive && !reducedMotion;
        if (waveformLeft != null) waveformLeft.setRunning(shouldWave);
        if (waveformRight != null) waveformRight.setRunning(shouldWave);
    }

    void collapseForAppLaunch() {
        handler.removeCallbacks(collapse);
        if (expanded) setExpanded(false);
    }

    private void setExpanded(boolean targetExpanded) {
        if (!attached || dismissing || expanded == targetExpanded) return;
        updateReducedMotion();
        handler.removeCallbacks(collapse);
        cancelSnapAnimation();
        cancelLogoFlipAnimator();
        boolean wasMorphing = morphInProgress;
        if (wasMorphing) {
            cancelMorphAnimatorForReversal();
        }
        timerAction.animate().cancel();
        timerAction.setScaleX(1f);
        timerAction.setScaleY(1f);
        JSONObject settings = engine.getSettings();
        CompactMetrics compactMetrics = computeCompactMetrics(settings);
        int compactDateHeight = date.getVisibility() == View.VISIBLE
            ? Math.max(dp(12), Math.round(dp(16) * compactEffectiveScale(settings))) : 0;
        int currentWidth = wasMorphing ? Math.max(1, morphCurrentWidth)
            : (expanded ? Math.max(1, cardContainer.getWidth()) : compactMetrics.widthPx);
        int currentHeight = wasMorphing ? Math.max(1, morphCurrentHeight)
            : (expanded ? Math.max(1, cardContainer.getHeight()) : compactMetrics.heightPx + compactDateHeight);
        if (currentWidth <= 1) currentWidth = compactMetrics.widthPx;
        if (currentHeight <= 1) currentHeight = compactMetrics.heightPx;
        int currentWindowWidth = params.width > 0 ? params.width : currentWidth;
        int currentWindowHeight = params.height > 0 ? params.height : currentHeight;
        int startVisualX = wasMorphing ? morphCurrentVisualX
            : (params.x + (currentWindowWidth - currentWidth) / 2);
        int startVisualY = wasMorphing ? morphCurrentVisualY
            : (params.y + (currentWindowHeight - currentHeight) / 2);
        int centerX = startVisualX + currentWidth / 2;
        int centerY = startVisualY + currentHeight / 2;
        if (targetExpanded) {
            if (!hasPreExpandAnchor) {
                preExpandCenterX = centerX;
                preExpandCenterY = centerY;
                hasPreExpandAnchor = true;
            } else {
                centerX = preExpandCenterX;
                centerY = preExpandCenterY;
            }
        } else if (hasPreExpandAnchor) {
            centerX = preExpandCenterX;
            centerY = preExpandCenterY;
        }
        int startHeaderHeight = wasMorphing ? Math.max(1, morphCurrentHeaderHeight)
            : (header.getHeight() > 0 ? header.getHeight()
                : Math.max(1, header.getLayoutParams().height > 0 ? header.getLayoutParams().height : dp(38)));
        boolean panelWasVisible = panel.getVisibility() == View.VISIBLE;
        float startPanelAlpha = wasMorphing ? morphCurrentPanelAlpha : (panelWasVisible ? panel.getAlpha() : 0f);
        float startHeaderAlpha = wasMorphing ? morphCurrentHeaderAlpha : header.getAlpha();
        float startDigitTextSize = wasMorphing ? morphCurrentDigitSize : value.getTextSize();
        float startDigitOffsetX = wasMorphing ? morphCurrentDigitOffsetX : value.getTranslationX();
        float startDigitOffsetY = wasMorphing ? morphCurrentDigitOffsetY : value.getTranslationY();
        boolean compactLogoHidden = !settings.optBoolean("compactLogoVisible", true);
        boolean logoWasVisible = modeIcon.getVisibility() == View.VISIBLE;
        float startLogoAlpha = wasMorphing ? morphCurrentLogoAlpha : (logoWasVisible ? modeIcon.getAlpha() : 0f);
        float endLogoAlpha = targetExpanded || !compactLogoHidden ? 1f : 0f;
        float startLogoOffsetX = wasMorphing ? morphCurrentLogoOffsetX : modeIcon.getTranslationX();
        float startLogoOffsetY = wasMorphing ? morphCurrentLogoOffsetY : modeIcon.getTranslationY();
        ViewGroup.LayoutParams startLogoLayout = modeIcon.getLayoutParams();
        float startLogoWidth = wasMorphing ? morphCurrentLogoWidth
            : (logoWasVisible && startLogoLayout != null && startLogoLayout.width > 0 ? startLogoLayout.width : 0f);
        float startLogoHeight = wasMorphing ? morphCurrentLogoHeight
            : (logoWasVisible && startLogoLayout != null && startLogoLayout.height > 0 ? startLogoLayout.height : 0f);
        float startLogoGap = wasMorphing ? morphCurrentLogoGap
            : (logoWasVisible && startLogoLayout instanceof LinearLayout.LayoutParams
                ? ((LinearLayout.LayoutParams) startLogoLayout).getMarginEnd() : 0f);
        ViewGroup.LayoutParams startBtnLayout = timerAction.getLayoutParams();
        float startButtonWidth = wasMorphing ? morphCurrentButtonWidth
            : (startBtnLayout != null && startBtnLayout.width > 0 ? startBtnLayout.width : compactMetrics.buttonBoxPx);
        float startButtonHeight = wasMorphing ? morphCurrentButtonHeight
            : (startBtnLayout != null && startBtnLayout.height > 0 ? startBtnLayout.height : compactMetrics.buttonBoxPx);
        ViewGroup.LayoutParams startSpacerLayout = expandedBalanceSpacer.getLayoutParams();
        float startSpacerWidth = wasMorphing ? morphCurrentSpacerWidth
            : (expanded ? (startSpacerLayout != null && startSpacerLayout.width > 0 ? startSpacerLayout.width : dp(62)) : 0f);
        float targetSpacerWidth = targetExpanded ? dp(62) : 0f;
        float targetLogoWidth = targetExpanded
            ? expandedSiblingSize(modeIcon, 10, true)
            : (compactLogoHidden ? 0f : compactMetrics.logoPx);
        float targetLogoHeight = targetExpanded
            ? expandedSiblingSize(modeIcon, 10, false)
            : (compactLogoHidden ? 0f : compactMetrics.logoPx);
        float targetLogoGap = targetExpanded || !compactLogoHidden ? compactMetrics.gap1 : 0f;
        float targetButtonWidth = targetExpanded
            ? expandedSiblingSize(timerAction, 18, true) : compactMetrics.buttonBoxPx;
        float targetButtonHeight = targetExpanded
            ? expandedSiblingSize(timerAction, 18, false) : compactMetrics.buttonBoxPx;
        float compactLogoScale = compactEffectiveScale(settings)
            * Math.max(60, Math.min(180, settings.optInt("compactLogoSizePct", 100))) / 100f;
        float compactButtonScale = compactEffectiveScale(settings)
            * Math.max(60, Math.min(180, settings.optInt("compactButtonSizePct", 100))) / 100f;
        float startLogoScale = wasMorphing ? morphCurrentLogoScale : (expanded ? 1f : compactLogoScale);
        float endLogoScale = targetExpanded ? 1f : compactLogoScale;
        float startButtonScale = wasMorphing ? morphCurrentButtonScale : (expanded ? 1f : compactButtonScale);
        float endButtonScale = targetExpanded ? 1f : compactButtonScale;
        float startBtnOffsetX = wasMorphing ? morphCurrentBtnOffsetX : timerAction.getTranslationX();
        float startBtnOffsetY = wasMorphing ? morphCurrentBtnOffsetY : timerAction.getTranslationY();
        float compactOpacity = Math.max(30, Math.min(100, settings.optInt("opacityPct", 100))) / 100f;
        float endHeaderAlpha = targetExpanded ? 1f : compactOpacity;
        int compactBgAlpha = Math.round(compactOpacity * 255f);
        int startBgAlpha = wasMorphing ? morphCurrentBgAlpha
            : (cardContainer.getBackground() != null ? cardContainer.getBackground().getAlpha() : (expanded ? 255 : compactBgAlpha));
        int endBgAlpha = targetExpanded ? 255 : compactBgAlpha;
        float startRadius = wasMorphing ? morphCurrentCornerRadius
            : (cardContainer.getBackground() instanceof GradientDrawable
                ? ((GradientDrawable) cardContainer.getBackground()).getCornerRadius()
                : Math.min(dp(settings.optInt("cornerRadiusDp", 32)) * compactEffectiveScale(settings), currentHeight / 2f));

        expanded = targetExpanded;
        expandedBalanceSpacer.setVisibility(View.VISIBLE);
        modeIcon.setVisibility(View.VISIBLE);
        modeIcon.setAlpha(startLogoAlpha);
        int requestedSizePct = targetExpanded
            ? Math.max(50, Math.min(maxAllowedSizePct(), settings.optInt("sizePct", 100)))
            : Math.max(50, Math.min(220, settings.optInt("sizePct", 100)));
        appliedSizePct = -1;
        appliedExpandedScale = -1f;
        appliedExpandedWidth = -1;
        appliedCompactWidthDp = effectiveCompactWidthDp(settings.optInt("compactWidthDp", 144));
        appliedCompactHeightDp = Math.max(24, Math.min(160, settings.optInt("compactHeightDp", 40)));
        morphInProgress = true;
        if (waveformLeft != null) waveformLeft.setRunning(false);
        if (waveformRight != null) waveformRight.setRunning(false);
        if (targetExpanded) {
            panel.setVisibility(View.VISIBLE);
            panelScroll.setVisibility(View.VISIBLE);
        } else if (!panelWasVisible && !wasMorphing) {
            panel.setVisibility(View.GONE);
            panelScroll.setVisibility(View.GONE);
        }
        refresh(false);
        if (!attached) { morphInProgress = false; return; }
        float expandedScale = expandedScaleForSize(requestedSizePct);
        int compactWidth = compactMetrics.widthPx;
        int compactHeight = compactMetrics.heightPx;
        int expandedWidth = Math.max(dp(1), Math.min(safeArea().width(), expandedWidthPx(settings)));
        int targetWidth = targetExpanded ? expandedWidth : compactWidth;
        int targetHeaderHeight = targetExpanded ? Math.round(dp(44) * expandedScale) : compactHeight;
        targetWidth = Math.max(dp(1), Math.min(safeArea().width(), targetWidth));
        int dateHeight = date.getVisibility() == View.VISIBLE
            ? Math.max(dp(12), Math.round(dp(16) * (targetExpanded ? 1f : compactEffectiveScale(settings)))) : 0;
        int safeHeight = safeArea().height();
        targetHeaderHeight = Math.min(targetHeaderHeight,
            Math.max(dp(1), safeHeight - dateHeight - dp(8) - dp(1)));
        ViewGroup.LayoutParams panelLayout = panel.getLayoutParams();
        int targetPanelHeight = 0;
        if (targetExpanded) {
            if (panelLayout.width != targetWidth) {
                panelLayout.width = targetWidth;
                panel.setLayoutParams(panelLayout);
            }
            panel.measure(View.MeasureSpec.makeMeasureSpec(targetWidth, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));
            int maxPanelHeight = Math.max(dp(1), safeHeight - targetHeaderHeight - dateHeight - dp(8));
            targetPanelHeight = Math.min(panel.getMeasuredHeight(), maxPanelHeight);
        }
        int targetHeight = targetExpanded ? Math.max(targetHeaderHeight, targetHeaderHeight + dateHeight + targetPanelHeight)
            : compactHeight + dateHeight;
        int panelReferenceWidth;
        int panelReferenceHeight;
        if (targetExpanded) {
            panelReferenceWidth = Math.max(1, targetWidth);
            panelReferenceHeight = Math.max(1, targetPanelHeight);
        } else {
            int measuredPanelWidth = panelLayout.width > 0 ? panelLayout.width : panel.getWidth();
            if (measuredPanelWidth <= 0) measuredPanelWidth = Math.max(1, currentWidth);
            int measuredPanelHeight = panel.getHeight() > 0 ? panel.getHeight() : panel.getMeasuredHeight();
            if (measuredPanelHeight <= 0) {
                measuredPanelHeight = Math.max(1, currentHeight - startHeaderHeight - dateHeight);
            }
            panelReferenceWidth = Math.max(1, measuredPanelWidth);
            panelReferenceHeight = Math.max(1, measuredPanelHeight);
        }
        panel.setVisibility(targetExpanded || panelWasVisible || wasMorphing ? View.VISIBLE : View.GONE);
        panelScroll.setVisibility(targetExpanded || panelWasVisible || wasMorphing ? View.VISIBLE : View.GONE);

        float endDigitOffsetX = targetExpanded ? 0f
            : (isTimerOrCountdownMode() ? compactMetrics.digitOffsetX : 0f);
        float endDigitOffsetY = targetExpanded ? 0f
            : (isTimerOrCountdownMode() ? compactMetrics.digitOffsetY : 0f);
        float endLogoOffsetX = 0f;
        float endLogoOffsetY = 0f;
        float endBtnOffsetX = 0f;
        float endBtnOffsetY = 0f;

        android.graphics.Rect safe = safeArea();
        int targetX = Math.max(safe.left, Math.min(Math.max(safe.left, safe.right - targetWidth), centerX - targetWidth / 2));
        int targetY = Math.max(safe.top, Math.min(Math.max(safe.top, safe.bottom - targetHeight), centerY - targetHeight / 2));
        int unionLeft = Math.min(startVisualX, targetX);
        int unionTop = Math.min(startVisualY, targetY);
        int unionRight = Math.max(startVisualX + currentWidth, targetX + targetWidth);
        int unionBottom = Math.max(startVisualY + currentHeight, targetY + targetHeight);
        int maximumWidth = Math.max(1, unionRight - unionLeft);
        int maximumHeight = Math.max(1, unionBottom - unionTop);
        float unionCenterX = unionLeft + maximumWidth / 2f;
        float unionCenterY = unionTop + maximumHeight / 2f;
        float startCardTx = (startVisualX + currentWidth / 2f) - unionCenterX;
        float startCardTy = (startVisualY + currentHeight / 2f) - unionCenterY;
        float endCardTx = (targetX + targetWidth / 2f) - unionCenterX;
        float endCardTy = (targetY + targetHeight / 2f) - unionCenterY;

        ViewGroup.LayoutParams headerLayout = header.getLayoutParams();
        headerLayout.width = currentWidth; headerLayout.height = startHeaderHeight; header.setLayoutParams(headerLayout);
        ViewGroup.LayoutParams dateLayout = date.getLayoutParams();
        dateLayout.width = currentWidth; date.setLayoutParams(dateLayout);
        ViewGroup.LayoutParams panelScrollLayout = panelScroll.getLayoutParams();
        panelScrollLayout.width = currentWidth;
        panelScrollLayout.height = Math.max(0, currentHeight - startHeaderHeight - dateHeight);
        panelScroll.setLayoutParams(panelScrollLayout);
        if (panelLayout.width != panelReferenceWidth) {
            panelLayout.width = panelReferenceWidth;
            panel.setLayoutParams(panelLayout);
        }
        applyPanelMorphTransform(currentWidth, Math.max(0, currentHeight - startHeaderHeight - dateHeight),
            panelReferenceWidth, panelReferenceHeight);
        ViewGroup.LayoutParams spacerLayout = expandedBalanceSpacer.getLayoutParams();
        spacerLayout.width = Math.round(startSpacerWidth);
        expandedBalanceSpacer.setLayoutParams(spacerLayout);
        ViewGroup.LayoutParams logoLayout = modeIcon.getLayoutParams();
        logoLayout.width = Math.round(startLogoWidth);
        logoLayout.height = Math.round(startLogoHeight);
        if (logoLayout instanceof LinearLayout.LayoutParams) {
            ((LinearLayout.LayoutParams) logoLayout).setMarginEnd(Math.round(startLogoGap));
        }
        modeIcon.setLayoutParams(logoLayout);
        ViewGroup.LayoutParams actionLayout = timerAction.getLayoutParams();
        actionLayout.width = Math.round(startButtonWidth);
        actionLayout.height = Math.round(startButtonHeight);
        timerAction.setLayoutParams(actionLayout);
        FrameLayout.LayoutParams cardLayout = (FrameLayout.LayoutParams) cardContainer.getLayoutParams();
        cardLayout.width = currentWidth; cardLayout.height = currentHeight; cardLayout.gravity = Gravity.CENTER;
        cardContainer.setLayoutParams(cardLayout);
        cardContainer.setTranslationX(startCardTx);
        cardContainer.setTranslationY(startCardTy);

        params.width = maximumWidth; params.height = maximumHeight; params.x = unionLeft; params.y = unionTop;
        if (!morphActiveLayer) {
            cardContainer.setLayerType(View.LAYER_TYPE_HARDWARE, null);
            morphActiveLayer = true;
        }
        updateLayout();

        // Keep the applied value in the same normalized scale domain used by applyScaleAndPalette().
        appliedSizePct = targetExpanded ? Math.round(expandedScale * 100f) : requestedSizePct;
        appliedExpandedScale = targetExpanded ? expandedScale : -1f;
        appliedExpandedWidth = targetExpanded ? targetWidth : -1;
        appliedCompactWidthDp = effectiveCompactWidthDp(settings.optInt("compactWidthDp", 144));
        appliedCompactHeightDp = Math.max(24, Math.min(160, settings.optInt("compactHeightDp", 40)));
        appliedDigitExpandedState = targetExpanded;
        float animationTargetDigitTextSize = computeTargetDigitTextSizePx(settings, targetExpanded, expandedScale, targetWidth, targetHeaderHeight);
        value.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, startDigitTextSize);
        lastMorphAppliedTextSize = startDigitTextSize;
        float endRadius = targetExpanded ? dp(22)
            : Math.min(dp(settings.optInt("cornerRadiusDp", 32)) * compactEffectiveScale(settings), targetHeight / 2f);
        final int animationStartWidth = currentWidth;
        final int animationStartHeight = currentHeight;
        final int animationTargetWidth = targetWidth;
        final int animationTargetHeaderHeight = targetHeaderHeight;
        final int animationTargetHeight = targetHeight;
        final int animationTargetX = targetX;
        final int animationTargetY = targetY;
        final int animationDateHeight = dateHeight;
        final int animationPanelReferenceWidth = panelReferenceWidth;
        final int animationPanelReferenceHeight = panelReferenceHeight;
        float panelStartAlpha = startPanelAlpha;
        timerAction.setVisibility(View.VISIBLE); timerAction.setAlpha(1f);
        if (reducedMotion) {
            finishMorph(targetExpanded, animationTargetWidth, animationTargetHeight, animationTargetX, animationTargetY, animationTargetDigitTextSize);
            return;
        }
        morphCurrentWidth = currentWidth;
        morphCurrentHeight = currentHeight;
        morphCurrentHeaderHeight = startHeaderHeight;
        morphCurrentVisualX = startVisualX;
        morphCurrentVisualY = startVisualY;
        morphCurrentCornerRadius = startRadius;
        morphCurrentDigitSize = startDigitTextSize;
        morphCurrentPanelAlpha = panelStartAlpha;
        morphCurrentHeaderAlpha = startHeaderAlpha;
        morphCurrentDigitOffsetX = startDigitOffsetX;
        morphCurrentDigitOffsetY = startDigitOffsetY;
        morphCurrentLogoAlpha = startLogoAlpha;
        morphCurrentLogoOffsetX = startLogoOffsetX;
        morphCurrentLogoOffsetY = startLogoOffsetY;
        morphCurrentLogoWidth = startLogoWidth;
        morphCurrentLogoHeight = startLogoHeight;
        morphCurrentLogoGap = startLogoGap;
        morphCurrentSpacerWidth = startSpacerWidth;
        morphCurrentButtonWidth = startButtonWidth;
        morphCurrentButtonHeight = startButtonHeight;
        morphCurrentLogoScale = startLogoScale;
        morphCurrentButtonScale = startButtonScale;
        morphCurrentBtnOffsetX = startBtnOffsetX;
        morphCurrentBtnOffsetY = startBtnOffsetY;
        morphCurrentBgAlpha = startBgAlpha;

        ValueAnimator animator = ValueAnimator.ofFloat(0f, 1f);
        morphAnimator = animator; animator.setDuration(260L);
        animator.setInterpolator(new LinearInterpolator());
        animator.addUpdateListener(animation -> {
            if (!attached || morphAnimator != animator) return;
            float raw = (Float) animation.getAnimatedValue();
            float t = morphInterpolator.getInterpolation(raw);
            int width = Math.max(1, Math.round(animationStartWidth + (animationTargetWidth - animationStartWidth) * t));
            int height = Math.max(1, Math.round(animationStartHeight + (animationTargetHeight - animationStartHeight) * t));
            int nextHeaderHeight = Math.max(1, Math.round(startHeaderHeight + (animationTargetHeaderHeight - startHeaderHeight) * t));
            int nextScrollHeight = Math.max(0, height - nextHeaderHeight - animationDateHeight);
            FrameLayout.LayoutParams frame = (FrameLayout.LayoutParams) cardContainer.getLayoutParams();
            if (frame.width != width || frame.height != height) {
                frame.width = width; frame.height = height; frame.gravity = Gravity.CENTER; cardContainer.setLayoutParams(frame);
            }
            ViewGroup.LayoutParams hp = header.getLayoutParams();
            if (hp.width != width || hp.height != nextHeaderHeight) {
                hp.width = width; hp.height = nextHeaderHeight; header.setLayoutParams(hp);
            }
            if (animationDateHeight > 0) {
                ViewGroup.LayoutParams dateParams = date.getLayoutParams();
                if (dateParams.width != width) {
                    dateParams.width = width; date.setLayoutParams(dateParams);
                }
            }
            ViewGroup.LayoutParams panelViewportParams = panelScroll.getLayoutParams();
            if (panelViewportParams.width != width || panelViewportParams.height != nextScrollHeight) {
                panelViewportParams.width = width; panelViewportParams.height = nextScrollHeight; panelScroll.setLayoutParams(panelViewportParams);
            }
            applyPanelMorphTransform(width, nextScrollHeight,
                animationPanelReferenceWidth, animationPanelReferenceHeight);
            int nextSpacerWidth = Math.round(startSpacerWidth + (targetSpacerWidth - startSpacerWidth) * t);
            ViewGroup.LayoutParams spacerParams = expandedBalanceSpacer.getLayoutParams();
            if (spacerParams.width != nextSpacerWidth) {
                spacerParams.width = nextSpacerWidth;
                expandedBalanceSpacer.setLayoutParams(spacerParams);
            }
            int nextLogoWidth = Math.round(startLogoWidth + (targetLogoWidth - startLogoWidth) * t);
            int nextLogoHeight = Math.round(startLogoHeight + (targetLogoHeight - startLogoHeight) * t);
            int nextLogoGap = Math.round(startLogoGap + (targetLogoGap - startLogoGap) * t);
            ViewGroup.LayoutParams logoParams = modeIcon.getLayoutParams();
            boolean logoLayoutChanged = logoParams.width != nextLogoWidth || logoParams.height != nextLogoHeight;
            if (logoLayoutChanged) {
                logoParams.width = nextLogoWidth;
                logoParams.height = nextLogoHeight;
            }
            if (logoParams instanceof LinearLayout.LayoutParams) {
                LinearLayout.LayoutParams marginLogo = (LinearLayout.LayoutParams) logoParams;
                if (marginLogo.getMarginEnd() != nextLogoGap) {
                    marginLogo.setMarginEnd(nextLogoGap);
                    logoLayoutChanged = true;
                }
            }
            if (logoLayoutChanged) modeIcon.setLayoutParams(logoParams);
            int nextButtonWidth = Math.round(startButtonWidth + (targetButtonWidth - startButtonWidth) * t);
            int nextButtonHeight = Math.round(startButtonHeight + (targetButtonHeight - startButtonHeight) * t);
            ViewGroup.LayoutParams buttonParams = timerAction.getLayoutParams();
            if (buttonParams.width != nextButtonWidth || buttonParams.height != nextButtonHeight) {
                buttonParams.width = nextButtonWidth;
                buttonParams.height = nextButtonHeight;
                timerAction.setLayoutParams(buttonParams);
            }
            float nextLogoScale = startLogoScale + (endLogoScale - startLogoScale) * t;
            modeIcon.setScaleFactor(nextLogoScale);
            float nextButtonScale = startButtonScale + (endButtonScale - startButtonScale) * t;
            timerAction.setScaleFactor(nextButtonScale);
            float curTx = startCardTx + (endCardTx - startCardTx) * t;
            float curTy = startCardTy + (endCardTy - startCardTy) * t;
            cardContainer.setTranslationX(curTx);
            cardContainer.setTranslationY(curTy);
            float curRadius = startRadius + (endRadius - startRadius) * t;
            android.graphics.drawable.Drawable currentBg = cardContainer.getBackground();
            int curBgAlpha = Math.round(startBgAlpha + (endBgAlpha - startBgAlpha) * t);
            if (currentBg instanceof GradientDrawable) {
                GradientDrawable surface = (GradientDrawable) currentBg;
                surface.setCornerRadius(curRadius);
                surface.setAlpha(curBgAlpha);
            } else if (currentBg != null) {
                currentBg.setAlpha(curBgAlpha);
            }
            float curHeaderAlpha = startHeaderAlpha + (endHeaderAlpha - startHeaderAlpha) * t;
            header.setAlpha(curHeaderAlpha);
            if (animationDateHeight > 0) date.setAlpha(curHeaderAlpha);
            float nextTextSize = startDigitTextSize + (animationTargetDigitTextSize - startDigitTextSize) * t;
            if (Math.abs(nextTextSize - lastMorphAppliedTextSize) >= 0.4f || t >= 0.999f) {
                value.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, nextTextSize);
                lastMorphAppliedTextSize = nextTextSize;
            }
            float curDigitOx = startDigitOffsetX + (endDigitOffsetX - startDigitOffsetX) * t;
            float curDigitOy = startDigitOffsetY + (endDigitOffsetY - startDigitOffsetY) * t;
            value.setTranslationX(curDigitOx);
            value.setTranslationY(curDigitOy);
            float curLogoOx = startLogoOffsetX + (endLogoOffsetX - startLogoOffsetX) * t;
            float curLogoOy = startLogoOffsetY + (endLogoOffsetY - startLogoOffsetY) * t;
            modeIcon.setTranslationX(curLogoOx);
            modeIcon.setTranslationY(curLogoOy);
            float curBtnOx = startBtnOffsetX + (endBtnOffsetX - startBtnOffsetX) * t;
            float curBtnOy = startBtnOffsetY + (endBtnOffsetY - startBtnOffsetY) * t;
            timerAction.setTranslationX(curBtnOx);
            timerAction.setTranslationY(curBtnOy);
            float incoming = Math.max(0f, Math.min(1f, (raw - 0.10f) / 0.65f));
            float outgoing = Math.max(0f, Math.min(1f, (raw - 0.15f) / 0.55f));
            float nextPanelAlpha = targetExpanded ? panelStartAlpha + (1f - panelStartAlpha) * incoming
                : panelStartAlpha * (1f - outgoing);
            panel.setAlpha(nextPanelAlpha);
            panel.setTranslationY(0f);
            float curLogoAlpha = startLogoAlpha + (endLogoAlpha - startLogoAlpha) * (targetExpanded ? incoming : outgoing);
            if (compactLogoHidden || Math.abs(endLogoAlpha - startLogoAlpha) > 0.001f) {
                modeIcon.setAlpha(curLogoAlpha);
            }
            morphCurrentWidth = width;
            morphCurrentHeight = height;
            morphCurrentHeaderHeight = nextHeaderHeight;
            morphCurrentVisualX = Math.round(unionCenterX + curTx - width / 2f);
            morphCurrentVisualY = Math.round(unionCenterY + curTy - height / 2f);
            morphCurrentCornerRadius = curRadius;
            morphCurrentDigitSize = nextTextSize;
            morphCurrentPanelAlpha = nextPanelAlpha;
            morphCurrentHeaderAlpha = curHeaderAlpha;
            morphCurrentDigitOffsetX = curDigitOx;
            morphCurrentDigitOffsetY = curDigitOy;
            morphCurrentLogoAlpha = curLogoAlpha;
            morphCurrentLogoOffsetX = curLogoOx;
            morphCurrentLogoOffsetY = curLogoOy;
            morphCurrentLogoWidth = nextLogoWidth;
            morphCurrentLogoHeight = nextLogoHeight;
            morphCurrentLogoGap = nextLogoGap;
            morphCurrentSpacerWidth = nextSpacerWidth;
            morphCurrentButtonWidth = nextButtonWidth;
            morphCurrentButtonHeight = nextButtonHeight;
            morphCurrentLogoScale = nextLogoScale;
            morphCurrentButtonScale = nextButtonScale;
            morphCurrentBtnOffsetX = curBtnOx;
            morphCurrentBtnOffsetY = curBtnOy;
            morphCurrentBgAlpha = curBgAlpha;
        });
        animator.addListener(new android.animation.AnimatorListenerAdapter() {
            private boolean cancelled;
            @Override public void onAnimationCancel(android.animation.Animator animation) {
                cancelled = true;
                if (!cancellingMorphForReversal && !targetExpanded && morphAnimator == animator && attached)
                    finishMorph(false, compactMetrics.widthPx, compactMetrics.heightPx,
                        animationTargetX, animationTargetY, animationTargetDigitTextSize);
            }
            @Override public void onAnimationEnd(android.animation.Animator animation) {
                if (!cancelled && morphAnimator == animator && attached)
                    finishMorph(targetExpanded, animationTargetWidth, animationTargetHeight, animationTargetX, animationTargetY, animationTargetDigitTextSize);
            }
        });
        animator.start();
        if (targetExpanded) handler.postDelayed(collapse, COLLAPSE_DELAY_MS);
    }

    private float computeTargetDigitTextSizePx(JSONObject settings, boolean targetExpanded, float expandedScale,
                                               int targetWidth, int targetHeaderHeight) {
        ViewMetrics base = baseMetrics.get(value);
        float baseSize = base != null && base.textSize > 0f ? base.textSize
            : android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP, 19f,
                context.getResources().getDisplayMetrics());
        if (!targetExpanded) {
            float overallScale = compactEffectiveScale(settings);
            int digitPct = Math.max(40, Math.min(350, settings.optInt("compactDigitSizePct", 100)));
            float minimumDigitPx = android.util.TypedValue.applyDimension(
                android.util.TypedValue.COMPLEX_UNIT_SP, 8f * overallScale, context.getResources().getDisplayMetrics());
            return Math.max(minimumDigitPx, baseSize * overallScale * digitPct / 100f);
        }
        float desiredSize = baseSize * expandedScale;
        CharSequence text = value.getText();
        if (text == null || text.length() == 0) return desiredSize;
        int availableWidth = targetWidth - header.getPaddingLeft() - header.getPaddingRight()
            - expandedSiblingSize(modeIcon, 10, true) - expandedSiblingSize(timerAction, 18, true)
            - dp(62);
        int availableHeight = targetHeaderHeight - value.getPaddingTop() - value.getPaddingBottom();
        if (availableWidth <= 0 || availableHeight <= 0) return desiredSize;
        android.text.TextPaint measurePaint = new android.text.TextPaint(value.getPaint());
        measurePaint.setTextSize(desiredSize);
        float fittedSize = desiredSize;
        float measuredWidth = measurePaint.measureText(text.toString());
        if (measuredWidth > availableWidth && measuredWidth > 0f) {
            fittedSize = Math.min(fittedSize, desiredSize * availableWidth / measuredWidth * 0.96f);
        }
        android.graphics.Paint.FontMetrics metrics = measurePaint.getFontMetrics();
        float measuredHeight = metrics.descent - metrics.ascent;
        if (measuredHeight > availableHeight && measuredHeight > 0f) {
            fittedSize = Math.min(fittedSize, desiredSize * availableHeight / measuredHeight * 0.96f);
        }
        float minimumTextSize = android.util.TypedValue.applyDimension(
            android.util.TypedValue.COMPLEX_UNIT_SP, 10f, context.getResources().getDisplayMetrics());
        float widthFloor = availableWidth * desiredSize / Math.max(1f, measuredWidth);
        float heightFloor = availableHeight * desiredSize / Math.max(1f, measuredHeight);
        float safeMinimum = Math.min(minimumTextSize, Math.min(widthFloor, heightFloor));
        return Math.max(safeMinimum, fittedSize);
    }

    private boolean isTimerOrCountdownMode() {
        String mode = engine.getState().optString("mode", "clock");
        return "timer".equals(mode) || "countdown".equals(mode);
    }

    private void finishMorph(boolean targetExpanded, int targetWidth, int targetHeight, int targetX, int targetY, float targetDigitTextSize) {
        morphInProgress = false;
        morphAnimator = null;
        handler.removeCallbacks(collapse);
        JSONObject settings = engine.getSettings();
        cardContainer.setScaleX(1f); cardContainer.setScaleY(1f);
        cardContainer.setTranslationX(0f); cardContainer.setTranslationY(0f);
        if (morphActiveLayer) {
            cardContainer.setLayerType(View.LAYER_TYPE_NONE, null);
            morphActiveLayer = false;
        }
        timerAction.setVisibility(View.VISIBLE); timerAction.setAlpha(1f);
        timerAction.setScaleX(1f); timerAction.setScaleY(1f);
        modeIcon.setAlpha(1f); modeIcon.setScaleX(1f); modeIcon.setScaleY(1f);
        header.setAlpha(1f);
        panel.setAlpha(1f); panel.setTranslationY(0f);
        panel.setScaleX(1f); panel.setScaleY(1f); panel.setTranslationX(0f);
        if (targetExpanded) {
            float scale = expandedScaleForSize(Math.min(maxAllowedSizePct(), settings.optInt("sizePct", 100)));
            int dateHeight = date.getVisibility() == View.VISIBLE ? Math.max(date.getMeasuredHeight(), dp(16)) : 0;
            int headerHeight = Math.min(Math.round(dp(44) * scale),
                Math.max(dp(1), safeArea().height() - dateHeight - dp(8) - dp(1)));
            int panelScrollHeight = Math.max(0, targetHeight - headerHeight - dateHeight);
            ViewGroup.LayoutParams hp = header.getLayoutParams();
            hp.width = targetWidth; hp.height = headerHeight; header.setLayoutParams(hp);
            ViewGroup.LayoutParams dateParams = date.getLayoutParams();
            dateParams.width = targetWidth; date.setLayoutParams(dateParams);
            ViewGroup.LayoutParams panelLayout = panel.getLayoutParams();
            panelLayout.width = targetWidth; panel.setLayoutParams(panelLayout);
            ViewGroup.LayoutParams panelScrollLayout = panelScroll.getLayoutParams();
            panelScrollLayout.width = targetWidth; panelScrollLayout.height = panelScrollHeight;
            panelScroll.setLayoutParams(panelScrollLayout);
            FrameLayout.LayoutParams cp = (FrameLayout.LayoutParams) cardContainer.getLayoutParams();
            cp.width = targetWidth; cp.height = targetHeight; cp.gravity = Gravity.CENTER; cardContainer.setLayoutParams(cp);
            params.width = targetWidth; params.height = targetHeight; params.x = targetX; params.y = targetY;
            panel.setVisibility(View.VISIBLE); panelScroll.setVisibility(View.VISIBLE);
            modeIcon.setVisibility(View.VISIBLE);
            modeIcon.setTranslationX(0f); modeIcon.setTranslationY(0f);
            timerAction.setTranslationX(0f); timerAction.setTranslationY(0f);
            value.setTranslationX(0f); value.setTranslationY(0f);
            value.setPadding(0, 0, 0, 0);
            value.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, targetDigitTextSize);
            expandedBalanceSpacer.setVisibility(View.VISIBLE);
            ViewGroup.LayoutParams spacerLayout = expandedBalanceSpacer.getLayoutParams();
            spacerLayout.width = dp(62);
            expandedBalanceSpacer.setLayoutParams(spacerLayout);
            if (cardContainer.getBackground() instanceof GradientDrawable) {
                GradientDrawable bg = (GradientDrawable) cardContainer.getBackground();
                bg.setCornerRadius(dp(22));
                bg.setAlpha(255);
            }
            appliedExpandedScale = scale;
            appliedExpandedWidth = targetWidth;
            appliedDigitExpandedState = true;
            lastAppliedCompactAlpha = 1f;
            lastAppliedBgAlpha = 255;
            lastCustomHeaderWidth = -1;
            lastCustomHeaderHeight = -1;
            applyCompactControlCustomization(settings);
            updateLayout(); savePosition();
            boolean shouldWave = panelActive && screenInteractive && !reducedMotion;
            if (waveformLeft != null) waveformLeft.setRunning(shouldWave);
            if (waveformRight != null) waveformRight.setRunning(shouldWave);
            handler.postDelayed(collapse, COLLAPSE_DELAY_MS);
        } else {
            panel.setVisibility(View.GONE); panelScroll.setVisibility(View.GONE);
            if (waveformLeft != null) waveformLeft.stop();
            if (waveformRight != null) waveformRight.stop();
            expandedBalanceSpacer.setVisibility(View.GONE);
            appliedExpandedScale = -1f;
            appliedExpandedWidth = -1;
            appliedDigitExpandedState = false;
            lastCustomHeaderWidth = -1;
            lastCustomHeaderHeight = -1;
            appliedLogoVisibility = -1;
            appliedDigitTransX = Float.NaN;
            appliedDigitTransY = Float.NaN;
            lastAppliedCompactAlpha = -1f;
            lastAppliedBgAlpha = -1;
            int centerX = hasPreExpandAnchor ? preExpandCenterX : targetX + targetWidth / 2;
            int centerY = hasPreExpandAnchor ? preExpandCenterY : targetY + targetHeight / 2;
            applyCompactLayoutImmediate(settings, centerX, centerY);
            hasPreExpandAnchor = false;
            savePosition();
        }
    }

    private void cancelMorphAnimatorForReversal() {
        if (morphAnimator == null) return;
        ValueAnimator running = morphAnimator;
        cancellingMorphForReversal = true;
        try {
            running.cancel();
        } finally {
            cancellingMorphForReversal = false;
        }
        if (morphAnimator == running) morphAnimator = null;
    }

    private void cancelMorphAnimator() {
        if (morphAnimator == null) return;
        ValueAnimator running = morphAnimator;
        running.cancel();
        if (morphAnimator == running) morphAnimator = null;
        if (!morphInProgress) return;
        int width = Math.max(1, morphCurrentWidth > 0 ? morphCurrentWidth : cardWidthPx());
        int height = Math.max(1, morphCurrentHeight > 0 ? morphCurrentHeight : cardHeightPx());
        int centerX = params.x + Math.max(1, params.width) / 2, centerY = params.y + Math.max(1, params.height) / 2;
        FrameLayout.LayoutParams cp = (FrameLayout.LayoutParams) cardContainer.getLayoutParams();
        cp.width = width; cp.height = height; cp.gravity = Gravity.CENTER; cardContainer.setLayoutParams(cp);
        cardContainer.setTranslationX(0f); cardContainer.setTranslationY(0f);
        params.width = width; params.height = height; params.x = centerX - width / 2; params.y = centerY - height / 2;
        if (morphActiveLayer) {
            cardContainer.setLayerType(View.LAYER_TYPE_NONE, null);
            morphActiveLayer = false;
        } else {
            cardContainer.setLayerType(View.LAYER_TYPE_NONE, null);
        }
        morphInProgress = false;
        updateLayout();
    }

    private void command(String mode, String action) {
        try {
            JSONObject command = new JSONObject();
            command.put("type", mode);
            command.put("action", action);
            service.applyCommand(command);
            FloatingClockPlugin.emitState(engine.getState());
        } catch (org.json.JSONException error) {
            android.util.Log.e("FloatingClockOverlay", "Could not apply overlay action.", error);
        }
    }

    private void addMinute() {
        try {
            JSONObject command = new JSONObject();
            command.put("type", "countdown");
            command.put("action", "add");
            command.put("addMs", 60_000L);
            service.applyCommand(command);
            FloatingClockPlugin.emitState(engine.getState());
        } catch (org.json.JSONException error) {
            android.util.Log.e("FloatingClockOverlay", "Could not add countdown time.", error);
        }
    }

    private void setMode(String mode) {
        try {
            JSONObject command = new JSONObject().put("type", "setMode").put("mode", mode);
            service.applyCommand(command);
            FloatingClockPlugin.emitState(engine.getState());
        } catch (org.json.JSONException error) {
            android.util.Log.e("FloatingClockOverlay", "Could not change clock mode.", error);
        }
    }

    private void toggleLock(JSONObject settings) {
        try {
            service.enqueueFastPatch(new JSONObject().put("lockPosition",
                !settings.optBoolean("lockPosition", false)), true);
        } catch (org.json.JSONException error) {
            android.util.Log.e("FloatingClockOverlay", "Could not update position lock.", error);
        }
    }

    private void toggleSnapToEdge() {
        try {
            boolean enabled = !engine.getSettings().optBoolean("snapToEdge", true);
            service.enqueueFastPatch(new JSONObject().put("snapToEdge", enabled), true);
            if (enabled) snapToNearestEdge();
        } catch (org.json.JSONException error) {
            android.util.Log.e("FloatingClockOverlay", "Could not update snap preference.", error);
        }
    }

    private boolean handleDrag(View view, MotionEvent event) {
        if (!attached || dismissing) return true;
        switch (event.getActionMasked()) {
            case MotionEvent.ACTION_DOWN:
                handler.removeCallbacks(collapse);
                cancelSnapAnimation();
                downX = event.getRawX();
                downY = event.getRawY();
                downLeft = params.x;
                downTop = params.y;
                dragging = false;
                downOnTimerAction = isTimerActionTap(event);
                dragEnabled = !engine.getSettings().optBoolean("lockPosition", false);
                return true;
            case MotionEvent.ACTION_POINTER_DOWN:
                if (event.getPointerCount() >= 2) {
                    beginPinch(event);
                    return true;
                }
                return true;
            case MotionEvent.ACTION_MOVE:
                if (pinching) {
                    updatePinch(event);
                    return true;
                }
                // Once a pinch has ended, consume the remaining one-finger gesture.
                // Reusing the original ACTION_DOWN coordinates here would turn the
                // tail of a pinch into an unintended drag.
                if (suppressTapAfterPinch) return true;
                float dx = event.getRawX() - downX;
                float dy = event.getRawY() - downY;
                // Track movement even while position is locked so a swipe is never dispatched as a tap.
                if (!dragging && Math.hypot(dx, dy) > touchSlop) dragging = true;
                if (dragEnabled && dragging) {
                    params.x = downLeft + Math.round(dx);
                    params.y = downTop + Math.round(dy);
                    clampPosition();
                    updateLayout();
                    if (expanded) { preExpandCenterX=params.x+params.width/2; preExpandCenterY=params.y+params.height/2; }
                }
                return true;
            case MotionEvent.ACTION_POINTER_UP:
                if (pinching && event.getPointerCount() <= 2) finishPinch();
                return true;
            case MotionEvent.ACTION_UP:
            case MotionEvent.ACTION_CANCEL:
                if (pinching) finishPinch();
                if (suppressTapAfterPinch) {
                    suppressTapAfterPinch = false;
                    dragging = false;
                    downOnTimerAction = false;
                    return true;
                }
                boolean cancelled = event.getActionMasked() == MotionEvent.ACTION_CANCEL;
                if (dragging && dragEnabled && !cancelled
                    && engine.getSettings().optBoolean("snapToEdge", true)) snapToNearestEdge();
                else if (!dragging || dragEnabled) savePosition();
                if (!dragging && event.getActionMasked() == MotionEvent.ACTION_UP) {
                    // The drag listener owns the gesture stream, so explicitly dispatch
                    // the completed tap through the real clickable view. This preserves
                    // normal click semantics without allowing ACTION_MOVE to be mistaken
                    // for a tap.
                    if (downOnTimerAction) {
                        if (isTimerActionTap(event)) timerAction.performClick();
                    } else {
                        header.performClick();
                    }
                }
                else if (expanded) handler.postDelayed(collapse, COLLAPSE_DELAY_MS);
                dragging = false;
                downOnTimerAction = false;
                return true;
            default:
                return true;
        }
    }

    private void beginPinch(MotionEvent event) {
        if (pinching || expanded) return;
        handler.removeCallbacks(collapse);
        cancelSnapAnimation();
        pinching = true;
        suppressTapAfterPinch = true;
        float deltaX = event.getX(1) - event.getX(0);
        float deltaY = event.getY(1) - event.getY(0);
        pinchStartDistance = Math.max(dp(24), (float) Math.hypot(deltaX, deltaY));
        pinchStartSizePct = Math.max(50,
            Math.min(maxAllowedSizePct(), engine.getSettings().optInt("sizePct", 100)));
        pinchSizePct = pinchStartSizePct;
    }

    private void updatePinch(MotionEvent event) {
        if (event.getPointerCount() < 2 || expanded) return;
        float deltaX = event.getX(1) - event.getX(0);
        float deltaY = event.getY(1) - event.getY(0);
        float distance = (float) Math.hypot(deltaX, deltaY);
        int nextSizePct = Math.max(50, Math.min(maxAllowedSizePct(),
            Math.round(pinchStartSizePct * distance / pinchStartDistance)));
        if (nextSizePct == pinchSizePct) return;

        pinchSizePct = nextSizePct;
        // Reuse the canonical sizing path so the card, WindowManager bounds,
        // digit metrics and position anchor all update as one measured change.
        // The old pinch-only path resized the header but left the card/window
        // at their previous fixed dimensions, which could clip the enlarged view.
        JSONObject settings = engine.getSettings();
        applyScaleAndPalette(engine.getSettings());
        applyCompactDigitScale(nextSizePct);
        cardContainer.setBackground(background(false, settings));
        applyCompactOpacity(settings);
        clampPosition();
        updateLayout();
    }

    private void finishPinch() {
        if (!pinching) return;
        pinching = false;
        if (expanded) {
            handler.postDelayed(collapse, COLLAPSE_DELAY_MS);
            return;
        }
        try {
            service.enqueueFastPatch(new JSONObject().put("sizePct", pinchSizePct), true);
            savePosition();
            if (expanded) handler.postDelayed(collapse, COLLAPSE_DELAY_MS);
        } catch (org.json.JSONException error) {
            android.util.Log.e("FloatingClockOverlay", "Could not save pinch size.", error);
            appliedSizePct = -1;
            refresh();
        }
    }

    private boolean isTimerActionTap(MotionEvent event) {
        if (timerAction.getVisibility() != View.VISIBLE) return false;
        View parent = timerAction.getParent() instanceof View ? (View) timerAction.getParent() : null;
        float parentLeft = parent != null ? parent.getLeft() + parent.getTranslationX() : 0f;
        float parentTop = parent != null ? parent.getTop() + parent.getTranslationY() : 0f;
        View ancestor = parent != null && parent.getParent() instanceof View ? (View) parent.getParent() : null;
        while (ancestor != null && ancestor != header) {
            parentLeft += ancestor.getLeft() + ancestor.getTranslationX();
            parentTop += ancestor.getTop() + ancestor.getTranslationY();
            ancestor = ancestor.getParent() instanceof View ? (View) ancestor.getParent() : null;
        }
        float centerX = parentLeft + timerAction.getLeft() + timerAction.getWidth() / 2f + timerAction.getTranslationX();
        float centerY = parentTop + timerAction.getTop() + timerAction.getHeight() / 2f + timerAction.getTranslationY();
        float halfWidth = Math.max(dp(20), timerAction.getWidth() * timerAction.getScaleX() / 2f);
        float halfHeight = Math.max(dp(20), timerAction.getHeight() * timerAction.getScaleY() / 2f);
        return Math.abs(event.getX() - centerX) <= halfWidth && Math.abs(event.getY() - centerY) <= halfHeight;
    }

    private void performTimerAction() {
        String mode = engine.getState().optString("mode", "clock");
        if ("clock".equals(mode)) {
            setMode("timer");
            mode = "timer";
        }
        if (expanded) {
            if ("countdown".equals(mode)) service.startService(new Intent(service, FloatingClockService.class).setAction(FloatingClockService.ACTION_STOP_ALERT));
            command(mode, "reset");
            return;
        }
        JSONObject countdown = engine.getState().optJSONObject("countdown");
        if ("countdown".equals(mode) && countdown != null && countdown.optBoolean("finished", false)) {
            service.startService(new Intent(service, FloatingClockService.class).setAction(FloatingClockService.ACTION_STOP_ALERT));
        }
        // The compact operation is a resumable Stop/Start cycle for both modes.
        OverlayIcon previousIcon = timerActionType;
        command(mode, "compactCycle");
        if (!expanded && !reducedMotion && previousIcon != timerActionType && timerAction != null) {
            timerAction.animate().cancel();
            timerAction.setScaleX(0.82f);
            timerAction.setScaleY(0.82f);
            timerAction.setAlpha(0.65f);
            timerAction.animate().scaleX(1f).scaleY(1f).alpha(1f)
                .setInterpolator(snapInterpolator).setDuration(150L).start();
        }
    }

    private void snapToNearestEdge() {
        if (!attached || dismissing || morphInProgress) return;
        updateReducedMotion();
        android.graphics.Rect bounds = safeArea();
        int width = cardWidthPx();
        int height = cardHeightPx();
        int maximumX = Math.max(bounds.left, bounds.right - width);
        int maximumY = Math.max(bounds.top, bounds.bottom - height);
        snapStartX = params.x;
        snapStartY = params.y;
        snapEndX = params.x + width / 2 < (bounds.left + bounds.right) / 2 ? bounds.left : maximumX;
        snapEndY = Math.max(bounds.top, Math.min(maximumY, params.y));
        cancelSnapAnimation();
        if (reducedMotion || (snapStartX == snapEndX && snapStartY == snapEndY)) {
            params.x = snapEndX;
            params.y = snapEndY;
            updateLayout();
            if (expanded) { preExpandCenterX = params.x + params.width / 2; preExpandCenterY = params.y + params.height / 2; }
            savePosition();
            return;
        }
        snapStartAt = SystemClock.uptimeMillis();
        scheduleSnapFrame();
    }

    private void fitExpandedPanelToSafeArea() {
        if (!expanded || panel == null || panelScroll == null || header == null
            || cardContainer == null || params == null) return;
        android.graphics.Rect safe = safeArea();
        int width = Math.max(dp(1), Math.min(safe.width(), expandedWidthPx(engine.getSettings())));
        ViewGroup.LayoutParams currentHeaderLayout = header.getLayoutParams();
        int headerHeight = currentHeaderLayout != null && currentHeaderLayout.height > 0
            ? currentHeaderLayout.height
            : (header.getHeight() > 0 ? header.getHeight() : dp(44));
        int dateHeight = date.getVisibility() == View.VISIBLE ? Math.max(date.getMeasuredHeight(), dp(16)) : 0;
        headerHeight = Math.min(headerHeight,
            Math.max(dp(1), safe.height() - dateHeight - dp(8) - dp(1)));

        ViewGroup.LayoutParams headerLayout = header.getLayoutParams();
        headerLayout.width = width;
        headerLayout.height = headerHeight;
        header.setLayoutParams(headerLayout);
        ViewGroup.LayoutParams dateLayout = date.getLayoutParams();
        dateLayout.width = width;
        date.setLayoutParams(dateLayout);
        ViewGroup.LayoutParams panelLayout = panel.getLayoutParams();
        panelLayout.width = width;
        panel.setLayoutParams(panelLayout);
        panel.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(0, View.MeasureSpec.UNSPECIFIED));

        int maxPanelHeight = Math.max(dp(1), safe.height() - headerHeight - dateHeight - dp(8));
        ViewGroup.LayoutParams panelViewportLayout = panelScroll.getLayoutParams();
        panelViewportLayout.width = width;
        panelViewportLayout.height = Math.min(panel.getMeasuredHeight(), maxPanelHeight);
        panelScroll.setLayoutParams(panelViewportLayout);

        FrameLayout.LayoutParams cardLayout = (FrameLayout.LayoutParams) cardContainer.getLayoutParams();
        cardLayout.width = width;
        cardLayout.height = ViewGroup.LayoutParams.WRAP_CONTENT;
        cardContainer.setLayoutParams(cardLayout);
        cardContainer.measure(View.MeasureSpec.makeMeasureSpec(width, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(Math.max(dp(1), safe.height()), View.MeasureSpec.AT_MOST));
        params.width = width;
        params.height = Math.min(safe.height(), Math.max(dp(1), cardContainer.getMeasuredHeight()));
    }

    private void clampPosition() {
        android.graphics.Rect bounds = safeArea();
        params.x = Math.max(bounds.left, Math.min(Math.max(bounds.left, bounds.right - cardWidthPx()), params.x));
        params.y = Math.max(bounds.top, Math.min(Math.max(bounds.top, bounds.bottom - cardHeightPx()), params.y));
    }

    private int cardWidthPx() {
        if (cardContainer == null) return 0;
        if (!morphInProgress && params != null && params.width > 0) return params.width;
        return cardContainer.getWidth() > 0 ? cardContainer.getWidth() : cardContainer.getMeasuredWidth();
    }

    private int cardHeightPx() {
        if (cardContainer == null) return 0;
        if (!morphInProgress && params != null && params.height > 0) return params.height;
        return cardContainer.getHeight() > 0 ? cardContainer.getHeight() : cardContainer.getMeasuredHeight();
    }

    private int[] screenBounds() {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowMetrics metrics = windowManager.getCurrentWindowMetrics();
            android.graphics.Rect rect = metrics.getBounds();
            return new int[]{rect.width(), rect.height()};
        }
        android.util.DisplayMetrics metrics = context.getResources().getDisplayMetrics();
        return new int[]{metrics.widthPixels, metrics.heightPixels};
    }

    private android.graphics.Rect safeArea() {
        int[] bounds = screenBounds();
        int left = 0;
        int top = 0;
        int right = bounds[0];
        int bottom = bounds[1];
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            WindowInsets insets = windowManager.getCurrentWindowMetrics().getWindowInsets();
            android.graphics.Insets safe = insets.getInsetsIgnoringVisibility(
                WindowInsets.Type.statusBars() | WindowInsets.Type.navigationBars() | WindowInsets.Type.displayCutout());
            left = safe.left;
            top = safe.top;
            right -= safe.right;
            bottom -= safe.bottom;
        } else {
            top = dimension("status_bar_height", dp(24));
            bottom -= dimension("navigation_bar_height", 0);
            WindowInsets insets = Build.VERSION.SDK_INT >= Build.VERSION_CODES.M && root != null
                ? root.getRootWindowInsets() : null;
            if (insets != null) {
                left = insets.getSystemWindowInsetLeft();
                top = Math.max(top, insets.getSystemWindowInsetTop());
                right -= insets.getSystemWindowInsetRight();
                bottom -= insets.getSystemWindowInsetBottom();
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P && insets.getDisplayCutout() != null) {
                    android.view.DisplayCutout cutout = insets.getDisplayCutout();
                    left = Math.max(left, cutout.getSafeInsetLeft());
                    top = Math.max(top, cutout.getSafeInsetTop());
                    right = Math.min(right, bounds[0] - cutout.getSafeInsetRight());
                    bottom = Math.min(bottom, bounds[1] - cutout.getSafeInsetBottom());
                }
            }
        }
        return new android.graphics.Rect(left, top, Math.max(left, right), Math.max(top, bottom));
    }

    private int safeTop() {
        return safeArea().top + dp(8);
    }

    private int dimension(String name, int fallback) {
        int resource = context.getResources().getIdentifier(name, "dimen", "android");
        return resource > 0 ? context.getResources().getDimensionPixelSize(resource) : fallback;
    }

    private WindowManager.LayoutParams createWindowParams() {
        int type = Build.VERSION.SDK_INT >= Build.VERSION_CODES.O
            ? WindowManager.LayoutParams.TYPE_APPLICATION_OVERLAY
            : WindowManager.LayoutParams.TYPE_PHONE;
        WindowManager.LayoutParams value = new WindowManager.LayoutParams(
            WindowManager.LayoutParams.WRAP_CONTENT, WindowManager.LayoutParams.WRAP_CONTENT, type,
            WindowManager.LayoutParams.FLAG_NOT_FOCUSABLE
                | WindowManager.LayoutParams.FLAG_NOT_TOUCH_MODAL
                | WindowManager.LayoutParams.FLAG_LAYOUT_IN_SCREEN,
            PixelFormat.TRANSLUCENT);
        value.gravity = Gravity.TOP | Gravity.START;
        // The overlay drives every position change itself (drag, edge snap, and the
        // compact/expanded morph). Opt out of WindowManagerService's independent
        // window_move_from_decor animation so relayouts land immediately instead of
        // sliding behind the in-view morph and visibly bouncing the card.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            value.setCanPlayMoveAnimation(false);
        } else {
            // PRIVATE_FLAG_NO_MOVE_ANIMATION; the public setter is only available on API 34+.
            // Best-effort reflection keeps older platforms from bailing out if an OEM hides it.
            try {
                java.lang.reflect.Field privateFlags =
                    WindowManager.LayoutParams.class.getField("privateFlags");
                privateFlags.setInt(value, privateFlags.getInt(value) | 1 << 6);
            } catch (ReflectiveOperationException | RuntimeException ignored) {
                // The platform may still animate this window's movement.
            }
        }
        value.setTitle(context.getString(R.string.floating_clock_window_title));
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            value.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS;
        } else if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) {
            value.layoutInDisplayCutoutMode = WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES;
        }
        return value;
    }

    private void restorePosition() {
        android.content.SharedPreferences prefs = context.getSharedPreferences(
            "math_master_floating_clock_v1", Context.MODE_PRIVATE);
        int savedX = Integer.MIN_VALUE;
        int savedY = Integer.MIN_VALUE;
        try { savedX = prefs.getInt("overlay_x", Integer.MIN_VALUE); } catch (ClassCastException ignored) {}
        try { savedY = prefs.getInt("overlay_y", Integer.MIN_VALUE); } catch (ClassCastException ignored) {}
        boolean hasSavedPosition = savedX != Integer.MIN_VALUE && savedY != Integer.MIN_VALUE;
        // Migrate only the old first-launch top-left default. A deliberately
        // moved overlay keeps its saved location.
        boolean legacyTopLeftDefault = hasSavedPosition
            && Math.abs(savedX - dp(16)) <= dp(2)
            && Math.abs(savedY - (safeTop() + dp(70))) <= dp(4);
        boolean useSafeDefault = !hasSavedPosition || legacyTopLeftDefault;
        JSONObject settings = engine.getSettings();
        int fallbackWidth = dp(effectiveCompactWidthDp(settings.optInt("compactWidthDp", 144)));
        int fallbackHeight = dp(Math.max(24, Math.min(160, settings.optInt("compactHeightDp", 40))));
        if (useSafeDefault) {
            android.graphics.Rect bounds = safeArea();
            params.x = Math.max(bounds.left, bounds.right - fallbackWidth - dp(16));
            params.y = Math.max(bounds.top, bounds.bottom - fallbackHeight - dp(88));
        } else {
            params.x = savedX;
            params.y = savedY;
        }
        root.post(() -> {
            if (!attached || dismissing || morphInProgress) return;
            if (useSafeDefault) {
                android.graphics.Rect bounds = safeArea();
                int width = cardWidthPx() > 0 ? cardWidthPx() : fallbackWidth;
                int height = cardHeightPx() > 0 ? cardHeightPx() : fallbackHeight;
                params.x = Math.max(bounds.left, bounds.right - width - dp(16));
                params.y = Math.max(bounds.top, bounds.bottom - height - dp(88));
            }
            clampPosition();
            updateLayout();
            if (useSafeDefault) savePosition();
        });
    }

    private void savePosition() {
        context.getSharedPreferences("math_master_floating_clock_v1", Context.MODE_PRIVATE).edit()
            .putInt("overlay_x", params.x).putInt("overlay_y", params.y).apply();
    }

    private void rememberWindowBounds() {
        if (params == null) return;
        lastWindowWidth = params.width;
        lastWindowHeight = params.height;
        lastWindowX = params.x;
        lastWindowY = params.y;
    }

    private void updateLayout() {
        if (!attached || params == null) return;
        if (params.width == lastWindowWidth && params.height == lastWindowHeight
            && params.x == lastWindowX && params.y == lastWindowY) return;
        try {
            // Avoid WindowManager work unless one of the actual window bounds changed.
            windowManager.updateViewLayout(root, params);
            rememberWindowBounds();
        }
        catch (WindowManager.BadTokenException | IllegalArgumentException | SecurityException error) {
            dismiss();
            service.onOverlayWindowUnavailable();
        }
    }

    private void applyAppearanceImmediate(JSONObject settings) {
        applyScaleAndPalette(settings);
        applyCompactOpacity(settings);
        fitCompactDigitsToContainer();
    }

    /** Measures the compact row at its natural width; the outer pill owns visual clipping. */
    private static final class UnconstrainedCompactHost extends FrameLayout {
        UnconstrainedCompactHost(Context context) {
            super(context);
            setClipChildren(false);
            setClipToPadding(false);
        }

        @Override
        protected void measureChildWithMargins(View child, int parentWidthMeasureSpec, int widthUsed,
                                               int parentHeightMeasureSpec, int heightUsed) {
            int unspecified = MeasureSpec.makeMeasureSpec(0, MeasureSpec.UNSPECIFIED);
            child.measure(unspecified, unspecified);
        }
    }

    private void setCompactValueText(String text) {
        if (value == null || TextUtils.equals(value.getText(), text)) return;
        int previousLength = value.getText().length();
        value.setText(text);
        if (previousLength != text.length()) requestCompactTextLayout();
    }

    private void requestCompactTextLayout() {
        if (value != null) value.requestLayout();
        if (compactRow != null) compactRow.requestLayout();
        if (compactHost != null) compactHost.requestLayout();
    }

    private static final class CompactMetrics {
        final int widthPx, heightPx, cornerRadiusPx, digitTextPx, logoPx, buttonBoxPx, buttonIconPx;
        final int padH, padV, gap1, gap2;
        final float digitOffsetX, digitOffsetY;
        CompactMetrics(int widthPx, int heightPx, int cornerRadiusPx, int digitTextPx, int logoPx,
                       int buttonBoxPx, int buttonIconPx, int padH, int padV, int gap1, int gap2,
                       float digitOffsetX, float digitOffsetY) {
            this.widthPx=widthPx; this.heightPx=heightPx; this.cornerRadiusPx=cornerRadiusPx;
            this.digitTextPx=digitTextPx; this.logoPx=logoPx; this.buttonBoxPx=buttonBoxPx;
            this.buttonIconPx=buttonIconPx; this.padH=padH; this.padV=padV; this.gap1=gap1; this.gap2=gap2;
            this.digitOffsetX=digitOffsetX; this.digitOffsetY=digitOffsetY;
        }
    }

    /** Single deterministic source for every compact measurement and morph endpoint. */
    private CompactMetrics computeCompactMetrics(JSONObject config) {
        float scale = Math.max(0.50f, Math.min(2.20f, config.optInt("sizePct", 100) / 100f));
        float density = context.getResources().getDisplayMetrics().density;
        int screenWidth = screenBounds()[0], screenHeight = screenBounds()[1];
        int maxSafeWidth = Math.max(dp(48), Math.min(safeArea().width(), screenWidth - dp(12)));
        int maxSafeHeight = Math.max(dp(20), Math.min(safeArea().height(), Math.round(screenHeight * 0.45f)));
        int width = Math.max(dp(48), Math.min(maxSafeWidth, Math.round(config.optInt("compactWidthDp", 144) * density * scale)));
        int height = Math.max(dp(20), Math.min(maxSafeHeight, Math.round(config.optInt("compactHeightDp", 40) * density * scale)));
        int digitPct = Math.max(40, Math.min(350, config.optInt("compactDigitSizePct", 100)));
        int digitSp = Math.max(8, Math.round(19f * digitPct / 100f));
        int digitPx = Math.round(android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP,
            digitSp * scale, context.getResources().getDisplayMetrics()));
        int logoPct = Math.max(60, Math.min(180, config.optInt("compactLogoSizePct", 100)));
        int buttonPct = Math.max(60, Math.min(180, config.optInt("compactButtonSizePct", 100)));
        int logo = Math.max(dp(8), Math.round(dp(18) * scale * logoPct / 100f));
        int button = Math.max(dp(12), Math.round(dp(28) * scale * buttonPct / 100f));
        int icon = Math.max(dp(8), Math.round(dp(14) * scale * buttonPct / 100f));
        int padH = Math.round(dp(12) * scale), padV = Math.round(dp(6) * scale);
        int gap1 = Math.round(dp(7) * scale), gap2 = Math.round(dp(9) * scale);
        int radius = Math.min(Math.round(dp(Math.max(0, Math.min(80, config.optInt("cornerRadiusDp", 32)))) * scale), height / 2);
        float offsetX = dp(Math.max(-120, Math.min(120, config.optInt("compactDigitOffsetXDp", 0))) * scale);
        float offsetY = dp(Math.max(-60, Math.min(60, config.optInt("compactDigitOffsetYDp", 0))) * scale);
        return new CompactMetrics(width, height, radius, digitPx, logo, button, icon, padH, padV, gap1, gap2, offsetX, offsetY);
    }

    private void applyCompactLayoutImmediate(JSONObject settings, int anchorCenterX, int anchorCenterY) {
        if (cardContainer == null || params == null) return;
        CompactMetrics metrics = computeCompactMetrics(settings);
        panel.setVisibility(View.GONE); panelScroll.setVisibility(View.GONE);
        expandedBalanceSpacer.setVisibility(View.GONE); header.setVisibility(View.VISIBLE);
        header.setMinimumWidth(0); header.setMinimumHeight(0);
        cardContainer.setMinimumWidth(0); cardContainer.setMinimumHeight(0);
        root.setMinimumWidth(0); root.setMinimumHeight(0);
        header.setPadding(metrics.padH, metrics.padV, metrics.padH, metrics.padV);
        ViewGroup.LayoutParams hp = header.getLayoutParams();
        hp.width = metrics.widthPx; hp.height = metrics.heightPx; header.setLayoutParams(hp);
        ViewGroup.LayoutParams lp = modeIcon.getLayoutParams();
        lp.width = metrics.logoPx; lp.height = metrics.logoPx; modeIcon.setLayoutParams(lp);
        if (lp instanceof LinearLayout.LayoutParams) ((LinearLayout.LayoutParams) lp).setMarginEnd(metrics.gap1);
        ViewGroup.LayoutParams bp = timerAction.getLayoutParams();
        bp.width = metrics.buttonBoxPx; bp.height = metrics.buttonBoxPx; timerAction.setLayoutParams(bp);
        if (bp instanceof LinearLayout.LayoutParams) ((LinearLayout.LayoutParams) bp).setMarginEnd(metrics.gap2);
        modeIcon.setScaleFactor(compactEffectiveScale(settings) * Math.max(60, Math.min(180, settings.optInt("compactLogoSizePct",100))) / 100f);
        timerAction.setScaleFactor(compactEffectiveScale(settings) * Math.max(60, Math.min(180, settings.optInt("compactButtonSizePct",100))) / 100f);
        applyCompactControlCustomization(settings);
        value.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, metrics.digitTextPx);
        value.setMinWidth(0); value.setMinEms(0); value.setMaxWidth(Integer.MAX_VALUE);
        value.setHorizontallyScrolling(true); value.setSingleLine(true); value.setMaxLines(1);
        value.setEllipsize(null); value.setIncludeFontPadding(false); value.setFontFeatureSettings("tnum");
        value.setPadding(dp(2), 0, dp(4), 0);
        requestCompactTextLayout();
        value.setTranslationX(metrics.digitOffsetX); value.setTranslationY(metrics.digitOffsetY);
        ViewGroup.LayoutParams dateParams = date.getLayoutParams();
        dateParams.width = metrics.widthPx;
        dateParams.height = date.getVisibility() == View.VISIBLE ? Math.max(dp(12), Math.round(dp(16) * compactEffectiveScale(settings))) : 0;
        date.setLayoutParams(dateParams);
        int cardHeight = metrics.heightPx + (date.getVisibility() == View.VISIBLE ? dateParams.height : 0);
        FrameLayout.LayoutParams cp = (FrameLayout.LayoutParams) cardContainer.getLayoutParams();
        cp.width = metrics.widthPx; cp.height = cardHeight; cp.gravity = Gravity.CENTER; cardContainer.setLayoutParams(cp);
        if (cardContainer.getBackground() instanceof GradientDrawable)
            ((GradientDrawable) cardContainer.getBackground()).setCornerRadius(metrics.cornerRadiusPx);
        params.width = metrics.widthPx; params.height = cardHeight;
        params.x = anchorCenterX - params.width / 2; params.y = anchorCenterY - params.height / 2;
        clampPosition();
        cardContainer.setTranslationX(0f); cardContainer.setTranslationY(0f);
        cardContainer.setAlpha(1f); cardContainer.setScaleX(1f); cardContainer.setScaleY(1f);
        lastAppliedCompactAlpha = -1f;
        lastAppliedBgAlpha = -1;
        header.setAlpha(1f); header.setScaleX(1f); header.setScaleY(1f);
        cardContainer.requestLayout(); root.requestLayout(); updateLayout();
        applyCompactOpacity(settings); fitCompactDigitsToContainer();
    }

    private void applyScaleAndPalette(JSONObject settings) {
        if (morphInProgress) return;
        int requestedSizePct = pinching ? pinchSizePct : settings.optInt("sizePct", 100);
        int sizePct = Math.max(50, Math.min(220, requestedSizePct));
        if (expanded) {
            float scale = expandedScaleForSize(Math.min(maxAllowedSizePct(), sizePct));
            int width = expandedWidthPx(settings);
            if (Math.abs(appliedExpandedScale - scale) > 0.001f || appliedExpandedWidth != width || appliedSizePct != Math.round(scale * 100f)) {
                int dateHeight = date.getVisibility() == View.VISIBLE ? Math.max(date.getMeasuredHeight(), dp(16)) : 0;
                int headerHeight = Math.min(Math.round(dp(44) * scale),
                    Math.max(dp(1), safeArea().height() - dateHeight - dp(8) - dp(1)));
                ViewGroup.LayoutParams hp = header.getLayoutParams(); hp.width = width; hp.height = headerHeight; header.setLayoutParams(hp);
                ViewGroup.LayoutParams dateParams = date.getLayoutParams(); dateParams.width = width; date.setLayoutParams(dateParams);
                ViewGroup.LayoutParams pp = panel.getLayoutParams(); pp.width = width; panel.setLayoutParams(pp);
                ViewGroup.LayoutParams sp = panelScroll.getLayoutParams(); sp.width = width; panelScroll.setLayoutParams(sp);
                FrameLayout.LayoutParams cp = (FrameLayout.LayoutParams) cardContainer.getLayoutParams();
                cp.width = width; cp.height = ViewGroup.LayoutParams.WRAP_CONTENT; cardContainer.setLayoutParams(cp);
                applyScaledMetrics(panel, scale);
                appliedExpandedScale = scale;
                appliedPanelMetricsScale = scale;
                appliedExpandedWidth = width;
                appliedSizePct = Math.round(scale * 100f);
                fitExpandedPanelToSafeArea();
                clampPosition();
                updateLayout();
            }
        } else {
            CompactMetrics metrics = computeCompactMetrics(settings);
            int expectedCardHeight = metrics.heightPx + (date.getVisibility() == View.VISIBLE
                ? Math.max(dp(12), Math.round(dp(16) * compactEffectiveScale(settings))) : 0);
            boolean changed = appliedSizePct != sizePct
                || appliedCompactWidthDp != settings.optInt("compactWidthDp",144)
                || appliedCompactHeightDp != settings.optInt("compactHeightDp",40)
                || appliedCompactDigitSizePct != settings.optInt("compactDigitSizePct",100)
                || appliedCornerRadiusDp != settings.optInt("cornerRadiusDp",32)
                || appliedCompactLogoSizePct != settings.optInt("compactLogoSizePct",100)
                || appliedCompactButtonSizePct != settings.optInt("compactButtonSizePct",100);
            if (changed || params.width != metrics.widthPx || params.height != expectedCardHeight) {
                int cx = params.width > 0 ? params.x + params.width / 2 : params.x + metrics.widthPx / 2;
                int cy = params.height > 0 ? params.y + params.height / 2 : params.y + expectedCardHeight / 2;
                applyCompactLayoutImmediate(settings,cx,cy);
                appliedSizePct=sizePct;
                appliedCompactWidthDp=settings.optInt("compactWidthDp",144);
                appliedCompactHeightDp=settings.optInt("compactHeightDp",40);
                appliedCompactDigitSizePct=settings.optInt("compactDigitSizePct",100);
                appliedCornerRadiusDp=settings.optInt("cornerRadiusDp",32);
                appliedCompactLogoSizePct=settings.optInt("compactLogoSizePct",100);
                appliedCompactButtonSizePct=settings.optInt("compactButtonSizePct",100);
                if (!flashing) {
                    if (!(cardContainer.getBackground() instanceof GradientDrawable)) {
                        cardContainer.setBackground(background(false, settings));
                        lastAppliedBgAlpha = -1;
                    }
                    ((GradientDrawable)cardContainer.getBackground()).setCornerRadius(metrics.cornerRadiusPx);
                }
            }
        }
        applyCompactDigitScale(expanded
            ? Math.round(expandedScaleForSize(Math.min(maxAllowedSizePct(), sizePct)) * 100f)
            : sizePct);
        String theme=settings.optString("theme","auto");
        int nightMode=context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK;
        if(!flashing && (!theme.equals(appliedTheme)||nightMode!=appliedNightMode)) {
            cardContainer.setBackground(background(false,settings));
            lastAppliedBgAlpha = -1;
            if(!expanded && cardContainer.getBackground() instanceof GradientDrawable)
                ((GradientDrawable)cardContainer.getBackground()).setCornerRadius(computeCompactMetrics(settings).cornerRadiusPx);
            appliedTheme=theme; appliedNightMode=nightMode;
            applyCompactOpacity(settings);
        }
    }

    private GradientDrawable background(boolean alert) {
        return background(alert, engine.getSettings());
    }

    private GradientDrawable background(boolean alert, JSONObject settings) {
        String theme = settings.optString("theme", "auto");
        boolean light = "light".equals(theme) || ("auto".equals(theme)
            && (context.getResources().getConfiguration().uiMode & Configuration.UI_MODE_NIGHT_MASK) == Configuration.UI_MODE_NIGHT_NO);
        int accent = ScreenTimeIslandPainter.accentForTheme("emerald-glass");
        int[] colors = alert
            ? new int[]{Color.rgb(103, 30, 34), Color.rgb(55, 22, 30)}
            : light
                ? new int[]{Color.argb(224, 28, 91, 77), Color.argb(224, 35, 83, 91)}
                : "accent".equals(theme)
                    ? new int[]{Color.argb(228, Color.red(blend(Color.BLACK, accent, 0.72f)),
                        Color.green(blend(Color.BLACK, accent, 0.72f)), Color.blue(blend(Color.BLACK, accent, 0.72f))),
                        Color.argb(228, Color.red(blend(Color.BLACK, accent, 0.48f)),
                        Color.green(blend(Color.BLACK, accent, 0.48f)), Color.blue(blend(Color.BLACK, accent, 0.48f)))}
                    : new int[]{Color.argb(224, 17, 49, 51), Color.argb(224, 11, 32, 36), Color.argb(224, 10, 44, 40)};
        GradientDrawable drawable = new GradientDrawable(GradientDrawable.Orientation.TL_BR, colors);
        int requestedSizePct = Math.max(50, Math.min(220, pinching ? pinchSizePct : settings.optInt("sizePct", 100)));
        int sizePct = expanded ? Math.round(expandedScaleForSize(requestedSizePct) * 100f) : requestedSizePct;
        int radiusDp = expanded ? 22 : Math.max(0, Math.min(80, settings.optInt("cornerRadiusDp", 32)));
        float compactScale = expanded ? 1f : compactEffectiveScale(settings);
        float radiusPx = expanded ? dp(radiusDp) : dp(radiusDp) * compactScale;
        int measuredWidth = cardWidthPx();
        int measuredHeight = cardHeightPx();
        if (measuredWidth <= 0) {
            int widthDp = expanded ? 264 : effectiveCompactWidthDp(settings.optInt("compactWidthDp", 144));
            measuredWidth = Math.round(dp(widthDp) * sizePct / 100f);
        }
        if (measuredHeight <= 0) {
            int heightDp = expanded ? 38 : Math.max(24, Math.min(160, settings.optInt("compactHeightDp", 38)));
            measuredHeight = Math.round(dp(heightDp) * sizePct / 100f);
        }
        float maximumRadius = Math.max(0f, Math.min(measuredWidth, measuredHeight) / 2f);
        drawable.setCornerRadius(Math.min(radiusPx, maximumRadius));
        drawable.setStroke(Math.max(1, Math.round(dp(1.2f) * compactScale)), alert ? Color.rgb(255, 170, 80) : Color.argb(210,
            Color.red(accent), Color.green(accent), Color.blue(accent)));
        return drawable;
    }

    private GradientDrawable panelBackground() {
        GradientDrawable glass = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{Color.argb(220, 8, 65, 53), Color.argb(228, 5, 37, 34), Color.argb(220, 7, 48, 40)});
        glass.setCornerRadius(dpSize(23));
        glass.setStroke(dp(1), Color.argb(195, 55, 219, 163));
        return glass;
    }

    private void captureBaseMetrics(View view) {
        if (view == null) return;
        baseMetrics.putIfAbsent(view, new ViewMetrics(view));
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) captureBaseMetrics(group.getChildAt(i));
        }
    }

    private void forgetMetrics(View view) {
        if (view == null) return;
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) forgetMetrics(group.getChildAt(i));
        }
        if (view != root && view != cardContainer) baseMetrics.remove(view);
    }

    private void applyCompactDigitScale(int widgetSizePct) {
        if (value == null) return;
        int safeWidgetSize = Math.max(50, Math.min(220, widgetSizePct));
        JSONObject settings = engine.getSettings();
        int effectiveDigitPct = expanded ? 100 : Math.max(40, Math.min(350, settings.optInt("compactDigitSizePct",100)));
        int effectiveBasePct = expanded ? safeWidgetSize : Math.round(compactEffectiveScale(settings) * 100f);
        if (appliedCompactDigitSizePct == effectiveDigitPct
            && appliedCompactBaseSizePct == effectiveBasePct
            && appliedDigitExpandedState == expanded) {
            return;
        }
        ViewMetrics base = baseMetrics.get(value);
        if (base == null || base.textSize < 0f) return;
        float overallScale = expanded ? safeWidgetSize / 100f : compactEffectiveScale(settings);
        float digitScale = effectiveDigitPct / 100f;
        float finalDigitPx = base.textSize * overallScale * digitScale;
        float minimumDigitPx = android.util.TypedValue.applyDimension(android.util.TypedValue.COMPLEX_UNIT_SP, 8f * overallScale, context.getResources().getDisplayMetrics());
        value.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, Math.max(minimumDigitPx, finalDigitPx));
        requestCompactTextLayout();
        if (expanded) {
            value.setPadding(0, 0, 0, 0);
            fitCompactDigitsToContainer();
        } else {
            value.setMinWidth(0);
            value.setMinEms(0);
            value.setPadding(dp(2), 0, dp(4), 0);
            value.setMaxWidth(Integer.MAX_VALUE);
            value.setHorizontallyScrolling(true);
            value.setSingleLine(true);
            value.setMaxLines(1);
            value.setEllipsize(null);
            value.setIncludeFontPadding(false);
            requestCompactTextLayout();
        }
        appliedCompactDigitSizePct = effectiveDigitPct;
        appliedCompactBaseSizePct = effectiveBasePct;
        appliedDigitExpandedState = expanded;
    }

    private void applyCompactControlCustomization(JSONObject settings) {
        if (modeIcon == null || timerAction == null || morphInProgress) return;
        boolean compact = !expanded;
        boolean logoVisible = !compact || settings.optBoolean("compactLogoVisible", true);
        int targetLogoVisibility = logoVisible ? View.VISIBLE : View.GONE;
        boolean logoVisibilityChanged = appliedLogoVisibility != -1 && appliedLogoVisibility != targetLogoVisibility;
        if (compact && logoVisibilityChanged && !reducedMotion) {
            transitionCompactLogoVisibility(targetLogoVisibility, settings);
        } else if (modeIcon.getVisibility() != targetLogoVisibility && !logoHidePending) {
            cancelLogoFlipAnimator();
            modeIcon.setVisibility(targetLogoVisibility);
            modeIcon.setAlpha(1f);
            modeIcon.setScaleX(1f);
            modeIcon.setScaleY(1f);
            header.requestLayout();
            View targetHeader = header;
            targetHeader.post(() -> {
                if (attached && !dismissing && !morphInProgress && header == targetHeader && modeIcon != null && timerAction != null) {
                    applyCompactControlCustomization(engine.getSettings());
                }
            });
        }
        appliedLogoVisibility = targetLogoVisibility;

        int logoSize = compact ? Math.max(60, Math.min(180, settings.optInt("compactLogoSizePct", 100))) : 100;
        int logoX = compact ? Math.max(-48, Math.min(48, settings.optInt("compactLogoOffsetXDp", 0))) : 0;
        int logoY = compact ? Math.max(-24, Math.min(24, settings.optInt("compactLogoOffsetYDp", 0))) : 0;
        int buttonSize = compact ? Math.max(60, Math.min(180, settings.optInt("compactButtonSizePct", 100))) : 100;
        int buttonX = compact ? Math.max(-120, Math.min(120, settings.optInt("compactButtonOffsetXDp", 0))) : 0;
        int buttonY = compact ? Math.max(-60, Math.min(60, settings.optInt("compactButtonOffsetYDp", 0))) : 0;
        float widgetScale = compact ? compactEffectiveScale(settings) : 1f;
        int currentHeaderWidth = header.getWidth() > 0 ? header.getWidth() : header.getMeasuredWidth();
        int currentHeaderHeight = header.getHeight() > 0 ? header.getHeight() : header.getMeasuredHeight();
        boolean controlsUnchanged = appliedCompactLogoSizePct == logoSize
            && appliedCompactButtonSizePct == buttonSize
            && appliedCompactLogoOffsetX == logoX
            && appliedCompactLogoOffsetY == logoY
            && appliedCompactButtonOffsetX == buttonX
            && appliedCompactButtonOffsetY == buttonY
            && Math.abs(appliedButtonStyleScale - (widgetScale * buttonSize / 100f)) <= 0.001f
            && lastCustomHeaderWidth == currentHeaderWidth
            && lastCustomHeaderHeight == currentHeaderHeight
            && !logoVisibilityChanged
            && logoFlipAnimator == null;
        if (controlsUnchanged) return;

        if (logoFlipAnimator != null && (appliedCompactButtonSizePct != buttonSize
            || appliedCompactButtonOffsetX != buttonX || appliedCompactButtonOffsetY != buttonY)) {
            cancelLogoFlipAnimator();
        }
        applyCompactElementMetrics(modeIcon, logoSize, logoX, logoY, 10, 10, widgetScale, false);
        if (logoFlipAnimator == null) {
            applyCompactElementMetrics(timerAction, buttonSize, buttonX, buttonY, 18, 18, widgetScale, true);
        }
        appliedCompactLogoSizePct = logoSize;
        appliedCompactButtonSizePct = buttonSize;
        appliedCompactLogoOffsetX = logoX;
        appliedCompactLogoOffsetY = logoY;
        appliedCompactButtonOffsetX = buttonX;
        appliedCompactButtonOffsetY = buttonY;
        lastCustomHeaderWidth = currentHeaderWidth;
        lastCustomHeaderHeight = currentHeaderHeight;
        float buttonStyleScale = widgetScale * buttonSize / 100f;
        if (Math.abs(appliedButtonStyleScale - buttonStyleScale) > 0.001f) {
            appliedButtonStyleScale = buttonStyleScale;
            android.graphics.drawable.Drawable actionBackground = timerAction.getBackground();
            if (actionBackground instanceof android.graphics.drawable.RippleDrawable) {
                android.graphics.drawable.Drawable surface = ((android.graphics.drawable.RippleDrawable) actionBackground).getDrawable(0);
                if (surface instanceof GradientDrawable) {
                    ((GradientDrawable) surface).setCornerRadius(dp(14) * buttonStyleScale);
                    ((GradientDrawable) surface).setStroke(Math.max(1, Math.round(dp(1) * buttonStyleScale)),
                        Color.argb(150, 70, 220, 174));
                }
            }
        }
    }

    private void transitionCompactLogoVisibility(int targetVisibility, JSONObject settings) {
        if (modeIcon == null || timerAction == null || value == null || compactRow == null) return;
        cancelLogoFlipAnimator();
        final int oldBtnLeft = timerAction.getLeft();
        final int oldValueLeft = value.getLeft();
        final float oldBtnTx = timerAction.getTranslationX();
        final float oldValueTx = value.getTranslationX();
        if (targetVisibility == View.VISIBLE) {
            modeIcon.setVisibility(View.VISIBLE);
            modeIcon.setAlpha(0f);
            modeIcon.setScaleX(0.72f);
            modeIcon.setScaleY(0.72f);
            modeIcon.animate().alpha(1f).scaleX(1f).scaleY(1f)
                .setInterpolator(snapInterpolator).setDuration(180L).start();
            compactRow.requestLayout();
            View targetHeader = header;
            targetHeader.post(() -> {
                if (!attached || dismissing || morphInProgress || header != targetHeader || expanded) return;
                float btnTargetTx = computeCompactButtonTargetTranslationX(engine.getSettings());
                float valTargetTx = isTimerOrCountdownMode() ? computeCompactMetrics(engine.getSettings()).digitOffsetX : 0f;
                runCompactSiblingFlip(oldBtnLeft, oldValueLeft, oldBtnTx, oldValueTx, btnTargetTx, valTargetTx);
            });
        } else {
            logoHidePending = true;
            modeIcon.animate().alpha(0f).scaleX(0.72f).scaleY(0.72f)
                .setInterpolator(exitInterpolator).setDuration(140L)
                .withEndAction(() -> {
                    if (!attached || dismissing || !logoHidePending || expanded) return;
                    logoHidePending = false;
                    final int hideOldBtnLeft = timerAction.getLeft();
                    final int hideOldValueLeft = value.getLeft();
                    final float hideOldBtnTx = timerAction.getTranslationX();
                    final float hideOldValueTx = value.getTranslationX();
                    modeIcon.setVisibility(View.GONE);
                    modeIcon.setAlpha(1f);
                    modeIcon.setScaleX(1f);
                    modeIcon.setScaleY(1f);
                    compactRow.requestLayout();
                    View targetHeader = header;
                    targetHeader.post(() -> {
                        if (!attached || dismissing || morphInProgress || header != targetHeader || expanded) return;
                        float btnTargetTx = computeCompactButtonTargetTranslationX(engine.getSettings());
                        float valTargetTx = isTimerOrCountdownMode() ? computeCompactMetrics(engine.getSettings()).digitOffsetX : 0f;
                        runCompactSiblingFlip(hideOldBtnLeft, hideOldValueLeft, hideOldBtnTx, hideOldValueTx, btnTargetTx, valTargetTx);
                    });
                }).start();
        }
    }

    private float computeCompactButtonTargetTranslationX(JSONObject settings) {
        if (timerAction == null || header == null) return 0f;
        int buttonSize = Math.max(60, Math.min(180, settings.optInt("compactButtonSizePct", 100)));
        int buttonX = Math.max(-120, Math.min(120, settings.optInt("compactButtonOffsetXDp", 0)));
        float widgetScale = compactEffectiveScale(settings);
        ViewMetrics base = baseMetrics.get(timerAction);
        if (base == null) return 0f;
        int targetWidth = Math.max(dp(18), scaledDimension(base.width, widgetScale * (buttonSize / 100f)));
        int headerWidth = header.getWidth() > 0 ? header.getWidth() : header.getMeasuredWidth();
        int[] elementLocation = new int[2];
        int[] headerLocation = new int[2];
        timerAction.getLocationInWindow(elementLocation);
        header.getLocationInWindow(headerLocation);
        float baseLeft = elementLocation[0] - headerLocation[0] - timerAction.getTranslationX();
        float edgeInset = dp(1) * widgetScale;
        float minimumX = edgeInset - baseLeft;
        float maximumX = headerWidth - edgeInset - baseLeft - targetWidth;
        float requestedX = dp(buttonX) * widgetScale;
        return maximumX >= minimumX ? Math.max(minimumX, Math.min(maximumX, requestedX)) : (minimumX + maximumX) / 2f;
    }

    private void runCompactSiblingFlip(int oldBtnLeft, int oldValueLeft, float oldBtnTx, float oldValueTx,
                                       float targetBtnTx, float targetValueTx) {
        float startBtnTx = (oldBtnLeft + oldBtnTx) - timerAction.getLeft();
        float startValueTx = (oldValueLeft + oldValueTx) - value.getLeft();
        if (Math.abs(startBtnTx - targetBtnTx) < 0.5f && Math.abs(startValueTx - targetValueTx) < 0.5f) {
            timerAction.setTranslationX(targetBtnTx);
            value.setTranslationX(targetValueTx);
            appliedDigitTransX = targetValueTx;
            return;
        }
        timerAction.setTranslationX(startBtnTx);
        value.setTranslationX(startValueTx);
        ValueAnimator flip = ValueAnimator.ofFloat(0f, 1f);
        logoFlipAnimator = flip;
        flip.setDuration(180L);
        flip.setInterpolator(snapInterpolator);
        flip.addUpdateListener(anim -> {
            if (!attached || logoFlipAnimator != flip || morphInProgress) return;
            float t = (Float) anim.getAnimatedValue();
            timerAction.setTranslationX(startBtnTx + (targetBtnTx - startBtnTx) * t);
            float valTx = startValueTx + (targetValueTx - startValueTx) * t;
            value.setTranslationX(valTx);
            appliedDigitTransX = valTx;
        });
        flip.addListener(new android.animation.AnimatorListenerAdapter() {
            @Override public void onAnimationEnd(android.animation.Animator animation) {
                if (logoFlipAnimator == flip) {
                    logoFlipAnimator = null;
                    if (attached && !morphInProgress && !expanded) {
                        timerAction.setTranslationX(targetBtnTx);
                        value.setTranslationX(targetValueTx);
                        appliedDigitTransX = targetValueTx;
                        lastCustomHeaderWidth = -1;
                    }
                }
            }
            @Override public void onAnimationCancel(android.animation.Animator animation) {
                if (logoFlipAnimator == flip) logoFlipAnimator = null;
            }
        });
        flip.start();
    }

    private void applyCompactElementMetrics(View element, int sizePct, int offsetXDp, int offsetYDp,
                                            int minimumWidthDp, int minimumHeightDp, float widgetScale,
                                            boolean expandedButtonRange) {
        ViewMetrics base = baseMetrics.get(element);
        if (base == null) return;

        float scale = widgetScale * (sizePct / 100f);
        if (element instanceof OverlayIconView) {
            ((OverlayIconView) element).setScaleFactor(scale);
        }
        ViewGroup.LayoutParams layout = element.getLayoutParams();
        int targetWidth = Math.max(dp(minimumWidthDp), scaledDimension(base.width, scale));
        int targetHeight = Math.max(dp(minimumHeightDp), scaledDimension(base.height, scale));
        if (layout != null && (layout.width != targetWidth || layout.height != targetHeight)) {
            layout.width = targetWidth;
            layout.height = targetHeight;
            element.setLayoutParams(layout);
        }

        if (base.textSize > 0f && element instanceof TextView) {
            TextView textElement = (TextView) element;
            float targetTextSize = base.textSize * scale;
            if (Math.abs(textElement.getTextSize() - targetTextSize) > 0.5f) {
                textElement.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, targetTextSize);
            }
        }

        int headerWidth = header.getWidth() > 0 ? header.getWidth() : header.getMeasuredWidth();
        int headerHeight = header.getHeight() > 0 ? header.getHeight() : header.getMeasuredHeight();
        int[] elementLocation = new int[2];
        int[] headerLocation = new int[2];
        element.getLocationInWindow(elementLocation);
        header.getLocationInWindow(headerLocation);
        float baseLeft = elementLocation[0] - headerLocation[0] - element.getTranslationX();
        float baseTop = elementLocation[1] - headerLocation[1] - element.getTranslationY();
        float edgeInset = dp(expandedButtonRange ? 1 : 2) * widgetScale;
        float insetX = (expandedButtonRange ? 0f : header.getPaddingLeft()) + edgeInset;
        float insetY = (expandedButtonRange ? 0f : header.getPaddingTop()) + edgeInset;
        float trailingInsetX = (expandedButtonRange ? 0f : header.getPaddingRight()) + edgeInset;
        float trailingInsetY = (expandedButtonRange ? 0f : header.getPaddingBottom()) + edgeInset;
        float minimumX = insetX - baseLeft;
        float maximumX = headerWidth - trailingInsetX - baseLeft - targetWidth;
        float minimumY = insetY - baseTop;
        float maximumY = headerHeight - trailingInsetY - baseTop - targetHeight;

        int inputMinX = expandedButtonRange ? -120 : -48;
        int inputMaxX = expandedButtonRange ? 120 : 48;
        int inputMinY = expandedButtonRange ? -60 : -24;
        int inputMaxY = expandedButtonRange ? 60 : 24;
        float requestedX = dp(Math.max(inputMinX, Math.min(inputMaxX, offsetXDp))) * widgetScale;
        float requestedY = dp(Math.max(inputMinY, Math.min(inputMaxY, offsetYDp))) * widgetScale;
        float translationX = maximumX >= minimumX
            ? Math.max(minimumX, Math.min(maximumX, requestedX))
            : (minimumX + maximumX) / 2f;
        float translationY = maximumY >= minimumY
            ? Math.max(minimumY, Math.min(maximumY, requestedY))
            : (minimumY + maximumY) / 2f;
        if (Math.abs(element.getTranslationX() - translationX) > 0.5f) element.setTranslationX(translationX);
        if (Math.abs(element.getTranslationY() - translationY) > 0.5f) element.setTranslationY(translationY);
    }

    private void applyDigitPosition(JSONObject settings, boolean timerDigits) {
        if (morphInProgress || logoFlipAnimator != null) return;
        if(value!=null) {
            if(!timerDigits||expanded) {
                if (Float.isNaN(appliedDigitTransX) || Math.abs(value.getTranslationX()) > 0.5f) {
                    value.setTranslationX(0f);
                    appliedDigitTransX = 0f;
                }
                if (Float.isNaN(appliedDigitTransY) || Math.abs(value.getTranslationY()) > 0.5f) {
                    value.setTranslationY(0f);
                    appliedDigitTransY = 0f;
                }
                appliedCompactDigitMode = false;
            }
            else {
                int ox = settings.optInt("compactDigitOffsetXDp", 0);
                int oy = settings.optInt("compactDigitOffsetYDp", 0);
                if (!appliedCompactDigitMode || appliedCompactDigitOffsetX != ox || appliedCompactDigitOffsetY != oy || Float.isNaN(appliedDigitTransX)) {
                    CompactMetrics metrics=computeCompactMetrics(settings);
                    value.setTranslationX(metrics.digitOffsetX); value.setTranslationY(metrics.digitOffsetY);
                    appliedDigitTransX = metrics.digitOffsetX;
                    appliedDigitTransY = metrics.digitOffsetY;
                    appliedCompactDigitOffsetX = ox;
                    appliedCompactDigitOffsetY = oy;
                    appliedCompactDigitMode = true;
                }
            }
        }
        if(expandedTime!=null) { expandedTime.setTranslationX(0f); expandedTime.setTranslationY(0f); }
    }

    private int dp(int value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }

    private int dp(float value) {
        return Math.round(value * context.getResources().getDisplayMetrics().density);
    }

    private void fitCompactDigitsToContainer() {
        // Compact digits are measured naturally by UnconstrainedCompactHost. Only the
        // expanded header may apply a fit-to-panel adjustment.
        if (!expanded || value == null || header == null || value.getText().length() == 0) return;
        ViewGroup.LayoutParams layout = header.getLayoutParams();
        int headerWidth = layout != null && layout.width > 0 ? layout.width : header.getWidth();
        int headerHeight = layout != null && layout.height > 0 ? layout.height : header.getHeight();
        int availableWidth = headerWidth - header.getPaddingLeft() - header.getPaddingRight()
            - value.getPaddingLeft() - value.getPaddingRight()
            - visibleSiblingWidth(modeIcon) - visibleSiblingWidth(timerAction)
            - visibleSiblingWidth(expandedBalanceSpacer);
        int availableHeight = headerHeight - value.getPaddingTop() - value.getPaddingBottom();
        if (availableWidth <= 0 || availableHeight <= 0) return;

        float currentSize = value.getTextSize();
        float fittedSize = currentSize;
        float measuredWidth = value.getPaint().measureText(value.getText().toString());
        if (measuredWidth > availableWidth && measuredWidth > 0f) {
            fittedSize = Math.min(fittedSize, currentSize * availableWidth / measuredWidth * 0.96f);
        }
        android.graphics.Paint.FontMetrics metrics = value.getPaint().getFontMetrics();
        float measuredHeight = metrics.descent - metrics.ascent;
        if (measuredHeight > availableHeight && measuredHeight > 0f) {
            fittedSize = Math.min(fittedSize, currentSize * availableHeight / measuredHeight * 0.96f);
        }
        float minimumTextSize = android.util.TypedValue.applyDimension(
            android.util.TypedValue.COMPLEX_UNIT_SP, 10f, context.getResources().getDisplayMetrics());
        // Honor the minimum readable size unless the actual container cannot fit it.
        float widthFloor = availableWidth * currentSize / Math.max(1f, measuredWidth);
        float heightFloor = availableHeight * currentSize / Math.max(1f, measuredHeight);
        float safeMinimum = Math.min(minimumTextSize, Math.min(widthFloor, heightFloor));
        fittedSize = Math.max(safeMinimum, fittedSize);
        if (fittedSize < currentSize) {
            value.setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, fittedSize);
        }
    }

    private void applyCompactOpacity(JSONObject settings) {
        int opacityPct = Math.max(30, Math.min(100, settings.optInt("opacityPct", 100)));
        if (expanded) {
            if (Math.abs(lastAppliedCompactAlpha - 1f) > 0.001f) {
                header.setAlpha(1f);
                date.setAlpha(1f);
                lastAppliedCompactAlpha = 1f;
            }
            if (cardContainer.getBackground() != null && lastAppliedBgAlpha != 255) {
                cardContainer.getBackground().setAlpha(255);
                lastAppliedBgAlpha = 255;
            }
            return;
        }
        float alpha = opacityPct / 100f;
        int bgAlpha = Math.round(opacityPct * 255f / 100f);
        if (Math.abs(lastAppliedCompactAlpha - alpha) > 0.001f) {
            header.setAlpha(alpha);
            date.setAlpha(alpha);
            lastAppliedCompactAlpha = alpha;
        }
        if (cardContainer.getBackground() != null && lastAppliedBgAlpha != bgAlpha) {
            cardContainer.getBackground().setAlpha(bgAlpha);
            lastAppliedBgAlpha = bgAlpha;
        }
    }

    private void applyCompactScaledMetrics(float scale) {
        if (header != null) applyScaledMetrics(header, scale);
        if (date != null) applyScaledMetrics(date, scale);
    }

    private void applyScaledMetrics(View view, float scale) {
        if (view == null) return;
        ViewMetrics base = baseMetrics.get(view);
        if (base != null) {
            if (view != root) {
                ViewGroup.LayoutParams layout = view.getLayoutParams();
                if (layout != null) {
                    layout.width = scaledDimension(base.width, scale);
                    layout.height = scaledDimension(base.height, scale);
                    if (layout instanceof ViewGroup.MarginLayoutParams) {
                        ViewGroup.MarginLayoutParams margins = (ViewGroup.MarginLayoutParams) layout;
                        margins.setMargins(
                            Math.round(base.marginLeft * scale),
                            Math.round(base.marginTop * scale),
                            Math.round(base.marginRight * scale),
                            Math.round(base.marginBottom * scale));
                    }
                    view.setLayoutParams(layout);
                }
            }
            view.setPadding(
                Math.round(base.paddingLeft * scale),
                Math.round(base.paddingTop * scale),
                Math.round(base.paddingRight * scale),
                Math.round(base.paddingBottom * scale));
            if (base.textSize >= 0f && view instanceof TextView) {
                ((TextView) view).setTextSize(android.util.TypedValue.COMPLEX_UNIT_PX, base.textSize * scale);
            }
            if (view == panel) {
                panel.setMinimumWidth(0);
            }
            if (view == timerAction) {
                android.graphics.drawable.Drawable background = timerAction.getBackground();
                if (background instanceof android.graphics.drawable.RippleDrawable) {
                    android.graphics.drawable.Drawable surface =
                        ((android.graphics.drawable.RippleDrawable) background).getDrawable(0);
                    if (surface instanceof GradientDrawable) {
                        ((GradientDrawable) surface).setCornerRadius(dp(9) * scale);
                    }
                }
            }
            if (view == expandedTimeCapsule && expandedTimeCapsule.getBackground() instanceof GradientDrawable) {
                GradientDrawable capsule = (GradientDrawable) expandedTimeCapsule.getBackground();
                float textWidth = expandedTime == null ? 0f : expandedTime.getPaint().measureText(expandedTime.getText().toString());
                expandedTimeCapsule.setMinimumWidth(0);
                expandedTimeCapsule.setMinimumHeight(scaledDimension(dp(30), scale));
                capsule.setCornerRadius(dp(20) * scale);
                capsule.setStroke(Math.max(1, Math.round(dp(1) * scale)), Color.argb(220, 50, 225, 157));
            }
            if (view instanceof WaveformView) {
                ((WaveformView) view).setScaleFactor(scale);
            }
            if (view instanceof OverlayIconView) {
                ((OverlayIconView) view).setScaleFactor(scale);
            }
            if (view instanceof OverlayIconButton) {
                OverlayIconButton button = (OverlayIconButton) view;
                button.setMinimumWidth(scaledDimension(dp(40), scale));
                button.setMinimumHeight(scaledDimension(dp(42), scale));
                android.graphics.drawable.Drawable background = button.getBackground();
                if (background instanceof android.graphics.drawable.RippleDrawable) {
                    android.graphics.drawable.Drawable surface =
                        ((android.graphics.drawable.RippleDrawable) background).getDrawable(0);
                    if (surface instanceof GradientDrawable) {
                        ((GradientDrawable) surface).setCornerRadius(dp(12) * scale);
                    }
                }
            }
            if (view instanceof Button) {
                Button button = (Button) view;
                button.setMinWidth(scaledDimension(dp(40), scale));
                button.setMinHeight(scaledDimension(dp(40), scale));
                android.graphics.drawable.Drawable background = button.getBackground();
                if (background instanceof android.graphics.drawable.RippleDrawable) {
                    android.graphics.drawable.Drawable surface =
                        ((android.graphics.drawable.RippleDrawable) background).getDrawable(0);
                    if (surface instanceof GradientDrawable) {
                        ((GradientDrawable) surface).setCornerRadius(dp(12) * scale);
                    }
                }
            }
        }
        if (view instanceof ViewGroup) {
            ViewGroup group = (ViewGroup) view;
            for (int i = 0; i < group.getChildCount(); i++) applyScaledMetrics(group.getChildAt(i), scale);
        }
    }

    private int scaledDimension(int value, float scale) {
        return value > 0 ? Math.round(value * scale) : value;
    }

    private int expandedWidthPx(JSONObject settings) {
        int available = safeArea().width() - dp(24);
        return Math.max(dp(1), Math.min(Math.round(dp(264) * expandedScaleForSize(settings.optInt("sizePct", 100))), available));
    }

    private float compactEffectiveScale(JSONObject settings) {
        int requestedSizePct = pinching ? pinchSizePct : settings.optInt("sizePct",100);
        return Math.max(0.50f,Math.min(2.20f,requestedSizePct/100f));
    }

    private int visibleSiblingWidth(View sibling) {
        if (sibling == null || sibling.getVisibility() != View.VISIBLE) return 0;
        ViewGroup.LayoutParams lp = sibling.getLayoutParams();
        int width = lp != null && lp.width > 0 ? lp.width : Math.max(0, sibling.getWidth());
        if (lp instanceof ViewGroup.MarginLayoutParams) {
            ViewGroup.MarginLayoutParams mp = (ViewGroup.MarginLayoutParams) lp;
            width += mp.leftMargin + mp.rightMargin;
        }
        return width;
    }

    private int expandedSiblingSize(View element, int minimumDp, boolean width) {
        ViewMetrics base = baseMetrics.get(element);
        int size = base == null ? 0 : (width ? base.width : base.height);
        if (size <= 0) size = dp(minimumDp);
        return Math.max(dp(minimumDp), size);
    }

    /**
     * Keeps the full expanded panel content visible while the card morphs by
     * fitting it inside the shrinking viewport instead of reflowing/clipping
     * each control on every frame.
     */
    private void applyPanelMorphTransform(float viewportWidth, float viewportHeight,
                                          float panelWidth, float panelHeight) {
        if (panel == null || panelWidth <= 0f || panelHeight <= 0f) return;
        float widthScale = viewportWidth / panelWidth;
        float heightScale = viewportHeight / panelHeight;
        float scale = Math.max(0f, Math.min(1f, Math.min(widthScale, heightScale)));
        panel.setPivotX(panelWidth / 2f);
        panel.setPivotY(0f);
        panel.setScaleX(scale);
        panel.setScaleY(scale);
        panel.setTranslationX((viewportWidth - panelWidth) / 2f);
    }

    private float expandedScaleForSize(int sizePct) {
        float normalized = (Math.max(50, Math.min(220, sizePct)) - 80f) / 120f;
        return 0.92f + Math.max(0f, Math.min(1f, normalized)) * 0.30f;
    }

    private int maxAllowedSizePct() {
        float density = context.getResources().getDisplayMetrics().density;
        float availableWidthDp = safeArea().width() / Math.max(0.1f, density) - 24f;
        float baseWidthDp = expanded ? 264f
            : effectiveCompactWidthDp(engine.getSettings().optInt("compactWidthDp", 144));
        return Math.max(50, Math.min(220, (int) Math.floor(availableWidthDp / baseWidthDp * 100f)));
    }

    private int effectiveCompactWidthDp(int requestedWidthDp) {
        float density=Math.max(0.1f,context.getResources().getDisplayMetrics().density);
        int available=(int)Math.floor(safeArea().width()/density-12f);
        return Math.max(80,Math.min(Math.min(420,Math.max(80,available)),requestedWidthDp));
    }

    private int dpSize(float value) {
        JSONObject settings = engine.getSettings();
        int requested = pinching ? pinchSizePct : settings.optInt("sizePct", 100);
        float scale = expanded
            ? Math.max(0.8f, Math.min(2.0f, Math.min(maxAllowedSizePct(), Math.round(expandedScaleForSize(requested) * 100f)) / 100f))
            : compactEffectiveScale(settings);
        return Math.round(value * context.getResources().getDisplayMetrics().density * scale);
    }

    private int blend(int base, int overlay, float amount) {
        float inverse = 1f - amount;
        return Color.rgb(
            Math.round(Color.red(base) * inverse + Color.red(overlay) * amount),
            Math.round(Color.green(base) * inverse + Color.green(overlay) * amount),
            Math.round(Color.blue(base) * inverse + Color.blue(overlay) * amount));
    }

    private LinearLayout row() {
        LinearLayout row = new LinearLayout(context);
        row.setOrientation(LinearLayout.HORIZONTAL);
        row.setGravity(Gravity.CENTER);
        row.setClipChildren(false);
        row.setClipToPadding(false);
        return row;
    }

    private GradientDrawable headerBackground() {
        GradientDrawable glass = new GradientDrawable(GradientDrawable.Orientation.TL_BR,
            new int[]{Color.argb(238, 8, 42, 39), Color.argb(242, 7, 29, 34)});
        glass.setCornerRadius(dp(22));
        glass.setStroke(dp(1), Color.argb(105, 148, 231, 195));
        return glass;
    }

    private String statusLabel(String mode, boolean running, JSONObject state) {
        if ("clock".equals(mode)) return "CLOCK  ·  LIVE";
        if ("countdown".equals(mode)) return running ? "COUNTDOWN  ·  RUNNING" : "COUNTDOWN  ·  PAUSED";
        return "TIMER  ·  " + (running ? "RUNNING" : "PAUSED");
    }

    private OverlayIconView iconText(String text, String description) {
        OverlayIconView icon = new OverlayIconView(context);
        icon.setContentDescription(description);
        return icon;
    }

    private OverlayIconButton addIconButton(LinearLayout row, OverlayIcon icon, String description, Runnable action) {
        return addIconButton(row, icon, description, action, false, true);
    }

    private OverlayIconButton addIconButton(LinearLayout row, OverlayIcon icon, String description, Runnable action, boolean active) {
        return addIconButton(row, icon, description, action, active, true);
    }

    private OverlayIconButton addIconButton(LinearLayout row, OverlayIcon icon, String description, Runnable action,
                               boolean active, boolean enabled) {
        OverlayIconButton button = new OverlayIconButton(context);
        button.setContentDescription(description);
        button.setFocusable(true);
        button.setClickable(true);
        button.setMinimumWidth(dpSize(40));
        button.setMinimumHeight(dpSize(42));
        button.setPadding(dp(2), 0, dp(2), 0);
        button.setEnabled(enabled);
        int iconColor = primaryIconColor(description, active);
        OverlayIconView glyph = new OverlayIconView(context);
        glyph.setIcon(icon, iconColor, dp(21));
        glyph.setImportantForAccessibility(View.IMPORTANT_FOR_ACCESSIBILITY_NO);
        button.addView(glyph, new FrameLayout.LayoutParams(dp(21), dp(21), Gravity.CENTER));
        boolean primary = description.equals(context.getString(R.string.floating_clock_start_description))
            || description.equals(context.getString(R.string.floating_clock_pause_description));
        boolean destructive = description.equals(context.getString(R.string.floating_clock_hide_description))
            || description.equals(context.getString(R.string.floating_clock_stop_timer_description))
            || icon == OverlayIcon.CLOSE;
        GradientDrawable surface = new GradientDrawable(GradientDrawable.Orientation.TOP_BOTTOM,
            primary
                ? new int[]{Color.rgb(91, 255, 183), Color.rgb(34, 207, 133)}
                : active
                    ? new int[]{Color.argb(75, 42, 220, 151), Color.argb(48, 12, 112, 77)}
                    : destructive
                        ? new int[]{Color.argb(80, 145, 58, 68), Color.argb(58, 82, 34, 46)}
                        : new int[]{Color.argb(20, 255, 255, 255), Color.argb(24, 255, 255, 255)});
        surface.setCornerRadius(dp(12));
        surface.setStroke(dp(1), primary ? Color.argb(230, 126, 255, 196)
            : active ? Color.rgb(61, 242, 169)
            : destructive ? Color.argb(175, 255, 138, 152) : Color.argb(95, 180, 224, 205));
        android.graphics.drawable.RippleDrawable ripple = new android.graphics.drawable.RippleDrawable(
            android.content.res.ColorStateList.valueOf(Color.argb(90, 95, 255, 190)), surface, null);
        button.setBackground(ripple);
        button.setElevation(primary ? dp(3) : active ? dp(2) : dp(1));
        button.setOnTouchListener((view, event) -> {
            int actionMasked = event.getActionMasked();
            if (actionMasked == MotionEvent.ACTION_DOWN && enabled) {
                view.animate().cancel();
                if (!reducedMotion) {
                    view.setScaleX(0.92f);
                    view.setScaleY(0.92f);
                }
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) view.performHapticFeedback(android.view.HapticFeedbackConstants.KEYBOARD_TAP);
            } else if (actionMasked == MotionEvent.ACTION_UP || actionMasked == MotionEvent.ACTION_CANCEL) {
                if (reducedMotion) {
                    view.setScaleX(1f);
                    view.setScaleY(1f);
                } else {
                    view.animate().scaleX(1f).scaleY(1f)
                        .setInterpolator(new android.view.animation.OvershootInterpolator(2f))
                        .setDuration(160L).start();
                }
            }
            return false;
        });
        button.setOnClickListener(view -> {
            if (!enabled) return;
            if (expanded) {
                handler.removeCallbacks(collapse);
                handler.postDelayed(collapse, COLLAPSE_DELAY_MS);
            }
            action.run();
        });
        LinearLayout.LayoutParams params = new LinearLayout.LayoutParams(0, dp(42), 1f);
        params.setMargins(dp(4), 0, dp(4), 0);
        row.addView(button, params);
        return button;
    }

    private void updateIconButtonState(OverlayIconButton button, OverlayIconView glyph, OverlayIcon icon,
                                       String description, boolean active, float scale, boolean animateGlyph) {
        button.setContentDescription(description);
        int iconColor = primaryIconColor(description, active);
        glyph.setIcon(icon, iconColor, dp(21));
        if (animateGlyph) {
            glyph.animate().cancel();
            glyph.setScaleX(0.78f);
            glyph.setScaleY(0.78f);
            glyph.setAlpha(0.6f);
            glyph.animate().scaleX(1f).scaleY(1f).alpha(1f)
                .setInterpolator(snapInterpolator).setDuration(150L).start();
        }
        boolean primary = description.equals(context.getString(R.string.floating_clock_start_description))
            || description.equals(context.getString(R.string.floating_clock_pause_description));
        boolean destructive = description.equals(context.getString(R.string.floating_clock_hide_description))
            || description.equals(context.getString(R.string.floating_clock_stop_timer_description))
            || icon == OverlayIcon.CLOSE;
        android.graphics.drawable.Drawable bg = button.getBackground();
        if (bg instanceof android.graphics.drawable.RippleDrawable) {
            android.graphics.drawable.Drawable drawable = ((android.graphics.drawable.RippleDrawable) bg).getDrawable(0);
            if (drawable instanceof GradientDrawable) {
                GradientDrawable surface = (GradientDrawable) drawable;
                surface.setColors(primary
                    ? new int[]{Color.rgb(91, 255, 183), Color.rgb(34, 207, 133)}
                    : active
                        ? new int[]{Color.argb(75, 42, 220, 151), Color.argb(48, 12, 112, 77)}
                        : destructive
                            ? new int[]{Color.argb(80, 145, 58, 68), Color.argb(58, 82, 34, 46)}
                            : new int[]{Color.argb(20, 255, 255, 255), Color.argb(24, 255, 255, 255)});
                surface.setCornerRadius(dp(12) * scale);
                surface.setStroke(Math.max(1, Math.round(dp(1))), primary ? Color.argb(230, 126, 255, 196)
                    : active ? Color.rgb(61, 242, 169)
                    : destructive ? Color.argb(175, 255, 138, 152) : Color.argb(95, 180, 224, 205));
            }
        }
        button.setElevation(primary ? dp(3) : active ? dp(2) : dp(1));
    }

    private int primaryIconColor(String description, boolean active) {
        if (description.equals(context.getString(R.string.floating_clock_start_description))
            || description.equals(context.getString(R.string.floating_clock_pause_description))) return Color.rgb(3, 35, 25);
        if ("Turn floating clock off".equals(description)) return Color.rgb(255, 204, 210);
        if ("Unlock position".equals(description)) return Color.rgb(255, 208, 112);
        return active ? Color.rgb(62, 244, 169) : Color.rgb(221, 255, 242);
    }

    /** Clickable expanded-control surface that owns a separately measured icon child. */
    private final class OverlayIconButton extends FrameLayout {
        OverlayIconButton(Context source) {
            super(source);
        }
    }

    /**
     * Draws icons directly in a measured View viewport. This deliberately avoids
     * TextView/Button compound-drawable layout, whose baseline, padding and font
     * metrics can vary across Android themes and overlay recreation.
     */
    private final class OverlayIconView extends View {
        private OverlayIcon icon;
        private int tint;
        private int requestedSize;
        private float iconScaleFactor = 1f;
        private OverlayVectorDrawable drawable;

        OverlayIconView(Context source) {
            super(source);
            setWillNotDraw(false);
        }

        void setIcon(OverlayIcon nextIcon, int nextTint, int sizePx) {
            if (drawable == null || icon != nextIcon || tint != nextTint || requestedSize != sizePx) {
                icon = nextIcon;
                tint = nextTint;
                requestedSize = Math.max(1, sizePx);
                drawable = new OverlayVectorDrawable(icon, tint, requestedSize);
                invalidate();
            }
        }

        void setScaleFactor(float factor) {
            float safeFactor = Math.max(0.5f, Math.min(4.0f, factor));
            if (Math.abs(iconScaleFactor - safeFactor) > 0.001f) {
                iconScaleFactor = safeFactor;
                invalidate();
            }
        }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            if (drawable == null || getWidth() <= 0 || getHeight() <= 0) return;
            int scaledRequestedSize = Math.max(1, Math.round(requestedSize * iconScaleFactor));
            int size = Math.min(scaledRequestedSize, Math.min(getWidth(), getHeight()));
            if (size <= 0) return;
            int left = (getWidth() - size) / 2;
            int top = (getHeight() - size) / 2;
            drawable.setBounds(left, top, left + size, top + size);
            drawable.draw(canvas);
        }
    }

    /** Monochrome, resolution-independent vector strokes for the expanded controls. */
    private final class OverlayVectorDrawable extends Drawable {
        private final OverlayIcon icon;
        private final int color;
        private final int size;
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Path drawPath = new Path();
        private final RectF drawRect = new RectF();
        private int drawableAlpha = 255;

        OverlayVectorDrawable(OverlayIcon value, int tint, int dimension) {
            icon = value;
            color = tint;
            size = dimension;
            paint.setColor(color);
            paint.setAlpha(255);
            paint.setStrokeWidth(2.0f);
            paint.setStrokeCap(Paint.Cap.ROUND);
            paint.setStrokeJoin(Paint.Join.ROUND);
            paint.setStyle(Paint.Style.STROKE);
        }

        @Override public int getIntrinsicWidth() { return size; }
        @Override public int getIntrinsicHeight() { return size; }

        @Override public void draw(Canvas canvas) {
            Rect bounds = getBounds();
            if (bounds.width() <= 0 || bounds.height() <= 0) return;
            int save = canvas.save();
            paint.setColor(color);
            paint.setAlpha(drawableAlpha);
            canvas.translate(bounds.left, bounds.top);
            canvas.scale(bounds.width() / 24f, bounds.height() / 24f);
            drawPath.reset();
            switch (icon) {
                case STOPWATCH:
                    canvas.drawCircle(12f, 13.2f, 7.2f, paint);
                    canvas.drawLine(12f, 2.8f, 12f, 5.4f, paint);
                    canvas.drawLine(9.2f, 2.8f, 14.8f, 2.8f, paint);
                    canvas.drawLine(17.4f, 6.2f, 19.6f, 4.0f, paint);
                    canvas.drawLine(12f, 13.2f, 12f, 8.8f, paint);
                    canvas.drawLine(12f, 13.2f, 15.6f, 15.2f, paint);
                    paint.setStyle(Paint.Style.FILL);
                    canvas.drawCircle(12f, 13.2f, 1.15f, paint);
                    paint.setStyle(Paint.Style.STROKE);
                    break;
                case HOURGLASS:
                    drawPath.moveTo(6f, 3f); drawPath.lineTo(18f, 3f);
                    drawPath.moveTo(6f, 21f); drawPath.lineTo(18f, 21f);
                    drawPath.moveTo(7.2f, 3.8f); drawPath.cubicTo(7.2f, 8.8f, 10f, 10f, 12f, 12f);
                    drawPath.cubicTo(14f, 10f, 16.8f, 8.8f, 16.8f, 3.8f);
                    drawPath.moveTo(7.2f, 20.2f); drawPath.cubicTo(7.2f, 15.2f, 10f, 14f, 12f, 12f);
                    drawPath.cubicTo(14f, 14f, 16.8f, 15.2f, 16.8f, 20.2f);
                    canvas.drawPath(drawPath, paint);
                    break;
                case HOME:
                    drawPath.moveTo(3.2f, 11f); drawPath.lineTo(12f, 3.2f); drawPath.lineTo(20.8f, 11f);
                    drawPath.moveTo(5.6f, 9.6f); drawPath.lineTo(5.6f, 20.6f); drawPath.lineTo(18.4f, 20.6f); drawPath.lineTo(18.4f, 9.6f);
                    drawPath.moveTo(9.8f, 20.6f); drawPath.lineTo(9.8f, 14.2f); drawPath.lineTo(14.2f, 14.2f); drawPath.lineTo(14.2f, 20.6f);
                    canvas.drawPath(drawPath, paint);
                    break;
                case CLOSE:
                    canvas.drawLine(6.2f, 6.2f, 17.8f, 17.8f, paint);
                    canvas.drawLine(17.8f, 6.2f, 6.2f, 17.8f, paint);
                    break;
                case PLAY:
                    paint.setStyle(Paint.Style.FILL);
                    drawPath.moveTo(7.5f, 4.5f); drawPath.lineTo(19f, 12f); drawPath.lineTo(7.5f, 19.5f); drawPath.close();
                    canvas.drawPath(drawPath, paint);
                    paint.setStyle(Paint.Style.STROKE);
                    break;
                case STOP:
                    paint.setStyle(Paint.Style.FILL);
                    drawRect.set(6.4f, 6.4f, 17.6f, 17.6f);
                    canvas.drawRoundRect(drawRect, 2.0f, 2.0f, paint);
                    paint.setStyle(Paint.Style.STROKE);
                    break;
                case PAUSE:
                    paint.setStyle(Paint.Style.FILL);
                    drawRect.set(6.2f, 4.6f, 10.0f, 19.4f);
                    canvas.drawRoundRect(drawRect, 1.4f, 1.4f, paint);
                    drawRect.set(14.0f, 4.6f, 17.8f, 19.4f);
                    canvas.drawRoundRect(drawRect, 1.4f, 1.4f, paint);
                    paint.setStyle(Paint.Style.STROKE);
                    break;
                case RESET:
                    drawRect.set(4.5f, 4.5f, 19.5f, 19.5f);
                    canvas.drawArc(drawRect, -135f, 300f, false, paint);
                    drawPath.moveTo(4.2f, 9.6f); drawPath.lineTo(6.7f, 6.7f); drawPath.lineTo(10.2f, 8.2f);
                    canvas.drawPath(drawPath, paint);
                    break;
                case DOCK:
                    drawRect.set(3.4f, 4.2f, 20.6f, 19.8f);
                    canvas.drawRoundRect(drawRect, 2.4f, 2.4f, paint);
                    canvas.drawLine(16.4f, 6.6f, 16.4f, 17.4f, paint);
                    drawPath.moveTo(7.0f, 12f); drawPath.lineTo(13.4f, 12f);
                    drawPath.moveTo(10.8f, 9.2f); drawPath.lineTo(13.6f, 12f); drawPath.lineTo(10.8f, 14.8f);
                    canvas.drawPath(drawPath, paint);
                    break;
                case LOCK:
                    drawRect.set(6.5f, 10.2f, 17.5f, 20.6f);
                    canvas.drawRoundRect(drawRect, 2.0f, 2.0f, paint);
                    drawRect.set(8.4f, 3.6f, 15.6f, 13.6f);
                    canvas.drawArc(drawRect, 180f, 180f, false, paint);
                    paint.setStyle(Paint.Style.FILL);
                    canvas.drawCircle(12f, 15.4f, 1.3f, paint);
                    paint.setStyle(Paint.Style.STROKE);
                    break;
                case UNLOCK:
                    drawRect.set(6.5f, 10.2f, 17.5f, 20.6f);
                    canvas.drawRoundRect(drawRect, 2.0f, 2.0f, paint);
                    drawPath.moveTo(8.4f, 10.2f); drawPath.lineTo(8.4f, 7.2f);
                    drawRect.set(8.4f, 3.6f, 15.6f, 10.8f);
                    drawPath.arcTo(drawRect, 180f, 150f, false);
                    canvas.drawPath(drawPath, paint);
                    paint.setStyle(Paint.Style.FILL);
                    canvas.drawCircle(12f, 15.4f, 1.3f, paint);
                    paint.setStyle(Paint.Style.STROKE);
                    break;
            }
            canvas.restoreToCount(save);
        }

        @Override public void setAlpha(int alpha) {
            drawableAlpha = Math.max(0, Math.min(255, alpha));
            paint.setAlpha(drawableAlpha);
            invalidateSelf();
        }
        @Override public void setColorFilter(ColorFilter filter) { paint.setColorFilter(filter); invalidateSelf(); }
        @Override public int getOpacity() { return android.graphics.PixelFormat.TRANSLUCENT; }
    }

    private final class WaveformView extends View {
        private final Paint paint = new Paint(Paint.ANTI_ALIAS_FLAG);
        private final Path wavePath = new Path();
        private final ValueAnimator animator;
        private float phase;
        private boolean running;
        private boolean completed;
        private long lastFrameAt;
        private float scaleFactor = 1f;

        WaveformView(Context source) {
            super(source);
            paint.setColor(Color.rgb(48, 235, 153));
            paint.setStrokeWidth(dp(1.7f));
            paint.setStyle(Paint.Style.STROKE);
            paint.setStrokeCap(Paint.Cap.ROUND);
            animator = ValueAnimator.ofFloat(0f, (float) (Math.PI * 2));
            animator.setDuration(1900L);
            animator.setRepeatCount(ValueAnimator.INFINITE);
            animator.setInterpolator(new LinearInterpolator());
            animator.addUpdateListener(value -> {
                long now = SystemClock.uptimeMillis();
                if (now - lastFrameAt < 32L) return;
                lastFrameAt = now;
                phase = (float) value.getAnimatedValue();
                invalidate();
            });
        }

        void setScaleFactor(float scale) {
            scaleFactor = Math.max(0.8f, Math.min(1.4f, scale));
            paint.setStrokeWidth(dp(1.7f) * scaleFactor);
            invalidate();
        }

        void setRunning(boolean active) {
            boolean shouldRun = active && !reducedMotion && getWindowVisibility() == View.VISIBLE;
            if (running == active && animator.isRunning() == shouldRun) return;
            running = active;
            if (shouldRun) {
                if (!animator.isRunning()) animator.start();
            } else {
                animator.cancel();
                if (!active) phase = 0f;
                invalidate();
            }
        }

        void setCompleted(boolean value) {
            if (completed == value) return;
            completed = value;
            paint.setColor(value ? Color.rgb(111, 255, 185) : Color.rgb(48, 235, 153));
            invalidate();
        }

        void stop() {
            animator.cancel();
            running = false;
        }

        @Override protected void onWindowVisibilityChanged(int visibility) {
            super.onWindowVisibilityChanged(visibility);
            if (visibility != View.VISIBLE) {
                animator.cancel();
            } else if (running && !reducedMotion && screenInteractive && expanded && !morphInProgress) {
                if (!animator.isRunning()) animator.start();
            }
        }

        @Override protected void onDetachedFromWindow() {
            animator.cancel();
            super.onDetachedFromWindow();
        }

        @Override protected void onDraw(Canvas canvas) {
            super.onDraw(canvas);
            float width = getWidth();
            float height = getHeight();
            if (width <= 0f || height <= 0f) return;
            float center = height / 2f;
            float amplitude = running ? height * 0.27f : height * (completed ? 0.16f : 0.08f);
            wavePath.reset();
            wavePath.moveTo(0f, center);
            for (int x = 0; x <= width; x += Math.max(2, Math.round(dp(3) * scaleFactor))) {
                float envelope = (float) (0.35 + 0.65 * Math.sin(Math.PI * x / width));
                float wave = (float) Math.sin((x / Math.max(1f, width)) * Math.PI * 5.5f + phase);
                wavePath.lineTo(x, center - wave * amplitude * envelope);
            }
            canvas.drawPath(wavePath, paint);
        }
    }

    private String formatDuration(long durationMs) {
        long totalSeconds = Math.max(0L, durationMs) / 1000L;
        long hours = totalSeconds / 3600L;
        long minutes = (totalSeconds % 3600L) / 60L;
        long seconds = totalSeconds % 60L;
        return hours > 0L
            ? String.format(Locale.ROOT, "%02d:%02d:%02d", hours, minutes, seconds)
            : String.format(Locale.ROOT, "%02d:%02d", minutes, seconds);
    }

    private String timePattern(JSONObject settings) {
        boolean seconds = settings.optBoolean("showSeconds", true);
        if (settings.optBoolean("use24h", false)) return seconds ? "HH:mm:ss" : "HH:mm";
        return seconds ? "h:mm:ss a" : "h:mm a";
    }
}
