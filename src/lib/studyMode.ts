import { Capacitor, registerPlugin } from "@capacitor/core";
import { createAsyncCache } from "@/lib/studyModeAppCatalogCache";
import type { StudyModeDeepLinkAction } from "@/lib/studyModeDeepLink";
import { getTheme, getMode } from "@/lib/theme";
import {
  DEFAULT_STUDY_MODE_CONFIG,
  type StudyModeConfig,
} from "@/lib/studyModeSchedule";

export interface StudyModeApp {
  packageName: string;
  label: string;
  iconDataUrl: string;
  systemApp: boolean;
  selectable: boolean;
}

export interface StudyModeSession {
  id: string;
  sessionType: "study" | "practice" | "work" | "custom";
  startTimestamp: number;
  durationSeconds: number;
  elapsedSeconds: number;
  remainingSeconds: number;
  selectedPackageNames: string[];
  isEnforced: boolean;
  shouldEnableDnd: boolean;
  dndApplied: boolean;
  status: string;
  active: boolean;
  endTimestamp: number;
}

export interface StudyModeSessionOptions {
  sessionType: StudyModeSession["sessionType"];
  durationSeconds: number;
  enforced: boolean;
  shouldEnableDnd: boolean;
}

export type StudyModeNfcTagMode = "registered" | "any";

export const STUDY_MODE_DAILY_LIMIT_MIN = 15;
export const STUDY_MODE_DAILY_LIMIT_MAX = 720;
export const STUDY_MODE_DAILY_LIMIT_STEP = 5;
export const STUDY_MODE_UNLOCK_WINDOWS = [0, 5, 10, 15, 30] as const;

export const STUDY_MODE_REEL_LIMIT_MIN = 5;
export const STUDY_MODE_REEL_LIMIT_MAX = 500;
export const STUDY_MODE_REEL_LIMIT_STEP = 5;

export interface StudyModeUsageLimitStatus {
  enabled: boolean;
  dailyMinutes: number;
  todayUsageMs: number;
  limitMs: number;
  remainingMs: number;
  locked: boolean;
  lockUntilMs: number;
  unlockActive: boolean;
  unlockUntilMs: number;
  unlockWindowMinutes: number;
  pauseBeforeOpenEnabled: boolean;
  onboardingDone: boolean;
  baselineMinutes: number;
  snapshotAtMs: number;
  requiresUsageAccess: boolean;
}

export interface StudyModeReelLimitStatus {
  enabled: boolean;
  dailyCount: number;
  todayCount: number;
  remaining: number;
  locked: boolean;
  lockUntilMs: number;
  accessibilityAvailable: boolean;
  accessibilityEnabled: boolean;
  accessibilityConsent: boolean;
  requiresAccessibility: boolean;
  supportedPackages: string[];
  blockedPackages: string[];
}

export interface StudyModeNfcStatus {  hardwareAvailable: boolean;
  systemEnabled: boolean;
  enabled: boolean;
  tagMode: StudyModeNfcTagMode;
  hasRegisteredTag: boolean;
  maskedTagId: string;
  registeredAtMs: number;
}

export interface StudyModeUsageBaselineApp {
  packageName: string;
  label: string;
  usageMs: number;
}

export interface StudyModeUsageBaseline {
  todayTotalMs: number;
  requiresUsageAccess: boolean;
  apps: StudyModeUsageBaselineApp[];
}

export interface StudyModePermissionHealth {
  healthy: boolean;
  requiredIssues: string[];
  recommendedIssues: string[];
  allIssues: string[];
  checkedAtMs: number;
  activeMonitoring: boolean;
}

export interface StudyModeNfcUnlockResult {
  action: "unlocked" | "registered" | "cancelled" | "math_challenge";
  maskedTagId?: string;
  nfc: StudyModeNfcStatus;
  usageLimit: StudyModeUsageLimitStatus;
}

