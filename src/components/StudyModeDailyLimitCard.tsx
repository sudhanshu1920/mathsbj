import { useEffect } from "react";
import { ChevronDown, KeyRound, LockKeyhole, Minus, Plus, ShieldAlert, Timer, Trash2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_STUDY_MODE_NFC_STATUS,
  DEFAULT_STUDY_MODE_USAGE_LIMIT,
  STUDY_MODE_DAILY_LIMIT_MAX,
  STUDY_MODE_DAILY_LIMIT_MIN,
  STUDY_MODE_DAILY_LIMIT_STEP,
  STUDY_MODE_UNLOCK_WINDOWS,
  isStudyModeNative,
  type StudyModeNfcStatus,
  type StudyModeNfcTagMode,
  type StudyModePermissionSettingKey,
  type StudyModeStatus,
  type StudyModeUsageLimitStatus,
} from "@/lib/studyMode";

const QUICK_CHIPS = [30, 45, 60, 90, 120] as const;

interface StudyModeDailyLimitCardProps {
  status: StudyModeStatus | null;
  expanded: boolean;
  saving: boolean;
  onToggleExpand: () => void;
  onSaveLimit: (next: {
    enabled: boolean;
    dailyMinutes: number;
    pauseBeforeOpenEnabled: boolean;
    unlockWindowMinutes: number;
  }) => Promise<void>;
  onRefreshUsage: () => Promise<void>;
  onOpenOnboarding: () => void;
  onOpenPermission: (permission: StudyModePermissionSettingKey) => void;
  onOpenMathChallenge: () => void;
  onStartNfc: (mode: "unlock" | "register") => Promise<void>;
  onSaveNfcConfig: (options: { enabled: boolean; tagMode: StudyModeNfcTagMode }) => Promise<void>;
  onClearNfcTag: () => Promise<void>;
}

const formatWindowLabel = (minutes: number) => (minutes === 0 ? "Rest of day" : `${minutes} min`);

const formatSummary = (limit: StudyModeUsageLimitStatus) => {
  if (!limit.enabled) return "Off · global budget across Blocked Apps";
  if (limit.locked && limit.unlockActive) {
    const leftMin = Math.max(1, Math.ceil((limit.unlockUntilMs - Date.now()) / 60_000));
    return `Unlocked · ${leftMin} min left`;
  }
  if (limit.locked) {
    return "Locked until 12:00 AM";
  }
  const remMin = Math.max(0, Math.round(limit.remainingMs / 60_000));
  return `${limit.dailyMinutes} min/day · ${remMin} min left`;
};

