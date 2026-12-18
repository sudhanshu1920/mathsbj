import { useEffect, useState } from "react";
import { Check, ChevronRight, ShieldCheck, Smartphone, Timer, X } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  STUDY_MODE_DAILY_LIMIT_MAX,
  STUDY_MODE_DAILY_LIMIT_MIN,
  STUDY_MODE_DAILY_LIMIT_STEP,
  getStudyModeUsageBaseline,
  type StudyModeNfcStatus,
  type StudyModePermissionSettingKey,
  type StudyModeStatus,
  type StudyModeUsageBaseline,
} from "@/lib/studyMode";
import { getStudyModePermissionReadiness } from "@/lib/studyModePermissions";

const QUICK_LIMIT_CHIPS = [30, 45, 60, 90, 120] as const;

interface StudyModeLimitOnboardingProps {
  open: boolean;
  status: StudyModeStatus;
  nfcStatus: StudyModeNfcStatus;
  onClose: () => void;
  onOpenPermission: (permission: StudyModePermissionSettingKey) => void;
  onRegisterNfcTag: () => Promise<void>;
  onFinish: (options: {
    dailyMinutes: number;
    pauseBeforeOpenEnabled: boolean;
    baselineMinutes: number;
  }) => Promise<void>;
}

const formatMinutes = (ms: number) => `${Math.max(0, Math.round(ms / 60_000))} min`;