export interface StudyModeStatus {
  config: StudyModeConfig;
  permissions: {
    usageAccess: boolean;
    overlay: boolean;
    exactAlarm: boolean;
    deviceOwner: boolean;
    profileOwner: boolean;
    dndAccess: boolean;
    batteryOptimizationIgnored?: boolean;
    notificationsEnabled?: boolean;
    xiaomiDevice?: boolean;
    accessibilityAvailable?: boolean;
    accessibilityEnabled?: boolean;
    accessibilityConsent?: boolean;
    accessibilitySnapshotReady?: boolean;
  };
  scheduleActive: boolean;
  sessionActive: boolean;
  activeSession: StudyModeSession | null;
  enforcedPackages: string[];
  monitoringServiceRunning: boolean;
  enforcementMode: "device_owner" | "profile_owner" | "focus_shield" | "unavailable";
  enforcementState: string;
  appliedPackages: string[];
  suspendedPackages: string[];
  exactAlarmFallback: boolean;
  studyAppPackages?: string[];
  proEnabled?: boolean;
  reminderIntervalMinutes?: number;
  screenTimeIslandEnabled?: boolean;
  screenTimeIslandIntervalMinutes?: number;
  usageLimit?: StudyModeUsageLimitStatus;
  reelLimit?: StudyModeReelLimitStatus;
  nfc?: StudyModeNfcStatus;
  usageLimitActive?: boolean;
  reelLimitActive?: boolean;
}

export type StudyModePermissionSettingKey =
  | "usage"
  | "overlay"
  | "exactAlarm"
  | "dnd"
  | "battery"
  | "notifications"
  | "oemBackground"
  | "nfc"
  | "accessibility";

interface NativeStudyModePlugin {
  getStatus(): Promise<StudyModeStatus>;
  refresh(): Promise<StudyModeStatus>;
  listApps(): Promise<{ apps: StudyModeApp[]; catalogRevision?: number }>;
  getAppCatalogRevision(): Promise<{ revision: number }>;
  saveConfig(options: StudyModeConfig & { studyAppPackageNames: string[] }): Promise<StudyModeStatus>;
  setPopupAppearance(options: { theme: string; mode: "dark" | "light" }): Promise<void>;
  setReminderIntervalMinutes(options: { minutes: number }): Promise<StudyModeStatus>;
  setScreenTimeIsland(options: { enabled: boolean; minutes: number }): Promise<StudyModeStatus>;
  previewScreenTimeIsland(): Promise<void>;
  consumeOpenStudyAppsPickerRequest(): Promise<{ open: boolean }>;
  setEnabled(options: { enabled: boolean }): Promise<StudyModeStatus>;
  setProEnabled(options: { enabled: boolean }): Promise<StudyModeStatus>;
  startSession(options: StudyModeSessionOptions): Promise<StudyModeStatus>;
  endSession(options: { sessionId?: string }): Promise<StudyModeStatus>;
  getSessionHistory(): Promise<{ sessions: StudyModeSession[] }>;
  requestNotificationPermission(): Promise<{ enabled: boolean }>;
  openPermissionSettings(options: { permission: StudyModePermissionSettingKey }): Promise<void>;
  showTimePicker(options: {
    title: string;
    hour: number;
    minute: number;
  }): Promise<{ confirmed: boolean; hour?: number; minute?: number }>;
  setUsageLimit(options: {
    enabled: boolean;
    dailyMinutes: number;
    pauseBeforeOpenEnabled: boolean;
    unlockWindowMinutes: number;
  }): Promise<StudyModeStatus>;
  refreshUsageLimit(): Promise<StudyModeUsageLimitStatus>;
  getReelLimitStatus(): Promise<StudyModeReelLimitStatus>;
  setReelLimit(options: { enabled: boolean; dailyCount: number }): Promise<StudyModeStatus>;
  requestAccessibilityConsent(): Promise<{ consent: boolean; reelLimit: StudyModeReelLimitStatus }>;
  getUsageBaseline(): Promise<StudyModeUsageBaseline>;
  completeLimitOnboarding(options: {
    dailyMinutes: number;
    pauseBeforeOpenEnabled: boolean;
    baselineMinutes: number;
  }): Promise<StudyModeStatus>;
  grantLimitUnlock(options: { source: "challenge" }): Promise<StudyModeStatus>;
  getPermissionHealth(): Promise<StudyModePermissionHealth>;
  getNfcStatus(): Promise<StudyModeNfcStatus>;
  setNfcConfig(options: { enabled: boolean; tagMode: StudyModeNfcTagMode }): Promise<StudyModeNfcStatus>;
  startNfcUnlock(options: { mode: "unlock" | "register" }): Promise<StudyModeNfcUnlockResult>;
  clearNfcTag(): Promise<StudyModeNfcStatus>;
}

