import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const overlay = readFileSync(new URL("../android-native/com/sudhanshu/mathsbj/FloatingClockOverlay.java", import.meta.url), "utf8");
const engine = readFileSync(new URL("../android-native/com/sudhanshu/mathsbj/FloatingClockEngine.java", import.meta.url), "utf8");
const store = readFileSync(new URL("../android-native/com/sudhanshu/mathsbj/FloatingClockStore.java", import.meta.url), "utf8");

function between(source, start, end) {
  const from = source.indexOf(start);
  const to = source.indexOf(end, from + start.length);
  assert.notEqual(from, -1, `Missing start marker: ${start}`);
  assert.notEqual(to, -1, `Missing end marker: ${end}`);
  return source.slice(from, to);
}

test("floating overlay routes completed header taps through actual clickable controls", () => {
  const drag = between(overlay, "private boolean handleDrag(", "private void beginPinch(");
  assert.ok(drag.includes("case MotionEvent.ACTION_DOWN:"));
  assert.ok(drag.includes("case MotionEvent.ACTION_UP:"));
  assert.match(drag, /else header\.performClick\(\)/);
  assert.match(drag, /event\.getActionMasked\(\) == MotionEvent\.ACTION_UP/);
  assert.match(drag, /if \(!dragging && event\.getActionMasked\(\) == MotionEvent\.ACTION_UP\)/, "ACTION_CANCEL must never dispatch a click");
  assert.ok(drag.indexOf("if (suppressTapAfterPinch)") < drag.indexOf("timerAction.performClick()"), "A completed pinch must suppress the trailing tap");
  assert.ok(drag.indexOf("event.getActionMasked() == MotionEvent.ACTION_UP") < drag.indexOf("timerAction.performClick()"), "Only ACTION_UP may dispatch a tap");
  assert.match(drag, /if \(!dragging && Math\.hypot\(dx, dy\) > dp\(5\)\) dragging = true;/, "Movement must suppress taps even when position locking disables dragging");
  assert.match(overlay, /timerAction\.setClickable\(true\)/);
  assert.match(overlay, /timerAction\.setOnClickListener\(view -> performTimerAction\(\)\)/);
  assert.match(overlay, /header\.setOnClickListener\(view -> setExpanded\(!expanded\)\)/);
});