const StudyModeLimitOnboarding = ({
  open,
  status,
  nfcStatus,
  onClose,
  onOpenPermission,
  onRegisterNfcTag,
  onFinish,
}: StudyModeLimitOnboardingProps) => {
  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [baseline, setBaseline] = useState<StudyModeUsageBaseline | null>(null);
  const [loadingBaseline, setLoadingBaseline] = useState(false);
  const [dailyMinutes, setDailyMinutes] = useState(status.usageLimit?.dailyMinutes ?? 60);
  const [pauseBeforeOpen, setPauseBeforeOpen] = useState(
    status.usageLimit?.pauseBeforeOpenEnabled !== false,
  );
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!open) return;
    setStep(1);
    setError("");
    setDailyMinutes(status.usageLimit?.dailyMinutes ?? 60);
    setPauseBeforeOpen(status.usageLimit?.pauseBeforeOpenEnabled !== false);
    setLoadingBaseline(true);
    void getStudyModeUsageBaseline()
      .then((result) => setBaseline(result))
      .catch(() => setBaseline({ todayTotalMs: 0, requiresUsageAccess: !status.permissions.usageAccess, apps: [] }))
      .finally(() => setLoadingBaseline(false));
  }, [open, status.permissions.usageAccess, status.usageLimit?.dailyMinutes, status.usageLimit?.pauseBeforeOpenEnabled]);

  if (!open) return null;

  const readiness = getStudyModePermissionReadiness(status);
  const baselineMinutes = Math.round((baseline?.todayTotalMs ?? 0) / 60_000);

  const handleComplete = async () => {
    setSaving(true);
    setError("");
    try {
      await onFinish({
        dailyMinutes,
        pauseBeforeOpenEnabled: pauseBeforeOpen,
        baselineMinutes,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save Daily Limit setup.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="study-mode-limit-onboarding-title"
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
    >
      <div className="flex max-h-[calc(100dvh-2rem)] w-full max-w-lg flex-col rounded-[1.45rem] border border-border/75 bg-card p-4 shadow-xl sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-[9px] font-semibold uppercase tracking-[0.14em] text-primary">
              Step {step} of 3 · Daily Limit Setup
            </p>
            <h3
              id="study-mode-limit-onboarding-title"
              className="mt-0.5 font-display text-[19px] font-bold tracking-tight text-foreground"
            >
              {step === 1
                ? "Today's baseline"
                : step === 2
                  ? "Set your daily budget"
                  : "Protection & unlock"}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close Daily Limit setup"
            className="motion-press inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-border/70 bg-background/50 text-muted-foreground hover:bg-secondary hover:text-foreground"
          >
            <X size={16} />
          </button>
        </div>

        <div className="mt-3 grid grid-cols-3 gap-1.5" aria-hidden="true">
          {[1, 2, 3].map((index) => (
            <span
              key={index}
              className={`h-1.5 rounded-full transition-colors ${
                index <= step ? "bg-primary" : "bg-secondary"
              }`}
            />
          ))}
        </div>

        <div className="mt-4 min-h-0 flex-1 space-y-3 overflow-y-auto pr-0.5">
          {step === 1 && (
            <>
              {loadingBaseline ? (
                <p className="rounded-xl border border-border/60 bg-background/40 p-4 text-center text-xs text-muted-foreground">
                  Reading today&apos;s on-device usage…
                </p>
              ) : baseline?.requiresUsageAccess ? (
                <div className="space-y-2.5 rounded-xl border border-warning/30 bg-warning/5 p-3.5">
                  <p className="text-xs font-semibold text-warning">Usage Access is needed</p>
                  <p className="text-[11px] leading-relaxed text-muted-foreground">
                    Enable Usage Access so Math Master can measure time spent in Blocked Apps locally on your device.
                  </p>
                  <button
                    type="button"
                    onClick={() => onOpenPermission("usage")}
                    className="motion-press inline-flex min-h-9 items-center gap-1 rounded-lg border border-warning/40 bg-background/70 px-3 text-[11px] font-bold text-warning"
                  >
                    Open Usage Access <ChevronRight size={13} />
                  </button>
                </div>
              ) : (
                <>
                  <div className="rounded-xl border border-primary/20 bg-primary/5 p-3.5">
                    <div className="flex items-center gap-2 text-primary">
                      <Smartphone size={15} />
                      <span className="text-[10px] font-semibold uppercase tracking-wide">
                        Blocked Apps today
                      </span>
                    </div>
                    <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-foreground">
                      {formatMinutes(baseline?.todayTotalMs ?? 0)}
                    </p>
                    <p className="mt-0.5 text-[10px] text-muted-foreground">
                      Combined usage across your currently selected Blocked Apps.
                    </p>
                  </div>
                  {(baseline?.apps.length ?? 0) > 0 && (
                    <div className="space-y-1.5">
                      {baseline?.apps.slice(0, 5).map((app) => (
                        <div
                          key={app.packageName}
                          className="flex items-center justify-between gap-2 rounded-lg border border-border/55 bg-background/40 px-3 py-2 text-[11px]"
                        >
                          <span className="min-w-0 truncate font-medium text-foreground">{app.label}</span>
                          <span className="shrink-0 font-bold tabular-nums text-muted-foreground">
                            {formatMinutes(app.usageMs)}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </>
          )}

          {step === 2 && (
            <>
              <div className="rounded-xl border border-border/65 bg-background/45 p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1.5 text-xs font-bold text-foreground">
                    <Timer size={14} className="text-primary" /> Global daily budget
                  </span>
                  <span className="font-display text-xl font-bold tabular-nums text-primary">
                    {dailyMinutes} min
                  </span>
                </div>
                <input
                  type="range"
                  min={STUDY_MODE_DAILY_LIMIT_MIN}
                  max={STUDY_MODE_DAILY_LIMIT_MAX}
                  step={STUDY_MODE_DAILY_LIMIT_STEP}
                  value={dailyMinutes}
                  onChange={(event) => setDailyMinutes(Number(event.target.value))}
                  aria-label="Daily limit in minutes"
                  className="mt-3 w-full accent-primary"
                />
                <div className="mt-2.5 flex flex-wrap gap-1.5">
                  {QUICK_LIMIT_CHIPS.map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => setDailyMinutes(value)}
                      className={dailyMinutes === value
                        ? "motion-press rounded-lg border border-primary bg-primary/15 px-2.5 py-1.5 text-[10px] font-bold text-primary"
                        : "motion-press rounded-lg border border-border/65 bg-card px-2.5 py-1.5 text-[10px] font-semibold text-muted-foreground"}
                    >
                      {value}m
                    </button>
                  ))}
                </div>
              </div>

              <div className="rounded-xl border border-border/65 bg-background/45 p-3.5 text-[11px] leading-relaxed text-muted-foreground">
                When your daily budget runs out, selected Blocked Apps lock strictly until{" "}
                <span className="font-semibold text-foreground">12:00 AM</span> local time.
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-border/65 bg-background/45 px-3.5 py-3">
                <div>
                  <p className="text-xs font-semibold text-foreground">Pause before open (5s)</p>
                  <p className="text-[10px] text-muted-foreground">
                    Adds a brief 5-second pause before showing the shield.
                  </p>
                </div>
                <Switch
                  checked={pauseBeforeOpen}
                  onCheckedChange={setPauseBeforeOpen}
                  aria-label="Pause before open"
                />
              </div>
            </>
          )}

          {step === 3 && (
            <>
              <div className={`rounded-xl border p-3.5 ${
                readiness.coreReady ? "border-success/30 bg-success/5" : "border-warning/30 bg-warning/5"
              }`}>
                <div className="flex items-center gap-2">
                  <ShieldCheck size={16} className={readiness.coreReady ? "text-success" : "text-warning"} />
                  <p className="text-xs font-bold text-foreground">
                    {readiness.coreReady ? "Core permissions are ready" : "Permissions need attention"}
                  </p>
                </div>
                {!readiness.coreReady && (
                  <div className="mt-2 space-y-1.5">
                    <p className="text-[10px] text-muted-foreground">{readiness.missing.join(" · ")}</p>
                    <div className="flex flex-wrap gap-1.5">
                      {!readiness.monitoringReady && (
                        <button
                          type="button"
                          onClick={() => onOpenPermission("usage")}
                          className="motion-press rounded-lg border border-warning/40 bg-background px-2.5 py-1 text-[10px] font-bold text-warning"
                        >
                          Fix Usage Access
                        </button>
                      )}
                      {!readiness.overlayReady && (
                        <button
                          type="button"
                          onClick={() => onOpenPermission("overlay")}
                          className="motion-press rounded-lg border border-warning/40 bg-background px-2.5 py-1 text-[10px] font-bold text-warning"
                        >
                          Fix Overlay
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              <div className="rounded-xl border border-border/65 bg-background/45 p-3.5 space-y-2">
                <p className="text-xs font-bold text-foreground">Early unlock options</p>
                <p className="text-[10px] leading-relaxed text-muted-foreground">
                  Math Challenge (3 quick problems) is always available as a fallback.
                  {nfcStatus.hardwareAvailable
                    ? " You can also register an NFC tag right now (optional)."
                    : " NFC hardware was not detected on this device."}
                </p>
                {nfcStatus.hardwareAvailable && (
                  <button
                    type="button"
                    onClick={() => { void onRegisterNfcTag(); }}
                    className="motion-press inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-primary/35 bg-primary/10 px-3 text-[11px] font-bold text-primary"
                  >
                    {nfcStatus.hasRegisteredTag ? "Replace NFC tag" : "Register NFC tag"}
                  </button>
                )}
              </div>
            </>
          )}

          {error && (
            <p role="alert" className="text-[10px] font-medium text-destructive">
              {error}
            </p>
          )}
        </div>

        <footer className="mt-4 flex items-center justify-between gap-2 border-t border-border/55 pt-3">
          {step > 1 ? (
            <button
              type="button"
              onClick={() => setStep((prev) => (prev === 3 ? 2 : 1))}
              className="motion-press min-h-10 rounded-xl border border-border/70 px-3.5 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              Back
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="motion-press min-h-10 rounded-xl border border-border/70 px-3.5 text-xs font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              Skip
            </button>
          )}

          {step < 3 ? (
            <button
              type="button"
              onClick={() => setStep((prev) => (prev === 1 ? 2 : 3))}
              className="motion-press gradient-primary inline-flex min-h-10 items-center gap-1 rounded-xl px-4 text-xs font-bold text-primary-foreground shadow-sm"
            >
              Next <ChevronRight size={14} />
            </button>
          ) : (
            <button
              type="button"
              disabled={saving}
              onClick={() => { void handleComplete(); }}
              className="motion-press gradient-primary inline-flex min-h-10 items-center gap-1.5 rounded-xl px-4 text-xs font-bold text-primary-foreground shadow-sm disabled:opacity-50"
            >
              <Check size={14} /> {saving ? "Saving…" : "Finish setup"}
            </button>
          )}
        </footer>
      </div>
    </div>
  );
};

export default StudyModeLimitOnboarding;