const NativeStudyMode = registerPlugin<NativeStudyModePlugin>("StudyMode");

// App discovery/icon decoding is expensive on Android. Keep the complete catalogue
// for five minutes across screen mounts and de-duplicate simultaneous refreshes.
let installedAppsCacheRevision: number | null = null;

const installedAppsCache = createAsyncCache<StudyModeApp[]>(async () => {
  const result = await NativeStudyMode.listApps();
  installedAppsCacheRevision = Number.isSafeInteger(result.catalogRevision)
    ? result.catalogRevision ?? null
    : null;
  return Array.isArray(result.apps) ? result.apps : [];
}, 5 * 60_000);

export interface CachedStudyModeSettings {
  config: StudyModeConfig;
  studyAppPackages: string[];
  screenTimeIslandEnabled: boolean;
  screenTimeIslandIntervalMinutes: number;
}

let cachedStudyModeSettings: CachedStudyModeSettings | null = null;

function rememberStudyModeSettings(status: StudyModeStatus): StudyModeStatus {
  cachedStudyModeSettings = {
    config: {
      ...status.config,
      selectedPackageNames: [...status.config.selectedPackageNames],
      selectedDays: [...status.config.selectedDays],
    },
    studyAppPackages: [...(status.studyAppPackages ?? [])],
    screenTimeIslandEnabled: status.screenTimeIslandEnabled !== false,
    screenTimeIslandIntervalMinutes: Number.isInteger(status.screenTimeIslandIntervalMinutes)
      && (status.screenTimeIslandIntervalMinutes ?? 0) >= 1
      && (status.screenTimeIslandIntervalMinutes ?? 0) <= 10
      ? status.screenTimeIslandIntervalMinutes ?? 5
      : 5,
  };
  return status;
}

/** Saved selections may seed the UI; permissions and enforcement always come from a live native read. */
export function getCachedStudyModeSettings(): CachedStudyModeSettings | null {
  if (!cachedStudyModeSettings) return null;
  return {
    config: {
      ...cachedStudyModeSettings.config,
      selectedPackageNames: [...cachedStudyModeSettings.config.selectedPackageNames],
      selectedDays: [...cachedStudyModeSettings.config.selectedDays],
    },
    studyAppPackages: [...cachedStudyModeSettings.studyAppPackages],
    screenTimeIslandEnabled: cachedStudyModeSettings.screenTimeIslandEnabled,
    screenTimeIslandIntervalMinutes: cachedStudyModeSettings.screenTimeIslandIntervalMinutes,
  };
}

/** Read a still-valid app catalogue without awaiting the native bridge. */
export function getCachedInstalledStudyModeApps(): StudyModeApp[] | null {
  return installedAppsCache.peek() ?? null;
}

export const isStudyModeNative = (): boolean => Capacitor.isNativePlatform();

export async function syncStudyModePopupAppearance(): Promise<void> {
  if (!isStudyModeNative()) return;
  try {
    await NativeStudyMode.setPopupAppearance({ theme: getTheme(), mode: getMode() });
  } catch {
    // Keep the native popup's last saved appearance when the bridge is unavailable.
  }
}