test("timer-action hit testing checks both axes and excludes hidden controls", () => {
  const hitTest = between(overlay, "private boolean isTimerActionTap(", "private void performTimerAction(");
  assert.match(hitTest, /timerAction\.getVisibility\(\) == View\.VISIBLE/);
  assert.match(hitTest, /event\.getX\(\) >= timerAction\.getLeft\(\)/);
  assert.match(hitTest, /event\.getX\(\) <= timerAction\.getRight\(\)/);
  assert.match(hitTest, /event\.getY\(\) >= timerAction\.getTop\(\)/);
  assert.match(hitTest, /event\.getY\(\) <= timerAction\.getBottom\(\)/);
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

test("floating timer enlarges only compact digits and preserves the original compact dimensions and controls", () => {
  assert.match(overlay, /value\.setTextSize\(23f\)/);
  assert.match(overlay, /expandedTime\.setTextSize\(21f\)/);
  assert.match(overlay, /value\.setFontFeatureSettings\("tnum"\)/);
  assert.match(overlay, /button\\.setMinHeight\\(scaledDimension\\(dp\\(42\\), scale\\)\\)/);
  assert.match(overlay, /header\.addView\(timerAction, new LinearLayout\.LayoutParams\(dp\(28\), dp\(30\)\)\)/);
  assert.match(overlay, /new LinearLayout\.LayoutParams\(0, dp\(46\), 1f\)/);
  assert.match(overlay, /timerAction\.setContentDescription/);
});

test("compact timer changes only digit typography while keeping original window and control geometry", () => {
  assert.match(overlay, /value\.setTextSize\(23f\)/);
  assert.match(overlay, /value\.setSingleLine\(true\)/);
  assert.match(overlay, /value\.setIncludeFontPadding\(false\)/);
  assert.match(overlay, /value\.setFontFeatureSettings\("tnum"\)/);
  assert.match(overlay, /root\.addView\(header, new LinearLayout\.LayoutParams\(dp\(184\), dp\(38\)\)\)/);
  assert.match(overlay, /root\.addView\(date, new LinearLayout\.LayoutParams\(dp\(184\), dp\(16\)\)\)/);
  assert.match(overlay, /header\.addView\(timerAction, new LinearLayout\.LayoutParams\(dp\(28\), dp\(30\)\)\)/);
  assert.match(overlay, /headerLayout\.width = dp\(value \? 264 : 184\)/);
  assert.match(overlay, /dateLayout\.width = dp\(value \? 264 : 184\)/);
  assert.match(overlay, /panel\.setMinimumWidth\(dp\(248\)\)/);
  assert.match(overlay, /root\.addView\(panel, new LinearLayout\.LayoutParams\(dp\(264\), -2\)\)/);
  assert.match(overlay, /waveformParams = new LinearLayout\.LayoutParams\(ViewGroup\.LayoutParams\.MATCH_PARENT, dp\(42\)\)/);
  const compactAction = between(overlay, "private void performTimerAction()", "private void snapToNearestEdge()");
  assert.match(compactAction, /command\(mode, expanded \? "reset" : "stopOrReset"\)/);
});

test("countdown formatter retains fixed-width minute and hour layouts", () => {
  const formatter = between(overlay, "private String formatDuration(", "private String timePattern(");
  assert.match(formatter, /String\.format\(Locale\.ROOT, "%02d:%02d:%02d"/);
  assert.match(formatter, /String\.format\(Locale\.ROOT, "%02d:%02d"/);
  assert.match(formatter, /Math\.max\(0L, durationMs\)/);
});

test("compact stop action atomically stops first and resets on the next stop", () => {
  const timer = between(engine, "private void timerCommand(", "private void countdownCommand(");
  const countdown = between(engine, "private void countdownCommand(", "private void tick(");
  assert.match(timer, /"stopOrReset"\.equals\(action\)/);
  assert.match(timer, /timer\.optBoolean\("stopped", false\)/);
  assert.match(timer, /timer\.put\("accumulatedMs", 0L\)/);
  assert.match(timer, /timer\.put\("laps", new JSONArray\(\)\)/);
  assert.match(timer, /timer\.optBoolean\("resetReady", false\)/);
  assert.match(timer, /timer\.put\("resetReady", true\)/);
  assert.match(countdown, /"stopOrReset"\.equals\(action\)/);
  assert.match(countdown, /countdownRemaining\(countdown, now\)/);
  assert.match(countdown, /settings\.optLong\("lastCountdownMs", 0L\)/);
  assert.match(countdown, /countdown\.put\("running", false\)/);
  assert.match(countdown, /countdown\.put\("endsAtMs", JSONObject\.NULL\)/);
  assert.match(countdown, /countdown\.put\("finished", false\)/);
  assert.match(countdown, /countdown\.optString\("stopResetStage", "idle"\)/);
  assert.match(countdown, /remaining <= 0L/);
  assert.match(countdown, /settings\.optLong\("lastCountdownMs", 0L\)/);
  assert.match(countdown, /countdown\.put\("stopResetStage", "stopped"\)/);
  assert.match(countdown, /countdown\.put\("stopResetStage", "reset"\)/);
  assert.match(countdown, /if \(!"reset"\.equals\(stage\)\)/);
  assert.match(countdown, /!"stopOrReset"\.equals\(action\)/);
});

test("new and migrated timer state safely defaults to the idle stop-reset stage", () => {
  const defaults = between(store, "static JSONObject defaultState()", "static JSONObject defaultSettings()");
  assert.match(defaults, /timer\.put\("resetReady", false\)/);
  assert.match(defaults, /countdown\.put\("stopResetStage", "idle"\)/);
  assert.match(engine, /timer\.optBoolean\("resetReady", false\)/);
  assert.match(engine, /countdown\.optString\("stopResetStage", "idle"\)/);
});

test("resize and timer engine invariants remain elapsed-time based and persistent", () => {
  assert.match(overlay, /applyScaledMetrics\(root, nextSizePct \/ 100f\)/);
  assert.match(overlay, /settings\.put\("sizePct", pinchSizePct\)/);
  assert.match(overlay, /headerBase\.width = dp\(value \? 264 : 184\)/);
  assert.match(overlay, /dateBase\.width = dp\(value \? 264 : 184\)/);
  assert.doesNotMatch(overlay, /baseMetrics\.put\(header, new ViewMetrics\(header\)\)/);
  assert.doesNotMatch(overlay, /baseMetrics\.put\(date, new ViewMetrics\(date\)\)/);
  assert.match(overlay, /engine\.updateSettings\(settings\)/);
  assert.match(overlay, /Math\.max\(80, Math\.min\(maxAllowedSizePct\(\)/);
  assert.match(engine, /SystemClock\.elapsedRealtime\(\)/);
  assert.match(engine, /countdown\.put\("endsAtMs", now \+ remaining\)/);
  assert.match(engine, /countdown\.optLong\("endsAtMs", now\) - now/);
  assert.match(engine, /timerElapsed\(timer, now\)/);
});


test("Learning Mode opens Floating Clock through its full-page topic route", () => {
  const learning = readFileSync(new URL("../src/pages/LearningPage.tsx", import.meta.url), "utf8");
  const panel = readFileSync(new URL("../src/features/floating-clock/FloatingClockPanel.tsx", import.meta.url), "utf8");
  assert.match(learning, /if \(activeTopic === 'floating-clock'\)/);
  assert.match(learning, /<FloatingClockPanel open onOpenChange=\{\(\) => undefined\} presentation="page" \/>/);
  assert.match(learning, /if \(topicId === 'study-mode'\)/);
  assert.doesNotMatch(learning, /topicId === 'floating-clock'[\s\S]{0,120}floating-clock-open/);
  assert.match(panel, /presentation\?: 'overlay' \| 'page'/);
  assert.match(panel, /presentation === 'page'[\s\S]{0,100}<div className="space-y-4">\{content\}<\/div>/);
});

test("overlay resize always derives dimensions from stable base metrics", () => {
  assert.match(overlay, /int width;\s+int height;/);
  assert.match(overlay, /headerBase\.width = dp\(value \? 264 : 184\)/);
  assert.match(overlay, /dateBase\.width = dp\(value \? 264 : 184\)/);
  assert.doesNotMatch(overlay, /baseMetrics\.put\(header, new ViewMetrics\(header\)\)/);
  assert.doesNotMatch(overlay, /hasButtonChildren\(view\)/);
  assert.match(overlay, /button\.setMinHeight\(scaledDimension\(dp\(42\), scale\)\)/);
  assert.match(overlay, /setCornerRadius\(dp\(12\) \* scale\)/);
  assert.match(overlay, /panel\.setBackground\(panelBackground\(\)\)/);
});
