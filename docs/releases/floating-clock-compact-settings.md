# Floating Clock — Compact-only shared appearance settings

- Learning Mode Floating Clock settings continue to use the existing shared settings controller and native persistence.
- Compact Floating Timer now receives size, dimensions, corner radius, digit size, opacity, theme, and compact digit positioning changes without changing the Learning Mode page preview.
- Expanded Floating Timer panel keeps its base layout and appearance when compact settings change.
- Added regression coverage for page-preview isolation, compact-only scaling/opacity, and expanded-mode pinch behavior.

Validation: TypeScript typecheck, architecture regression checks, lint, unit tests, web build, widget previews, Screen Time Island previews, and Android debug APK build passed.
