import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (rel) => readFileSync(new URL("../" + rel, import.meta.url), "utf8");

const manager = read("android-native/com/sudhanshu/mathsbj/StudyModeManager.java");
const focus = read("android-native/com/sudhanshu/mathsbj/StudyModeFocusService.java");
const plugin = read("android-native/com/sudhanshu/mathsbj/StudyModePlugin.java");
const alarm = read("android-native/com/sudhanshu/mathsbj/StudyModeAlarmReceiver.java");
const boot = read("android-native/com/sudhanshu/mathsbj/DailyTargetReminderBootReceiver.java");
const notifCenter = read("android-native/com/sudhanshu/mathsbj/StudyModeNotificationCenter.java");
const health = read("android-native/com/sudhanshu/mathsbj/StudyModePermissionHealth.java");
const nfcActivity = read("android-native/com/sudhanshu/mathsbj/StudyModeNfcUnlockActivity.java");
const configure = read("scripts/configure-android-study-mode.mjs");
const studyModePage = read("src/components/StudyModePage.tsx");
const dailyLimitCard = read("src/components/StudyModeDailyLimitCard.tsx");
const reelLimitCard = read("src/components/StudyModeReelLimitCard.tsx");
const studyModeBridge = read("src/lib/studyMode.ts");
const onboarding = read("src/components/StudyModeLimitOnboarding.tsx");
const mathModal = read("src/components/StudyModeMathChallengeModal.tsx");

test("Manager isolates PRO strict mode from Daily Limit and wires limit boundary alarm", () => {
  assert.ok(manager.includes('ACTION_LIMIT_BOUNDARY = "com.sudhanshu.mathsbj.STUDY_MODE_LIMIT_BOUNDARY"'));
  assert.ok(manager.includes("LIMIT_BOUNDARY_ALARM_REQUEST_CODE = 9531"));
  assert.ok(manager.includes("return isScheduleActive(context) || isSessionActive(context)"));
  assert.ok(manager.includes("|| isUsageLimitEnforced(context) || isReelBlockingNow(context);"));
  assert.ok(manager.includes("&& (isScheduleActive(context) || isSessionActive(context));"));
  assert.ok(manager.includes("isScheduleActive(context) || isUsageLimitBlockingNow(context)"));
  assert.ok(manager.includes("buildPermissionSettingsIntent(Context context, String permission)"));
  assert.ok(manager.includes('result.put("usageLimit", getUsageLimitStatusJson(context));'));
  assert.ok(manager.includes('result.put("nfc", getNfcStatus(context));'));
  assert.ok(alarm.includes("STUDY_MODE_LIMIT_BOUNDARY"));
  assert.ok(alarm.includes("StudyModeManager.onLimitBoundaryAlarm(context);"));
  assert.ok(boot.includes("StudyModePermissionHealth.checkAndNotifyIfNeeded(context, true);"));
});

test("NotificationCenter centralizes Focus, Limit Alerts, and Permission Health channels", () => {
  for (const token of [
    'CHANNEL_FOCUS = "study_mode_focus"',
    'CHANNEL_LIMIT_ALERTS = "study_mode_limit_alerts"',
    'CHANNEL_PERMISSION_HEALTH = "study_mode_permission_health"',
    "ID_PERMISSION_HEALTH = 9531",
    "ID_LIMIT_LOCK = 9532",
    "ID_LIMIT_HEADS_UP = 9533",
    "ID_BOOT_REMINDER = 9534",
    "showNfcUnlockFallbackNotification",
  ]) assert.ok(notifCenter.includes(token), `Missing notification token: ${token}`);
  assert.ok(focus.includes("StudyModeNotificationCenter.ensureChannels(this);"));
  assert.ok(health.includes("StudyModeNotificationCenter.showPermissionHealthAlert("));
});

test("FocusService enforces 5s pause-before-open, quota executor, and Daily Limit shield copy", () => {
  for (const token of [
    "quotaExecutor = Executors.newSingleThreadExecutor()",
    "PAUSE_BEFORE_OPEN_SHOWN",
    "PAUSE_BEFORE_OPEN_SKIPPED",
    "showPause(",
    "cancelPause(",
    '"Daily Limit Reached"',
    '"◷  RESETS IN"',
    '"Unlock with NFC"',
    '"Solve Math Challenge"',
    "mathmaster://study-mode?unlock=1",
    "StudyModeNotificationCenter.showNfcUnlockFallbackNotification",
  ]) assert.ok(focus.includes(token), `Missing FocusService token: ${token}`);
  assert.ok(focus.includes("quotaExecutor.shutdownNow();"));
});