let popupAppearanceListenerInstalled = false;

/** Reconcile a saved schedule and mirror appearance preferences to the native overlay. */
export function initializeStudyMode(): void {
  if (!isStudyModeNative()) return;
  void syncStudyModePopupAppearance();
  if (typeof window !== "undefined" && !popupAppearanceListenerInstalled) {
    popupAppearanceListenerInstalled = true;
    window.addEventListener("theme-updated", () => { void syncStudyModePopupAppearance(); });
  }
  void NativeStudyMode.refresh().then(rememberStudyModeSettings).catch(() => {
    // The feature remains opt-in; permission or service failures are surfaced
    // on the Study Mode page from the next native status read.
  });
}

export const DEFAULT_STUDY_MODE_USAGE_LIMIT: StudyModeUsageLimitStatus = {
  enabled: false,
  dailyMinutes: 60,
  todayUsageMs: 0,
  limitMs: 60 * 60_000,
  remainingMs: 60 * 60_000,
  locked: false,
  lockUntilMs: 0,
  unlockActive: false,
  unlockUntilMs: 0,
  unlockWindowMinutes: 10,
  pauseBeforeOpenEnabled: true,
  onboardingDone: false,
  baselineMinutes: 0,
  snapshotAtMs: 0,
  requiresUsageAccess: true,
};

export const DEFAULT_STUDY_MODE_REEL_LIMIT: StudyModeReelLimitStatus = {
  enabled: false,
  dailyCount: 30,
  todayCount: 0,
  remaining: 30,
  locked: false,
  lockUntilMs: 0,
  accessibilityAvailable: false,
  accessibilityEnabled: false,
  accessibilityConsent: false,
  requiresAccessibility: false,
  supportedPackages: [],
  blockedPackages: [],
};

export const DEFAULT_STUDY_MODE_NFC_STATUS: StudyModeNfcStatus = {  hardwareAvailable: false,
  systemEnabled: false,
  enabled: false,
  tagMode: "registered",
  hasRegisteredTag: false,
  maskedTagId: "",
  registeredAtMs: 0,
};

export async function getStudyModeStatus(): Promise<StudyModeStatus> {
  if (!isStudyModeNative()) {
    return {
      config: DEFAULT_STUDY_MODE_CONFIG,
      permissions: {
        usageAccess: false, overlay: false,
        exactAlarm: false, deviceOwner: false, profileOwner: false, dndAccess: false,
      },
      scheduleActive: false,
      sessionActive: false,
      activeSession: null,
      enforcedPackages: [],
      monitoringServiceRunning: false,
      enforcementMode: "unavailable",
      enforcementState: "native_only",
      appliedPackages: [],
      suspendedPackages: [],
      exactAlarmFallback: false,
      studyAppPackages: [],
      proEnabled: false,
      reminderIntervalMinutes: 2,
      screenTimeIslandEnabled: true,
      screenTimeIslandIntervalMinutes: 5,
      usageLimit: { ...DEFAULT_STUDY_MODE_USAGE_LIMIT },
      reelLimit: { ...DEFAULT_STUDY_MODE_REEL_LIMIT },
      nfc: { ...DEFAULT_STUDY_MODE_NFC_STATUS },
      usageLimitActive: false,
      reelLimitActive: false,
    };
  }
  return rememberStudyModeSettings(await NativeStudyMode.getStatus());
}

export async function consumeStudyAppsPickerRequest(): Promise<boolean> {
  if (!isStudyModeNative()) return false;
  try {
    const result = await NativeStudyMode.consumeOpenStudyAppsPickerRequest();
    return result.open === true;
  } catch {
    return false;
  }
}

export async function refreshStudyMode(): Promise<StudyModeStatus> {
  if (!isStudyModeNative()) return getStudyModeStatus();
  return rememberStudyModeSettings(await NativeStudyMode.refresh());
}

