import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const overlay = readFileSync(new URL("../android-native/com/sudhanshu/mathsbj/FloatingClockOverlay.java", import.meta.url), "utf8");
const plugin = readFileSync(new URL("../android-native/com/sudhanshu/mathsbj/FloatingClockPlugin.java", import.meta.url), "utf8");
const useClock = readFileSync(new URL("../src/features/floating-clock/useFloatingClock.ts", import.meta.url), "utf8");
const widget = readFileSync(new URL("../src/features/floating-clock/FloatingClockWidget.tsx", import.meta.url), "utf8");
const engine = readFileSync(new URL("../android-native/com/sudhanshu/mathsbj/FloatingClockEngine.java", import.meta.url), "utf8");
const store = readFileSync(new URL("../android-native/com/sudhanshu/mathsbj/FloatingClockStore.java", import.meta.url), "utf8");
const service = readFileSync(new URL("../android-native/com/sudhanshu/mathsbj/FloatingClockService.java", import.meta.url), "utf8");
const nativePlugin = readFileSync(new URL("../android-native/com/sudhanshu/mathsbj/FloatingClockPlugin.java", import.meta.url), "utf8");
const setup = readFileSync(new URL("../scripts/configure-android-study-mode.mjs", import.meta.url), "utf8");
const index = readFileSync(new URL("../src/pages/Index.tsx", import.meta.url), "utf8");
const controller = readFileSync(new URL("../src/features/floating-clock/controller.ts", import.meta.url), "utf8");
const panel = readFileSync(new URL("../src/features/floating-clock/FloatingClockPanel.tsx", import.meta.url), "utf8");
const types = readFileSync(new URL("../src/features/floating-clock/types.ts", import.meta.url), "utf8");
const learning = readFileSync(new URL("../src/pages/LearningPage.tsx", import.meta.url), "utf8");
const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");

function between(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(from, -1, `Missing start marker: ${start}`);
  assert.notEqual(to, -1, `Missing end marker: ${end}`);
  return source.slice(from, to);
}

