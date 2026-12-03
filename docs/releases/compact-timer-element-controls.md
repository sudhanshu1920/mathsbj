# Compact Floating Timer — Independent Element Controls

- Fixed compact timer digit sizing so the font-size setting is no longer constrained by excessive symmetric side padding.
- Preserved the digit text's visual center while reserving space for the left-side controls and status indicator.
- Added independent compact logo size and X/Y position settings.
- Added independent compact operation-button size and X/Y position settings.
- Added per-element position reset actions.
- Preserved the single-button Start/Stop toggle and a minimum effective touch target.
- Persisted and bounded all new values through the existing Floating Clock settings store.
- Kept compact element transforms scoped to the compact header; expanded controls and outer overlay geometry remain independent.
