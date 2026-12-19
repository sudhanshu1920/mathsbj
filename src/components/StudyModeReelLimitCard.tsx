import { useEffect } from "react";
import { ChevronDown, LockKeyhole, Minus, Plus, ShieldAlert, ShieldCheck } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import {
  DEFAULT_STUDY_MODE_REEL_LIMIT,
  STUDY_MODE_REEL_LIMIT_MAX,
  STUDY_MODE_REEL_LIMIT_MIN,
  STUDY_MODE_REEL_LIMIT_STEP,
  isStudyModeNative,
  type StudyModePermissionSettingKey,
  type StudyModeStatus,
} from "@/lib/studyMode";

const QUICK_CHIPS = [10, 30, 50, 100] as const;

interface StudyModeReelLimitCardProps {
  status: StudyModeStatus | null;
  expanded: boolean;
  saving: boolean;
  onToggleExpand: () => void;
  onSaveLimit: (next: { enabled: boolean; dailyCount: number }) => Promise<void>;
  onRefresh: () => Promise<void>;
  onOpenAccessibility: () => void;
  onOpenPermission: (permission: StudyModePermissionSettingKey) => void;
}

const formatSummary = (limit: typeof DEFAULT_STUDY_MODE_REEL_LIMIT) => {
  if (!limit.enabled) return "Off · strict daily Reel cap";
  if (limit.locked) return `Locked · ${limit.todayCount}/${limit.dailyCount} reels · until 12:00 AM`;
  return `${limit.todayCount}/${limit.dailyCount} reels today · ${limit.remaining} left`;
};

