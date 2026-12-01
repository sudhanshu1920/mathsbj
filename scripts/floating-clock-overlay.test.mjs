import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const overlay = readFileSync(new URL("../android-native/com/sudhanshu/mathsbj/FloatingClockOverlay.java", import.meta.url), "utf8");
const engine = readFileSync(new URL("../android-native/com/sudhanshu/mathsbj/FloatingClockEngine.java", import.meta.url), "utf8");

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

test("floating timer uses substantially larger digits and accessible minimum button targets", () => {
  assert.match(overlay, /value\.setTextSize\(23f\)/);
  assert.match(overlay, /expandedTime\.setTextSize\(29f\)/);
  assert.match(overlay, /value\.setFontFeatureSettings\("tnum"\)/);
  assert.match(overlay, /button\.setMinHeight\(dp\(48\)\)/);
  assert.match(overlay, /header\.addView\(timerAction, new LinearLayout\.LayoutParams\(dp\(48\), dp\(48\)\)\)/);
  assert.match(overlay, /new LinearLayout\.LayoutParams\(0, dp\(50\), 1f\)/);
  assert.match(overlay, /timerAction\.setContentDescription/);
});

test("resize and timer engine invariants remain elapsed-time based and persistent", () => {
  assert.match(overlay, /applyScaledMetrics\(root, nextSizePct \/ 100f\)/);
  assert.match(overlay, /settings\.put\("sizePct", pinchSizePct\)/);
  assert.match(overlay, /baseMetrics\.put\(header, new ViewMetrics\(header\)\)/);
  assert.match(overlay, /baseMetrics\.put\(date, new ViewMetrics\(date\)\)/);
  assert.match(overlay, /engine\.updateSettings\(settings\)/);
  assert.match(overlay, /Math\.max\(80, Math\.min\(maxAllowedSizePct\(\)/);
  assert.match(engine, /SystemClock\.elapsedRealtime\(\)/);
  assert.match(engine, /countdown\.put\("endsAtMs", now \+ remaining\)/);
  assert.match(engine, /countdown\.optLong\("endsAtMs", now\) - now/);
  assert.match(engine, /timerElapsed\(timer, now\)/);
});