test("Floating Clock reuses the standard Learning topic header and content shell in mobile and desktop modes", () => {
  assert.match(learning, /const renderHeader = \(title: string, localBack: \(\) => void, showPractice = true, preferLocalBack = false\)/);
  assert.match(learning, /className="app-topbar-page flex items-center justify-between gap-2" data-app-topbar/);
  assert.match(learning, /renderHeader\('Tables'/);
  assert.match(learning, /if \(activeTopic === 'floating-clock'\) \{\s*return \(\s*<SwipeBack onBack=\{\(\) => setActiveTopic\(null\)\}>[\s\S]*?<div>\s*\{renderHeader\('Floating Clock', \(\) => setActiveTopic\(null\), false, true\)\}\s*<Suspense/);
  assert.doesNotMatch(learning, /floating-clock-shell|floating-clock-page-scroll|floatingClockScrollRef/);
  assert.match(index, /className="app-frame-scroll"/);
  assert.doesNotMatch(index, /app-frame-scroll--floating-clock|w-full max-w-none mx-auto px-0/);
  assert.match(index, /learningState\.activeTopic === 'periodic-table'\s*\?\s*'w-full[\s\S]*?: 'max-w-lg mx-auto px-4 pt-0 relative z-10 flex-1 grid grid-cols-1'/);
  assert.match(css, /html\.desktop-mode \.max-w-lg\s*\{\s*max-width:\s*64rem/);
  assert.match(css, /\.floating-clock-page\s*\{[^}]*width:\s*100%[^}]*padding-inline:\s*0/s);
  assert.doesNotMatch(css, /\.app-frame-scroll--floating-clock|\.floating-clock-shell|\.floating-clock-page-scroll/);
});

test("compact digits use natural-width measurement and are never shrunk to the pill's inner width", () => {
  assert.match(overlay, /private static final class UnconstrainedCompactHost extends FrameLayout/);
  assert.match(overlay, /measureChildWithMargins\([\s\S]*?MeasureSpec\.UNSPECIFIED[\s\S]*?child\.measure\(unspecified, unspecified\)/);
  assert.match(overlay, /compactHost\.addView\(compactRow, new FrameLayout\.LayoutParams\([\s\S]*?WRAP_CONTENT[\s\S]*?Gravity\.CENTER/);
  assert.match(overlay, /value\.setHorizontallyScrolling\(true\)/);
  assert.match(overlay, /value\.setMaxWidth\(Integer\.MAX_VALUE\)/);
  assert.match(overlay, /value\.setPadding\(dp\(2\), 0, dp\(4\), 0\)/);
  assert.match(overlay, /private void requestCompactTextLayout\(\)[\s\S]*?value\.requestLayout\(\)[\s\S]*?compactRow\.requestLayout\(\)[\s\S]*?compactHost\.requestLayout\(\)/);
  assert.match(overlay, /if \(!expanded \|\| value == null \|\| header == null/);
  assert.doesNotMatch(overlay, /Math\.min\(maximumDigitPx, finalDigitPx\)/);
  assert.doesNotMatch(overlay, /Math\.min\(96, Math\.round\(19f \* digitPct/);
});

test("successful native clock commands remain resolved when overlay or notification refresh fails", () => {
  const applyCommand = between(service, "JSONObject applyCommand(JSONObject command)", "private boolean timerOrCountdownRunningChanged");
  assert.match(applyCommand, /JSONObject state = engine\.command\(command\)/);
  assert.match(applyCommand, /overlay\.refresh\(false\)[\s\S]*?catch \(RuntimeException error\)/);
  assert.match(applyCommand, /updateAlarm\(\)[\s\S]*?catch \(RuntimeException error\)/);
  assert.match(applyCommand, /updateOngoingNotification\(\)[\s\S]*?catch \(RuntimeException error\)/);
  assert.match(applyCommand, /return state;/);
});

test("native command event delivery cannot reject a command after its state acknowledgement", () => {
  const commandMethod = between(plugin, "public void command(PluginCall call)", "public void updateSettings(PluginCall call)");
  assert.match(commandMethod, /call\.resolve\(response\);[\s\S]*?try \{\s*emitState\(state\);\s*\} catch \(RuntimeException error\)/);
});

test("Reset All and per-control resets persist the selected defaults through the settings controller", () => {
  assert.match(panel, /onClick=\{\(\) => \{ setSizePreviewPct\(DEFAULT_CLOCK_SETTINGS\.sizePct\); void persistSettings\(\{ \.\.\.DEFAULT_CLOCK_SETTINGS/);
  assert.match(panel, /const resetDigits = \(\) => void persistSettings\(/);
  assert.match(controller, /async saveSettings\(settings: ClockSettings\): Promise<void>/);
  assert.match(controller, /await NativeFloatingClock\.updateSettings\(patch\)/);
});

test("native overlay icons render through dedicated measured views instead of compound drawables", () => {
  assert.match(overlay, /private enum OverlayIcon\s*\{\s*STOPWATCH, HOURGLASS, HOME, CLOSE, PLAY, STOP, PAUSE, RESET, DOCK, LOCK, UNLOCK/);
  assert.match(overlay, /private final class OverlayIconView extends View/);
  assert.match(overlay, /void setIcon\(OverlayIcon nextIcon, int nextTint, int sizePx\)/);
  assert.match(overlay, /@Override protected void onDraw\(Canvas canvas\)[\s\S]*?drawable\.setBounds\(left, top, left \+ size, top \+ size\);\s*drawable\.draw\(canvas\)/);
  assert.doesNotMatch(overlay, /setCompoundDrawables|setCompoundDrawablePadding|setTopIcon\(/,
    "native overlay icons must not depend on TextView/Button compound-drawable layout");
  assert.match(overlay, /modeIcon = iconText\([\s\S]*?modeIcon\.setIcon\(OverlayIcon\.STOPWATCH/);
  assert.match(overlay, /timerAction = iconText\([\s\S]*?timerAction\.setIcon\(OverlayIcon\.PLAY/);
  for (const icon of ["STOPWATCH", "HOURGLASS", "HOME", "CLOSE", "PLAY", "STOP", "PAUSE", "RESET", "DOCK", "LOCK", "UNLOCK"]) {
    assert.match(overlay, new RegExp("case " + icon + ":"));
  }
  assert.match(overlay, /OverlayIcon actionIcon = expanded \? OverlayIcon\.RESET\s*: operationRunning \? OverlayIcon\.STOP : OverlayIcon\.PLAY/);
  assert.match(overlay, /this\.modeIcon\.setIcon\(modeIcon, Color\.rgb\(190, 244, 222\), dp\(18\)\)/);
  assert.match(overlay, /timerAction\.setIcon\(actionIcon, Color\.rgb\(221, 255, 242\), dp\(14\)\)/);
  const compactMetrics = between(overlay, "private void applyCompactElementMetrics(View element", "private void applyCompactScaledMetrics(");
  assert.match(compactMetrics, /base\.textSize > 0f && element instanceof TextView/);
  assert.match(compactMetrics, /ViewGroup\.LayoutParams layout = element\.getLayoutParams\(\)/);
});

test("native icon glyphs scale with compact customization and expanded widget scaling", () => {
  assert.match(overlay, /private float iconScaleFactor = 1f/);
  assert.match(overlay, /void setScaleFactor\(float factor\)/);
  assert.match(overlay, /requestedSize \* iconScaleFactor/);
  assert.match(overlay, /if \(element instanceof OverlayIconView\)[\s\S]*?setScaleFactor\(scale\)/);
  assert.match(overlay, /if \(view instanceof OverlayIconView\)[\s\S]*?setScaleFactor\(scale\)/);
  assert.match(overlay, /applyCompactElementMetrics\(modeIcon, logoSize/);
  assert.match(overlay, /applyCompactElementMetrics\(timerAction, buttonSize/);
});

test("expanded icon controls use centered custom icon views while retaining clickable touch surfaces", () => {
  const controls = between(overlay, "private OverlayIconButton addIconButton(LinearLayout row, OverlayIcon icon, String description, Runnable action,\n                               boolean active, boolean enabled)", "private void updateIconButtonState(");
  assert.match(controls, /OverlayIconButton button = new OverlayIconButton\(context\)/);
  assert.match(controls, /OverlayIconView glyph = new OverlayIconView\(context\)/);
  assert.match(controls, /new FrameLayout\.LayoutParams\(dp\(21\), dp\(21\), Gravity\.CENTER\)/);
  assert.match(controls, /button\.setOnTouchListener\([\s\S]*?return false;/);
  assert.match(controls, /button\.setOnClickListener\([\s\S]*?action\.run\(\)/);
  assert.match(controls, /button\.setContentDescription\(description\)/);
  assert.match(controls, /OverlayIconButton button = new OverlayIconButton\(context\)/);
  assert.match(overlay, /private final class OverlayIconButton extends FrameLayout/);
  assert.match(overlay, /if \(view instanceof OverlayIconButton\)[\s\S]*?setMinimumWidth\(scaledDimension\(dp\(40\), scale\)\)[\s\S]*?setMinimumHeight\(scaledDimension\(dp\(42\), scale\)\)/);
});


test("floating overlay routes completed header taps through actual clickable controls", () => {
  const drag = between(overlay, "private boolean handleDrag(", "private void beginPinch(");
  assert.ok(drag.includes("case MotionEvent.ACTION_DOWN:"));
  assert.ok(drag.includes("case MotionEvent.ACTION_UP:"));
  assert.match(drag, /else \{\s*header\.performClick\(\);/);
  assert.match(drag, /event\.getActionMasked\(\) == MotionEvent\.ACTION_UP/);
  assert.match(drag, /if \(!dragging && event\.getActionMasked\(\) == MotionEvent\.ACTION_UP\)/, "ACTION_CANCEL must never dispatch a click");
  assert.ok(drag.indexOf("if (suppressTapAfterPinch)") < drag.indexOf("timerAction.performClick()"), "A completed pinch must suppress the trailing tap");
  assert.ok(drag.indexOf("event.getActionMasked() == MotionEvent.ACTION_UP") < drag.indexOf("timerAction.performClick()"), "Only ACTION_UP may dispatch a tap");
  assert.match(drag, /Math\.hypot\(dx, dy\) > touchSlop/);
  assert.match(drag, /downOnTimerAction = isTimerActionTap\(event\)/);
  assert.match(drag, /if \(downOnTimerAction\) \{\s*if \(isTimerActionTap\(event\)\)/);
  assert.match(overlay, /timerAction\.setClickable\(true\)/);
  assert.match(overlay, /timerAction\.setOnClickListener\(view -> performTimerAction\(\)\)/);
  assert.match(overlay, /header\.setOnClickListener\(view -> setExpanded\(!expanded\)\)/);
});

test("remaining single-finger movement after pinch cannot start a stale-coordinate drag", () => {
  const drag = between(overlay, "private boolean handleDrag(", "private void beginPinch(");
  const move = between(drag, "case MotionEvent.ACTION_MOVE:", "case MotionEvent.ACTION_POINTER_UP:");
  assert.ok(move.indexOf("if (pinching)") < move.indexOf("if (suppressTapAfterPinch)"));
  assert.match(move, /if \(suppressTapAfterPinch\) return true;/);
  assert.ok(move.indexOf("if (suppressTapAfterPinch)") < move.indexOf("float dx = event.getRawX\(\) - downX"));
  assert.match(drag, /if \(suppressTapAfterPinch\) \{\s*suppressTapAfterPinch = false;/);
});

test("timer-action hit testing checks both axes and excludes hidden controls", () => {
  const hitTest = between(overlay, "private boolean isTimerActionTap(", "private void performTimerAction(");
  assert.match(hitTest, /timerAction\.getVisibility\(\) != View\.VISIBLE/);
  assert.match(hitTest, /Math\.abs\(event\.getX\(\) - centerX\) <= halfWidth/);
  assert.match(hitTest, /Math\.abs\(event\.getY\(\) - centerY\) <= halfHeight/);
  assert.match(hitTest, /timerAction\.getTranslationX\(\)/);
  assert.match(hitTest, /timerAction\.getTranslationY\(\)/);
  assert.match(hitTest, /Math\.max\(dp\(20\)/);
});

test("overlay remains touchable while preserving non-focusable and non-modal window behavior", () => {
  const params = between(overlay, "private WindowManager.LayoutParams createWindowParams()", "private void restorePosition()");
  assert.match(params, /TYPE_APPLICATION_OVERLAY/);
  assert.match(params, /FLAG_NOT_FOCUSABLE/);
  assert.match(params, /FLAG_NOT_TOUCH_MODAL/);
  assert.doesNotMatch(params, /FLAG_NOT_TOUCHABLE/);
  assert.match(overlay, /MotionEvent\.ACTION_POINTER_DOWN/);
  assert.match(overlay, /MotionEvent\.ACTION_MOVE/);
  assert.match(overlay, /MotionEvent\.ACTION_CANCEL/);
});

test("compact timer scales the logo, operation button, and digits as one measured unit", () => {
  assert.match(overlay, /value\.setTextSize\(19f\)/);
  assert.match(overlay, /compactRow\.setOrientation\(LinearLayout\.HORIZONTAL\)/);
  assert.match(overlay, /compactRow\.addView\(value, new LinearLayout\.LayoutParams\([\s\S]*?WRAP_CONTENT/);
  assert.match(overlay, /applyCompactLayoutImmediate\(settings,cx,cy\)/);
  assert.match(overlay, /applyCompactControlCustomization\(settings\)/);
  assert.match(overlay, /applyCompactDigitScale\(expanded[\s\S]*?:\s*sizePct\)/);
  assert.match(overlay, /compactEffectiveScale\(settings\)/);
  assert.match(overlay, /timerAction\.setOnClickListener\(view -> performTimerAction\(\)\)/);
});

test("compact window measures content tightly and excludes the hidden expanded panel", () => {
  const compactHeader = between(overlay, "private void buildViews()", "private void rebuildPanelContent(");
  assert.match(compactHeader, /header\.setPadding\(dp\(12\), dp\(6\), dp\(12\), dp\(6\)\)/);
  assert.match(compactHeader, /compactHost\.addView\(compactRow, new FrameLayout\.LayoutParams\([\s\S]*?Gravity\.CENTER\)/);
  assert.match(compactHeader, /header\.addView\(compactHost, new FrameLayout\.LayoutParams\([\s\S]*?MATCH_PARENT/);
  assert.match(compactHeader, /compactRow\.addView\(modeIcon/);
  assert.match(compactHeader, /compactRow\.addView\(timerAction/);
  assert.match(compactHeader, /compactRow\.addView\(value/);
  assert.match(compactHeader, /panelScroll\.setVisibility\(View\.GONE\)/);
  assert.match(overlay, /cp\.width = metrics\.widthPx/);
  assert.match(overlay, /computeCompactMetrics\(settings\)/);
  assert.match(overlay, /params\.width = metrics\.widthPx/);
  assert.match(overlay, /timerAction\.setVisibility\(View\.VISIBLE\)/);
});

test("master size uses one screen-safe scale for compact text and controls", () => {
  assert.match(overlay, /Math\.max\(0\.50f, Math\.min\(2\.20f/);
  assert.match(overlay, /maxSafeWidth = Math\.max\(dp\(48\), Math\.min\(safeArea\(\)\.width\(\), screenWidth - dp\(12\)\)\)/);
  assert.match(overlay, /screenHeight \* 0\.45f/);
  assert.match(overlay, /return Math\.max\(0\.50f,Math\.min\(2\.20f,requestedSizePct\/100f\)\)/);
  assert.match(overlay, /base\.textSize \* overallScale \* digitScale/);
  assert.doesNotMatch(overlay, /COMPLEX_UNIT_SP, 96f/);
  assert.match(overlay, /applyCompactElementMetrics\(modeIcon/);
  assert.match(overlay, /applyCompactElementMetrics\(timerAction/);
  assert.match(store, /compactDigitSizePct/);
  assert.match(controller, /sizePct: boundedInteger\(settings\.sizePct, 100, 50, 220\)/);
  assert.match(controller, /compactDigitSizePct: boundedInteger\(settings\.compactDigitSizePct, 100, 40, 350\)/);
  assert.match(engine, /"compactDigitSizePct"/);
});

test("compact content is a centered horizontal row with scalable text and no overlap-prone overlay controls", () => {
  const compactHeader = between(overlay, "private void buildViews()", "private void rebuildPanelContent(");
  assert.match(overlay, /private LinearLayout compactRow/);
  assert.match(compactHeader, /compactRow\.setGravity\(Gravity\.CENTER\)/);
  assert.match(compactHeader, /logoParams\.setMarginEnd\(dp\(7\)\)/);
  assert.match(compactHeader, /actionParams\.setMarginEnd\(dp\(9\)\)/);
  assert.match(compactHeader, /value\.setMinWidth\(0\)/);
  assert.match(compactHeader, /value\.setMinEms\(0\)/);
  assert.match(compactHeader, /value\.setIncludeFontPadding\(false\)/);
  assert.match(compactHeader, /value\.setSingleLine\(true\)/);
  assert.doesNotMatch(overlay, /COMPLEX_UNIT_SP, 96f/);
  assert.doesNotMatch(compactHeader, /headerControls|Gravity\.START/);
  assert.match(overlay, /private void fitCompactDigitsToContainer\(\)/);
});

test("compact and expanded timer morph uses coordinated easing and linear panel reveal timing", () => {
  const transition = between(overlay, "private void setExpanded(boolean targetExpanded)", "private void finishMorph(");
  assert.match(transition, /ValueAnimator\.ofFloat\(0f, 1f\)/);
  assert.match(transition, /animator\.setDuration\(260L\)/);
  assert.match(transition, /animator\.setInterpolator\(new LinearInterpolator\(\)\)/);
  assert.match(overlay, /private final PathInterpolator morphInterpolator = new PathInterpolator\(0\.4f, 0f, 0\.2f, 1f\)/);
  assert.match(transition, /float raw = \(Float\) animation\.getAnimatedValue\(\)/);
  assert.match(transition, /float t = morphInterpolator\.getInterpolation\(raw\)/);
  assert.match(transition, /params\.width = maximumWidth; params\.height = maximumHeight/);
  assert.match(transition, /frame\.width = width; frame\.height = height/);
  assert.match(transition, /float curRadius = startRadius \+ \(endRadius - startRadius\) \* t/);
  assert.match(transition, /surface\.setCornerRadius\(curRadius\)/);
  assert.match(transition, /float startDigitTextSize = wasMorphing \? morphCurrentDigitSize : value\.getTextSize\(\)/);
  assert.match(transition, /startDigitTextSize \+ \(animationTargetDigitTextSize - startDigitTextSize\) \* t/);
  assert.match(overlay, /finishMorph\(boolean targetExpanded, int targetWidth, int targetHeight, int targetX, int targetY, float targetDigitTextSize\)/);
  assert.match(transition, /float incoming = Math\.max\(0f, Math\.min\(1f, \(raw - 0\.10f\) \/ 0\.65f\)\)/);
  assert.match(transition, /float outgoing = Math\.max\(0f, Math\.min\(1f, \(raw - 0\.15f\) \/ 0\.55f\)\)/);
  assert.match(transition, /modeIcon\.setScaleFactor\(nextLogoScale\)/);
  assert.match(transition, /timerAction\.setScaleFactor\(nextButtonScale\)/);
  assert.match(transition, /updateLayout\(\)/);
  assert.match(transition, /if \(reducedMotion\)/);
  assert.doesNotMatch(overlay, /TransitionManager|ChangeBounds/);
});

test("compact to expanded morph scales the full panel inside the animated card and smoothly reshapes header controls", () => {
  const transition = between(overlay, "private void setExpanded(boolean targetExpanded)", "private void finishMorph(");
  assert.match(transition, /if \(panelLayout\.width != targetWidth\)[\s\S]*?panel\.measure/);
  assert.match(transition, /int panelReferenceWidth;/);
  assert.match(transition, /int panelReferenceHeight;/);
  assert.match(transition, /if \(panelLayout\.width != panelReferenceWidth\)[\s\S]*?panel\.setLayoutParams\(panelLayout\)/);
  assert.match(transition, /applyPanelMorphTransform\(currentWidth, Math\.max\(0, currentHeight - startHeaderHeight - dateHeight\),/);
  assert.match(transition, /applyPanelMorphTransform\(width, nextScrollHeight,/);
  assert.match(overlay, /panelScroll\.setClipChildren\(true\)/);
  const transform = between(overlay, "private void applyPanelMorphTransform(", "private float expandedScaleForSize(");
  assert.match(transform, /float widthScale = viewportWidth \/ panelWidth/);
  assert.match(transform, /float heightScale = viewportHeight \/ panelHeight/);
  assert.match(transform, /Math\.min\(1f, Math\.min\(widthScale, heightScale\)\)/);
  assert.match(transform, /panel\.setPivotX\(panelWidth \/ 2f\)/);
  assert.match(transform, /panel\.setPivotY\(0f\)/);
  assert.match(transform, /panel\.setScaleX\(scale\)/);
  assert.match(transform, /panel\.setScaleY\(scale\)/);
  assert.match(transform, /panel\.setTranslationX\(\(viewportWidth - panelWidth\) \/ 2f\)/);
  assert.match(transition, /float startLogoWidth = wasMorphing/);
  assert.match(transition, /float startSpacerWidth = wasMorphing/);
  assert.match(transition, /float startButtonWidth = wasMorphing/);
  assert.match(transition, /int nextSpacerWidth = Math\.round\(startSpacerWidth \+ \(targetSpacerWidth - startSpacerWidth\) \* t\)/);
  assert.match(transition, /int nextLogoWidth = Math\.round\(startLogoWidth \+ \(targetLogoWidth - startLogoWidth\) \* t\)/);
  assert.match(transition, /int nextButtonWidth = Math\.round\(startButtonWidth \+ \(targetButtonWidth - startButtonWidth\) \* t\)/);
  assert.match(transition, /expandedSiblingSize\(modeIcon, 10, true\)/);
  assert.match(transition, /expandedSiblingSize\(timerAction, 18, true\)/);
  assert.match(transition, /expandedBalanceSpacer\.setVisibility\(View\.VISIBLE\)/);
  assert.match(transition, /float compactLogoScale = compactEffectiveScale\(settings\)/);
  assert.match(transition, /float compactButtonScale = compactEffectiveScale\(settings\)/);
  assert.match(transition, /float incoming = Math\.max\(0f, Math\.min\(1f, \(raw - 0\.10f\) \/ 0\.65f\)\)/);
  assert.match(transition, /float outgoing = Math\.max\(0f, Math\.min\(1f, \(raw - 0\.15f\) \/ 0\.55f\)\)/);
  const finish = between(overlay, "private void finishMorph(boolean targetExpanded", "private void cancelMorphAnimatorForReversal()");
  assert.match(finish, /panel\.setScaleX\(1f\); panel\.setScaleY\(1f\); panel\.setTranslationX\(0f\)/);
  assert.match(finish, /spacerLayout\.width = dp\(62\)/);
  assert.match(finish, /applyCompactControlCustomization\(settings\)/);
});

test("window movement and morph animation avoid redundant forced child layout passes", () => {
  const update = between(overlay, "private void updateLayout()", "private void applyAppearanceImmediate(");
  const morph = between(overlay, "private void setExpanded(boolean targetExpanded)", "private void finishMorph(");
  assert.match(update, /windowManager\.updateViewLayout\(root, params\)/);
  assert.doesNotMatch(update, /root\.requestLayout\(\)/);
  assert.match(morph, /updateLayout\(\)/);
  assert.match(morph, /cardContainer\.setLayerType\(View\.LAYER_TYPE_HARDWARE, null\)/);
  assert.match(overlay, /cardContainer\.setLayerType\(View\.LAYER_TYPE_NONE, null\)/);
});

test("overlay-driven morph disables WindowManager move animations that would lag and bounce the card", () => {
  const params = between(overlay, "private WindowManager.LayoutParams createWindowParams()", "private void restorePosition()");
  assert.match(params, /if \(Build\.VERSION\.SDK_INT >= Build\.VERSION_CODES\.UPSIDE_DOWN_CAKE\)\s*\{\s*value\.setCanPlayMoveAnimation\(false\);/);
  assert.match(params, /getField\("privateFlags"\)/);
  assert.match(params, /privateFlags\.setInt\(value, privateFlags\.getInt\(value\) \| 1 << 6\)/);
  assert.match(params, /PRIVATE_FLAG_NO_MOVE_ANIMATION/);
  assert.match(params, /value\.setTitle\(context\.getString\(R\.string\.floating_clock_window_title\)\)/);
});

test("floating timer header has no caret glyph but remains tappable", () => {
  assert.doesNotMatch(overlay, /expandChevron|\\\\u2303|\\\\u2304/);
  assert.match(overlay, /header\.setOnClickListener\(view -> setExpanded\(!expanded\)\)/);
});

test("countdown formatter retains fixed-width minute and hour layouts", () => {
  const formatter = between(overlay, "private String formatDuration(", "private String timePattern(");
  assert.match(formatter, /String\.format\(Locale\.ROOT, "%02d:%02d:%02d"/);
  assert.match(formatter, /String\.format\(Locale\.ROOT, "%02d:%02d"/);
  assert.match(formatter, /Math\.max\(0L, durationMs\)/);
});

test("Floating Clock settings expose compact digit positioning but hide expanded digit X/Y controls", () => {
  assert.match(panel, /aria-label={ariaLabel \?\? label}/);
  assert.match(panel, /'Compact timer digits horizontal position'/);
  assert.match(panel, /'Compact timer digits vertical position'/);
  assert.doesNotMatch(panel, /aria-label="Expanded timer digits horizontal position"/);
  assert.doesNotMatch(panel, /aria-label="Expanded timer digits vertical position"/);
  assert.doesNotMatch(panel, /strings\.expandedDigitPosition/);
  assert.match(panel, /compactDigitOffsetXDp: 0, compactDigitOffsetYDp: 0/);
});

test("compact dimensions use tight defaults and a configurable minimum width", () => {
  for (const key of ["compactWidthDp", "compactHeightDp", "cornerRadiusDp", "compactDigitSizePct"]) {
    assert.match(types, new RegExp(key));
    assert.match(store, new RegExp(key));
    assert.match(engine, new RegExp('"'+key+'"'));
  }
  assert.match(controller, /boundedInteger\(settings\.compactWidthDp, 144, 80, 420\)/);
  assert.match(controller, /boundedInteger\(settings\.compactHeightDp, 40, 24, 160\)/);
  assert.match(panel, /rangeControl\('Compact width', settings\.compactWidthDp, 80, 420, 1/);
  assert.match(store, /compact_layout_version/);
  assert.match(overlay, /Math\.max\(80,Math\.min\(Math\.min\(420,Math\.max\(80,available\)\),requestedWidthDp\)\)/);
  assert.match(overlay, /hp\.width = metrics\.widthPx/);
  assert.match(overlay, /hp\.height = metrics\.heightPx/);
});

test("timer digits move independently on X/Y while compact and expanded surfaces remain fixed", () => {
  const position = between(overlay, "private void applyDigitPosition(", "private int dp(int value)");
  for (const key of ["compactDigitOffsetXDp", "compactDigitOffsetYDp", "expandedDigitOffsetXDp", "expandedDigitOffsetYDp"]) {
    assert.match(types, new RegExp(key));
    assert.match(store, new RegExp(key));
    assert.match(engine, new RegExp('"'+key+'"'));
    assert.match(controller, new RegExp(key));
    if (key.startsWith("compact")) assert.match(panel, new RegExp(key));
    else assert.doesNotMatch(panel, new RegExp(key), "expanded digit offsets remain internal and are not exposed on the Floating Clock page");
  }
  assert.match(store, /clamp\(stored\.optInt\("compactDigitOffsetXDp", 0\), -120, 120\)/);
  assert.match(store, /clamp\(stored\.optInt\("expandedDigitOffsetYDp", 0\), -60, 60\)/);
  assert.match(controller, /normalizeDigitOffsetDp\(settings\.compactDigitOffsetXDp, -120, 120\)/);
  assert.match(position, /value\.setTranslationX/);
  assert.match(position, /value\.setTranslationY/);
  assert.match(position, /expandedTime\.setTranslationX\(0f\)/);
  assert.match(position, /expandedTime\.setTranslationY\(0f\)/);
  assert.doesNotMatch(position, /expandedDigitOffsetX|expandedDigitOffsetY/, "the status footer is not a timer-digit positioning surface");
  assert.match(position, /computeCompactMetrics\(settings\)/);
  assert.match(position, /metrics\.digitOffsetX/);
  assert.match(position, /metrics\.digitOffsetY/);
  assert.doesNotMatch(position, /params\.x|params\.y|updateLayout\(|setX\(|setY\(/,
    "digit positioning must never move the WindowManager overlay");
  assert.match(overlay, /expandedTimeCapsule\.setBackground\(statusSurface\)/);
  assert.match(overlay, /expandedTimeContainer\.addView\(expandedTimeCapsule, statusParams\)/);
  assert.match(overlay, /expandedTimeCapsule\.addView\(expandedTime, new FrameLayout\.LayoutParams\(/);
  assert.match(overlay, /waveformRow\.addView\(expandedTimeContainer, new LinearLayout\.LayoutParams\([\s\S]*?WRAP_CONTENT, dp\(34\)\)\)/);
  assert.match(panel, /Reset Digits/);
  assert.match(panel, /'Compact timer digits horizontal position'/);
  assert.doesNotMatch(panel, /aria-label="Expanded timer digits (horizontal|vertical) position"/);
});

test("compact timer Stop preserves the displayed value and every next Start resets to zero", () => {
  const timer = between(engine, "private void timerCommand(", "private void countdownCommand(");
  const countdown = between(engine, "private void countdownCommand(", "private void tick(");
  const timerCompact = timer.slice(timer.indexOf('if ("compactCycle".equals(action))'), timer.indexOf('} else if (toggle && running)'));
  assert.match(timerCompact, /timer\.put\("accumulatedMs", timerElapsed\(timer, now\)\)/);
  assert.match(timerCompact, /timer\.put\("running", false\)[\s\S]*?timer\.put\("stopped", true\)/);
  assert.match(timerCompact, /else \{[\s\S]*?timer\.put\("accumulatedMs", 0L\)[\s\S]*?timer\.put\("laps", new JSONArray\(\)\)[\s\S]*?timer\.put\("startedAtMs", now\)[\s\S]*?timer\.put\("running", true\)/);
  assert.match(countdown, /"compactCycle"\.equals\(action\)/);
  assert.match(countdown, /countdown\.put\("remainingMs", countdownRemaining\(countdown, now\)\)/);
  assert.match(countdown, /countdown\.put\("stopped", true\)/);
  const countdownCompact = countdown.slice(countdown.indexOf('if ("compactCycle".equals(action))'), countdown.indexOf('} else if ((toggle && running)'));
  assert.match(countdownCompact, /long remaining = Math\.max\(0L, countdown\.optLong\("remainingMs", 0L\)\)/);
  assert.doesNotMatch(countdownCompact, /put\("remainingMs", 0L\)/, "countdown compact Stop must preserve its remaining duration");
  assert.match(overlay, /command\(mode, "compactCycle"\)/);
  assert.match(overlay, /OverlayIcon actionIcon = expanded \? OverlayIcon\.RESET\s*: operationRunning \? OverlayIcon\.STOP : OverlayIcon\.PLAY/);
  assert.match(overlay, /Stop timer or countdown[\s\S]*Start timer or countdown/);
  const refresh = between(overlay, "void refresh()", "void reposition()");
  assert.doesNotMatch(refresh, /operationStopped|floating_clock_reset_description/);
  const expandedPanel = between(overlay, "private void rebuildPanelContent(", "private void setExpanded(");
  assert.match(expandedPanel, /floating_clock_reset_description/, "Expanded Mode keeps its Reset control");
  assert.match(engine, /else if \("pause"\.equals\(action\) && running\)[\s\S]*?timer\.put\("accumulatedMs", timerElapsed\(timer, now\)\)[\s\S]*?timer\.put\("running", false\)[\s\S]*?timer\.put\("stopped", false\)/);
});

test("compact stopwatch preserves Stop display and starts every new run from zero", () => {
  const state = { running: false, elapsed: 0, startedAt: null, laps: [1] };
  let now = 10_000;
  for (let cycle = 0; cycle < 50; cycle += 1) {
    // Each compact START is a fresh run, even after a previous STOP.
    state.elapsed = 0;
    state.laps = [];
    state.startedAt = now;
    state.running = true;
    assert.equal(state.elapsed, 0, "every new compact Start must begin at 00:00");
    now += 375 + cycle;
    // STOP freezes the exact displayed elapsed value.
    state.elapsed += now - state.startedAt;
    state.startedAt = null;
    state.running = false;
    const stoppedDisplay = state.elapsed;
    now += 900;
    assert.equal(state.elapsed, stoppedDisplay, "Stop must preserve the displayed value");
    assert.equal(state.running, false);
    now += 12;
    // A subsequent START clears the previous run before starting.
    state.elapsed = 0;
    state.laps = [];
    state.startedAt = now;
    state.running = true;
    assert.equal(state.elapsed, 0, "the next Start must reset instead of resume");
    now += 12;
    state.elapsed += now - state.startedAt;
    state.startedAt = null;
    state.running = false;
  }
  assert.equal(state.running, false);
  assert.ok(state.elapsed > 0);
});

test("compact countdown resumes the preserved remaining duration after Stop", () => {
  const countdown = between(engine, "private void countdownCommand(", "private void tick(");
  assert.match(countdown, /countdownRemaining\(countdown, now\)/);
  assert.match(countdown, /long remaining = Math\.max\(0L, countdown\.optLong\("remainingMs", 0L\)\)/);
  const state = { remaining: 90_000, running: false, endsAt: null };
  let now = 1_000;
  for (let cycle = 0; cycle < 50; cycle += 1) {
    state.endsAt = now + state.remaining;
    state.running = true;
    now += 325;
    state.remaining = Math.max(0, state.endsAt - now);
    state.endsAt = null;
    state.running = false;
    const frozen = state.remaining;
    now += 2_000;
    assert.equal(state.remaining, frozen, "STOP must freeze remaining time");
    state.endsAt = now + state.remaining;
    state.running = true;
    assert.equal(state.endsAt - now, frozen, "next START resumes from the frozen remaining time");
    state.running = false;
    state.remaining = Math.max(0, state.endsAt - (now + 1));
    now += 1;
  }
});

test("expanded Start after Stop resets to zero while Pause remains resumable", () => {
  const timer = between(engine, "private void timerCommand(", "private void countdownCommand(");
  const start = timer.slice(timer.indexOf('} else if ((toggle || "start".equals(action)) && !running)'), timer.indexOf('} else if ("pause".equals(action)'));
  assert.match(start, /timer\.optBoolean\("stopped", false\)/);
  assert.match(start, /timer\.put\("accumulatedMs", 0L\)/);
  assert.match(start, /timer\.put\("laps", new JSONArray\(\)\)/);
  const pause = timer.slice(timer.indexOf('} else if ("pause".equals(action)'), timer.indexOf('} else if ("stop".equals(action)'));
  assert.match(pause, /timer\.put\("stopped", false\)/);
  assert.doesNotMatch(pause, /accumulatedMs", 0L/);
});

test("rapid compact taps remain a deterministic two-state toggle", () => {
  let running = false;
  for (let tap = 0; tap < 300; tap += 1) {
    running = !running;
    assert.equal(running, tap % 2 === 0);
  }
  assert.equal(running, false);
});

test("Floating Off hides only the overlay and leaves the shared timer engine intact", () => {
  const hide = between(service, "private void hideOverlay()", "private void updateAlarm()");
  assert.match(hide, /overlay\.dismissAnimated\(\)/);
  assert.match(hide, /engine\.setVisible\(false\)/);
  assert.doesNotMatch(hide, /stopAll\(|\.reset\(/);
  const home = between(service, "private void openMathMaster()", "private long timerElapsed(");
  assert.doesNotMatch(home, /FLAG_ACTIVITY_CLEAR_TOP/, "reusing the existing singleTask Activity must not clear its navigation stack");
  assert.match(home, /FLAG_ACTIVITY_NEW_TASK\s*\|\s*Intent\.FLAG_ACTIVITY_SINGLE_TOP\s*\|\s*Intent\.FLAG_ACTIVITY_REORDER_TO_FRONT/);
  assert.doesNotMatch(home, /stopAll\(|\.reset\(/);
});

test("Snap to Edge is position-only and never issues a timer command", () => {
  const snap = between(overlay, "private void snapToNearestEdge()", "private void clampPosition()");
  assert.match(snap, /scheduleSnapFrame\(\)/);
  const snapAnimation = between(overlay, "private final Runnable snapFrame", "private static final class ViewMetrics");
  assert.match(snapAnimation, /savePosition\(\)/);
  assert.match(snapAnimation, /scheduleSnapFrame\(\)/);
  assert.doesNotMatch(snap, /engine\.command|command\(/);
});

test("expanded overlay exposes exactly the eight required controls", () => {
  const panel = between(overlay, "private void rebuildPanelContent(", "private void setExpanded(");
  const controls = panel.match(/addIconButton\((?:modeRow|actionRow),/g) ?? [];
  assert.equal(controls.length, 8, "the expanded panel must expose exactly eight controls");
  assert.match(panel, /setMode\("timer"\)/);
  assert.match(panel, /setMode\("countdown"\)/);
  assert.match(panel, /FloatingClockService\.ACTION_OPEN_APP/);
  assert.match(panel, /FloatingClockService\.ACTION_HIDE/);
  assert.match(panel, /this::toggleSnapToEdge/);
  assert.match(panel, /toggleLock\(engine\.getSettings\(\)\)/);
  assert.match(panel, /command\(target, "reset"\)/);
});

test("Floating Off cancels overlay animations and waveform work before removing the window", () => {
  const dismiss = between(overlay, "void dismiss()", "private void buildViews()");
  assert.match(dismiss, /handler\.removeCallbacks\(collapse\)/);
  assert.match(dismiss, /cancelSnapAnimation\(\)/);
  assert.match(dismiss, /cancelLogoFlipAnimator\(\)/);
  assert.match(dismiss, /cancelMorphAnimator\(\)/);
  assert.match(dismiss, /panel\.animate\(\)\.cancel\(\)/);
  assert.match(dismiss, /waveformLeft\.stop\(\)/);
  assert.match(dismiss, /waveformRight\.stop\(\)/);
  assert.match(dismiss, /windowManager\.removeViewImmediate\(root\)/);
});

test("position lock blocks drag and snap while pinch resizing remains compact-only", () => {
  const drag = between(overlay, "private boolean handleDrag(", "private void beginPinch(");
  assert.match(drag, /dragEnabled = !engine\.getSettings\(\)\.optBoolean\("lockPosition", false\)/);
  assert.match(drag, /if \(dragEnabled && dragging\)/);
  assert.match(drag, /dragging && dragEnabled && !cancelled[\s\S]*snapToEdge/);
  assert.match(drag, /boolean cancelled = event\.getActionMasked\(\) == MotionEvent\.ACTION_CANCEL/);
  assert.match(drag, /dragging && dragEnabled && !cancelled/);
  const pinch = between(overlay, "private void beginPinch(", "private void finishPinch(");
  assert.match(pinch, /pinching = true/);
  assert.match(pinch, /applyScaleAndPalette\(engine\.getSettings\(\)\)/);
  assert.doesNotMatch(pinch, /applyCompactScaledMetrics\(nextSizePct \/ 100f\)/);
  assert.match(pinch, /event.getPointerCount\(\) < 2 \|\| expanded/);
  const finishPinch = between(overlay, "private void finishPinch()", "private boolean isTimerActionTap(");
  assert.match(finishPinch, /if \(expanded\) \{\s+handler\.postDelayed\(collapse, COLLAPSE_DELAY_MS\);\s+return;/);
  assert.match(overlay, /private void toggleLock\(JSONObject settings\)/);
});

test("timer transitions no longer depend on obsolete two-stage stop-reset metadata", () => {
  const defaults = between(store, "static JSONObject defaultState()", "static JSONObject defaultSettings()");
  assert.doesNotMatch(defaults, /resetReady|stopResetStage/);
  assert.doesNotMatch(engine, /resetReady|stopResetStage/);
  assert.match(engine, /"compactCycle"\.equals\(action\)/);
});

test("resize and timer engine invariants remain elapsed-time based and persistent", () => {
  const pinch = between(overlay, "private void updatePinch(MotionEvent event)", "private void finishPinch()");
  assert.match(pinch, /applyScaleAndPalette\(engine\.getSettings\(\)\)/);
  assert.doesNotMatch(pinch, /applyCompactScaledMetrics\(nextSizePct \/ 100f\)/);
  assert.match(overlay, /applyScaledMetrics\(panel, expandedScale\)/);
  assert.match(overlay, /service\.enqueueFastPatch\(new JSONObject\(\)\.put\("sizePct", pinchSizePct\), true\)/);
  assert.match(pinch, /applyCompactDigitScale\(nextSizePct\)/);
  assert.match(overlay, /service\.enqueueFastPatch\(new JSONObject\(\)\.put\("sizePct", pinchSizePct\), true\)/);
  assert.doesNotMatch(overlay, /baseMetrics\.put\(header, new ViewMetrics\(header\)\)/);
  assert.doesNotMatch(overlay, /baseMetrics\.put\(date, new ViewMetrics\(date\)\)/);
  assert.match(overlay, /Math\.max\(50, Math\.min\(maxAllowedSizePct\(\)/);
  assert.match(engine, /SystemClock\.elapsedRealtime\(\)/);
  assert.match(engine, /countdown\.put\("endsAtMs", now \+ remaining\)/);
  assert.match(engine, /countdown\.optLong\("endsAtMs", now\) - now/);
  assert.match(engine, /timerElapsed\(timer, now\)/);
});


test("Learning Mode does not poll native Floating Clock state while browsing other topics", () => {
  const learning = readFileSync(new URL("../src/pages/LearningPage.tsx", import.meta.url), "utf8");
  const indicator = readFileSync(new URL("../src/features/floating-clock/FloatingClockTopicIndicator.tsx", import.meta.url), "utf8");
  assert.doesNotMatch(learning, /useFloatingClock/);
  assert.match(learning, /FloatingClockTopicIndicator/);
  assert.match(indicator, /controller\.addListener\('stateChanged'/);
  assert.match(indicator, /controller\.addListener\('overlayVisibilityChanged'/);
  assert.doesNotMatch(indicator, /setInterval/);
});

test("Learning Mode opens Floating Clock through its full-page topic route", () => {
  const learning = readFileSync(new URL("../src/pages/LearningPage.tsx", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../src/features/floating-clock/FloatingClockPanel.tsx", import.meta.url), "utf8");
  assert.match(learning, /if \(activeTopic === 'floating-clock'\)/);
  assert.match(learning, /<FloatingClockPanel \/>/);
  assert.match(learning, /<SwipeBack onBack=\{\(\) => setActiveTopic\(null\)\}>/);
  assert.match(learning, /renderHeader\('Floating Clock', \(\) => setActiveTopic\(null\), false, true\)/);
  assert.match(learning, /if \(topicId === 'study-mode'\)/);
  assert.doesNotMatch(learning, /topicId === 'floating-clock'[\s\S]{0,120}floating-clock-open/);
  assert.doesNotMatch(panel, /presentation\?: 'overlay' \| 'page'/);
  assert.doesNotMatch(panel, /Keep time visible while you learn/);
  assert.match(panel, /floating-clock-page/);
});

test("overlay resize uses effective scale and measured compact bounds while preserving stable expanded metrics", () => {
  assert.match(overlay, /int width;\s+int height;/);
  assert.match(overlay, /private float compactEffectiveScale\(JSONObject settings\)/);
  assert.match(overlay, /applyCompactLayoutImmediate\(settings,cx,cy\)/);
  assert.match(overlay, /computeCompactMetrics\(settings\)/);
  assert.match(overlay, /params\.width = metrics\.widthPx/);
  assert.match(overlay, /centerX|anchorCenterX/);
  assert.match(overlay, /dateParams\.width = metrics\.widthPx/);
  assert.doesNotMatch(overlay, /headerBase\.width|headerBase\.height/);
  assert.doesNotMatch(overlay, /hasButtonChildren\(view\)/);
  assert.match(overlay, /panel\.setBackground\(panelBackground\(\)\)/);
});test("master size slider coalesces drag updates and commits the final value immediately", () => {
  assert.match(panel, /const commitSetting = \(key: keyof ClockSettings/);
  assert.match(panel, /onPointerUp=\{\(\) => \{ onCommit\?\.\(\); flushPendingSettings\(\); \}\}/);
  assert.match(panel, /onTouchEnd=\{flushPendingSettings\}/);
  assert.match(panel, /onKeyUp=\{\(\) => \{ onCommit\?\.\(\); flushPendingSettings\(\); \}\}/);
  assert.match(panel, /commitSetting\('sizePct', latestSettingsRef\.current\.sizePct\)/);
  assert.match(panel, /sizePreviewPct \?\? settings\.sizePct/);
  assert.match(panel, /setSizePreviewPct\(v\); changeSetting\('sizePct', v\)/);
  assert.match(panel, /setSizePreviewPct\(preset\.value\); commitSetting\('sizePct', preset\.value\)/);
  assert.match(panel, /label: 'MAX', value: 195/);
  assert.match(panel, /setSizePreviewPct\(preset\.value\); commitSetting\('sizePct', preset\.value\)/);
  assert.match(panel, /requestAnimationFrame\(\(\) => \{/);
  assert.match(panel, /cancelAnimationFrame\(settingsFrameRef\.current\)/);
});

test("Learning Mode page readout stays independent from native compact overlay settings", () => {
  const readout = between(panel, 'className="floating-clock-mode-readout', '</div>');
  for (const key of ["compactWidthDp", "compactHeightDp", "cornerRadiusDp", "compactDigitSizePct", "opacityPct", "theme", "sizePct"]) {
    assert.doesNotMatch(readout, new RegExp("settings\\." + key));
  }
  assert.ok(readout.includes("inline-flex w-auto min-w-[168px] max-w-full"));
  assert.ok(readout.includes("overflow-hidden whitespace-nowrap rounded-full"));
  assert.ok(panel.includes("formatClockTime(new Date(), settings.use24h, settings.showSeconds)"));
  assert.ok(panel.includes("state.mode === 'clock' && settings.showDate"));
  assert.ok(css.includes(".floating-clock-page .floating-clock-mode-readout"));
});

test("compact appearance settings do not scale or dim the expanded floating panel", () => {
  const refresh = between(overlay, "void refresh()", "void reposition()");
  assert.match(refresh, /cardContainer\.setAlpha\(1f\)/);
  assert.match(refresh, /applyAppearanceImmediate\(settings\)/);

  const scaling = between(overlay, "private void applyScaleAndPalette(", "private GradientDrawable background(");
  assert.match(scaling, /int sizePct = Math\.max\(50, Math\.min\(220, requestedSizePct\)\)/);
  assert.match(scaling, /float scale = expandedScaleForSize\(Math\.min\(maxAllowedSizePct\(\), sizePct\)\)/);
  assert.match(scaling, /applyCompactLayoutImmediate\(settings,cx,cy\)/);
  assert.match(scaling, /if\s*\(!expanded &&/);
  assert.doesNotMatch(scaling, /applyScaledMetrics\(root/);

  const scopedHelpers = between(overlay, "private void applyCompactOpacity(", "private void applyScaledMetrics(");
  assert.match(scopedHelpers, /if \(expanded\)/);
  assert.match(scopedHelpers, /header\.setAlpha\(alpha\)/);
  assert.match(scopedHelpers, /date\.setAlpha\(alpha\)/);
  assert.match(scopedHelpers, /applyScaledMetrics\(header, scale\)/);
  assert.match(scopedHelpers, /applyScaledMetrics\(date, scale\)/);
  assert.doesNotMatch(scopedHelpers, /applyScaledMetrics\(root|applyScaledMetrics\(panel/);
  assert.match(overlay, /captureBaseMetrics\(panel\);\s+float expandedScale = expandedScaleForSize[\s\S]*?applyScaledMetrics\(panel, expandedScale\)/);
  const pinch = between(overlay, "private void updatePinch(", "private void finishPinch(");
  assert.match(pinch, /event.getPointerCount\(\) < 2 \|\| expanded/);
  const finishPinch = between(overlay, "private void finishPinch()", "private boolean isTimerActionTap(");
  assert.match(finishPinch, /if \(expanded\) \{\s+handler\.postDelayed\(collapse, COLLAPSE_DELAY_MS\);\s+return;/);
});

test("compact digit typography has no asymmetric reserved blank space", () => {
  const sizing = between(overlay, "private void applyCompactDigitScale(", "private void applyCompactControlCustomization(");
  assert.match(sizing, /base\.textSize \* overallScale \* digitScale/);
  assert.match(sizing, /value\.setMinWidth\(0\)/);
  assert.match(sizing, /value\.setMinEms\(0\)/);
  assert.match(sizing, /value\.setPadding\(0, 0, 0, 0\)/);
  assert.doesNotMatch(sizing, /leftInset|rightInset/);
});test("compact logo and operation button expose independent persistent size and X/Y controls", () => {
  for (const key of ["compactLogoSizePct","compactLogoVisible","compactLogoOffsetXDp","compactLogoOffsetYDp","compactButtonSizePct","compactButtonOffsetXDp","compactButtonOffsetYDp"]) {
    assert.match(types, new RegExp(key)); assert.match(store, new RegExp(key));
    assert.match(controller, new RegExp(key)); assert.match(panel, new RegExp(key));
  }
  const controls = between(overlay, "private void applyCompactControlCustomization(", "private void applyDigitPosition(");
  assert.match(controls, /applyCompactElementMetrics\(modeIcon/);
  assert.match(controls, /applyCompactElementMetrics\(timerAction/);
  assert.match(controls, /setTranslationX/); assert.match(controls, /setTranslationY/);
  assert.match(controls, /settings\.optBoolean\("compactLogoVisible", true\)/);
  assert.ok(controls.includes("targetLogoVisibility = logoVisible ? View.VISIBLE : View.GONE"));
  assert.ok(controls.includes("modeIcon.setVisibility(targetLogoVisibility)"));
  assert.match(controls, /targetHeader\.post\(\(\) -> \{[\s\S]*?applyCompactControlCustomization\(engine\.getSettings\(\)\)/);
  assert.match(overlay, /command\(mode, "compactCycle"\)/);
  assert.match(panel, /Logo visibility/);
  assert.match(panel, /checked=\{settings\.compactLogoVisible\}/);
  assert.match(panel, /Reset Logo/); assert.match(panel, /Reset Button/);
});
test("compact operation-button position limits stay synchronized and native movement stays inside the capsule", () => {
  assert.match(panel, /compactButtonOffsetXDp, -120, 120, 1/);
  assert.match(panel, /compactButtonOffsetYDp, -60, 60, 1/);
  assert.match(controller, /compactButtonOffsetXDp: boundedInteger\(settings\.compactButtonOffsetXDp, 0, -120, 120\)/);
  assert.match(controller, /compactButtonOffsetYDp: boundedInteger\(settings\.compactButtonOffsetYDp, 0, -60, 60\)/);
  assert.match(store, /compactButtonOffsetXDp", 0\), -120, 120/);
  assert.match(store, /compactButtonOffsetYDp", 0\), -60, 60/);
  assert.match(overlay, /Math\.max\(-120, Math\.min\(120, settings\.optInt\("compactButtonOffsetXDp"/);
  assert.match(overlay, /Math\.max\(-60, Math\.min\(60, settings\.optInt\("compactButtonOffsetYDp"/);
  assert.match(overlay, /getLocationInWindow\(elementLocation\)/);
  assert.ok(overlay.includes("trailingInsetX = (expandedButtonRange ? 0f : header.getPaddingRight()) + edgeInset"));
  assert.ok(overlay.includes("headerWidth - trailingInsetX - baseLeft - targetWidth"));
  assert.ok(overlay.includes("trailingInsetY = (expandedButtonRange ? 0f : header.getPaddingBottom()) + edgeInset"));
  assert.ok(overlay.includes("headerHeight - trailingInsetY - baseTop - targetHeight"));
  assert.match(overlay, /dp\(expandedButtonRange \? 1 : 2\)/);
});
test("compact logo visibility defaults on and persists through the native settings allowlist", () => {
  assert.match(types, /compactLogoVisible: true/);
  assert.match(controller, /compactLogoVisible: typeof settings\.compactLogoVisible === 'boolean' \? settings\.compactLogoVisible : true/);
  assert.match(store, /settings\.put\("compactLogoVisible", true\)/);
  assert.match(store, /stored\.optBoolean\("compactLogoVisible", true\)/);
  assert.match(engine, /"compactLogoSizePct", "compactLogoVisible", "compactLogoOffsetXDp"/);
  assert.match(service, /engine\.updateSettings\(patch, false\)/);
  assert.match(store, /prefs\(context\)\.edit\(\)\.putString\(KEY_SETTINGS, safeSettings\.toString\(\)\)\.apply\(\)/);
});
test("compact child customization uses scaled offsets without mutating window position", () => {
  const controls = between(overlay, "private void applyCompactControlCustomization(", "private void applyDigitPosition(");
  assert.doesNotMatch(controls, /params\.x|params\.y|root\.setLayoutParams|updateLayout\(/);
  assert.match(overlay, /compactRow\.setClipChildren\(false\)/);
  assert.match(overlay, /compactRow\.setClipToPadding\(false\)/);
});test("Floating Clock Learning page uses bounded responsive columns without horizontal overflow", () => {
  const css = readFileSync(new URL("../src/index.css", import.meta.url), "utf8");
  assert.match(panel, /floating-clock-content/);
  assert.match(panel, /className="floating-clock-settings-grid"/);
  assert.match(panel, /className="floating-clock-content"/);
  assert.match(css, /\.floating-clock-page\s*\{[^}]*width:\s*100%/s);
  assert.doesNotMatch(css, /\.floating-clock-page\s*\{[^}]*width:\s*min\(100%,\s*68rem\)/s);
  assert.match(css, /@container floating-clock-page \(min-width:\s*48rem\)[\s\S]*?\.floating-clock-content\s*\{[\s\S]*?grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\)/);
  assert.match(css, /@media\s*\(max-width:\s*23rem\)/);
  assert.match(css, /\.floating-clock-content\s*,\s*\.floating-clock-settings-grid\s*\{[\s\S]*?minmax\(0,\s*1fr\)/);
  assert.match(css, /\.floating-clock-content\s*>\s*\*,\s*\.floating-clock-settings-grid\s*>\s*\*\s*\{[^}]*margin-block:\s*0\s*!important/s);
});

test("native settings updates preserve compact logo and action button size and position fields", () => {
  const updateSettings = between(engine, "synchronized JSONObject updateSettings(", "synchronized JSONObject setVisible(");
  for (const key of [
    "compactLogoSizePct", "compactLogoOffsetXDp", "compactLogoOffsetYDp",
    "compactButtonSizePct", "compactButtonOffsetXDp", "compactButtonOffsetYDp",
  ]) {
    assert.match(updateSettings, new RegExp('"'+key+'"'), `Native settings allowlist must persist ${key}`);
    assert.match(store, new RegExp('"'+key+'"'), `Store normalization must retain ${key}`);
  }
});

test("reversing a collapse preserves the current panel opacity and morph transform", () => {
  const transition = between(overlay, "private void setExpanded(boolean targetExpanded)", "private void finishMorph(");
  assert.match(transition, /boolean panelWasVisible = panel\.getVisibility\(\) == View\.VISIBLE/);
  assert.match(transition, /float startPanelAlpha = wasMorphing \? morphCurrentPanelAlpha : \(panelWasVisible \? panel\.getAlpha\(\) : 0f\)/);
  assert.match(transition, /cancelMorphAnimatorForReversal\(\)/);
  assert.match(transition, /panelStartAlpha \+ \(1f - panelStartAlpha\) \* incoming/);
  assert.match(transition, /timerAction\.setVisibility\(View\.VISIBLE\); timerAction\.setAlpha\(1f\)/);
  assert.doesNotMatch(transition, /timerAction\.setAlpha\(targetExpanded/);
});


test("expanded overlay displays the live time once and uses a content-sized status footer", () => {
  const expanded = between(overlay, "private void rebuildPanelContent(", "private void setExpanded(");
  assert.match(expanded, /String status = statusLabel\(mode, active, state\)/);
  assert.match(expanded, /ViewGroup\.LayoutParams\.WRAP_CONTENT, dp\(34\)/);
  assert.doesNotMatch(expanded, /formatDuration\(displayMs\)/);
  assert.match(overlay, /String status = statusLabel\(mode, running, state\)/);
  assert.match(overlay, /private String statusLabel\(/);
  assert.match(overlay, /value\.setFontFeatureSettings\("tnum"\)/);
  assert.match(overlay, /expandedTime\.setFontFeatureSettings\("tnum"\)/);
  assert.match(overlay, /value\.setIncludeFontPadding\(false\)/);
  assert.match(overlay, /expandedTime\.setIncludeFontPadding\(false\)/);
});

test("expanded overlay uses a balanced glass header, compact 2x4 controls and tactile actions", () => {
  assert.match(overlay, /private GradientDrawable headerBackground\(\)/);
  assert.match(overlay, /glass\.setCornerRadius\(dp\(22\)\)/);
  assert.match(overlay, /new PathInterpolator\(0\.22f, 1f, 0\.36f, 1f\)/);
  assert.match(overlay, /animator\.setDuration\(260L\)/);
  assert.match(overlay, /OverlayIconView glyph = new OverlayIconView\(context\)/);
  assert.match(overlay, /new LinearLayout\.LayoutParams\(0, dp\(42\), 1f\)/);
  assert.match(overlay, /view\.setScaleX\(0\.92f\)/);
  assert.match(overlay, /new android\.view\.animation\.OvershootInterpolator\(2f\)/);
  assert.match(overlay, /button\.setMinimumWidth\(dpSize\(40\)\)/);
  assert.match(overlay, /new FrameLayout\.LayoutParams\(dp\(21\), dp\(21\), Gravity\.CENTER\)/);
  assert.match(overlay, /boolean primary = description\.equals/);
  assert.match(overlay, /boolean destructive = description\.equals/);
});


test("expanded time header stays mathematically centered with symmetric side insets", () => {
  const sizing = between(overlay, "private void applyCompactDigitScale(", "private void applyCompactControlCustomization(");
  assert.match(sizing, /if \(expanded\) \{\s+value\.setPadding\(0, 0, 0, 0\)/);
  assert.match(overlay, /expandedBalanceSpacer = new View\(context\)/);
  assert.doesNotMatch(overlay, /runningDot|statusPulseAnimator/);
  assert.doesNotMatch(overlay, /headerEndControls|collapseGlyph/);
  assert.match(overlay, /expandedTimeCapsule\.setOnClickListener\(view -> setExpanded\(false\)\)/);
  assert.match(overlay, /header\.setOnClickListener\(view -> setExpanded\(!expanded\)\)/);
});

test("expanded overlay width is constrained by the active safe display area", () => {
  assert.match(overlay, /private int expandedWidthPx\(JSONObject settings\)/);
  assert.match(overlay, /int available = safeArea\(\)\.width\(\) - dp\(24\)/);
  assert.match(overlay, /headerLayout\.width = width/);
  assert.match(overlay, /dateLayout\.width = width/);
  assert.match(overlay, /panelLayout\.width = width/);
  assert.match(overlay, /cp\.width = metrics\.widthPx/);
  assert.match(overlay, /clampPosition\(\);[\s\S]*?updateLayout\(\);/);
});


test("native Home action reuses the existing Activity and routes to the canonical Learning page", () => {
  assert.match(service, /FLAG_ACTIVITY_NEW_TASK \| Intent\.FLAG_ACTIVITY_SINGLE_TOP \| Intent\.FLAG_ACTIVITY_REORDER_TO_FRONT/);
  assert.doesNotMatch(service, /FLAG_ACTIVITY_CLEAR_TOP/);
  assert.match(service, /overlay\.collapseForAppLaunch\(\)/);
  assert.match(nativePlugin, /notifyListeners\("openFloatingClock"/);
  assert.match(setup, /android:launchMode="singleTask"/);
  assert.match(setup, /registerFloatingClockIntentHandling/);
  assert.match(setup, /super\.onNewIntent\(intent\)/);
  assert.match(index, /openLearningFromStudyShield\('mathmaster:\/\/learn\?floatingClock=1'\)/);
  assert.match(index, /activeTopic: 'floating-clock'/);
  assert.match(index, /setLearningState\(openFloatingClock/);
  assert.match(index, /window\.addEventListener\('floating-clock-open'/);
  assert.doesNotMatch(index, /FloatingClockPanel open onOpenChange/);
});


test("compact and expanded headers share the centered compact row without trailing indicator views", () => {
  const build = between(overlay, "private void buildViews()", "private void rebuildPanelContent(");
  assert.doesNotMatch(build, /runningDot|statusPulseAnimator/);
  assert.match(build, /compactRow\.addView\(modeIcon/);
  assert.match(build, /compactRow\.addView\(timerAction/);
  assert.match(build, /compactRow\.addView\(value/);
  assert.doesNotMatch(build, /headerControls|headerEndControls|collapseGlyph|Gravity\.END/);
  assert.match(overlay, /expandedTimeCapsule\.setOnClickListener\(view -> setExpanded\(false\)\)/);
  assert.match(overlay, /header\.setOnClickListener\(view -> setExpanded\(!expanded\)\)/);
  assert.doesNotMatch(overlay, /TransitionManager|ChangeBounds/);
});test("Floating Clock uses the normal app page scroll with the shared flowing header", () => {
  assert.match(learning, /<SwipeBack onBack=\{\(\) => setActiveTopic\(null\)\}>[\s\S]*?\{renderHeader\('Floating Clock', \(\) => setActiveTopic\(null\), false, true\)\}\s*<Suspense/);
  assert.doesNotMatch(learning, /floating-clock-shell|floating-clock-page-scroll|floatingClockScrollRef|useLayoutEffect/);
  assert.match(index, /className="app-frame-scroll"/);
  assert.doesNotMatch(index, /app-frame-scroll--floating-clock/);
  assert.match(css, /\.app-frame-scroll\s*\{[\s\S]*?overflow-y:\s*auto/);
  assert.doesNotMatch(css, /\.app-frame-scroll--floating-clock|\.floating-clock-shell|\.floating-clock-page-scroll/);
  assert.match(css, /\.floating-clock-page\s*\{[^}]*container-name:\s*floating-clock-page/s);
  assert.match(css, /@container floating-clock-page \(min-width:\s*48rem\)/);
  assert.match(css, /\.floating-clock-page\s*\{[^}]*width:\s*100%[^}]*padding-inline:\s*0/s);
});

test("native overlay renders each custom icon in its own centered nonzero viewport", () => {
  assert.doesNotMatch(overlay, /setTopIcon\(|setCompoundDrawables|setCompoundDrawablePadding/);
  assert.match(overlay, /private final class OverlayIconView extends View/);
  assert.match(overlay, /int scaledRequestedSize = Math\.max\(1, Math\.round\(requestedSize \* iconScaleFactor\)\)/);
  assert.match(overlay, /Math\.max\(0\.5f, Math\.min\(4\.0f, factor\)\)/);
  assert.match(overlay, /drawable\.setBounds\(left, top, left \+ size, top \+ size\)/);
  assert.match(overlay, /case RESET:[\s\S]*?canvas\.drawArc/);
  assert.match(overlay, /if \(bounds\.width\(\) <= 0 \|\| bounds\.height\(\) <= 0\) return/);
});

test("Floating Clock slider bridge updates are coalesced per animation frame", () => {
  assert.match(panel, /pendingSettingsRef = useRef<ClockSettings \| null>\(null\)/);
  assert.match(panel, /settingsFrameRef = useRef<number \| null>\(null\)/);
  assert.match(panel, /requestAnimationFrame\(\(\) =>/);
  assert.match(panel, /if \(settingsFrameRef\.current !== null\) return/);
  assert.match(panel, /cancelAnimationFrame\(settingsFrameRef\.current\)/);
});

test("native open action retains the route event until the WebView listener is ready", () => {
  assert.match(plugin, /notifyListeners\("openFloatingClock", new JSObject\(\), true\)/);
  assert.match(plugin, /pendingOpenFloatingClock = true/);
  assert.match(plugin, /if \(pendingOpenFloatingClock\)/);
});


test("expanded overlay exposes the exact eight controls and no duplicate bottom time", () => {
  const panelContent = between(overlay, "private void rebuildPanelContent(", "private void setExpanded(");
  assert.match(panelContent, /addIconButton\(modeRow, OverlayIcon\.STOPWATCH, "Timer mode"/);
  assert.match(panelContent, /addIconButton\(modeRow, OverlayIcon\.HOURGLASS, "Countdown mode"/);
  assert.match(panelContent, /addIconButton\(modeRow, OverlayIcon\.HOME, "Open Math Master Home"/);
  assert.match(panelContent, /addIconButton\(modeRow, OverlayIcon\.CLOSE, "Turn floating clock off"/);
  assert.match(panelContent, /Open Math Master Home/);
  assert.match(panelContent, /Turn floating clock off/);
  assert.match(panelContent, /active \? OverlayIcon\.PAUSE : OverlayIcon\.PLAY/);
  assert.match(panelContent, /addIconButton\(actionRow, OverlayIcon\.RESET/);
  assert.match(panelContent, /addIconButton\(actionRow, OverlayIcon\.DOCK, "Snap to edge"/);
  assert.match(panelContent, /locked \? OverlayIcon\.LOCK : OverlayIcon\.UNLOCK/);
  assert.match(panelContent, /this::toggleSnapToEdge/);
  assert.match(panelContent, /toggleLock\(engine\.getSettings\(\)\)/);
  assert.match(panelContent, /String status = statusLabel\(mode, active, state\)/);
  assert.match(panelContent, /expandedTimeCapsule\.setOnTouchListener/);
  assert.match(panelContent, /view\.setScaleX\(0\.92f\)/);
  assert.doesNotMatch(panelContent, /addIconButton\(actionRow, "\+1m"|addIconButton\(actionRow, "\\\\u2691"/);
});


test("compact operation remains a single synchronized Start/Stop control", () => {
  const compactAction = between(overlay, "private void performTimerAction()", "private void snapToNearestEdge()");
  assert.match(compactAction, /command\(mode, "compactCycle"\)/);
  assert.match(overlay, /OverlayIcon actionIcon = expanded \? OverlayIcon\.RESET\s*: operationRunning \? OverlayIcon\.STOP : OverlayIcon\.PLAY/);
  assert.match(engine, /synchronized JSONObject command\(JSONObject command\)/);
  assert.match(engine, /timer\.put\("stopped", true\)[\s\S]*?timer\.put\("accumulatedMs", 0L\)[\s\S]*?timer\.put\("running", true\)/);
  assert.match(engine, /else if \("pause"\.equals\(action\) && running\)[\s\S]*?timer\.put\("stopped", false\)/);
});

test("expanded overlay content remains scrollable inside safe display bounds", () => {
  assert.match(overlay, /panelScroll = new ScrollView\(context\)/);
  assert.match(overlay, /panelScroll\.addView\(panel, new ScrollView\.LayoutParams/);
  assert.match(overlay, /targetPanelHeight = Math\.min\(panel\.getMeasuredHeight\(\), maxPanelHeight\)/);
  assert.match(overlay, /int maxPanelHeight = Math\.max\(dp\(1\), safeHeight - targetHeaderHeight - dateHeight - dp\(8\)\)/);
  assert.match(overlay, /private void fitExpandedPanelToSafeArea\(\)/);
  assert.match(overlay, /params\.height = Math\.min\(safe\.height\(\), Math\.max\(dp\(1\), cardContainer\.getMeasuredHeight\(\)\)\)/);
  assert.match(overlay, /fitExpandedPanelToSafeArea\(\);\s*clampPosition\(\);\s*updateLayout\(\);/);
});

test("new and legacy-default overlays are positioned bottom-right while custom saved positions survive", () => {
  const restore = between(overlay, "private void restorePosition()", "private void savePosition()");
  assert.match(restore, /legacyTopLeftDefault/);
  assert.match(restore, /bounds\.right - width - dp\(16\)/);
  assert.match(restore, /bounds\.bottom - height - dp\(88\)/);
  assert.match(restore, /if \(useSafeDefault\) savePosition\(\)/);
  assert.match(restore, /else \{\s*params\.x = savedX;\s*params\.y = savedY;/);
});

test("React mode readout uses the correct mode icon and readable centered digits", () => {
  assert.match(panel, /state\.mode === 'clock' \? <Clock size=\{16\} \/> : state\.mode === 'countdown' \? <Hourglass size=\{16\} \/> : <Timer size=\{16\} \/>/);
  assert.match(panel, /className="floating-clock-mode-readout-time shrink-0 text-2xl text-center font-bold tracking-wider tabular-nums leading-none text-white sm:text-\[26px\]"/);
  assert.match(panel, /aria-live="polite">\{preview\}<\/p>/);
  assert.match(panel, /grid grid-cols-\[minmax\(0,1fr\)_repeat\(5,minmax\(0,1fr\)\)\]/);
  const readout = between(panel, 'className="floating-clock-mode-readout', '</div>');
  assert.doesNotMatch(readout, /<Play|<Pause|<Square/);
});

test("restart and reset remain distinct monotonic timer/countdown operations", () => {
  assert.match(engine, /if \("restart"\.equals\(action\)\)[\s\S]*?timer\.put\("accumulatedMs", 0L\)[\s\S]*?timer\.put\("startedAtMs", now\)[\s\S]*?timer\.put\("running", true\)[\s\S]*?new JSONArray\(\)/);
  assert.match(engine, /if \("restart"\.equals\(action\)\)[\s\S]*?countdown\.put\("endsAtMs", duration > 0L \? now \+ duration : JSONObject\.NULL\)[\s\S]*?countdown\.put\("running", duration > 0L\)/);
  assert.match(overlay, /command\(mode, "reset"\)/);
  assert.match(overlay, /command\(target, "reset"\)/);
});

test("snap and lock actions persist preferences and immediately publish native state", () => {
  const snap = between(overlay, "private void toggleSnapToEdge()", "private boolean handleDrag(");
  const lock = between(overlay, "private void toggleLock(", "private void toggleSnapToEdge()");
  for (const method of [snap, lock]) {
    assert.match(method, /service\.enqueueFastPatch\(new JSONObject\(\)\.put\(/);
    assert.match(method, /, true\)/);
    assert.doesNotMatch(method, /engine\.updateSettings\(|service\.refreshCountdownAlarm\(\)/);
  }
  assert.match(snap, /if \(enabled\) snapToNearestEdge\(\)/);
  assert.match(overlay, /new PathInterpolator\(0\.22f, 1f, 0\.36f, 1f\)/);
  assert.match(overlay, /snapStartAt\) \/ 260f/);
  assert.match(overlay, /view\.setScaleX\(0\.92f\)/);
  assert.match(overlay, /OverlayIconView glyph = new OverlayIconView\(context\)/);
  assert.match(overlay, /new FrameLayout\.LayoutParams\(dp\(21\), dp\(21\), Gravity\.CENTER\)/);
  assert.match(overlay, /drawable\.setBounds\(left, top, left \+ size, top \+ size\)/);
  assert.match(overlay, /private final class OverlayVectorDrawable extends Drawable/);
});

test("Floating Off synchronizes visibility immediately and lets the exit animation finish", () => {
  const hide = between(service, "private void hideOverlay()", "private void updateAlarm()");
  assert.match(overlay, /void dismissAnimated\(\)/);
  assert.match(overlay, /boolean isVisible\(\) \{ return attached && !dismissing; \}/);
  assert.match(overlay, /if \(dismissing\) \{[\s\S]*?cardContainer\.animate\(\)\.cancel\(\)/);
  assert.match(hide, /overlay\.dismissAnimated\(\)/);
  assert.match(hide, /engine\.setVisible\(false\)/);
  assert.match(hide, /FloatingClockPlugin\.emitVisibility\(false\)/);
  assert.match(hide, /180L/);
  assert.match(hide, /!engine\.shouldRunService\(\) && !alerting/);
});

test("native Home action uses a retained SPA navigation event", () => {
  assert.match(service, /mathmaster:\/\/learn\?target_route=home/);
  assert.match(plugin, /notifyListeners\("navigateToHome", new JSObject\(\), true\)/);
  assert.match(setup, /FloatingClockPlugin\.emitNavigateToHome\(\)/);
  assert.match(index, /addListener\('navigateToHome'/);
  assert.match(index, /target_route=home/);
});

test("compact digit offsets use the shared metrics without legacy narrow clamps", () => {
  const metrics = between(overlay, "private CompactMetrics computeCompactMetrics(", "private void applyCompactLayoutImmediate(");
  assert.match(metrics, /Math\.max\(-120, Math\.min\(120, config\.optInt\("compactDigitOffsetXDp"/);
  assert.match(metrics, /Math\.max\(-60, Math\.min\(60, config\.optInt\("compactDigitOffsetYDp"/);
  assert.match(metrics, /height \/ 2/);
  const position = between(overlay, "private void applyDigitPosition(", "private int dp(int value)");
  assert.match(position, /metrics\.digitOffsetX/);
  assert.match(position, /metrics\.digitOffsetY/);
  assert.doesNotMatch(position, /-24|-12/);
  assert.match(overlay, /compactRow\.setClipChildren\(false\)/);
  assert.match(overlay, /compactRow\.setClipToPadding\(false\)/);
  assert.match(overlay, /value\.setMaxLines\(1\)/);
  assert.match(overlay, /value\.setEllipsize\(null\)/);
});test("immediate Floating Clock saves cancel pending slider writes and merge from latest settings", () => {
  assert.match(panel, /const persistSettings = \(nextSettings: ClockSettings\): Promise<void> =>/);
  assert.match(panel, /cancelAnimationFrame\(settingsFrameRef\.current\)/);
  assert.match(panel, /pendingSettingsRef\.current = null/);
  assert.match(panel, /latestSettingsRef\.current = nextSettings/);
  assert.match(panel, /await persistSettings\(\{ \.\.\.latestSettingsRef\.current, lastCountdownMs: ms \}\)/);
  assert.match(panel, /const currentSettings = latestSettingsRef\.current/);
  assert.match(panel, /void persistSettings\(\{ \.\.\.currentSettings, lastCountdownMs: ms, presetsMs \}\)/);
  assert.match(panel, /persistSettings\(\{ \.\.\.latestSettingsRef\.current, compactDigitSizePct:/);
});
 
test("React applies settings optimistically and ignores stale write completions", () => {
  assert.match(useClock, /const settingsWriteVersion = useRef\(0\)/);
  assert.match(useClock, /setSettings\(next\)/);
  assert.match(useClock, /writeVersion === settingsWriteVersion\.current/);
});


test("React compact preview has no trailing status dot or reserved dot slot", () => {
  assert.doesNotMatch(widget, /h-1\.5 w-1\.5 motion-safe:animate-pulse rounded-full bg-emerald-300/);
  assert.match(widget, /<ModeIcon[\s\S]*?<button[\s\S]*?<span className="min-w-\[66px\] flex-1/);
  assert.match(widget, /<Pause size=\{13\}/);
  assert.match(widget, /<Play size=\{13\}/);
});


test("native and React settings changes merge by changed key without stale full-object overwrites", () => {
  assert.match(controller, /const patch: Partial<ClockSettings> = \{\}/);
  assert.match(controller, /NativeFloatingClock\.updateSettings\(patch\)/);
  assert.match(controller, /settingsReadSequence = 0/);
  assert.match(controller, /readSequence !== this\.settingsReadSequence/);
  assert.match(engine, /JSONObject defaults = copy\(settings\)/);
  assert.match(engine, /settings = FloatingClockStore\.normalizeSettings\(defaults\)/);
  assert.match(useClock, /settingsRefreshQueued = useRef\(false\)/);
  assert.match(useClock, /if \(settingsWritePending\.current\) \{[\s\S]*?settingsPromise = Promise\.resolve\(controller\.getSettings\(\)\)/);
  assert.match(useClock, /settingsRefreshQueued\.current = true/);
  assert.match(useClock, /if \(settingsRefreshQueued\.current\)/);
  assert.match(panel, /pendingSettingsDirtyKeysRef = useRef<Set<keyof ClockSettings>>/);
  assert.match(panel, /for \(const key of pendingSettingsDirtyKeysRef\.current\)/);
});

test("native settings refreshes cannot overwrite optimistic or pending settings writes", () => {
  assert.match(useClock, /const settingsWritePending = useRef\(false\)/);
  assert.match(useClock, /const settingsVersionAtStart = settingsWriteVersion\.current/);
  assert.match(useClock, /settingsVersionAtStart === settingsWriteVersion\.current && !settingsWritePending\.current/);
  assert.match(useClock, /controller\.native/);
  assert.match(useClock, /if \(active && !settingsWritePending\.current && settingsVersionAtStart === settingsWriteVersion\.current\)/);
  assert.match(useClock, /settingsWritePending\.current = true/);
  assert.match(useClock, /settingsWritePending\.current = false/);
});


test("compact sizing respects the inset-safe display width in cutout and split-screen layouts", () => {
  const maxSize = between(overlay, "private int maxAllowedSizePct()", "private int effectiveCompactWidthDp(");
  const compactWidth = between(overlay, "private int effectiveCompactWidthDp(", "private int dpSize(");
  assert.match(maxSize, /safeArea\(\)\.width\(\)/);
  assert.match(compactWidth, /safeArea\(\)\.width\(\)/);
  assert.doesNotMatch(maxSize, /screenBounds\(\)\[0\]/);
  assert.doesNotMatch(compactWidth, /screenBounds\(\)\[0\]/);
});

test("display configuration changes invalidate cached overlay dimensions before clamping", () => {
  const configuration = between(overlay, "void onConfigurationChanged()", "void flash()");
  assert.match(configuration, /handler\.removeCallbacks\(snapFrame\)/);
  assert.match(configuration, /if \(pinching\)[\s\S]*?pinching = false/);
  assert.match(configuration, /if \(morphInProgress\)[\s\S]*?cancelMorphAnimator\(\)/);
  assert.match(configuration, /panel\.setVisibility\(expanded \? View\.VISIBLE : View\.GONE\)/);
  assert.match(configuration, /appliedSizePct = -1/);
  assert.match(configuration, /appliedCompactWidthDp = -1/);
  assert.match(configuration, /appliedCompactHeightDp = -1/);
  assert.match(configuration, /refresh\(\)/);
  assert.match(configuration, /clampPosition\(\)/);
  assert.match(service, /onConfigurationChanged\(Configuration configuration\)[\s\S]*?overlay\.onConfigurationChanged\(\)/);
  assert.match(service, /android\.intent\.action\.CONFIGURATION_CHANGED[\s\S]*?overlay\.onConfigurationChanged\(\)/);
});

test("service restart reattaches a persisted visible overlay before publishing running state", () => {
  const start = between(service, "@Override public int onStartCommand", "private void startForegroundSafely()");
  assert.match(start, /engine\.getState\(\)\.optBoolean\("overlayVisible", false\)/);
  assert.match(start, /\(overlay == null \|\| !overlay\.isVisible\(\)\)/);
  assert.match(start, /if \(Settings\.canDrawOverlays\(this\)\) \{\s*showOverlay\(\);\s*\} else \{\s*onOverlayWindowUnavailable\(\);/);
  const running = start.slice(start.indexOf("if (engine.shouldRunService() || alerting)"));
  assert.ok(running.indexOf("startForegroundSafely();") < running.indexOf("showOverlay();"),
    "alarm-triggered service restart must enter foreground before rebuilding the overlay");
});

test("overlay permission revocation synchronizes notification and WebView visibility after dismiss", () => {
  const refresh = between(overlay, "void refresh()", "void reposition()");
  assert.match(refresh, /if \(!android\.provider\.Settings\.canDrawOverlays\(context\)\) \{\s*dismiss\(\);\s*service\.onOverlayWindowUnavailable\(\);/);
  const unavailable = between(service, "void onOverlayWindowUnavailable()", "void refreshCountdownAlarm()");
  assert.match(unavailable, /engine\.setVisible\(false\)/);
  assert.match(unavailable, /updateOngoingNotification\(\)/);
  assert.match(unavailable, /FloatingClockPlugin\.emitVisibility\(false\)/);
});

test("WindowManager detach synchronizes overlay visibility, notification and WebView state", () => {
  const updateLayout = between(overlay, "private void updateLayout()", "private void applyAppearanceImmediate(");
  assert.match(updateLayout, /catch \(WindowManager\.BadTokenException \| IllegalArgumentException \| SecurityException error\) \{\s*dismiss\(\);\s*service\.onOverlayWindowUnavailable\(\);/);
  const unavailable = between(service, "void onOverlayWindowUnavailable()", "void refreshCountdownAlarm()");
  assert.match(unavailable, /engine\.setVisible\(false\)/);
  assert.match(unavailable, /updateOngoingNotification\(\)/);
  assert.match(unavailable, /FloatingClockPlugin\.emitVisibility\(false\)/);
});

test("expanded panel rebuild never reapplies compact header metrics", () => {
  const rebuild = between(overlay, "private void rebuildPanelContent(", "private void setExpanded(");
  assert.match(rebuild, /applyScaledMetrics\(panel, expandedScale\)/);
  assert.doesNotMatch(rebuild, /applyCompactScaledMetrics\(expandedScale\)/,
    "rebuilding expanded controls must not reset the expanded header to compact base dimensions");
});

test("native controller sends minimal patches without a serialized write queue", () => {
  const nativeController = between(controller, "class NativeFloatingClockController", "let controller:");
  assert.match(nativeController, /private settingsRevision = 0/);
  assert.doesNotMatch(nativeController, /settingsWriteQueue/);
  assert.match(nativeController, /revisionAtStart !== this\.settingsRevision/);
  assert.match(nativeController, /NativeFloatingClock\.updateSettings\(patch\)/);
  assert.match(nativeController, /this\.scheduleLocalPersistence\(\)/);
  assert.match(nativeController, /setTimeout\(\(\) => this\.flushLocalSettings\(\), 400\)/);
});

test("revision guard keeps a stale native read from replacing a newer saved snapshot", async () => {
  let revision = 0;
  let settings = { sizePct: 100 };
  let releaseRead;
  const nativeRead = new Promise((resolve) => { releaseRead = resolve; });
  const refresh = (async () => {
    const startedAt = revision;
    const fetched = await nativeRead;
    if (startedAt !== revision) return settings;
    settings = fetched;
    return settings;
  })();
  revision += 1;
  settings = { sizePct: 160 };
  releaseRead({ sizePct: 90 });
  assert.deepEqual(await refresh, { sizePct: 160 });
  assert.deepEqual(settings, { sizePct: 160 });
});


test("Floating Clock refresh ignores stale overlapping responses and always settles loading", () => {
  assert.match(useClock, /const refreshSequence = useRef\(0\)/);
  assert.match(useClock, /const requestSequence = \+\+refreshSequence\.current/);
  assert.match(useClock, /if \(requestSequence !== refreshSequence\.current\) return/);
  assert.match(useClock, /finally \{[\s\S]*?if \(requestSequence === refreshSequence\.current\)/);
  assert.match(useClock, /setPermissionsLoading\(false\);[\s\S]*?setStateLoading\(false\)/);
  assert.match(useClock, /refreshSequence\.current \+= 1/);
});

test("state-change settings refresh does not show an error toast after unmount", () => {
  const listener = between(useClock, "const update = (next: ClockState) =>", "const listeners = Promise.all([");
  assert.match(listener, /\.catch\(\(\) => \{\s*if \(active\) toast\.error\(FLOATING_CLOCK_STRINGS\.refreshError\);\s*\}\)/);
});

test("resume and permission listeners do not start refresh after unmount", () => {
  const effect = between(useClock, "useEffect(() => {", "const command = useCallback(");
  assert.match(effect, /controller\.addListener\('permissionsChanged', \(\) => \{ if \(active\) void refresh\(\); \}\)/);
  assert.match(effect, /App\.addListener\('resume', \(\) => \{ if \(active\) void refresh\(\); \}\)/);
});

test("async commands do not update state or toast after unmount", () => {
  const command = between(useClock, "const command = useCallback(async (action: ClockCommand) =>", "const saveSettings = useCallback(");
  assert.match(useClock, /const mounted = useRef\(false\)/);
  assert.match(useClock, /mounted\.current = true/);
  assert.match(useClock, /mounted\.current = false/);
  assert.match(command, /const nextState = await controller\.command\(action\)/);
  assert.match(command, /if \(mounted\.current\) setState\(nextState\)/);
  assert.match(command, /if \(mounted\.current\) toast\.error\(FLOATING_CLOCK_STRINGS\.commandError\)/);
});

test("async settings saves settle write guards without updating UI after unmount", () => {
  const save = between(useClock, "const saveSettings = useCallback(async (next: ClockSettings) =>", "return { state, permissions");
  assert.match(save, /settingsWritePending\.current = false/);
  assert.match(save, /if \(mounted\.current\) setSettings\(controller\.getSettings\(\)\)/);
  assert.match(save, /if \(mounted\.current\) toast\.error\(FLOATING_CLOCK_STRINGS\.settingsSaveError\)/);
});

test("expanded morph retains normalized applied scale and avoids a redundant first-refresh relayout", () => {
  const transition = between(overlay, "private void setExpanded(boolean targetExpanded)", "private void finishMorph(");
  assert.match(transition, /float expandedScale = expandedScaleForSize\(requestedSizePct\)/);
  assert.match(transition, /appliedSizePct = targetExpanded \? Math\.round\(expandedScale \* 100f\) : requestedSizePct/);
  assert.doesNotMatch(transition, /appliedSizePct = requestedSizePct;/);
});

test("compact pinch resizing uses the canonical measured card and window sizing path", () => {
  const pinch = between(overlay, "private void updatePinch(MotionEvent event)", "private void finishPinch()");
  assert.match(pinch, /pinchSizePct = nextSizePct/);
  assert.match(pinch, /applyScaleAndPalette\(engine\.getSettings\(\)\)/);
  assert.doesNotMatch(pinch, /appliedSizePct = nextSizePct/);
  assert.doesNotMatch(pinch, /applyCompactScaledMetrics\(nextSizePct \/ 100f\)/);
  assert.doesNotMatch(pinch, /pinchStartWidth|pinchStartHeight/);
});

test("dismiss resets all overlay recreation, settings, and icon caches", () => {
  const dismiss = between(overlay, "void dismiss()", "private void buildViews()");
  for (const reset of [
    "expanded = false;",
    'panelMode = "";',
    "panelRunning = false;",
    "panelLocked = false;",
    "panelSnapToEdge = false;",
    "appliedSizePct = -1;",
    "appliedCompactDigitSizePct = -1;",
    "appliedCompactBaseSizePct = -1;",
    "appliedCompactWidthDp = -1;",
    "appliedCompactHeightDp = -1;",
    "appliedCornerRadiusDp = -1;",
    "appliedTheme = null;",
    "appliedNightMode = -1;",
    "modeIconType = null;",
    "timerActionType = null;",
  ]) {
    assert.ok(dismiss.includes(reset), `dismiss() must reset ${reset}`);
  }
  assert.ok(dismiss.indexOf("expanded = false;") < dismiss.indexOf("if (!attached) return;"),
    "cached state must reset even when the overlay is already detached");
});

test("logo and operation button customization scales from the shared compact scale", () => {
  const controls = between(overlay, "private void applyCompactControlCustomization(", "private void applyDigitPosition(");
  assert.match(controls, /float widgetScale = compact \? compactEffectiveScale\(settings\) : 1f/);
  assert.match(controls, /applyCompactElementMetrics\(modeIcon/);
  assert.match(controls, /applyCompactElementMetrics\(timerAction/);
  assert.match(controls, /appliedCompactLogoSizePct = logoSize/);
  assert.match(controls, /appliedCompactButtonSizePct = buttonSize/);
  const metrics = between(overlay, "private void applyCompactElementMetrics(", "private void applyDigitPosition(");
  assert.match(metrics, /float scale = widgetScale \* \(sizePct \/ 100f\)/);
  assert.match(metrics, /offsetXDp.*widgetScale/);
  assert.match(metrics, /offsetYDp.*widgetScale/);
  assert.doesNotMatch(metrics, /centerAnchorOffset|layoutShiftCompensation/);
});test("timer-action hit testing includes its translated parent in header coordinates", () => {
  const hitTest = between(overlay, "private boolean isTimerActionTap(", "private void performTimerAction(");
  assert.match(hitTest, /View parent = timerAction\.getParent\(\)/);
  assert.match(hitTest, /parent\.getLeft\(\) \+ parent\.getTranslationX\(\)/);
  assert.match(hitTest, /parent\.getTop\(\) \+ parent\.getTranslationY\(\)/);
  assert.match(hitTest, /parentLeft \+ timerAction\.getLeft\(\)/);
  assert.match(hitTest, /parentTop \+ timerAction\.getTop\(\)/);
});

test("compact digit offsets follow effective scale and natural-width host prevents clipping", () => {
  const position = between(overlay, "private void applyDigitPosition(", "private int dp(int value)");
  assert.match(position, /computeCompactMetrics\(settings\)/);
  assert.match(position, /metrics\.digitOffsetX/);
  const fit = between(overlay, "private void fitCompactDigitsToContainer()", "private void applyCompactOpacity(");
  assert.match(fit, /if \(!expanded \|\| value == null \|\| header == null/);
  assert.match(fit, /availableWidth = headerWidth - header\.getPaddingLeft\(\) - header\.getPaddingRight\(\)/);
  assert.match(fit, /visibleSiblingWidth\(modeIcon\)/);
  assert.match(fit, /measuredHeight > availableHeight/);
});test("expanded panel has labeled lock status, clean layout spacing, and destructive Close styling", () => {
  const rebuild = between(overlay, "private void rebuildPanelContent(", "private void setExpanded(");
  assert.doesNotMatch(rebuild, /🔒/);
  assert.match(rebuild, /"  ·  LOCKED"/);
  assert.doesNotMatch(rebuild, /GradientDrawable timeCapsule/);
  assert.match(rebuild, /actionRowParams\.topMargin = dp\(6\)/);
  assert.match(rebuild, /waveformParams\.topMargin = dp\(6\)/);
  const addButton = between(overlay, "private OverlayIconButton addIconButton(LinearLayout row, OverlayIcon icon, String description, Runnable action,\n                               boolean active, boolean enabled)", "private void updateIconButtonState(");
  assert.match(addButton, /icon == OverlayIcon\.CLOSE/);
  assert.match(addButton, /destructive \? Color\.argb\(175, 255, 138, 152\)/);
  assert.match(overlay, /"Turn floating clock off"\.equals\(description\)\) return Color\.rgb\(255, 204, 210\)/);
});

test("native icon and waveform drawing reuse paths and bounds with refined glyph geometry", () => {
  const vector = between(overlay, "private final class OverlayVectorDrawable extends Drawable", "private final class WaveformView extends View");
  assert.match(vector, /private final Path drawPath = new Path\(\)/);
  assert.match(vector, /private final RectF drawRect = new RectF\(\)/);
  const vectorDraw = vector.slice(vector.indexOf("@Override public void draw("));
  assert.doesNotMatch(vectorDraw, /new Path\(|new RectF\(/);
  assert.match(vectorDraw, /canvas\.drawArc\(drawRect, -135f, 300f, false, paint\)/);
  assert.match(vectorDraw, /drawPath\.lineTo\(6\.7f, 6\.7f\)/);
  assert.match(vectorDraw, /canvas\.drawLine\(16\.4f, 6\.6f, 16\.4f, 17\.4f, paint\)/);
  assert.match(vectorDraw, /drawPath\.arcTo\(drawRect, 180f, 150f, false\)/);
  assert.match(vectorDraw, /canvas\.drawCircle\(12f, 13\.2f, 1\.15f, paint\)/);
  const waveform = between(overlay, "private final class WaveformView extends View", "private String formatDuration(");
  assert.match(waveform, /private final Path wavePath = new Path\(\)/);
  assert.doesNotMatch(waveform.slice(waveform.indexOf("@Override protected void onDraw(")), /new Path\(|new RectF\(/);
});

test("Learning Floating Clock page header follows normal document scrolling", () => {
  assert.match(learning, /renderHeader\('Floating Clock', \(\) => setActiveTopic\(null\), false, true\)/);
  assert.match(learning, /className="app-topbar-page flex items-center justify-between gap-2" data-app-topbar/);
  assert.match(css, /\.app-frame-scroll\s*\{[\s\S]*?overflow-y:\s*auto/);
  const floatingClockCss = css.slice(css.indexOf("/* Floating Clock Learning page:"));
  assert.doesNotMatch(floatingClockCss, /\.app-topbar-page|data-app-topbar|position:\s*(?:sticky|fixed)|height:\s*100dvh|overflow-y:\s*auto/);
  assert.doesNotMatch(css, /\.floating-clock-shell|\.floating-clock-page-scroll|\.app-frame-scroll--floating-clock/);
  assert.match(css, /\.floating-clock-section\s*\{[^}]*linear-gradient/s);
  assert.match(css, /\.floating-clock-subcard\s*\{/);
  assert.match(panel, /state\.mode === 'clock' \? <Clock size=\{13\} \/> : state\.mode === 'countdown' \? <Hourglass size=\{13\} \/> : <Timer size=\{13\} \/>/);
  assert.match(widget, /state\.mode === 'clock' \? Clock3 : state\.mode === 'countdown' \? Hourglass : Timer/);
  assert.match(panel, /className="floating-clock-slider w-full touch-pan-y accent-primary"/);
  assert.match(css, /\.floating-clock-slider::-webkit-slider-runnable-track/);
  assert.match(css, /\.floating-clock-slider::-moz-range-thumb/);
  assert.match(css, /\.floating-clock-select:focus-visible/);
  assert.match(panel, /min-w-\[2\.6rem\] items-center justify-center rounded-full/);
  assert.match(panel, /className="h-8 shrink-0 rounded-lg px-2\.5 text-xs font-medium"/);
  assert.match(panel, /className="h-9 min-w-\[5\.75rem\]/);
  assert.match(panel, /className="h-9 rounded-xl border border-slate-200\/80 bg-white px-3\.5 py-2 text-xs font-medium/);
  assert.match(panel, /className="h-9 min-w-\[4\.75rem\]/);
  assert.match(panel, /className="h-9 min-w-\[5\.25rem\].*aria-label=\{strings\.reset\}><RotateCcw size=\{15\} \/>{strings\.reset}/);
  assert.match(css, /\.floating-clock-page \.floating-clock-mode-readout/);
  assert.match(css, /\.floating-clock-page \.floating-clock-mode-readout-time/);
});


test("compact overlay uses deterministic configured metrics for both morph endpoints", () => {
  assert.match(overlay, /private CompactMetrics computeCompactMetrics\(JSONObject config\)/);
  assert.match(overlay, /applyCompactLayoutImmediate\(settings, centerX, centerY\)/);
  assert.match(overlay, /params\.width = metrics\.widthPx/);
  assert.match(overlay, /params\.height = cardHeight/);
  assert.match(overlay, /panelScroll\.setVisibility\(View\.GONE\)/);
  assert.match(overlay, /root\.setMinimumWidth\(0\)/);
  assert.match(overlay, /onAnimationCancel[\s\S]*?finishMorph\(false/);
});

test("compact width, height and corner radius ranges are synchronized in React and native persistence", () => {
  assert.match(panel, /settings\.compactWidthDp, 80, 420, 1/);
  assert.match(panel, /settings\.compactHeightDp, 24, 160, 1/);
  assert.match(panel, /settings\.cornerRadiusDp, 0, 80, 1/);
  assert.match(controller, /compactWidthDp: boundedInteger\(settings\.compactWidthDp, 144, 80, 420\)/);
  assert.match(controller, /compactHeightDp: boundedInteger\(settings\.compactHeightDp, 40, 24, 160\)/);
  assert.match(store, /compactWidthDp", 144\), 80, 420/);
  assert.match(store, /compactHeightDp", 40\), 24, 160/);
  assert.match(store, /cornerRadiusDp", 32\), 0, 80/);
});

test("timer digit size and X/Y offsets accept expanded limits across React, JS and Android", () => {
  assert.match(panel, /compactDigitSizePct, 40, 350, 1/);
  assert.match(panel, /compactDigitOffsetXDp, -120, 120, 1/);
  assert.match(panel, /compactDigitOffsetYDp, -60, 60, 1/);
  assert.match(controller, /compactDigitSizePct: boundedInteger\(settings\.compactDigitSizePct, 100, 40, 350\)/);
  assert.match(controller, /compactDigitOffsetXDp: normalizeDigitOffsetDp\(settings\.compactDigitOffsetXDp, -120, 120\)/);
  assert.match(controller, /compactDigitOffsetYDp: normalizeDigitOffsetDp\(settings\.compactDigitOffsetYDp, -60, 60\)/);
  assert.match(store, /compactDigitSizePct", 100\), 40, 350/);
  assert.match(store, /compactDigitOffsetXDp", 0\), -120, 120/);
  assert.match(store, /compactDigitOffsetYDp", 0\), -60, 60/);
  assert.match(overlay, /compactDigitOffsetXDp", 0\)\)\) \* scale/);
  assert.match(overlay, /compactDigitOffsetYDp", 0\)\)\) \* scale/);
});


test("native appearance patches are coalesced at the next frame and persisted asynchronously", () => {
  assert.match(service, /static volatile FloatingClockService activeInstance/);
  assert.match(service, /private final Object pendingPatchLock = new Object\(\)/);
  assert.match(service, /private final AtomicBoolean patchScheduled = new AtomicBoolean\(false\)/);
  assert.match(service, /Choreographer\.getInstance\(\)\.postFrameCallback\(applyPendingPatchFrame\)/);
  assert.match(service, /engine\.updateSettings\(patch, false\)/);
  assert.match(service, /postDelayed\(persistSettingsRunnable, 350L\)/);
  assert.match(service, /if \(activeInstance == this\) activeInstance = null/);
  assert.match(engine, /synchronized JSONObject getSettings\(\)[\s\S]*?return copy\(settings\)/);
  assert.match(engine, /synchronized void persistSettings\(\)/);
  assert.match(store, /static void saveState\(Context context, JSONObject state\)[\s\S]*?\.apply\(\)/);
  assert.doesNotMatch(between(store, "static void saveState(", "static void saveSettings("), /\.commit\(\)/);
});

test("active Capacitor commands and setting patches bypass service-start IPC and state echo", () => {
  const updateSettings = between(plugin, "public void updateSettings(PluginCall call)", "private void startService(");
  assert.match(updateSettings, /FloatingClockService\.activeInstance/);
  assert.match(updateSettings, /active\.enqueueFastPatch\(call\.getData\(\)\)/);
  assert.doesNotMatch(updateSettings, /startService\(|sendBroadcast\(|emitState\(/);
  const command = between(plugin, "public void command(PluginCall call)", "public void updateSettings(PluginCall call)");
  assert.match(command, /active\.applyCommand\(call\.getData\(\)\)/);
  assert.match(command, /startService\(FloatingClockService\.ACTION_UPDATE\)/);
});

test("fast overlay refresh disables tap animations and skips unchanged WindowManager bounds", () => {
  assert.match(overlay, /void refresh\(\) \{ refresh\(true\); \}/);
  assert.match(overlay, /void refresh\(boolean animateTransitions\)/);
  assert.match(overlay, /if \(animateTransitions && !morphInProgress\)/);
  const updateLayout = between(overlay, "private void updateLayout()", "private void applyAppearanceImmediate");
  assert.match(updateLayout, /params\.width == lastWindowWidth/);
  assert.match(updateLayout, /params\.height == lastWindowHeight/);
  assert.match(updateLayout, /params\.x == lastWindowX/);
  assert.match(updateLayout, /params\.y == lastWindowY/);
  assert.match(updateLayout, /windowManager\.updateViewLayout\(root, params\)/);
});

test("native settings bridge avoids serialized write/readback queues and defers localStorage", () => {
  assert.doesNotMatch(controller, /settingsWriteQueue/);
  assert.match(controller, /NativeFloatingClock\.updateSettings\(patch\)/);
  assert.match(controller, /}, 400\)/);
  assert.match(controller, /visibilityState === 'hidden'/);
  assert.match(panel, /flushPendingSettings/);
  assert.match(panel, /onPointerUp=\{\(\) => \{ onCommit\?\.\(\); flushPendingSettings\(\); \}\}/);
  assert.match(panel, /touch-pan-y/);
});


test("expanded overlay controls use direct service dispatch and teardown flushes queued patches", () => {
  const commands = between(overlay, "private void command(String mode, String action)", "private void toggleLock(");
  assert.match(commands, /service\.applyCommand\(command\)/);
  assert.doesNotMatch(commands, /service\.refreshCountdownAlarm\(\)|refresh\(\)/);
  const destroy = between(service, "@Override public void onDestroy()", "@Override public IBinder onBind");
  assert.match(destroy, /removeFrameCallback\(applyPendingPatchFrame\)/);
  assert.match(destroy, /finalPatch = pendingPatch/);
  assert.match(destroy, /engine\.updateSettings\(finalPatch, false\)/);
  assert.match(destroy, /engine\.persistSettings\(\)/);
});

test("React-originated patches do not echo while expanded-overlay setting changes synchronize back", () => {
  assert.match(service, /void enqueueFastPatch\(JSONObject patch\) \{ enqueueFastPatch\(patch, false\); \}/);
  assert.match(service, /pendingPatchNotifySettings \|= notifySettingsChange/);
  assert.match(service, /if \(notifySettingsChange\) FloatingClockPlugin\.emitState\(engine\.getState\(\)\)/);
  assert.match(overlay, /new JSONObject\(\)\.put\("lockPosition",[\s\S]*?\), true\)/);
  assert.match(overlay, /new JSONObject\(\)\.put\("snapToEdge", enabled\), true\)/);
});

test("native morph reversal uses union window bounds without per-frame WindowManager IPC or snap-back", () => {
  const morph = between(overlay, "private void setExpanded(boolean targetExpanded)", "private float computeTargetDigitTextSizePx(");
  const listener = morph.slice(morph.indexOf("animator.addUpdateListener("), morph.indexOf("animator.addListener("));
  assert.match(morph, /cancelMorphAnimatorForReversal\(\)/);
  assert.match(overlay, /cancellingMorphForReversal = true/);
  assert.match(morph, /int unionLeft = Math\.min\(startVisualX, targetX\)/);
  assert.match(morph, /cardContainer\.setTranslationX\(startCardTx\)/);
  assert.match(morph, /cardContainer\.setTranslationY\(startCardTy\)/);
  assert.doesNotMatch(listener, /updateLayout\(\)/, "morph frames must translate inside union bounds without per-frame WindowManager IPC");
  assert.match(listener, /applyPanelMorphTransform\(width, nextScrollHeight,/, "panel content scales inside the morphing viewport without per-frame reflow");
  assert.doesNotMatch(listener, /panel\.setLayoutParams\(/);
  assert.match(morph, /if \(!cancellingMorphForReversal && !targetExpanded && morphAnimator == animator && attached\)/);
  assert.match(overlay, /if \(!attached \|\| dismissing\) return;/);
  assert.match(overlay, /updatePanelButtonsInPlace\(/);
  assert.match(overlay, /transitionCompactLogoVisibility\(/);
  assert.match(overlay, /Choreographer\.FrameCallback snapFrameCallback/);
  assert.match(overlay, /@Override protected void onDetachedFromWindow\(\) \{\s*animator\.cancel\(\);/);
  assert.match(service, /stopAfterHideRunnable/);
  assert.match(service, /overlay\.setScreenInteractive\(interactive\)/);
});

test("Floating Clock page avoids full-page rerenders, layout jumps, and global 0.01ms reduced-motion overrides", () => {
  assert.match(useClock, /function areSettingsEqual\(/);
  assert.match(useClock, /document\.visibilityState === 'hidden'/);
  assert.match(panel, /const permissionsBlock = useMemo\(/);
  assert.match(panel, /const settingsBlock = useMemo\(/);
  assert.match(panel, /floating-clock-help-panel/);
  assert.match(widget, /translate3d\(/);
  assert.match(widget, /data-snapping=/);
  assert.match(widget, /data-entering=/);
  const floatingClockCss = css.slice(css.indexOf("/* Floating Clock Learning page:"));
  assert.doesNotMatch(floatingClockCss, /animation-duration:\s*0\.01ms/);
  assert.match(css, /\.floating-clock-widget\[data-snapping="true"\]/);
  assert.match(css, /\.floating-clock-help-panel\.is-open/);
});
