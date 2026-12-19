import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { configureAndroidStudyMode } from './configure-android-study-mode.mjs';

async function createAndroidFixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'mathmaster-study-mode-'));
  const packageDir = path.join(root, 'app/src/main/java/com/sudhanshu/mathsbj');
  await mkdir(packageDir, { recursive: true });
  await writeFile(path.join(root, 'app/src/main/AndroidManifest.xml'), `<manifest xmlns:android="http://schemas.android.com/apk/res/android" package="com.sudhanshu.mathsbj">
    <uses-permission android:name="android.permission.INTERNET" />
    <application android:label="Math Master">
      <activity android:name=".MainActivity">
      </activity>
      <service android:name=".StudyModeNotificationListenerService"
          android:permission="android.permission.BIND_NOTIFICATION_LISTENER_SERVICE">
        <intent-filter>
          <action android:name="android.service.notification.NotificationListenerService" />
        </intent-filter>
      </service>
    </application>
  </manifest>`);
  await writeFile(path.join(root, 'app/build.gradle'), `plugins { id 'com.android.application' }

android {
    namespace "com.sudhanshu.mathsbj"
    defaultConfig { applicationId "com.sudhanshu.mathsbj" versionCode 1 }
    /* MATHMASTER_STUDY_MODE_FLAVORS */
    flavorDimensions "studyMode"
    productFlavors {
        standard { dimension "studyMode" }
        advanced {
            dimension "studyMode"
            versionCode defaultConfig.versionCode + 100000
        }
    }
}
`);
  await writeFile(path.join(packageDir, 'MainActivity.java'), `package com.sudhanshu.mathsbj;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        super.onCreate(savedInstanceState);
    }
}
`);
  return root;
}