const StudyModeDailyLimitCard = ({
  status,
  expanded,
  saving,
  onToggleExpand,
  onSaveLimit,
  onRefreshUsage,
  onOpenOnboarding,
  onOpenPermission,
  onOpenMathChallenge,
  onStartNfc,
  onSaveNfcConfig,
  onClearNfcTag,
}: StudyModeDailyLimitCardProps) => {
  const limit = status?.usageLimit ?? DEFAULT_STUDY_MODE_USAGE_LIMIT;
  const nfc: StudyModeNfcStatus = status?.nfc ?? DEFAULT_STUDY_MODE_NFC_STATUS;
  const nativeReady = isStudyModeNative();
  const hasBlockedApps = (status?.config.selectedPackageNames.length ?? 0) > 0;

  useEffect(() => {
    if (!expanded || !nativeReady || !limit.enabled) return;
    void onRefreshUsage();
    const timer = window.setInterval(() => {
      void onRefreshUsage();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [expanded, nativeReady, limit.enabled, onRefreshUsage]);

  const usedMinutes = Math.round(limit.todayUsageMs / 60_000);
  const progressPct = limit.limitMs > 0
    ? Math.min(100, Math.max(0, (limit.todayUsageMs / limit.limitMs) * 100))
    : 0;

  const updateLimit = (patch: Partial<{
    enabled: boolean;
    dailyMinutes: number;
    pauseBeforeOpenEnabled: boolean;
    unlockWindowMinutes: number;
  }>) => {
    if (patch.enabled === true && !limit.onboardingDone) {
      onOpenOnboarding();
    }
    void onSaveLimit({
      enabled: patch.enabled ?? limit.enabled,
      dailyMinutes: patch.dailyMinutes ?? limit.dailyMinutes,
      pauseBeforeOpenEnabled: patch.pauseBeforeOpenEnabled ?? limit.pauseBeforeOpenEnabled,
      unlockWindowMinutes: patch.unlockWindowMinutes ?? limit.unlockWindowMinutes,
    });
  };

  return (
    <section
      aria-label="Daily Limit"
      className={`study-mode-card overflow-hidden rounded-[1.25rem] border border-primary/15 bg-gradient-to-br from-card via-card to-primary/5 p-3 shadow-sm sm:p-3.5${expanded ? " is-expanded" : ""}`}
    >
      <div className="study-mode-section-header study-mode-expandable-header mb-0">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Timer size={15} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-xs font-bold tracking-tight text-foreground">Daily Limit</h3>
              {limit.locked && !limit.unlockActive && (
                <span className="rounded-full bg-warning/15 px-2 py-0.5 text-[8px] font-bold uppercase tracking-wide text-warning">
                  Locked
                </span>
              )}
            </div>
            <p className="study-mode-compact-summary truncate text-[9px] text-muted-foreground">
              {formatSummary(limit)}
            </p>
          </div>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Switch
            checked={limit.enabled}
            disabled={saving || !nativeReady || (!limit.enabled && !hasBlockedApps)}
            onCheckedChange={(enabled) => updateLimit({ enabled })}
            aria-label="Enable Daily Limit"
          />
          <button
            type="button"
            onClick={onToggleExpand}
            aria-controls="study-mode-daily-limit-content"
            aria-expanded={expanded}
            aria-label={expanded ? "Collapse Daily Limit" : "Expand Daily Limit"}
            className="study-mode-expand-toggle motion-press"
          >
            <ChevronDown
              size={15}
              className={expanded ? "rotate-180 transition-transform duration-200" : "transition-transform duration-200"}
            />
          </button>
        </div>
      </div>

      <div
        id="study-mode-daily-limit-content"
        className={`study-mode-expandable${expanded ? " is-expanded" : ""}`}
        aria-hidden={!expanded}
      >
        <div className="study-mode-expandable__inner space-y-3 pt-3">
          {!hasBlockedApps && (
            <p className="rounded-xl border border-warning/25 bg-warning/5 px-3 py-2 text-[10px] text-warning">
              Select at least one app in Blocked Apps to enable Daily Limit.
            </p>
          )}

          {limit.requiresUsageAccess && (
            <div className="flex items-center gap-2 rounded-xl border border-warning/25 bg-warning/5 px-3 py-2">
              <ShieldAlert size={14} className="shrink-0 text-warning" />
              <p className="min-w-0 flex-1 text-[10px] text-muted-foreground">
                Usage Access is required to count daily app time.
              </p>
              <button
                type="button"
                onClick={() => onOpenPermission("usage")}
                className="motion-press min-h-8 shrink-0 rounded-lg border border-warning/35 px-2.5 text-[9px] font-bold text-warning"
              >
                Fix
              </button>
            </div>
          )}

          <div className="rounded-xl border border-border/60 bg-background/45 p-3">
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="font-semibold text-foreground">
                Today: <span className="tabular-nums">{usedMinutes} / {limit.dailyMinutes} min</span>
              </span>
              <span className="text-[9px] text-muted-foreground">
                Refreshes every 30s
              </span>
            </div>
            <div className="mt-2 h-2 overflow-hidden rounded-full bg-secondary">
              <div
                className={`h-full rounded-full transition-all duration-300 ${
                  limit.locked ? "bg-warning" : "bg-primary"
                }`}
                style={{ width: `${progressPct}%` }}
              />
            </div>
          </div>

          <div className="space-y-2 rounded-xl border border-border/60 bg-background/45 p-3">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-bold text-foreground">Daily budget</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving || !nativeReady || limit.dailyMinutes <= STUDY_MODE_DAILY_LIMIT_MIN}
                  onClick={() => updateLimit({
                    dailyMinutes: Math.max(STUDY_MODE_DAILY_LIMIT_MIN, limit.dailyMinutes - STUDY_MODE_DAILY_LIMIT_STEP),
                  })}
                  aria-label="Decrease daily limit by 5 minutes"
                  className="motion-press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/70 bg-card text-foreground disabled:opacity-40"
                >
                  <Minus size={13} />
                </button>
                <span className="min-w-[54px] text-center text-xs font-bold tabular-nums text-primary">
                  {limit.dailyMinutes} min
                </span>
                <button
                  type="button"
                  disabled={saving || !nativeReady || limit.dailyMinutes >= STUDY_MODE_DAILY_LIMIT_MAX}
                  onClick={() => updateLimit({
                    dailyMinutes: Math.min(STUDY_MODE_DAILY_LIMIT_MAX, limit.dailyMinutes + STUDY_MODE_DAILY_LIMIT_STEP),
                  })}
                  aria-label="Increase daily limit by 5 minutes"
                  className="motion-press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/70 bg-card text-foreground disabled:opacity-40"
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>
            <input
              type="range"
              min={STUDY_MODE_DAILY_LIMIT_MIN}
              max={STUDY_MODE_DAILY_LIMIT_MAX}
              step={STUDY_MODE_DAILY_LIMIT_STEP}
              value={limit.dailyMinutes}
              disabled={saving || !nativeReady}
              onChange={(event) => updateLimit({ dailyMinutes: Number(event.target.value) })}
              aria-label="Daily limit slider"
              className="w-full accent-primary"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CHIPS.map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  disabled={saving || !nativeReady}
                  onClick={() => updateLimit({ dailyMinutes: minutes })}
                  className={limit.dailyMinutes === minutes
                    ? "motion-press rounded-lg border border-primary bg-primary/15 px-2.5 py-1 text-[10px] font-bold text-primary"
                    : "motion-press rounded-lg border border-border/65 bg-card px-2.5 py-1 text-[10px] font-semibold text-muted-foreground"}
                >
                  {minutes}m
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border/60 bg-background/40 px-3 py-2.5 text-[10px] leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">Strict lock:</span> Once the global budget runs out, selected Blocked Apps stay locked until 12:00 AM local time unless unlocked early.
          </div>

          <div className="flex items-center justify-between gap-3 rounded-xl border border-border/60 bg-background/45 px-3 py-2.5">
            <div>
              <p className="text-[11px] font-semibold text-foreground">Pause before open (5s)</p>
              <p className="text-[9px] text-muted-foreground">Shows a 5-second pause before opening the blocking shield.</p>
            </div>
            <Switch
              checked={limit.pauseBeforeOpenEnabled}
              disabled={saving || !nativeReady}
              onCheckedChange={(checked) => updateLimit({ pauseBeforeOpenEnabled: checked })}
              aria-label="Toggle pause before open"
            />
          </div>

          <div className="space-y-2 rounded-xl border border-border/60 bg-background/45 px-3 py-2.5">
            <p className="text-[11px] font-semibold text-foreground">Unlock window</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Early unlock duration">
              {STUDY_MODE_UNLOCK_WINDOWS.map((windowMinutes) => {
                const selected = limit.unlockWindowMinutes === windowMinutes;
                return (
                  <button
                    key={windowMinutes}
                    type="button"
                    disabled={saving || !nativeReady}
                    aria-pressed={selected}
                    onClick={() => updateLimit({ unlockWindowMinutes: windowMinutes })}
                    className={selected
                      ? "motion-press rounded-lg border border-primary bg-primary/15 px-2.5 py-1.5 text-[10px] font-bold text-primary"
                      : "motion-press rounded-lg border border-border/65 bg-card px-2.5 py-1.5 text-[10px] font-semibold text-muted-foreground"}
                  >
                    {formatWindowLabel(windowMinutes)}
                  </button>
                );
              })}
            </div>
          </div>

          {limit.locked && !limit.unlockActive && (
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {nfc.hardwareAvailable && nfc.enabled && (
                <button
                  type="button"
                  onClick={() => { void onStartNfc("unlock"); }}
                  className="motion-press gradient-primary inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl px-3 text-[11px] font-bold text-primary-foreground shadow-sm"
                >
                  <KeyRound size={14} /> Unlock with NFC
                </button>
              )}
              <button
                type="button"
                onClick={onOpenMathChallenge}
                className="motion-press inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-primary/35 bg-primary/10 px-3 text-[11px] font-bold text-primary"
              >
                <LockKeyhole size={14} /> Solve Math Challenge
              </button>
            </div>
          )}

          <div className="space-y-2.5 rounded-xl border border-border/60 bg-background/45 p-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <KeyRound size={14} className="text-primary" />
                <div>
                  <p className="text-[11px] font-bold text-foreground">NFC Unlock Key</p>
                  <p className="text-[9px] text-muted-foreground">
                    {nfc.hardwareAvailable
                      ? (nfc.systemEnabled ? "Ready to scan" : "NFC is turned off in Settings")
                      : "No NFC hardware detected · Math Challenge always works"}
                  </p>
                </div>
              </div>
              <Switch
                checked={nfc.enabled}
                disabled={saving || !nativeReady || !nfc.hardwareAvailable}
                onCheckedChange={(enabled) => {
                  void onSaveNfcConfig({ enabled, tagMode: nfc.tagMode });
                }}
                aria-label="Enable NFC unlock"
              />
            </div>

            {nfc.hardwareAvailable && (
              <>
                <div className="flex gap-1.5" role="radiogroup" aria-label="NFC tag mode">
                  {(["registered", "any"] as const).map((tagMode) => {
                    const selected = nfc.tagMode === tagMode;
                    return (
                      <button
                        key={tagMode}
                        type="button"
                        role="radio"
                        aria-checked={selected}
                        disabled={saving || !nativeReady}
                        onClick={() => { void onSaveNfcConfig({ enabled: nfc.enabled, tagMode }); }}
                        className={selected
                          ? "motion-press flex-1 rounded-lg border border-primary bg-primary/15 px-2.5 py-1.5 text-[10px] font-bold text-primary"
                          : "motion-press flex-1 rounded-lg border border-border/65 bg-card px-2.5 py-1.5 text-[10px] font-semibold text-muted-foreground"}
                      >
                        {tagMode === "registered" ? "Registered tag" : "Any NFC tag"}
                      </button>
                    );
                  })}
                </div>

                {nfc.tagMode === "registered" && (
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      disabled={saving || !nativeReady}
                      onClick={() => { void onStartNfc("register"); }}
                      className="motion-press inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/35 bg-primary/10 px-3 text-[10px] font-bold text-primary"
                    >
                      {nfc.hasRegisteredTag ? "Replace NFC tag" : "Register NFC tag"}
                    </button>
                    {nfc.hasRegisteredTag && (
                      <>
                        <span className="text-[10px] font-semibold tabular-nums text-muted-foreground">
                          Saved: {nfc.maskedTagId}
                        </span>
                        <button
                          type="button"
                          onClick={() => { void onClearNfcTag(); }}
                          aria-label="Remove registered NFC tag"
                          className="motion-press ml-auto inline-flex h-8 w-8 items-center justify-center rounded-lg border border-destructive/25 text-destructive hover:bg-destructive/10"
                        >
                          <Trash2 size={13} />
                        </button>
                      </>
                    )}
                  </div>
                )}

                {!nfc.systemEnabled && (
                  <button
                    type="button"
                    onClick={() => onOpenPermission("nfc")}
                    className="text-[10px] font-semibold text-warning underline"
                  >
                    Turn on NFC in Android Settings
                  </button>
                )}
              </>
            )}

            <p className="text-[9px] leading-relaxed text-muted-foreground">
              Privacy: reads only the tag&apos;s ID bytes and stores a salted SHA-256 hash locally. Card numbers, NDEF payloads, and payment data are never read.
            </p>
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={onOpenOnboarding}
              className="motion-press rounded-lg border border-border/70 px-3 py-1.5 text-[10px] font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              {limit.onboardingDone ? "Run Daily Limit setup again" : "Start guided setup"}
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default StudyModeDailyLimitCard;