test("NFC unlock activity strictly reads only tag.getId() and never reads NDEF or tech list", () => {
  assert.ok(nfcActivity.includes("tag.getId()"));
  assert.ok(nfcActivity.includes("enableReaderMode("));
  assert.ok(nfcActivity.includes("disableReaderMode("));
  assert.ok(nfcActivity.includes("FLAG_READER_NO_PLATFORM_SOUNDS"));
  assert.doesNotMatch(nfcActivity, /Ndef\.get|getTechList|IsoDep|NfcV\.get|Mifare/);
  assert.ok(plugin.includes("@ActivityCallback"));
  assert.ok(plugin.includes("startNfcUnlock("));
  assert.ok(plugin.includes("grantLimitUnlock("));
  assert.ok(plugin.includes('if (!"challenge".equals(source))'));
});

test("configure script declares optional NFC hardware, permission, translucent activity, and deep link", () => {
  assert.ok(configure.includes("'android.permission.NFC'"));
  assert.ok(configure.includes('android:name="android.hardware.nfc" android:required="false"'));
  assert.ok(configure.includes('android:name=".StudyModeNfcUnlockActivity"'));
  assert.ok(configure.includes('android:exported="false"'));
  assert.ok(configure.includes('android:excludeFromRecents="true"'));
  assert.ok(configure.includes('android:host="study-mode"'));
});

test("Study Mode UI mounts Daily Limit card, 3-step onboarding, and Math Challenge modal", () => {
  assert.ok(studyModePage.includes('"dailyLimit"'));
  assert.ok(studyModePage.includes("<StudyModeDailyLimitCard"));
  assert.ok(studyModePage.includes("<StudyModeLimitOnboarding"));
  assert.ok(studyModePage.includes("<StudyModeMathChallengeModal"));
  assert.ok(dailyLimitCard.includes("Pause before open (5s)"));
  assert.ok(dailyLimitCard.includes("Unlock window"));
  assert.ok(dailyLimitCard.includes("Registered tag"));
  assert.ok(dailyLimitCard.includes("Any NFC tag"));
  assert.ok(dailyLimitCard.includes("salted SHA-256 hash locally"));
  assert.ok(onboarding.includes("getStudyModeUsageBaseline"));
  assert.ok(mathModal.includes("checkMathChallengeAnswers"));
  assert.ok(studyModePage.includes("<StudyModeReelLimitCard"));
  assert.ok(studyModePage.includes("requestStudyModeAccessibilityConsent"));
});

test("Reel Limit counts only blocked reel apps and locks strictly until local midnight", () => {
  const reelPolicy = read("android-native/com/sudhanshu/mathsbj/StudyModeReelPolicy.java");
  const reelCounter = read("android-native/com/sudhanshu/mathsbj/StudyModeReelCounter.java");
  assert.ok(reelPolicy.includes("MIN_DAILY_REEL_LIMIT = 5"));
  assert.ok(reelPolicy.includes("MAX_DAILY_REEL_LIMIT = 500"));
  assert.ok(reelPolicy.includes("DAILY_REEL_STEP = 5"));
  for (const pkg of [
    "com.zhiliaoapp.musically", "com.ss.android.ugc.trill", "com.google.android.youtube",
    "com.instagram.android", "com.snapchat.android", "com.facebook.katana",
  ]) assert.ok(reelPolicy.includes(pkg), `Missing reel-capable package: ${pkg}`);
  assert.ok(reelCounter.includes("DWELL_THRESHOLD_MS = 750L"));
  assert.ok(manager.includes('REASON_REEL_LIMIT = "reel_limit"'));
  assert.ok(manager.includes("isReelBlockingNow"));
  assert.ok(manager.includes("isReelCountingRequired"));
  assert.ok(manager.includes("StudyModeReelPolicy.evaluate("));
  assert.ok(manager.includes('result.put("reelLimit", getReelLimitStatusJson(context));'));
  assert.ok(!manager.includes("REEL_UNLOCK"), "Reel lock must not expose an unlock override");
  assert.ok(focus.includes("Reels are locked"));
  assert.ok(focus.includes("REASON_REEL_LIMIT"));
  assert.ok(plugin.includes("public void setReelLimit(PluginCall call)"));
  assert.ok(plugin.includes("public void requestAccessibilityConsent(PluginCall call)"));
  assert.ok(studyModeBridge.includes("setReelLimit(options: { enabled: boolean; dailyCount: number })"));
  assert.ok(reelLimitCard.includes("no early unlock"));
  assert.ok(reelLimitCard.includes("Text, messages, passwords, and screen content are never collected or stored"));
});