test('configures complete installed-app visibility, native services and Capacitor bridge idempotently', async (t) => {
  const root = await createAndroidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));

  const result = await configureAndroidStudyMode(root);
  assert.equal(result.javaFiles, 32);
  assert.equal(result.foregroundMonitoring, 'usage-access-and-accessibility');
  assert.equal(result.accessibility, 'enabled');
  assert.deepEqual(result.variants, ['universal']);
  assert.equal(result.packageVisibility, 'all-installed-packages');
  assert.equal(result.localUsageAnalytics, true);
  assert.equal(result.floatingClock, true);

  const manifestPath = path.join(root, 'app/src/main/AndroidManifest.xml');
  const activityPath = path.join(root, 'app/src/main/java/com/sudhanshu/mathsbj/MainActivity.java');
  const manifest = await readFile(manifestPath, 'utf8');
  const activity = await readFile(activityPath, 'utf8');

  assert.match(manifest, /android:launchMode="singleTask"/);
  assert.match(activity, /onNewIntent\(android\.content\.Intent intent\)/);
  assert.match(activity, /FloatingClockPlugin\.emitOpenFloatingClock\(\)/);
  assert.match(activity, /FloatingClockPlugin\.emitNavigateToHome\(\)/);
  assert.match(activity, /setIntent\(intent\)/);

  for (const permission of [
    'QUERY_ALL_PACKAGES', 'PACKAGE_USAGE_STATS', 'SYSTEM_ALERT_WINDOW', 'SCHEDULE_EXACT_ALARM',
    'FOREGROUND_SERVICE', 'FOREGROUND_SERVICE_SPECIAL_USE', 'RECEIVE_BOOT_COMPLETED',
    'ACCESS_NOTIFICATION_POLICY', 'POST_NOTIFICATIONS', 'VIBRATE', 'WAKE_LOCK', 'NFC',
  ]) assert.match(manifest, new RegExp(`android.permission.${permission}`));
  assert.match(manifest, /<uses-feature android:name="android\.hardware\.nfc" android:required="false" \/>/);
  assert.match(manifest, /android:name="\.StudyModeNfcUnlockActivity"[\s\S]*android:exported="false"[\s\S]*android:excludeFromRecents="true"/);

  assert.match(manifest, /<queries>[\s\S]*android.intent.action.MAIN[\s\S]*android.intent.category.LAUNCHER[\s\S]*<\/queries>/);
  assert.ok(manifest.includes('android.intent.action.DIAL'));
  assert.ok(manifest.includes('android.intent.category.HOME'));
  assert.doesNotMatch(manifest, /android.provider.Telephony.SMS_DELIVER/);
  assert.match(manifest, /StudyModeFocusService[\s\S]*foregroundServiceType="specialUse"/);
  assert.match(manifest, /StudyModeFocusService[\s\S]*android:stopWithTask="false"/);
  assert.match(manifest, /FloatingClockService[\s\S]*android:exported="false"[\s\S]*foregroundServiceType="specialUse"[\s\S]*PROPERTY_SPECIAL_USE_FGS_SUBTYPE[\s\S]*floating clock overlay with timer and countdown/);
  assert.match(manifest, /android:name=".FloatingClockAlarmReceiver"[\s\S]*android:exported="false"/);
  assert.match(manifest, /android:name="android.intent.action.VIEW"[\s\S]*android:scheme="mathmaster" android:host="learn"/);
  assert.match(manifest, /android:scheme="mathmaster" android:host="study-mode"/);
  assert.equal((manifest.match(/<uses-permission\b/g) || []).length, 13, 'Floating Clock adds VIBRATE/WAKE_LOCK and Study Mode NFC adds NFC.');
  assert.match(manifest, /StudyModeAccessibilityService[\s\S]*BIND_ACCESSIBILITY_SERVICE[\s\S]*android.accessibilityservice/);
  const accessibilityService = await readFile(path.join(root, 'app/src/main/java/com/sudhanshu/mathsbj/StudyModeAccessibilityService.java'), 'utf8');
  assert.match(accessibilityService, /getRootInActiveWindow\(\)/);
  assert.match(accessibilityService, /StudyModeReelCounter/);
  const accessibilityXml = await readFile(path.join(root, 'app/src/main/res/xml/study_mode_accessibility.xml'), 'utf8');
  assert.match(accessibilityXml, /canRetrieveWindowContent="true"/);
  assert.match(accessibilityXml, /flagRetrieveInteractiveWindows\|flagIncludeNotImportantViews\|flagReportViewIds/);
  assert.match(await readFile(path.join(root, 'app/src/main/res/values/study_mode_accessibility_strings.xml'), 'utf8'), /never text, messages, passwords, or screen content/);
  const buildGradle = await readFile(path.join(root, 'app/build.gradle'), 'utf8');
  assert.doesNotMatch(buildGradle, /flavorDimensions|productFlavors|MATHMASTER_STUDY_MODE_FLAVORS/);
  assert.match(buildGradle, /MATHMASTER_UNIVERSAL_STUDY_MODE/);
  assert.match(buildGradle, /versionCode 1/);
  assert.doesNotMatch(buildGradle, /applicationIdSuffix/);
  const universalAccumulator = await readFile(path.join(root, 'app/src/main/java/com/sudhanshu/mathsbj/StudyModeUsageAccumulator.java'), 'utf8');
  assert.ok(universalAccumulator.includes('MAX_SAMPLE_GAP_MS = 4_000L'));
  assert.ok(universalAccumulator.includes('void resetInterval()'));
  const islandPainter = await readFile(path.join(root, 'app/src/main/java/com/sudhanshu/mathsbj/ScreenTimeIslandPainter.java'), 'utf8');
  const islandOverlay = await readFile(path.join(root, 'app/src/main/java/com/sudhanshu/mathsbj/ScreenTimeIslandOverlay.java'), 'utf8');
  const dayUsage = await readFile(path.join(root, 'app/src/main/java/com/sudhanshu/mathsbj/StudyModeDayUsage.java'), 'utf8');
  const spring = await readFile(path.join(root, 'app/src/main/java/com/sudhanshu/mathsbj/ScreenTimeIslandSpring.java'), 'utf8');
  assert.match(dayUsage, /Calendar\.getInstance\(zone\)/);
  assert.match(spring, /valueAt\(/);
  assert.match(islandPainter, /MathMaster-Medium\.otf/);
  assert.match(islandPainter, /accentForTheme/);
  assert.match(islandOverlay, /Math Master Screen Time Island/);
  for (const font of ['MathMaster-Regular.otf', 'MathMaster-Medium.otf', 'MathMaster-Bold.otf']) {
    const copied = await readFile(path.join(root, 'app/src/main/assets/fonts', font));
    const source = await readFile(new URL('../android-native/assets/fonts/' + font, import.meta.url));
    assert.deepEqual(copied, source, font + ' must be copied unchanged');
  }
  await assert.rejects(readFile(path.join(root, 'app/src/advanced/AndroidManifest.xml'), 'utf8'), { code: 'ENOENT' });
  assert.match(manifest, /StudyModeDeviceAdminReceiver[\s\S]*BIND_DEVICE_ADMIN[\s\S]*device_admin/);
  assert.doesNotMatch(manifest, /StudyModeNotificationListenerService|BIND_NOTIFICATION_LISTENER_SERVICE|READ_SMS|RECEIVE_SMS/);
  await assert.rejects(
    readFile(path.join(root, 'app/src/main/java/com/sudhanshu/mathsbj/StudyModeNotificationListenerService.java'), 'utf8'),
    { code: 'ENOENT' },
  );
  assert.match(manifest, /DailyTargetReminderBootReceiver[\s\S]*BOOT_COMPLETED[\s\S]*TIMEZONE_CHANGED/);
  assert.match(manifest, /StudyModeAlarmReceiver/);
  const packageReceiverStart = manifest.indexOf('android:name=".StudyModePackageChangeReceiver"');
  const packageReceiverEnd = manifest.indexOf('</receiver>', packageReceiverStart);
  assert.ok(packageReceiverStart >= 0 && packageReceiverEnd > packageReceiverStart);
  const packageReceiver = manifest.slice(packageReceiverStart, packageReceiverEnd);
  for (const action of ['PACKAGE_ADDED', 'PACKAGE_CHANGED', 'PACKAGE_REMOVED', 'PACKAGE_REPLACED']) {
    assert.ok(packageReceiver.includes('android.intent.action.' + action));
  }
  assert.match(manifest, /android.permission.QUERY_ALL_PACKAGES/);
  assert.equal((activity.match(/registerPlugin\(StudyModePlugin\.class\)/g) || []).length, 1);
  assert.equal((activity.match(/registerPlugin\(AppUsageAnalyticsPlugin\.class\)/g) || []).length, 1);
  assert.equal((activity.match(/registerPlugin\(FloatingClockPlugin\.class\)/g) || []).length, 1);
  assert.match(await readFile(path.join(root, 'app/src/main/res/values/floating_clock_strings.xml'), 'utf8'), /Floating Clock alerts/);
  assert.match(manifest, /android:fullBackupContent="@xml\/app_usage_backup_rules"/);
  assert.match(manifest, /android:dataExtractionRules="@xml\/app_usage_data_extraction_rules"/);
  const legacyBackup = await readFile(path.join(root, 'app/src/main/res/xml/app_usage_backup_rules.xml'), 'utf8');
  const modernBackup = await readFile(path.join(root, 'app/src/main/res/xml/app_usage_data_extraction_rules.xml'), 'utf8');
  assert.match(legacyBackup, /exclude domain="sharedpref" path="app_usage_analytics_local.xml"/);
  assert.match(legacyBackup, /exclude domain="database" path="math_master_study_sessions.db"/);
  assert.match(modernBackup, /cloud-backup[\s\S]*exclude domain="sharedpref" path="app_usage_analytics_local.xml"/);
  assert.match(modernBackup, /device-transfer[\s\S]*exclude domain="sharedpref" path="app_usage_analytics_local.xml"/);
  assert.match(modernBackup, /cloud-backup[\s\S]*exclude domain="database" path="math_master_study_sessions.db"/);
  assert.match(modernBackup, /device-transfer[\s\S]*exclude domain="database" path="math_master_study_sessions.db"/);

  await configureAndroidStudyMode(root);
  const secondManifest = await readFile(manifestPath, 'utf8');
  const secondActivity = await readFile(activityPath, 'utf8');
  assert.equal((secondManifest.match(/android:name="\.StudyModeFocusService"/g) || []).length, 1);
  assert.match(secondManifest, /StudyModeFocusService[\s\S]*android:stopWithTask="false"/);
  assert.doesNotMatch(secondManifest, /StudyModeNotificationListenerService|BIND_NOTIFICATION_LISTENER_SERVICE/);
  assert.equal((secondManifest.match(/android:name=".StudyModeAccessibilityService"/g) || []).length, 1);
  assert.match(secondManifest, /BIND_ACCESSIBILITY_SERVICE[\s\S]*android.accessibilityservice/);
  assert.doesNotMatch(await readFile(path.join(root, 'app/build.gradle'), 'utf8'), /productFlavors|flavorDimensions/);
  assert.equal((secondManifest.match(/android.intent.category.LAUNCHER/g) || []).length, 1);
  assert.equal((secondActivity.match(/registerPlugin\(StudyModePlugin\.class\)/g) || []).length, 1);
  assert.equal((secondActivity.match(/registerPlugin\(AppUsageAnalyticsPlugin\.class\)/g) || []).length, 1);
  assert.equal((secondActivity.match(/registerPlugin\(FloatingClockPlugin\.class\)/g) || []).length, 1);
  assert.equal((secondManifest.match(/android:name=".FloatingClockService"/g) || []).length, 1);
  assert.equal((secondManifest.match(/android:name=".FloatingClockAlarmReceiver"/g) || []).length, 1);
  for (const action of ['PACKAGE_ADDED', 'PACKAGE_CHANGED', 'PACKAGE_REMOVED', 'PACKAGE_REPLACED']) {
    const marker = 'android:name="android.intent.action.' + action + '"';
    assert.equal(secondManifest.split(marker).length - 1, 1);
  }
  for (const action of ['PACKAGE_ADDED', 'PACKAGE_CHANGED', 'PACKAGE_REMOVED', 'PACKAGE_REPLACED']) {
    assert.equal((secondManifest.match(new RegExp('android.intent.action.' + action, 'g')) || []).length, 1);
  }
});