export async function getInstalledStudyModeApps(forceRefresh = false): Promise<StudyModeApp[]> {
  if (!isStudyModeNative()) return [];
  if (forceRefresh) {
    const cached = installedAppsCache.peek();
    try {
      const { revision } = await NativeStudyMode.getAppCatalogRevision();
      if (cached && Number.isSafeInteger(revision) && revision === installedAppsCacheRevision) {
        return cached;
      }
      if (revision !== installedAppsCacheRevision) installedAppsCache.clear();
    } catch {
      // Older native builds may not expose revisions; fall back to a real refresh.
      return installedAppsCache.get(true);
    }
  }
  return installedAppsCache.get();
}

/** Explicit invalidation hook for package-catalogue lifecycle changes. */
export function invalidateStudyModeAppCatalogCache(): void {
  installedAppsCacheRevision = null;
  installedAppsCache.clear();
}

export async function saveStudyModeConfig(config: StudyModeConfig, studyAppPackageNames: string[] = []): Promise<StudyModeStatus> {
  if (!isStudyModeNative()) throw new Error("Study Mode requires the Android app.");
  return rememberStudyModeSettings(await NativeStudyMode.saveConfig({
    ...config,
    studyAppPackageNames: [...new Set(studyAppPackageNames)],
    selectedPackageNames: [...new Set(config.selectedPackageNames)],
    selectedDays: [...new Set(config.selectedDays)],
  }));
}

export async function setStudyModeReminderInterval(minutes: number): Promise<StudyModeStatus> {
  if (!isStudyModeNative()) throw new Error("Reminder intervals require the Android app.");
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10) {
    throw new Error("Reminder interval must be an integer from 1 to 10 minutes.");
  }
  return rememberStudyModeSettings(await NativeStudyMode.setReminderIntervalMinutes({ minutes }));
}

export async function setStudyModeScreenTimeIsland(enabled: boolean, minutes: number): Promise<StudyModeStatus> {
  if (typeof enabled !== "boolean") throw new Error("Screen Time Island enabled state must be a boolean.");
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10) {
    throw new Error("Screen Time Island interval must be an integer from 1 to 10 minutes.");
  }
  if (!isStudyModeNative()) throw new Error("Screen Time Island requires the Android app.");
  return rememberStudyModeSettings(await NativeStudyMode.setScreenTimeIsland({ enabled, minutes }));
}

export async function previewStudyModeScreenTimeIsland(): Promise<void> {
  if (!isStudyModeNative()) throw new Error("Screen Time Island preview requires the Android app.");
  await NativeStudyMode.previewScreenTimeIsland();
}
export async function setStudyModeEnabled(enabled: boolean): Promise<StudyModeStatus> {
  if (!isStudyModeNative()) throw new Error("Study Mode requires the Android app.");
  return rememberStudyModeSettings(await NativeStudyMode.setEnabled({ enabled }));
}

export async function setStudyModeProEnabled(enabled: boolean): Promise<StudyModeStatus> {
  if (!isStudyModeNative()) throw new Error("PRO strict Study Mode requires the Android app.");
  return rememberStudyModeSettings(await NativeStudyMode.setProEnabled({ enabled }));
}

export async function startStudyModeSession(options: StudyModeSessionOptions): Promise<StudyModeStatus> {
  if (!isStudyModeNative()) throw new Error("Focus sessions require the Android app.");
  return rememberStudyModeSettings(await NativeStudyMode.startSession(options));
}

export async function endStudyModeSession(sessionId?: string): Promise<StudyModeStatus> {
  if (!isStudyModeNative()) throw new Error("Focus sessions require the Android app.");
  return rememberStudyModeSettings(await NativeStudyMode.endSession({ sessionId }));
}

export async function getStudyModeSessionHistory(): Promise<StudyModeSession[]> {
  if (!isStudyModeNative()) return [];
  const result = await NativeStudyMode.getSessionHistory();
  return Array.isArray(result.sessions) ? result.sessions : [];
}