const StudyModeReelLimitCard = ({
  status,
  expanded,
  saving,
  onToggleExpand,
  onSaveLimit,
  onRefresh,
  onOpenAccessibility,
  onOpenPermission,
}: StudyModeReelLimitCardProps) => {
  const limit = status?.reelLimit ?? DEFAULT_STUDY_MODE_REEL_LIMIT;
  const nativeReady = isStudyModeNative();
  const hasBlockedReelApps = limit.blockedPackages.length > 0;
  const accessibilityReady = limit.accessibilityEnabled && limit.accessibilityConsent;

  useEffect(() => {
    if (!expanded || !nativeReady || !limit.enabled) return;
    void onRefresh();
    const timer = window.setInterval(() => {
      void onRefresh();
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [expanded, nativeReady, limit.enabled, onRefresh]);

  const progressPct = limit.dailyCount > 0
    ? Math.min(100, Math.max(0, (limit.todayCount / limit.dailyCount) * 100))
    : 0;

  const updateLimit = (patch: Partial<{ enabled: boolean; dailyCount: number }>) => {
    void onSaveLimit({
      enabled: patch.enabled ?? limit.enabled,
      dailyCount: patch.dailyCount ?? limit.dailyCount,
    });
  };

  return (
    <section
      aria-label="Reel Limit"
      className={`study-mode-card overflow-hidden rounded-[1.25rem] border border-primary/15 bg-gradient-to-br from-card via-card to-primary/5 p-3 shadow-sm sm:p-3.5${expanded ? " is-expanded" : ""}`}
    >
      <div className="study-mode-section-header study-mode-expandable-header mb-0">
        <div className="flex min-w-0 flex-1 items-center gap-2">
          <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <LockKeyhole size={15} />
          </span>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-1.5">
              <h3 className="text-xs font-bold tracking-tight text-foreground">Reel Limit</h3>
              {limit.locked && (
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
            disabled={saving || !nativeReady || (!limit.enabled && !hasBlockedReelApps)}
            onCheckedChange={(enabled) => updateLimit({ enabled })}
            aria-label="Enable Reel Limit"
          />
          <button
            type="button"
            onClick={onToggleExpand}
            aria-controls="study-mode-reel-limit-content"
            aria-expanded={expanded}
            aria-label={expanded ? "Collapse Reel Limit" : "Expand Reel Limit"}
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
        id="study-mode-reel-limit-content"
        className={`study-mode-expandable${expanded ? " is-expanded" : ""}`}
        aria-hidden={!expanded}
      >
        <div className="study-mode-expandable__inner space-y-3 pt-3">
          {!hasBlockedReelApps && (
            <p className="rounded-xl border border-warning/25 bg-warning/5 px-3 py-2 text-[10px] text-warning">
              Select at least one reel-capable app (TikTok, YouTube, Instagram, Snapchat, or Facebook) in Blocked Apps to enable Reel Limit.
            </p>
          )}

          {limit.enabled && !accessibilityReady && (
            <div className="space-y-2 rounded-xl border border-warning/25 bg-warning/5 px-3 py-2.5">
              <div className="flex items-start gap-2">
                <ShieldAlert size={14} className="mt-0.5 shrink-0 text-warning" />
                <p className="min-w-0 flex-1 text-[10px] leading-relaxed text-muted-foreground">
                  <span className="font-semibold text-foreground">Accessibility is required to count Reels.</span>{" "}
                  Math Master reads only view IDs, bounds, and scroll direction inside reel-capable apps. It never reads text, messages, passwords, screen content, or gestures, and nothing leaves this device.
                </p>
              </div>
              <button
                type="button"
                onClick={onOpenAccessibility}
                className="motion-press min-h-8 w-full rounded-lg border border-warning/35 px-2.5 text-[9px] font-bold text-warning"
              >
                {limit.accessibilityConsent ? "Open Accessibility settings" : "Agree & open Accessibility settings"}
              </button>
            </div>
          )}

          {limit.enabled && accessibilityReady && (
            <div className="flex items-center gap-2 rounded-xl border border-success/25 bg-success/5 px-3 py-2">
              <ShieldCheck size={14} className="shrink-0 text-success" />
              <p className="min-w-0 flex-1 text-[10px] text-muted-foreground">
                Accessibility counting is on for {limit.blockedPackages.length} blocked reel app{limit.blockedPackages.length === 1 ? "" : "s"}.
              </p>
            </div>
          )}

          <div className="rounded-xl border border-border/60 bg-background/45 p-3">
            <div className="flex items-center justify-between gap-2 text-[10px]">
              <span className="font-semibold text-foreground">
                Today: <span className="tabular-nums">{limit.todayCount} / {limit.dailyCount} reels</span>
              </span>
              <span className="text-[9px] text-muted-foreground">
                {limit.locked ? "Locked until 12:00 AM" : "Refreshes every 30s"}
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
              <span className="text-[11px] font-bold text-foreground">Daily Reel budget</span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={saving || !nativeReady || limit.dailyCount <= STUDY_MODE_REEL_LIMIT_MIN}
                  onClick={() => updateLimit({
                    dailyCount: Math.max(STUDY_MODE_REEL_LIMIT_MIN, limit.dailyCount - STUDY_MODE_REEL_LIMIT_STEP),
                  })}
                  aria-label="Decrease reel limit by 5"
                  className="motion-press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/70 bg-card text-foreground disabled:opacity-40"
                >
                  <Minus size={13} />
                </button>
                <span className="min-w-[54px] text-center text-xs font-bold tabular-nums text-primary">
                  {limit.dailyCount}
                </span>
                <button
                  type="button"
                  disabled={saving || !nativeReady || limit.dailyCount >= STUDY_MODE_REEL_LIMIT_MAX}
                  onClick={() => updateLimit({
                    dailyCount: Math.min(STUDY_MODE_REEL_LIMIT_MAX, limit.dailyCount + STUDY_MODE_REEL_LIMIT_STEP),
                  })}
                  aria-label="Increase reel limit by 5"
                  className="motion-press inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border/70 bg-card text-foreground disabled:opacity-40"
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>
            <input
              type="range"
              min={STUDY_MODE_REEL_LIMIT_MIN}
              max={STUDY_MODE_REEL_LIMIT_MAX}
              step={STUDY_MODE_REEL_LIMIT_STEP}
              value={limit.dailyCount}
              disabled={saving || !nativeReady}
              onChange={(event) => updateLimit({ dailyCount: Number(event.target.value) })}
              aria-label="Daily reel limit slider"
              className="w-full accent-primary"
            />
            <div className="flex flex-wrap gap-1.5">
              {QUICK_CHIPS.map((reels) => (
                <button
                  key={reels}
                  type="button"
                  disabled={saving || !nativeReady}
                  onClick={() => updateLimit({ dailyCount: reels })}
                  className={limit.dailyCount === reels
                    ? "motion-press rounded-lg border border-primary bg-primary/15 px-2.5 py-1 text-[10px] font-bold text-primary"
                    : "motion-press rounded-lg border border-border/65 bg-card px-2.5 py-1 text-[10px] font-semibold text-muted-foreground"}
                >
                  {reels}
                </button>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-border/60 bg-background/40 px-3 py-2.5 text-[10px] leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">Strict lock:</span> When the reel count is reached, reel-capable Blocked Apps stay locked until 12:00 AM local time. There is no early unlock - NFC and Math Challenge do not unlock Reels.
          </div>

          <div className="rounded-xl border border-border/60 bg-background/40 px-3 py-2.5 text-[10px] leading-relaxed text-muted-foreground">
            <span className="font-semibold text-foreground">Privacy:</span> Counting reads view IDs, bounds, and scroll direction only. Text, messages, passwords, and screen content are never collected or stored.
          </div>

          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onOpenPermission("accessibility")}
              className="motion-press rounded-lg border border-border/70 px-3 py-1.5 text-[10px] font-semibold text-muted-foreground hover:bg-secondary hover:text-foreground"
            >
              Accessibility settings
            </button>
          </div>
        </div>
      </div>
    </section>
  );
};

export default StudyModeReelLimitCard;