test('production signed APK workflow generates native Study Mode sources before compilation', async () => {
  const workflow = await readFile(new URL('../.github/workflows/android-apk.yml', import.meta.url), 'utf8');
  assert.match(
    workflow,
    /- name: Configure native Study Mode services\s+run: node scripts\/configure-android-study-mode\.mjs/,
  );
  assert.ok(
    workflow.indexOf('run: node scripts/configure-android-study-mode.mjs')
      < workflow.indexOf('run: ./gradlew --no-daemon --stacktrace :app:assembleRelease'),
    'Study Mode native sources must be generated before the release APK compilation step',
  );
});


test('extends an existing MainActivity onNewIntent handler without dropping its lifecycle callback', async (t) => {
  const root = await createAndroidFixture();
  t.after(() => rm(root, { recursive: true, force: true }));
  const activityPath = path.join(root, 'app/src/main/java/com/sudhanshu/mathsbj/MainActivity.java');
  let activity = await readFile(activityPath, 'utf8');
  activity = activity.replace(
    /\n}\s*$/,
    `\n    @Override
    public void onNewIntent(android.content.Intent intent) {
        super.onNewIntent(intent);
        if (intent == null) return;
    }
}`,
  );
  await writeFile(activityPath, activity);

  await configureAndroidStudyMode(root);
  const configured = await readFile(activityPath, 'utf8');
  assert.equal((configured.match(/public void onNewIntent/g) || []).length, 1);
  assert.equal((configured.match(/super\.onNewIntent\(intent\);/g) || []).length, 1);
  assert.equal((configured.match(/setIntent\(intent\);/g) || []).length, 1);
  assert.equal((configured.match(/FloatingClockPlugin\.emitOpenFloatingClock\(\)/g) || []).length, 1);
  assert.match(configured, /mathmaster[\s\S]*floatingClock/);

  await configureAndroidStudyMode(root);
  const repeated = await readFile(activityPath, 'utf8');
  assert.equal((repeated.match(/FloatingClockPlugin\.emitOpenFloatingClock\(\)/g) || []).length, 1);
});