export async function requestStudyModeNotificationPermission(): Promise<boolean> {
  if (!isStudyModeNative()) return false;
  const result = await NativeStudyMode.requestNotificationPermission();
  return result.enabled === true;
}

export async function openStudyModePermission(
  permission: StudyModePermissionSettingKey,
): Promise<void> {
  if (!isStudyModeNative()) return;
  await NativeStudyMode.openPermissionSettings({ permission });
}

export async function setStudyModeUsageLimit(options: {
  enabled: boolean;
  dailyMinutes: number;
  pauseBeforeOpenEnabled: boolean;
  unlockWindowMinutes: number;
}): Promise<StudyModeStatus> {
  if (typeof options.enabled !== "boolean" || typeof options.pauseBeforeOpenEnabled !== "boolean") {
    throw new Error("Daily Limit toggles must be booleans.");
  }
  if (
    !Number.isInteger(options.dailyMinutes)
    || options.dailyMinutes < STUDY_MODE_DAILY_LIMIT_MIN
    || options.dailyMinutes > STUDY_MODE_DAILY_LIMIT_MAX
    || options.dailyMinutes % STUDY_MODE_DAILY_LIMIT_STEP !== 0
  ) {
    throw new Error("Daily limit must be between 15 and 720 minutes in 5-minute steps.");
  }
  if (!(STUDY_MODE_UNLOCK_WINDOWS as readonly number[]).includes(options.unlockWindowMinutes)) {
    throw new Error("Choose a valid unlock window.");
  }
  if (!isStudyModeNative()) throw new Error("Daily Limit requires the Android app.");
  return rememberStudyModeSettings(await NativeStudyMode.setUsageLimit(options));
}

export async function refreshStudyModeUsageLimit(): Promise<StudyModeUsageLimitStatus> {
  if (!isStudyModeNative()) return { ...DEFAULT_STUDY_MODE_USAGE_LIMIT };
  return NativeStudyMode.refreshUsageLimit();
}

export async function getStudyModeReelLimitStatus(): Promise<StudyModeReelLimitStatus> {
  if (!isStudyModeNative()) return { ...DEFAULT_STUDY_MODE_REEL_LIMIT };
  return NativeStudyMode.getReelLimitStatus();
}

export async function setStudyModeReelLimit(options: {
  enabled: boolean;
  dailyCount: number;
}): Promise<StudyModeStatus> {
  if (typeof options.enabled !== "boolean") {
    throw new Error("Reel Limit enabled state must be a boolean.");
  }
  if (
    !Number.isInteger(options.dailyCount)
    || options.dailyCount < STUDY_MODE_REEL_LIMIT_MIN
    || options.dailyCount > STUDY_MODE_REEL_LIMIT_MAX
    || options.dailyCount % STUDY_MODE_REEL_LIMIT_STEP !== 0
  ) {
    throw new Error("Reel limit must be between 5 and 500 reels in 5-reel steps.");
  }
  if (!isStudyModeNative()) throw new Error("Reel Limit requires the Android app.");
  return rememberStudyModeSettings(await NativeStudyMode.setReelLimit(options));
}

export async function requestStudyModeAccessibilityConsent(): Promise<{
  consent: boolean;
  reelLimit: StudyModeReelLimitStatus;
}> {
  if (!isStudyModeNative()) throw new Error("Accessibility requires the Android app.");
  return NativeStudyMode.requestAccessibilityConsent();
}

export async function getStudyModeUsageBaseline(): Promise<StudyModeUsageBaseline> {
  if (!isStudyModeNative()) {
    return { todayTotalMs: 0, requiresUsageAccess: true, apps: [] };
  }
  return NativeStudyMode.getUsageBaseline();
}

