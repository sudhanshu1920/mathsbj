# Math Master Widget Coverage Audit

## Confirmed inventory

The repository contains **one native launcher widget provider**: `MathMasterHomeWidgetProvider`. Its selected fields are configured independently for each Android AppWidget ID. Since the neon-glass redesign it draws every composition itself (`MathMasterWidgetRenderer`) into one bitmap per launcher size, instead of choosing between per-composition RemoteViews layouts. No Quick Timer, Stopwatch, standalone Weekly Tracker or second provider exists; do not treat the seven compositions as extra providers. The web Settings screen provides a compact Widget Studio entry. The Studio lists actual native instances and launches the existing Android Customize Your Widget editor; instance-specific rendering and preferences remain native.

| Component | Resource / implementation | Automated coverage | Real launcher visual status |
|---|---|---|---|
| Provider: data, preferences, size handling, tap, content description | `MathMasterHomeWidgetProvider.java` | `scripts/android-widget-layout.test.mjs` (source checks), Android build | **Unverified** |
| Renderer: seven compositions, ring, glass panels, icons, week strip and Screen Time panels | `MathMasterWidgetRenderer.java` | Source checks; real provider/config and renderer are compiled/drawn by `tools/widget-preview` across the Screen Time matrix | **Desktop preview covered; launcher unverified** |
| Single canvas layout | `res/layout/math_master_home_widget.xml` | Layout/id checks, resource-copy test, Android build | **Unverified** |
| Android 12+ picker preview and reconfigure | `res/xml-v31/math_master_home_widget_info.xml` | Metadata checks | **Unverified on a launcher** |
| Legacy metadata / preview image | `res/xml/math_master_home_widget_info.xml`, `drawable-nodpi/math_master_widget_preview.webp` | Metadata checks | **Unverified on a launcher** |
| Fonts | `android-native/assets/fonts/*` | Presence + licence + copy test | **Unverified** |
| Screen Time data | `UsageDataSource.java`, `UsageDayAttribution.java`, `UsageEventTimeline.java`, `WidgetScreenTimeRepository.java`, `AppUsageAnalyticsPlugin.java` | Exact `UsageEvents` per local day with a contained-row aggregate fallback, local cache, period, package filtering, permission and per-day availability source checks | **Requires device Usage Access test** |
| Screen Time renderer/config | `MathMasterWidgetRenderer.java`, `MathMasterWidgetConfigActivity.java` | Real renderer preview, native option and persistence checks | **Unverified on a launcher** |
| Configure script | `scripts/configure-android-widgets.mjs` | Copies the repository and renderer into a temporary Android project in the test | Covered by CI |

## Data and configuration preservation

- No new provider, progress tracker, timer engine or data store was introduced.
- Weekly completion still comes from the saved daily completion history; the renderer never fabricates ticks.
- Content schema is now 4. The migration remains additive: it preserves existing widget content and appearance and does not opt existing widgets into Screen Time. The TypeScript and Java backup/restore validators accept both Screen Time keys and their per-instance preferences.
- `syncProgressSnapshot`, `updateWidgetPreferences`, `updateReleaseStatus` and `onDeleted` are unchanged, so reminder sync, update status, backup/restore and per-widget clean-up behave as before.
- Saved composition values keep their meaning. Style values are `neon`, `blur` and `transparent`; the old `glass` / `compact` / `minimal` values map to `neon`. All seven compositions keep their original palettes irrespective of app accent or Light/Dark mode. Screen Time reflows within the selected composition rather than replacing its layout; the existing `syncAppearance` bridge remains harmless for compatibility and re-renders the same widget palette.

## Verification policy

A passing source test or APK build means the code compiles and the tested paths are present. It does not prove every launcher size renders without clipping. The desktop preview shows what the drawing code produces, but wallpaper transparency, launcher cell sizes, OEM fonts and tap behaviour still need screenshots from real devices.

## Screen Time data boundaries

- Study Apps comes exactly from `StudyModeManager.getSelectedStudyAppPackages()`; selected installed apps with 0 foreground duration remain in the result as `0 min`. Device Apps independently ranks the packages that UsageStats/UsageEvents actually reported. Neither source is derived from the other.
- Both are joined to `UsageStatsManager.queryEvents(...)` first: exact event timestamps are the authoritative source for per-app, per-local-day screen time, and they are the only source of the device-wide total. `UsageStatsManager.queryUsageStats(INTERVAL_DAILY, start, end)` stays as a conservative fallback for a day whose event file Android has already pruned (daily usage files are deleted after ten days), and that fallback only accepts rows fully contained in one local date.
- `UsageStats.getFirstTimeStamp()` is **not** local midnight: Android rolls a daily interval over on the first event after the previous 24-hour interval expires, so a "daily" row can start at 07:13 and cover the next morning. Rows are therefore never classified by first timestamp while the event timeline for that day still exists; that misclassification is what showed `0` for the morning and dropped late-night usage.
- Device Apps includes eligible user-installed applications, updated system apps and preinstalled apps with a normal launcher entry; non-launchable core system packages are excluded. Per-instance hidden-package keys are subtracted before both totals and ranking. The Android package visibility policy and work-profile boundary still apply.
- Usage Access is checked through AppOps, not inferred from an empty result. Without access, a permission-required state is rendered. The widget tap opens Android Usage Access settings via a small app-owned proxy that refreshes on return.
- Android's usage APIs provide aggregate foreground duration, not foreground-window or per-session certainty. Multi-window attribution and OEM reporting behavior can make totals differ from wall-clock time.
- A device total is only claimed when every requested local day was reconstructed from its own events (or lies inside the guaranteed event-retention window). Older days that fall back to the drift-prone daily aggregate still list their per-app rows, but the ring shows "Unavailable" instead of inventing a total.

- Data remains local; no usage history is sent to a remote endpoint. The two-minute cache is process-local and retains at most nine period snapshots; app icons are compact and cached by package; Android package-change broadcasts invalidate them after installs and updates. Android's existing widget update cadence remains the periodic fallback.

## Screen Time composition coverage

The desktop harness exercises the real renderer/provider/configuration source with deterministic Screen Time fixtures. The matrix includes all seven composition IDs, the five launcher-size classes (4 x 2, 3 x 2, 2 x 2, 4 x 1 and 2 x 1), Study-only / Device-only / Both, all / partial / no legacy content, six data states and three background styles. The resulting PNGs are build artifacts only and are not committed. Desktop output is not a substitute for an Android launcher screenshot; wallpaper transparency, OEM cell rounding, real app icons and taps still need device verification.

## Composition coverage

| Composition | Designed for | Auto-selected when | Status |
|---|---|---|---|
| `hero_wide` | 4 x 2 | height >= 100 dp and aspect >= 1.8 | **Unverified** |
| `compact_green` | 3 x 2 | height >= 100 dp and aspect 1.3-1.8 | **Unverified** |
| `square_math_bot` | 2 x 2 | height >= 100 dp and aspect < 1.3 | **Unverified** |
| `medium_study` | 2 x 2 | manual choice only | **Unverified** |
| `square_cosmic` | 3 x 2 | manual choice only | **Unverified** |
| `extra_wide_weekly` | 4 x 1 | aspect >= 3.4 (or taller strips under 4.2 use `hero_wide`) | **Unverified** |
| `minimal_progress` | 2 x 1 | height < 100 dp | **Unverified** |