export async function completeStudyModeLimitOnboarding(options: {
  dailyMinutes: number;
  pauseBeforeOpenEnabled: boolean;
  baselineMinutes: number;
}): Promise<StudyModeStatus> {
  if (
    !Number.isInteger(options.dailyMinutes)
    || options.dailyMinutes < STUDY_MODE_DAILY_LIMIT_MIN
    || options.dailyMinutes > STUDY_MODE_DAILY_LIMIT_MAX
    || options.dailyMinutes % STUDY_MODE_DAILY_LIMIT_STEP !== 0
  ) {
    throw new Error("Daily limit must be between 15 and 720 minutes in 5-minute steps.");
  }
  if (!isStudyModeNative()) throw new Error("Daily Limit onboarding requires the Android app.");
  return rememberStudyModeSettings(await NativeStudyMode.completeLimitOnboarding(options));
}

export async function grantStudyModeLimitUnlock(): Promise<StudyModeStatus> {
  if (!isStudyModeNative()) throw new Error("Daily Limit unlock requires the Android app.");
  return rememberStudyModeSettings(await NativeStudyMode.grantLimitUnlock({ source: "challenge" }));
}

export async function getStudyModePermissionHealth(): Promise<StudyModePermissionHealth> {
  if (!isStudyModeNative()) {
    return {
      healthy: false,
      requiredIssues: ["usage", "overlay"],
      recommendedIssues: [],
      allIssues: ["usage", "overlay"],
      checkedAtMs: 0,
      activeMonitoring: false,
    };
  }
  return NativeStudyMode.getPermissionHealth();
}

export async function getStudyModeNfcStatus(): Promise<StudyModeNfcStatus> {
  if (!isStudyModeNative()) return { ...DEFAULT_STUDY_MODE_NFC_STATUS };
  return NativeStudyMode.getNfcStatus();
}

export async function setStudyModeNfcConfig(options: {
  enabled: boolean;
  tagMode: StudyModeNfcTagMode;
}): Promise<StudyModeNfcStatus> {
  if (typeof options.enabled !== "boolean") {
    throw new Error("NFC enabled state must be a boolean.");
  }
  if (options.tagMode !== "registered" && options.tagMode !== "any") {
    throw new Error("NFC tag mode must be 'registered' or 'any'.");
  }
  if (!isStudyModeNative()) throw new Error("NFC unlock requires the Android app.");
  return NativeStudyMode.setNfcConfig(options);
}

export async function startStudyModeNfcUnlock(
  mode: "unlock" | "register" = "unlock",
): Promise<StudyModeNfcUnlockResult> {
  if (!isStudyModeNative()) throw new Error("NFC unlock requires the Android app.");
  return NativeStudyMode.startNfcUnlock({ mode });
}

export async function clearStudyModeNfcTag(): Promise<StudyModeNfcStatus> {
  if (!isStudyModeNative()) return { ...DEFAULT_STUDY_MODE_NFC_STATUS };
  return NativeStudyMode.clearNfcTag();
}

export const STUDY_MODE_ACTION_EVENT = "mathmaster-study-mode-action";
let pendingStudyModeAction: StudyModeDeepLinkAction | null = null;

export function dispatchStudyModeDeepLinkAction(action: StudyModeDeepLinkAction): void {
  pendingStudyModeAction = action;
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(STUDY_MODE_ACTION_EVENT, { detail: action }));
  }
}

export function peekPendingStudyModeAction(): StudyModeDeepLinkAction | null {
  return pendingStudyModeAction;
}

export function consumePendingStudyModeAction(): StudyModeDeepLinkAction | null {
  const current = pendingStudyModeAction;
  pendingStudyModeAction = null;
  return current;
}

export async function chooseStudyModeTime(
  title: string,
  hour: number,
  minute: number,
): Promise<{ confirmed: boolean; hour?: number; minute?: number }> {
  if (!isStudyModeNative()) return { confirmed: false };
  return NativeStudyMode.showTimePicker({ title, hour, minute });
}
